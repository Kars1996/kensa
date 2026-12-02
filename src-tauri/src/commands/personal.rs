//! Personal notes and todos. These are the user's own, kept on this machine. They are not the
//! discussion notes of a host (`notes.rs`), and nothing here talks to a host.

use serde::Serialize;
use specta::Type;
use tauri::State;

use crate::commands::pull_requests::{repo_root, resolve};
use crate::error::AppError;
use crate::state::AppState;
use crate::store::personal::{self, NewPersonalItem, PersonalItem, PersonalPatch, PersonalScope};

type CommandResult<T> = Result<T, AppError>;

/// The items of many places at once.
#[tauri::command]
#[specta::specta]
pub async fn personal_list(
    state: State<'_, AppState>,
    scopes: Vec<PersonalScope>,
) -> CommandResult<Vec<PersonalItem>> {
    personal::list(state.db().await?, &scopes).await
}

/// Every todo. Done ones come only when asked for.
#[tauri::command]
#[specta::specta]
pub async fn personal_list_todos(
    state: State<'_, AppState>,
    include_done: bool,
) -> CommandResult<Vec<PersonalItem>> {
    personal::todos(state.db().await?, include_done).await
}

/// The number of open todos, for the badge in the sidebar.
#[tauri::command]
#[specta::specta]
pub async fn personal_open_count(state: State<'_, AppState>) -> CommandResult<i32> {
    personal::open_count(state.db().await?).await
}

#[tauri::command]
#[specta::specta]
pub async fn personal_create(
    state: State<'_, AppState>,
    item: NewPersonalItem,
) -> CommandResult<PersonalItem> {
    personal::create(state.db().await?, &item).await
}

#[tauri::command]
#[specta::specta]
pub async fn personal_update(
    state: State<'_, AppState>,
    id: i32,
    patch: PersonalPatch,
) -> CommandResult<PersonalItem> {
    personal::update(state.db().await?, id, &patch).await
}

#[tauri::command]
#[specta::specta]
pub async fn personal_delete(state: State<'_, AppState>, id: i32) -> CommandResult<()> {
    personal::delete(state.db().await?, id).await
}

/// Put the items in this order.
#[tauri::command]
#[specta::specta]
pub async fn personal_reorder(state: State<'_, AppState>, ids: Vec<i32>) -> CommandResult<()> {
    personal::reorder(state.db().await?, &ids).await
}

/// Notes and todos whose text holds all the words.
#[tauri::command]
#[specta::specta]
pub async fn personal_search(
    state: State<'_, AppState>,
    query: String,
) -> CommandResult<Vec<PersonalItem>> {
    personal::search(state.db().await?, &query, 20).await
}

/// All notes and todos as Markdown.
#[tauri::command]
#[specta::specta]
pub async fn personal_export(state: State<'_, AppState>) -> CommandResult<String> {
    personal::export(state.db().await?).await
}

/// Where a local repo lives on its host, so a branch note can be kept under a name that survives a
/// new clone. It reads the remote and the connected accounts and asks no host.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoOrigin {
    pub instance_id: i32,
    pub project_path: String,
}

#[tauri::command]
#[specta::specta]
pub async fn personal_repo_origin(
    state: State<'_, AppState>,
    repo_id: i32,
) -> CommandResult<Option<RepoOrigin>> {
    let root = repo_root(&state, repo_id).await?;
    Ok(resolve(&state, &root)
        .await
        .ok()
        .map(|(instance, project_path)| RepoOrigin { instance_id: instance.id, project_path }))
}
