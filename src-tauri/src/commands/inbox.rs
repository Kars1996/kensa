use base64::Engine;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

use crate::error::AppError;
use crate::providers::host::HostKind;
use crate::providers::{azure, azure_pulls, github, github_pulls};
use crate::providers::gitlab::{
    self, Api, CommentPosition, Discussion, DraftNote, LabelInfo, Member, MergeOptions,
    MergeRequestDetail, MergeRequestRow, MergeRequestUpdate, Milestone, UploadedFile,
};
use crate::secrets;
use crate::state::AppState;
use crate::store::{cache, instances, merge_requests};

type CommandResult<T> = Result<T, AppError>;

pub(crate) async fn api_for(state: &State<'_, AppState>, instance_id: i32) -> CommandResult<Api> {
    let db = state.db().await?;
    let instance = instances::find(db, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    // A call that falls through to here is a GitLab call. Azure has its own paths before this.
    if HostKind::of(&instance.kind) == HostKind::Azure {
        return Err(HostKind::Azure.unsupported());
    }
    let token = secrets::read_token(instance_id)?;
    Api::new(&instance.base_url, &token, instance.ca_path.as_deref())
}

/// For a GitHub host, the token, the login and the `owner/name` of the repository.
/// `None` for any other host, which the GitLab code then handles.
pub(crate) async fn github_target(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> CommandResult<Option<(String, String, String)>> {
    let db = state.db().await?;
    let Some(instance) = instances::find(db, instance_id).await? else {
        return Ok(None);
    };
    if HostKind::of(&instance.kind) != HostKind::Github {
        return Ok(None);
    }
    let full_name = merge_requests::project_path(db, instance_id, project_id)
        .await?
        .ok_or_else(|| AppError::NotFound("that repository. Refresh the inbox.".to_owned()))?;
    Ok(Some((secrets::read_token(instance_id)?, instance.username, full_name)))
}

/// The user's GUID on an Azure organisation. A host added before Kensa saved it has none, so ask once.
async fn azure_user_id(
    db: &sqlx::SqlitePool,
    instance: &instances::Instance,
    token: &str,
) -> CommandResult<String> {
    let saved = instances::remote_id(db, instance.id).await?;
    if !saved.is_empty() {
        return Ok(saved);
    }
    let found = azure::connect(&instance.base_url, token).await?;
    instances::set_remote_id(db, instance.id, &found.remote_id).await?;
    Ok(found.remote_id)
}

/// For an Azure DevOps host, everything a call about one repository needs. `None` for any other
/// host.
pub(crate) async fn azure_target(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> CommandResult<Option<azure_pulls::Target>> {
    let db = state.db().await?;
    let Some(instance) = instances::find(db, instance_id).await? else {
        return Ok(None);
    };
    if HostKind::of(&instance.kind) != HostKind::Azure {
        return Ok(None);
    }
    // The inbox and every list Kensa showed know where a request lives. A request opened by its
    // address is saved by `open_pull_request` before it reaches here.
    let path = merge_requests::project_path(db, instance_id, project_id)
        .await?
        .ok_or_else(|| AppError::NotFound("that repository. Refresh the inbox.".to_owned()))?;
    let (project, repo) = azure_pulls::split_path(&path)
        .ok_or_else(|| AppError::NotFound("that repository. Refresh the inbox.".to_owned()))?;
    let token = secrets::read_token(instance_id)?;
    let user_id = azure_user_id(db, &instance, &token).await?;
    Ok(Some(azure_pulls::Target {
        org_url: instance.base_url,
        token,
        user_id,
        project: project.to_owned(),
        repo: repo.to_owned(),
    }))
}

/// The kind of a connected host. Calls only GitLab understands check it first, so they answer
/// without asking another host a question it does not know.
pub(crate) async fn host_of(state: &State<'_, AppState>, instance_id: i32) -> CommandResult<HostKind> {
    Ok(instances::find(state.db().await?, instance_id)
        .await?
        .map_or(HostKind::Gitlab, |item| HostKind::of(&item.kind)))
}

/// The answer for a call the host of this request cannot do yet.
fn unsupported() -> AppError {
    AppError::InvalidInput("Kensa cannot do that on this host yet.".to_owned())
}

/// The user's id on a host. A host added before Kensa stored the id has none, so ask once.
pub(crate) async fn user_id_for(
    state: &State<'_, AppState>,
    instance: &instances::Instance,
) -> CommandResult<i32> {
    let db = state.db().await?;
    if let Some(user_id) = instances::user_id(db, instance.id).await? {
        return Ok(user_id);
    }
    let token = secrets::read_token(instance.id)?;
    let connection =
        gitlab::connect(&instance.base_url, &token, instance.ca_path.as_deref()).await?;
    instances::set_user_id(db, instance.id, connection.user_id).await?;
    Ok(connection.user_id)
}

/// The merge requests Kensa saw last time. This answers at once, with no network.
#[tauri::command]
#[specta::specta]
pub async fn get_inbox(state: State<'_, AppState>) -> CommandResult<Vec<MergeRequestRow>> {
    merge_requests::all(state.db().await?).await
}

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

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct InboxRefresh {
    pub rows: Vec<MergeRequestRow>,
    /// One line per host that failed. The other hosts still update.
    pub errors: Vec<String>,
}

/// The unix seconds now.
fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs() as i64)
}

/// Azure has no comment count in a list. This gives each row the last count Kensa saved, and reads
/// the threads of a few pull requests again: the ones with a new head commit first, then the
/// ones counted longest ago. A row never counted has `-1`, so the first count is not news.
async fn with_comment_counts(
    db: &sqlx::SqlitePool,
    org_url: &str,
    token: &str,
    me: &str,
    mut rows: Vec<MergeRequestRow>,
    before: &[MergeRequestRow],
) -> Vec<MergeRequestRow> {
    use futures_util::StreamExt;

    let Some(owner) = rows.first().map(|row| azure_pulls::count_owner(row.instance_id)) else {
        return rows;
    };
    let mut jobs = Vec::with_capacity(rows.len());
    for row in &mut rows {
        let saved = cache::get(db, owner, &azure_pulls::count_key(row.project_id, row.iid))
            .await
            .ok()
            .flatten()
            .and_then(|text| azure_pulls::decode_count(&text));
        row.comments = saved.map_or(-1, |(count, _)| count);
        let old = before
            .iter()
            .find(|item| item.project_id == row.project_id && item.iid == row.iid);
        jobs.push(azure_pulls::CountJob {
            changed: old.is_none_or(|old| old.head_sha != row.head_sha),
            counted_at: saved.map(|(_, at)| at),
        });
    }
    let chosen = azure_pulls::pick_counts(&jobs, azure_pulls::COUNTS_PER_SYNC);
    let work: Vec<(usize, azure_pulls::Target)> = chosen
        .into_iter()
        .filter_map(|index| {
            let (project, repo) = azure_pulls::split_path(&rows[index].project_path)?;
            Some((
                index,
                azure_pulls::Target {
                    org_url: org_url.to_owned(),
                    token: token.to_owned(),
                    user_id: me.to_owned(),
                    project: project.to_owned(),
                    repo: repo.to_owned(),
                },
            ))
        })
        .collect();
    let counted: Vec<(usize, Option<i32>)> = futures_util::stream::iter(work)
        .map(|(index, target)| {
            let iid = rows[index].iid;
            async move { (index, azure_pulls::count_comments(&target, iid).await.ok()) }
        })
        .buffer_unordered(5)
        .collect()
        .await;
    let at = now_secs();
    for (index, count) in counted {
        let Some(count) = count else { continue };
        let row = &mut rows[index];
        row.comments = count;
        let value = azure_pulls::encode_count(count, at);
        let _ = cache::put(db, owner, &azure_pulls::count_key(row.project_id, row.iid), &value).await;
    }
    rows
}

/// Where a pull request opened by its address lives. The page opens it from these three numbers.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OpenedPull {
    pub instance_id: i32,
    pub project_id: i32,
    pub iid: i32,
}

