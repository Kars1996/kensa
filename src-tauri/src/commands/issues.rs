//! Issues and work items. Each command finds the host of the instance and hands the work to its
//! provider. A host without issues answers that it cannot do that yet.
//!
//! Issues are local first. A saved list or page is returned at once, and the screen asks for a
//! fresh one with a `refresh_` command when the saved copy is old. Only a missing copy waits for
//! the host. Writes update the saved copies, so a list opened offline agrees with what was changed.

use base64::Engine;
use tauri::State;

use crate::devtools::now_ms;
use crate::error::{AppError, AppResult};
use crate::providers::azure_boards::{self, Org};
use crate::providers::gitlab::UploadedFile;
use crate::providers::host::HostKind;
use crate::providers::uploads::Payload;
use crate::providers::issues::{
    Issue, IssueComment, IssueDetail, IssueFilter, IssueOptions, IssuePage, IssuePatch, IssuePerson,
    NewIssue,
};
use crate::secrets;
use crate::state::AppState;
use crate::store::{instances, issue_cache};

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

/// The organisation of an instance, or the error of a host that has no issues.
async fn azure_org(state: &State<'_, AppState>, instance_id: i32) -> CommandResult<Org> {
    match target_of(state, instance_id).await? {
        Target::Azure(org) => Ok(org),
        Target::Unsupported(error) => Err(error),
    }
}

/// The signed-in person. When the host cannot say, what Kensa stored when the account was added.
async fn me_of(state: &State<'_, AppState>, org: &Org) -> AppResult<IssuePerson> {
    if let Some(me) = azure_boards::current_user(org).await {
        return Ok(me);
    }
    let instance = instances::find(state.db().await?, org.instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {}", org.instance_id)))?;
    Ok(IssuePerson {
        id: instance.username.clone(),
        name: instance.name,
        username: instance.username,
        avatar_url: instance.avatar_url,
    })
}

/// A page read from the host now. The first page is saved. A later page is a "load more" and is not,
/// as only the start of a list is worth having offline.
async fn fresh_page(
    state: &State<'_, AppState>,
    org: &Org,
    filter: &IssueFilter,
) -> CommandResult<IssuePage> {
    let (issues, total) = azure_boards::list_issues(org, filter).await?;
    let page = IssuePage { issues, total, me: me_of(state, org).await?, fetched_at: now_ms() };
    if filter.offset == 0 {
        // A cache that cannot be written must not fail a list that was read fine.
        let _ = issue_cache::put_page(state.db().await?, org.instance_id, filter, &page).await;
    }
    Ok(page)
}

/// One issue read from the host now, saved, and put into the saved lists that hold it.
async fn fresh_detail(state: &State<'_, AppState>, org: &Org, id: i32) -> CommandResult<IssueDetail> {
    let mut detail = azure_boards::get_issue(org, id).await?;
    if detail.me.id.is_empty() {
        detail.me = me_of(state, org).await?;
    }
    save_detail(state, org.instance_id, &detail).await;
    Ok(detail)
}

async fn save_detail(state: &State<'_, AppState>, instance_id: i32, detail: &IssueDetail) {
    let Ok(db) = state.db().await else {
        return;
    };
    let _ = issue_cache::put_detail(db, instance_id, detail).await;
    let _ = issue_cache::replace_row(db, instance_id, &detail.issue).await;
}

/// One page of the issues of a connected host that match a filter, newest change first. A saved
/// first page comes back at once; `refresh_issues` reads the host.
#[tauri::command]
#[specta::specta]
pub async fn list_issues(
    state: State<'_, AppState>,
    instance_id: i32,
    filter: IssueFilter,
) -> CommandResult<IssuePage> {
    let org = azure_org(&state, instance_id).await?;
    if filter.offset == 0
        && let Some(saved) = issue_cache::get_page(state.db().await?, instance_id, &filter).await?
    {
        return Ok(saved);
    }
    fresh_page(&state, &org, &filter).await
}

/// The same list read from the host now. A failure leaves the saved list as it was.
#[tauri::command]
#[specta::specta]
pub async fn refresh_issues(
    state: State<'_, AppState>,
    instance_id: i32,
    filter: IssueFilter,
) -> CommandResult<IssuePage> {
    let org = azure_org(&state, instance_id).await?;
    fresh_page(&state, &org, &filter).await
}

/// One issue with its description, comments, history, links and the states it can move to. A saved
/// copy comes back at once; `refresh_issue` reads the host.
#[tauri::command]
#[specta::specta]
pub async fn get_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
) -> CommandResult<IssueDetail> {
    let org = azure_org(&state, instance_id).await?;
    if let Some(saved) = issue_cache::get_detail(state.db().await?, instance_id, id).await? {
        return Ok(saved);
    }
    fresh_detail(&state, &org, id).await
}

