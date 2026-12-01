//! Issues and work items. Each command finds the host of the instance and hands the work to its
//! provider. A host without issues answers that it cannot do that yet.

use tauri::State;

use crate::error::AppError;
use crate::providers::host::HostKind;
use crate::providers::issues::{
    Issue, IssueComment, IssueDetail, IssueFilter, IssueOptions, IssuePatch, NewIssue,
};
use crate::state::AppState;
use crate::store::instances;

type CommandResult<T> = Result<T, AppError>;

async fn host_of(state: &State<'_, AppState>, instance_id: i32) -> CommandResult<HostKind> {
    let instance = instances::find(state.db().await?, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    Ok(HostKind::of(&instance.kind))
}

/// The issues of one connected host that match a filter, newest change first.
#[tauri::command]
#[specta::specta]
pub async fn list_issues(
    state: State<'_, AppState>,
    instance_id: i32,
    filter: IssueFilter,
) -> CommandResult<Vec<Issue>> {
    let host = host_of(&state, instance_id).await?;
    let _ = filter;
    Err(host.unsupported())
}

/// One issue with its description, comments, history, links and the states it can move to.
#[tauri::command]
#[specta::specta]
pub async fn get_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
) -> CommandResult<IssueDetail> {
    let host = host_of(&state, instance_id).await?;
    let _ = id;
    Err(host.unsupported())
}

/// Change an issue, then return it as it is now.
#[tauri::command]
#[specta::specta]
pub async fn update_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
    patch: IssuePatch,
) -> CommandResult<IssueDetail> {
    let host = host_of(&state, instance_id).await?;
    let _ = (id, patch);
    Err(host.unsupported())
}

#[tauri::command]
#[specta::specta]
pub async fn add_issue_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
    body: String,
) -> CommandResult<IssueComment> {
    let host = host_of(&state, instance_id).await?;
    let _ = (id, body);
    Err(host.unsupported())
}

#[tauri::command]
#[specta::specta]
pub async fn create_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    issue: NewIssue,
) -> CommandResult<Issue> {
    let host = host_of(&state, instance_id).await?;
    let _ = issue;
    Err(host.unsupported())
}

/// What the pickers can offer: projects, kinds, states, people, labels and sprints.
#[tauri::command]
#[specta::specta]
pub async fn list_issue_options(
    state: State<'_, AppState>,
    instance_id: i32,
    project: Option<String>,
) -> CommandResult<IssueOptions> {
    let host = host_of(&state, instance_id).await?;
    let _ = project;
    Err(host.unsupported())
}
