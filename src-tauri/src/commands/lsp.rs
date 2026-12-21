//! Language servers for hover and go to definition in diffs. The commands stay
//! thin. The protocol work lives in `crate::lsp`.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::json;
use specta::Type;
use tauri::{AppHandle, Emitter, State};

use super::ai::agent_path;
use super::inbox::get_merge_request_file;
use super::local::read_file_version;
use crate::error::{AppError, AppResult};
use crate::lsp::install::{extra_dirs, plan_for, with_extra_dirs};
use crate::lsp::manager::{Key, LspFailure, LspManager, Session};
use crate::lsp::position::{line_of, path_to_uri};
use crate::lsp::registry::{LspSettings, ServerDef, all_servers, find_on_path, pick_server};
use crate::lsp::response::{
    LspHover, LspLocation, LspSignatureHelp, parse_hover, parse_locations, parse_signature_help,
};
use crate::state::AppState;
use crate::store::local_repos;

/// How long a PATH read stays good. Reading it on Windows starts two programs.
const PATH_TTL: Duration = Duration::from_secs(30);
/// A file larger than this is not read for a preview.
const PREVIEW_MAX_BYTES: u64 = 1024 * 1024;
const MAX_LOCATIONS: usize = 30;

static PATH_CACHE: Mutex<Option<(Instant, String)>> = Mutex::new(None);

async fn search_path(fresh: bool) -> String {
    if !fresh
        && let Ok(cache) = PATH_CACHE.lock()
            && let Some((at, path)) = cache.as_ref()
                && at.elapsed() < PATH_TTL {
                    return path.clone();
                }
    let path = tokio::task::spawn_blocking(|| {
        let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
        let app_data = std::env::var("APPDATA").unwrap_or_default();
        with_extra_dirs(&agent_path(), &extra_dirs(&home, &app_data))
    })
    .await
    .unwrap_or_default();
    if let Ok(mut cache) = PATH_CACHE.lock() {
        *cache = Some((Instant::now(), path.clone()));
    }
    path
}

/// The file a question is about, and where to look for its server.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspTarget {
    /// The host and project of a request. Without them the text is read from the local clone.
    pub instance_id: Option<i32>,
    pub project_id: Option<i32>,
    /// The local clone of the project, when there is one.
    pub repo_id: Option<i32>,
    /// The commit the diff shows, or `HEAD`, `INDEX` or `WORKTREE` in a local clone.
    pub git_ref: String,
    /// The path in the repository, with `/`.
    pub path: String,
    pub settings: LspSettings,
}

/// Whether language intelligence can answer for a file, and if not, why.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum LspState {
    /// A server is installed and the clone is at the request's commit.
    Ready,
    /// A server is installed, but the clone is at another commit. Answers can be off.
    Approximate,
    /// Turned off in Settings.
    Disabled,
    /// No server handles this kind of file.
    NoLanguage,
    /// A server handles it, but it is not on the PATH.
    NotInstalled,
    /// The request's project has no clone on this computer.
    NoClone,
    /// The server stopped or would not start.
    Failed,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspStatus {
    pub state: LspState,
    /// The server's name, for example `Rust`.
    pub server: Option<String>,
    /// The program to install, for example `rust-analyzer`.
    pub command: Option<String>,
    /// For a failure: what the server or the system said.
    pub detail: Option<String>,
    /// The server process is running now.
    pub running: bool,
}

impl LspStatus {
    fn bare(state: LspState) -> Self {
        Self { state, server: None, command: None, detail: None, running: false }
    }
}

struct Ready {
    root: PathBuf,
    key: Key,
    def: ServerDef,
    program: PathBuf,
    language_id: String,
    path_var: String,
    approximate: bool,
    running: bool,
}

fn failure_error(failure: LspFailure) -> AppError {
    AppError::InvalidInput(failure.to_string())
}

/// A path from the diff must stay inside the clone.
fn safe_relative(path: &str) -> bool {
    !path.is_empty() && !path.starts_with(['/', '\\']) && !path.split(['/', '\\']).any(|part| part == ".." || part.contains(':'))
}

