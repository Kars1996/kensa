use std::path::Path;
use std::time::{Duration, Instant};

use tokio::process::Command;

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::git::stream::{self, Ended};
use crate::util::NoWindow;

const GIT_TIMEOUT: Duration = Duration::from_secs(60);

/// A `git -C repo` command that never prompts, never takes the index lock for a read and opens no
/// console window. Callers add the arguments.
pub fn command(repo: &Path) -> Command {
    let mut command = Command::new("git");
    command
        .arg("-C")
        .arg(repo)
        // Never wait for a password prompt that has no window.
        .env("GIT_TERMINAL_PROMPT", "0")
        // Reads must not take the index lock. A status poll then never blocks the user's own git.
        .env("GIT_OPTIONAL_LOCKS", "0")
        .kill_on_drop(true);
    command.no_window();
    command
}

/// The stdout bytes of a read, or `None` when git cannot run or fails. For file contents.
pub async fn run_bytes(repo: &Path, args: &[&str]) -> Option<Vec<u8>> {
    let output = command(repo).args(args).output().await.ok()?;
    output.status.success().then_some(output.stdout)
}

/// Run the user's own `git` so their config, hooks, credentials and signing apply.
/// `ok_codes` lists exit codes that are not errors. `git diff --no-index` exits with 1 on a difference.
pub async fn run<S: AsRef<str>>(repo: &Path, args: &[S], ok_codes: &[i32]) -> AppResult<String> {
    let args: Vec<String> = args.iter().map(|arg| arg.as_ref().to_owned()).collect();
    if stream::is_write(&args) {
        return run_write(repo, &args, ok_codes).await;
    }
    let mut command = command(repo);
    command.args(["-c", "core.quotepath=false", "-c", "color.ui=false"]).args(&args);

    let started_at = devtools::now_ms();
    let timer = Instant::now();
    let result = tokio::time::timeout(GIT_TIMEOUT, command.output()).await;
    let elapsed = timer.elapsed().as_secs_f64() * 1000.0;

    let outcome = match result {
        Err(_) => Err(AppError::Git(format!("git {} timed out", args.first().map_or("", String::as_str)))),
        Ok(Err(error)) => Err(AppError::Git(format!("could not run git: {error}"))),
        Ok(Ok(output)) => {
            let code = output.status.code().unwrap_or(-1);
            if code != 0 && !ok_codes.contains(&code) {
                let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
                Err(AppError::Git(if stderr.is_empty() {
                    format!("git exited with code {code}")
                } else {
                    stderr
                }))
            } else {
                Ok(String::from_utf8_lossy(&output.stdout).into_owned())
            }
        }
    };
    let error_text = outcome.as_ref().err().map(ToString::to_string);
    devtools::record("git", stream::describe(&args), started_at, elapsed, error_text.as_deref());
    outcome
}

/// A write can run hooks for minutes. It streams, and is stopped only after a stretch of silence
/// (Settings can change how long), never by a fixed clock.
async fn run_write(repo: &Path, args: &[String], ok_codes: &[i32]) -> AppResult<String> {
    let name = args.first().map_or("", String::as_str);
    let done = stream::run_streamed(None, None, repo, args, stream::inactivity())
        .await
        .map_err(AppError::Git)?;
    match done.ended {
        Ended::TimedOut => Err(AppError::Git(format!(
            "git {name} stopped: nothing was printed for {} minutes. A hook may be stuck.",
            stream::inactivity().as_secs() / 60
        ))),
        Ended::Cancelled => Err(AppError::Git(format!("git {name} was cancelled"))),
        Ended::Exited => {
            let code = done.code.unwrap_or(-1);
            if code != 0 && !ok_codes.contains(&code) {
                let text = done.output.trim().to_owned();
                Err(AppError::Git(if text.is_empty() {
                    format!("git exited with code {code}")
                } else {
                    text
                }))
            } else {
                Ok(done.output)
            }
        }
    }
}
