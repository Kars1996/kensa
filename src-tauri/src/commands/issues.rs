//! Issues and work items. Each command finds the host of the instance and hands the work to its
//! provider. A host without issues answers that it cannot do that yet.

use tauri::State;

use crate::error::AppError;
use crate::providers::azure_boards::{self, Org};
use crate::providers::host::HostKind;
use crate::providers::issues::{
    Issue, IssueComment, IssueDetail, IssueFilter, IssueOptions, IssuePatch, NewIssue,
};
use crate::secrets;
use crate::state::AppState;
use crate::store::instances;

type CommandResult<T> = Result<T, AppError>;

/// Where a command goes: an Azure organisation, or a host that has no issues yet.
pub(super) enum Target {
    Azure(Org),
    Unsupported(AppError),
}

pub(super) async fn target_of(state: &State<'_, AppState>, instance_id: i32) -> CommandResult<Target> {
    let instance = instances::find(state.db().await?, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    let host = HostKind::of(&instance.kind);
    if host != HostKind::Azure {
        return Ok(Target::Unsupported(host.unsupported()));
    }
    Ok(Target::Azure(Org {
        instance_id,
        url: instance.base_url,
        token: secrets::read_token(instance_id)?,
    }))
}

/// The issues of one connected host that match a filter, newest change first.
#[tauri::command]
#[specta::specta]
pub async fn list_issues(
    state: State<'_, AppState>,
    instance_id: i32,
    filter: IssueFilter,
) -> CommandResult<Vec<Issue>> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_boards::list_issues(&org, &filter).await,
        Target::Unsupported(error) => Err(error),
    }
}

/// One issue with its description, comments, history, links and the states it can move to.
#[tauri::command]
#[specta::specta]
pub async fn get_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
) -> CommandResult<IssueDetail> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_boards::get_issue(&org, id).await,
        Target::Unsupported(error) => Err(error),
    }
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
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_boards::update_issue(&org, id, &patch).await,
        Target::Unsupported(error) => Err(error),
    }
}

#[tauri::command]
#[specta::specta]
pub async fn add_issue_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
    body: String,
) -> CommandResult<IssueComment> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_boards::add_comment(&org, id, &body).await,
        Target::Unsupported(error) => Err(error),
    }
}

#[tauri::command]
#[specta::specta]
pub async fn create_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    issue: NewIssue,
) -> CommandResult<Issue> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_boards::create_issue(&org, &issue).await,
        Target::Unsupported(error) => Err(error),
    }
}

/// What the pickers can offer: projects, kinds, states, people, labels and sprints.
#[tauri::command]
#[specta::specta]
pub async fn list_issue_options(
    state: State<'_, AppState>,
    instance_id: i32,
    project: Option<String>,
) -> CommandResult<IssueOptions> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_boards::list_options(&org, project.as_deref()).await,
        Target::Unsupported(error) => Err(error),
    }
}
