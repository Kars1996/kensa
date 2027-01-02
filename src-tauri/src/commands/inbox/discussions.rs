use serde::Deserialize;
use specta::Type;
use sqlx::SqlitePool;
use tauri::State;

use crate::error::AppResult;
use crate::providers::host::HostKind;
use crate::providers::model::{
    CommentPosition, Discussion, DraftNote, MergeRequestDetail, PositionKind, ThreadStatus,
};
use crate::providers::{azure_pulls, github_pulls, gitlab};
use crate::state::AppState;
use crate::store::draft_comments::{self, Request};

use super::{api_for, azure_target, github_target, host_of};

/// What the reviewer decides when sending a review.
#[derive(Debug, Clone, Copy, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ReviewDecision {
    Comment,
    Approve,
    RequestChanges,
    /// Azure DevOps only: approve and say there is something to improve.
    ApproveWithSuggestions,
    /// Azure DevOps only: a stronger no than waiting for the author.
    Reject,
}

#[tauri::command]
#[specta::specta]
pub async fn get_discussions(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> AppResult<Vec<Discussion>> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::discussions(&token, &name, iid).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::discussions(&target, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::discussions(&api, project_id, iid).await
}

/// Post a comment now. Give `reply_to` to answer in a thread.
#[tauri::command]
#[specta::specta]
pub async fn post_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    body: String,
    reply_to: Option<String>,
) -> AppResult<()> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::post_comment(&token, &name, iid, &body, reply_to.as_deref()).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::post_comment(&target, iid, &body, reply_to.as_deref()).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::post_note(&api, project_id, iid, &body, reply_to.as_deref()).await
}

/// Start a thread on a line of the diff and post it now.
#[tauri::command]
#[specta::specta]
pub async fn post_diff_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    body: String,
    position: CommentPosition,
) -> AppResult<()> {
    let host = host_of(&state, instance_id).await?;
    if position.kind == PositionKind::File && !host.file_comments() {
        return Err(host.unsupported());
    }
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::post_diff_comment(&token, &name, iid, &body, &position).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::post_diff_comment(&target, iid, &body, &position).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::post_diff_note(&api, project_id, iid, &body, &position).await
}

#[tauri::command]
#[specta::specta]
pub async fn resolve_thread(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    discussion_id: String,
    resolved: bool,
) -> AppResult<()> {
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let status = if resolved { ThreadStatus::Fixed } else { ThreadStatus::Active };
        return azure_pulls::set_thread_status(&target, iid, &discussion_id, status).await;
    }
    let host = host_of(&state, instance_id).await?;
    if host != HostKind::Gitlab {
        return Err(host.unsupported());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::resolve_discussion(&api, project_id, iid, &discussion_id, resolved).await
}

/// Give a thread one of the statuses of Azure DevOps.
#[tauri::command]
#[specta::specta]
pub async fn set_thread_status(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    discussion_id: String,
    status: ThreadStatus,
) -> AppResult<()> {
    let Some(target) = azure_target(&state, instance_id, project_id).await? else {
        return Err(host_of(&state, instance_id).await?.unsupported());
    };
    azure_pulls::set_thread_status(&target, iid, &discussion_id, status).await
}

