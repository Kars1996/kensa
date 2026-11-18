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
/// The most of a request or answer body kept for the detail view.
const MAX_BODY: usize = 8000;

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

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HttpEntry {
    pub id: u32,
    /// Start time in Unix milliseconds.
    pub at: f64,
    pub method: String,
    pub host: String,
    pub path: String,
    /// The full address with its query, for the detail view. It never holds a token.
    pub url: String,
    /// Response headers that help debugging, such as rate limits. Never cookies or tokens.
    pub headers: Vec<(String, String)>,
    /// `0` when the request never got an answer.
    pub status: u32,
    pub duration_ms: f64,
    pub size: f64,
    /// The headers Kensa sent. The token shows as hidden.
    #[serde(default)]
    pub request_headers: Vec<(String, String)>,
    /// What Kensa sent, as text. A file upload shows its name and size, not its bytes.
    pub request_body: Option<String>,
    /// What the host answered, as text. Pictures and other binary data show their size only.
    pub response_body: Option<String>,
    /// `net` for a request, `cache` for an answer from the local cache.
    pub from: String,
    pub error: Option<String>,
}

static HTTP: OnceLock<Mutex<VecDeque<HttpEntry>>> = OnceLock::new();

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

/// The parts of a request and its answer that only the detail view needs.
#[derive(Default)]
pub struct Exchange {
    pub request_headers: Vec<(String, String)>,
    pub request_body: Option<String>,
    pub response_body: Option<String>,
}

/// A body as text for the log: JSON pretty-printed, other text as it is, binary data as its size.
pub fn preview(bytes: &[u8], content_type: &str) -> Option<String> {
    if bytes.is_empty() {
        return None;
    }
    let textual = ["json", "text", "xml", "html", "javascript", "x-www-form"]
        .iter()
        .any(|kind| content_type.contains(kind));
    let text = std::str::from_utf8(bytes).ok().filter(|_| textual);
    let Some(text) = text else {
        return Some(format!("[{} bytes of {}]", bytes.len(), if content_type.is_empty() { "data" } else { content_type }));
    };
    let pretty = serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|value| serde_json::to_string_pretty(&value).ok())
        .unwrap_or_else(|| text.to_owned());
    if pretty.chars().count() > MAX_BODY {
        let cut: String = pretty.chars().take(MAX_BODY).collect();
        Some(format!("{cut}\n… {} bytes in all", bytes.len()))
    } else {
        Some(pretty)
    }
}

/// Add one HTTP request to the network log. It holds the path, never tokens.
#[allow(clippy::too_many_arguments)]
pub fn record_http(
    method: &str,
    host: &str,
    url: &str,
    path: &str,
    status: u32,
    started_at: f64,
    duration_ms: f64,
    size: usize,
    headers: Vec<(String, String)>,
    error: Option<&str>,
) {
    record_http_detail(method, host, url, path, status, started_at, duration_ms, size, headers, error, Exchange::default());
}

/// Like `record_http`, with the request headers and the bodies for the detail view.
#[allow(clippy::too_many_arguments)]
pub fn record_http_detail(
    method: &str,
    host: &str,
    url: &str,
    path: &str,
    status: u32,
    started_at: f64,
    duration_ms: f64,
    size: usize,
    headers: Vec<(String, String)>,
    error: Option<&str>,
    exchange: Exchange,
) {
    if !cfg!(debug_assertions) {
        return;
    }
    // Drop the query string. It can hold search words.
    let path = path.split('?').next().unwrap_or(path);
    let entry = HttpEntry {
        id: NEXT_ID.fetch_add(1, Ordering::Relaxed),
        at: started_at,
        method: method.to_owned(),
        host: host.to_owned(),
        path: path.to_owned(),
        url: url.to_owned(),
        headers,
        status,
        duration_ms,
        size: size as f64,
        request_headers: exchange.request_headers,
        request_body: exchange.request_body,
        response_body: exchange.response_body,
        from: "net".to_owned(),
        error: error.map(|text| text.chars().take(MAX_DETAIL).collect()),
    };
    let list = HTTP.get_or_init(|| Mutex::new(VecDeque::new()));
    if let Ok(mut list) = list.lock() {
        if list.len() == MAX_ENTRIES {
            list.pop_front();
        }
        list.push_back(entry);
    }
    if let Some(handle) = HANDLE.get() {
        let _ = handle.emit("dev:network", ());
    }
}

#[cfg(test)]
mod tests {
    use super::preview;

    #[test]
    fn json_is_pretty_printed() {
        let text = preview(br#"{"a":1}"#, "application/json").unwrap();
        assert!(text.contains("\n"));
    }

    #[test]
    fn binary_shows_its_size_only() {
        let text = preview(&[0, 1, 2, 3], "image/png").unwrap();
        assert_eq!(text, "[4 bytes of image/png]");
    }

    #[test]
    fn a_long_body_is_cut() {
        let big = "x".repeat(20_000);
        let text = preview(big.as_bytes(), "text/plain").unwrap();
        assert!(text.len() < 9_000);
        assert!(text.contains("bytes in all"));
    }

    #[test]
    fn empty_is_nothing() {
        assert!(preview(b"", "text/plain").is_none());
    }
}

pub fn all_http() -> Vec<HttpEntry> {
    HTTP.get()
        .and_then(|list| list.lock().ok().map(|list| list.iter().cloned().collect()))
        .unwrap_or_default()
}

pub fn clear_http() {
    if let Some(list) = HTTP.get()
        && let Ok(mut list) = list.lock()
    {
        list.clear();
    }
}
