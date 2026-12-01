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

/// A row of the issue list.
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

/// One change in the history of an issue, such as a state moving or someone being assigned.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueEvent {
    pub id: String,
    pub actor: IssuePerson,
    pub at: String,
    /// What changed: `state`, `assignee`, `priority`, `title`, `iteration`, `labels` or `other`.
    pub field: String,
    pub from: Option<String>,
    pub to: Option<String>,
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

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueDetail {
    pub issue: Issue,
    /// Markdown.
    pub description: String,
    pub comments: Vec<IssueComment>,
    pub events: Vec<IssueEvent>,
    pub requests: Vec<LinkedRequest>,
    pub commits: Vec<LinkedCommit>,
    pub children: Vec<Issue>,
    pub parent: Option<Issue>,
    /// The states this issue can move to now.
    pub states: Vec<IssueState>,
}

/// What a picker can offer for a project: who can be assigned, which states and kinds exist.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueOptions {
    pub projects: Vec<String>,
    pub kinds: Vec<String>,
    pub states: Vec<IssueState>,
    pub people: Vec<IssuePerson>,
    pub labels: Vec<IssueLabel>,
    pub iterations: Vec<String>,
}

/// Which issues a list shows.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssueFilter {
    /// `assigned`, `created`, `sprint`, `recent` or `all`.
    pub scope: String,
    /// Words to search in the title.
    pub query: Option<String>,
    pub project: Option<String>,
    /// Include issues that are done or canceled. Off by default.
    pub include_closed: bool,
}

/// A change to an issue. Only the fields that are set change. `assignee_id` of `Some("")` clears it.
#[derive(Debug, Clone, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IssuePatch {
    pub title: Option<String>,
    /// Markdown.
    pub description: Option<String>,
    pub state: Option<String>,
    pub assignee_id: Option<String>,
    pub priority: Option<u8>,
    pub labels: Option<Vec<String>>,
    pub iteration: Option<String>,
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
}
