use reqwest::Method;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::providers::azure;
use crate::providers::lenient::nullable;
use crate::providers::model::{
    CommentPosition, Discussion, Note, NotePosition, Person, PositionKind, ThreadStatus,
};

use super::diff::{file_text, iteration_changes};
use super::model::{AzIdentity, iterations, List, person};
use super::Target;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzThread {
    pub(super) id: i32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) status: String,
    #[serde(default)]
    pub(super) thread_context: Option<AzThreadContext>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) comments: Vec<AzComment>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) is_deleted: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(super) struct AzThreadContext {
    file_path: Option<String>,
    right_file_start: Option<AzPosition>,
    right_file_end: Option<AzPosition>,
    left_file_start: Option<AzPosition>,
    left_file_end: Option<AzPosition>,
}

/// A point in a file. Azure counts lines and columns from 1.
#[derive(Debug, Clone, Deserialize)]
pub(super) struct AzPosition {
    line: i32,
    #[serde(default)]
    offset: i32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzComment {
    pub(super) id: i32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) author: AzIdentity,
    #[serde(default)]
    content: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    published_date: String,
    #[serde(default, deserialize_with = "nullable")]
    comment_type: String,
    #[serde(default, deserialize_with = "nullable")]
    is_deleted: bool,
}

pub(super) async fn threads(target: &Target, number: i32) -> AppResult<Vec<AzThread>> {
    let list: List<AzThread> =
        target.get(&format!("{}/threads", target.pull_path(number)), "").await?;
    Ok(list.value)
}

/// The status of a thread, or `None` for `unknown`, which Azure gives its own lines.
fn status_of(status: &str) -> Option<ThreadStatus> {
    serde_json::from_value(status.into()).ok()
}

/// Whether a thread was marked done. `active` and `pending` are still open.
fn is_resolved(status: &str) -> bool {
    status_of(status).is_some_and(|status| !matches!(status, ThreadStatus::Active | ThreadStatus::Pending))
}

fn is_system(comment: &AzComment) -> bool {
    comment.comment_type == "system"
}

/// The path of a file as the diff names it, with no leading slash.
pub(super) fn plain_path(path: &str) -> String {
    path.trim_start_matches('/').to_owned()
}

/// The lines a thread covers on one side, as the first and the last line.
fn span_of(start: &AzPosition, end: Option<&AzPosition>) -> (i32, i32) {
    let Some(end) = end else { return (start.line, start.line) };
    let (first, mut last) = if end.line < start.line { (end.line, start.line) } else { (start.line, end.line) };
    // A range that ends in column 1 of a later line stops before that line. Azure writes a
    // selection of whole lines this way, so the last line is not part of the range.
    if last > first && end.line == last && end.offset <= 1 {
        last -= 1;
    }
    (first, last)
}

pub(super) fn position_of(context: &AzThreadContext) -> Option<NotePosition> {
    let path = plain_path(context.file_path.as_deref()?);
    // A comment on the old side only has a left position.
    let right = context.right_file_start.as_ref().map(|start| span_of(start, context.right_file_end.as_ref()));
    let left = context.left_file_start.as_ref().map(|start| span_of(start, context.left_file_end.as_ref()));
    // The thread sits under the last line of its range, as it does on the Azure site.
    let (new_line, old_line, first) = match (right, left) {
        (Some((first, last)), _) => (Some(last), None, first),
        (None, Some((first, last))) => (None, Some(last), first),
        (None, None) => (None, None, 0)
    };
    let start_line = new_line.or(old_line).filter(|last| first < *last).map(|_| first);
    Some(NotePosition { old_path: path.clone(), new_path: path, old_line, new_line, start_line })
}

/// A note id has to be unique in the whole timeline, and Azure numbers comments from 1 in each
/// thread. The thread and the comment together make one.
fn note_key(thread_id: i32, comment_id: i32) -> i32 {
    azure::key(&format!("{thread_id}:{comment_id}"))
}

