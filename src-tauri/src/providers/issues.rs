//! The shared model of issues and work items. Every host maps into these types, so the Issues
//! screens never know which host a row came from. Azure Boards is the first provider; GitHub and
//! GitLab issues can fill the same types later.

use serde::{Deserialize, Serialize};
use specta::Type;

/// Where an issue sits in its life, in the host-independent words the screens group by. A host's own
/// state names (Azure's "Active", "Resolved") map onto one of these, and the host's name is kept too.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum StatusCategory {
    Backlog,
    Todo,
    Started,
    Done,
    Canceled,
}

/// A person on an issue. The id is the host's own, as text, because some hosts use GUIDs.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssuePerson {
    pub id: String,
    pub name: String,
    /// The sign-in name or email, for display after the name.
    pub username: String,
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueLabel {
    pub name: String,
    /// A CSS colour such as `#f59e0b`, when the host has one.
    pub color: Option<String>,
}

/// One state an issue can be in, in the host's words with its category.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueState {
    pub name: String,
    pub category: StatusCategory,
}

/// The state of the pull requests linked to an issue, as one word. Any open request makes it
/// `Open`. Otherwise a merged one makes it `Merged`, and only closed ones make it `Closed`. A row of
/// a list knows how many requests it has but not their state, so it says `Unknown` until the state
/// is found in the local copies or read for the issue.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum RequestState {
    #[default]
    None,
    Unknown,
    Open,
    Merged,
    Closed,
}

impl RequestState {
    /// How much a state matters when an issue has several requests: open first, then merged.
    fn rank(self) -> u8 {
        match self {
            RequestState::Open => 3,
            RequestState::Merged => 2,
            RequestState::Closed => 1,
            RequestState::Unknown | RequestState::None => 0,
        }
    }
}

/// The one state that stands for several linked requests. `unresolved` counts requests whose state
/// is not known. Unless one is open, they leave the answer `Unknown`.
pub fn summarize_states(states: &[RequestState], unresolved: usize) -> RequestState {
    let best = states.iter().copied().max_by_key(|state| state.rank());
    match best {
        Some(RequestState::Open) => RequestState::Open,
        _ if unresolved > 0 => RequestState::Unknown,
        Some(state) => state,
        None => RequestState::None,
    }
}

/// A row of the issue list. `comment_count` is read with every row. `child_count` and the linked
/// pull requests come from the relations of the work item, which a list reads with its rows. A row
/// that was read without relations leaves them empty.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub instance_id: i32,
    /// The container the host groups issues in: an Azure project. Its name is `project`.
    pub project: String,
    pub id: i32,
    /// How people say it: `#1234`.
    pub key: String,
    pub title: String,
    /// The host's own state name, such as "Active".
    pub state: String,
    pub category: StatusCategory,
    /// 0 none, 1 urgent, 2 high, 3 medium, 4 low.
    pub priority: u8,
    /// The kind of issue in the host's words: Bug, Task, User Story.
    pub kind: String,
    pub assignee: Option<IssuePerson>,
    pub labels: Vec<IssueLabel>,
    /// The sprint or milestone, when there is one.
    pub iteration: Option<String>,
    pub parent_id: Option<i32>,
    pub estimate: Option<f64>,
    pub comment_count: u32,
    pub child_count: Option<u32>,
    /// How many pull requests are linked to the issue.
    pub linked_requests: u32,
    /// The numbers of those pull requests. They are unique over a host.
    pub request_ids: Vec<i32>,
    pub request_state: RequestState,
    pub created_at: String,
    pub updated_at: String,
    pub web_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueComment {
    pub id: String,
    pub author: IssuePerson,
    /// Markdown.
    pub body: String,
    pub created_at: String,
    pub edited: bool,
}

/// What changed in one step of an issue's history. Each kind carries its own typed values, so the
/// timeline can say "changed priority from Medium to High" without parsing text.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(tag = "field", rename_all = "camelCase")]
pub enum IssueChange {
    /// The host's own state names.
    State { from: Option<String>, to: Option<String> },
    Assignee { from: Option<IssuePerson>, to: Option<IssuePerson> },
    /// 0 none, 1 urgent, 2 high, 3 medium, 4 low.
    Priority { from: u8, to: u8 },
    Title { from: Option<String>, to: Option<String> },
    Iteration { from: Option<String>, to: Option<String> },
    /// Only the difference, so a long label list stays readable.
    Labels { added: Vec<String>, removed: Vec<String> },
}

