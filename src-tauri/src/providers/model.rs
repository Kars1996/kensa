use serde::{Deserialize, Serialize};
use specta::Type;

/// What Kensa learns about a host and the user when it connects.
#[derive(Debug, Clone)]
pub struct Connection {
    pub base_url: String,
    pub version: String,
    pub user_id: i32,
    pub username: String,
    pub name: String,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    /// The GitLab user id. Older saved rows have none, so it defaults to 0.
    #[serde(default)]
    pub id: i32,
    pub name: String,
    pub username: String,
    pub avatar_url: Option<String>,
}

/// A merge request as the inbox shows it.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestRow {
    pub instance_id: i32,
    pub project_id: i32,
    pub iid: i32,
    pub title: String,
    pub project_path: String,
    pub author: Person,
    pub source_branch: String,
    pub target_branch: String,
    pub draft: bool,
    pub has_conflicts: bool,
    pub comments: i32,
    pub web_url: String,
    pub updated_at: String,
    /// `review`, `assigned`, `mine` or `mention`.
    pub reason: String,
    /// The user has started a review of this request.
    #[serde(default)]
    pub reviewing: bool,
    /// The user has an unread mention on this request.
    #[serde(default)]
    pub mentioned: bool,
    /// The head commit, when the list gives it. It lets the flags check skip a request.
    #[serde(default)]
    pub head_sha: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestDetail {
    pub row: MergeRequestRow,
    /// How many files changed, and the lines added and removed when the host says so.
    /// GitLab will merge it when the pipeline succeeds.
    pub auto_merge: bool,
    pub files_changed: Option<u32>,
    pub lines_added: Option<u32>,
    pub lines_removed: Option<u32>,
    pub description: String,
    pub state: String,
    pub labels: Vec<String>,
    pub reviewers: Vec<Person>,
    pub assignees: Vec<Person>,
    pub head_sha: String,
    pub merge_status: String,
    /// The merge base. The old side of every file diff.
    pub base_sha: String,
    pub start_sha: String,
    pub created_at: String,
    pub pipeline_status: Option<String>,
    pub milestone: Option<Milestone>,
    pub squash: bool,
    pub blocking_discussions_resolved: bool,
    pub remove_source_branch: bool,
    pub merge_error: Option<String>,
    /// `None` when the host has no approval feature or the call failed.
    pub approvals: Option<ApprovalState>,
    /// What each reviewer decided. Azure DevOps and GitHub fill it, since their reviews are per person.
    pub reviewer_votes: Vec<ReviewerVote>,
    /// Parts of the page that could not load, in plain words. The request still shows without them.
    pub warnings: Vec<String>,
}

/// What a reviewer decided, as Azure DevOps stores it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum VoteKind {
    Approved,
    ApprovedWithSuggestions,
    None,
    Waiting,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewerVote {
    pub person: Person,
    pub vote: VoteKind,
    /// A policy asks for this person.
    pub required: bool,
    /// A team. Its vote comes from its members, so nobody can be asked again through it.
    pub team: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Milestone {
    pub id: i32,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalState {
    pub approved: bool,
    pub approvals_required: i32,
    pub approvals_left: i32,
    pub approved_by: Vec<Person>,
    pub user_has_approved: bool,
    pub user_can_approve: bool,
    /// The approval rules, such as code owners. Empty when the host does not list them.
    pub rules: Vec<ApprovalRule>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalRule {
    pub name: String,
    /// `code_owner`, `regular` or `any_approver`.
    pub kind: String,
    pub approvals_required: i32,
    pub approved_by: Vec<Person>,
    pub eligible: Vec<Person>,
    pub approved: bool,
}

/// A file Kensa uploaded. `markdown` is ready to put in a description or a comment.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UploadedFile {
    #[serde(default)]
    pub alt: String,
    pub url: String,
    pub markdown: String,
}

/// Where a comment sits in the diff. A new-side line has `new_line`. An old-side line has `old_line`.
/// A position with neither line is a comment on the whole file. A comment on several lines sits
/// on its last line, and `start_line` is the first one on the same side.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NotePosition {
    pub old_path: String,
    pub new_path: String,
    pub old_line: Option<i32>,
    pub new_line: Option<i32>,
    pub start_line: Option<i32>,
}

/// The shapes a position comes in: GitLab's snake_case with a `line_range`, or the page's own.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawNotePosition {
    #[serde(default, alias = "old_path")]
    old_path: String,
    #[serde(default, alias = "new_path")]
    new_path: String,
    #[serde(default, alias = "old_line")]
    old_line: Option<i32>,
    #[serde(default, alias = "new_line")]
    new_line: Option<i32>,
    #[serde(default, alias = "start_line")]
    start_line: Option<i32>,
    #[serde(default, alias = "line_range")]
    line_range: Option<RawLineRange>,
}

#[derive(Deserialize)]
struct RawLineRange {
    start: Option<RawRangeEnd>,
}

#[derive(Deserialize)]
struct RawRangeEnd {
    old_line: Option<i32>,
    new_line: Option<i32>,
}

