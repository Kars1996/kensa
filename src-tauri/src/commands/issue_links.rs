//! Links between pull requests, commits and issues. Only Azure DevOps has them so far: its work
//! items link to pull requests and commits. Every other host answers that it cannot do that yet.

use tauri::State;

use crate::commands::issues::{Target, target_of};
use crate::error::AppError;
use crate::providers::azure_boards::Org;
use crate::providers::azure_links;
use crate::providers::azure_pull_search::parse_pull_query;
use crate::providers::azure_pulls;
use crate::providers::azure_pulls::split_path;
use crate::providers::gitlab::MergeRequestRow;
use crate::providers::issues::Issue;
use crate::state::AppState;
use crate::store::merge_requests;

type CommandResult<T> = Result<T, AppError>;

/// The organisation of a request on Azure, with the project and repository of its cached row.
async fn request_target(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> CommandResult<(Org, String, String)> {
    let org = match target_of(state, instance_id).await? {
        Target::Azure(org) => org,
        Target::Unsupported(error) => return Err(error),
    };
    let missing = || AppError::NotFound("that repository. Refresh the inbox.".to_owned());
    let path = merge_requests::project_path(state.db().await?, instance_id, project_id)
        .await?
        .ok_or_else(missing)?;
    let (project, repo) = split_path(&path).ok_or_else(missing)?;
    Ok((org, project.to_owned(), repo.to_owned()))
}

/// The issues linked to a request.
#[tauri::command]
#[specta::specta]
pub async fn list_request_issues(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Vec<Issue>> {
    let (org, project, repo) = request_target(&state, instance_id, project_id).await?;
    azure_links::request_issues(&org, &project, &repo, iid).await
}

/// The issues a request names in its title, description, commit messages or source branch but is
/// not linked to. The commit titles that the commits tab keeps hold only the first line, and Kensa
/// writes its `Related work items:` line in the body, so the full messages are fetched.
#[tauri::command]
#[specta::specta]
pub async fn suggest_request_issues(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Vec<Issue>> {
    let (org, project, repo) = request_target(&state, instance_id, project_id).await?;
    azure_links::suggested_issues(&org, &project, &repo, iid).await
}

/// Link an issue to a request. Linking twice changes nothing.
#[tauri::command]
#[specta::specta]
pub async fn link_issue_to_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    issue_id: i32,
) -> CommandResult<()> {
    let (org, project, repo) = request_target(&state, instance_id, project_id).await?;
    azure_links::link_request(&org, &project, &repo, iid, issue_id).await
}

/// Remove the link between an issue and a request.
#[tauri::command]
#[specta::specta]
pub async fn unlink_issue_from_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    issue_id: i32,
) -> CommandResult<()> {
    let (org, project, repo) = request_target(&state, instance_id, project_id).await?;
    azure_links::unlink_request(&org, &project, &repo, iid, issue_id).await
}

/// Find pull requests on the host for linking: a number, an address or words. It asks the host, so
/// the picker calls it only when the user presses the search button.
#[tauri::command]
#[specta::specta]
pub async fn search_pull_requests(
    state: State<'_, AppState>,
    instance_id: i32,
    query: String,
) -> CommandResult<Vec<MergeRequestRow>> {
    let org = match target_of(&state, instance_id).await? {
        Target::Azure(org) => org,
        Target::Unsupported(error) => return Err(error),
    };
    match parse_pull_query(&query, &org.url) {
        Some(parsed) => azure_pulls::search_pulls(&org.url, &org.token, org.instance_id, &parsed).await,
        None => Ok(Vec::new()),
    }
}

/// Link an issue to a request that is not in the inbox cache, named by its `Project/repo` path as a
/// search result carries it.
#[tauri::command]
#[specta::specta]
pub async fn link_issue_to_request_by_path(
    state: State<'_, AppState>,
    instance_id: i32,
    project_path: String,
    iid: i32,
    issue_id: i32,
) -> CommandResult<()> {
    let org = match target_of(&state, instance_id).await? {
        Target::Azure(org) => org,
        Target::Unsupported(error) => return Err(error),
    };
    let (project, repo) = split_path(&project_path)
        .ok_or_else(|| AppError::InvalidInput(format!("{project_path} is not a Project/repo path")))?;
    azure_links::link_request(&org, project, repo, iid, issue_id).await
}

/// Link an issue to a commit of a repository, named `project` and `repo` as the host names them.
#[tauri::command]
#[specta::specta]
pub async fn link_commit_to_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    repo: String,
    sha: String,
    issue_id: i32,
) -> CommandResult<()> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_links::link_commit(&org, &project, &repo, &sha, issue_id).await,
        Target::Unsupported(error) => Err(error),
    }
}

/// Remove the link between an issue and a commit.
#[tauri::command]
#[specta::specta]
pub async fn unlink_commit_from_issue(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    repo: String,
    sha: String,
    issue_id: i32,
) -> CommandResult<()> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_links::unlink_commit(&org, &project, &repo, &sha, issue_id).await,
        Target::Unsupported(error) => Err(error),
    }
}

/// The issues linked to a commit.
#[tauri::command]
#[specta::specta]
pub async fn list_issues_for_commit(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    repo: String,
    sha: String,
) -> CommandResult<Vec<Issue>> {
    match target_of(&state, instance_id).await? {
        Target::Azure(org) => azure_links::commit_issues(&org, &project, &repo, &sha).await,
        Target::Unsupported(error) => Err(error),
    }
}
