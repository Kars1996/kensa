use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::providers::github::get;
use crate::providers::model::{
    CommentPosition, Discussion, Note, NotePosition, Person, PositionKind,
};

use super::model::{GhUser, person, pull_path};
use super::send_json;

#[derive(Deserialize)]
pub(super) struct GhComment {
    pub(super) id: i64,
    pub(super) user: Option<GhUser>,
    #[serde(default)]
    pub(super) body: String,
    #[serde(default)]
    created_at: String,
    #[serde(default)]
    in_reply_to_id: Option<i64>,
    #[serde(default)]
    pub(super) path: Option<String>,
    #[serde(default)]
    line: Option<i32>,
    #[serde(default)]
    original_line: Option<i32>,
    #[serde(default)]
    pub(super) start_line: Option<i32>,
    #[serde(default)]
    original_start_line: Option<i32>,
    #[serde(default)]
    side: Option<String>,
    #[serde(default)]
    author_association: Option<String>,
}

pub(super) fn note_of(comment: GhComment) -> Note {
    let position = comment.path.as_ref().map(|path| {
        let line = comment.line.or(comment.original_line);
        let left = comment.side.as_deref() == Some("LEFT");
        NotePosition {
            old_path: path.clone(),
            new_path: path.clone(),
            old_line: if left { line } else { None },
            new_line: if left { None } else { line },
            // GitHub gives the range as `start_line` up to `line`, and `line` is the last one.
            start_line: comment
                .start_line
                .or(comment.original_start_line)
                .filter(|start| line.is_some_and(|end| *start < end)),
        }
    });
    Note {
        id: comment.id as i32,
        remote_id: comment.id.to_string(),
        author: comment.user.map(person).unwrap_or(Person {
            id: 0,
            name: "ghost".to_owned(),
            username: "ghost".to_owned(),
            avatar_url: None,
        }),
        body: comment.body,
        created_at: comment.created_at,
        system: false,
        resolvable: false,
        resolved: false,
        position,
        role: match comment.author_association.as_deref() {
            Some("OWNER") => Some("Owner".to_owned()),
            Some("MEMBER") => Some("Member".to_owned()),
            Some("COLLABORATOR") => Some("Collaborator".to_owned()),
            _ => None,
        },
    }
}

/// Review threads and plain comments, as the discussions of a GitLab merge request.
pub async fn discussions(token: &str, full_name: &str, number: i32) -> AppResult<Vec<Discussion>> {
    let path = pull_path(full_name, number);
    let inline_path = format!("{path}/comments?per_page=100");
    let plain_path = format!("repos/{full_name}/issues/{number}/comments?per_page=100");
    let (inline, plain) = tokio::join!(
        get::<Vec<GhComment>>(token, &inline_path),
        get::<Vec<GhComment>>(token, &plain_path)
    );
    let mut threads: Vec<(i64, Vec<GhComment>)> = Vec::new();
    for comment in inline? {
        let root = comment.in_reply_to_id.unwrap_or(comment.id);
        match threads.iter_mut().find(|(id, _)| *id == root) {
            Some((_, list)) => list.push(comment),
            None => threads.push((root, vec![comment])),
        }
    }
    let mut result: Vec<Discussion> = threads
        .into_iter()
        .map(|(root, list)| Discussion {
            id: root.to_string(),
            notes: list.into_iter().map(note_of).collect(),
            resolvable: false,
            resolved: false,
            status: None,
        })
        .collect();
    for comment in plain.unwrap_or_default() {
        result.push(Discussion {
            id: format!("issue-{}", comment.id),
            notes: vec![note_of(comment)],
            resolvable: false,
            resolved: false,
            status: None,
        });
    }
    let at = |discussion: &Discussion| {
        discussion.notes.first().map(|note| note.created_at.clone()).unwrap_or_default()
    };
    result.sort_by_key(at);
    Ok(result)
}

/// A comment on the conversation, or a reply in a review thread.
pub async fn post_comment(
    token: &str,
    full_name: &str,
    number: i32,
    body: &str,
    reply_to: Option<&str>,
) -> AppResult<()> {
    let payload = serde_json::json!({ "body": body });
    let path = match reply_to.and_then(|id| id.parse::<i64>().ok()) {
        Some(id) => format!("{}/comments/{id}/replies", pull_path(full_name, number)),
        None => format!("repos/{full_name}/issues/{number}/comments"),
    };
    send_json(reqwest::Method::POST, token, &path, &payload).await.map(|_| ())
}

