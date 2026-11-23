use crate::error::AppError;

const KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
const NAME: &str = "Kensa";

/// Whether Kensa starts when the user signs in to Windows.
#[tauri::command]
#[specta::specta]
pub fn get_autostart() -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("reg")
            .args(["query", KEY, "/v", NAME])
            .creation_flags(0x0800_0000)
            .output()
            .map(|output| output.status.success())
            .unwrap_or(false)
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Start Kensa when the user signs in, or stop doing so. This is the same entry the installer
/// offers to add, so the two always agree.
#[tauri::command]
#[specta::specta]
pub fn set_autostart(enabled: bool, minimized: bool) -> Result<(), AppError> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut command = std::process::Command::new("reg");
        if enabled {
            let exe = std::env::current_exe().map_err(|error| AppError::Io(error.to_string()))?;
            command.args([
                "add",
                KEY,
                "/v",
                NAME,
                "/t",
                "REG_SZ",
                "/d",
                &format!("\"{}\"{}", exe.display(), if minimized { " --minimized" } else { "" }),
                "/f",
            ]);
        } else {
            command.args(["delete", KEY, "/v", NAME, "/f"]);
        }
        let output = command
            .creation_flags(0x0800_0000)
            .output()
            .map_err(|error| AppError::Io(error.to_string()))?;
        // Deleting an entry that is not there is not a failure.
        if !output.status.success() && enabled {
            return Err(AppError::Io("Windows would not save the start-up entry.".to_owned()));
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (enabled, minimized);
        Err(AppError::InvalidInput("Starting at sign-in is set up on Windows only for now.".to_owned()))
    }
}