#[tauri::command]
#[specta::specta]
pub async fn refresh_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
) -> CommandResult<IssueDetail> {
    let org = azure_org(&state, instance_id).await?;
    fresh_detail(&state, &org, id).await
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
    let org = azure_org(&state, instance_id).await?;
    let mut detail = azure_boards::update_issue(&org, id, &patch).await?;
    if detail.me.id.is_empty() {
        detail.me = me_of(&state, &org).await?;
    }
    save_detail(&state, instance_id, &detail).await;
    Ok(detail)
}

#[tauri::command]
#[specta::specta]
pub async fn add_issue_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
    body: String,
) -> CommandResult<IssueComment> {
    let org = azure_org(&state, instance_id).await?;
    let comment = azure_boards::add_comment(&org, id, &body).await?;
    let saved = comment.clone();
    let _ = issue_cache::update_detail(state.db().await?, instance_id, id, move |detail| {
        detail.issue.comment_count += 1;
        detail.comments.push(saved);
    })
    .await;
    Ok(comment)
}

/// Change the text of a comment. Only its author can.
#[tauri::command]
#[specta::specta]
pub async fn edit_issue_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
    comment_id: String,
    body: String,
) -> CommandResult<IssueComment> {
    let org = azure_org(&state, instance_id).await?;
    let comment = azure_boards::edit_comment(&org, id, &comment_id, &body).await?;
    let saved = comment.clone();
    let _ = issue_cache::update_detail(state.db().await?, instance_id, id, move |detail| {
        if let Some(slot) = detail.comments.iter_mut().find(|item| item.id == saved.id) {
            *slot = saved;
        }
    })
    .await;
    Ok(comment)
}

#[tauri::command]
#[specta::specta]
pub async fn delete_issue_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
    comment_id: String,
) -> CommandResult<()> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::delete_comment(&org, id, &comment_id).await?;
    let _ = issue_cache::update_detail(state.db().await?, instance_id, id, move |detail| {
        detail.comments.retain(|item| item.id != comment_id);
        detail.issue.comment_count = detail.issue.comment_count.saturating_sub(1);
    })
    .await;
    Ok(())
}

/// Upload a file for an issue's description or a comment. The data comes as base64 text. With an
/// `issue_id` the file is also attached to that issue.
#[tauri::command]
#[specta::specta]
pub async fn upload_issue_attachment(
    state: State<'_, AppState>,
    instance_id: i32,
    file_name: String,
    data_base64: String,
    issue_id: Option<i32>,
) -> CommandResult<UploadedFile> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| AppError::InvalidInput("The file could not be read.".to_owned()))?;
    upload_issue_payload(&state, instance_id, &file_name, Payload::Bytes(bytes), issue_id).await
}

/// The upload of an issue file, from memory or from disk.
pub(crate) async fn upload_issue_payload(
    state: &State<'_, AppState>,
    instance_id: i32,
    file_name: &str,
    payload: Payload,
    issue_id: Option<i32>,
) -> CommandResult<UploadedFile> {
    let org = azure_org(state, instance_id).await?;
    azure_boards::upload_attachment(&org, file_name, payload, issue_id).await
}

#[tauri::command]
#[specta::specta]
pub async fn create_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    issue: NewIssue,
) -> CommandResult<Issue> {
    let org = azure_org(&state, instance_id).await?;
    let created = azure_boards::create_issue(&org, &issue).await?;
    // The new issue can belong in any saved list. The lists are read again on the next visit.
    let _ = issue_cache::drop_lists(state.db().await?, instance_id).await;
    Ok(created)
}

/// What the pickers can offer: projects, kinds, states of each kind, people, labels and sprints.
#[tauri::command]
#[specta::specta]
pub async fn list_issue_options(
    state: State<'_, AppState>,
    instance_id: i32,
    project: Option<String>,
) -> CommandResult<IssueOptions> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::list_options(&org, project.as_deref()).await
}
