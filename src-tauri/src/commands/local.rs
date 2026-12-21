use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::git::branch_cleanup::{self, BranchDeleteResult, GoneBranch, RemoteDeletePlan};
use crate::git::branch_stats::{self, BranchDiff, BranchStats};
use crate::git::branches::{self, Branch, Contributor};
use crate::git::changes::{self, RepoStatus};
use crate::git::commit_ops::{self, CommitState, ResetMode, ResetPreview, RevertPreview};
use crate::git::diff;
use crate::git::log::{self, LogFilter, LogPage};
use crate::git::unpushed::{CommitInfo, Unpushed, commit_info};
use crate::git::{repo, unpushed};
use crate::state::AppState;
use crate::store::cache;
use crate::store::local_repos::{self, LocalRepo, repo_path};

fn join_error(error: tokio::task::JoinError) -> AppError {
    AppError::Git(error.to_string())
}

#[tauri::command]
#[specta::specta]
pub async fn list_local_repos(state: State<'_, AppState>) -> AppResult<Vec<LocalRepo>> {
    local_repos::list(state.db().await?).await
}

/// Add the repo that contains `path`. A known repo is returned as it is.
#[tauri::command]
#[specta::specta]
pub async fn add_local_repo(state: State<'_, AppState>, path: String) -> AppResult<LocalRepo> {
    let info = tokio::task::spawn_blocking(move || repo::inspect(&PathBuf::from(path)))
        .await
        .map_err(join_error)??;
    local_repos::add(
        state.db().await?,
        &info.root.to_string_lossy(),
        &info.name,
        &info.remotes_json,
    )
    .await
}

#[tauri::command]
#[specta::specta]
pub async fn remove_local_repo(state: State<'_, AppState>, id: i32) -> AppResult<()> {
    crate::store::cache::clear_repo(state.db().await?, id).await?;
    local_repos::remove(state.db().await?, id).await
}

/// The commits that are not pushed yet.
#[tauri::command]
#[specta::specta]
pub async fn get_unpushed(state: State<'_, AppState>, repo_id: i32) -> AppResult<Unpushed> {
    let path = repo_path(&state, repo_id).await?;
    tokio::task::spawn_blocking(move || unpushed::unpushed(&path))
        .await
        .map_err(join_error)?
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    pub commit: CommitInfo,
    /// The commit's changes as a unified git patch.
    pub patch: String,
}

