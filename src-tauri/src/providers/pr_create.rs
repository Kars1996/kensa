//! Creating a pull or merge request on each host.
//!
//! The request shapes come from the GitLab, GitHub and Azure DevOps REST documentation. Nothing in
//! this file has been run against a live host yet.

use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::providers::azure::{self, segment};
use crate::providers::azure_pulls::{self, Target};
use crate::providers::github;
use crate::providers::github_pulls::{self, send_json};
use crate::providers::gitlab::{self, Api, MergeRequestRow};
use crate::providers::host::HostKind;

/// What the create dialog sends. A field a host cannot use is left out of its request.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewRequest {
    pub source_branch: String,
    pub target_branch: String,
    pub title: String,
    pub description: String,
    pub draft: bool,
    /// GitLab user ids, GitHub logins or Azure identity ids, as text.
    pub reviewers: Vec<String>,
    /// A GitLab user id or a GitHub login. Azure has no assignee.
    pub assignee: Option<String>,
    pub labels: Vec<String>,
    /// Join the commits into one when the request is merged. GitLab and Azure take this at creation.
    pub squash: bool,
    pub delete_source_branch: bool,
    /// Azure work items to link. GitHub and GitLab link by a `Closes #n` line in the description.
    pub work_item_ids: Vec<i32>,
}

impl NewRequest {
    /// The request with the fields this kind of host cannot take cleared, so a stale choice in the
    /// dialog never reaches a host that has no such field.
    pub fn for_host(mut self, kind: HostKind) -> Self {
        if !kind.create_labels() {
            self.labels.clear();
        }
        if !kind.create_assignee() {
            self.assignee = None;
        }
        if !kind.create_merge_options() {
            self.squash = false;
            self.delete_source_branch = false;
        }
        if kind != HostKind::Azure {
            self.work_item_ids.clear();
        }
        self
    }
}

/// A request that now exists, and what could not be set on it.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CreatedRequest {
    pub row: MergeRequestRow,
    /// Things the host refused after the request was made, such as a reviewer who cannot review.
    pub warnings: Vec<String>,
}

/// The branches of a repository on its host.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct HostBranches {
    pub default_branch: Option<String>,
    pub branches: Vec<String>,
}

const DRAFT_PREFIX: &str = "Draft: ";

/// GitLab marks a draft with a title prefix and has no field for it.
pub fn gitlab_title(title: &str, draft: bool) -> String {
    let (plain, already) = azure_pulls::split_draft_title(title.trim());
    if draft || already { format!("{DRAFT_PREFIX}{}", plain.trim()) } else { plain.trim().to_owned() }
}

/// The GitLab request: `POST /projects/:id/merge_requests`.
pub fn gitlab_body(request: &NewRequest) -> Value {
    let mut body = json!({
        "source_branch": request.source_branch,
        "target_branch": request.target_branch,
        "title": gitlab_title(&request.title, request.draft),
        "description": request.description,
        "squash": request.squash,
        "remove_source_branch": request.delete_source_branch,
    });
    let reviewers: Vec<i64> = request.reviewers.iter().filter_map(|id| id.parse().ok()).collect();
    if !reviewers.is_empty() {
        body["reviewer_ids"] = json!(reviewers);
    }
    if let Some(id) = request.assignee.as_deref().and_then(|id| id.parse::<i64>().ok()) {
        body["assignee_id"] = json!(id);
    }
    if !request.labels.is_empty() {
        body["labels"] = json!(request.labels.join(","));
    }
    body
}

/// The GitHub request: `POST /repos/:owner/:repo/pulls`. Reviewers, labels and assignees are
/// separate calls, since this endpoint takes none of them.
pub fn github_body(request: &NewRequest) -> Value {
    json!({
        "title": request.title.trim(),
        "head": request.source_branch,
        "base": request.target_branch,
        "body": request.description,
        "draft": request.draft,
    })
}

fn heads(branch: &str) -> String {
    if branch.starts_with("refs/") { branch.to_owned() } else { format!("refs/heads/{branch}") }
}