/// The working tree, the index and `HEAD` are what the clone has checked out, which the server reads.
fn checked_out(git_ref: &str) -> bool {
    matches!(git_ref, "WORKTREE" | "INDEX" | "HEAD")
}

/// Whether the clone has the diff's commit checked out.
async fn at_commit(root: &Path, git_ref: &str) -> bool {
    if checked_out(git_ref) {
        return true;
    }
    match crate::git::exec::run(root, &["rev-parse", "HEAD"], &[]).await {
        Ok(head) => {
            let head = head.trim();
            !git_ref.is_empty() && !head.is_empty() && (head.starts_with(git_ref) || git_ref.starts_with(head))
        }
        Err(_) => false,
    }
}

/// Work out which server answers for a file, or why none can. Nothing is started here.
async fn resolve(
    state: &State<'_, AppState>,
    manager: &LspManager,
    target: &LspTarget,
    fresh_path: bool,
) -> Result<Ready, LspStatus> {
    let settings = &target.settings;
    if !settings.enabled || !safe_relative(&target.path) {
        return Err(LspStatus::bare(if settings.enabled { LspState::NoLanguage } else { LspState::Disabled }));
    }
    let path_var = search_path(fresh_path).await;
    let Some((def, program)) = pick_server(&target.path, settings, &path_var) else {
        // Every server for this kind of file is switched off, or there is none.
        let turned_off = all_servers(settings)
            .iter()
            .any(|server| settings.disabled.contains(&server.id) && server.language_for(&target.path).is_some());
        return Err(LspStatus::bare(if turned_off { LspState::Disabled } else { LspState::NoLanguage }));
    };
    let named = |state: LspState| LspStatus {
        state,
        server: Some(def.name.clone()),
        command: Some(def.command.clone()),
        detail: None,
        running: false,
    };
    let Some(program) = program else {
        return Err(named(LspState::NotInstalled));
    };
    let root = match target.repo_id {
        Some(id) => match state.db().await {
            Ok(db) => local_repos::find(db, id).await.ok().flatten().map(|repo| PathBuf::from(repo.path)),
            Err(_) => None,
        },
        None => None,
    };
    let Some(root) = root.filter(|root| root.is_dir()) else {
        return Err(named(LspState::NoClone));
    };
    let key = Key { root: root.clone(), server_id: def.id.clone() };
    if let Some(detail) = manager.recent_failure(&key) {
        return Err(LspStatus { detail: Some(detail), ..named(LspState::Failed) });
    }
    let language_id = def.language_for(&target.path).unwrap_or_default().to_owned();
    let approximate = !at_commit(&root, &target.git_ref).await;
    let running = manager.is_running(&key).await;
    Ok(Ready { root, key, def, program, language_id, path_var, approximate, running })
}

/// Whether hover and go to definition can work for a file, before the user tries.
#[tauri::command]
#[specta::specta]
pub async fn lsp_status(
    state: State<'_, AppState>,
    manager: State<'_, LspManager>,
    target: LspTarget,
) -> AppResult<LspStatus> {
    Ok(match resolve(&state, &manager, &target, false).await {
        Ok(ready) => LspStatus {
            state: if ready.approximate { LspState::Approximate } else { LspState::Ready },
            server: Some(ready.def.name),
            command: Some(ready.def.command),
            detail: None,
            running: ready.running,
        },
        Err(status) => status,
    })
}

