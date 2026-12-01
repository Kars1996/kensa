//! Links between Azure Repos and Azure Boards: the work items of a pull request, linking and
//! unlinking them, and the commits of a work item. A link is an `ArtifactLink` relation on the work
//! item, so every write goes to the work item. The address building and parsing live in
//! `azure_boards_model`.
//!
//! None of this has been run against a live organisation yet. It follows the 7.1 REST reference.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};

use reqwest::Method;
use serde_json::{Value, json};

use crate::error::{AppError, AppResult};
use crate::providers::azure::API_VERSION;
use crate::providers::azure_boards::{Org, get, rows_for, send, send_patch};
use crate::providers::azure_boards_model::{
    CommitLink, add_artifact_link_operation, artifact_link_index, commit_artifact_url,
    commit_work_item_ids, mentioned_work_items, pull_request_artifact_url, pull_work_item_ids,
    remove_relation_operation,
};
use crate::providers::gitlab::percent_encode as encode;
use crate::providers::issues::{Issue, LinkedCommit};

/// The most mentioned work items Kensa looks up for one pull request.
const SUGGESTION_CAP: usize = 10;

/// The GUIDs a work item link needs for one repository.
#[derive(Debug, Clone)]
struct RepoIds {
    project_id: String,
    repo_id: String,
}

/// The ids of each repository, kept for the life of the app. A repository keeps its GUIDs.
static REPOS: LazyLock<Mutex<HashMap<String, RepoIds>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

fn repo_key(org_url: &str, project: &str, repo: &str) -> String {
    format!("{org_url}\n{}\n{}", project.to_lowercase(), repo.to_lowercase())
}

async fn repo_ids(org: &Org, project: &str, repo: &str) -> AppResult<RepoIds> {
    let cache_key = repo_key(&org.url, project, repo);
    if let Some(found) = REPOS.lock().ok().and_then(|cache| cache.get(&cache_key).cloned()) {
        return Ok(found);
    }
    let path = format!(
        "{}/_apis/git/repositories/{}?api-version={API_VERSION}",
        encode(project),
        encode(repo)
    );
    let answer = get(org, &path).await?;
    let ids = RepoIds {
        repo_id: answer["id"].as_str().unwrap_or_default().to_owned(),
        project_id: answer["project"]["id"].as_str().unwrap_or_default().to_owned(),
    };
    if ids.repo_id.is_empty() || ids.project_id.is_empty() {
        return Err(AppError::NotFound(format!("repository {project}/{repo}")));
    }
    if let Ok(mut cache) = REPOS.lock() {
        cache.insert(cache_key, ids.clone());
    }
    Ok(ids)
}

// ---- reading ----

fn pull_path(project: &str, repo: &str, iid: i32) -> String {
    format!("{}/_apis/git/repositories/{}/pullRequests/{iid}", encode(project), encode(repo))
}

async fn linked_ids(org: &Org, project: &str, repo: &str, iid: i32) -> AppResult<Vec<i32>> {
    let path = format!("{}/workitems?api-version={API_VERSION}", pull_path(project, repo, iid));
    Ok(pull_work_item_ids(&get(org, &path).await?))
}

/// The work items linked to a pull request.
pub async fn request_issues(org: &Org, project: &str, repo: &str, iid: i32) -> AppResult<Vec<Issue>> {
    let ids = linked_ids(org, project, repo, iid).await?;
    Ok(rows_for(org, &ids).await)
}

/// The work items a pull request names in its title or description but is not linked to. Numbers that
/// are no work item, or that the token cannot read, are left out.
pub async fn suggested_issues(org: &Org, project: &str, repo: &str, iid: i32) -> AppResult<Vec<Issue>> {
    let path = format!("{}?api-version={API_VERSION}", pull_path(project, repo, iid));
    let (pull, linked) = tokio::join!(get(org, &path), linked_ids(org, project, repo, iid));
    let pull = pull?;
    let linked = linked?;
    let text = format!(
        "{}\n{}",
        pull["title"].as_str().unwrap_or_default(),
        pull["description"].as_str().unwrap_or_default()
    );
    let ids: Vec<i32> = mentioned_work_items(&text)
        .into_iter()
        .filter(|id| !linked.contains(id))
        .take(SUGGESTION_CAP)
        .collect();
    Ok(rows_for(org, &ids).await)
}

