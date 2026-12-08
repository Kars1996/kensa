use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::time::{Duration, Instant};

use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Rect, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

/// Whether closing the window hides it to the tray instead of quitting.
#[derive(Default)]
pub struct CloseToTray(pub AtomicBool);

/// When the tray icon was last clicked, and when a tray window last hid because it lost focus.
/// Windows moves the focus to the taskbar during a click on the icon. These times tell that
/// focus loss apart from the user clicking somewhere else.
#[derive(Default)]
pub struct TrayClicks {
    clicked: Mutex<Option<Instant>>,
    blurred: Mutex<Option<(Instant, String)>>,
    shown: Mutex<Option<(Instant, String)>>,
    /// The popover height the page last asked for, in logical pixels. The next opening starts there.
    popover_height: AtomicU32,
    /// Whether the popover opened above the icon, so it grows and shrinks from its bottom edge.
    opens_up: AtomicBool,
}

impl TrayClicks {
    fn click(&self) {
        if let Ok(mut guard) = self.clicked.lock() {
            *guard = Some(Instant::now());
        }
    }

    fn clicked_within(&self, span: Duration) -> bool {
        self.clicked
            .lock()
            .ok()
            .and_then(|guard| *guard)
            .is_some_and(|at| at.elapsed() < span)
    }

    fn show(&self, label: &str) {
        if let Ok(mut guard) = self.shown.lock() {
            *guard = Some((Instant::now(), label.to_string()));
        }
    }

    fn shown_within(&self, label: &str, span: Duration) -> bool {
        self.shown
            .lock()
            .ok()
            .and_then(|guard| guard.clone())
            .is_some_and(|(at, name)| name == label && at.elapsed() < span)
    }

    fn blur(&self, label: &str) {
        if let Ok(mut guard) = self.blurred.lock() {
            *guard = Some((Instant::now(), label.to_string()));
        }
    }

    fn blurred_within(&self, label: &str, span: Duration) -> bool {
        self.blurred
            .lock()
            .ok()
            .and_then(|guard| guard.clone())
            .is_some_and(|(at, name)| name == label && at.elapsed() < span)
    }
}

/// A focus loss this soon after a click on the icon, or after the window opened, belongs to the
/// click. On Windows the shell takes the focus back for a moment after a right click, which made
/// the menu open and close at once.
const CLICK_GRACE: Duration = Duration::from_millis(150);
/// A click on the icon this soon after a focus-loss hide closes the window and does not reopen it.
const REOPEN_GUARD: Duration = Duration::from_millis(300);

const POPOVER: &str = "tray";
const MENU: &str = "traymenu";

/// Bring the main window back from the tray or the taskbar.
pub fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Hide the popover and the menu.
pub fn hide_popovers(app: &AppHandle) {
    for label in [POPOVER, MENU] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.hide();
        }
    }
}

/// Add the tray icon. A left click opens the "Waiting on you" popover. A right click opens a small
/// menu in a window of the same kind.
///
/// The menu is a web window and not a native menu. On Windows a native tray menu closes at once
/// when the popover steals the focus during the same click. The two windows share one set of
/// rules for focus, which the native menu cannot do.
pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("Kensa")
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            let TrayIconEvent::Click {
                button,
                button_state,
                rect,
                ..
            } = event
            else {
                return;
            };
            let app = tray.app_handle();
            // Both the press and the release count. The focus moves on the press.
            app.state::<TrayClicks>().click();
            // A right click closes the popover at once, on the press, so only one window is up
            // when the menu opens on the release.
            if button == MouseButton::Right && button_state == MouseButtonState::Down {
                hide_window(app, POPOVER);
            }
            if button_state != MouseButtonState::Up {
                return;
            }
            match button {
                MouseButton::Left => {
                    hide_window(app, MENU);
                    toggle(app, POPOVER, rect);
                }
                MouseButton::Right => {
                    hide_window(app, POPOVER);
                    toggle(app, MENU, rect);
                }
                _ => {}
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

const POPOVER_WIDTH: f64 = 380.0;
/// The popover fits its content between these heights. It scrolls past the largest.
const POPOVER_MIN_HEIGHT: f64 = 200.0;
const POPOVER_MAX_HEIGHT: f64 = 560.0;
/// The height of the first opening, before the page has measured itself.
const POPOVER_START_HEIGHT: f64 = 320.0;
const MENU_WIDTH: f64 = 264.0;
const MENU_HEIGHT: f64 = 172.0;

fn hide_window(app: &AppHandle, label: &str) {
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.hide();
    }
}