/// Ask the server one position question about the head version of a file.
async fn ask(
    state: &State<'_, AppState>,
    manager: &LspManager,
    target: &LspTarget,
    method: &str,
    line: u32,
    character: u32,
    extra: serde_json::Value,
) -> AppResult<Option<(serde_json::Value, Ready, String, std::sync::Arc<Session>)>> {
    let Ok(ready) = resolve(state, manager, target, false).await else {
        return Ok(None);
    };
    // The text at the diff's commit. Commands that read it are cached by commit.
    let text = match (target.instance_id, target.project_id, target.repo_id) {
        (Some(instance_id), Some(project_id), _) => {
            get_merge_request_file(state.clone(), instance_id, project_id, target.git_ref.clone(), target.path.clone())
                .await?
        }
        (_, _, Some(repo_id)) => {
            read_file_version(state.clone(), repo_id, target.git_ref.clone(), target.path.clone()).await?
        }
        _ => None,
    };
    let Some(text) = text else {
        return Ok(None);
    };
    let uri = path_to_uri(&ready.root.join(&target.path).to_string_lossy());
    let (value, session) = manager
        .ask(
            &ready.key,
            &ready.def,
            &ready.program,
            &ready.path_var,
            (&uri, &ready.language_id, &text),
            method,
            |uri| {
                let mut params = json!({
                    "textDocument": { "uri": uri },
                    "position": { "line": line, "character": character }
                });
                if let (Some(params), Some(extra)) = (params.as_object_mut(), extra.as_object()) {
                    params.extend(extra.clone());
                }
                params
            },
        )
        .await
        .map_err(failure_error)?;
    Ok(Some((value, ready, text, session)))
}

/// The text and type of the symbol at a position. `None` when the server knows nothing there.
#[tauri::command]
#[specta::specta]
pub async fn lsp_hover(
    state: State<'_, AppState>,
    manager: State<'_, LspManager>,
    target: LspTarget,
    line: u32,
    character: u32,
) -> AppResult<Option<LspHover>> {
    let Some((value, _, text, _)) =
        ask(&state, &manager, &target, "textDocument/hover", line, character, json!({})).await?
    else {
        return Ok(None);
    };
    Ok(parse_hover(&value, line, character, line_of(&text, line).unwrap_or("")))
}

/// The call a position sits in, with its parameter docs. `None` outside a call.
#[tauri::command]
#[specta::specta]
pub async fn lsp_signature_help(
    state: State<'_, AppState>,
    manager: State<'_, LspManager>,
    target: LspTarget,
    line: u32,
    character: u32,
) -> AppResult<Option<LspSignatureHelp>> {
    let Some((value, ..)) =
        ask(&state, &manager, &target, "textDocument/signatureHelp", line, character, json!({})).await?
    else {
        return Ok(None);
    };
    Ok(parse_signature_help(&value))
}

/// The text of a file for a preview line: the version the server has, or else the file on disk.
fn preview_source(session: &Session, path: &str) -> Option<String> {
    if let Some(text) = session.document_text(&path_to_uri(path)) {
        return Some(text);
    }
    let size = std::fs::metadata(path).ok()?.len();
    if size > PREVIEW_MAX_BYTES {
        return None;
    }
    std::fs::read_to_string(path).ok()
}

async fn locations(
    state: State<'_, AppState>,
    manager: State<'_, LspManager>,
    target: LspTarget,
    method: &str,
    line: u32,
    character: u32,
    extra: serde_json::Value,
) -> AppResult<Vec<LspLocation>> {
    let Some((value, ready, _, session)) = ask(&state, &manager, &target, method, line, character, extra).await?
    else {
        return Ok(vec![]);
    };
    let root = ready.root.to_string_lossy().into_owned();
    let mut found = parse_locations(&value, &root, &mut |path| preview_source(&session, path));
    found.truncate(MAX_LOCATIONS);
    Ok(found)
}

/// Where the symbol at a position is defined. Several places can come back.
#[tauri::command]
#[specta::specta]
pub async fn lsp_definition(
    state: State<'_, AppState>,
    manager: State<'_, LspManager>,
    target: LspTarget,
    line: u32,
    character: u32,
) -> AppResult<Vec<LspLocation>> {
    locations(state, manager, target, "textDocument/definition", line, character, json!({})).await
}

