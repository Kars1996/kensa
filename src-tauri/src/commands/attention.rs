use tauri::{AppHandle, Manager};

use crate::error::AppError;

/// Show or clear the sign that something waits for the user: an overlay dot on the taskbar icon
/// on Windows, a badge count elsewhere.
#[tauri::command]
#[specta::specta]
pub fn set_attention(app: AppHandle, on: bool, count: u32) -> Result<(), AppError> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    #[cfg(windows)]
    {
        let _ = count;
        let icon = if on {
            Some(
                tauri::image::Image::from_bytes(include_bytes!("../../icons/attention-dot.png"))
                    .map_err(|error| AppError::Io(error.to_string()))?,
            )
        } else {
            None
        };
        window
            .set_overlay_icon(icon)
            .map_err(|error| AppError::Io(error.to_string()))?;
    }
    #[cfg(not(windows))]
    {
        window
            .set_badge_count(on.then_some(i64::from(count)))
            .map_err(|error| AppError::Io(error.to_string()))?;
    }
    Ok(())
}
