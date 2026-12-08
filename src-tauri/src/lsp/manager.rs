//! Running servers. One server process per (clone folder, server). It starts on the first question,
//! stays while it is used, and stops after a quiet time or when Kensa quits. A server that dies is
//! started again on the next question, up to a limit, and then it is left alone for a while.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokio::process::{Child, Command};

use super::position::path_to_uri;
use super::registry::ServerDef;
use super::rpc::{Rpc, RpcError};

/// A server that nobody asked anything for this long is stopped.
const IDLE_LIMIT: Duration = Duration::from_secs(10 * 60);
const REAP_EVERY: Duration = Duration::from_secs(60);
const INITIALIZE_TIMEOUT: Duration = Duration::from_secs(40);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(3);
/// After this many failed starts in a row, wait before trying again.
const MAX_FAILURES: u32 = 3;
const FAILURE_PAUSE: Duration = Duration::from_secs(60);
/// The server says "the file changed under this request". It is safe to ask again.
const CONTENT_MODIFIED: i64 = -32801;
const SERVER_CANCELLED: i64 = -32802;

/// Why a question got no answer.
#[derive(Debug, Clone, PartialEq)]
pub enum LspFailure {
    /// The server could not start, or it stopped. The text says why.
    Failed(String),
    /// The server did not answer in time.
    Timeout,
}