/// Where the symbol at a position is used, with its definition.
#[tauri::command]
#[specta::specta]
pub async fn lsp_references(
    state: State<'_, AppState>,
    manager: State<'_, LspManager>,
    target: LspTarget,
    line: u32,
    character: u32,
) -> AppResult<Vec<LspLocation>> {
    locations(
        state,
        manager,
        target,
        "textDocument/references",
        line,
        character,
        json!({ "context": { "includeDeclaration": true } }),
    )
    .await
}

/// One server in the Settings list.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspServerInfo {
    pub id: String,
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
    pub extensions: Vec<String>,
    pub builtin: bool,
    pub enabled: bool,
    /// Where the program is on the PATH, or `None` when it is not installed.
    pub path: Option<String>,
    pub running: bool,
    /// How to install it from here, for a built-in server that has a plan.
    pub install: Option<LspInstallInfo>,
}

/// The one-click install of a server.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspInstallInfo {
    /// The command that will run, as the user would type it.
    pub command: String,
    pub tool: String,
    /// Whether the tool that does the install is on this computer.
    pub tool_found: bool,
    /// Where to get the tool when it is missing.
    pub tool_hint: String,
}

/// Every known server and whether it is installed. `fresh` reads the PATH again from the system.
#[tauri::command]
#[specta::specta]
pub async fn lsp_servers(
    manager: State<'_, LspManager>,
    settings: LspSettings,
    fresh: bool,
) -> AppResult<Vec<LspServerInfo>> {
    let path_var = search_path(fresh).await;
    let mut out = Vec::new();
    for server in all_servers(&settings) {
        let found = find_on_path(&server.command, &path_var);
        out.push(LspServerInfo {
            enabled: !settings.disabled.contains(&server.id),
            running: manager.is_server_running(&server.id).await,
            path: found.map(|path| path.to_string_lossy().into_owned()),
            extensions: server.languages.iter().map(|(extension, _)| extension.clone()).collect(),
            name: server.name,
            command: server.command,
            args: server.args,
            builtin: server.builtin,
            install: server.builtin.then(|| plan_for(&server.id)).flatten().map(|plan| LspInstallInfo {
                command: plan.display(),
                tool: plan.tool.to_owned(),
                tool_found: find_on_path(plan.tool, &path_var).is_some(),
                tool_hint: plan.tool_hint.to_owned(),
            }),
            id: server.id.clone(),
        });
    }
    Ok(out)
}

/// A line of an install, sent while it runs.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspInstallLine {
    pub server_id: String,
    pub line: String,
}

/// Install a built-in server with the user's own tool. The command is fixed, so nothing the user
/// or a file typed ever reaches a shell. Each line of output is emitted as `lsp:install`.
#[tauri::command]
#[specta::specta]
pub async fn lsp_install(app: AppHandle, server_id: String) -> AppResult<LspTestResult> {
    use std::process::Stdio;
    use tokio::io::BufReader;

    let Some(plan) = plan_for(&server_id) else {
        return Err(AppError::NotFound(format!("an install for {server_id}")));
    };
    let path_var = search_path(true).await;
    if find_on_path(plan.tool, &path_var).is_none() {
        return Ok(LspTestResult { ok: false, message: format!("{} is not installed. {}", plan.tool, plan.tool_hint) });
    }
    #[cfg(windows)]
    let mut command = {
        // npm and pip are scripts on Windows, which only a shell can start.
        use crate::util::NoWindow;
        let mut command = tokio::process::Command::new("cmd");
        command.arg("/C").arg(plan.tool).args(plan.args);
        command.no_window();
        command
    };
    #[cfg(not(windows))]
    let mut command = {
        let mut command = tokio::process::Command::new(plan.tool);
        command.args(plan.args);
        command
    };
    command
        .env("PATH", &path_var)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = command.spawn()?;
    let mut tail: Vec<String> = Vec::new();
    let mut readers = Vec::new();
    if let Some(out) = child.stdout.take() {
        readers.push(tokio::spawn(read_lines(BufReader::new(out), app.clone(), server_id.clone())));
    }
    if let Some(err) = child.stderr.take() {
        readers.push(tokio::spawn(read_lines(BufReader::new(err), app.clone(), server_id.clone())));
    }
    let status = tokio::time::timeout(Duration::from_secs(600), child.wait()).await;
    for reader in readers {
        if let Ok(lines) = reader.await {
            tail.extend(lines);
        }
    }
    let result = match status {
        Ok(Ok(status)) if status.success() => {
            LspTestResult { ok: true, message: "Installed.".to_owned() }
        }
        Ok(Ok(_)) => LspTestResult {
            ok: false,
            message: tail.last().cloned().unwrap_or_else(|| "The install failed.".to_owned()),
        },
        Ok(Err(error)) => LspTestResult { ok: false, message: error.to_string() },
        Err(_) => LspTestResult { ok: false, message: "The install took too long and was stopped.".to_owned() },
    };
    // Look again, so the row shows the server at once.
    let _ = search_path(true).await;
    Ok(result)
}