/// Show one of the two windows next to the tray icon, or hide it when it is already up.
fn toggle(app: &AppHandle, label: &str, icon: Rect) {
    if let Some(window) = app.get_webview_window(label)
        && window.is_visible().unwrap_or(false)
    {
        let _ = window.hide();
        return;
    }
    // The press of this click already took the focus from the window, and it hid. Do not reopen it.
    if app
        .state::<TrayClicks>()
        .blurred_within(label, REOPEN_GUARD)
    {
        return;
    }
    let (url, width, height) = if label == MENU {
        ("tray?menu", MENU_WIDTH, MENU_HEIGHT)
    } else {
        let saved = app.state::<TrayClicks>().popover_height.load(Ordering::Relaxed);
        let height = if saved == 0 { POPOVER_START_HEIGHT } else { f64::from(saved) };
        ("tray", POPOVER_WIDTH, height)
    };
    let window = app.get_webview_window(label).or_else(|| {
        WebviewWindowBuilder::new(app, label, WebviewUrl::App(url.into()))
            .inner_size(width, height)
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
        // The window could not open, so the icon does what it did before.
        show_main(app);
        return;
    };
    let _ = window.set_size(LogicalSize::new(width, height));
    let opens_up = place(&window, icon, width, height);
    app.state::<TrayClicks>().opens_up.store(opens_up, Ordering::Relaxed);
    app.state::<TrayClicks>().show(label);
    let _ = window.show();
    let _ = window.set_focus();
    refocus(app, label);
}

/// The shell can take the focus right after the window opens. Ask for it again once the click is
/// over, so the window is the one that has it and a later click elsewhere closes it.
fn refocus(app: &AppHandle, label: &str) {
    let app = app.clone();
    let label = label.to_string();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(60)).await;
        if let Some(window) = app.get_webview_window(&label)
            && window.is_visible().unwrap_or(false)
            && !window.is_focused().unwrap_or(true)
        {
            let _ = window.set_focus();
        }
    });
}

/// Put the window beside the icon, inside the screen the icon is on.
/// Returns true when the window sits above the icon.
fn place(window: &WebviewWindow, icon: Rect, width: f64, height: f64) -> bool {
    let scale = window.scale_factor().unwrap_or(1.0);
    let at: PhysicalPosition<f64> = icon.position.to_physical(scale);
    let size: PhysicalSize<f64> = icon.size.to_physical(scale);
    let width = width * scale;
    let height = height * scale;
    let gap = 8.0 * scale;
    let mut x = at.x + size.width / 2.0 - width / 2.0;
    // A tray at the bottom of the screen opens upward. One at the top (the macOS menu bar) opens down.
    let mut y = at.y - height - gap;
    let opens_up = y >= 0.0;
    if !opens_up {
        y = at.y + size.height + gap;
    }
    if let Ok(Some(monitor)) = window.current_monitor() {
        let origin = monitor.position();
        let extent = monitor.size();
        let right = f64::from(origin.x) + f64::from(extent.width);
        x = x.min(right - width - gap).max(f64::from(origin.x) + gap);
    }
    let _ = window.set_position(PhysicalPosition::new(x, y));
    opens_up
}

/// Fit the popover to its content. The page measures itself and calls this, so the window has no
/// empty space under the list. The edge next to the icon stays where it is.
#[tauri::command]
#[specta::specta]
pub fn fit_tray(app: AppHandle, height: f64) {
    let Some(window) = app.get_webview_window(POPOVER) else {
        return;
    };
    let height = height.clamp(POPOVER_MIN_HEIGHT, POPOVER_MAX_HEIGHT).round();
    let clicks = app.state::<TrayClicks>();
    clicks.popover_height.store(height as u32, Ordering::Relaxed);
    let scale = window.scale_factor().unwrap_or(1.0);
    let (Ok(at), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return;
    };
    let target = (height * scale).round() as i32;
    if target == size.height as i32 {
        return;
    }
    let _ = window.set_size(LogicalSize::new(POPOVER_WIDTH, height));
    if clicks.opens_up.load(Ordering::Relaxed) {
        let bottom = at.y + size.height as i32;
        let _ = window.set_position(PhysicalPosition::new(at.x, bottom - target));
    }
}

/// Close the popover and the menu without bringing the main window forward.
#[tauri::command]
#[specta::specta]
pub fn hide_tray(app: AppHandle) {
    hide_popovers(&app);
}

/// Bring the main window forward. The popover calls this and then closes itself.
#[tauri::command]
#[specta::specta]
pub fn show_main_window(app: AppHandle) {
    show_main(&app);
    hide_popovers(&app);
}

/// Quit Kensa. The tray menu calls this.
#[tauri::command]
#[specta::specta]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// Hide to the tray on close when the user asked for that.
pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    // The popover and the menu close when the user clicks anywhere else.
    if window.label() == POPOVER || window.label() == MENU {
        if let WindowEvent::Focused(false) = event {
            let app = window.app_handle();
            let clicks = app.state::<TrayClicks>();
            let label = window.label();
            // Ignore the loss that the click on the icon or the opening itself caused. Ask for the
            // focus back. If the window never gets it, a click on the icon still closes it.
            if clicks.clicked_within(CLICK_GRACE) || clicks.shown_within(label, CLICK_GRACE) {
                refocus(app, label);
                return;
            }
            clicks.blur(label);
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
    app.state::<CloseToTray>()
        .0
        .store(enabled, Ordering::Relaxed);
}