/// Find a pull request from its web address or its number, and save where it lives so every page
/// can open it. This asks Azure DevOps, which the user did by typing it.
#[tauri::command]
#[specta::specta]
pub async fn open_pull_request(
    state: State<'_, AppState>,
    input: String,
) -> CommandResult<OpenedPull> {
    use crate::providers::azure_open::{self, Named};

    let Some(named) = azure_open::parse(&input) else {
        return Err(AppError::InvalidInput(
            "Enter the web address of an Azure DevOps pull request, or its number.".to_owned(),
        ));
    };
    let db = state.db().await?;
    let hosts: Vec<instances::Instance> = instances::list(db)
        .await?
        .into_iter()
        .filter(|item| HostKind::of(&item.kind) == HostKind::Azure)
        .collect();
    let wanted = match &named {
        Named::Link { org_url, .. } => hosts.iter().find(|item| item.base_url.eq_ignore_ascii_case(org_url)),
        Named::Number(_) if hosts.len() == 1 => hosts.first(),
        Named::Number(_) => {
            return Err(AppError::InvalidInput(
                "More than one Azure DevOps organisation is connected. Paste the web address.".to_owned(),
            ));
        }
    };
    let Some(instance) = wanted else {
        return Err(AppError::NotFound("a connected Azure DevOps organisation for that".to_owned()));
    };
    let token = secrets::read_token(instance.id)?;
    let me = azure_user_id(db, instance, &token).await?;
    let number = match &named {
        Named::Link { number, .. } | Named::Number(number) => *number,
    };
    // Asking by number needs no repository, and the answer says which one it is. This also checks
    // an address, so a wrong project or repository name is never saved.
    let row = azure_pulls::pull_by_number(&instance.base_url, &token, instance.id, &me, number).await?;
    merge_requests::remember_projects(db, instance.id, std::slice::from_ref(&row)).await?;
    Ok(OpenedPull { instance_id: instance.id, project_id: row.project_id, iid: row.iid })
}

