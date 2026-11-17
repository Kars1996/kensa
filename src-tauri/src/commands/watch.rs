use std::time::Duration;

use notify_debouncer_mini::notify::RecursiveMode;
use notify_debouncer_mini::{DebounceEventResult, new_debouncer};
use tauri::{AppHandle, Emitter, State};

use crate::error::AppError;
use crate::state::AppState;
use crate::store::local_repos;

/// Wait this long after the last change before telling the UI. A commit touches many files.
const DEBOUNCE: Duration = Duration::from_millis(150);

/// Watch the git folder of a repo. Index, HEAD and ref changes emit `repo:changed` with the repo id.
/// Edits to working files are not watched. The UI checks them when the window gains focus.
#[tauri::command]
#[specta::specta]
pub async fn watch_repo(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: i32,
) -> Result<(), AppError> {
    let repo = local_repos::find(state.db().await?, repo_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("local repo {repo_id}")))?;
    let git_dir = std::path::Path::new(&repo.path).join(".git");
    // A worktree has a `.git` file. Skip it: there is no folder to watch.
    if !git_dir.is_dir() {
        return Ok(());
    }
    let mut watchers = state
        .watchers
        .lock()
        .map_err(|_| AppError::Io("watcher list is locked".to_owned()))?;
    if watchers.contains_key(&repo_id) {
        return Ok(());
    }
    let handle = app.clone();
    let mut debouncer = new_debouncer(DEBOUNCE, move |result: DebounceEventResult| {
        if result.is_ok() {
            let _ = handle.emit("repo:changed", repo_id);
        }
    })
    .map_err(|error| AppError::Io(error.to_string()))?;
    let watcher = debouncer.watcher();
    watcher
        .watch(&git_dir, RecursiveMode::NonRecursive)
        .map_err(|error| AppError::Io(error.to_string()))?;
    // Branch and tag updates live under refs.
    let _ = watcher.watch(&git_dir.join("refs"), RecursiveMode::Recursive);
    watchers.insert(repo_id, debouncer);
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn unwatch_repo(state: State<'_, AppState>, repo_id: i32) -> Result<(), AppError> {
    state
        .watchers
        .lock()
        .map_err(|_| AppError::Io("watcher list is locked".to_owned()))?
        .remove(&repo_id);
    Ok(())
}
