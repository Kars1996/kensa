use serde::Deserialize;

use crate::error::AppResult;
use crate::providers::github::get;

use super::model::pull_path;
use super::send_json;

#[derive(Deserialize)]
struct GhContent {
    pub(super) sha: String,
}

/// Replace the text of one file on a branch with a new commit. This is how a suggestion is applied.
pub async fn commit_file(
    token: &str,
    full_name: &str,
    branch: &str,
    path: &str,
    content: &str,
    message: &str,
) -> AppResult<()> {
    use base64::Engine;
    let url = format!("repos/{full_name}/contents/{path}?ref={branch}");
    let current: GhContent = get(token, &url).await?;
    let payload = serde_json::json!({
        "message": message,
        "content": base64::engine::general_purpose::STANDARD.encode(content),
        "sha": current.sha,
        "branch": branch,
    });
    send_json(reqwest::Method::PUT, token, &format!("repos/{full_name}/contents/{path}"), &payload)
        .await
        .map(|_| ())
}

/// Merge a pull request. `sha` is the head the user looked at, so a push in between is refused.
pub async fn merge(
    token: &str,
    full_name: &str,
    number: i32,
    squash: bool,
    sha: &str,
    message: Option<&str>,
) -> AppResult<()> {
    let payload = merge_payload(squash, sha, message);
    let path = format!("{}/merge", pull_path(full_name, number));
    send_json(reqwest::Method::PUT, token, &path, &payload).await.map(|_| ())
}

/// The merge body. GitHub takes the subject and the rest of the message as two fields.
pub(super) fn merge_payload(squash: bool, sha: &str, message: Option<&str>) -> serde_json::Value {
    let mut payload = serde_json::json!({
        "merge_method": if squash { "squash" } else { "merge" },
        "sha": sha,
    });
    if let Some(message) = message {
        let (title, body) = message.split_once('\n').unwrap_or((message, ""));
        payload["commit_title"] = title.trim().into();
        payload["commit_message"] = body.trim().into();
    }
    payload
}

/// Bring the branch up to date with its base, the nearest thing GitHub has to a rebase button.
pub async fn update_branch(token: &str, full_name: &str, number: i32, sha: &str) -> AppResult<()> {
    let payload = serde_json::json!({ "expected_head_sha": sha });
    let path = format!("{}/update-branch", pull_path(full_name, number));
    send_json(reqwest::Method::PUT, token, &path, &payload).await.map(|_| ())
}

/// Change the title, the description or the state of a pull request. `state` is `open` or `closed`.
pub async fn update_pull(
    token: &str,
    full_name: &str,
    number: i32,
    title: Option<&str>,
    body: Option<&str>,
    state: Option<&str>,
) -> AppResult<()> {
    let mut payload = serde_json::Map::new();
    if let Some(title) = title {
        payload.insert("title".to_owned(), title.into());
    }
    if let Some(body) = body {
        payload.insert("body".to_owned(), body.into());
    }
    if let Some(state) = state {
        payload.insert("state".to_owned(), state.into());
    }
    send_json(
        reqwest::Method::PATCH,
        token,
        &pull_path(full_name, number),
        &serde_json::Value::Object(payload),
    )
    .await
    .map(|_| ())
}

/// One call to GitHub, as data. The builders below make it, so a test can check it without a network.
#[derive(Debug, PartialEq)]
pub struct Call {
    pub method: reqwest::Method,
    pub path: String,
    pub body: serde_json::Value,
}

impl Call {
    pub(super) async fn send(self, token: &str) -> AppResult<()> {
        send_json(self.method, token, &self.path, &self.body).await.map(|_| ())
    }
}

/// Split names into user logins and team slugs. A team is written `org/slug`, which no login can be.
fn split_reviewers(names: &[String]) -> (Vec<&str>, Vec<&str>) {
    let mut users = Vec::new();
    let mut teams = Vec::new();
    for name in names {
        match name.split_once('/') {
            Some((_, slug)) if !slug.is_empty() => teams.push(slug),
            Some(_) => {}
            None => users.push(name.as_str()),
        }
    }
    (users, teams)
}

/// Ask people and teams for a review, or take the request back. Asking a person who reviewed
/// before asks them again.
pub fn reviewers_call(full_name: &str, number: i32, add: bool, names: &[String]) -> Call {
    let (users, teams) = split_reviewers(names);
    Call {
        method: if add { reqwest::Method::POST } else { reqwest::Method::DELETE },
        path: format!("{}/requested_reviewers", pull_path(full_name, number)),
        body: serde_json::json!({ "reviewers": users, "team_reviewers": teams }),
    }
}

/// Add or remove assignees. GitHub keeps them on the issue behind the pull request.
pub fn assignees_call(full_name: &str, number: i32, add: bool, logins: &[String]) -> Call {
    Call {
        method: if add { reqwest::Method::POST } else { reqwest::Method::DELETE },
        path: format!("repos/{full_name}/issues/{number}/assignees"),
        body: serde_json::json!({ "assignees": logins }),
    }
}

/// Replace the labels of a pull request with exactly these.
pub fn labels_call(full_name: &str, number: i32, labels: &[String]) -> Call {
    Call {
        method: reqwest::Method::PUT,
        path: format!("repos/{full_name}/issues/{number}/labels"),
        body: serde_json::json!({ "labels": labels }),
    }
}

/// Ask a reviewer to look again.
pub async fn request_review(token: &str, full_name: &str, number: i32, login: &str) -> AppResult<()> {
    set_reviewers(token, full_name, number, true, &[login.to_owned()]).await
}

/// Ask people or teams for a review (`add`), or take the request back.
pub async fn set_reviewers(
    token: &str,
    full_name: &str,
    number: i32,
    add: bool,
    names: &[String],
) -> AppResult<()> {
    reviewers_call(full_name, number, add, names).send(token).await
}

/// Add or remove assignees.
pub async fn set_assignees(
    token: &str,
    full_name: &str,
    number: i32,
    add: bool,
    logins: &[String],
) -> AppResult<()> {
    assignees_call(full_name, number, add, logins).send(token).await
}

/// Replace the labels.
pub async fn set_labels(token: &str, full_name: &str, number: i32, labels: &[String]) -> AppResult<()> {
    labels_call(full_name, number, labels).send(token).await
}