/// Ask every connected host for its merge requests, save them, and return the full list.
#[tauri::command]
#[specta::specta]
pub async fn refresh_inbox(state: State<'_, AppState>) -> CommandResult<InboxRefresh> {
    let db = state.db().await?;
    let mut errors = Vec::new();
    for instance in instances::list(db).await? {
        let outcome: CommandResult<Vec<MergeRequestRow>> = async {
            if HostKind::of(&instance.kind) == HostKind::Azure {
                let token = secrets::read_token(instance.id)?;
                let me = azure_user_id(db, &instance, &token).await?;
                let rows =
                    azure_pulls::inbox(&instance.base_url, &token, instance.id, &me).await?;
                let before: Vec<MergeRequestRow> = merge_requests::all(db)
                    .await?
                    .into_iter()
                    .filter(|row| row.instance_id == instance.id)
                    .collect();
                Ok(with_comment_counts(db, &instance.base_url, &token, &me, rows, &before).await)
            } else if instance.kind == "github" {
                let token = secrets::read_token(instance.id)?;
                github::inbox(&token, instance.id, &instance.username).await
            } else {
                let api = api_for(&state, instance.id).await?;
                let user_id = user_id_for(&state, &instance).await?;
                let before: Vec<MergeRequestRow> = merge_requests::all(db)
                    .await?
                    .into_iter()
                    .filter(|row| row.instance_id == instance.id)
                    .collect();
                gitlab::inbox(&api, instance.id, user_id, &before).await
            }
        }
        .await;
        match outcome {
            Ok(rows) => merge_requests::replace(db, instance.id, &rows).await?,
            Err(error) => errors.push(format!("{}: {error}", instance.base_url)),
        }
    }
    Ok(InboxRefresh {
        rows: merge_requests::all(db).await?,
        errors,
    })
}

