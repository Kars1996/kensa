use std::path::Path;
use std::time::{Duration, Instant};

use tokio::process::Command;

use crate::devtools;
use crate::error::{AppError, AppResult};

const GIT_TIMEOUT: Duration = Duration::from_secs(60);

/// Show a command in the dev log without message text. Commit messages stay out of logs.
fn describe(args: &[String]) -> String {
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

/// Run the user's own `git` so their config, hooks, credentials and signing apply.
/// `ok_codes` lists exit codes that are not errors. `git diff --no-index` exits with 1 on a difference.
pub async fn run<S: AsRef<str>>(repo: &Path, args: &[S], ok_codes: &[i32]) -> AppResult<String> {
    let args: Vec<String> = args.iter().map(|arg| arg.as_ref().to_owned()).collect();
    let mut command = Command::new("git");
    command
        .arg("-C")
        .arg(repo)
        .args(["-c", "core.quotepath=false", "-c", "color.ui=false"])
        .args(&args)
        // Never wait for a password prompt that has no window.
        .env("GIT_TERMINAL_PROMPT", "0")
        // Reads must not take the index lock. A status poll then never blocks the user's own git.
        .env("GIT_OPTIONAL_LOCKS", "0")
        .kill_on_drop(true);
    // Stop a console window from flashing on Windows.
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);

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
    devtools::record("git", describe(&args), started_at, elapsed, error_text.as_deref());
    outcome
}
