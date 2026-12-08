use std::sync::atomic::{AtomicBool, Ordering};

use tauri::image::Image;
use tauri::{AppHandle, Manager};

use crate::dev_marker;
use crate::error::AppError;

/// Whether something needs attention now. The tray reads it when it draws the icon.
#[derive(Default)]
pub struct Attention(pub AtomicBool);

/// Show or clear the sign that something waits for the user: an overlay dot on the taskbar icon
/// on Windows, a badge count elsewhere.
///
/// A debug build also carries a DEV marker on its icon. The two share the icon like this:
/// - Taskbar overlay (Windows): one slot. The red dot takes it while something needs attention.
///   The DEV marker is in the slot at all other times, so it returns when attention clears.
/// - Dock (macOS): the badge count shows while something needs attention. The label "DEV" shows
///   at all other times.
/// - Tray icon: always has the marker, and also the red dot while something needs attention.
///
/// A release build has no marker and works as before.
#[tauri::command]
#[specta::specta]
pub fn set_attention(app: AppHandle, on: bool, count: u32) -> Result<(), AppError> {
    app.state::<Attention>().0.store(on, Ordering::Relaxed);
    refresh_tray(&app);
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    apply(&window, on, count)
}

/// Show the marker at start, before the first attention message arrives. Debug builds only.
pub fn init(app: &AppHandle) {
    if !dev_marker::DEV_BUILD {
        return;
    }
    refresh_tray(app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = apply(&window, false, 0);
    }
}

fn io(error: tauri::Error) -> AppError {
    AppError::Io(error.to_string())
}

#[cfg(windows)]
fn apply(window: &tauri::WebviewWindow, on: bool, _count: u32) -> Result<(), AppError> {
    let icon = if on {
        Some(Image::from_bytes(include_bytes!("../../icons/attention-dot.png")).map_err(io)?)
    } else if dev_marker::DEV_BUILD {
        let marker = dev_marker::overlay();
        Some(Image::new_owned(marker.data, marker.width, marker.height))
    } else {
        None
    };
    window.set_overlay_icon(icon).map_err(io)
}

#[cfg(not(windows))]
fn apply(window: &tauri::WebviewWindow, on: bool, count: u32) -> Result<(), AppError> {
    window.set_badge_count(on.then_some(i64::from(count))).map_err(io)?;
    #[cfg(target_os = "macos")]
    if !on && dev_marker::DEV_BUILD {
        window.set_badge_label(Some("DEV".to_string())).map_err(io)?;
    }
    Ok(())
}

/// Draw the tray icon again. A release build leaves the tray as it is.
pub fn refresh_tray(app: &AppHandle) {
    if !dev_marker::DEV_BUILD {
        return;
    }
    let (Some(tray), Some(base)) = (app.tray_by_id("main"), app.default_window_icon()) else {
        return;
    };
    let on = app.state::<Attention>().0.load(Ordering::Relaxed);
    let icon = dev_marker::tray_icon(base.rgba(), base.width(), base.height(), on);
    let _ = tray.set_icon(Some(Image::new_owned(icon.data, icon.width, icon.height)));
}
