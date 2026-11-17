#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // The frame plugin adds the native Snap Layouts overlay over the maximise button. The UI draws the controls. It does nothing on macOS.
    let builder = builder.plugin(
        tauri_plugin_frame::FramePluginBuilder::new()
            .auto_titlebar(true)
            .titlebar_height(40)
            .button_width(46)
            .close_hover_bg("rgba(196,43,28,1)")
            .button_hover_bg("rgba(255,255,255,0.08)")
            .build(),
    );

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