/// The Azure DevOps request: `POST .../pullrequests`. The squash and delete choices are stored as
/// completion options, which Azure applies when the request is completed.
pub fn azure_body(request: &NewRequest) -> Value {
    let (title, prefixed) = azure_pulls::split_draft_title(request.title.trim());
    let mut body = json!({
        "sourceRefName": heads(&request.source_branch),
        "targetRefName": heads(&request.target_branch),
        "title": title,
        "description": request.description,
        "isDraft": request.draft || prefixed,
    });
    let reviewers: Vec<Value> =
        request.reviewers.iter().filter(|id| !id.is_empty()).map(|id| json!({ "id": id })).collect();
    if !reviewers.is_empty() {
        body["reviewers"] = json!(reviewers);
    }
    let work_items: Vec<Value> = request.work_item_ids.iter().map(|id| json!({ "id": id.to_string() })).collect();
    if !work_items.is_empty() {
        body["workItemRefs"] = json!(work_items);
    }
    if request.squash || request.delete_source_branch {
        body["completionOptions"] = json!({
            "mergeStrategy": if request.squash { "squash" } else { "noFastForward" },
            "deleteSourceBranch": request.delete_source_branch,
        });
    }
    body
}

/// Whether a host's refusal says a request for this branch is already open.
pub fn is_existing_request(message: &str) -> bool {
    let text = message.to_lowercase();
    text.contains("already exists") || text.contains("another open merge request")
}

/// The error to show, which keeps the host's words and says what Kensa can do about a clash.
pub fn explain(error: AppError) -> AppError {
    match error {
        AppError::Network(message) if is_existing_request(&message) => AppError::InvalidInput(format!(
            "A request already exists for this branch. {message}"
        )),
        other => other,
    }
}

// ---- GitLab ----

#[derive(Deserialize)]
struct GitlabProject {
    id: i32,
    #[serde(default)]
    default_branch: Option<String>,
}

/// The id and default branch of a project, from its path.
pub async fn gitlab_project(api: &Api, path: &str) -> AppResult<(i32, Option<String>)> {
    let found: GitlabProject = api.get(&format!("projects/{}", gitlab::percent_encode(path))).await?;
    Ok((found.id, found.default_branch))
}

pub async fn gitlab_branches(api: &Api, project_id: i32, query: &str) -> AppResult<HostBranches> {
    #[derive(Deserialize)]
    struct Branch {
        name: String,
        #[serde(default)]
        default: bool,
    }
    let search = if query.trim().is_empty() { String::new() } else { format!("&search={}", gitlab::percent_encode(query.trim())) };
    let found: Vec<Branch> =
        api.get(&format!("projects/{project_id}/repository/branches?per_page=100{search}")).await?;
    Ok(HostBranches {
        default_branch: found.iter().find(|branch| branch.default).map(|branch| branch.name.clone()),
        branches: found.into_iter().map(|branch| branch.name).collect(),
    })
}

pub async fn create_gitlab(
    api: &Api,
    instance_id: i32,
    project_id: i32,
    request: &NewRequest,
) -> AppResult<CreatedRequest> {
    let made = api
        .send_json(Method::POST, &format!("projects/{project_id}/merge_requests"), gitlab_body(request))
        .await
        .map_err(explain)?;
    let iid = made["iid"].as_i64().ok_or_else(|| AppError::Network("GitLab did not return the new request.".to_owned()))? as i32;
    let detail = gitlab::merge_request(api, instance_id, project_id, iid).await?;
    Ok(CreatedRequest { row: detail.row, warnings: Vec::new() })
}

pub async fn existing_gitlab(
    api: &Api,
    instance_id: i32,
    project_id: i32,
    source: &str,
) -> AppResult<Option<MergeRequestRow>> {
    #[derive(Deserialize)]
    struct Found {
        iid: i32,
    }
    let found: Vec<Found> = api
        .get(&format!(
            "projects/{project_id}/merge_requests?state=opened&source_branch={}&per_page=1",
            gitlab::percent_encode(source)
        ))
        .await?;
    match found.first() {
        Some(item) => Ok(Some(gitlab::merge_request(api, instance_id, project_id, item.iid).await?.row)),
        None => Ok(None),
    }
}