/// One change in the history of an issue, such as a state moving or someone being assigned.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueEvent {
    pub id: String,
    pub actor: IssuePerson,
    pub at: String,
    pub change: IssueChange,
}

/// What the reviewers of a pull request decided, counted.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewerTally {
    pub approved: u32,
    pub rejected: u32,
    pub waiting: u32,
}

/// A pull request that is linked to an issue.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LinkedRequest {
    /// The connected host the request is on, when Kensa has it. Zero when it is not known.
    pub instance_id: i32,
    pub project_id: i32,
    pub iid: i32,
    pub title: String,
    pub web_url: String,
    pub state: RequestState,
    /// The repository, written `Project/repo`.
    pub repo: String,
    pub author: Option<String>,
    pub draft: bool,
    pub reviewers: ReviewerTally,
}

/// An issue that is in the recycle bin of its host.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DeletedIssue {
    pub instance_id: i32,
    pub project: String,
    pub id: i32,
    pub key: String,
    pub title: String,
    pub kind: String,
    pub deleted_by: Option<String>,
    pub deleted_at: String,
}

/// A commit that is linked to an issue.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LinkedCommit {
    pub sha: String,
    /// The first line of the message.
    pub title: String,
    pub web_url: String,
}

/// A long text an issue has beside its description, such as the repro steps of a bug.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueText {
    /// The host's own name for the field, which an edit sends back.
    pub field: String,
    pub name: String,
    /// Markdown.
    pub body: String,
    /// The host's own page starts with this text, before the description.
    pub leads: bool,
}

/// The new body of one long text.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueTextPatch {
    pub field: String,
    /// Markdown.
    pub body: String,
}

/// What a plain field of an issue holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum IssueFieldKind {
    Text,
    Number,
    Date,
    /// True or false.
    Flag,
}

/// A plain field of an issue that has no place of its own in the model, such as remaining work.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueField {
    /// The host's own name for the field, which an edit sends back.
    pub field: String,
    pub name: String,
    pub kind: IssueFieldKind,
    /// A number, a date in ISO form or `true` as text.
    pub value: Option<String>,
    /// The values the host takes. Empty when it takes any.
    pub options: Vec<String>,
}

/// The new value of one plain field. `None` clears it.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueFieldPatch {
    pub field: String,
    pub kind: IssueFieldKind,
    pub value: Option<String>,
}

/// How another issue relates to this one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum IssueLinkKind {
    Related,
    /// The other issue comes first.
    Predecessor,
    /// The other issue comes after this one.
    Successor,
    /// The other issue is a copy of this one.
    Duplicate,
    /// This issue is a copy of the other.
    DuplicateOf,
}

/// A link to another issue, other than parent and child.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueLink {
    pub kind: IssueLinkKind,
    pub id: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RelatedIssue {
    pub kind: IssueLinkKind,
    pub issue: Issue,
}

/// A file attached to an issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueAttachment {
    pub name: String,
    pub web_url: String,
    /// In bytes, when the host says it.
    pub size: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueDetail {
    pub issue: Issue,
    /// Markdown.
    pub description: String,
    pub texts: Vec<IssueText>,
    pub fields: Vec<IssueField>,
    pub related: Vec<RelatedIssue>,
    pub attachments: Vec<IssueAttachment>,
    pub comments: Vec<IssueComment>,
    pub events: Vec<IssueEvent>,
    pub requests: Vec<LinkedRequest>,
    pub commits: Vec<LinkedCommit>,
    pub children: Vec<Issue>,
    pub parent: Option<Issue>,
    /// The states this issue can move to now.
    pub states: Vec<IssueState>,
    /// The signed-in person, so the page knows which comments are theirs.
    pub me: IssuePerson,
    /// True when a related row (parent, children, linked pull request) could not be read. The page
    /// says so quietly and offers a retry, instead of showing an empty list as if it were true.
    pub partial: bool,
    /// When Kensa read this from the host, in Unix milliseconds. Older than now for a saved copy.
    pub fetched_at: f64,
}