impl<'de> Deserialize<'de> for NotePosition {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        RawNotePosition::deserialize(deserializer).map(Self::from)
    }
}

impl From<RawNotePosition> for NotePosition {
    fn from(raw: RawNotePosition) -> Self {
        // The range start counts on the side of the line the comment sits on.
        let from_range = raw.line_range.and_then(|range| range.start).and_then(|start| {
            if raw.new_line.is_some() { start.new_line } else { start.old_line }
        });
        let last = raw.new_line.or(raw.old_line);
        let start_line = raw.start_line.or(from_range).filter(|start| last.is_some_and(|end| *start < end));
        NotePosition {
            old_path: raw.old_path,
            new_path: raw.new_path,
            old_line: raw.old_line,
            new_line: raw.new_line,
            start_line
        }
    }
}

/// What a new comment is attached to: lines of the diff, or the whole file.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PositionKind {
    Line,
    File,
}

/// A position plus the commits it was made against, to send when creating a comment. For a `File`
/// comment the line fields are ignored.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommentPosition {
    pub kind: PositionKind,
    pub old_path: String,
    pub new_path: String,
    pub old_line: Option<i32>,
    pub new_line: Option<i32>,
    /// The first line of a comment on several lines, on the side of its last line.
    pub start_line: Option<i32>,
    pub base_sha: String,
    pub start_sha: String,
    pub head_sha: String,
}

impl From<CommentPosition> for NotePosition {
    fn from(position: CommentPosition) -> Self {
        let on_lines = position.kind == PositionKind::Line;
        Self {
            old_path: position.old_path,
            new_path: position.new_path,
            old_line: position.old_line.filter(|_| on_lines),
            new_line: position.new_line.filter(|_| on_lines),
            start_line: position.start_line.filter(|_| on_lines),
        }
    }
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: i32,
    /// The id the host knows the note by, as text. GitHub comment ids are too big for `id`.
    #[serde(default)]
    pub remote_id: String,
    pub author: Person,
    pub body: String,
    pub created_at: String,
    /// GitLab writes system notes itself: "added 2 commits", "approved this merge request".
    pub system: bool,
    pub resolvable: bool,
    pub resolved: bool,
    pub position: Option<NotePosition>,
    /// The author's role, when the host says it with the comment. GitHub does. GitLab is asked apart.
    #[serde(default)]
    pub role: Option<String>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Discussion {
    pub id: String,
    pub notes: Vec<Note>,
    pub resolvable: bool,
    pub resolved: bool,
    /// The host's own word for where the thread stands. `None` where it only knows resolved or not.
    pub status: Option<ThreadStatus>,
}

/// The statuses of a thread in Azure DevOps. `Active` and `Pending` are open.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ThreadStatus {
    Active,
    Pending,
    Fixed,
    WontFix,
    Closed,
    ByDesign,
}

/// A comment of a pending review. Nobody sees it until the review is submitted.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DraftNote {
    pub id: i32,
    pub body: String,
    pub position: Option<NotePosition>,
    /// Set when the draft replies in an existing thread.
    pub reply_to: Option<String>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    pub id: i32,
    pub name: String,
    pub username: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LabelInfo {
    pub name: String,
    pub color: String,
}

/// The fields of a merge request Kensa can change. A field left out stays as it is.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestUpdate {
    pub title: Option<String>,
    pub description: Option<String>,
    pub reviewer_ids: Option<Vec<i32>>,
    pub assignee_ids: Option<Vec<i32>>,
    pub labels: Option<Vec<String>>,
    /// `0` clears the milestone.
    pub milestone_id: Option<i32>,
    /// `close` or `reopen`.
    pub state_event: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeOptions {
    pub squash: bool,
    pub remove_source_branch: bool,
    /// Wait for the pipeline, then merge. GitLab does the merge.
    pub when_pipeline_succeeds: bool,
    /// The head commit the user looked at. GitLab refuses if the branch moved since.
    pub sha: String,
    /// Join by rebasing the branch first. Only hosts that list a rebase strategy accept this.
    pub rebase: Option<RebaseMode>,
    /// The full message of the squash commit: subject, blank line, body. Empty keeps the host's own.
    pub commit_message: Option<String>,
}

impl MergeOptions {
    /// The message to send. A message only means something for a squash, which makes one commit.
    pub fn squash_message(&self) -> Option<&str> {
        if !self.squash || self.rebase.is_some() {
            return None;
        }
        self.commit_message.as_deref().map(str::trim).filter(|text| !text.is_empty())
    }
}

/// How a rebase merge joins the target branch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum RebaseMode {
    /// Rebase, then fast-forward the target branch.
    FastForward,
    /// Rebase, then make a merge commit.
    Merge,
}

impl RebaseMode {
    /// The name the merge box and the host table use for this way to merge.
    pub fn name(self) -> &'static str {
        match self {
            Self::FastForward => "rebase",
            Self::Merge => "rebaseMerge",
        }
    }
}
