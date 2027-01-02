use tauri::State;

use crate::error::{AppError, AppResult};
use crate::providers::host::HostKind;
use crate::providers::model::{MergeOptions, MergeRequestDetail, MergeRequestUpdate, Milestone};
use crate::providers::{azure_pulls, github_pulls, gitlab};
use crate::state::AppState;

use super::{api_for, azure_target, github_target, host_of, unsupported};

/// Change a merge request, then return its new state.
#[tauri::command]
#[specta::specta]
pub async fn update_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    update: MergeRequestUpdate,
) -> AppResult<MergeRequestDetail> {
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        // GitHub names people by login, and Kensa holds their ids, so people stay GitLab-only.
        if update.reviewer_ids.is_some() || update.assignee_ids.is_some() || update.labels.is_some() {
            return Err(unsupported());
        }
        let state_name = update.state_event.as_deref().map(|event| match event {
            "close" => "closed",
            _ => "open",
        });
        github_pulls::update_pull(
            &token,
            &name,
            iid,
            update.title.as_deref(),
            update.description.as_deref(),
            state_name,
        )
        .await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        if update.reviewer_ids.is_some()
            || update.assignee_ids.is_some()
            || update.labels.is_some()
            || update.milestone_id.is_some()
        {
            return Err(HostKind::Azure.unsupported());
        }
        // Azure keeps a draft in a field. Kensa's pages mark one with a title prefix, so the prefix
        // sets the field, and a title that is unchanged while the request is a draft takes it off.
        let current = azure_pulls::pull_detail(&target, instance_id, iid).await?;
        let (title, draft) = match update.title.as_deref() {
            Some(text) => {
                let (plain, prefixed) = azure_pulls::split_draft_title(text);
                let lifts = !prefixed && current.row.draft && plain == current.row.title;
                (Some(plain.to_owned()), if prefixed { Some(true) } else if lifts { Some(false) } else { None })
            }
            None => (None, None),
        };
        let status = update.state_event.as_deref().map(|event| match event {
            "close" => "abandoned",
            _ => "active",
        });
        azure_pulls::update_pull(
            &target,
            iid,
            title.as_deref().filter(|text| *text != current.row.title),
            update.description.as_deref(),
            status,
            draft,
        )
        .await?;
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::update_merge_request(&api, project_id, iid, &update).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

/// Ask a reviewer to look at a merge request again, for example after pushing changes.
#[tauri::command]
#[specta::specta]
pub async fn rerequest_review(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    username: String,
) -> AppResult<()> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::request_review(&token, &name, iid, &username).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::reset_vote(&target, iid, &username).await;
    }
    // GitLab has this as a quick action, which also writes the system note people expect.
    let api = api_for(&state, instance_id).await?;
    gitlab::post_note(&api, project_id, iid, &format!("/request_review @{username}"), None).await
}

#[tauri::command]
#[specta::specta]
pub async fn approve_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    approve: bool,
) -> AppResult<MergeRequestDetail> {
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        if !approve {
            return Err(unsupported());
        }
        github_pulls::submit_review(&token, &name, iid, "", "APPROVE").await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let vote = if approve { azure_pulls::Vote::Approved } else { azure_pulls::Vote::Reset };
        azure_pulls::vote(&target, iid, vote).await?;
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::approve(&api, project_id, iid, approve).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

/// Merge. This is a user action. GitLab refuses when the branch moved, so the user's `sha` is sent.
#[tauri::command]
#[specta::specta]
pub async fn merge_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    options: MergeOptions,
) -> AppResult<MergeRequestDetail> {
    if let Some(mode) = options.rebase {
        let host = host_of(&state, instance_id).await?;
        if !host.merge_strategies().contains(&mode.name()) {
            return Err(host.unsupported());
        }
    }
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        let message = options.squash_message();
        github_pulls::merge(&token, &name, iid, options.squash, &options.sha, message).await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let strategy = azure_pulls::MergeStrategy::from_options(options.squash, options.rebase);
        let message = options.squash_message();
        let delete = options.remove_source_branch;
        if options.when_pipeline_succeeds {
            azure_pulls::set_auto_complete(&target, iid, true, strategy, delete, message).await?;
        } else {
            azure_pulls::complete(&target, iid, &options.sha, strategy, delete, message).await?;
            azure_pulls::settle(&target, instance_id, iid, delete).await;
        }
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::merge(&api, project_id, iid, &options).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

/// Apply a suggestion: commit the changed file to the merge request's branch. The text is built in
/// the UI from the file at the head commit, `head_sha`, so every host is given the same thing.
#[tauri::command]
#[specta::specta]
#[allow(clippy::too_many_arguments)]
pub async fn apply_suggestion(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    branch: String,
    head_sha: String,
    path: String,
    content: String,
    message: String,
) -> AppResult<()> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::commit_file(&token, &name, &branch, &path, &content, &message).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::commit_file(&target, &branch, &head_sha, &path, &content, &message).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::commit_file(&api, project_id, &branch, &path, &content, &message).await
}

/// Turn off merging when the pipeline succeeds.
#[tauri::command]
#[specta::specta]
pub async fn cancel_auto_merge(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> AppResult<MergeRequestDetail> {
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let strategy = azure_pulls::MergeStrategy::NoFastForward;
        azure_pulls::set_auto_complete(&target, iid, false, strategy, false, None).await?;
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    if github_target(&state, instance_id, project_id).await?.is_some() {
        return Err(unsupported());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::cancel_auto_merge(&api, project_id, iid).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

#[tauri::command]
#[specta::specta]
pub async fn rebase_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> AppResult<MergeRequestDetail> {
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        let detail =
            github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await?;
        github_pulls::update_branch(&token, &name, iid, &detail.head_sha).await?;
        return Ok(detail);
    }
    if azure_target(&state, instance_id, project_id).await?.is_some() {
        // Azure rebases only while it completes the pull request, so there is no separate call.
        // The merge box offers the rebase strategies instead.
        return Err(AppError::InvalidInput(
            "Azure DevOps rebases while it completes the pull request. Pick a rebase merge.".to_owned(),
        ));
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::rebase(&api, project_id, iid).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

#[tauri::command]
#[specta::specta]
pub async fn list_milestones(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> AppResult<Vec<Milestone>> {
    if !host_of(&state, instance_id).await?.milestones() {
        return Ok(Vec::new());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::milestones(&api, project_id).await
}