impl std::fmt::Display for LspFailure {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Failed(message) => write!(f, "{message}"),
            Self::Timeout => write!(f, "The language server did not answer in time."),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Key {
    pub root: PathBuf,
    pub server_id: String,
}

struct Document {
    version: i32,
    text: String,
}

/// One running server and the files it has been told about.
pub struct Session {
    rpc: Rpc,
    child: tokio::sync::Mutex<Option<Child>>,
    documents: Mutex<HashMap<String, Document>>,
    last_used: Mutex<Instant>,
    /// The name and version the server reports about itself.
    pub info: Option<(String, Option<String>)>,
}

/// Where `npm install -g` puts packages. A version manager such as nvm keeps programs on the PATH
/// as shims, so the packages are not beside the program.
async fn global_node_modules(path_var: &str) -> Option<PathBuf> {
    let mut command = if cfg!(windows) {
        let mut command = Command::new("cmd");
        command.args(["/C", "npm", "root", "-g"]);
        command
    } else {
        let mut command = Command::new("npm");
        command.args(["root", "-g"]);
        command
    };
    command.env("PATH", path_var).stdin(Stdio::null()).stderr(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let output = tokio::time::timeout(Duration::from_secs(10), command.output()).await.ok()?.ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.lines().next()?.trim();
    (output.status.success() && !line.is_empty()).then(|| PathBuf::from(line))
}

impl Session {
    /// Start the server process and finish the `initialize` handshake.
    pub async fn start(def: &ServerDef, program: &Path, root: &Path, path_var: &str) -> Result<Self, String> {
        let mut command = Command::new(program);
        command
            .args(&def.args)
            .current_dir(root)
            .env("PATH", path_var)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            // A server writes logs here. Nobody reads them, so a full pipe must not block it.
            .stderr(Stdio::null())
            .kill_on_drop(true);
        // Stop a console window from flashing on Windows.
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        let mut child = command
            .spawn()
            .map_err(|error| format!("{} could not start: {error}", def.command))?;
        let (Some(stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            return Err(format!("{} gave no input or output stream", def.command));
        };
        let rpc = Rpc::start(stdout, stdin);
        let root_uri = path_to_uri(&root.to_string_lossy());
        let folder_name = root.file_name().map_or_else(|| "root".to_owned(), |n| n.to_string_lossy().into_owned());
        // typescript-language-server cannot find a TypeScript that is installed globally.
        let options = if def.id == "typescript" {
            let global = global_node_modules(path_var).await;
            crate::lsp::install::tsserver_path(root, program, global.as_deref())
        } else {
            None
        }
        .map_or(Value::Null, |path| json!({ "tsserver": { "path": path.to_string_lossy() } }));
        let result = rpc
            .request(
                "initialize",
                json!({
                    "processId": std::process::id(),
                    "clientInfo": { "name": "Kensa" },
                    "initializationOptions": options,
                    "rootUri": root_uri,
                    "workspaceFolders": [{ "uri": root_uri, "name": folder_name }],
                    "capabilities": {
                        "general": { "positionEncodings": ["utf-16"] },
                        "textDocument": {
                            "synchronization": { "didSave": false, "dynamicRegistration": false },
                            "hover": { "contentFormat": ["markdown", "plaintext"] },
                            "definition": { "linkSupport": true },
                            "references": {}
                        },
                        "workspace": { "workspaceFolders": true, "configuration": true }
                    }
                }),
                INITIALIZE_TIMEOUT,
            )
            .await
            .map_err(|error| {
                let mut message = format!("{} did not start: {error}", def.command);
                if message.contains("valid TypeScript installation") {
                    message.push_str(" Run npm install -g typescript@6 and test again. TypeScript 7 has no tsserver.js.");
                }
                message
            })?;
        rpc.notify("initialized", json!({}));
        let info = result.get("serverInfo").and_then(|info| {
            Some((
                info.get("name")?.as_str()?.to_owned(),
                info.get("version").and_then(Value::as_str).map(str::to_owned),
            ))
        });
        Ok(Self {
            rpc,
            child: tokio::sync::Mutex::new(Some(child)),
            documents: Mutex::default(),
            last_used: Mutex::new(Instant::now()),
            info,
        })
    }

    pub fn is_alive(&self) -> bool {
        self.rpc.is_alive()
    }

    fn touch(&self) {
        if let Ok(mut last) = self.last_used.lock() {
            *last = Instant::now();
        }
    }

    fn idle_for(&self) -> Duration {
        self.last_used.lock().map_or(Duration::ZERO, |last| last.elapsed())
    }

    /// Tell the server what a file holds. The first time opens it. A change of text sends the
    /// whole new text. The same text again sends nothing.
    pub fn sync_document(&self, uri: &str, language_id: &str, text: &str) {
        let Ok(mut documents) = self.documents.lock() else { return };
        match documents.get_mut(uri) {
            Some(document) if document.text == text => {}
            Some(document) => {
                document.version += 1;
                document.text = text.to_owned();
                self.rpc.notify(
                    "textDocument/didChange",
                    json!({
                        "textDocument": { "uri": uri, "version": document.version },
                        "contentChanges": [{ "text": text }]
                    }),
                );
            }
            None => {
                documents.insert(uri.to_owned(), Document { version: 1, text: text.to_owned() });
                self.rpc.notify(
                    "textDocument/didOpen",
                    json!({
                        "textDocument": { "uri": uri, "languageId": language_id, "version": 1, "text": text }
                    }),
                );
            }
        }
    }

    /// The text the server has for a file, if Kensa opened it.
    pub fn document_text(&self, uri: &str) -> Option<String> {
        self.documents.lock().ok()?.get(uri).map(|document| document.text.clone())
    }

    /// Ask one question. A server that was busy gets one more try.
    pub async fn ask(&self, method: &str, params: Value) -> Result<Value, RpcError> {
        self.touch();
        let mut result = self.rpc.request(method, params.clone(), REQUEST_TIMEOUT).await;
        if let Err(RpcError::Server { code, .. }) = &result {
            if *code == CONTENT_MODIFIED || *code == SERVER_CANCELLED {
                tokio::time::sleep(Duration::from_millis(400)).await;
                result = self.rpc.request(method, params, REQUEST_TIMEOUT).await;
            }
        }
        self.touch();
        result
    }

    /// Ask the server to stop, then make sure it did.
    pub async fn shutdown(&self) {
        let _ = self.rpc.request("shutdown", Value::Null, SHUTDOWN_TIMEOUT).await;
        self.rpc.notify("exit", Value::Null);
        let child = self.child.lock().await.take();
        if let Some(mut child) = child {
            if tokio::time::timeout(Duration::from_secs(2), child.wait()).await.is_err() {
                let _ = child.kill().await;
            }
        }
    }
}

#[derive(Default)]
struct Failure {
    count: u32,
    at: Option<Instant>,
    message: String,
}

#[derive(Default)]
struct Inner {
    sessions: tokio::sync::Mutex<HashMap<Key, Arc<Session>>>,
    failures: Mutex<HashMap<Key, Failure>>,
    reaper: AtomicBool,
}

/// All running servers. Cheap to clone.
#[derive(Clone, Default)]
pub struct LspManager {
    inner: Arc<Inner>,
}

impl LspManager {
    /// The last start problem of a server, if it is still recent.
    pub fn recent_failure(&self, key: &Key) -> Option<String> {
        let failures = self.inner.failures.lock().ok()?;
        let failure = failures.get(key)?;
        (failure.count >= MAX_FAILURES && failure.at.is_some_and(|at| at.elapsed() < FAILURE_PAUSE))
            .then(|| failure.message.clone())
    }

    fn record_failure(&self, key: &Key, message: &str) {
        if let Ok(mut failures) = self.inner.failures.lock() {
            let failure = failures.entry(key.clone()).or_default();
            // A long quiet time since the last problem starts the count again.
            if failure.at.is_some_and(|at| at.elapsed() > FAILURE_PAUSE) {
                failure.count = 0;
            }
            failure.count += 1;
            failure.at = Some(Instant::now());
            failure.message = message.to_owned();
        }
    }

    fn clear_failure(&self, key: &Key) {
        if let Ok(mut failures) = self.inner.failures.lock() {
            failures.remove(key);
        }
    }

    /// Whether a server for this key is running now.
    pub async fn is_running(&self, key: &Key) -> bool {
        self.inner.sessions.lock().await.get(key).is_some_and(|session| session.is_alive())
    }

    /// Whether any server with this id is running, for the settings page.
    pub async fn is_server_running(&self, server_id: &str) -> bool {
        self.inner
            .sessions
            .lock()
            .await
            .iter()
            .any(|(key, session)| key.server_id == server_id && session.is_alive())
    }

    /// The running server for a key, or a new one.
    pub async fn session(
        &self,
        key: &Key,
        def: &ServerDef,
        program: &Path,
        path_var: &str,
    ) -> Result<Arc<Session>, LspFailure> {
        if let Some(message) = self.recent_failure(key) {
            return Err(LspFailure::Failed(message));
        }
        let mut sessions = self.inner.sessions.lock().await;
        if let Some(existing) = sessions.get(key) {
            if existing.is_alive() {
                return Ok(existing.clone());
            }
            // The process died. Count it, drop it and start a new one.
            self.record_failure(key, &format!("{} stopped unexpectedly.", def.name));
            sessions.remove(key);
            if let Some(message) = self.recent_failure(key) {
                return Err(LspFailure::Failed(message));
            }
        }
        match Session::start(def, program, &key.root, path_var).await {
            Ok(session) => {
                let session = Arc::new(session);
                sessions.insert(key.clone(), session.clone());
                drop(sessions);
                self.start_reaper();
                Ok(session)
            }
            Err(message) => {
                self.record_failure(key, &message);
                Err(LspFailure::Failed(message))
            }
        }
    }

    /// Run a question on a server and give it the file the question is about.
    #[allow(clippy::too_many_arguments)]
    pub async fn ask(
        &self,
        key: &Key,
        def: &ServerDef,
        program: &Path,
        path_var: &str,
        document: (&str, &str, &str),
        method: &str,
        params: impl FnOnce(&str) -> Value,
    ) -> Result<(Value, Arc<Session>), LspFailure> {
        let (uri, language_id, text) = document;
        let session = self.session(key, def, program, path_var).await?;
        session.sync_document(uri, language_id, text);
        match session.ask(method, params(uri)).await {
            Ok(value) => {
                self.clear_failure(key);
                Ok((value, session))
            }
            Err(RpcError::Timeout) => Err(LspFailure::Timeout),
            Err(RpcError::Closed) => {
                self.record_failure(key, &format!("{} stopped while it was asked.", def.name));
                Err(LspFailure::Failed(format!("{} stopped. It starts again on the next try.", def.name)))
            }
            Err(RpcError::Server { message, .. }) => Err(LspFailure::Failed(message)),
        }
    }

    /// Stop servers that are dead or have been quiet for too long.
    pub async fn reap(&self, idle_limit: Duration) {
        let stale: Vec<Arc<Session>> = {
            let mut sessions = self.inner.sessions.lock().await;
            let keys: Vec<Key> = sessions
                .iter()
                .filter(|(_, session)| !session.is_alive() || session.idle_for() > idle_limit)
                .map(|(key, _)| key.clone())
                .collect();
            keys.iter().filter_map(|key| sessions.remove(key)).collect()
        };
        for session in stale {
            session.shutdown().await;
        }
    }

    fn start_reaper(&self) {
        if self.inner.reaper.swap(true, Ordering::SeqCst) {
            return;
        }
        let weak = Arc::downgrade(&self.inner);
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(REAP_EVERY).await;
                let Some(inner) = weak.upgrade() else { break };
                LspManager { inner }.reap(IDLE_LIMIT).await;
            }
        });
    }