/// One merge request with its description, people and pipeline.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<MergeRequestDetail> {
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

/// The changes of a merge request as one git patch. A head commit never changes, so the patch
/// is cached by that commit and later opens need no request.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_patch(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    head_sha: String,
) -> CommandResult<String> {
    let db = state.db().await?;
    // Merge request caches live under a negative id, so they never meet a local repo's rows.
    let namespace = -instance_id;
    let key = format!("mr:{project_id}:{iid}:{head_sha}");
    let mut cacheable = !head_sha.is_empty();
    if cacheable && let Some(patch) = cache::get(db, namespace, &key).await? {
        return Ok(patch);
    }
    let patch = if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        github_pulls::pull_patch(&token, &name, iid).await?
    } else if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let (patch, built_from) = azure_pulls::pull_patch(&target, iid).await?;
        // The head the detail named can be a push behind the newest iteration. A patch is only
        // saved under the commit it was built from.
        cacheable = cacheable && built_from == head_sha;
        patch
    } else {
        let api = api_for(&state, instance_id).await?;
        gitlab::merge_request_patch(&api, project_id, iid).await?
    };
    if cacheable {
        cache::put(db, namespace, &key, &patch).await?;
    }
    Ok(patch)
}

/// The latest pipeline of a merge request with its jobs.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_pipeline(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Option<gitlab::PipelineInfo>> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::pull_checks(&token, &name, iid).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::pull_checks(&target, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::merge_request_pipeline(&api, project_id, iid).await
}

/// What the security jobs of the latest pipeline found. GitHub has no such reports here.
#[tauri::command]
#[specta::specta]
pub async fn get_pipeline_findings(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    pipeline_id: i32,
) -> CommandResult<Vec<gitlab::Finding>> {
    if host_of(&state, instance_id).await? != HostKind::Gitlab {
        return Ok(Vec::new());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::pipeline_findings(&api, project_id, pipeline_id).await
}

/// Run the failed jobs of a pipeline again.
#[tauri::command]
#[specta::specta]
pub async fn retry_pipeline(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    pipeline_id: i32,
) -> CommandResult<()> {
    let api = api_for(&state, instance_id).await?;
    gitlab::retry_pipeline(&api, project_id, pipeline_id).await
}

/// Run one job again, or start it when it is manual.
#[tauri::command]
#[specta::specta]
pub async fn retry_job(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    job_id: i32,
    manual: bool,
) -> CommandResult<()> {
    let api = api_for(&state, instance_id).await?;
    gitlab::retry_job(&api, project_id, job_id, manual).await
}

/// The log of a job, as plain text.
#[tauri::command]
#[specta::specta]
pub async fn get_job_log(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    job_id: i32,
) -> CommandResult<String> {
    let api = api_for(&state, instance_id).await?;
    gitlab::job_log(&api, project_id, job_id).await
}

/// The commits of a merge request, the first one made first.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_commits(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Vec<gitlab::MrCommit>> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::pull_commits(&token, &name, iid).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::pull_commits(&target, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::merge_request_commits(&api, project_id, iid).await
}

/// The pushes to a merge request, the newest first.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_versions(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Vec<gitlab::MrVersion>> {
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::pull_versions(&target, iid).await;
    }
    if github_target(&state, instance_id, project_id).await?.is_some() {
        return Ok(Vec::new());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::merge_request_versions(&api, project_id, iid).await
}

