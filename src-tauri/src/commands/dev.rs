use crate::devtools::{self, HttpEntry, LogEntry};

/// Dev log lines, oldest first. Release builds return none.
#[tauri::command]
#[specta::specta]
pub fn get_dev_logs() -> Vec<LogEntry> {
    devtools::all()
}

#[tauri::command]
#[specta::specta]
pub fn clear_dev_logs() {
    devtools::clear();
}

/// HTTP requests the core made, oldest first. Release builds return none.
#[tauri::command]
#[specta::specta]
pub fn get_network_log() -> Vec<HttpEntry> {
    devtools::all_http()
}

#[tauri::command]
#[specta::specta]
pub fn clear_network_log() {
    devtools::clear_http();
}