/// A comment on a line of the diff.
pub async fn post_diff_comment(
    token: &str,
    full_name: &str,
    number: i32,
    body: &str,
    position: &CommentPosition,
) -> AppResult<()> {
    let payload = review_comment_payload(body, position)?;
    let path = format!("{}/comments", pull_path(full_name, number));
    send_json(reqwest::Method::POST, token, &path, &payload).await.map(|_| ())
}

/// The body of a review comment. A file comment has `subject_type: file` and no line.
pub(super) fn review_comment_payload(body: &str, position: &CommentPosition) -> AppResult<serde_json::Value> {
    if position.kind == PositionKind::File {
        // A file the pull request removes only exists on the old path.
        let path = if position.new_path.is_empty() { &position.old_path } else { &position.new_path };
        return Ok(serde_json::json!({
            "body": body,
            "commit_id": position.head_sha,
            "path": path,
            "subject_type": "file",
        }));
    }
    let (line, side) = match (position.new_line, position.old_line) {
        (Some(line), _) => (line, "RIGHT"),
        (None, Some(line)) => (line, "LEFT"),
        _ => return Err(AppError::InvalidInput("Pick a line to comment on.".to_owned())),
    };
    let mut payload = serde_json::json!({
        "body": body,
        "commit_id": position.head_sha,
        "path": position.new_path,
        "line": line,
        "side": side,
    });
    if let Some(start) = position.start_line.filter(|start| *start < line) {
        payload["start_line"] = start.into();
        payload["start_side"] = side.into();
    }
    Ok(payload)
}

/// Send a review. `event` is COMMENT, APPROVE or REQUEST_CHANGES.
pub async fn submit_review(
    token: &str,
    full_name: &str,
    number: i32,
    body: &str,
    event: &str,
) -> AppResult<()> {
    let payload = serde_json::json!({ "body": body, "event": event });
    let path = format!("{}/reviews", pull_path(full_name, number));
    send_json(reqwest::Method::POST, token, &path, &payload).await.map(|_| ())
}

/// Where a comment lives: the conversation, or a line of the diff.
fn comment_path(full_name: &str, discussion_id: &str, note_id: &str) -> String {
    if discussion_id.starts_with("issue-") {
        format!("repos/{full_name}/issues/comments/{note_id}")
    } else {
        format!("repos/{full_name}/pulls/comments/{note_id}")
    }
}

pub async fn edit_comment(
    token: &str,
    full_name: &str,
    discussion_id: &str,
    note_id: &str,
    body: &str,
) -> AppResult<()> {
    let path = comment_path(full_name, discussion_id, note_id);
    send_json(reqwest::Method::PATCH, token, &path, &serde_json::json!({ "body": body }))
        .await
        .map(|_| ())
}

pub async fn delete_comment(
    token: &str,
    full_name: &str,
    discussion_id: &str,
    note_id: &str,
) -> AppResult<()> {
    let path = comment_path(full_name, discussion_id, note_id);
    send_json(reqwest::Method::DELETE, token, &path, &serde_json::Value::Null)
        .await
        .map(|_| ())
}

#[derive(Deserialize)]
struct GhReaction {
    pub(super) id: i64,
    content: String,
    pub(super) user: Option<GhUser>,
}

/// The reactions on a comment as `(reaction id, GitHub name, user id)`.
pub async fn reactions(
    token: &str,
    full_name: &str,
    discussion_id: &str,
    note_id: &str,
) -> AppResult<Vec<(String, String, i32)>> {
    let path = format!("{}/reactions?per_page=100", comment_path(full_name, discussion_id, note_id));
    let list: Vec<GhReaction> = get(token, &path).await?;
    Ok(list
        .into_iter()
        .map(|reaction| {
            (
                reaction.id.to_string(),
                reaction.content,
                reaction.user.map_or(0, |user| user.id as i32),
            )
        })
        .collect())
}

pub async fn add_reaction(
    token: &str,
    full_name: &str,
    discussion_id: &str,
    note_id: &str,
    content: &str,
) -> AppResult<()> {
    let path = format!("{}/reactions", comment_path(full_name, discussion_id, note_id));
    send_json(reqwest::Method::POST, token, &path, &serde_json::json!({ "content": content }))
        .await
        .map(|_| ())
}

pub async fn remove_reaction(
    token: &str,
    full_name: &str,
    discussion_id: &str,
    note_id: &str,
    reaction_id: &str,
) -> AppResult<()> {
    let path = format!("{}/reactions/{reaction_id}", comment_path(full_name, discussion_id, note_id));
    send_json(reqwest::Method::DELETE, token, &path, &serde_json::Value::Null)
        .await
        .map(|_| ())
}