pub(super) fn discussion_of(thread: &AzThread) -> Option<Discussion> {
    if thread.is_deleted {
        return None;
    }
    let position = thread.thread_context.as_ref().and_then(position_of);
    let notes: Vec<Note> = thread
        .comments
        .iter()
        .filter(|comment| !comment.is_deleted)
        .map(|comment| Note {
            id: note_key(thread.id, comment.id),
            remote_id: comment.id.to_string(),
            author: person(&comment.author),
            body: comment.content.clone().unwrap_or_default(),
            created_at: comment.published_date.clone(),
            system: is_system(comment),
            resolvable: false,
            resolved: false,
            position: position.clone(),
            role: None,
        })
        .collect();
    if notes.is_empty() {
        return None;
    }
    // A thread of system lines, such as a vote or a push, has nothing to resolve.
    let resolvable = notes.iter().any(|note| !note.system);
    let resolved = resolvable && is_resolved(&thread.status);
    Some(Discussion {
        id: thread.id.to_string(),
        notes: notes
            .into_iter()
            .map(|note| Note { resolvable, resolved, ..note })
            .collect(),
        resolvable,
        resolved,
        status: status_of(&thread.status).filter(|_| resolvable),
    })
}

/// Whether every thread that needs an answer has one.
pub(super) fn threads_resolved(threads: &[AzThread]) -> bool {
    threads.iter().filter(|thread| !thread.is_deleted).all(|thread| {
        let talk = thread.comments.iter().any(|comment| !comment.is_deleted && !is_system(comment));
        !talk || is_resolved(&thread.status) || thread.status.is_empty()
    })
}

/// Threads and comments, as the discussions of a GitLab merge request.
pub async fn discussions(target: &Target, number: i32) -> AppResult<Vec<Discussion>> {
    let mut list: Vec<Discussion> =
        threads(target, number).await?.iter().filter_map(discussion_of).collect();
    list.sort_by_key(|discussion| {
        discussion.notes.first().map(|note| note.created_at.clone()).unwrap_or_default()
    });
    Ok(list)
}

/// A new thread on the pull request, or a line of a file when `context` is given. Azure posts it
/// at once, since it has no pending review.
async fn start_thread(
    target: &Target,
    number: i32,
    body: &str,
    context: Option<Value>,
) -> AppResult<()> {
    let mut payload = json!({
        "comments": [{ "parentCommentId": 0, "content": body, "commentType": "text" }],
        "status": "active",
    });
    if let Some(context) = context {
        payload["threadContext"] = context;
    }
    target
        .write(Method::POST, &format!("{}/threads", target.pull_path(number)), Some(&payload))
        .await
        .map(|_| ())
}

/// A comment on the conversation, or a reply in a thread.
pub async fn post_comment(
    target: &Target,
    number: i32,
    body: &str,
    reply_to: Option<&str>,
) -> AppResult<()> {
    let Some(thread) = reply_to.and_then(|id| id.parse::<i32>().ok()) else {
        return start_thread(target, number, body, None).await;
    };
    // Comments are numbered from 1 in each thread. A reply answers the first one.
    let payload = json!({ "parentCommentId": 1, "content": body, "commentType": "text" });
    let path = format!("{}/threads/{thread}/comments", target.pull_path(number));
    target.write(Method::POST, &path, Some(&payload)).await.map(|_| ())
}

/// The offset just after the last character of a line. Azure counts offsets from 1, in UTF-16 units.
pub(super) fn end_offset(text: &str, line: i32) -> i32 {
    let index = usize::try_from(line - 1).unwrap_or_default();
    text.lines().nth(index).map_or(1, |line| line.encode_utf16().count() as i32 + 1)
}