// ---- GitHub ----

pub async fn github_info(token: &str, full_name: &str, query: &str) -> AppResult<HostBranches> {
    #[derive(Deserialize)]
    struct Repo {
        #[serde(default)]
        default_branch: Option<String>,
    }
    #[derive(Deserialize)]
    struct Branch {
        name: String,
    }
    let repo_path = format!("repos/{full_name}");
    let branches_path = format!("repos/{full_name}/branches?per_page=100");
    let (repo, branches) =
        tokio::join!(github::get::<Repo>(token, &repo_path), github::get::<Vec<Branch>>(token, &branches_path));
    let needle = query.trim().to_lowercase();
    Ok(HostBranches {
        default_branch: repo?.default_branch,
        branches: branches?
            .into_iter()
            .map(|branch| branch.name)
            .filter(|name| needle.is_empty() || name.to_lowercase().contains(&needle))
            .collect(),
    })
}

/// The labels of a repository, by name and colour.
pub async fn github_labels(token: &str, full_name: &str) -> AppResult<Vec<(String, String)>> {
    #[derive(Deserialize)]
    struct Label {
        name: String,
        #[serde(default)]
        color: String,
    }
    let labels: Vec<Label> = github::get(token, &format!("repos/{full_name}/labels?per_page=100")).await?;
    Ok(labels.into_iter().map(|label| (label.name, label.color)).collect())
}

pub async fn create_github(
    token: &str,
    login: &str,
    instance_id: i32,
    full_name: &str,
    request: &NewRequest,
) -> AppResult<CreatedRequest> {
    let made = send_json(Method::POST, token, &format!("repos/{full_name}/pulls"), &github_body(request))
        .await
        .map_err(explain)?;
    let number = made["number"].as_i64().ok_or_else(|| AppError::Network("GitHub did not return the new request.".to_owned()))? as i32;
    let mut warnings = Vec::new();
    // The pull request exists now, so a refusal below is a warning and not a failed create.
    if !request.reviewers.is_empty() {
        let path = format!("repos/{full_name}/pulls/{number}/requested_reviewers");
        if let Err(error) = send_json(Method::POST, token, &path, &json!({ "reviewers": request.reviewers })).await {
            warnings.push(format!("Reviewers were not added: {error}"));
        }
    }
    if !request.labels.is_empty() {
        let path = format!("repos/{full_name}/issues/{number}/labels");
        if let Err(error) = send_json(Method::POST, token, &path, &json!({ "labels": request.labels })).await {
            warnings.push(format!("Labels were not added: {error}"));
        }
    }
    if let Some(assignee) = request.assignee.as_deref().filter(|name| !name.is_empty()) {
        let path = format!("repos/{full_name}/issues/{number}/assignees");
        if let Err(error) = send_json(Method::POST, token, &path, &json!({ "assignees": [assignee] })).await {
            warnings.push(format!("The assignee was not set: {error}"));
        }
    }
    let project_id = github::project_key(full_name);
    let detail = github_pulls::pull_detail(token, instance_id, project_id, full_name, number, login).await?;
    Ok(CreatedRequest { row: detail.row, warnings })
}

pub async fn existing_github(
    token: &str,
    login: &str,
    instance_id: i32,
    full_name: &str,
    source: &str,
) -> AppResult<Option<MergeRequestRow>> {
    #[derive(Deserialize)]
    struct Found {
        number: i32,
    }
    let owner = full_name.split('/').next().unwrap_or_default();
    let found: Vec<Found> = github::get(
        token,
        &format!("repos/{full_name}/pulls?state=open&head={owner}:{}&per_page=1", gitlab::percent_encode(source)),
    )
    .await?;
    match found.first() {
        Some(item) => {
            let project_id = github::project_key(full_name);
            Ok(Some(github_pulls::pull_detail(token, instance_id, project_id, full_name, item.number, login).await?.row))
        }
        None => Ok(None),
    }
}

