use reqwest::Method;
use serde_json::{json, Value};

use crate::error::AppResult;
use crate::providers::azure::segment;

use super::approvals::Call;
use super::model::pull;
use super::Target;

/// Change the title, the description, the state or the draft mark. `status` is `active` or
/// `abandoned`.
pub async fn update_pull(
    target: &Target,
    number: i32,
    title: Option<&str>,
    description: Option<&str>,
    status: Option<&str>,
    draft: Option<bool>,
) -> AppResult<()> {
    let mut payload = serde_json::Map::new();
    if let Some(title) = title {
        payload.insert("title".to_owned(), title.into());
    }
    if let Some(description) = description {
        payload.insert("description".to_owned(), description.into());
    }
    if let Some(status) = status {
        payload.insert("status".to_owned(), status.into());
    }
    if let Some(draft) = draft {
        payload.insert("isDraft".to_owned(), draft.into());
    }
    target
        .write(Method::PATCH, &target.pull_path(number), Some(&Value::Object(payload)))
        .await
        .map(|_| ())
}

/// The push that changes one file of a branch. Azure refuses it when the branch is no longer at
/// `head`, so a newer push is never overwritten.
pub(super) fn file_push(branch: &str, head: &str, path: &str, content: &str, message: &str) -> Value {
    json!({
        "refUpdates": [{ "name": format!("refs/heads/{branch}"), "oldObjectId": head }],
        "commits": [{
            "comment": message,
            "changes": [{
                "changeType": "edit",
                "item": { "path": format!("/{}", path.trim_start_matches('/')) },
                "newContent": { "content": content, "contentType": "rawtext" },
            }],
        }],
    })
}

/// Commit one changed file to a branch.
pub async fn commit_file(
    target: &Target,
    branch: &str,
    head: &str,
    path: &str,
    content: &str,
    message: &str,
) -> AppResult<()> {
    let push = file_push(branch, head, path, content, message);
    target
        .write(Method::POST, &format!("{}/pushes", target.repo_path()), Some(&push))
        .await
        .map(|_| ())
}

/// The title Kensa sends with the draft prefix its pages use, as a draft mark and a plain title.
/// Azure keeps drafts in a field, not in the title.
pub fn split_draft_title(title: &str) -> (&str, bool) {
    let lower = title.trim_start().to_lowercase();
    for prefix in ["draft", "wip"] {
        if let Some(rest) = lower.strip_prefix(prefix) {
            let rest = rest.trim_start();
            if rest.starts_with(':') || rest.starts_with('-') {
                let kept = rest[1..].trim_start().len();
                return (&title[title.len() - kept..], true);
            }
        }
    }
    (title, false)
}

/// Put a label on the pull request. Azure makes the label when it is new.
pub fn label_post(name: &str) -> Call {
    Call { method: Method::POST, path: "labels".to_owned(), body: Some(json!({ "name": name })) }
}

/// Take a label off the pull request.
pub fn label_delete(name: &str) -> Call {
    Call { method: Method::DELETE, path: format!("labels/{}", segment(name)), body: None }
}

/// The labels to add and to remove to turn `current` into `wanted`. Names compare without case,
/// as Azure treats them.
pub fn label_diff(current: &[String], wanted: &[String]) -> (Vec<String>, Vec<String>) {
    let has = |list: &[String], name: &str| list.iter().any(|item| item.eq_ignore_ascii_case(name));
    let add = wanted.iter().filter(|name| !has(current, name)).cloned().collect();
    let remove = current.iter().filter(|name| !has(wanted, name)).cloned().collect();
    (add, remove)
}

/// Make the labels of the pull request exactly `wanted`, one call per label that differs.
pub async fn set_labels(target: &Target, number: i32, wanted: &[String]) -> AppResult<()> {
    let current: Vec<String> = pull(target, number).await?.labels.into_iter().map(|label| label.name).collect();
    let (add, remove) = label_diff(&current, wanted);
    for name in remove {
        target.run(number, label_delete(&name)).await?;
    }
    for name in add {
        target.run(number, label_post(&name)).await?;
    }
    Ok(())
}