/// The context of a thread on one or more lines, in the form Azure reads. The lines sit on the new
/// side unless only an old line was given. `end` is the offset where the last line ends.
pub(super) fn line_context(position: &CommentPosition, end: i32) -> AppResult<Value> {
    if position.kind == PositionKind::File {
        // A thread on a whole file has the path and no range.
        let path = if position.new_path.is_empty() { &position.old_path } else { &position.new_path };
        return Ok(json!({ "filePath": format!("/{}", path.trim_start_matches('/')) }));
    }
    let (side, line, path) = match (position.new_line, position.old_line) {
        (Some(line), _) => ("right", line, &position.new_path),
        (None, Some(line)) => ("left", line, &position.old_path),
        _ => return Err(AppError::InvalidInput("Pick a line to comment on.".to_owned())),
    };
    let first = position.start_line.filter(|start| *start < line).unwrap_or(line);
    let mut context = json!({ "filePath": format!("/{}", path.trim_start_matches('/')) });
    context[format!("{side}FileStart")] = json!({ "line": first, "offset": 1 });
    context[format!("{side}FileEnd")] = json!({ "line": line, "offset": end });
    Ok(context)
}

/// Where the last line of a comment ends. Azure applies a suggestion to the exact range of the
/// thread, so the range has to cover the whole line.
async fn range_end(target: &Target, position: &CommentPosition) -> i32 {
    let (sha, path, line) = match (position.new_line, position.old_line) {
        (Some(line), _) => (&position.head_sha, &position.new_path, line),
        (None, Some(line)) => (&position.base_sha, &position.old_path, line),
        _ => return 1,
    };
    let text = file_text(target, sha, path).await.ok().flatten();
    // Without the text, any offset past the first keeps the last line in the range.
    text.map_or(2, |text| end_offset(&text, line))
}

/// The id Azure tracks a file by across pushes, so the comment stays on the file in every
/// iteration. Without it the comment still shows, on the file's path.
async fn tracking_context(target: &Target, number: i32, path: &str) -> Option<Value> {
    let latest = iterations(target, number).await.ok()?.into_iter().last()?;
    let changes = iteration_changes(target, number, latest.id).await.ok()?;
    let wanted = plain_path(path);
    let id = changes
        .iter()
        .find(|change| {
            change.item.as_ref().and_then(|item| item.path.as_deref()).map(plain_path).as_deref()
                == Some(wanted.as_str())
        })?
        .change_tracking_id?;
    Some(json!({
        // The diff Kensa shows is the merge base against the newest push. Azure writes that as
        // both sides naming the same iteration.
        "iterationContext": { "firstComparingIteration": latest.id, "secondComparingIteration": latest.id },
        "changeTrackingId": id,
    }))
}

/// A comment on one or more lines of the diff, or on a whole file.
pub async fn post_diff_comment(
    target: &Target,
    number: i32,
    body: &str,
    position: &CommentPosition,
) -> AppResult<()> {
    let context = line_context(position, range_end(target, position).await)?;
    let path = context["filePath"].as_str().unwrap_or_default().to_owned();
    let tracking = tracking_context(target, number, &path).await;
    let mut payload = json!({
        "comments": [{ "parentCommentId": 0, "content": body, "commentType": "text" }],
        "status": "active",
        "threadContext": context,
    });
    if let Some(tracking) = tracking {
        payload["pullRequestThreadContext"] = tracking;
    }
    target
        .write(Method::POST, &format!("{}/threads", target.pull_path(number)), Some(&payload))
        .await
        .map(|_| ())
}

/// Say where a thread stands: open, or done for one of Azure's reasons.
pub async fn set_thread_status(
    target: &Target,
    number: i32,
    thread_id: &str,
    status: ThreadStatus,
) -> AppResult<()> {
    let id: i32 = thread_id
        .parse()
        .map_err(|_| AppError::InvalidInput("That thread id is not valid.".to_owned()))?;
    let payload = json!({ "status": status });
    target
        .write(Method::PATCH, &format!("{}/threads/{id}", target.pull_path(number)), Some(&payload))
        .await
        .map(|_| ())
}