// ---- Azure DevOps ----

#[derive(Deserialize)]
struct Refs {
    #[serde(default)]
    value: Vec<RefName>,
}

#[derive(Deserialize)]
struct RefName {
    name: String,
}

pub async fn azure_info(target: &Target, query: &str) -> AppResult<HostBranches> {
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Repo {
        #[serde(default)]
        default_branch: Option<String>,
    }
    let repo_path = format!("{}/_apis/git/repositories/{}", segment(&target.project), segment(&target.repo));
    let refs_path = format!("{repo_path}/refs");
    let needle = query.trim().to_lowercase();
    let repo_url = azure::api(&repo_path, "");
    let refs_url = azure::api(&refs_path, "filter=heads/&$top=200");
    let (repo, refs) = tokio::join!(
        azure::get::<Repo>(&target.org_url, &target.token, &repo_url),
        azure::get::<Refs>(&target.org_url, &target.token, &refs_url)
    );
    let strip = |name: &str| name.strip_prefix("refs/heads/").unwrap_or(name).to_owned();
    Ok(HostBranches {
        default_branch: repo?.default_branch.map(|name| strip(&name)),
        branches: refs?
            .value
            .into_iter()
            .map(|item| strip(&item.name))
            .filter(|name| needle.is_empty() || name.to_lowercase().contains(&needle))
            .collect(),
    })
}

pub async fn create_azure(
    target: &Target,
    instance_id: i32,
    request: &NewRequest,
) -> AppResult<CreatedRequest> {
    let path = format!(
        "{}/_apis/git/repositories/{}/pullrequests",
        segment(&target.project),
        segment(&target.repo)
    );
    let made: Value = azure::request(
        Method::POST,
        &target.org_url,
        &target.token,
        &azure::api(&path, ""),
        Some(&azure_body(request)),
    )
    .await
    .map_err(explain)?;
    let number = made["pullRequestId"]
        .as_i64()
        .ok_or_else(|| AppError::Network("Azure DevOps did not return the new request.".to_owned()))? as i32;
    let row = azure_pulls::pull_by_number(&target.org_url, &target.token, instance_id, &target.user_id, number).await?;
    Ok(CreatedRequest { row, warnings: Vec::new() })
}