/// The changes from one commit to another, or the changes of one commit when `from` is empty.
/// Commits never change, so the patch is cached by the two ids.
#[tauri::command]
#[specta::specta]
pub async fn get_range_patch(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    from_sha: String,
    to_sha: String,
) -> CommandResult<String> {
    let db = state.db().await?;
    let namespace = -instance_id;
    let key = format!("range:{project_id}:{from_sha}:{to_sha}");
    if let Some(patch) = cache::get(db, namespace, &key).await? {
        return Ok(patch);
    }
    let patch = if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        if from_sha.is_empty() {
            github_pulls::commit_patch(&token, &name, &to_sha).await?
        } else {
            github_pulls::range_patch(&token, &name, &from_sha, &to_sha).await?
        }
    } else if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        if from_sha.is_empty() {
            azure_pulls::commit_patch(&target, &to_sha).await?
        } else {
            azure_pulls::range_patch(&target, &from_sha, &to_sha).await?
        }
    } else {
        let api = api_for(&state, instance_id).await?;
        if from_sha.is_empty() {
            gitlab::commit_patch(&api, project_id, &to_sha).await?
        } else {
            gitlab::range_patch(&api, project_id, &from_sha, &to_sha).await?
        }
    };
    cache::put(db, namespace, &key, &patch).await?;
    Ok(patch)
}

/// A file of a merge request at one commit. Commits never change, so the text is cached.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_file(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    git_ref: String,
    path: String,
) -> CommandResult<Option<String>> {
    let db = state.db().await?;
    let namespace = -instance_id;
    let key = format!("file:{project_id}:{git_ref}:{path}");
    if let Some(text) = cache::get(db, namespace, &key).await? {
        return Ok(Some(text));
    }
    let text = if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        github_pulls::file_text(&token, &name, &git_ref, &path).await?
    } else if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        azure_pulls::file_text(&target, &git_ref, &path).await?
    } else {
        let api = api_for(&state, instance_id).await?;
        gitlab::repository_file(&api, project_id, &git_ref, &path).await?
    };
    if let Some(text) = &text {
        cache::put(db, namespace, &key, text).await?;
    }
    Ok(text)
}

/// A picture of a merge request at one commit, as a data URL, for the before and after view.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_image(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    git_ref: String,
    path: String,
) -> CommandResult<Option<String>> {
    let db = state.db().await?;
    let namespace = -instance_id;
    let key = format!("img:{project_id}:{git_ref}:{path}");
    if let Some(url) = cache::get(db, namespace, &key).await? {
        return Ok(Some(url));
    }
    let bytes = merge_request_blob(&state, instance_id, project_id, &git_ref, &path).await?;
    let url = bytes.and_then(|bytes| crate::git::diff::image_data_url(&path, &bytes));
    // A long video stays out of the cache. It would fill the cache and load again when needed.
    if let Some(url) = url.as_ref().filter(|url| url.len() <= crate::git::diff::MAX_CACHED_MEDIA) {
        cache::put(db, namespace, &key, url).await?;
    }
    Ok(url)
}

/// The bytes of a file at a commit, from whichever host the request lives on.
async fn merge_request_blob(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    git_ref: &str,
    path: &str,
) -> CommandResult<Option<Vec<u8>>> {
    Ok(if let Some((token, _, name)) = github_target(state, instance_id, project_id).await? {
        github_pulls::file_bytes(&token, &name, git_ref, path).await
    } else if let Some(target) = azure_target(state, instance_id, project_id).await? {
        azure_pulls::file_bytes(&target, git_ref, path).await
    } else {
        let api = api_for(state, instance_id).await?;
        gitlab::repository_file_bytes(&api, project_id, git_ref, path).await
    })
}

/// Save a picture, video or other file of a request, at one commit, to a path the user chose. The
/// bytes go from the host to the file in the core and never pass through the webview. Returns
/// the size in bytes.
#[tauri::command]
#[specta::specta]
pub async fn save_merge_request_media(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    git_ref: String,
    path: String,
    dest: String,
) -> CommandResult<f64> {
    let bytes = merge_request_blob(&state, instance_id, project_id, &git_ref, &path)
        .await?
        .ok_or_else(|| AppError::NotFound("that file".to_owned()))?;
    let size = bytes.len() as f64;
    tokio::fs::write(&dest, bytes).await?;
    Ok(size)
}

