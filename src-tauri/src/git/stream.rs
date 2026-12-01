//! Running git for a write, where hooks may run for minutes. Output streams to the UI as it comes,
//! and the only timeout is silence: a hook that keeps printing is never killed. The whole process
//! tree dies on cancel or timeout, so no hook is left running.

use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::process::Command;
use tokio::sync::{Notify, mpsc};

use crate::devtools;

/// Seconds of silence after which a write is stopped. `0` means never.
pub const DEFAULT_INACTIVITY_SECS: u64 = 600;
static INACTIVITY_SECS: AtomicU64 = AtomicU64::new(DEFAULT_INACTIVITY_SECS);
/// The most output kept for one run. More is dropped, with a note at the end.
const MAX_OUTPUT_BYTES: usize = 4 * 1024 * 1024;
/// Lines are sent to the UI in batches, so a noisy hook cannot flood the event channel.
const FLUSH_EVERY: Duration = Duration::from_millis(60);

/// The subcommands that can run hooks or change the work tree. They get the streaming runner.
const WRITE_COMMANDS: [&str; 11] = [
    "commit",
    "push",
    "pull",
    "merge",
    "rebase",
    "cherry-pick",
    "checkout",
    "reset",
    "switch",
    "revert",
    "am",
];

pub fn is_write(args: &[String]) -> bool {
    args.first().is_some_and(|first| WRITE_COMMANDS.contains(&first.as_str()))
}

pub fn set_inactivity_secs(secs: u64) {
    INACTIVITY_SECS.store(secs, Ordering::Relaxed);
}

pub fn inactivity() -> Duration {
    Duration::from_secs(INACTIVITY_SECS.load(Ordering::Relaxed))
}

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Ended {
    Exited,
    Cancelled,
    TimedOut,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProgressLine {
    /// `out` or `err`.
    pub stream: String,
    pub text: String,
}

/// One batch of lines for a running operation. The event name is `git-progress`.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitProgress {
    pub op_id: String,
    pub lines: Vec<ProgressLine>,
}

pub struct Streamed {
    pub code: Option<i32>,
    /// Standard output and error in the order they arrived.
    pub output: String,
    pub ended: Ended,
    pub elapsed_ms: u64,
}

fn cancels() -> &'static Mutex<HashMap<String, Arc<Notify>>> {
    static CANCELS: OnceLock<Mutex<HashMap<String, Arc<Notify>>>> = OnceLock::new();
    CANCELS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Stop a running operation. It is safe to call for an operation that already ended.
pub fn cancel(op_id: &str) {
    if let Some(notify) = cancels().lock().ok().and_then(|map| map.get(op_id).cloned()) {
        notify.notify_one();
    }
}

struct Registered(String);

impl Drop for Registered {
    fn drop(&mut self) {
        if let Ok(mut map) = cancels().lock() {
            map.remove(&self.0);
        }
    }
}

/// The PATH a hook needs: the saved user and machine PATH, read once, so `node`, `pnpm` and
/// friends are found even when the app was started before they were installed.
fn hook_path() -> &'static str {
    static PATH: OnceLock<String> = OnceLock::new();
    PATH.get_or_init(|| with_git_shell(crate::commands::ai::agent_path()))
}

/// On Windows, hooks are shell scripts that Git for Windows runs with its own `sh`. When git
/// was started from a folder that does not bring that shell along, add Git's `usr\bin` at the
/// end, so it never hides a tool the user installed.
#[cfg(windows)]
fn with_git_shell(path: String) -> String {
    use std::path::PathBuf;
    let folders: Vec<PathBuf> = path.split(';').map(PathBuf::from).collect();
    if folders.iter().any(|folder| folder.join("sh.exe").is_file()) {
        return path;
    }
    for folder in &folders {
        if !folder.join("git.exe").is_file() {
            continue;
        }
        // `Git\cmd`, `Git\bin` and `Git\mingw64\bin` all sit under the Git root.
        for root in folder.ancestors().skip(1).take(2) {
            let usr = root.join("usr").join("bin");
            if usr.join("sh.exe").is_file() {
                return format!("{path};{}", usr.display());
            }
        }
    }
    path
}

#[cfg(not(windows))]
fn with_git_shell(path: String) -> String {
    path
}

