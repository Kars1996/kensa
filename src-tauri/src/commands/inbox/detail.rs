use tauri::State;

use crate::error::AppResult;
use crate::providers::host::HostKind;
use crate::providers::model::MergeRequestDetail;
use crate::providers::{azure_pulls, github_pulls, gitlab};
use crate::state::AppState;
use crate::store::cache;

use super::{api_for, azure_target, github_target, host_of};

/// One merge request with its description, people and pipeline.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> AppResult<MergeRequestDetail> {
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
) -> AppResult<String> {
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
) -> AppResult<Option<gitlab::PipelineInfo>> {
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
) -> AppResult<Vec<gitlab::Finding>> {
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
) -> AppResult<()> {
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
) -> AppResult<()> {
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
) -> AppResult<String> {
    let api = api_for(&state, instance_id).await?;
    gitlab::job_log(&api, project_id, job_id).await
}

/// The log of one job of an Azure DevOps build, as plain text.
#[tauri::command]
#[specta::specta]
pub async fn get_build_log(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    build_id: i32,
    log_id: i32,
) -> AppResult<String> {
    let Some(target) = azure_target(&state, instance_id, project_id).await? else {
        return Err(host_of(&state, instance_id).await?.unsupported());
    };
    azure_pulls::build_log(&target, build_id, log_id).await
}

/// Queue the build of an Azure DevOps check again. This is a user action.
#[tauri::command]
#[specta::specta]
pub async fn run_check(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    check_id: String,
) -> AppResult<()> {
    let Some(target) = azure_target(&state, instance_id, project_id).await? else {
        return Err(host_of(&state, instance_id).await?.unsupported());
    };
    azure_pulls::run_check(&target, &check_id).await
}

/// The commits of a merge request, the first one made first.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_commits(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> AppResult<Vec<gitlab::MrCommit>> {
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
) -> AppResult<Vec<gitlab::MrVersion>> {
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
) -> AppResult<String> {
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
) -> AppResult<Option<String>> {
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

/// The bytes of a file at a commit, from whichever host the request lives on.
pub(super) async fn merge_request_blob(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    git_ref: &str,
    path: &str,
) -> AppResult<Option<Vec<u8>>> {
    Ok(if let Some((token, _, name)) = github_target(state, instance_id, project_id).await? {
        github_pulls::file_bytes(&token, &name, git_ref, path).await
    } else if let Some(target) = azure_target(state, instance_id, project_id).await? {
        azure_pulls::file_bytes(&target, git_ref, path).await
    } else {
        let api = api_for(state, instance_id).await?;
        gitlab::repository_file_bytes(&api, project_id, git_ref, path).await
    })
}
