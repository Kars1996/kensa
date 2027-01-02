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
use crate::providers::model::UploadedFile;
use crate::providers::host::HostKind;
use crate::providers::uploads::Payload;
use crate::providers::issues::{
    DeletedIssue, Issue, IssueComment, IssueDetail, IssueFilter, IssueOptions, IssuePage, IssuePatch,
    KindChangeResult,
    IssuePerson, LinkedRequest, NewIssue, SavedQuery, mark_open_requests,
};
use crate::secrets;
use crate::state::AppState;
use crate::store::{instances, issue_cache, merge_requests};

/// Where a command goes: an Azure organisation, or a host that has no issues yet.
pub(super) enum Target {
    Azure(Org),
    Unsupported(AppError),
}

pub(super) async fn target_of(state: &State<'_, AppState>, instance_id: i32) -> AppResult<Target> {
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
async fn azure_org(state: &State<'_, AppState>, instance_id: i32) -> AppResult<Org> {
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
) -> AppResult<IssuePage> {
    let (mut issues, total) = azure_boards::list_issues(org, filter).await?;
    // The inbox holds open requests. A row that links one of them knows its state without a call.
    if let Ok(rows) = merge_requests::all(state.db().await?).await {
        let open: Vec<(i32, i32)> = rows.iter().map(|row| (row.instance_id, row.iid)).collect();
        mark_open_requests(&mut issues, &open);
    }
    let page = IssuePage { issues, total, me: me_of(state, org).await?, fetched_at: now_ms() };
    if filter.offset == 0 {
        // A cache that cannot be written must not fail a list that was read fine.
        let _ = issue_cache::put_page(state.db().await?, org.instance_id, filter, &page).await;
    }
    Ok(page)
}

/// One issue read from the host now, saved, and put into the saved lists that hold it.
async fn fresh_detail(state: &State<'_, AppState>, org: &Org, id: i32) -> AppResult<IssueDetail> {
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
) -> AppResult<IssuePage> {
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
) -> AppResult<IssuePage> {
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
) -> AppResult<IssueDetail> {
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
) -> AppResult<IssueDetail> {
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
) -> AppResult<IssueDetail> {
    let org = azure_org(&state, instance_id).await?;
    let mut detail = azure_boards::update_issue(&org, id, &patch).await?;
    if detail.me.id.is_empty() {
        detail.me = me_of(&state, &org).await?;
    }
    save_detail(&state, instance_id, &detail).await;
    Ok(detail)
}

/// Change the kind of many issues, such as every selected Task into an Issue. Each issue is its own
/// edit: the answer lists the issues as they are now and the ones the host refused.
#[tauri::command]
#[specta::specta]
pub async fn change_issue_kinds(
    state: State<'_, AppState>,
    instance_id: i32,
    ids: Vec<i32>,
    kind: String,
) -> AppResult<KindChangeResult> {
    let org = azure_org(&state, instance_id).await?;
    let mut result = azure_boards::change_kinds(&org, &ids, &kind).await;
    for detail in &mut result.changed {
        if detail.me.id.is_empty() {
            detail.me = me_of(&state, &org).await?;
        }
        save_detail(&state, instance_id, detail).await;
    }
    Ok(result)
}

#[tauri::command]
#[specta::specta]
pub async fn add_issue_comment(
    state: State<'_, AppState>,
    instance_id: i32,
    id: i32,
    body: String,
) -> AppResult<IssueComment> {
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
) -> AppResult<IssueComment> {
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
) -> AppResult<()> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::delete_comment(&org, id, &comment_id).await?;
    let _ = issue_cache::update_detail(state.db().await?, instance_id, id, move |detail| {
        detail.comments.retain(|item| item.id != comment_id);
        // The count follows the comments left, so a comment that was gone already is no double step.
        detail.issue.comment_count = u32::try_from(detail.comments.len()).unwrap_or(u32::MAX);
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
) -> AppResult<UploadedFile> {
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
) -> AppResult<UploadedFile> {
    if let Some(target) = crate::commands::s3::enabled(state).await? {
        return crate::commands::s3::upload(&target, file_name, payload).await;
    }
    let org = azure_org(state, instance_id).await?;
    azure_boards::upload_attachment(&org, file_name, payload, issue_id).await
}

#[tauri::command]
#[specta::specta]
pub async fn create_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    issue: NewIssue,
) -> AppResult<Issue> {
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
) -> AppResult<IssueOptions> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::list_options(&org, project.as_deref()).await
}

/// The queries saved on the host, of one project or of the first projects of the account.
#[tauri::command]
#[specta::specta]
pub async fn list_saved_queries(
    state: State<'_, AppState>,
    instance_id: i32,
    project: Option<String>,
) -> AppResult<Vec<SavedQuery>> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::list_saved_queries(&org, project.as_deref()).await
}

/// Delete an issue. It goes to the recycle bin of the host, and `restore_issue` brings it back. With
/// `destroy` it is deleted for good, which the host may refuse. Saved lists and pages lose it.
#[tauri::command]
#[specta::specta]
pub async fn delete_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    id: i32,
    destroy: bool,
) -> AppResult<()> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::delete_issue(&org, &project, id, destroy).await?;
    let _ = issue_cache::remove_issue(state.db().await?, instance_id, id).await;
    Ok(())
}

/// Bring an issue back from the recycle bin. Saved lists are read again, as it can belong in any.
#[tauri::command]
#[specta::specta]
pub async fn restore_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    id: i32,
) -> AppResult<()> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::restore_issue(&org, &project, id).await?;
    let _ = issue_cache::drop_lists(state.db().await?, instance_id).await;
    Ok(())
}

/// Delete an issue of the recycle bin for good. It cannot be undone, and the host may refuse it.
#[tauri::command]
#[specta::specta]
pub async fn destroy_deleted_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    id: i32,
) -> AppResult<()> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::destroy_deleted(&org, &project, id).await?;
    let _ = issue_cache::remove_issue(state.db().await?, instance_id, id).await;
    Ok(())
}

/// The issues in the recycle bin of one project, or of the first projects of the host.
#[tauri::command]
#[specta::specta]
pub async fn list_deleted_issues(
    state: State<'_, AppState>,
    instance_id: i32,
    project: Option<String>,
) -> AppResult<Vec<DeletedIssue>> {
    let org = azure_org(&state, instance_id).await?;
    azure_boards::list_deleted(&org, project.as_deref()).await
}

/// The state, author and reviewers of some pull requests, read from the host. Only a click on
/// "Load PR status" asks for this, so a list never makes a call for each request.
#[tauri::command]
#[specta::specta]
pub async fn load_issue_requests(
    state: State<'_, AppState>,
    instance_id: i32,
    ids: Vec<i32>,
) -> AppResult<Vec<LinkedRequest>> {
    let org = azure_org(&state, instance_id).await?;
    Ok(azure_boards::requests_by_id(&org, &ids).await)
}
