use crate::error::AppError;

#[cfg(windows)]
const KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const NAME: &str = "Kensa";

/// The argument the start-up entry passes, so Kensa can tell a start at sign-in from a manual one.
pub const AUTOSTART_ARG: &str = "--autostart";
/// The argument older versions wrote to the entry. It only ever came from the entry too.
const LEGACY_ARG: &str = "--minimized";

/// Whether these launch arguments come from the start-up entry.
pub fn is_autostart_launch<S: AsRef<str>>(args: &[S]) -> bool {
    args.iter().any(|arg| matches!(arg.as_ref(), AUTOSTART_ARG | LEGACY_ARG))
}

/// Whether this launch stays hidden in the tray. Only a start at sign-in can, and only when the
/// user left the setting on. A manual launch always opens the window.
pub fn start_hidden<S: AsRef<str>>(args: &[S], setting: bool) -> bool {
    setting && is_autostart_launch(args)
}

/// Give an existing start-up entry the argument, so users from older versions get the setting.
pub fn refresh_entry() {
    #[cfg(windows)]
    {
        use crate::util::NoWindow;
        let Ok(output) = std::process::Command::new("reg")
            .args(["query", KEY, "/v", NAME])
            .no_window()
            .output()
        else {
            return;
        };
        if output.status.success() && !String::from_utf8_lossy(&output.stdout).contains(AUTOSTART_ARG) {
            let _ = set_autostart(true);
        }
    }
}

/// Turn start at sign-in on the first time Kensa runs. The user can turn it off in Settings, and
/// the saved flag stops this from turning it on again.
pub async fn enable_on_first_run(db: &sqlx::SqlitePool) {
    const FLAG: &str = "autostartInitialised";
    let Ok(saved) = crate::store::settings::all(db).await else {
        return;
    };
    if saved.contains_key(FLAG) {
        return;
    }
    let _ = set_autostart(true);
    let _ = crate::store::settings::set(db, FLAG, "true").await;
}

/// Whether Kensa starts when the user signs in to Windows.
#[tauri::command]
#[specta::specta]
pub fn get_autostart() -> bool {
    #[cfg(windows)]
    {
        use crate::util::NoWindow;
        std::process::Command::new("reg")
            .args(["query", KEY, "/v", NAME])
            .no_window()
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
pub fn set_autostart(enabled: bool) -> Result<(), AppError> {
    #[cfg(windows)]
    {
        use crate::util::NoWindow;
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
                &format!("\"{}\" {AUTOSTART_ARG}", exe.display()),
                "/f",
            ]);
        } else {
            command.args(["delete", KEY, "/v", NAME, "/f"]);
        }
        let output = command
            .no_window()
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
        let _ = enabled;
        Err(AppError::InvalidInput("Starting at sign-in is set up on Windows only for now.".to_owned()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_manual_launch_never_hides() {
        assert!(!start_hidden::<&str>(&[], true));
        assert!(!start_hidden(&["kensa.exe"], true));
    }

    #[test]
    fn an_autostart_launch_hides_when_the_setting_is_on() {
        assert!(start_hidden(&["kensa.exe", "--autostart"], true));
        assert!(!start_hidden(&["kensa.exe", "--autostart"], false));
    }

    #[test]
    fn the_old_entry_argument_still_counts_as_autostart() {
        assert!(is_autostart_launch(&["kensa.exe", "--minimized"]));
        assert!(!is_autostart_launch(&["kensa.exe", "--other"]));
    }
}