/// The states of one kind of issue.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct KindStates {
    pub kind: String,
    pub states: Vec<IssueState>,
}

/// What a picker can offer for a project: who can be assigned, which states and kinds exist.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueOptions {
    pub projects: Vec<String>,
    pub kinds: Vec<String>,
    /// The states each kind of issue can be in. A status picker offers only the ones of its kind.
    pub states_by_kind: Vec<KindStates>,
    pub people: Vec<IssuePerson>,
    pub labels: Vec<IssueLabel>,
    pub iterations: Vec<String>,
}

/// Which set of issues a list starts from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum IssueScope {
    Assigned,
    Created,
    Sprint,
    Recent,
    All,
}

/// The most rows one page holds.
pub const MAX_PAGE: u32 = 400;
/// The rows of a page when the caller asks for none.
pub const DEFAULT_PAGE: u32 = 200;

/// A query someone saved on the host.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SavedQuery {
    pub id: String,
    pub name: String,
    pub project: String,
    /// The folder it is in, such as "Shared Queries/Team A".
    pub folder: String,
}

/// The saved query a list shows in place of a scope.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SavedQueryRef {
    pub id: String,
    pub project: String,
}

/// Which issues a list shows. Every filter that is set narrows the list on the host, so a list that
/// is longer than one page is still filtered as a whole. An empty list means no filter.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueFilter {
    pub scope: IssueScope,
    /// Takes the place of `scope`.
    pub saved_query: Option<SavedQueryRef>,
    /// Words to search in the title.
    pub query: Option<String>,
    pub project: Option<String>,
    /// Include issues that are done or canceled. Off by default.
    pub include_closed: bool,
    /// Host state names, such as "Active".
    pub states: Vec<String>,
    /// Sign-in names (`IssuePerson.username`) of the assignees. An empty text stands for nobody.
    /// A query cannot filter by the host's own ids, so names are the contract.
    pub assignees: Vec<String>,
    pub labels: Vec<String>,
    /// 0 none, 1 urgent, 2 high, 3 medium, 4 low.
    pub priorities: Vec<u8>,
    /// How many rows to return, at most `MAX_PAGE`. Zero means `DEFAULT_PAGE`.
    pub limit: u32,
    /// How many rows of the matching list to skip, for "load more".
    pub offset: u32,
}

/// One page of a list.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssuePage {
    pub issues: Vec<Issue>,
    /// How many issues match, counted up to a few thousand. More than `issues.len()` means there is
    /// more to load.
    pub total: u32,
    /// The signed-in person, for "assigned to me".
    pub me: IssuePerson,
    /// When Kensa read this from the host, in Unix milliseconds. Older than now for a saved list.
    pub fetched_at: f64,
}

/// One field of a change. It says outright whether to leave the value, clear it, or set it, so no
/// text value has to stand in for "none".
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, Type)]
#[serde(tag = "op", content = "value", rename_all = "camelCase")]
pub enum Field<T> {
    #[default]
    Keep,
    Clear,
    Set(T),
}

/// A change to an issue. Only the fields that are not `Keep` or `None` change. Text fields cannot be
/// cleared: an empty description is an empty text, and a title is never empty.
#[derive(Debug, Clone, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct IssuePatch {
    pub title: Option<String>,
    /// Markdown.
    pub description: Option<String>,
    pub texts: Vec<IssueTextPatch>,
    pub fields: Vec<IssueFieldPatch>,
    pub link: Option<IssueLink>,
    pub unlink: Option<IssueLink>,
    pub state: Option<String>,
    pub assignee_id: Field<String>,
    pub priority: Field<u8>,
    /// The whole new list. An empty list removes every label.
    pub labels: Option<Vec<String>>,
    /// Clearing sends the issue back to the root sprint of its project.
    pub iteration: Field<String>,
    pub estimate: Field<f64>,
    /// Setting moves the issue under another parent. Clearing detaches it.
    pub parent_id: Field<i32>,
    /// The new kind of the issue, such as "Issue" for a "Task". The host may refuse a kind the
    /// state of the issue does not fit.
    pub kind: Option<String>,
}

/// One issue whose kind could not be changed, and why.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct KindChangeFailure {
    pub id: i32,
    pub message: String,
}

