use std::collections::VecDeque;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Emitter};

/// The most log lines kept in memory.
const MAX_ENTRIES: usize = 500;
/// The longest detail text kept for one entry.
const MAX_DETAIL: usize = 600;

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: u32,
    /// Start time in Unix milliseconds.
    pub at: f64,
    pub kind: String,
    pub command: String,
    pub duration_ms: f64,
    pub ok: bool,
    /// Error text from a failed command.
    pub detail: Option<String>,
}

static ENTRIES: OnceLock<Mutex<VecDeque<LogEntry>>> = OnceLock::new();
static NEXT_ID: AtomicU32 = AtomicU32::new(1);
static HANDLE: OnceLock<AppHandle> = OnceLock::new();

/// Give the log a handle, so each new line can tell the UI.
pub fn set_handle(handle: AppHandle) {
    let _ = HANDLE.set(handle);
}

fn entries() -> &'static Mutex<VecDeque<LogEntry>> {
    ENTRIES.get_or_init(|| Mutex::new(VecDeque::new()))
}

/// Unix time in milliseconds.
pub fn now_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|time| time.as_millis() as f64)
        .unwrap_or(0.0)
}

/// Add one line to the dev log. Release builds keep no log.
pub fn record(kind: &str, command: String, started_at: f64, duration_ms: f64, error: Option<&str>) {
    if !cfg!(debug_assertions) {
        return;
    }
    let entry = LogEntry {
        id: NEXT_ID.fetch_add(1, Ordering::Relaxed),
        at: started_at,
        kind: kind.to_owned(),
        command,
        duration_ms,
        ok: error.is_none(),
        detail: error.map(|text| text.chars().take(MAX_DETAIL).collect()),
    };
    if let Ok(mut list) = entries().lock() {
        if list.len() == MAX_ENTRIES {
            list.pop_front();
        }
        list.push_back(entry);
    }
    if let Some(handle) = HANDLE.get() {
        let _ = handle.emit("dev:log", ());
    }
}

pub fn all() -> Vec<LogEntry> {
    entries()
        .lock()
        .map(|list| list.iter().cloned().collect())
        .unwrap_or_default()
}

pub fn clear() {
    if let Ok(mut list) = entries().lock() {
        list.clear();
    }
}