/// One commit with its patch. A commit never changes, so the answer is cached on disk.
#[tauri::command]
#[specta::specta]
pub async fn get_commit_detail(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<CommitDetail> {
    let cache_key = format!("commit:{sha}");
    let cacheable = diff::is_immutable_rev(&sha);
    if cacheable
        && let Some(json) = cache::get(state.db().await?, repo_id, &cache_key).await?
        && let Ok(detail) = serde_json::from_str::<CommitDetail>(&json)
    {
        return Ok(detail);
    }
    let path = repo_path(&state, repo_id).await?;
    let lookup_path = path.clone();
    let lookup_sha = sha.clone();
    let commit = tokio::task::spawn_blocking(move || -> AppResult<CommitInfo> {
        let repo = repo::open(&lookup_path)?;
        let id = repo
            .rev_parse_single(lookup_sha.as_str())
            .map_err(|error| AppError::NotFound(error.to_string()))?;
        let commit = id
            .object()
            .map_err(|error| AppError::Git(error.to_string()))?
            .try_into_commit()
            .map_err(|error| AppError::Git(error.to_string()))?;
        commit_info(&commit)
    })
    .await
    .map_err(join_error)??;
    let patch = diff::commit_patch(&path, &commit.sha).await?;
    let detail = CommitDetail { commit, patch };
    if cacheable && let Ok(json) = serde_json::to_string(&detail) {
        cache::put(state.db().await?, repo_id, &cache_key, &json).await?;
    }
    Ok(detail)
}

/// Staged and unstaged files, plus the branch and its remote position.
#[tauri::command]
#[specta::specta]
pub async fn get_status(state: State<'_, AppState>, repo_id: i32) -> AppResult<RepoStatus> {
    changes::status(&repo_path(&state, repo_id).await?).await
}

/// Every staged change, or every unstaged and untracked change, as one patch.
#[tauri::command]
#[specta::specta]
pub async fn get_changes_patch(
    state: State<'_, AppState>,
    repo_id: i32,
    staged: bool,
) -> AppResult<String> {
    let path = repo_path(&state, repo_id).await?;
    if staged {
        diff::staged_patch(&path).await
    } else {
        diff::unstaged_patch(&path).await
    }
}

/// The text of a file at `WORKTREE`, `INDEX` or a commit-ish. The diff uses it to expand unchanged lines.
/// Versions at a full commit hash never change, so they are cached on disk.
#[tauri::command]
#[specta::specta]
pub async fn read_file_version(
    state: State<'_, AppState>,
    repo_id: i32,
    rev: String,
    path: String,
) -> AppResult<Option<String>> {
    let cache_key = format!("file:{rev}:{path}");
    let cacheable = diff::is_immutable_rev(&rev);
    if cacheable && let Some(text) = cache::get(state.db().await?, repo_id, &cache_key).await? {
        return Ok(Some(text));
    }
    let text = diff::read_version(&repo_path(&state, repo_id).await?, &rev, &path).await?;
    if cacheable && let Some(text) = &text {
        cache::put(state.db().await?, repo_id, &cache_key, text).await?;
    }
    Ok(text)
}

/// A picture in a repo at one point, as a data URL, for the before and after view.
#[tauri::command]
#[specta::specta]
pub async fn read_image_version(
    state: State<'_, AppState>,
    repo_id: i32,
    rev: String,
    path: String,
) -> AppResult<Option<String>> {
    let cache_key = format!("img:{rev}:{path}");
    let cacheable = diff::is_immutable_rev(&rev);
    if cacheable && let Some(url) = cache::get(state.db().await?, repo_id, &cache_key).await? {
        return Ok(Some(url));
    }
    let Some(bytes) = diff::read_bytes(&repo_path(&state, repo_id).await?, &rev, &path).await else {
        return Ok(None);
    };
    let url = diff::image_data_url(&path, &bytes);
    if cacheable
        && let Some(url) = url.as_ref().filter(|url| url.len() <= diff::MAX_CACHED_MEDIA)
    {
        cache::put(state.db().await?, repo_id, &cache_key, url).await?;
    }
    Ok(url)
}

/// Save a file of a repo at one point to a path the user chose. Returns the size in bytes.
#[tauri::command]
#[specta::specta]
pub async fn save_local_media(
    state: State<'_, AppState>,
    repo_id: i32,
    rev: String,
    path: String,
    dest: String,
) -> AppResult<f64> {
    let bytes = diff::read_bytes(&repo_path(&state, repo_id).await?, &rev, &path)
        .await
        .ok_or_else(|| AppError::NotFound("that file".to_owned()))?;
    let size = bytes.len() as f64;
    tokio::fs::write(&dest, bytes).await?;
    Ok(size)
}

/// Stage paths. An empty list stages everything.
#[tauri::command]
#[specta::specta]
pub async fn stage_files(
    state: State<'_, AppState>,
    repo_id: i32,
    paths: Vec<String>,
) -> AppResult<()> {
    changes::stage(&repo_path(&state, repo_id).await?, &paths).await
}

/// Unstage paths. An empty list unstages everything.
#[tauri::command]
#[specta::specta]
pub async fn unstage_files(
    state: State<'_, AppState>,
    repo_id: i32,
    paths: Vec<String>,
) -> AppResult<()> {
    changes::unstage(&repo_path(&state, repo_id).await?, &paths).await
}

/// Throw away changes. The UI must ask the user first.
#[tauri::command]
#[specta::specta]
pub async fn discard_changes(
    state: State<'_, AppState>,
    repo_id: i32,
    tracked: Vec<String>,
    untracked: Vec<String>,
) -> AppResult<()> {
    changes::discard(&repo_path(&state, repo_id).await?, &tracked, &untracked).await
}

#[tauri::command]
#[specta::specta]
pub async fn list_branches(state: State<'_, AppState>, repo_id: i32) -> AppResult<Vec<Branch>> {
    branches::list(&repo_path(&state, repo_id).await?).await
}

#[tauri::command]
#[specta::specta]
pub async fn switch_branch(
    state: State<'_, AppState>,
    repo_id: i32,
    name: String,
) -> AppResult<()> {
    branches::switch(&repo_path(&state, repo_id).await?, &name).await
}

/// Point the repo's `origin` at another address. A repo with no `origin` gets one.
#[tauri::command]
#[specta::specta]
pub async fn set_remote_url(
    state: State<'_, AppState>,
    repo_id: i32,
    url: String,
) -> AppResult<()> {
    let repo = repo_path(&state, repo_id).await?;
    branches::set_origin(&repo, url.trim()).await
}

/// Which supported editors are installed.
#[tauri::command]
#[specta::specta]
pub async fn detect_editors() -> Vec<crate::git::editor::EditorInfo> {
    crate::git::editor::detect().await
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitInfo {
    pub path: Option<String>,
    pub version: Option<String>,
}

/// Where Git is installed and its version.
#[tauri::command]
#[specta::specta]
pub async fn get_git_info() -> GitInfo {
    let (path, version) = crate::git::editor::git_info().await;
    GitInfo { path, version }
}

/// Check a branch out in a new worktree folder, so the user's current branch stays as it is.
/// Returns the folder. A branch that exists only on the remote gets a local branch that tracks it.
#[tauri::command]
#[specta::specta]
pub async fn add_worktree(
    state: State<'_, AppState>,
    repo_id: i32,
    folder: String,
    branch: String,
) -> AppResult<String> {
    let repo = repo_path(&state, repo_id).await?;
    branches::add_worktree(&repo, &PathBuf::from(folder), &branch).await
}

/// The local repo whose `origin` is this project on this host, if there is one.
#[tauri::command]
#[specta::specta]
pub async fn match_local_repo(
    state: State<'_, AppState>,
    host: String,
    project_path: String,
) -> AppResult<Option<LocalRepo>> {
    for repo in local_repos::list(state.db().await?).await? {
        let Some((remote_host, remote_path)) = branches::origin_web(&PathBuf::from(&repo.path)).await
        else {
            continue;
        };
        if remote_host.eq_ignore_ascii_case(&host) && remote_path.eq_ignore_ascii_case(&project_path) {
            return Ok(Some(repo));
        }
    }
    Ok(None)
}

/// Where the work items of a local repo live: the connected Azure DevOps organisation its `origin`
/// points at, and the project and repository in it.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkItemTarget {
    pub instance_id: i32,
    pub project: String,
    pub repo: String,
}

/// The connected Azure DevOps organisation a local repo belongs to, so a commit can be linked to
/// its work items. It is `None` for any other host, and for an organisation that is not connected.
#[tauri::command]
#[specta::specta]
pub async fn get_repo_work_items(
    state: State<'_, AppState>,
    repo_id: i32,
) -> AppResult<Option<WorkItemTarget>> {
    let path = repo_path(&state, repo_id).await?;
    let Some((org, project, repo)) = branches::origin_azure(&path).await else {
        return Ok(None);
    };
    let wanted = format!("https://dev.azure.com/{org}");
    let found = crate::store::instances::list(state.db().await?)
        .await?
        .into_iter()
        .find(|instance| instance.kind == "azure" && instance.base_url.eq_ignore_ascii_case(&wanted));
    Ok(found.map(|instance| WorkItemTarget { instance_id: instance.id, project, repo }))
}

/// The web page of the repo's `origin` on its host, for opening in a browser.
#[tauri::command]
#[specta::specta]
pub async fn get_repo_web_url(
    state: State<'_, AppState>,
    repo_id: i32,
) -> AppResult<Option<String>> {
    let path = repo_path(&state, repo_id).await?;
    Ok(branches::origin_web(&path)
        .await
        .map(|(host, project)| format!("https://{host}/{project}")))
}

/// Apply one commit to the branch that is checked out.
#[tauri::command]
#[specta::specta]
pub async fn cherry_pick_commit(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<()> {
    commit_ops::cherry_pick(&repo_path(&state, repo_id).await?, &sha).await
}

/// What a commit's menu needs: uncommitted work, merge, pushed and HEAD.
#[tauri::command]
#[specta::specta]
pub async fn get_commit_state(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<CommitState> {
    commit_ops::state(&repo_path(&state, repo_id).await?, &sha).await
}

/// Which files a revert touches and which would conflict, without changing anything.
#[tauri::command]
#[specta::specta]
pub async fn get_revert_preview(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<RevertPreview> {
    commit_ops::revert_preview(&repo_path(&state, repo_id).await?, &sha).await
}

/// Add a commit that undoes `sha`. A conflict is undone, so nothing changes.
#[tauri::command]
#[specta::specta]
pub async fn revert_commit(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<()> {
    commit_ops::revert(&repo_path(&state, repo_id).await?, &sha).await
}

/// Start a branch at a commit and switch to it.
#[tauri::command]
#[specta::specta]
pub async fn create_branch_at(
    state: State<'_, AppState>,
    repo_id: i32,
    name: String,
    sha: String,
) -> AppResult<()> {
    commit_ops::branch_here(&repo_path(&state, repo_id).await?, &name, &sha).await
}

/// Look at a commit with HEAD detached.
#[tauri::command]
#[specta::specta]
pub async fn checkout_commit(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<()> {
    commit_ops::checkout(&repo_path(&state, repo_id).await?, &sha).await
}

/// What a reset to a commit would drop, and whether any of it is pushed.
#[tauri::command]
#[specta::specta]
pub async fn get_reset_preview(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<ResetPreview> {
    commit_ops::reset_preview(&repo_path(&state, repo_id).await?, &sha).await
}

/// Move the current branch to a commit. Pushed commits and uncommitted work need an explicit yes.
#[tauri::command]
#[specta::specta]
pub async fn reset_to_commit(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
    mode: ResetMode,
    allow_pushed: bool,
    discard_changes: bool,
) -> AppResult<()> {
    commit_ops::reset(
        &repo_path(&state, repo_id).await?,
        &sha,
        mode,
        allow_pushed,
        discard_changes,
    )
    .await
}

/// What changes from a commit to the one you are on, as one patch.
#[tauri::command]
#[specta::specta]
pub async fn get_compare_patch(
    state: State<'_, AppState>,
    repo_id: i32,
    sha: String,
) -> AppResult<String> {
    commit_ops::compare_with_head(&repo_path(&state, repo_id).await?, &sha).await
}
#[tauri::command]
#[specta::specta]
pub async fn create_branch(
    state: State<'_, AppState>,
    repo_id: i32,
    name: String,
) -> AppResult<()> {
    branches::create(&repo_path(&state, repo_id).await?, &name).await
}

/// The page that starts a pull or merge request for the current branch.
#[tauri::command]
#[specta::specta]
pub async fn get_pull_request_url(
    state: State<'_, AppState>,
    repo_id: i32,
) -> AppResult<Option<String>> {
    let path = repo_path(&state, repo_id).await?;
    let status = changes::status(&path).await?;
    match status.branch {
        Some(branch) => branches::pull_request_url(&path, &branch).await,
        None => Ok(None),
    }
}

#[tauri::command]
#[specta::specta]
pub async fn list_contributors(
    state: State<'_, AppState>,
    repo_id: i32,
) -> AppResult<Vec<Contributor>> {
    branches::contributors(&repo_path(&state, repo_id).await?).await
}

/// Set uncommitted work aside before a branch switch.
#[tauri::command]
#[specta::specta]
pub async fn stash_changes(
    state: State<'_, AppState>,
    repo_id: i32,
    message: String,
) -> AppResult<()> {
    branches::stash(&repo_path(&state, repo_id).await?, &message).await
}

#[tauri::command]
#[specta::specta]
pub async fn delete_branch(
    state: State<'_, AppState>,
    repo_id: i32,
    name: String,
) -> AppResult<()> {
    branches::delete(&repo_path(&state, repo_id).await?, &name).await
}

/// The exact command that deletes a remote branch, after the checks that keep the current and the
/// default branch.
#[tauri::command]
#[specta::specta]
pub async fn plan_remote_branch_delete(
    state: State<'_, AppState>,
    repo_id: i32,
    name: String,
) -> AppResult<RemoteDeletePlan> {
    branch_cleanup::plan_remote_delete(&repo_path(&state, repo_id).await?, &name).await
}

/// Delete a branch from its remote. This is a user action.
#[tauri::command]
#[specta::specta]
pub async fn delete_remote_branch(
    state: State<'_, AppState>,
    repo_id: i32,
    name: String,
) -> AppResult<()> {
    branch_cleanup::delete_remote(&repo_path(&state, repo_id).await?, &name).await
}

/// Local branches whose upstream is gone.
#[tauri::command]
#[specta::specta]
pub async fn list_gone_branches(
    state: State<'_, AppState>,
    repo_id: i32,
) -> AppResult<Vec<GoneBranch>> {
    branch_cleanup::list_gone(&repo_path(&state, repo_id).await?).await
}

/// Delete local branches. `force` uses `git branch -D` for branches git refused as unmerged.
#[tauri::command]
#[specta::specta]
pub async fn delete_local_branches(
    state: State<'_, AppState>,
    repo_id: i32,
    names: Vec<String>,
    force: bool,
) -> AppResult<Vec<BranchDeleteResult>> {
    Ok(branch_cleanup::delete_local(&repo_path(&state, repo_id).await?, &names, force).await)
}

/// Read new commits from the remote. This is a user action.
#[tauri::command]
#[specta::specta]
pub async fn fetch_remote(state: State<'_, AppState>, repo_id: i32) -> AppResult<()> {
    branches::fetch(&repo_path(&state, repo_id).await?).await
}

/// Everything the repo page needs to paint: status, unpushed commits and branches.
/// One call replaces three, and the three reads run at the same time.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoOverview {
    pub status: RepoStatus,
    pub unpushed: Unpushed,
    pub branches: Vec<Branch>,
}

#[tauri::command]
#[specta::specta]
pub async fn get_repo_overview(
    state: State<'_, AppState>,
    repo_id: i32,
) -> AppResult<RepoOverview> {
    let path = repo_path(&state, repo_id).await?;
    let unpushed_path = path.clone();
    let (status, branches, unpushed) = tokio::join!(
        changes::status(&path),
        branches::list(&path),
        async move {
            tokio::task::spawn_blocking(move || unpushed::unpushed(&unpushed_path))
                .await
                .map_err(join_error)?
        }
    );
    Ok(RepoOverview {
        status: status?,
        unpushed: unpushed?,
        branches: branches?,
    })
}

/// One page of the history of every branch. The UI lays out the lanes from the parents.
#[tauri::command]
#[specta::specta]
pub async fn get_log(
    state: State<'_, AppState>,
    repo_id: i32,
    skip: u32,
    limit: Option<u32>,
    filter: Option<LogFilter>,
) -> AppResult<LogPage> {
    let limit = limit.map_or(log::PAGE_COMMITS, |value| value as usize);
    let filter = filter.unwrap_or_default();
    log::log(&repo_path(&state, repo_id).await?, skip as usize, limit, &filter).await
}

/// Take back the last commit and keep its changes staged. Only a commit that is not pushed, so
/// nobody else has it.
#[tauri::command]
#[specta::specta]
pub async fn undo_last_commit(state: State<'_, AppState>, repo_id: i32) -> AppResult<()> {
    let path = repo_path(&state, repo_id).await?;
    let head = crate::git::exec::run(&path, &["rev-parse", "HEAD"], &[]).await?;
    let head = head.trim().to_owned();
    let probe = path.clone();
    let unpushed = tokio::task::spawn_blocking(move || unpushed::unpushed(&probe))
        .await
        .map_err(join_error)??;
    if !unpushed.commits.iter().any(|commit| commit.sha == head) {
        return Err(AppError::InvalidInput(
            "That commit is already pushed. Revert it instead, so nobody's history changes.".to_owned(),
        ));
    }
    crate::git::exec::run(&path, &["reset", "--soft", "HEAD~1"], &[]).await?;
    Ok(())
}

/// Change the message of the last commit, when it is not pushed. The files in it stay as they are.
#[tauri::command]
#[specta::specta]
pub async fn amend_commit_message(
    state: State<'_, AppState>,
    repo_id: i32,
    message: String,
) -> AppResult<()> {
    let message = message.trim().to_owned();
    if message.is_empty() {
        return Err(AppError::InvalidInput("A commit needs a message.".to_owned()));
    }
    let path = repo_path(&state, repo_id).await?;
    let head = crate::git::exec::run(&path, &["rev-parse", "HEAD"], &[]).await?;
    let head = head.trim().to_owned();
    let probe = path.clone();
    let unpushed = tokio::task::spawn_blocking(move || unpushed::unpushed(&probe))
        .await
        .map_err(join_error)??;
    if !unpushed.commits.iter().any(|commit| commit.sha == head) {
        return Err(AppError::InvalidInput(
            "That commit is already pushed. Changing it would rewrite history others have.".to_owned(),
        ));
    }
    // `--only` with no paths changes the message and leaves the index alone.
    crate::git::exec::run(&path, &["commit", "--amend", "--only", "-m", &message], &[]).await?;
    Ok(())
}

/// Look for clones in some folders. With none given, the usual places are searched.
#[tauri::command]
#[specta::specta]
pub async fn scan_repos(folders: Vec<String>) -> Vec<crate::git::scan::FoundRepo> {
    crate::git::scan::scan(folders).await
}

/// The folders that usually hold clones, the ones that exist on this machine.
#[tauri::command]
#[specta::specta]
pub fn default_code_folders() -> Vec<String> {
    crate::git::scan::default_folders()
}

/// Open a repo, or a file in it, in the user's editor. `editor` is `code`, `cursor`, `zed` or
/// `custom`. A custom command may hold `{path}` and `{line}`; without `{path}` the path is added.
#[tauri::command]
#[specta::specta]
pub async fn open_in_editor(
    state: State<'_, AppState>,
    repo_id: i32,
    editor: String,
    custom_command: String,
    path: Option<String>,
    line: Option<u32>,
) -> AppResult<()> {
    let root = repo_path(&state, repo_id).await?;
    let target = match path.as_deref().filter(|path| !path.is_empty()) {
        Some(relative) => root.join(relative),
        None => root,
    };
    crate::git::editor::open(&editor, &custom_command, &target, line).await
}

/// Add patterns to `.gitignore`. Tracked paths in `untrack` also leave the index.
#[tauri::command]
#[specta::specta]
pub async fn ignore_paths(
    state: State<'_, AppState>,
    repo_id: i32,
    patterns: Vec<String>,
    untrack: Vec<String>,
) -> AppResult<()> {
    changes::ignore(&repo_path(&state, repo_id).await?, &patterns, &untrack).await
}

/// How each branch stands against its base: ahead, behind, lines changed and merged state.
/// `limit` caps the branches read, newest first. `fresh` skips the short cache.
#[tauri::command]
#[specta::specta]
pub async fn get_branch_stats(
    state: State<'_, AppState>,
    repo_id: i32,
    limit: u32,
    include_remote: bool,
    fresh: bool,
) -> AppResult<BranchStats> {
    branch_stats::stats(&repo_path(&state, repo_id).await?, limit, include_remote, fresh).await
}

/// Everything a branch changes against its merge base with `base`, as one patch.
/// The answer holds full hashes, so the diff viewer can read both file versions.
#[tauri::command]
#[specta::specta]
pub async fn get_branch_diff(
    state: State<'_, AppState>,
    repo_id: i32,
    branch: String,
    base: String,
) -> AppResult<BranchDiff> {
    branch_stats::diff(&repo_path(&state, repo_id).await?, &branch, &base).await
}