/// Merged or closed merge requests of every host. These load live and are not kept.
#[tauri::command]
#[specta::specta]
pub async fn get_past_merge_requests(
    state: State<'_, AppState>,
    mr_state: String,
) -> CommandResult<Vec<MergeRequestRow>> {
    if mr_state != "merged" && mr_state != "closed" {
        return Err(AppError::InvalidInput("Pick merged or closed.".to_owned()));
    }
    let db = state.db().await?;
    let mut rows = Vec::new();
    for instance in instances::list(db).await? {
        // A host that fails only leaves its own requests out of the list.
        let one: CommandResult<Vec<MergeRequestRow>> = async {
            if HostKind::of(&instance.kind) == HostKind::Azure {
                let token = secrets::read_token(instance.id)?;
                let me = azure_user_id(db, &instance, &token).await?;
                azure_pulls::past(&instance.base_url, &token, instance.id, &me, &mr_state).await
            } else if instance.kind == "github" {
                let token = secrets::read_token(instance.id)?;
                github::past(&token, instance.id, &instance.username, &mr_state).await
            } else {
                let api = api_for(&state, instance.id).await?;
                let user_id = user_id_for(&state, &instance).await?;
                gitlab::past(&api, instance.id, user_id, &mr_state).await
            }
        }
        .await;
        if let Ok(found) = one {
            // Keep where each one lives, so a past request opens later without the inbox.
            merge_requests::remember_projects(db, instance.id, &found).await?;
            rows.extend(found);
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

/// Change a merge request, then return its new state.
#[tauri::command]
#[specta::specta]
pub async fn update_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    update: MergeRequestUpdate,
) -> CommandResult<MergeRequestDetail> {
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
) -> CommandResult<()> {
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
) -> CommandResult<MergeRequestDetail> {
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        if !approve {
            return Err(unsupported());
        }
        github_pulls::submit_review(&token, &name, iid, "", "APPROVE").await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let vote = if approve { azure_pulls::Vote::Approved } else { azure_pulls::Vote::NoVote };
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
) -> CommandResult<MergeRequestDetail> {
    if let Some(mode) = options.rebase {
        let host = host_of(&state, instance_id).await?;
        if !host.merge_strategies().contains(&mode.name()) {
            return Err(host.unsupported());
        }
    }
    if let Some((token, login, name)) = github_target(&state, instance_id, project_id).await? {
        github_pulls::merge(&token, &name, iid, options.squash, &options.sha).await?;
        return github_pulls::pull_detail(&token, instance_id, project_id, &name, iid, &login).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let strategy = azure_pulls::MergeStrategy::from_options(options.squash, options.rebase);
        if options.when_pipeline_succeeds {
            azure_pulls::set_auto_complete(&target, iid, true, strategy, options.remove_source_branch)
                .await?;
        } else {
            azure_pulls::complete(&target, iid, &options.sha, strategy, options.remove_source_branch)
                .await?;
        }
        return azure_pulls::pull_detail(&target, instance_id, iid).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::merge(&api, project_id, iid, &options).await?;
    gitlab::merge_request(&api, instance_id, project_id, iid).await
}

/// Apply a suggestion: commit the changed file to the merge request's branch. The text is built in
/// the UI from the file at the head commit, so GitLab and GitHub are given the same thing.
#[tauri::command]
#[specta::specta]
#[allow(clippy::too_many_arguments)]
pub async fn apply_suggestion(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    branch: String,
    path: String,
    content: String,
    message: String,
) -> CommandResult<()> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::commit_file(&token, &name, &branch, &path, &content, &message).await;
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
) -> CommandResult<MergeRequestDetail> {
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        azure_pulls::set_auto_complete(&target, iid, false, azure_pulls::MergeStrategy::NoFastForward, false)
            .await?;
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
) -> CommandResult<MergeRequestDetail> {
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
pub async fn search_members(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    query: String,
) -> CommandResult<Vec<Member>> {
    if !host_of(&state, instance_id).await?.project_pickers() {
        return Ok(Vec::new());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::search_members(&api, project_id, &query).await
}

#[tauri::command]
#[specta::specta]
pub async fn list_labels(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> CommandResult<Vec<LabelInfo>> {
    if !host_of(&state, instance_id).await?.project_pickers() {
        return Ok(Vec::new());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::labels(&api, project_id).await
}

#[tauri::command]
#[specta::specta]
pub async fn list_milestones(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> CommandResult<Vec<Milestone>> {
    if !host_of(&state, instance_id).await?.project_pickers() {
        return Ok(Vec::new());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::milestones(&api, project_id).await
}

/// A picture behind an Azure DevOps sign-in, such as an avatar, as a data URL. `None` when the
/// host is not Azure or the picture is not inside the organisation.
async fn azure_image(
    state: &State<'_, AppState>,
    instance_id: i32,
    url: &str,
) -> CommandResult<Option<String>> {
    let Some(instance) = instances::find(state.db().await?, instance_id).await? else {
        return Ok(None);
    };
    if HostKind::of(&instance.kind) != HostKind::Azure || !url.starts_with(&instance.base_url) {
        return Ok(None);
    }
    let token = secrets::read_token(instance_id)?;
    let Ok(bytes) = azure::get_bytes(&instance.base_url, &token, url).await else {
        return Ok(None);
    };
    Ok(azure::sniff_image(&bytes).map(|mime| {
        format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes))
    }))
}

/// An image behind GitLab's login, as a data URL. Saved after the first load.
async fn image_data_url(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: &str,
) -> CommandResult<Option<String>> {
    let db = state.db().await?;
    let namespace = -instance_id;
    let key = format!("asset:{url}");
    if let Some(data_url) = cache::get(db, namespace, &key).await? {
        return Ok(Some(data_url));
    }
    if let Some(found) = azure_image(state, instance_id, url).await? {
        cache::put(db, namespace, &key, &found).await?;
        return Ok(Some(found));
    }
    let api = api_for(state, instance_id).await?;
    // A project upload loads through the API, which accepts the token. Other pictures use the web address.
    let mut found = None;
    if let (Some(project_id), Some((secret, name))) = (project_id, gitlab::upload_parts(url)) {
        found = api.get_upload(project_id, &secret, &name).await;
    }
    let found = match found {
        Some(found) => Some(found),
        None => api.get_image(url).await?,
    };
    let Some((content_type, bytes)) = found else {
        return Ok(None);
    };
    let data_url = format!(
        "data:{content_type};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    );
    cache::put(db, namespace, &key, &data_url).await?;
    Ok(Some(data_url))
}

/// Keep the media folder under a size. The oldest files go first.
fn prune_media(folder: &std::path::Path) {
    const MAX_BYTES: u64 = 1024 * 1024 * 1024;
    let Ok(entries) = std::fs::read_dir(folder) else {
        return;
    };
    let mut files: Vec<_> = entries
        .flatten()
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            Some((meta.modified().ok()?, meta.len(), entry.path()))
        })
        .collect();
    let mut total: u64 = files.iter().map(|(_, size, _)| size).sum();
    files.sort_by_key(|(time, _, _)| *time);
    for (_, size, path) in files {
        if total <= MAX_BYTES {
            break;
        }
        if std::fs::remove_file(path).is_ok() {
            total -= size;
        }
    }
}

/// A video or other large file behind GitLab's login, saved to the cache folder. The page plays
/// it from there through the asset protocol, so it can seek without loading all of it into memory.
#[tauri::command]
#[specta::specta]
pub async fn get_media(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: String,
) -> CommandResult<Option<String>> {
    use std::hash::{Hash, Hasher};
    use tauri::Manager;

    // The extension comes from text that anyone can write, so it is kept plain.
    let raw = url.split('?').next().unwrap_or_default().rsplit('.').next().unwrap_or("bin");
    let extension = if raw.len() <= 5 && raw.chars().all(|c| c.is_ascii_alphanumeric()) { raw } else { "bin" };
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (instance_id, &url).hash(&mut hasher);
    let folder = app
        .path()
        .app_cache_dir()
        .map_err(|error| AppError::Io(error.to_string()))?
        .join("media");
    let file = folder.join(format!("{:016x}.{extension}", hasher.finish()));
    if file.exists() {
        return Ok(Some(file.to_string_lossy().into_owned()));
    }
    let api = api_for(&state, instance_id).await?;
    let (Some(project_id), Some((secret, name))) = (project_id, gitlab::upload_parts(&url)) else {
        return Ok(None);
    };
    let Some(bytes) = api.get_upload_raw(project_id, &secret, &name).await else {
        return Ok(None);
    };
    std::fs::create_dir_all(&folder)?;
    // Write beside, then rename, so a half-written file is never played.
    let partial = file.with_extension("part");
    std::fs::write(&partial, bytes)?;
    std::fs::rename(&partial, &file)?;
    prune_media(&folder);
    Ok(Some(file.to_string_lossy().into_owned()))
}

/// An image as a data URL the page can show. This covers avatars and the pictures in
/// descriptions and comments.
#[tauri::command]
#[specta::specta]
pub async fn get_asset(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: String,
) -> CommandResult<Option<String>> {
    image_data_url(&state, instance_id, project_id, &url).await
}

/// Save an image to a file the user chose.
#[tauri::command]
#[specta::specta]
pub async fn save_asset(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: String,
    path: String,
) -> CommandResult<()> {
    let data_url = image_data_url(&state, instance_id, project_id, &url)
        .await?
        .ok_or_else(|| AppError::NotFound("that image".to_owned()))?;
    let encoded = data_url
        .split_once(',')
        .map(|(_, rest)| rest)
        .ok_or_else(|| AppError::Io("the image is damaged".to_owned()))?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|_| AppError::Io("the image is damaged".to_owned()))?;
    std::fs::write(path, bytes)?;
    Ok(())
}

/// Upload a file to a project, for the description or a comment. The data comes as base64 text.
#[tauri::command]
#[specta::specta]
pub async fn upload_file(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    file_name: String,
    data_base64: String,
) -> CommandResult<UploadedFile> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| AppError::InvalidInput("The file could not be read.".to_owned()))?;
    let host = host_of(&state, instance_id).await?;
    if !host.project_pickers() {
        return Err(host.unsupported());
    }
    let api = api_for(&state, instance_id).await?;
    api.upload(project_id, &file_name, bytes).await
}

#[tauri::command]
#[specta::specta]
pub async fn get_discussions(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Vec<Discussion>> {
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
) -> CommandResult<()> {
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
) -> CommandResult<()> {
    // A suggestion block only means something on a host that can apply it.
    let host = host_of(&state, instance_id).await?;
    if !host.suggestions() && body.contains("```suggestion") {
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
) -> CommandResult<()> {
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::resolve_thread(&target, iid, &discussion_id, resolved).await;
    }
    let host = host_of(&state, instance_id).await?;
    if !host.project_pickers() {
        return Err(host.unsupported());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::resolve_discussion(&api, project_id, iid, &discussion_id, resolved).await
}

#[tauri::command]
#[specta::specta]
pub async fn get_draft_notes(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Vec<DraftNote>> {
    if host_of(&state, instance_id).await? != HostKind::Gitlab {
        return Ok(Vec::new());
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
) -> CommandResult<()> {
    let host = host_of(&state, instance_id).await?;
    if !host.draft_notes() {
        return Err(host.unsupported());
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
) -> CommandResult<()> {
    let host = host_of(&state, instance_id).await?;
    if !host.draft_notes() {
        return Err(host.unsupported());
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::delete_draft(&api, project_id, iid, draft_id).await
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
) -> CommandResult<MergeRequestDetail> {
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
        // Azure has no pending review, so the summary goes out as a comment and then the vote.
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