#[tauri::command]
#[specta::specta]
pub async fn get_draft_notes(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> AppResult<Vec<DraftNote>> {
    match host_of(&state, instance_id).await? {
        HostKind::Github => return Ok(Vec::new()),
        HostKind::Azure => {
            let found = draft_comments::list(state.db().await?, Request { instance_id, project_id, iid }).await?;
            return Ok(found.into_iter().map(Into::into).collect());
        }
        HostKind::Gitlab => {}
    }
    let api = api_for(&state, instance_id).await?;
    // A host older than 15.9 has no drafts. Then the review list is empty, not an error.
    Ok(gitlab::drafts(&api, project_id, iid).await.unwrap_or_default())
}

/// Save a comment in the pending review.
#[tauri::command]
#[specta::specta]
pub async fn add_draft_note(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    body: String,
    position: Option<CommentPosition>,
    reply_to: Option<String>,
) -> AppResult<()> {
    let host = host_of(&state, instance_id).await?;
    if !host.draft_notes() {
        return Err(host.unsupported());
    }
    if position.as_ref().is_some_and(|item| item.kind == PositionKind::File) && !host.file_comments() {
        return Err(host.unsupported());
    }
    if host == HostKind::Azure {
        let request = Request { instance_id, project_id, iid };
        let (position, reply_to) = (position.as_ref(), reply_to.as_deref());
        return draft_comments::add(state.db().await?, request, &body, position, reply_to).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::create_draft(&api, project_id, iid, &body, position.as_ref(), reply_to.as_deref()).await
}

#[tauri::command]
#[specta::specta]
pub async fn delete_draft_note(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    draft_id: i32,
) -> AppResult<()> {
    let host = host_of(&state, instance_id).await?;
    if !host.draft_notes() {
        return Err(host.unsupported());
    }
    if host == HostKind::Azure {
        return draft_comments::remove(state.db().await?, draft_id).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::delete_draft(&api, project_id, iid, draft_id).await
}

/// Post the pending comments Kensa kept for Azure DevOps, oldest first. Each one is forgotten as soon
/// as it is out, so a failure half way leaves only the rest to send again.
async fn send_drafts(db: &SqlitePool, target: &azure_pulls::Target, request: Request) -> AppResult<()> {
    for draft in draft_comments::list(db, request).await? {
        match &draft.position {
            Some(position) => {
                azure_pulls::post_diff_comment(target, request.iid, &draft.body, position).await?;
            }
            None => {
                let reply_to = draft.reply_to.as_deref();
                azure_pulls::post_comment(target, request.iid, &draft.body, reply_to).await?;
            }
        }
        draft_comments::remove(db, draft.id).await?;
    }
    Ok(())
}

/// Submit the review: an optional summary, every pending comment at once, and an optional approval.
/// This is a user action. Nothing in a draft reaches anyone before it.
#[tauri::command]
#[specta::specta]
pub async fn submit_review(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    summary: String,
    decision: ReviewDecision,
) -> AppResult<MergeRequestDetail> {
    let azure = azure_target(&state, instance_id, project_id).await?;
    if azure.is_none()
        && matches!(decision, ReviewDecision::ApproveWithSuggestions | ReviewDecision::Reject)
    {
        return Err(host_of(&state, instance_id).await?.unsupported());
    }
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        let event = match decision {
            ReviewDecision::Comment => "COMMENT",
            ReviewDecision::Approve => "APPROVE",
            ReviewDecision::RequestChanges => "REQUEST_CHANGES",
            ReviewDecision::ApproveWithSuggestions | ReviewDecision::Reject => {
                return Err(HostKind::Github.unsupported());
            }
        };
        github_pulls::submit_review(&token, &name, iid, summary.trim(), event).await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure {
        // Azure has no pending review, so the comments go out one by one, then the summary and the vote.
        send_drafts(state.db().await?, &target, Request { instance_id, project_id, iid }).await?;
        if !summary.trim().is_empty() {
            azure_pulls::post_comment(&target, iid, summary.trim(), None).await?;
        }
        let vote = match decision {
            ReviewDecision::Comment => None,
            ReviewDecision::Approve => Some(azure_pulls::Vote::Approved),
            // The nearest Azure word to "request changes" is "wait for author". "Reject" is harsher.
            ReviewDecision::RequestChanges => Some(azure_pulls::Vote::WaitingForAuthor),
            ReviewDecision::ApproveWithSuggestions => Some(azure_pulls::Vote::ApprovedWithSuggestions),
            ReviewDecision::Reject => Some(azure_pulls::Vote::Rejected),
        };
        if let Some(vote) = vote {
            azure_pulls::vote(&target, iid, vote).await?;
        }
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    let summary = summary.trim();
    if matches!(decision, ReviewDecision::RequestChanges) {
        // GitLab sets the reviewer state from a quick action in the summary note.
        let body = if summary.is_empty() {
            "/submit_review requested_changes".to_owned()
        } else {
            format!("{summary}\n\n/submit_review requested_changes")
        };
        gitlab::create_draft(&api, project_id, iid, &body, None, None).await?;
    } else if !summary.is_empty() {
        gitlab::create_draft(&api, project_id, iid, summary, None, None).await?;
    }
    gitlab::publish_drafts(&api, project_id, iid).await?;
    match decision {
        ReviewDecision::Approve => gitlab::approve(&api, project_id, iid, true).await?,
        // A review that asks for changes takes back an earlier approval.
        ReviewDecision::RequestChanges => {
            let _ = gitlab::approve(&api, project_id, iid, false).await;
        }
        ReviewDecision::Comment
        | ReviewDecision::ApproveWithSuggestions
        | ReviewDecision::Reject => {}
    }
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}