fn comment_path(target: &Target, number: i32, thread_id: &str, comment_id: &str) -> AppResult<String> {
    match (thread_id.parse::<i32>(), comment_id.parse::<i32>()) {
        (Ok(thread), Ok(comment)) => {
            Ok(format!("{}/threads/{thread}/comments/{comment}", target.pull_path(number)))
        }
        _ => Err(AppError::InvalidInput("That comment id is not valid.".to_owned())),
    }
}

pub async fn edit_comment(
    target: &Target,
    number: i32,
    thread_id: &str,
    comment_id: &str,
    body: &str,
) -> AppResult<()> {
    let path = comment_path(target, number, thread_id, comment_id)?;
    target.write(Method::PATCH, &path, Some(&json!({ "content": body }))).await.map(|_| ())
}

pub async fn delete_comment(
    target: &Target,
    number: i32,
    thread_id: &str,
    comment_id: &str,
) -> AppResult<()> {
    let path = comment_path(target, number, thread_id, comment_id)?;
    target.write(Method::DELETE, &path, None).await.map(|_| ())
}

/// How many comments people wrote in these threads. System lines and deleted ones do not count.
pub(super) fn comment_count(threads: &[AzThread]) -> i32 {
    threads
        .iter()
        .filter(|thread| !thread.is_deleted)
        .flat_map(|thread| &thread.comments)
        .filter(|comment| !comment.is_deleted && !is_system(comment))
        .count() as i32
}

/// The time of the newest entry in any thread. Azure writes a push and a vote as entries too.
pub(super) fn last_activity(threads: &[AzThread]) -> Option<&str> {
    threads
        .iter()
        .filter(|thread| !thread.is_deleted)
        .flat_map(|thread| &thread.comments)
        .map(|comment| comment.published_date.as_str())
        .filter(|date| !date.is_empty())
        .max()
}

/// Whether someone mentioned the user in an open thread and the user has not answered there.
pub(super) fn waits_on_mention(threads: &[AzThread], me: &str) -> bool {
    let token = format!("@<{}>", me.to_lowercase());
    threads.iter().filter(|thread| !thread.is_deleted && !is_resolved(&thread.status)).any(|thread| {
        let mut talk =
            thread.comments.iter().rev().filter(|comment| !comment.is_deleted && !is_system(comment));
        talk.by_ref()
            .take_while(|comment| !comment.author.id.eq_ignore_ascii_case(me))
            .any(|comment| comment.content.as_deref().unwrap_or_default().to_lowercase().contains(&token))
    })
}

/// Who wrote the newest comment: their id and their name. `None` when there is none.
pub(super) fn newest_author(threads: &[AzThread]) -> Option<&AzIdentity> {
    threads
        .iter()
        .filter(|thread| !thread.is_deleted)
        .flat_map(|thread| &thread.comments)
        .filter(|comment| !comment.is_deleted && !is_system(comment))
        .max_by(|a, b| a.published_date.cmp(&b.published_date))
        .map(|comment| &comment.author)
}

/// The id and the sign-in name of whoever wrote the newest comment, or `None` when unknown.
pub async fn latest_commenter(target: &Target, number: i32) -> Option<(String, String)> {
    let list = threads(target, number).await.ok()?;
    newest_author(&list).map(|who| (who.id.clone(), who.unique_name.clone()))
}

/// The likes on a comment, as the people who gave them.
pub async fn likes(
    target: &Target,
    number: i32,
    thread_id: &str,
    comment_id: &str,
) -> AppResult<Vec<Person>> {
    let path = format!("{}/likes", comment_path(target, number, thread_id, comment_id)?);
    let list: List<AzIdentity> = target.get(&path, "").await?;
    Ok(list.value.iter().map(person).collect())
}

/// Like a comment, or take the like back. Azure has this one reaction.
pub async fn set_like(
    target: &Target,
    number: i32,
    thread_id: &str,
    comment_id: &str,
    like: bool,
) -> AppResult<()> {
    let path = format!("{}/likes", comment_path(target, number, thread_id, comment_id)?);
    let method = if like { Method::POST } else { Method::DELETE };
    target.write(method, &path, None).await.map(|_| ())
}
