use reqwest::Method;
use serde::Deserialize;

use crate::error::AppResult;
use crate::providers::model::{
    CommentPosition, Discussion, DraftNote, Note, NotePosition, PositionKind,
};

use super::http::Api;
use super::{person, RawPerson};

/// Change the text of a note.
pub async fn update_note(api: &Api, project_id: i32, iid: i32, note_id: i32, body: &str) -> AppResult<()> {
    api.send_empty(
        Method::PUT,
        &format!("{}/notes/{note_id}", mr_path(project_id, iid)),
        Some(serde_json::json!({ "body": body })),
    )
    .await
}

pub async fn delete_note(api: &Api, project_id: i32, iid: i32, note_id: i32) -> AppResult<()> {
    api.send_empty(
        Method::DELETE,
        &format!("{}/notes/{note_id}", mr_path(project_id, iid)),
        None,
    )
    .await
}

#[derive(Deserialize)]
struct RawAward {
    id: i32,
    name: String,
    user: RawPerson,
}

/// Every reaction on a note as `(award id, name, user id)`.
pub async fn award_emoji(
    api: &Api,
    project_id: i32,
    iid: i32,
    note_id: i32,
) -> AppResult<Vec<(String, String, i32)>> {
    let list: Vec<RawAward> = api
        .get_all(&format!("{}/notes/{note_id}/award_emoji", mr_path(project_id, iid)))
        .await?;
    Ok(list
        .into_iter()
        .map(|award| (award.id.to_string(), award.name, award.user.id))
        .collect())
}

pub async fn add_award(api: &Api, project_id: i32, iid: i32, note_id: i32, name: &str) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("{}/notes/{note_id}/award_emoji?name={name}", mr_path(project_id, iid)),
        None,
    )
    .await
}

pub async fn remove_award(
    api: &Api,
    project_id: i32,
    iid: i32,
    note_id: i32,
    award_id: &str,
) -> AppResult<()> {
    api.send_empty(
        Method::DELETE,
        &format!("{}/notes/{note_id}/award_emoji/{award_id}", mr_path(project_id, iid)),
        None,
    )
    .await
}

#[derive(Deserialize)]
struct RawNote {
    id: i32,
    author: RawPerson,
    #[serde(default)]
    body: String,
    #[serde(default)]
    created_at: String,
    #[serde(default)]
    system: bool,
    #[serde(default)]
    resolvable: bool,
    #[serde(default)]
    resolved: bool,
    #[serde(default)]
    position: Option<NotePosition>,
}

#[derive(Deserialize)]
struct RawDiscussion {
    id: String,
    #[serde(default)]
    notes: Vec<RawNote>,
}

#[derive(Deserialize)]
struct RawDraft {
    id: i32,
    #[serde(default)]
    note: String,
    #[serde(default)]
    position: Option<serde_json::Value>,
    #[serde(default)]
    in_reply_to_discussion_id: Option<String>,
}

pub(super) fn mr_path(project_id: i32, iid: i32) -> String {
    format!("projects/{project_id}/merge_requests/{iid}")
}