    /// Stop every server. Kensa calls this when it quits.
    pub async fn shutdown_all(&self) {
        let all: Vec<Arc<Session>> =
            self.inner.sessions.lock().await.drain().map(|(_, session)| session).collect();
        for session in all {
            session.shutdown().await;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn key(id: &str) -> Key {
        Key { root: PathBuf::from("/repo"), server_id: id.to_owned() }
    }

    #[test]
    fn three_failed_starts_pause_the_server() {
        let manager = LspManager::default();
        let rust = key("rust");
        manager.record_failure(&rust, "no good");
        manager.record_failure(&rust, "no good");
        assert_eq!(manager.recent_failure(&rust), None);
        manager.record_failure(&rust, "still no good");
        assert_eq!(manager.recent_failure(&rust).as_deref(), Some("still no good"));
        // Another server is not affected.
        assert_eq!(manager.recent_failure(&key("go")), None);
        // A success wipes the record.
        manager.clear_failure(&rust);
        assert_eq!(manager.recent_failure(&rust), None);
    }

    /// Runs a real process: a small server written in Node. The test skips when Node is missing.
    #[tokio::test]
    async fn talks_to_a_real_server_process_end_to_end() {
        let path_var = std::env::var("PATH").unwrap_or_default();
        let Some(node) = crate::lsp::registry::find_on_path("node", &path_var) else {
            eprintln!("node not found, skipping");
            return;
        };
        // `KENSA_LSP_FIXTURE` lets a test harness outside the crate point at the file.
        let fixture = std::env::var_os("KENSA_LSP_FIXTURE").map(PathBuf::from).unwrap_or_else(|| {
            Path::new(env!("CARGO_MANIFEST_DIR")).join("src/lsp/fixtures/fake-server.js")
        });
        let def = ServerDef {
            id: "fake".into(),
            name: "Fake".into(),
            command: "node".into(),
            args: vec![fixture.to_string_lossy().into_owned()],
            languages: vec![("ts".into(), "typescript".into())],
            builtin: false,
        };
        let root = std::env::temp_dir();
        let manager = LspManager::default();
        let fake = Key { root: root.clone(), server_id: "fake".into() };
        let uri = path_to_uri(&root.join("a.ts").to_string_lossy());
        let text = "function render() {}\nrender();\n";
        let ask = |text: &str, method: &str, line: u32, character: u32| {
            let manager = manager.clone();
            let (fake, def, node, path_var, uri) =
                (fake.clone(), def.clone(), node.clone(), path_var.clone(), uri.clone());
            let text = text.to_owned();
            let method = method.to_owned();
            async move {
                manager
                    .ask(&fake, &def, &node, &path_var, (&uri, "typescript", &text), &method, |uri| {
                        json!({ "textDocument": { "uri": uri }, "position": { "line": line, "character": character } })
                    })
                    .await
            }
        };

        let (hover, session) = ask(text, "textDocument/hover", 1, 3).await.unwrap();
        assert_eq!(session.info, Some(("fake-ls".to_owned(), Some("9.9".to_owned()))));
        assert!(hover["contents"]["value"].as_str().unwrap().contains("function render"));
        assert_eq!(hover["range"]["start"]["character"], 0);

        let (definition, _) = ask(text, "textDocument/definition", 1, 3).await.unwrap();
        assert_eq!(definition[0]["range"]["start"]["line"], 0);

        // The same file with other text is sent as a change, so the answer follows the new text.
        let changed = "// moved\nfunction render() {}\nrender();\n";
        let (definition, _) = ask(changed, "textDocument/definition", 2, 3).await.unwrap();
        assert_eq!(definition[0]["range"]["start"]["line"], 1);
        assert_eq!(session.document_text(&uri).as_deref(), Some(changed));
        assert!(manager.is_running(&fake).await);

        // A request the server does not know comes back as a failure with its message.
        let unknown = ask(changed, "textDocument/unknown", 0, 0).await;
        assert!(matches!(unknown, Err(LspFailure::Failed(message)) if message.contains("not found")));

        manager.shutdown_all().await;
        assert!(!manager.is_running(&fake).await);
        assert!(!session.is_alive() || session.idle_for() < Duration::from_secs(5));
    }

    #[tokio::test]
    async fn a_program_that_does_not_exist_is_a_failure_not_a_panic() {
        let manager = LspManager::default();
        let def = ServerDef {
            id: "ghost".into(),
            name: "Ghost".into(),
            command: "kensa-no-such-language-server".into(),
            args: vec![],
            languages: vec![],
            builtin: false,
        };
        let ghost = key("ghost");
        let missing = std::env::temp_dir().join("kensa-no-such-language-server");
        for _ in 0..MAX_FAILURES {
            let result = manager.session(&ghost, &def, &missing, "").await;
            assert!(matches!(result, Err(LspFailure::Failed(_))));
        }
        // After the limit the server is left alone, so the same message comes back at once.
        assert!(manager.recent_failure(&ghost).is_some());
        assert!(!manager.is_running(&ghost).await);
    }
}
