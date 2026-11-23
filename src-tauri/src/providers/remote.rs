use std::path::Path;
use std::time::{Duration, Instant};

use base64::Engine;
use serde::Serialize;
use specta::Type;
use tokio::process::Command;

use crate::devtools;
use crate::error::{AppError, AppResult};

/// A repository on a host that the user could clone.
#[derive(Debug, Clone, Serialize, serde::Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRepo {
    pub full_name: String,
    pub description: String,
    pub http_url: String,
    pub ssh_url: String,
}

/// A person found on a host, with an address to credit them by.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PersonHit {
    pub name: String,
    pub email: String,
    /// The host the person was found on, such as `gitlab.com`.
    pub host: String,
}

const CLONE_TIMEOUT: Duration = Duration::from_secs(20 * 60);

/// The folder name git would pick for a clone address.
pub fn folder_name(url: &str) -> String {
    let last = url
        .trim_end_matches('/')
        .rsplit(['/', ':'])
        .next()
        .unwrap_or_default();
    last.strip_suffix(".git").unwrap_or(last).to_owned()
}

/// Clone with the user's own `git`. A token goes in a header for this one command only, so it
/// never reaches `.git/config` or the dev log.
pub async fn clone(url: &str, dest: &Path, login: Option<(&str, &str)>) -> AppResult<()> {
    let mut command = Command::new("git");
    if let Some((user, token)) = login {
        let encoded = base64::engine::general_purpose::STANDARD.encode(format!("{user}:{token}"));
        // Through the environment, so the token is not in the process list. Needs git 2.31.
        command
            .env("GIT_CONFIG_COUNT", "1")
            .env("GIT_CONFIG_KEY_0", "http.extraHeader")
            .env("GIT_CONFIG_VALUE_0", format!("Authorization: Basic {encoded}"));
    }
    command
        .args(["clone", "--", url])
        .arg(dest)
        .env("GIT_TERMINAL_PROMPT", "0")
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);

    let started_at = devtools::now_ms();
    let timer = Instant::now();
    let result = tokio::time::timeout(CLONE_TIMEOUT, command.output()).await;
    let elapsed = timer.elapsed().as_secs_f64() * 1000.0;
    let outcome = match result {
        Err(_) => Err(AppError::Git("The clone took too long and was stopped.".to_owned())),
        Ok(Err(error)) => Err(AppError::Git(format!("could not run git: {error}"))),
        Ok(Ok(output)) if output.status.success() => Ok(()),
        Ok(Ok(output)) => {
            let text = String::from_utf8_lossy(&output.stderr).trim().to_owned();
            Err(AppError::Git(if text.is_empty() {
                "git could not clone that address.".to_owned()
            } else {
                text
            }))
        }
    };
    devtools::record(
        "git",
        format!("git clone {url}"),
        started_at,
        elapsed,
        outcome.as_ref().err().map(ToString::to_string).as_deref(),
    );
    outcome
}
