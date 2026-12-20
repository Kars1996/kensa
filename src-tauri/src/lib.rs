mod tray;
mod commands;
mod dev_marker;
mod devtools;
mod error;
mod git;
mod lsp;
mod providers;
mod secrets;
mod state;
mod store;
mod util;

use tauri::Manager;

use crate::state::AppState;

const BINDINGS_PATH: &str = "../src/lib/bindings.gen.ts";

/// The "Start hidden in the tray when the computer starts" setting. On unless the user turned it off.
fn start_in_tray(state: &AppState) -> bool {
    tauri::async_runtime::block_on(async {
        let saved = match state.db().await {
            Ok(db) => store::settings::all(db).await.unwrap_or_default(),
            Err(_) => return true,
        };
        saved.get("startMinimized").is_none_or(|value| value.trim() != "false")
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let specta = commands::registry::specta_builder();
    // Write the TypeScript bindings on every debug start.
    #[cfg(debug_assertions)]
    specta
        .export(specta_typescript::Typescript::default(), BINDINGS_PATH)
        .expect("failed to export TypeScript bindings");
    // `KENSA_EXPORT_BINDINGS=1 cargo run` writes the bindings and exits before any window opens.
    if std::env::var_os("KENSA_EXPORT_BINDINGS").is_some() {
        return;
    }

    let builder = tauri::Builder::default()
        // Must come first. A second start does not open a second app. It shows the running window.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // A second start by the sign-in entry stays quiet. Any other start brings the window forward.
            if commands::autostart::is_autostart_launch(&args) {
                return;
            }
            tray::hide_popovers(app);
            tray::show_main(app);
        }))
        // Remembers the main window's size, position, maximised and full-screen state. Not the
        // visible flag: closing to the tray hides the window, and the next start must not copy
        // that. Not the frame: the title bar is drawn by the app and the frame plugin owns it.
        // The tray windows place themselves each time.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED
                        | tauri_plugin_window_state::StateFlags::FULLSCREEN,
                )
                .with_denylist(&["tray", "traymenu"])
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        // The frame plugin adds the native Snap Layouts overlay over the maximise button. The UI draws the controls. It does nothing on macOS.
        .plugin(
            tauri_plugin_frame::FramePluginBuilder::new()
                .auto_titlebar(true)
                .titlebar_height(40)
                .button_width(46)
                .close_hover_bg("rgba(196,43,28,1)")
                .button_hover_bg("rgba(255,255,255,0.08)")
                .build(),
        )
        .on_window_event(tray::on_window_event)
        .invoke_handler(specta.invoke_handler())
        .setup(move |app| {
            specta.mount_events(app);
            let data_dir = app.path().app_data_dir()?;
            app.manage(AppState::new(data_dir));
            app.manage(tray::CloseToTray::default());
            app.manage(tray::TrayClicks::default());
            app.manage(commands::attention::Attention::default());
            app.manage(lsp::LspManager::default());
            // Debug builds say so in the window title, so a dev build is never taken for a release.
            #[cfg(debug_assertions)]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Kensa (dev)");
            }
            tray::build(app.handle())?;
            // Debug builds put the DEV marker on the icon and the tray from the start.
            commands::attention::init(app.handle());
            // The window starts hidden (see tauri.conf.json), so it opens in its saved place with
            // no flash. Only a start at sign-in can stay in the tray, and only when the setting is
            // on. A manual start always shows the window.
            if let Some(window) = app.get_webview_window("main") {
                let args: Vec<String> = std::env::args().collect();
                let hidden = commands::autostart::start_hidden(&args, start_in_tray(&app.state::<AppState>()));
                if !hidden {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            // An entry written by an older version gets the sign-in argument.
            std::thread::spawn(commands::autostart::refresh_entry);
            devtools::set_handle(app.handle().clone());
            // Open the database while the window loads, so the first command does not wait for it.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // Old conflict worktrees go first, so they never pile up on disk.
                git::conflicts::cleanup_stale(handle.state::<AppState>().data_dir()).await;
                if let Ok(db) = handle.state::<AppState>().db().await {
                    commands::autostart::enable_on_first_run(db).await;
                }
            });
            Ok(())
        });

    builder
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // Stop the language servers, so no process stays behind.
            if let tauri::RunEvent::Exit = event {
                let manager = app.state::<lsp::LspManager>().inner().clone();
                tauri::async_runtime::block_on(manager.shutdown_all());
            }
        });
}