async fn read_lines<R: tokio::io::AsyncBufRead + Unpin>(reader: R, app: AppHandle, server_id: String) -> Vec<String> {
    use tokio::io::AsyncBufReadExt;
    let mut lines = reader.lines();
    let mut kept = Vec::new();
    while let Ok(Some(line)) = lines.next_line().await {
        let line = line.trim().to_owned();
        if line.is_empty() {
            continue;
        }
        let _ = app.emit("lsp:install", LspInstallLine { server_id: server_id.clone(), line: line.clone() });
        kept.push(line);
        if kept.len() > 20 {
            kept.remove(0);
        }
    }
    kept
}

/// The answer of the test button.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspTestResult {
    pub ok: bool,
    /// The name and version the server gave, or what went wrong.
    pub message: String,
}

/// Start a server in an empty folder, check that it answers the handshake, and stop it.
#[tauri::command]
#[specta::specta]
pub async fn lsp_test(settings: LspSettings, server_id: String) -> AppResult<LspTestResult> {
    let Some(def) = all_servers(&settings).into_iter().find(|server| server.id == server_id) else {
        return Err(AppError::NotFound(format!("language server {server_id}")));
    };
    let path_var = search_path(true).await;
    let Some(program) = find_on_path(&def.command, &path_var) else {
        return Ok(LspTestResult { ok: false, message: format!("{} is not on the PATH.", def.command) });
    };
    let folder = std::env::temp_dir().join(format!("kensa-lsp-test-{}", std::process::id()));
    std::fs::create_dir_all(&folder)?;
    let started = Session::start(&def, &program, &folder, &path_var).await;
    let result = match started {
        Ok(session) => {
            let message = match &session.info {
                Some((name, Some(version))) => format!("{name} {version} answered."),
                Some((name, None)) => format!("{name} answered."),
                None => format!("{} answered.", def.name),
            };
            session.shutdown().await;
            LspTestResult { ok: true, message }
        }
        Err(message) => LspTestResult { ok: false, message },
    };
    let _ = std::fs::remove_dir_all(&folder);
    Ok(result)
}

/// Stop every running server. They start again on the next question.
#[tauri::command]
#[specta::specta]
pub async fn lsp_stop_all(manager: State<'_, LspManager>) -> AppResult<()> {
    manager.shutdown_all().await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{checked_out, safe_relative};

    #[test]
    fn local_changes_count_as_checked_out() {
        assert!(checked_out("WORKTREE"));
        assert!(checked_out("INDEX"));
        assert!(checked_out("HEAD"));
        assert!(!checked_out("4f2a9c1"));
        assert!(!checked_out(""));
    }

    #[test]
    fn paths_must_stay_inside_the_clone() {
        assert!(safe_relative("src/app.ts"));
        assert!(!safe_relative("../secrets.ts"));
        assert!(!safe_relative("src/../../x.ts"));
        assert!(!safe_relative("/etc/passwd"));
        assert!(!safe_relative("C:/Windows/x.ts"));
        assert!(!safe_relative(""));
    }
}
