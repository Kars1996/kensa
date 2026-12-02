//! "Work on this": get from a request or an issue to the right branch in the right clone, and the
//! way back from a branch to the requests that carry it.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use crate::error::AppError;
use crate::git::work_branch::{self, Dirty, Options, Progress, Step, Target};
use crate::git::{branches, repo};
use crate::state::AppState;
use crate::store::{instances, local_repos, merge_requests};

type CommandResult<T> = Result<T, AppError>;

/// How the branch is put in front of the user, and what to do with uncommitted work.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkOptions {
    /// `switch` changes the clone's own folder. `worktree` adds a folder beside it.
    pub method: String,
    /// Where worktrees go. Empty means a `.worktrees` folder beside the clone.
    pub worktree_folder: String,
    /// `ask`, `stash`, `worktree` or `switch`. `ask` stops with `needsDecision` when work is open.
    pub dirty: String,
    pub stash_message: String,
}

/// An issue that needs a branch of its own.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewBranch {
    /// The naming template, such as `{type}/{id}-{slug}`.
    pub template: String,
    /// The kind of issue in the host's words: Bug, Task, User Story.
    pub kind: String,
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WorkStatus {
    Done,
    NeedsDecision,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct WorkResult {
    pub status: WorkStatus,
    /// The repo to open. It is the worktree's own repo when a worktree was used.
    pub repo_id: i32,
    pub path: String,
    pub branch: String,
    pub worktree: bool,
    pub stashed: bool,
    pub created: bool,
    /// The branch was checked out already.
    pub already_there: bool,
    /// How many paths have changes, when the answer is `needsDecision`.
    pub dirty_files: u32,
}

/// A request that carries a branch.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LinkedRequestRef {
    pub instance_id: i32,
    pub project_id: i32,
    pub iid: i32,
    pub title: String,
    pub web_url: String,
    pub draft: bool,
    pub target_branch: String,
}

async fn repo_path(state: &State<'_, AppState>, repo_id: i32) -> CommandResult<PathBuf> {
    let found = local_repos::find(state.db().await?, repo_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("local repo {repo_id}")))?;
    Ok(PathBuf::from(found.path))
}

fn options_of(options: &WorkOptions) -> Options {
    let folder = options.worktree_folder.trim();
    Options {
        in_place: options.method != "worktree",
        worktree_folder: (!folder.is_empty()).then(|| PathBuf::from(folder)),
        dirty: Dirty::parse(&options.dirty),
        stash_message: options.stash_message.clone(),
    }
}

/// Run the branch step, then register the folder of a worktree as a repo of its own.
async fn run_work(
    app: &AppHandle,
    state: &State<'_, AppState>,
    repo_id: i32,
    op_id: &str,
    target: Target<'_>,
    options: &WorkOptions,
) -> CommandResult<WorkResult> {
    let path = repo_path(state, repo_id).await?;
    let progress = Progress { app: Some(app), op_id: Some(op_id) };
    let step = work_branch::work_on(progress, &path, target, &options_of(options)).await?;
    let done = match step {
        Step::NeedsDecision { dirty_files } => {
            return Ok(WorkResult {
                status: WorkStatus::NeedsDecision,
                repo_id,
                path: path.to_string_lossy().into_owned(),
                branch: String::new(),
                worktree: false,
                stashed: false,
                created: false,
                already_there: false,
                dirty_files,
            });
        }
        Step::Done(done) => done,
    };
    let mut target_id = repo_id;
    if done.worktree {
        let found = done.path.clone();
        let info = tokio::task::spawn_blocking(move || repo::inspect(&found))
            .await
            .map_err(|error| AppError::Git(error.to_string()))??;
        let added = local_repos::add(
            state.db().await?,
            &info.root.to_string_lossy(),
            &info.name,
            &info.remotes_json,
        )
        .await?;
        target_id = added.id;
    }
    Ok(WorkResult {
        status: WorkStatus::Done,
        repo_id: target_id,
        path: done.path.to_string_lossy().into_owned(),
        branch: done.branch,
        worktree: done.worktree,
        stashed: done.stashed,
        created: done.created,
        already_there: done.already,
        dirty_files: 0,
    })
}

/// The name an issue's branch gets from the naming template.
#[tauri::command]
#[specta::specta]
pub fn work_branch_name(template: String, kind: String, id: String, title: String) -> String {
    work_branch::branch_name(&template, &kind, &id, &title)
}

/// Read the source branch of a request from `origin` and check it out as a tracking branch, or in a
/// worktree. A dirty working tree is never touched without the user's choice.
#[tauri::command]
#[specta::specta]
pub async fn checkout_request_branch(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: i32,
    branch: String,
    op_id: String,
    options: WorkOptions,
) -> CommandResult<WorkResult> {
    run_work(&app, &state, repo_id, &op_id, Target::Existing(branch.trim()), &options).await
}

/// Start a branch for an issue from the default branch, named by the template. A branch that
/// exists already is used as it is.
#[tauri::command]
#[specta::specta]
pub async fn prepare_work_branch(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: i32,
    new_branch: NewBranch,
    op_id: String,
    options: WorkOptions,
) -> CommandResult<WorkResult> {
    let name =
        work_branch::branch_name(&new_branch.template, &new_branch.kind, &new_branch.id, &new_branch.title);
    run_work(&app, &state, repo_id, &op_id, Target::New(&name), &options).await
}

/// The requests whose source branch is `branch` on the project this repo's `origin` points at.
/// It reads the saved inbox, so it works offline.
#[tauri::command]
#[specta::specta]
pub async fn linked_for_branch(
    state: State<'_, AppState>,
    repo_id: i32,
    branch: String,
) -> CommandResult<Vec<LinkedRequestRef>> {
    let path = repo_path(&state, repo_id).await?;
    let Some((host, project)) = branches::origin_web(&path).await else {
        return Ok(Vec::new());
    };
    let db = state.db().await?;
    let hosts: Vec<(i32, String)> = instances::list(db)
        .await?
        .into_iter()
        .map(|instance| (instance.id, work_branch::host_of(&instance.base_url)))
        .collect();
    let rows = merge_requests::all(db).await?;
    Ok(work_branch::matching_requests(rows, &hosts, &host, &project, &branch)
        .into_iter()
        .map(|row| LinkedRequestRef {
            instance_id: row.instance_id,
            project_id: row.project_id,
            iid: row.iid,
            title: row.title,
            web_url: row.web_url,
            draft: row.draft,
            target_branch: row.target_branch,
        })
        .collect())
}