/// The environment a git write runs in. No prompt can appear, since nothing could answer it.
pub fn configure(command: &mut Command) {
    command
        .env("PATH", hook_path())
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EDITOR", "true")
        .env("GIT_SEQUENCE_EDITOR", "true")
        .env("GIT_MERGE_AUTOEDIT", "no")
        // Hooks print colour even when piped. The panel draws it.
        .env("FORCE_COLOR", "1")
        .env("PRE_COMMIT_COLOR", "always")
        .env_remove("CI")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    // Stop a console window from flashing on Windows. A new process group lets the whole tree die.
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    #[cfg(unix)]
    command.process_group(0);
}

/// Kill a process and everything it started. Hooks start shells, which start node, which starts more.
async fn kill_tree(pid: Option<u32>) {
    let Some(pid) = pid else { return };
    #[cfg(windows)]
    {
        let mut kill = Command::new("taskkill");
        kill.args(["/PID", &pid.to_string(), "/T", "/F"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(0x0800_0000);
        let _ = kill.status().await;
    }
    #[cfg(not(windows))]
    {
        let mut kill = Command::new("kill");
        kill.args(["-KILL", "--", &format!("-{pid}")])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let _ = kill.status().await;
    }
}

/// Read a pipe and send each finished line. A progress line that was redrawn with `\r` keeps only
/// its last state.
async fn pump<R: AsyncRead + Unpin>(
    mut reader: R,
    stream: &'static str,
    sender: mpsc::UnboundedSender<ProgressLine>,
) {
    let mut chunk = [0u8; 8192];
    let mut pending: Vec<u8> = Vec::new();
    let line_of = |bytes: &[u8]| -> Option<String> {
        let text = String::from_utf8_lossy(bytes);
        let last = text.rsplit('\r').find(|part| !part.is_empty()).unwrap_or("");
        let last = last.trim_end_matches('\r');
        if last.is_empty() && text.trim().is_empty() {
            return Some(String::new());
        }
        Some(last.to_owned())
    };
    loop {
        match reader.read(&mut chunk).await {
            Ok(0) | Err(_) => break,
            Ok(count) => {
                pending.extend_from_slice(&chunk[..count]);
                while let Some(index) = pending.iter().position(|byte| *byte == b'\n') {
                    let rest = pending.split_off(index + 1);
                    pending.pop();
                    if let Some(text) = line_of(&pending) {
                        let _ = sender.send(ProgressLine { stream: stream.to_owned(), text });
                    }
                    pending = rest;
                }
            }
        }
    }
    if !pending.is_empty()
        && let Some(text) = line_of(&pending)
    {
        let _ = sender.send(ProgressLine { stream: stream.to_owned(), text });
    }
}

/// Run git with streamed output. `args` go after `-C <repo>`. When `app` and `op_id` are given,
/// lines are emitted as `git-progress` events while the process runs.
pub async fn run_streamed(
    app: Option<&AppHandle>,
    op_id: Option<&str>,
    repo: &Path,
    args: &[String],
    inactivity: Duration,
) -> Result<Streamed, String> {
    let mut command = Command::new("git");
    command
        .arg("-C")
        .arg(repo)
        .args(["-c", "core.quotepath=false"])
        .args(args);
    configure(&mut command);

    let started_at = devtools::now_ms();
    let timer = Instant::now();
    let mut child = command.spawn().map_err(|error| format!("could not run git: {error}"))?;
    let pid = child.id();

    let cancel = Arc::new(Notify::new());
    let _registered = op_id.map(|id| {
        if let Ok(mut map) = cancels().lock() {
            map.insert(id.to_owned(), cancel.clone());
        }
        Registered(id.to_owned())
    });

    let (sender, mut receiver) = mpsc::unbounded_channel();
    let readers = [
        child.stdout.take().map(|pipe| tokio::spawn(pump(pipe, "out", sender.clone()))),
        child.stderr.take().map(|pipe| tokio::spawn(pump(pipe, "err", sender.clone()))),
    ];
    drop(sender);

    let mut output = String::new();
    let mut dropped = false;
    let mut batch: Vec<ProgressLine> = Vec::new();
    let mut last_flush = Instant::now();
    let mut last_activity = Instant::now();
    let mut code = None;
    let mut ended = Ended::Exited;

    let flush = |batch: &mut Vec<ProgressLine>| {
        if batch.is_empty() {
            return;
        }
        if let (Some(app), Some(id)) = (app, op_id) {
            let _ = app.emit(
                "git-progress",
                GitProgress { op_id: id.to_owned(), lines: std::mem::take(batch) },
            );
        } else {
            batch.clear();
        }
    };

    let mut tick = tokio::time::interval(FLUSH_EVERY);
    loop {
        tokio::select! {
            line = receiver.recv() => {
                match line {
                    Some(line) => {
                        last_activity = Instant::now();
                        if output.len() < MAX_OUTPUT_BYTES {
                            output.push_str(&line.text);
                            output.push('\n');
                        } else {
                            dropped = true;
                        }
                        batch.push(line);
                        if batch.len() >= 300 || last_flush.elapsed() >= FLUSH_EVERY {
                            flush(&mut batch);
                            last_flush = Instant::now();
                        }
                    }
                    // Both pipes closed. The process is about to exit, or a hook closed them.
                    None => {
                        code = child.wait().await.ok().and_then(|status| status.code());
                        break;
                    }
                }
            }
            () = cancel.notified() => {
                ended = Ended::Cancelled;
                break;
            }
            status = child.wait() => {
                code = status.ok().and_then(|status| status.code());
                // Pipes may still hold the last lines. A hook that left a background job
                // behind keeps them open, so wait a moment and no longer.
                let drain = async {
                    while let Some(line) = receiver.recv().await {
                        if output.len() < MAX_OUTPUT_BYTES {
                            output.push_str(&line.text);
                            output.push('\n');
                        } else {
                            dropped = true;
                        }
                        batch.push(line);
                    }
                };
                let _ = tokio::time::timeout(Duration::from_millis(400), drain).await;
                break;
            }
            _ = tick.tick() => {
                flush(&mut batch);
                last_flush = Instant::now();
                if !inactivity.is_zero() && last_activity.elapsed() >= inactivity {
                    ended = Ended::TimedOut;
                    break;
                }
            }
        }
    }
    flush(&mut batch);
    if ended != Ended::Exited {
        kill_tree(pid).await;
        let _ = tokio::time::timeout(Duration::from_secs(5), child.wait()).await;
    }
    for reader in readers.into_iter().flatten() {
        reader.abort();
    }
    if dropped {
        output.push_str("… output cut here, it was too long to keep\n");
    }
    if ended != Ended::Exited {
        code = None;
    }

    let elapsed = timer.elapsed();
    let error = match ended {
        Ended::Cancelled => Some("cancelled".to_owned()),
        Ended::TimedOut => Some("timed out".to_owned()),
        Ended::Exited => code.filter(|code| *code != 0).map(|code| format!("exit {code}")),
    };
    devtools::record(
        "git",
        describe(args),
        started_at,
        elapsed.as_secs_f64() * 1000.0,
        error.as_deref(),
    );
    Ok(Streamed {
        code,
        output,
        ended,
        elapsed_ms: u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX),
    })
}

/// A command for the dev log without message text. Commit messages stay out of logs.
pub fn describe(args: &[String]) -> String {
    let mut parts = Vec::new();
    let mut hide_next = false;
    for arg in args {
        if hide_next {
            parts.push("…".to_owned());
            hide_next = false;
        } else {
            hide_next = arg == "-m";
            parts.push(arg.clone());
        }
    }
    format!("git {}", parts.join(" "))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run_sync(repo: &Path, args: &[&str], inactivity: Duration) -> Streamed {
        let args: Vec<String> = args.iter().map(|arg| (*arg).to_owned()).collect();
        let runtime = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
        runtime.block_on(run_streamed(None, None, repo, &args, inactivity)).unwrap()
    }

    fn scratch(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("kensa-stream-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let init = std::process::Command::new("git").arg("-C").arg(&dir).args(["init", "-q"]).status();
        assert!(init.unwrap().success());
        dir
    }

    #[test]
    fn captures_output_and_exit_code() {
        let dir = scratch("capture");
        let done = run_sync(&dir, &["status", "--short", "--nonsense-flag"], Duration::from_secs(30));
        assert_eq!(done.ended, Ended::Exited);
        assert_ne!(done.code, Some(0));
        assert!(!done.output.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// A repo with one staged file and a `pre-commit` hook that runs `body`.
    fn with_hook(name: &str, body: &str) -> std::path::PathBuf {
        let dir = scratch(name);
        let run = |args: &[&str]| {
            let status = std::process::Command::new("git").arg("-C").arg(&dir).args(args).status().unwrap();
            assert!(status.success());
        };
        run(&["config", "user.email", "t@example.com"]);
        run(&["config", "user.name", "Tester"]);
        std::fs::write(dir.join("a.txt"), "a\n").unwrap();
        run(&["add", "a.txt"]);
        let hook = dir.join(".git").join("hooks").join("pre-commit");
        std::fs::write(&hook, format!("#!/bin/sh\n{body}\n")).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        dir
    }

    fn commit_args() -> Vec<String> {
        ["commit", "-m", "test"].iter().map(|arg| (*arg).to_owned()).collect()
    }

    #[test]
    fn a_failing_hook_streams_and_returns_its_exit_code() {
        let dir = with_hook("fail", "echo step one\nsleep 1\necho step two\nexit 3");
        let done = run_sync(&dir, &["commit", "-m", "test"], Duration::from_secs(30));
        assert_eq!(done.ended, Ended::Exited);
        assert_eq!(done.code, Some(1));
        assert!(done.output.contains("step one") && done.output.contains("step two"));
        let hooks = vec!["pre-commit".to_owned()];
        let found = crate::git::checks::classify("commit", &done.output, &hooks);
        assert_eq!(found.kind, crate::git::checks::FailureKind::Hook);
        // No commit was made.
        let head = std::process::Command::new("git").arg("-C").arg(&dir).args(["rev-parse", "HEAD"]).output().unwrap();
        assert!(!head.status.success());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_slow_hook_that_keeps_printing_is_not_timed_out() {
        // Takes about 6 seconds, with a 3 second silence limit. It prints every second.
        let dir = with_hook("chatty", "for i in 1 2 3 4 5 6; do echo tick $i; sleep 1; done\nexit 0");
        let done = run_sync(&dir, &["commit", "-m", "test"], Duration::from_secs(3));
        assert_eq!(done.ended, Ended::Exited);
        assert_eq!(done.code, Some(0));
        assert!(done.elapsed_ms >= 5000, "took {} ms", done.elapsed_ms);
        assert!(done.output.contains("tick 6"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_silent_hook_times_out_and_its_process_tree_dies() {
        let dir = with_hook("silent", "sleep 8\ntouch ../marker-silent\nexit 0");
        let marker = dir.parent().unwrap().join("marker-silent");
        let _ = std::fs::remove_file(&marker);
        let done = run_sync(&dir, &["commit", "-m", "test"], Duration::from_secs(2));
        assert_eq!(done.ended, Ended::TimedOut);
        assert_eq!(done.code, None);
        assert!(done.elapsed_ms < 7000, "took {} ms", done.elapsed_ms);
        // If the hook's `sleep` had survived, the marker would appear after 8 seconds.
        std::thread::sleep(Duration::from_secs(9));
        assert!(!marker.exists(), "the hook kept running after the timeout");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn cancel_stops_the_hook_and_its_children() {
        let dir = with_hook("cancel", "sleep 8\ntouch ../marker-cancel\nexit 0");
        let marker = dir.parent().unwrap().join("marker-cancel");
        let _ = std::fs::remove_file(&marker);
        let runtime = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
        let done = runtime.block_on(async {
            let canceller = tokio::spawn(async {
                tokio::time::sleep(Duration::from_millis(1500)).await;
                cancel("test-cancel");
            });
            let result =
                run_streamed(None, Some("test-cancel"), &dir, &commit_args(), Duration::from_secs(60)).await.unwrap();
            canceller.await.unwrap();
            result
        });
        assert_eq!(done.ended, Ended::Cancelled);
        assert!(done.elapsed_ms < 6000, "took {} ms", done.elapsed_ms);
        std::thread::sleep(Duration::from_secs(9));
        assert!(!marker.exists(), "the hook kept running after cancel");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn write_commands_are_recognised() {
        assert!(is_write(&["commit".to_owned()]));
        assert!(is_write(&["push".to_owned(), "-u".to_owned()]));
        assert!(!is_write(&["status".to_owned()]));
        assert!(!is_write(&[]));
    }

    #[test]
    fn describe_hides_messages() {
        let args = ["commit".to_owned(), "-m".to_owned(), "secret words".to_owned()];
        assert_eq!(describe(&args), "git commit -m …");
    }
}
