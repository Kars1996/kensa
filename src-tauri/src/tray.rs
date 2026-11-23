use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Rect, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};

/// Whether closing the window hides it to the tray instead of quitting.
#[derive(Default)]
pub struct CloseToTray(pub AtomicBool);

/// Bring the main window back from the tray or the taskbar.
pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Add the tray icon and its menu. The two quiet actions are sent to the UI, which owns the
/// snooze and pause settings.
pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Kensa", true, None::<&str>)?;
    let snooze = MenuItem::with_id(app, "snooze-all", "Snooze all until morning", true, None::<&str>)?;
    let pause = MenuItem::with_id(app, "pause", "Pause notifications for 1 hour", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Kensa", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&open, &PredefinedMenuItem::separator(app)?, &snooze, &pause, &PredefinedMenuItem::separator(app)?, &quit],
    )?;
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Kensa")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "snooze-all" => {
                let _ = app.emit("tray-snooze-all", ());
            }
            "pause" => {
                let _ = app.emit("tray-pause", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                rect,
                ..
            } = event
            {
                toggle_popover(tray.app_handle(), rect);
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

const POPOVER_WIDTH: f64 = 380.0;
const POPOVER_HEIGHT: f64 = 470.0;

/// Show the "Waiting on you" popover next to the tray icon, or hide it when it is already up.
fn toggle_popover(app: &AppHandle, icon: Rect) {
    if let Some(window) = app.get_webview_window("tray") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
            return;
        }
    }
    let window = app.get_webview_window("tray").or_else(|| {
        WebviewWindowBuilder::new(app, "tray", WebviewUrl::App("tray".into()))
            .inner_size(POPOVER_WIDTH, POPOVER_HEIGHT)
            .decorations(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible(false)
            .shadow(true)
            .build()
            .ok()
    });
    let Some(window) = window else {
        // The popover could not open, so the icon does what it did before.
        show_main(app);
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let at: PhysicalPosition<f64> = icon.position.to_physical(scale);
    let size: PhysicalSize<f64> = icon.size.to_physical(scale);
    let width = POPOVER_WIDTH * scale;
    let height = POPOVER_HEIGHT * scale;
    let gap = 8.0 * scale;
    let mut x = at.x + size.width / 2.0 - width / 2.0;
    // A tray at the bottom of the screen opens upward. One at the top (the macOS menu bar) opens down.
    let mut y = at.y - height - gap;
    if y < 0.0 {
        y = at.y + size.height + gap;
    }
    // Keep it on the screen the icon is on.
    if let Ok(Some(monitor)) = window.current_monitor() {
        let origin = monitor.position();
        let extent = monitor.size();
        let right = f64::from(origin.x) + f64::from(extent.width);
        x = x.min(right - width - gap).max(f64::from(origin.x) + gap);
    }
    let _ = window.set_position(PhysicalPosition::new(x, y));
    let _ = window.show();
    let _ = window.set_focus();
}

/// Close the popover without bringing the main window forward.
#[tauri::command]
#[specta::specta]
pub fn hide_tray(app: AppHandle) {
    if let Some(popover) = app.get_webview_window("tray") {
        let _ = popover.hide();
    }
}

/// Bring the main window forward. The popover calls this and then closes itself.
#[tauri::command]
#[specta::specta]
pub fn show_main_window(app: AppHandle) {
    show_main(&app);
    if let Some(popover) = app.get_webview_window("tray") {
        let _ = popover.hide();
    }
}

/// Hide to the tray on close when the user asked for that.
pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    // The popover closes when the user clicks anywhere else.
    if window.label() == "tray" {
        if let WindowEvent::Focused(false) = event {
            let _ = window.hide();
        }
        return;
    }
    if let WindowEvent::CloseRequested { api, .. } = event {
        let state = window.app_handle().state::<CloseToTray>();
        if state.0.load(Ordering::Relaxed) {
            api.prevent_close();
            let _ = window.hide();
        }
    }
}

/// Turn close-to-tray on or off. The UI calls this at start and whenever the setting changes.
#[tauri::command]
#[specta::specta]
pub fn set_close_to_tray(app: AppHandle, enabled: bool) {
    app.state::<CloseToTray>().0.store(enabled, Ordering::Relaxed);
}
