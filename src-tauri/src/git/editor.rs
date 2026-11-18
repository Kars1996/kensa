use std::path::Path;
use std::time::Duration;

use tokio::process::Command;

use crate::error::{AppError, AppResult};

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