/// The answer of a bulk kind change: the issues as they are now, and the ones that failed.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct KindChangeResult {
    pub changed: Vec<IssueDetail>,
    pub failed: Vec<KindChangeFailure>,
}

/// Sort the answers of a bulk kind change into the ones that worked and the ones that did not. One
/// refusal never hides the others.
pub fn kind_change_result(
    answers: Vec<(i32, Result<IssueDetail, String>)>,
) -> KindChangeResult {
    let mut result = KindChangeResult { changed: Vec::new(), failed: Vec::new() };
    for (id, answer) in answers {
        match answer {
            Ok(detail) => result.changed.push(detail),
            Err(message) => result.failed.push(KindChangeFailure { id, message }),
        }
    }
    result
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewIssue {
    pub project: String,
    pub kind: String,
    pub title: String,
    /// Markdown.
    pub description: String,
    pub assignee_id: Option<String>,
    pub priority: Option<u8>,
    pub labels: Vec<String>,
    /// The state to start in. The host's default applies when it is empty.
    pub state: Option<String>,
    pub iteration: Option<String>,
    pub parent_id: Option<i32>,
}

/// Mark the rows that link a request the inbox holds, as that is an open one. `open` is pairs of
/// host and request number. A row with other, unknown requests stays `Unknown` unless one is open.
pub fn mark_open_requests(issues: &mut [Issue], open: &[(i32, i32)]) {
    for issue in issues.iter_mut().filter(|issue| issue.request_state == RequestState::Unknown) {
        if issue.request_ids.iter().any(|id| open.contains(&(issue.instance_id, *id))) {
            issue.request_state = RequestState::Open;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(instance_id: i32, ids: &[i32]) -> Issue {
        Issue {
            instance_id,
            project: "P".to_owned(),
            id: 1,
            key: "#1".to_owned(),
            title: String::new(),
            state: "New".to_owned(),
            category: StatusCategory::Backlog,
            priority: 0,
            kind: "Bug".to_owned(),
            assignee: None,
            labels: Vec::new(),
            iteration: None,
            parent_id: None,
            estimate: None,
            comment_count: 0,
            child_count: None,
            linked_requests: ids.len() as u32,
            request_ids: ids.to_vec(),
            request_state: if ids.is_empty() { RequestState::None } else { RequestState::Unknown },
            created_at: String::new(),
            updated_at: String::new(),
            web_url: String::new(),
        }
    }

    #[test]
    fn a_bulk_kind_change_reports_each_failure_and_keeps_the_rest() {
        let detail = |id: i32| IssueDetail {
            issue: Issue { id, ..row(1, &[]) },
            description: String::new(),
            texts: Vec::new(),
            fields: Vec::new(),
            related: Vec::new(),
            attachments: Vec::new(),
            comments: Vec::new(),
            events: Vec::new(),
            requests: Vec::new(),
            commits: Vec::new(),
            children: Vec::new(),
            parent: None,
            states: Vec::new(),
            me: IssuePerson {
                id: String::new(),
                name: String::new(),
                username: String::new(),
                avatar_url: None,
            },
            partial: false,
            fetched_at: 0.0,
        };
        let result = kind_change_result(vec![
            (1, Ok(detail(1))),
            (2, Err("TF401320: rule error".to_owned())),
            (3, Ok(detail(3))),
        ]);
        assert_eq!(result.changed.iter().map(|d| d.issue.id).collect::<Vec<_>>(), [1, 3]);
        assert_eq!(
            result.failed,
            [KindChangeFailure { id: 2, message: "TF401320: rule error".to_owned() }]
        );
    }

    #[test]
    fn the_inbox_marks_rows_with_an_open_request() {
        let mut rows = vec![row(1, &[5, 6]), row(2, &[5]), row(1, &[]), row(1, &[9])];
        mark_open_requests(&mut rows, &[(1, 6)]);
        assert_eq!(rows[0].request_state, RequestState::Open);
        // The same number on another host is another request.
        assert_eq!(rows[1].request_state, RequestState::Unknown);
        assert_eq!(rows[2].request_state, RequestState::None);
        assert_eq!(rows[3].request_state, RequestState::Unknown);
    }
}
