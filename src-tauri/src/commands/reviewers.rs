//! Reviewers, assignees and labels of a request, on every host. Each call returns the request as
//! it is afterwards, so the page can show the host's own answer.

use tauri::State;

use crate::commands::inbox::{api_for, azure_target, github_target, host_of};
use crate::error::AppError;
use crate::providers::gitlab::{self, MergeRequestDetail, MergeRequestUpdate};
use crate::providers::host::HostKind;
use crate::providers::reviewers::{is_guid, next_ids, PersonRef, ReviewerAction};
use crate::providers::{azure_pulls, github_pulls};
use crate::state::AppState;

type CommandResult<T> = Result<T, AppError>;

fn no_update() -> MergeRequestUpdate {
    MergeRequestUpdate {
        title: None,
        description: None,
        reviewer_ids: None,
        assignee_ids: None,
        labels: None,
        milestone_id: None,
        state_event: None,
    }
}

/// Ask a person for a review, take the request back, or mark the reviewer as required.
#[tauri::command]
#[specta::specta]
pub async fn change_reviewer(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    action: ReviewerAction,
    person: PersonRef,
    required: bool,
) -> CommandResult<MergeRequestDetail> {
    let host = host_of(&state, instance_id).await?;
    if !host.reviewers() || (action == ReviewerAction::SetRequired && !host.required_reviewers()) {
        return Err(host.unsupported());
    }
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        let add = action == ReviewerAction::Add;
        github_pulls::set_reviewers(&token, &name, iid, add, std::slice::from_ref(&person.username)).await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        match action {
            ReviewerAction::Add => {
                if !is_guid(&person.id) {
                    return Err(AppError::InvalidInput(
                        "Azure DevOps needs an account it knows by id. Pick the person from the list.".to_owned(),
                    ));
                }
                azure_pulls::add_reviewer(&target, iid, &person.id, required).await?;
            }
            ReviewerAction::Remove => azure_pulls::remove_reviewer(&target, iid, &person.username).await?,
            ReviewerAction::SetRequired => {
                azure_pulls::set_required(&target, iid, &person.username, required).await?;
            }
        }
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    let current = gitlab::merge_request(&api, instance_id, project_id, iid).await?;
    let ids = next_ids(&current.reviewers, action == ReviewerAction::Add, &person)?;
    let update = MergeRequestUpdate { reviewer_ids: Some(ids), ..no_update() };
    gitlab::update_merge_request(&api, project_id, iid, &update).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

/// Add or remove an assignee. Azure DevOps has none.
#[tauri::command]
#[specta::specta]
pub async fn change_assignee(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    add: bool,
    person: PersonRef,
) -> CommandResult<MergeRequestDetail> {
    let host = host_of(&state, instance_id).await?;
    if !host.assignees() {
        return Err(host.unsupported());
    }
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        github_pulls::set_assignees(&token, &name, iid, add, std::slice::from_ref(&person.username)).await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    let api = api_for(&state, instance_id).await?;
    let current = gitlab::merge_request(&api, instance_id, project_id, iid).await?;
    let ids = next_ids(&current.assignees, add, &person)?;
    let update = MergeRequestUpdate { assignee_ids: Some(ids), ..no_update() };
    gitlab::update_merge_request(&api, project_id, iid, &update).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

/// Make the labels of a request exactly this list.
#[tauri::command]
#[specta::specta]
pub async fn change_labels(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    labels: Vec<String>,
) -> CommandResult<MergeRequestDetail> {
    if !host_of(&state, instance_id).await?.labels() {
        return Err(HostKind::Gitlab.unsupported());
    }
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        github_pulls::set_labels(&token, &name, iid, &labels).await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        azure_pulls::set_labels(&target, iid, &labels).await?;
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    let update = MergeRequestUpdate { labels: Some(labels), ..no_update() };
    gitlab::update_merge_request(&api, project_id, iid, &update).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}