pub async fn existing_azure(
    target: &Target,
    instance_id: i32,
    source: &str,
) -> AppResult<Option<MergeRequestRow>> {
    let path = format!(
        "{}/_apis/git/repositories/{}/pullrequests",
        segment(&target.project),
        segment(&target.repo)
    );
    let query = format!(
        "searchCriteria.status=active&searchCriteria.sourceRefName={}&$top=1",
        segment(&heads(source))
    );
    #[derive(Deserialize)]
    struct Found {
        #[serde(default)]
        value: Vec<Item>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Item {
        pull_request_id: i32,
    }
    let found: Found = azure::get(&target.org_url, &target.token, &azure::api(&path, &query)).await?;
    match found.value.first() {
        Some(item) => Ok(Some(
            azure_pulls::pull_by_number(&target.org_url, &target.token, instance_id, &target.user_id, item.pull_request_id).await?,
        )),
        None => Ok(None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request() -> NewRequest {
        NewRequest {
            source_branch: "feat/retry".to_owned(),
            target_branch: "main".to_owned(),
            title: "Add retry".to_owned(),
            description: "Adds a retry.".to_owned(),
            draft: false,
            reviewers: vec!["12".to_owned(), "x".to_owned()],
            assignee: Some("7".to_owned()),
            labels: vec!["bug".to_owned(), "ui".to_owned()],
            squash: true,
            delete_source_branch: true,
            work_item_ids: vec![1242, 9],
        }
    }

    #[test]
    fn gitlab_body_carries_ids_labels_and_merge_options() {
        let body = gitlab_body(&request());
        assert_eq!(body["source_branch"], "feat/retry");
        assert_eq!(body["reviewer_ids"], json!([12]));
        assert_eq!(body["assignee_id"], 7);
        assert_eq!(body["labels"], "bug,ui");
        assert_eq!(body["squash"], true);
        assert_eq!(body["remove_source_branch"], true);
        assert_eq!(body["title"], "Add retry");
    }

    #[test]
    fn gitlab_draft_is_a_title_prefix_once() {
        assert_eq!(gitlab_title("Add retry", true), "Draft: Add retry");
        assert_eq!(gitlab_title("Draft: Add retry", true), "Draft: Add retry");
        assert_eq!(gitlab_title("wip: Add retry", false), "Draft: Add retry");
        assert_eq!(gitlab_title("  Add retry ", false), "Add retry");
    }

    #[test]
    fn gitlab_body_leaves_out_what_is_empty() {
        let mut empty = request();
        empty.reviewers.clear();
        empty.assignee = None;
        empty.labels.clear();
        let body = gitlab_body(&empty);
        assert!(body.get("reviewer_ids").is_none());
        assert!(body.get("assignee_id").is_none());
        assert!(body.get("labels").is_none());
    }

    #[test]
    fn github_body_has_the_draft_flag_and_no_people() {
        let mut draft = request();
        draft.draft = true;
        let body = github_body(&draft);
        assert_eq!(body["head"], "feat/retry");
        assert_eq!(body["base"], "main");
        assert_eq!(body["draft"], true);
        assert_eq!(body["body"], "Adds a retry.");
        assert!(body.get("reviewers").is_none());
    }

    #[test]
    fn azure_body_uses_full_ref_names_and_work_item_refs() {
        let body = azure_body(&request());
        assert_eq!(body["sourceRefName"], "refs/heads/feat/retry");
        assert_eq!(body["targetRefName"], "refs/heads/main");
        assert_eq!(body["isDraft"], false);
        assert_eq!(body["reviewers"], json!([{ "id": "12" }, { "id": "x" }]));
        assert_eq!(body["workItemRefs"], json!([{ "id": "1242" }, { "id": "9" }]));
        assert_eq!(body["completionOptions"]["mergeStrategy"], "squash");
        assert_eq!(body["completionOptions"]["deleteSourceBranch"], true);
    }

    #[test]
    fn azure_draft_prefix_becomes_the_field_and_options_are_left_out_when_default() {
        let mut plain = request();
        plain.title = "Draft: Add retry".to_owned();
        plain.squash = false;
        plain.delete_source_branch = false;
        plain.work_item_ids.clear();
        let body = azure_body(&plain);
        assert_eq!(body["title"], "Add retry");
        assert_eq!(body["isDraft"], true);
        assert!(body.get("completionOptions").is_none());
        assert!(body.get("workItemRefs").is_none());
    }

    #[test]
    fn clears_what_a_host_cannot_take() {
        let github = request().for_host(HostKind::Github);
        assert!(!github.squash && !github.delete_source_branch && github.work_item_ids.is_empty());
        assert_eq!(github.labels.len(), 2);
        let azure = request().for_host(HostKind::Azure);
        assert!(azure.labels.is_empty() && azure.assignee.is_none());
        assert!(azure.squash && azure.work_item_ids.len() == 2);
        let gitlab = request().for_host(HostKind::Gitlab);
        assert!(gitlab.squash && gitlab.work_item_ids.is_empty());
    }

    #[test]
    fn spots_the_refusal_for_a_request_that_exists() {
        assert!(is_existing_request("Another open merge request already exists for this source branch: !12"));
        assert!(is_existing_request("Validation Failed: A pull request already exists for acme:feat."));
        assert!(is_existing_request("TF401179: An active pull request for the source and target branch already exists."));
        assert!(!is_existing_request("GitHub rejected the token."));
    }
}
