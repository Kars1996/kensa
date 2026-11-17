use crate::devtools::{self, LogEntry};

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