pub async fn discussions(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<Discussion>> {
    let raw: Vec<RawDiscussion> = api
        .get_all(&format!("{}/discussions", mr_path(project_id, iid)))
        .await?;
    Ok(raw
        .into_iter()
        .map(|discussion| {
            let notes: Vec<Note> = discussion
                .notes
                .into_iter()
                .map(|note| Note {
                    id: note.id,
                    remote_id: note.id.to_string(),
                    author: person(note.author),
                    body: note.body,
                    created_at: note.created_at,
                    system: note.system,
                    resolvable: note.resolvable,
                    resolved: note.resolved,
                    position: note.position,
                    role: None,
                })
                .collect();
            let resolvable = notes.iter().any(|note| note.resolvable);
            let resolved = resolvable
                && notes
                    .iter()
                    .filter(|note| note.resolvable)
                    .all(|note| note.resolved);
            Discussion {
                id: discussion.id,
                notes,
                resolvable,
                resolved,
                status: None,
            }
        })
        .collect())
}

pub(crate) fn position_json(position: &CommentPosition) -> serde_json::Value {
    let file = position.kind == PositionKind::File;
    let mut map = serde_json::json!({
        "position_type": if file { "file" } else { "text" },
        "base_sha": position.base_sha,
        "start_sha": position.start_sha,
        "head_sha": position.head_sha,
        "old_path": position.old_path,
        "new_path": position.new_path,
    });
    if file {
        return map;
    }
    if let Some(line) = position.new_line {
        map["new_line"] = line.into();
    }
    if let Some(line) = position.old_line {
        map["old_line"] = line.into();
    }
    map
}

/// The position of a draft. A draft with no position, or an empty one, has none. A file draft has
/// a path and no line.
pub(super) fn draft_position(value: Option<serde_json::Value>) -> Option<NotePosition> {
    let value = value?;
    let file = value.get("position_type").and_then(|kind| kind.as_str()) == Some("file");
    let position: NotePosition = serde_json::from_value(value).ok()?;
    let has_line = position.new_line.is_some() || position.old_line.is_some();
    let has_path = !position.new_path.is_empty() || !position.old_path.is_empty();
    (has_line || (file && has_path)).then_some(position)
}

/// Post a comment now. With `reply_to` it joins a thread. Without it, it starts a general comment.
pub async fn post_note(
    api: &Api,
    project_id: i32,
    iid: i32,
    body: &str,
    reply_to: Option<&str>,
) -> AppResult<()> {
    let base = mr_path(project_id, iid);
    let path = match reply_to {
        Some(discussion) => format!("{base}/discussions/{discussion}/notes"),
        None => format!("{base}/notes"),
    };
    api.send_empty(Method::POST, &path, Some(serde_json::json!({ "body": body })))
        .await
}

/// Start a thread on a line of the diff and post it now.
pub async fn post_diff_note(
    api: &Api,
    project_id: i32,
    iid: i32,
    body: &str,
    position: &CommentPosition,
) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("{}/discussions", mr_path(project_id, iid)),
        Some(serde_json::json!({ "body": body, "position": position_json(position) })),
    )
    .await
}

pub async fn resolve_discussion(
    api: &Api,
    project_id: i32,
    iid: i32,
    discussion_id: &str,
    resolved: bool,
) -> AppResult<()> {
    api.send_empty(
        Method::PUT,
        &format!("{}/discussions/{discussion_id}", mr_path(project_id, iid)),
        Some(serde_json::json!({ "resolved": resolved })),
    )
    .await
}

pub async fn drafts(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<DraftNote>> {
    let raw: Vec<RawDraft> = api
        .get_all(&format!("{}/draft_notes", mr_path(project_id, iid)))
        .await?;
    Ok(raw
        .into_iter()
        .map(|draft| DraftNote {
            id: draft.id,
            body: draft.note,
            position: draft_position(draft.position),
            reply_to: draft.in_reply_to_discussion_id.filter(|id| !id.is_empty()),
        })
        .collect())
}

/// Save a comment as part of the pending review. Nobody sees it until the review is submitted.
pub async fn create_draft(
    api: &Api,
    project_id: i32,
    iid: i32,
    body: &str,
    position: Option<&CommentPosition>,
    reply_to: Option<&str>,
) -> AppResult<()> {
    let mut payload = serde_json::json!({ "note": body });
    if let Some(position) = position {
        payload["position"] = position_json(position);
    }
    if let Some(discussion) = reply_to {
        payload["in_reply_to_discussion_id"] = discussion.into();
    }
    api.send_empty(
        Method::POST,
        &format!("{}/draft_notes", mr_path(project_id, iid)),
        Some(payload),
    )
    .await
}

pub async fn delete_draft(api: &Api, project_id: i32, iid: i32, draft_id: i32) -> AppResult<()> {
    api.send_empty(
        Method::DELETE,
        &format!("{}/draft_notes/{draft_id}", mr_path(project_id, iid)),
        None,
    )
    .await
}

/// Send every pending comment at once.
pub async fn publish_drafts(api: &Api, project_id: i32, iid: i32) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("{}/draft_notes/bulk_publish", mr_path(project_id, iid)),
        None,
    )
    .await
}
