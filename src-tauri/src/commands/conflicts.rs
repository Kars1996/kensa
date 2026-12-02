//! Resolve the conflicts of a request on this machine. The work happens in a throwaway worktree, so
//! the user's own folder is never touched. Nothing reaches the host until the user pushes.

use std::path::PathBuf;

use tauri::{AppHandle, State};

use crate::commands::git_ops::{self, GitRun, RunOutcome};
use crate::error::AppError;
use crate::git::conflict_markers::Side;
use crate::git::conflicts::{self, ConflictFileContent, ConflictStatus, Prepare, Strategy};
use crate::state::AppState;
use crate::store::local_repos;

type CommandResult<T> = Result<T, AppError>;

/// Fetch both branches and start the merge (or the rebase) in a throwaway worktree. A session that
/// exists for this request is reused, unless `restart` is set.
#[tauri::command]
#[specta::specta]
pub async fn prepare_conflicts(
    state: State<'_, AppState>,
    repo_id: i32,
    source_branch: String,
    target_branch: String,
    strategy: Strategy,
    diff3: bool,
    restart: bool,
) -> CommandResult<ConflictStatus> {
    let repo = local_repos::find(state.db().await?, repo_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("local repo {repo_id}")))?;
    let path = PathBuf::from(repo.path);
    conflicts::prepare(Prepare {
        data_dir: state.data_dir(),
        repo_id,
        repo: &path,
        source: &source_branch,
        target: &target_branch,
        strategy,
        diff3,
        restart,
    })
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn conflict_status(
    state: State<'_, AppState>,
    session: String,
) -> CommandResult<ConflictStatus> {
    conflicts::status(state.data_dir(), &session).await
}

/// The three versions of a file, the file as it is now and its conflicts.
#[tauri::command]
#[specta::specta]
pub async fn get_conflict_file(
    state: State<'_, AppState>,
    session: String,
    path: String,
) -> CommandResult<ConflictFileContent> {
    conflicts::file(state.data_dir(), &session, &path).await
}

/// Write the text the user settled on and stage the file.
#[tauri::command]
#[specta::specta]
pub async fn save_conflict_resolution(
    state: State<'_, AppState>,
    session: String,
    path: String,
    text: String,
    crlf: bool,
) -> CommandResult<ConflictStatus> {
    conflicts::save(state.data_dir(), &session, &path, &text, crlf).await
}

/// Settle one file with the source, the target, or both.
#[tauri::command]
#[specta::specta]
pub async fn choose_conflict_side(
    state: State<'_, AppState>,
    session: String,
    path: String,
    side: Side,
) -> CommandResult<ConflictStatus> {
    conflicts::choose(state.data_dir(), &session, &path, side).await
}

/// Settle every open file with one side.
#[tauri::command]
#[specta::specta]
pub async fn resolve_all_conflicts(
    state: State<'_, AppState>,
    session: String,
    side: Side,
) -> CommandResult<ConflictStatus> {
    conflicts::choose_all(state.data_dir(), &session, side).await
}

/// Put the conflict back in a file that was resolved.
#[tauri::command]
#[specta::specta]
pub async fn reopen_conflict_file(
    state: State<'_, AppState>,
    session: String,
    path: String,
) -> CommandResult<ConflictStatus> {
    conflicts::reopen(state.data_dir(), &session, &path).await
}

/// Make the merge commit, or continue the rebase. Hooks run and stream into the checks panel.
#[tauri::command]
#[specta::specta]
pub async fn commit_conflicts(
    app: AppHandle,
    state: State<'_, AppState>,
    session: String,
    op_id: String,
    message: String,
    no_verify: bool,
) -> CommandResult<GitRun> {
    let plan = conflicts::commit_plan(state.data_dir(), &session, &message, no_verify)?;
    let limit = git_ops::inactivity(&state).await;
    let mut run = git_ops::execute(&app, &plan.dir, &op_id, "commit", plan.args, limit).await?;
    if run.outcome == RunOutcome::Passed {
        run.sha = crate::git::exec::run(&plan.dir, &["rev-parse", "HEAD"], &[])
            .await
            .ok()
            .map(|sha| sha.trim().to_owned());
    }
    Ok(run)
}

/// Push the result to the source branch. This is a user action. When it passes, the worktree goes.
#[tauri::command]
#[specta::specta]
pub async fn push_conflicts(
    app: AppHandle,
    state: State<'_, AppState>,
    session: String,
    op_id: String,
    no_verify: bool,
) -> CommandResult<GitRun> {
    let plan = conflicts::push_plan(state.data_dir(), &session, no_verify)?;
    let limit = git_ops::inactivity(&state).await;
    let mut run = git_ops::execute(&app, &plan.dir, &op_id, "push", plan.args, limit).await?;
    if run.outcome == RunOutcome::Passed {
        conflicts::remove(state.data_dir(), &session).await?;
    }
    run.remote = Some("origin".to_owned());
    Ok(run)
}

/// Give up: stop the merge, remove the worktree and forget the session.
#[tauri::command]
#[specta::specta]
pub async fn abort_conflicts(state: State<'_, AppState>, session: String) -> CommandResult<()> {
    conflicts::remove(state.data_dir(), &session).await
}