/// The work items linked to a commit.
pub async fn commit_issues(org: &Org, project: &str, repo: &str, sha: &str) -> AppResult<Vec<Issue>> {
    let path = format!(
        "{}/_apis/git/repositories/{}/commitsbatch?api-version={API_VERSION}",
        encode(project),
        encode(repo)
    );
    let answer = send(org, Method::POST, &path, &json!({ "ids": [sha], "includeWorkItems": true })).await?;
    Ok(rows_for(org, &commit_work_item_ids(&answer)).await)
}

/// A commit linked to a work item, with its message and address. A commit that cannot be read, for
/// example in a repository the token cannot see, is left out.
async fn linked_commit(org: &Org, link: &CommitLink) -> Option<LinkedCommit> {
    let path = format!(
        "_apis/git/repositories/{}/commits/{}?api-version={API_VERSION}",
        encode(&link.repo_id),
        encode(&link.sha)
    );
    let commit = get(org, &path).await.ok()?;
    Some(LinkedCommit {
        sha: link.sha.clone(),
        title: commit["comment"].as_str().unwrap_or_default().lines().next().unwrap_or_default().to_owned(),
        web_url: commit["remoteUrl"].as_str().unwrap_or_default().to_owned(),
    })
}

pub async fn linked_commits(org: &Org, links: &[CommitLink]) -> Vec<LinkedCommit> {
    let mut seen = std::collections::HashSet::new();
    let unique: Vec<&CommitLink> = links.iter().filter(|link| seen.insert(link.sha.clone())).collect();
    futures_util::future::join_all(unique.into_iter().map(|link| linked_commit(org, link)))
        .await
        .into_iter()
        .flatten()
        .collect()
}

// ---- writing ----

async fn work_item_with_relations(org: &Org, id: i32) -> AppResult<Value> {
    get(org, &format!("_apis/wit/workitems/{id}?$expand=relations&api-version={API_VERSION}")).await
}

async fn patch_item(org: &Org, id: i32, ops: &[Value]) -> AppResult<()> {
    let path = format!("_apis/wit/workitems/{id}?api-version={API_VERSION}");
    send_patch(org, Method::PATCH, &path, ops).await.map(|_: Value| ())
}

/// Add the link when the work item does not have it yet, so a second click changes nothing.
async fn add_link(org: &Org, id: i32, url: &str, name: &str) -> AppResult<()> {
    let item = work_item_with_relations(org, id).await?;
    if artifact_link_index(&item, url).is_some() {
        return Ok(());
    }
    patch_item(org, id, &[add_artifact_link_operation(url, name)]).await
}

/// Remove the link when there is one.
async fn remove_link(org: &Org, id: i32, url: &str) -> AppResult<()> {
    let item = work_item_with_relations(org, id).await?;
    match artifact_link_index(&item, url) {
        Some(index) => patch_item(org, id, &[remove_relation_operation(index)]).await,
        None => Ok(()),
    }
}

pub async fn link_request(org: &Org, project: &str, repo: &str, iid: i32, id: i32) -> AppResult<()> {
    let ids = repo_ids(org, project, repo).await?;
    add_link(org, id, &pull_request_artifact_url(&ids.project_id, &ids.repo_id, iid), "Pull Request").await
}

pub async fn unlink_request(org: &Org, project: &str, repo: &str, iid: i32, id: i32) -> AppResult<()> {
    let ids = repo_ids(org, project, repo).await?;
    remove_link(org, id, &pull_request_artifact_url(&ids.project_id, &ids.repo_id, iid)).await
}

pub async fn link_commit(org: &Org, project: &str, repo: &str, sha: &str, id: i32) -> AppResult<()> {
    let ids = repo_ids(org, project, repo).await?;
    add_link(org, id, &commit_artifact_url(&ids.project_id, &ids.repo_id, sha), "Fixed in Commit").await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repository_keys_ignore_case() {
        assert_eq!(repo_key("o", "Shop", "Web"), repo_key("o", "shop", "WEB"));
        assert_ne!(repo_key("o", "Shop", "Web"), repo_key("p", "Shop", "Web"));
    }

    #[test]
    fn pull_paths_encode_names() {
        assert_eq!(
            pull_path("Shop & Co", "web app", 4),
            "Shop%20%26%20Co/_apis/git/repositories/web%20app/pullRequests/4"
        );
    }
}
