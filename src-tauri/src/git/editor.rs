use std::path::Path;
use std::time::Duration;

use tokio::process::Command;

use crate::error::{AppError, AppResult};

/// An editor found on this computer, or not.
#[derive(Debug, Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct EditorInfo {
    pub id: String,
    pub installed: bool,
    pub version: Option<String>,
}

/// The first line a program prints for `--version`, or `None` when it is not on the PATH.
async fn version_of(program: &str) -> Option<String> {
    #[cfg(windows)]
    let mut command = {
        let mut command = Command::new("cmd");
        command.args(["/C", program, "--version"]);
        command.creation_flags(0x0800_0000);
        command
    };
    #[cfg(not(windows))]
    let mut command = {
        let mut command = Command::new(program);
        command.arg("--version");
        command
    };
    let output = tokio::time::timeout(Duration::from_secs(4), command.output()).await.ok()?.ok()?;
    if !output.status.success() {
        return None;
    }
    String::from_utf8_lossy(&output.stdout).lines().next().map(|line| line.trim().to_owned())
}

/// Which of the supported editors are installed, and their versions.
pub async fn detect() -> Vec<EditorInfo> {
    let mut found = Vec::new();
    for id in ["code", "cursor", "zed"] {
        let version = version_of(id).await;
        found.push(EditorInfo { id: id.to_owned(), installed: version.is_some(), version });
    }
    found
}

/// Where Git is and which version it is.
pub async fn git_info() -> (Option<String>, Option<String>) {
    let version = version_of("git").await;
    #[cfg(windows)]
    let finder = "where";
    #[cfg(not(windows))]
    let finder = "which";
    let mut command = Command::new(finder);
    command.arg("git");
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let path = command
        .output()
        .await
        .ok()
        .and_then(|output| String::from_utf8_lossy(&output.stdout).lines().next().map(str::to_owned));
    (path, version)
}

/// Open `target` in an editor from the command line. The command is looked up on the user's PATH.
pub async fn open(editor: &str, custom: &str, target: &Path, line: Option<u32>) -> AppResult<()> {
    let target_text = target.to_string_lossy().into_owned();
    let with_line = |separator: &str| match line {
        Some(line) => format!("{target_text}{separator}{line}"),
        None => target_text.clone(),
    };
    let (program, args): (String, Vec<String>) = match editor {
        "code" | "cursor" => {
            let args = match line {
                Some(_) => vec!["-g".to_owned(), with_line(":")],
                None => vec![target_text.clone()],
            };
            (editor.to_owned(), args)
        }
        "zed" => ("zed".to_owned(), vec![with_line(":")]),
        "custom" => {
            let command = custom.trim();
            if command.is_empty() {
                return Err(AppError::InvalidInput(
                    "Enter the command for your editor in Settings.".to_owned(),
                ));
            }
            let has_path = command.contains("{path}");
            let filled = command
                .replace("{path}", &target_text)
                .replace("{line}", &line.unwrap_or(1).to_string());
            let mut parts = filled.split_whitespace().map(str::to_owned);
            let program = parts.next().unwrap_or_default();
            let mut args: Vec<String> = parts.collect();
            if !has_path {
                args.push(target_text.clone());
            }
            (program, args)
        }
        other => {
            return Err(AppError::InvalidInput(format!("Kensa does not know the editor {other}.")));
        }
    };

    // On Windows the editor is started through cmd.exe, which reads these characters as commands.
    // A folder called `a&calc` must not run anything.
    #[cfg(windows)]
    if args.iter().any(|arg| arg.contains(['&', '|', '<', '>', '^', '%', '"'])) {
        return Err(AppError::InvalidInput(
            "That path has a character the editor launcher cannot pass safely. Rename the folder or open it yourself.".to_owned(),
        ));
    }

    // On Windows an editor is usually a .cmd script, which only a shell can start.
    #[cfg(windows)]
    let mut command = {
        let mut command = Command::new("cmd");
        command.arg("/C").arg(&program).args(&args);
        command.creation_flags(0x0800_0000);
        command
    };
    #[cfg(not(windows))]
    let mut command = {
        let mut command = Command::new(&program);
        command.args(&args);
        command
    };
    command.kill_on_drop(true);
    match tokio::time::timeout(Duration::from_secs(10), command.output()).await {
        Err(_) => Ok(()),
        Ok(Err(error)) => Err(AppError::Git(format!("could not start {program}: {error}"))),
        Ok(Ok(output)) if output.status.success() => Ok(()),
        Ok(Ok(output)) => {
            let text = String::from_utf8_lossy(&output.stderr).trim().to_owned();
            Err(AppError::Git(if text.is_empty() {
                format!("{program} is not installed or is not on your PATH.")
            } else {
                text
            }))
        }
    }
}
