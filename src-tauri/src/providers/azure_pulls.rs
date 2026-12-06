//! Azure DevOps pull requests in the shape of GitLab merge requests, so the same pages show them.
//!
//! The shapes here come from the Azure DevOps REST 7.1 documentation. Nothing in this file has
//! been run against a live organisation yet.

use reqwest::Method;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::error::{AppError, AppResult};
use crate::providers::azure::{self, segment};
use crate::providers::azure_pull_search::{PullQuery, filter_rows};
use crate::providers::github_pulls::epoch_secs;
use crate::providers::lenient::nullable;
use crate::providers::gitlab::{
    ApprovalRule, ApprovalState, CommentPosition, Discussion, PositionKind, MergeRequestDetail, MergeRequestRow,
    MrCommit, MrVersion, Note, NotePosition, Person, PipelineInfo, PipelineJob, RebaseMode,
    ReviewerVote, VoteKind,
};

const POLICY_MIN_REVIEWERS: &str = "fa4e907d-c16b-4a4c-9dfa-4906e5d171dd";
const POLICY_REQUIRED_REVIEWERS: &str = "fd2167ab-b0be-447a-8ec8-39368250530e";
const POLICY_BUILD: &str = "0609b952-1397-4640-95ec-e00a01b2c241";
/// The id Azure reads as "nobody", used to take auto-complete back.
const EMPTY_GUID: &str = "00000000-0000-0000-0000-000000000000";
/// Files larger than this are shown as changed and not diffed.
const MAX_DIFF_BYTES: usize = 2 * 1024 * 1024;

/// Everything a call about one repository needs: the organisation, the token, who the user is, and
/// the project and repository names. Both names can hold spaces, so every path encodes them.
#[derive(Debug, Clone)]
pub struct Target {
    pub org_url: String,
    pub token: String,
    /// The user's GUID, which votes and searches need.
    pub user_id: String,
    pub project: String,
    pub repo: String,
}

/// The project and repository of a saved `Project/repo` path. Azure names cannot hold a slash.
pub fn split_path(project_path: &str) -> Option<(&str, &str)> {
    project_path.split_once('/')
}

impl Target {
    fn repo_path(&self) -> String {
        format!(
            "{}/_apis/git/repositories/{}",
            segment(&self.project),
            segment(&self.repo)
        )
    }

    fn pull_path(&self, number: i32) -> String {
        format!("{}/pullRequests/{number}", self.repo_path())
    }

    async fn get<T: serde::de::DeserializeOwned>(&self, path: &str, query: &str) -> AppResult<T> {
        azure::get(&self.org_url, &self.token, &azure::api(path, query)).await
    }

    async fn write(&self, method: Method, path: &str, body: Option<&Value>) -> AppResult<Value> {
        azure::request(method, &self.org_url, &self.token, &azure::api(path, ""), body).await
    }

    fn web_url(&self, number: i32) -> String {
        pull_web_url(&self.org_url, &self.project, &self.repo, number)
    }
}

fn pull_web_url(org_url: &str, project: &str, repo: &str, number: i32) -> String {
    format!(
        "{org_url}/{}/_git/{}/pullrequest/{number}",
        segment(project),
        segment(repo)
    )
}

#[derive(Deserialize)]
struct List<T> {
    #[serde(default = "Vec::new")]
    value: Vec<T>,
}

/// A person, group or service account. A deleted account can come with `null` in any field.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzIdentity {
    #[serde(default, deserialize_with = "nullable")]
    id: String,
    #[serde(default, deserialize_with = "nullable")]
    display_name: String,
    #[serde(default, deserialize_with = "nullable")]
    unique_name: String,
    #[serde(default)]
    image_url: Option<String>,
}

fn person(identity: &AzIdentity) -> Person {
    Person {
        id: if identity.id.is_empty() { 0 } else { azure::key(&identity.id) },
        name: identity.display_name.clone(),
        username: if identity.unique_name.is_empty() {
            identity.display_name.clone()
        } else {
            identity.unique_name.clone()
        },
        avatar_url: identity.image_url.clone().filter(|url| !url.is_empty()),
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzReviewer {
    #[serde(flatten)]
    who: AzIdentity,
    #[serde(default, deserialize_with = "nullable")]
    vote: i32,
    /// A team or group. Its members vote for it, so it is not a person in the list.
    #[serde(default, deserialize_with = "nullable")]
    is_container: bool,
    /// A policy asks for this reviewer.
    #[serde(default, deserialize_with = "nullable")]
    is_required: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct AzProject {
    #[serde(default, deserialize_with = "nullable")]
    id: String,
    #[serde(default, deserialize_with = "nullable")]
    name: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct AzRepository {
    #[serde(default, deserialize_with = "nullable")]
    name: String,
    #[serde(default, deserialize_with = "nullable")]
    project: AzProject,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzCommitId {
    #[serde(default)]
    commit_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzLabel {
    #[serde(default, deserialize_with = "nullable")]
    name: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct AzCompletion {
    merge_strategy: Option<String>,
    delete_source_branch: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzPull {
    pull_request_id: i32,
    #[serde(default, deserialize_with = "nullable")]
    status: String,
    #[serde(default, deserialize_with = "nullable")]
    title: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    creation_date: String,
    #[serde(default)]
    closed_date: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    source_ref_name: String,
    #[serde(default, deserialize_with = "nullable")]
    target_ref_name: String,
    #[serde(default)]
    merge_status: Option<String>,
    #[serde(default)]
    merge_failure_message: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    is_draft: bool,
    #[serde(default, deserialize_with = "nullable")]
    created_by: AzIdentity,
    #[serde(default, deserialize_with = "nullable")]
    reviewers: Vec<AzReviewer>,
    #[serde(default, deserialize_with = "nullable")]
    labels: Vec<AzLabel>,
    #[serde(default, deserialize_with = "nullable")]
    repository: AzRepository,
    #[serde(default)]
    last_merge_source_commit: Option<AzCommitId>,
    #[serde(default)]
    last_merge_target_commit: Option<AzCommitId>,
    #[serde(default)]
    completion_options: Option<AzCompletion>,
    #[serde(default)]
    auto_complete_set_by: Option<AzIdentity>,
}

fn branch(reference: &str) -> String {
    reference.strip_prefix("refs/heads/").unwrap_or(reference).to_owned()
}

/// The `Project/repo` path a row carries, and the number rows and routes use for it.
fn project_of(pull: &AzPull) -> (String, i32) {
    let path = format!("{}/{}", pull.repository.project.name, pull.repository.name);
    let key = azure::key(&path);
    (path, key)
}

/// An Azure pull request has no "updated" time. The list shows when it was made, or closed.
fn row_of(
    org_url: &str,
    instance_id: i32,
    pull: &AzPull,
    reason: &str,
    me: &str,
) -> MergeRequestRow {
    let (project_path, project_id) = project_of(pull);
    // The user has started a review when they have voted, as with a GitLab reviewer state.
    let voted = pull
        .reviewers
        .iter()
        .any(|reviewer| reviewer.who.id.eq_ignore_ascii_case(me) && reviewer.vote != 0);
    MergeRequestRow {
        instance_id,
        project_id,
        iid: pull.pull_request_id,
        title: pull.title.clone(),
        project_path,
        author: person(&pull.created_by),
        source_branch: branch(&pull.source_ref_name),
        target_branch: branch(&pull.target_ref_name),
        draft: pull.is_draft,
        has_conflicts: pull.merge_status.as_deref() == Some("conflicts"),
        // Counting comments needs a request per pull request, which is too much for a list.
        comments: 0,
        web_url: pull_web_url(
            org_url,
            &pull.repository.project.name,
            &pull.repository.name,
            pull.pull_request_id,
        ),
        updated_at: pull
            .closed_date
            .clone()
            .filter(|date| !date.is_empty())
            .unwrap_or_else(|| pull.creation_date.clone()),
        reason: reason.to_owned(),
        reviewing: reason == "review" && voted,
        mentioned: false,
        head_sha: pull
            .last_merge_source_commit
            .as_ref()
            .map(|commit| commit.commit_id.clone())
            .unwrap_or_default(),
    }
}

/// Pull requests of the whole organisation that match a filter, a page at a time.
async fn list_pulls(
    org_url: &str,
    token: &str,
    status: &str,
    filter: &str,
    limit: usize,
) -> AppResult<Vec<AzPull>> {
    let page_size = limit.min(100);
    let mut found: Vec<AzPull> = Vec::new();
    // A few pages are enough. An inbox with more than this is not an inbox.
    for page in 0..5 {
        let query = format!(
            "searchCriteria.status={status}&{filter}&$top={page_size}&$skip={}",
            page * page_size
        );
        let list: List<AzPull> =
            azure::get(org_url, token, &azure::api("_apis/git/pullrequests", &query)).await?;
        let count = list.value.len();
        found.extend(list.value);
        if count < page_size || found.len() >= limit {
            break;
        }
    }
    Ok(found)
}

/// The pull requests of one status where the user is a reviewer, and where they are the author.
async fn both_lists(
    org_url: &str,
    token: &str,
    status: &str,
    me: &str,
    limit: usize,
) -> (AppResult<Vec<AzPull>>, AppResult<Vec<AzPull>>) {
    let as_reviewer = format!("searchCriteria.reviewerId={me}");
    let as_author = format!("searchCriteria.creatorId={me}");
    tokio::join!(
        list_pulls(org_url, token, status, &as_reviewer, limit),
        list_pulls(org_url, token, status, &as_author, limit)
    )
}

/// Open pull requests where the user is a reviewer or the author. A pull request in both lists
/// counts as the user's own.
pub async fn inbox(
    org_url: &str,
    token: &str,
    instance_id: i32,
    me: &str,
) -> AppResult<Vec<MergeRequestRow>> {
    let (reviewing, mine) = both_lists(org_url, token, "active", me, 300).await;
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for (list, reason) in [(mine?, "mine"), (reviewing?, "review")] {
        for pull in list {
            let row = row_of(org_url, instance_id, &pull, reason, me);
            if !rows.iter().any(|known| known.project_id == row.project_id && known.iid == row.iid) {
                rows.push(row);
            }
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

/// Completed or abandoned pull requests of the user, newest first. `state` is `merged` or `closed`.
pub async fn past(
    org_url: &str,
    token: &str,
    instance_id: i32,
    me: &str,
    state: &str,
) -> AppResult<Vec<MergeRequestRow>> {
    let status = if state == "merged" { "completed" } else { "abandoned" };
    let (reviewing, mine) = both_lists(org_url, token, status, me, 50).await;
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for pull in mine?.into_iter().chain(reviewing?) {
        let row = row_of(org_url, instance_id, &pull, "", me);
        if !rows.iter().any(|known| known.project_id == row.project_id && known.iid == row.iid) {
            rows.push(row);
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    rows.truncate(50);
    Ok(rows)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzIteration {
    id: i32,
    #[serde(default, deserialize_with = "nullable")]
    created_date: String,
    #[serde(default)]
    source_ref_commit: Option<AzCommitId>,
    #[serde(default)]
    target_ref_commit: Option<AzCommitId>,
    #[serde(default)]
    common_ref_commit: Option<AzCommitId>,
}

fn commit_of(commit: &Option<AzCommitId>) -> String {
    commit.as_ref().map(|commit| commit.commit_id.clone()).unwrap_or_default()
}

async fn iterations(target: &Target, number: i32) -> AppResult<Vec<AzIteration>> {
    let list: List<AzIteration> =
        target.get(&format!("{}/iterations", target.pull_path(number)), "").await?;
    Ok(list.value)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzEvaluation {
    #[serde(default, deserialize_with = "nullable")]
    evaluation_id: String,
    #[serde(default, deserialize_with = "nullable")]
    status: String,
    #[serde(default)]
    started_date: Option<String>,
    #[serde(default)]
    completed_date: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    configuration: AzPolicy,
    #[serde(default)]
    context: Option<Value>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzPolicy {
    #[serde(default, deserialize_with = "nullable")]
    is_blocking: bool,
    #[serde(rename = "type", default, deserialize_with = "nullable")]
    kind: AzPolicyType,
    #[serde(default)]
    settings: Value,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzPolicyType {
    #[serde(default, deserialize_with = "nullable")]
    id: String,
    #[serde(default, deserialize_with = "nullable")]
    display_name: String,
}

/// The policies that apply to a pull request, with how each one stands. The caller treats a failed
/// read as no policies, since the detail page is worth showing without them.
async fn evaluations(target: &Target, project_id: &str, number: i32) -> AppResult<Vec<AzEvaluation>> {
    let artifact = format!("vstfs:///CodeReview/CodeReviewId/{project_id}/{number}");
    // The policy API is still a preview version.
    let path = format!(
        "{}/_apis/policy/evaluations?artifactId={}&api-version=7.1-preview.1",
        segment(project_id),
        segment(&artifact)
    );
    azure::get::<List<AzEvaluation>>(&target.org_url, &target.token, &path)
        .await
        .map(|list| list.value)
}

fn setting_i32(policy: &AzPolicy, name: &str) -> i32 {
    policy.settings.get(name).and_then(Value::as_i64).unwrap_or(0) as i32
}

/// How many approvals the minimum-reviewers policy asks for, or 0 without such a policy.
fn approvals_required(evaluations: &[AzEvaluation]) -> i32 {
    evaluations
        .iter()
        .filter(|item| item.configuration.kind.id == POLICY_MIN_REVIEWERS)
        .map(|item| setting_i32(&item.configuration, "minimumApproverCount"))
        .max()
        .unwrap_or(0)
}

/// The vote Azure stores as a number, as a kind. Any number Azure adds later reads as no vote.
fn vote_kind(vote: i32) -> VoteKind {
    match vote {
        10 => VoteKind::Approved,
        5 => VoteKind::ApprovedWithSuggestions,
        -5 => VoteKind::Waiting,
        -10 => VoteKind::Rejected,
        _ => VoteKind::None,
    }
}

/// What each person reviewing decided. Teams and groups are left out, as their members vote.
fn reviewer_votes(reviewers: &[AzReviewer]) -> Vec<ReviewerVote> {
    reviewers
        .iter()
        .filter(|item| !item.is_container)
        .map(|item| ReviewerVote {
            person: person(&item.who),
            vote: vote_kind(item.vote),
            required: item.is_required,
        })
        .collect()
}

/// A vote of 5 or 10 counts as an approval. Azure gives "approved with suggestions" the same weight.
fn approves(vote: i32) -> bool {
    vote >= 5
}

fn approval_state(
    reviewers: &[AzReviewer],
    evaluations: &[AzEvaluation],
    me: &str,
    open: bool,
) -> ApprovalState {
    let people: Vec<&AzReviewer> = reviewers.iter().filter(|item| !item.is_container).collect();
    let approved_by: Vec<Person> =
        people.iter().filter(|item| approves(item.vote)).map(|item| person(&item.who)).collect();
    let required = approvals_required(evaluations);
    let left = (required - approved_by.len() as i32).max(0);
    let blocked = people.iter().any(|item| item.vote < 0);
    let mine = people.iter().find(|item| item.who.id.eq_ignore_ascii_case(me));
    let rules = evaluations
        .iter()
        .filter(|item| {
            matches!(
                item.configuration.kind.id.as_str(),
                POLICY_MIN_REVIEWERS | POLICY_REQUIRED_REVIEWERS
            )
        })
        .map(|item| rule_of(item, &people))
        .collect();
    ApprovalState {
        approved: !approved_by.is_empty() && left == 0 && !blocked,
        approvals_required: required,
        approvals_left: left,
        approved_by,
        user_has_approved: mine.is_some_and(|item| approves(item.vote)),
        // Azure lets an author vote on their own change unless a policy forbids it, so the
        // service decides and Kensa does not guess.
        user_can_approve: open,
        rules,
    }
}

fn rule_of(evaluation: &AzEvaluation, people: &[&AzReviewer]) -> ApprovalRule {
    let policy = &evaluation.configuration;
    let required_ids: Vec<String> = policy
        .settings
        .get("requiredReviewerIds")
        .and_then(Value::as_array)
        .map(|ids| ids.iter().filter_map(Value::as_str).map(str::to_lowercase).collect())
        .unwrap_or_default();
    let named = |item: &&&AzReviewer| {
        required_ids.is_empty() || required_ids.contains(&item.who.id.to_lowercase())
    };
    let minimum = policy.kind.id == POLICY_MIN_REVIEWERS;
    ApprovalRule {
        name: if minimum {
            "Minimum number of reviewers".to_owned()
        } else {
            "Required reviewers".to_owned()
        },
        kind: if minimum { "any_approver" } else { "regular" }.to_owned(),
        approvals_required: if minimum {
            setting_i32(policy, "minimumApproverCount")
        } else {
            required_ids.len().max(1) as i32
        },
        approved_by: people
            .iter()
            .filter(|item| approves(item.vote))
            .filter(named)
            .map(|item| person(&item.who))
            .collect(),
        eligible: people.iter().filter(named).map(|item| person(&item.who)).collect(),
        approved: evaluation.status == "approved",
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzThread {
    id: i32,
    #[serde(default, deserialize_with = "nullable")]
    status: String,
    #[serde(default)]
    thread_context: Option<AzThreadContext>,
    #[serde(default, deserialize_with = "nullable")]
    comments: Vec<AzComment>,
    #[serde(default, deserialize_with = "nullable")]
    is_deleted: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct AzThreadContext {
    file_path: Option<String>,
    right_file_start: Option<AzPosition>,
    right_file_end: Option<AzPosition>,
    left_file_start: Option<AzPosition>,
    left_file_end: Option<AzPosition>,
}

/// A point in a file. Azure counts lines and columns from 1.
#[derive(Debug, Clone, Deserialize)]
struct AzPosition {
    line: i32,
    #[serde(default)]
    offset: i32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzComment {
    id: i32,
    #[serde(default, deserialize_with = "nullable")]
    author: AzIdentity,
    #[serde(default)]
    content: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    published_date: String,
    #[serde(default, deserialize_with = "nullable")]
    comment_type: String,
    #[serde(default, deserialize_with = "nullable")]
    is_deleted: bool,
}

async fn threads(target: &Target, number: i32) -> AppResult<Vec<AzThread>> {
    let list: List<AzThread> =
        target.get(&format!("{}/threads", target.pull_path(number)), "").await?;
    Ok(list.value)
}

/// Whether a thread was marked done. `active` and `pending` are still open.
fn is_resolved(status: &str) -> bool {
    matches!(status, "fixed" | "closed" | "wontFix" | "byDesign")
}

fn is_system(comment: &AzComment) -> bool {
    comment.comment_type == "system"
}

/// The path of a file as the diff names it, with no leading slash.
fn plain_path(path: &str) -> String {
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

fn position_of(context: &AzThreadContext) -> Option<NotePosition> {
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

fn discussion_of(thread: &AzThread) -> Option<Discussion> {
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
    })
}

/// Whether every thread that needs an answer has one.
fn threads_resolved(threads: &[AzThread]) -> bool {
    threads.iter().filter(|thread| !thread.is_deleted).all(|thread| {
        let talk = thread.comments.iter().any(|comment| !comment.is_deleted && !is_system(comment));
        !talk || is_resolved(&thread.status) || thread.status.is_empty()
    })
}

/// The merge state in the words the merge box knows. Policies that block the merge are named by
/// what they check.
fn merge_state(pull: &AzPull, evaluations: &[AzEvaluation]) -> String {
    if pull.is_draft {
        return "draft_status".to_owned();
    }
    match pull.merge_status.as_deref().unwrap_or("notSet") {
        "conflicts" => return "conflict".to_owned(),
        "failure" => return "preparing".to_owned(),
        "queued" | "notSet" => return "checking".to_owned(),
        _ => {}
    }
    let waiting = |item: &&AzEvaluation| {
        item.configuration.is_blocking && matches!(item.status.as_str(), "queued" | "running" | "rejected" | "broken")
    };
    match evaluations.iter().find(waiting) {
        Some(item) if item.configuration.kind.id == POLICY_BUILD => {
            if item.status == "rejected" || item.status == "broken" {
                "ci_must_pass".to_owned()
            } else {
                "ci_still_running".to_owned()
            }
        }
        Some(item) if item.configuration.kind.id == POLICY_MIN_REVIEWERS
            || item.configuration.kind.id == POLICY_REQUIRED_REVIEWERS =>
        {
            "not_approved".to_owned()
        }
        Some(_) => "blocked_status".to_owned(),
        None => "mergeable".to_owned(),
    }
}

/// The overall state of the build policies, as a GitLab pipeline status.
fn pipeline_status(evaluations: &[AzEvaluation]) -> Option<String> {
    let builds: Vec<&AzEvaluation> =
        evaluations.iter().filter(|item| item.configuration.kind.id == POLICY_BUILD).collect();
    if builds.is_empty() {
        return None;
    }
    let status = if builds.iter().any(|item| matches!(item.status.as_str(), "rejected" | "broken")) {
        "failed"
    } else if builds.iter().any(|item| matches!(item.status.as_str(), "queued" | "running")) {
        "running"
    } else {
        "success"
    };
    Some(status.to_owned())
}

fn state_of(status: &str) -> &'static str {
    match status {
        "completed" => "merged",
        "abandoned" => "closed",
        _ => "opened",
    }
}

async fn pull(target: &Target, number: i32) -> AppResult<AzPull> {
    target.get(&target.pull_path(number), "").await
}

/// A pull request in the shape of a GitLab merge request.
pub async fn pull_detail(
    target: &Target,
    instance_id: i32,
    number: i32,
) -> AppResult<MergeRequestDetail> {
    let pull = pull(target, number).await?;
    let (iterations, threads, evaluations) = tokio::join!(
        iterations(target, number),
        threads(target, number),
        evaluations(target, &pull.repository.project.id, number)
    );
    // Only the pull request has to load. A secondary call that fails leaves a warning and a default.
    let mut warnings = Vec::new();
    let iterations = iterations.unwrap_or_else(|error| {
        warnings.push(format!("Pushes: {error}"));
        Vec::new()
    });
    let evaluations = evaluations.unwrap_or_else(|error| {
        warnings.push(format!("Policies: {error}"));
        Vec::new()
    });
    let threads = threads.map_err(|error| warnings.push(format!("Threads: {error}"))).ok();
    let latest = iterations.into_iter().last();
    let head_sha = commit_of(&pull.last_merge_source_commit);
    let head_sha = if head_sha.is_empty() {
        latest.as_ref().map(|item| commit_of(&item.source_ref_commit)).unwrap_or_default()
    } else {
        head_sha
    };
    let row = row_of(&target.org_url, instance_id, &pull, "", &target.user_id);
    let open = pull.status == "active";
    let completion = pull.completion_options.clone().unwrap_or_default();
    let approvals = approval_state(&pull.reviewers, &evaluations, &target.user_id, open);
    Ok(MergeRequestDetail {
        row,
        auto_merge: pull.auto_complete_set_by.as_ref().is_some_and(|who| {
            !who.id.is_empty() && who.id != EMPTY_GUID
        }),
        files_changed: None,
        lines_added: None,
        lines_removed: None,
        description: pull.description.clone().unwrap_or_default(),
        state: state_of(&pull.status).to_owned(),
        labels: pull.labels.iter().map(|label| label.name.clone()).collect(),
        reviewers: pull
            .reviewers
            .iter()
            .filter(|item| !item.is_container)
            .map(|item| person(&item.who))
            .collect(),
        assignees: Vec::new(),
        head_sha,
        merge_status: merge_state(&pull, &evaluations),
        // The merge base is the old side of every file diff.
        base_sha: latest.as_ref().map(|item| commit_of(&item.common_ref_commit)).unwrap_or_default(),
        start_sha: latest.as_ref().map(|item| commit_of(&item.target_ref_commit)).unwrap_or_else(|| {
            commit_of(&pull.last_merge_target_commit)
        }),
        created_at: pull.creation_date.clone(),
        pipeline_status: pipeline_status(&evaluations),
        milestone: None,
        squash: completion.merge_strategy.as_deref() == Some("squash"),
        blocking_discussions_resolved: threads.map(|list| threads_resolved(&list)).unwrap_or(true),
        warnings,
        remove_source_branch: completion.delete_source_branch,
        merge_error: pull.merge_failure_message.clone().filter(|text| !text.is_empty()),
        reviewer_votes: reviewer_votes(&pull.reviewers),
        approvals: Some(approvals),
    })
}

/// The pushes to a pull request, newest first. Azure calls them iterations.
pub async fn pull_versions(target: &Target, number: i32) -> AppResult<Vec<MrVersion>> {
    let mut list = iterations(target, number).await?;
    list.reverse();
    Ok(list
        .into_iter()
        .map(|item| MrVersion {
            id: item.id,
            head_sha: commit_of(&item.source_ref_commit),
            base_sha: commit_of(&item.common_ref_commit),
            start_sha: commit_of(&item.target_ref_commit),
            created_at: item.created_date,
        })
        .collect())
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzCommit {
    commit_id: String,
    #[serde(default)]
    comment: Option<String>,
    #[serde(default)]
    author: Option<AzCommitAuthor>,
    #[serde(default)]
    committer: Option<AzCommitAuthor>,
    #[serde(default)]
    parents: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct AzCommitAuthor {
    #[serde(default)]
    name: String,
    #[serde(default)]
    date: String,
}

/// The commits of a pull request, the first one made first.
pub async fn pull_commits(target: &Target, number: i32) -> AppResult<Vec<MrCommit>> {
    let list: List<AzCommit> = target
        .get(&format!("{}/commits", target.pull_path(number)), "$top=250")
        .await?;
    let mut commits: Vec<MrCommit> = list
        .value
        .into_iter()
        .map(|item| MrCommit {
            short_sha: item.commit_id.chars().take(6).collect(),
            title: item.comment.unwrap_or_default().lines().next().unwrap_or_default().to_owned(),
            author_name: item.author.as_ref().map(|who| who.name.clone()).unwrap_or_default(),
            committed_at: item.committer.or(item.author).map(|who| who.date).unwrap_or_default(),
            // The list does not always carry parents. Without one, the commit's own patch asks.
            parent_sha: item.parents.into_iter().next().unwrap_or_default(),
            sha: item.commit_id,
        })
        .collect();
    // Azure lists the newest first.
    commits.reverse();
    Ok(commits)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct AzChangeList {
    #[serde(alias = "changes")]
    change_entries: Vec<AzChange>,
    next_skip: i32,
}

impl Default for AzChangeList {
    fn default() -> Self {
        Self { change_entries: Vec::new(), next_skip: 0 }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzChange {
    #[serde(default)]
    change_type: String,
    #[serde(default)]
    item: Option<AzItem>,
    #[serde(default)]
    original_path: Option<String>,
    #[serde(default)]
    source_server_item: Option<String>,
    #[serde(default)]
    change_tracking_id: Option<i32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzItem {
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    is_folder: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FileState {
    Added,
    Deleted,
    Renamed,
    Modified,
}

/// One file of a patch, with the text on both sides already read.
struct FileChange {
    old_path: String,
    new_path: String,
    state: FileState,
    old: Option<Vec<u8>>,
    new: Option<Vec<u8>>,
}

/// What a change is, and the path on each side. Folders and the old half of a rename give `None`.
fn classify(change: &AzChange) -> Option<(FileState, String, String)> {
    let item = change.item.as_ref()?;
    if item.is_folder {
        return None;
    }
    let path = plain_path(item.path.as_deref()?);
    let kinds: Vec<&str> = change.change_type.split(',').map(str::trim).collect();
    // The old path of a rename is listed once more as a deletion. The rename entry covers it.
    if kinds.contains(&"sourceRename") {
        return None;
    }
    let state = if kinds.contains(&"delete") {
        FileState::Deleted
    } else if kinds.contains(&"add") || kinds.contains(&"undelete") {
        FileState::Added
    } else if kinds.contains(&"rename") {
        FileState::Renamed
    } else {
        FileState::Modified
    };
    let old = change
        .original_path
        .as_deref()
        .or(change.source_server_item.as_deref())
        .map_or_else(|| path.clone(), plain_path);
    Some((state, old, path))
}

fn is_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8000).any(|byte| *byte == 0)
}

/// Files with their text on both sides as one git patch, the same shape the local views read.
fn build_patch(files: &[FileChange]) -> String {
    use similar::TextDiff;
    let mut patch = String::new();
    for file in files {
        let (old, new) = (&file.old_path, &file.new_path);
        patch.push_str(&format!("diff --git a/{old} b/{new}\n"));
        match file.state {
            FileState::Added => patch.push_str("new file mode 100644\n"),
            FileState::Deleted => patch.push_str("deleted file mode 100644\n"),
            FileState::Renamed => patch.push_str(&format!("rename from {old}\nrename to {new}\n")),
            FileState::Modified => {}
        }
        let before = file.old.as_deref().unwrap_or_default();
        let after = file.new.as_deref().unwrap_or_default();
        let from = if file.state == FileState::Added { "/dev/null".to_owned() } else { format!("a/{old}") };
        let to = if file.state == FileState::Deleted { "/dev/null".to_owned() } else { format!("b/{new}") };
        if is_binary(before) || is_binary(after) || before.len().max(after.len()) > MAX_DIFF_BYTES {
            patch.push_str(&format!("Binary files {from} and {to} differ\n"));
            continue;
        }
        if before == after {
            // A rename with no edit, or an empty new file, has a header and no hunks.
            continue;
        }
        let hunks = TextDiff::from_lines(
            String::from_utf8_lossy(before).as_ref(),
            String::from_utf8_lossy(after).as_ref(),
        )
        .unified_diff()
        .context_radius(3)
        .to_string();
        patch.push_str(&format!("--- {from}\n+++ {to}\n{hunks}"));
    }
    patch
}

/// The bytes of a file at a commit, or `None` when it is not there.
async fn file_content(target: &Target, commit: &str, path: &str) -> AppResult<Option<Vec<u8>>> {
    let query = format!(
        "path={}&versionDescriptor.version={}&versionDescriptor.versionType=commit&$format=octetStream&resolveLfs=true",
        segment(&format!("/{}", path.trim_start_matches('/'))),
        segment(commit)
    );
    let url = azure::api(&format!("{}/items", target.repo_path()), &query);
    match azure::get_bytes(&target.org_url, &target.token, &url).await {
        Ok(bytes) => Ok(Some(bytes)),
        Err(AppError::NotFound(_)) => Ok(None),
        Err(error) => Err(error),
    }
}

/// Read both sides of every change and build the patch. `base` is empty for a root commit.
async fn patch_of(
    target: &Target,
    changes: Vec<AzChange>,
    base: Option<&str>,
    head: &str,
) -> AppResult<String> {
    use futures_util::StreamExt;
    let wanted: Vec<(FileState, String, String)> = changes.iter().filter_map(classify).collect();
    let files: Vec<AppResult<FileChange>> = futures_util::stream::iter(wanted)
        .map(|(state, old_path, new_path)| async move {
            let old = match (state, base) {
                (FileState::Added, _) | (_, None) => None,
                (_, Some(base)) => file_content(target, base, &old_path).await?,
            };
            let new = match state {
                FileState::Deleted => None,
                _ => file_content(target, head, &new_path).await?,
            };
            Ok(FileChange { old_path, new_path, state, old, new })
        })
        .buffered(8)
        .collect()
        .await;
    let files: Vec<FileChange> = files.into_iter().collect::<AppResult<_>>()?;
    Ok(build_patch(&files))
}

/// Every change of an iteration against the merge base, a page at a time.
async fn iteration_changes(target: &Target, number: i32, iteration: i32) -> AppResult<Vec<AzChange>> {
    let path = format!("{}/iterations/{iteration}/changes", target.pull_path(number));
    let mut found = Vec::new();
    let mut skip = 0;
    for _ in 0..10 {
        let list: AzChangeList = target.get(&path, &format!("$top=1000&$skip={skip}&$compareTo=0")).await?;
        let count = list.change_entries.len();
        found.extend(list.change_entries);
        if list.next_skip <= skip || count == 0 {
            break;
        }
        skip = list.next_skip;
    }
    Ok(found)
}

/// The changes of a pull request as one git patch: the merge base against the newest push. The
/// head commit the patch was built from comes with it, as the cache is keyed by that commit.
pub async fn pull_patch(target: &Target, number: i32) -> AppResult<(String, String)> {
    let Some(latest) = iterations(target, number).await?.into_iter().last() else {
        return Ok((String::new(), String::new()));
    };
    let changes = iteration_changes(target, number, latest.id).await?;
    let base = commit_of(&latest.common_ref_commit);
    let head = commit_of(&latest.source_ref_commit);
    let patch = patch_of(target, changes, (!base.is_empty()).then_some(base.as_str()), &head).await?;
    Ok((patch, head))
}

/// What changed from one commit to another.
pub async fn range_patch(target: &Target, from: &str, to: &str) -> AppResult<String> {
    let query = format!(
        "baseVersion={}&baseVersionType=commit&targetVersion={}&targetVersionType=commit&$top=2000",
        segment(from),
        segment(to)
    );
    let list: AzChangeList = target.get(&format!("{}/diffs/commits", target.repo_path()), &query).await?;
    patch_of(target, list.change_entries, Some(from), to).await
}

/// What one commit changed, against its first parent.
pub async fn commit_patch(target: &Target, sha: &str) -> AppResult<String> {
    let commit: AzCommit = target
        .get(&format!("{}/commits/{}", target.repo_path(), segment(sha)), "")
        .await?;
    let list: AzChangeList = target
        .get(&format!("{}/commits/{}/changes", target.repo_path(), segment(sha)), "")
        .await?;
    patch_of(target, list.change_entries, commit.parents.first().map(String::as_str), sha).await
}

/// A file at one commit, as text. Missing and binary files give `None`.
pub async fn file_text(target: &Target, git_ref: &str, path: &str) -> AppResult<Option<String>> {
    Ok(file_content(target, git_ref, path)
        .await?
        .filter(|bytes| !is_binary(bytes))
        .map(|bytes| String::from_utf8_lossy(&bytes).into_owned()))
}

/// A file at one commit as bytes, for pictures.
pub async fn file_bytes(target: &Target, git_ref: &str, path: &str) -> Option<Vec<u8>> {
    file_content(target, git_ref, path).await.ok().flatten()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzStatus {
    #[serde(default)]
    id: i32,
    #[serde(default)]
    state: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    context: Option<AzStatusContext>,
    #[serde(default)]
    target_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct AzStatusContext {
    #[serde(default)]
    name: String,
    #[serde(default)]
    genre: Option<String>,
}

fn job_status(status: &str) -> &'static str {
    match status {
        "approved" | "succeeded" => "success",
        "rejected" | "broken" | "failed" | "error" => "failed",
        "running" => "running",
        "queued" | "pending" => "pending",
        _ => "skipped",
    }
}

fn evaluation_job(target: &Target, item: &AzEvaluation) -> PipelineJob {
    let settings = &item.configuration.settings;
    let name = settings
        .get("displayName")
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
        .or_else(|| Some(item.configuration.kind.display_name.clone()).filter(|text| !text.is_empty()))
        .unwrap_or_else(|| "Policy".to_owned());
    let build_id = item
        .context
        .as_ref()
        .and_then(|context| context.get("buildId"))
        .and_then(Value::as_i64);
    let stage = match item.configuration.kind.id.as_str() {
        POLICY_BUILD => "Build validation",
        POLICY_MIN_REVIEWERS | POLICY_REQUIRED_REVIEWERS => "Reviewers",
        _ => "Policies",
    };
    let seconds = || -> Option<f64> {
        let start = epoch_secs(item.started_date.as_deref()?)?;
        let end = epoch_secs(item.completed_date.as_deref()?)?;
        Some((end - start).max(0) as f64)
    };
    PipelineJob {
        id: azure::key(&item.evaluation_id),
        name,
        stage: stage.to_owned(),
        status: job_status(&item.status).to_owned(),
        duration_secs: seconds(),
        web_url: build_id
            .map(|id| format!("{}/{}/_build/results?buildId={id}", target.org_url, segment(&target.project)))
            .unwrap_or_default(),
    }
}

fn status_job(item: &AzStatus) -> PipelineJob {
    let context = item.context.as_ref();
    let name = context.map(|context| context.name.clone()).filter(|text| !text.is_empty());
    PipelineJob {
        id: azure::key(&format!("status:{}", item.id)),
        name: name
            .or_else(|| item.description.clone())
            .unwrap_or_else(|| "Status".to_owned()),
        stage: context
            .and_then(|context| context.genre.clone())
            .filter(|text| !text.is_empty())
            .unwrap_or_else(|| "Statuses".to_owned()),
        status: job_status(&item.state).to_owned(),
        duration_secs: None,
        web_url: item.target_url.clone().unwrap_or_default(),
    }
}

fn overall_status(jobs: &[PipelineJob]) -> &'static str {
    if jobs.iter().any(|job| job.status == "failed") {
        "failed"
    } else if jobs.iter().any(|job| job.status == "running" || job.status == "pending") {
        "running"
    } else {
        "success"
    }
}

/// The policies and statuses of a pull request, shaped like a GitLab pipeline. Each kind of policy
/// is a stage and each policy a job.
pub async fn pull_checks(target: &Target, number: i32) -> AppResult<Option<PipelineInfo>> {
    let pull = pull(target, number).await?;
    let statuses_path = format!("{}/statuses", target.pull_path(number));
    let (evaluations, statuses) = tokio::join!(
        evaluations(target, &pull.repository.project.id, number),
        target.get::<List<AzStatus>>(&statuses_path, "")
    );
    let mut jobs: Vec<PipelineJob> = evaluations?
        .iter()
        .filter(|item| item.status != "notApplicable")
        .map(|item| evaluation_job(target, item))
        .collect();
    jobs.extend(statuses.map(|list| list.value).unwrap_or_default().iter().map(status_job));
    if jobs.is_empty() {
        return Ok(None);
    }
    Ok(Some(PipelineInfo {
        id: number,
        status: overall_status(&jobs).to_owned(),
        web_url: target.web_url(number),
        jobs,
    }))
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

/// The context of a thread on a line, in the form Azure reads. The line sits on the new side
/// unless only an old line was given.
fn line_context(position: &CommentPosition) -> AppResult<Value> {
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
    let point = json!({ "line": line, "offset": 1 });
    let mut context = json!({ "filePath": format!("/{}", path.trim_start_matches('/')) });
    context[format!("{side}FileStart")] = point.clone();
    context[format!("{side}FileEnd")] = point;
    Ok(context)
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

/// A comment on a line of the diff.
pub async fn post_diff_comment(
    target: &Target,
    number: i32,
    body: &str,
    position: &CommentPosition,
) -> AppResult<()> {
    let context = line_context(position)?;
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

/// Mark a thread done, or open it again.
pub async fn resolve_thread(
    target: &Target,
    number: i32,
    thread_id: &str,
    resolved: bool,
) -> AppResult<()> {
    let id: i32 = thread_id
        .parse()
        .map_err(|_| AppError::InvalidInput("That thread id is not valid.".to_owned()))?;
    let payload = json!({ "status": if resolved { "fixed" } else { "active" } });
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

/// What a reviewer can decide in Azure DevOps, with the number the service stores.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Vote {
    Approved,
    ApprovedWithSuggestions,
    NoVote,
    WaitingForAuthor,
    Rejected,
}

impl Vote {
    pub fn value(self) -> i32 {
        match self {
            Self::Approved => 10,
            Self::ApprovedWithSuggestions => 5,
            Self::NoVote => 0,
            Self::WaitingForAuthor => -5,
            Self::Rejected => -10,
        }
    }

}

/// Set the user's vote. This also adds the user as a reviewer when they were not one.
pub async fn vote(target: &Target, number: i32, vote: Vote) -> AppResult<()> {
    let path = format!("{}/reviewers/{}", target.pull_path(number), segment(&target.user_id));
    target
        .write(Method::PUT, &path, Some(&json!({ "vote": vote.value() })))
        .await
        .map(|_| ())
}

/// How a completed pull request joins the target branch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MergeStrategy {
    NoFastForward,
    Squash,
    Rebase,
    RebaseMerge,
}

impl MergeStrategy {
    fn name(self) -> &'static str {
        match self {
            Self::NoFastForward => "noFastForward",
            Self::Squash => "squash",
            Self::Rebase => "rebase",
            Self::RebaseMerge => "rebaseMerge",
        }
    }

    /// The strategy the merge box asked for. A rebase wins over squash, as the box offers one.
    pub fn from_options(squash: bool, rebase: Option<RebaseMode>) -> Self {
        match (rebase, squash) {
            (Some(RebaseMode::FastForward), _) => Self::Rebase,
            (Some(RebaseMode::Merge), _) => Self::RebaseMerge,
            (None, true) => Self::Squash,
            (None, false) => Self::NoFastForward,
        }
    }
}

fn completion_options(strategy: MergeStrategy, delete_source: bool, message: Option<&str>) -> Value {
    let mut options =
        json!({ "mergeStrategy": strategy.name(), "deleteSourceBranch": delete_source });
    if let Some(message) = message {
        options["mergeCommitMessage"] = message.into();
    }
    options
}

/// Complete a pull request. `sha` is the head the user looked at, so a push in between is
/// refused. Azure finishes the merge in the background, so the pull request may stay active for
/// a moment.
pub async fn complete(
    target: &Target,
    number: i32,
    sha: &str,
    strategy: MergeStrategy,
    delete_source: bool,
    message: Option<&str>,
) -> AppResult<()> {
    let mut payload = json!({
        "status": "completed",
        "completionOptions": completion_options(strategy, delete_source, message),
    });
    if !sha.is_empty() {
        payload["lastMergeSourceCommit"] = json!({ "commitId": sha });
    }
    target.write(Method::PATCH, &target.pull_path(number), Some(&payload)).await.map(|_| ())
}

/// Complete the pull request when its policies pass, or take that back.
pub async fn set_auto_complete(
    target: &Target,
    number: i32,
    on: bool,
    strategy: MergeStrategy,
    delete_source: bool,
    message: Option<&str>,
) -> AppResult<()> {
    let who = if on { target.user_id.as_str() } else { EMPTY_GUID };
    let mut payload = json!({ "autoCompleteSetBy": { "id": who } });
    if on {
        payload["completionOptions"] = completion_options(strategy, delete_source, message);
    }
    target.write(Method::PATCH, &target.pull_path(number), Some(&payload)).await.map(|_| ())
}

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

/// The pull request with this number in the organisation, found with no project or repository.
/// The answer says where it lives, so the row can be saved and opened later.
pub async fn pull_by_number(
    org_url: &str,
    token: &str,
    instance_id: i32,
    me: &str,
    number: i32,
) -> AppResult<MergeRequestRow> {
    let path = format!("_apis/git/pullrequests/{number}");
    let pull: AzPull = azure::get(org_url, token, &azure::api(&path, "")).await?;
    Ok(row_of(org_url, instance_id, &pull, "", me))
}

/// How many comments people wrote in these threads. System lines and deleted ones do not count.
fn comment_count(threads: &[AzThread]) -> i32 {
    threads
        .iter()
        .filter(|thread| !thread.is_deleted)
        .flat_map(|thread| &thread.comments)
        .filter(|comment| !comment.is_deleted && !is_system(comment))
        .count() as i32
}

/// The number of comments on a pull request. It reads every thread, so a list asks for few.
pub async fn count_comments(target: &Target, number: i32) -> AppResult<i32> {
    Ok(comment_count(&threads(target, number).await?))
}

/// Who wrote the newest comment: their id and their name. `None` when there is none.
fn newest_author(threads: &[AzThread]) -> Option<&AzIdentity> {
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

/// How many threads a refresh may read to count comments. One request each, so the number is small.
pub const COUNTS_PER_SYNC: usize = 15;

/// A pull request of the inbox that may need its comments counted.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CountJob {
    /// The head commit is not the one saved last time.
    pub changed: bool,
    /// Unix seconds of the last count, or `None` when it was never counted.
    pub counted_at: Option<i64>,
}

/// Which pull requests to count in this refresh, as positions in `jobs`. Changed ones go first,
/// then the ones counted longest ago, and the ones never counted before those. A busy inbox is
/// worked through over several refreshes, as the oldest count goes first each time.
pub fn pick_counts(jobs: &[CountJob], cap: usize) -> Vec<usize> {
    let mut order: Vec<usize> = (0..jobs.len()).collect();
    order.sort_by_key(|&index| (!jobs[index].changed, jobs[index].counted_at.unwrap_or(i64::MIN), index));
    order.truncate(cap);
    order
}

/// Where the last count of one pull request is saved, in the cache of the host.
pub fn count_key(project_id: i32, iid: i32) -> String {
    format!("threads:{project_id}:{iid}")
}

/// The cache owner of the counts of one host. It sits apart from the merge request caches.
pub fn count_owner(instance_id: i32) -> i32 {
    -1_000_000 - instance_id
}

pub fn encode_count(count: i32, counted_at: i64) -> String {
    format!("{count}:{counted_at}")
}

/// The count and the time it was made, from a saved value.
pub fn decode_count(text: &str) -> Option<(i32, i64)> {
    let (count, at) = text.split_once(':')?;
    Some((count.parse().ok()?, at.parse().ok()?))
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

/// Ask a reviewer to look again: their vote goes back to none, and they stay on the list.
pub async fn reset_vote(target: &Target, number: i32, username: &str) -> AppResult<()> {
    let pull = pull(target, number).await?;
    let found = pull.reviewers.iter().find(|item| {
        !item.is_container
            && (item.who.unique_name.eq_ignore_ascii_case(username)
                || item.who.display_name.eq_ignore_ascii_case(username))
    });
    let Some(reviewer) = found else {
        return Err(AppError::NotFound("that reviewer".to_owned()));
    };
    let path = format!("{}/reviewers/{}", target.pull_path(number), segment(&reviewer.who.id));
    target
        .write(Method::PUT, &path, Some(&json!({ "vote": Vote::NoVote.value() })))
        .await
        .map(|_| ())
}

// ---- reviewers and labels ----

/// One write to a pull request, as data. The builders make it, so a test can check it.
#[derive(Debug, PartialEq)]
pub struct Call {
    pub method: Method,
    /// Relative to the pull request, such as `reviewers/{id}`.
    pub path: String,
    pub body: Option<Value>,
}

/// Add a reviewer, or change a reviewer. A new reviewer starts with no vote. `vote` is kept when
/// only the required mark changes, so that does not wipe an approval.
pub fn reviewer_put(id: &str, vote: i32, required: bool) -> Call {
    Call {
        method: Method::PUT,
        path: format!("reviewers/{}", segment(id)),
        body: Some(json!({ "vote": vote, "isRequired": required })),
    }
}

/// Take a reviewer off the pull request.
pub fn reviewer_delete(id: &str) -> Call {
    Call { method: Method::DELETE, path: format!("reviewers/{}", segment(id)), body: None }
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

/// The reviewer that `who` names: an identity id, a sign-in name or a display name.
fn find_reviewer<'a>(reviewers: &'a [AzReviewer], who: &str) -> Option<&'a AzReviewer> {
    reviewers.iter().find(|item| {
        item.who.id.eq_ignore_ascii_case(who)
            || item.who.unique_name.eq_ignore_ascii_case(who)
            || (!item.is_container && item.who.display_name.eq_ignore_ascii_case(who))
    })
}

impl Target {
    async fn run(&self, number: i32, call: Call) -> AppResult<()> {
        let path = format!("{}/{}", self.pull_path(number), call.path);
        self.write(call.method, &path, call.body.as_ref()).await.map(|_| ())
    }
}

/// Ask a person to review. `id` is the identity id the people search gives. Azure adds the person
/// with no vote, so they show as waiting.
pub async fn add_reviewer(target: &Target, number: i32, id: &str, required: bool) -> AppResult<()> {
    target.run(number, reviewer_put(id, 0, required)).await
}

/// Take a reviewer off. `who` is what the page knows: the sign-in name or the identity id.
pub async fn remove_reviewer(target: &Target, number: i32, who: &str) -> AppResult<()> {
    let current = pull(target, number).await?;
    let found = find_reviewer(&current.reviewers, who)
        .ok_or_else(|| AppError::NotFound("that reviewer".to_owned()))?;
    target.run(number, reviewer_delete(&found.who.id)).await
}

/// Mark a reviewer as required or optional. Their vote stays as it is.
pub async fn set_required(target: &Target, number: i32, who: &str, required: bool) -> AppResult<()> {
    let current = pull(target, number).await?;
    let found = find_reviewer(&current.reviewers, who)
        .ok_or_else(|| AppError::NotFound("that reviewer".to_owned()))?;
    target.run(number, reviewer_put(&found.who.id, found.vote, required)).await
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

// ---- search for linking ----

/// Find pull requests of the organisation for the picker that links one to a work item. A number or
/// an address asks for that one pull request. Words filter the newest hundred, since Azure has no
/// title search. Nothing here runs unless the user asks for it.
pub async fn search_pulls(
    org_url: &str,
    token: &str,
    instance_id: i32,
    query: &PullQuery,
) -> AppResult<Vec<MergeRequestRow>> {
    match query {
        PullQuery::Number(number) => {
            let path = azure::api(&format!("_apis/git/pullrequests/{number}"), "");
            match azure::get::<AzPull>(org_url, token, &path).await {
                Ok(pull) => Ok(vec![row_of(org_url, instance_id, &pull, "", "")]),
                Err(AppError::NotFound(_)) => Ok(Vec::new()),
                Err(error) => Err(error),
            }
        }
        PullQuery::Words(words) => {
            let pulls = list_pulls(org_url, token, "all", "searchCriteria.includeLinks=false", 100).await?;
            let rows = pulls.iter().map(|pull| row_of(org_url, instance_id, pull, "", "")).collect();
            Ok(filter_rows(rows, words))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn position_in(context: &str) -> NotePosition {
        let context: AzThreadContext = serde_json::from_str(context).unwrap();
        position_of(&context).unwrap()
    }

    #[test]
    fn a_single_line_thread_covers_one_line() {
        // The web page ends a one-line selection in a later column of the same line.
        let position = position_in(
            r#"{ "filePath": "/src/a.ts", "rightFileStart": { "line": 12, "offset": 1 }, "rightFileEnd": { "line": 12, "offset": 40 } }"#,
        );
        assert_eq!((position.new_line, position.old_line, position.start_line), (Some(12), None, None));
    }

    #[test]
    fn a_thread_with_no_end_covers_one_line() {
        let position = position_in(r#"{ "filePath": "/a", "rightFileStart": { "line": 3, "offset": 1 } }"#);
        assert_eq!((position.new_line, position.start_line), (Some(3), None));
    }

    #[test]
    fn a_whole_line_selection_ending_in_column_one_stops_before_that_line() {
        // One whole line: start 12:1 and end 13:1.
        let one = position_in(
            r#"{ "filePath": "/a", "rightFileStart": { "line": 12, "offset": 1 }, "rightFileEnd": { "line": 13, "offset": 1 } }"#,
        );
        assert_eq!((one.new_line, one.start_line), (Some(12), None));
        // Three whole lines: start 10:1 and end 13:1.
        let three = position_in(
            r#"{ "filePath": "/a", "rightFileStart": { "line": 10, "offset": 1 }, "rightFileEnd": { "line": 13, "offset": 1 } }"#,
        );
        assert_eq!((three.new_line, three.start_line), (Some(12), Some(10)));
    }

    #[test]
    fn a_multi_line_thread_covers_its_range() {
        let position = position_in(
            r#"{ "filePath": "/a", "rightFileStart": { "line": 10, "offset": 5 }, "rightFileEnd": { "line": 13, "offset": 9 } }"#,
        );
        assert_eq!((position.new_line, position.start_line), (Some(13), Some(10)));
    }

    #[test]
    fn an_old_side_thread_keeps_its_side() {
        let position = position_in(
            r#"{ "filePath": "/a", "leftFileStart": { "line": 4, "offset": 1 }, "leftFileEnd": { "line": 6, "offset": 3 } }"#,
        );
        assert_eq!((position.old_line, position.new_line, position.start_line), (Some(6), None, Some(4)));
    }

    const ME: &str = "11111111-1111-1111-1111-111111111111";

    fn pull_from(json: &str) -> AzPull {
        serde_json::from_str(json).expect("fixture parses")
    }

    const PULL: &str = r#"{
        "pullRequestId": 42,
        "status": "active",
        "title": "Add retry",
        "description": "Adds a retry.",
        "creationDate": "2026-11-20T10:00:00.1234567Z",
        "sourceRefName": "refs/heads/feat/retry",
        "targetRefName": "refs/heads/main",
        "mergeStatus": "succeeded",
        "isDraft": false,
        "createdBy": { "id": "22222222-2222-2222-2222-222222222222", "displayName": "Ada", "uniqueName": "ada@contoso.com", "imageUrl": "https://dev.azure.com/contoso/_apis/GraphProfile/MemberAvatars/aad.x" },
        "reviewers": [
            { "id": "11111111-1111-1111-1111-111111111111", "displayName": "Me", "uniqueName": "me@contoso.com", "vote": 5 },
            { "id": "33333333-3333-3333-3333-333333333333", "displayName": "Bo", "uniqueName": "bo@contoso.com", "vote": -5 },
            { "id": "44444444-4444-4444-4444-444444444444", "displayName": "Team", "uniqueName": "vstfs:///x", "vote": 0, "isContainer": true }
        ],
        "repository": { "id": "r1", "name": "web app", "project": { "id": "p1", "name": "Shop Front" } },
        "lastMergeSourceCommit": { "commitId": "abc123" },
        "lastMergeTargetCommit": { "commitId": "def456" }
    }"#;

    #[test]
    fn maps_votes_to_the_numbers_azure_stores() {
        assert_eq!(Vote::Approved.value(), 10);
        assert_eq!(Vote::ApprovedWithSuggestions.value(), 5);
        assert_eq!(Vote::NoVote.value(), 0);
        assert_eq!(Vote::WaitingForAuthor.value(), -5);
        assert_eq!(Vote::Rejected.value(), -10);
        assert!(approves(Vote::ApprovedWithSuggestions.value()));
        assert!(!approves(Vote::WaitingForAuthor.value()));
    }

    #[test]
    fn maps_a_pull_request_to_an_inbox_row() {
        let row = row_of("https://dev.azure.com/contoso", 7, &pull_from(PULL), "review", ME);
        assert_eq!(row.iid, 42);
        assert_eq!(row.project_path, "Shop Front/web app");
        assert_eq!(row.project_id, azure::key("Shop Front/web app"));
        assert_eq!(row.source_branch, "feat/retry");
        assert_eq!(row.target_branch, "main");
        assert_eq!(row.head_sha, "abc123");
        assert_eq!(row.updated_at, "2026-11-20T10:00:00.1234567Z");
        assert_eq!(
            row.web_url,
            "https://dev.azure.com/contoso/Shop%20Front/_git/web%20app/pullrequest/42"
        );
        // The user voted, so the review has started.
        assert!(row.reviewing);
        assert!(!row.has_conflicts);
        assert_eq!(row.author.username, "ada@contoso.com");
    }

    #[test]
    fn a_pull_request_of_the_user_is_not_a_started_review() {
        let row = row_of("https://dev.azure.com/contoso", 7, &pull_from(PULL), "mine", ME);
        assert!(!row.reviewing);
    }

    #[test]
    fn counts_approvals_and_blockers() {
        let pull = pull_from(PULL);
        let evaluations: Vec<AzEvaluation> = serde_json::from_str(&format!(
            r#"[{{
                "evaluationId": "e1", "status": "rejected",
                "configuration": {{ "isBlocking": true, "type": {{ "id": "{POLICY_MIN_REVIEWERS}", "displayName": "Minimum number of reviewers" }}, "settings": {{ "minimumApproverCount": 2 }} }}
            }}]"#
        ))
        .unwrap();
        let state = approval_state(&pull.reviewers, &evaluations, ME, true);
        assert_eq!(state.approvals_required, 2);
        assert_eq!(state.approvals_left, 1);
        assert_eq!(state.approved_by.len(), 1);
        assert!(state.user_has_approved);
        // Bo waits for the author, so the request is not approved.
        assert!(!state.approved);
        assert_eq!(state.rules.len(), 1);
        assert_eq!(merge_state(&pull, &evaluations), "not_approved");
    }

    #[test]
    fn names_the_merge_state() {
        let mut pull = pull_from(PULL);
        assert_eq!(merge_state(&pull, &[]), "mergeable");
        pull.merge_status = Some("conflicts".to_owned());
        assert_eq!(merge_state(&pull, &[]), "conflict");
        pull.merge_status = Some("queued".to_owned());
        assert_eq!(merge_state(&pull, &[]), "checking");
        pull.merge_status = Some("succeeded".to_owned());
        pull.is_draft = true;
        assert_eq!(merge_state(&pull, &[]), "draft_status");
    }

    #[test]
    fn a_running_build_policy_is_a_running_job() {
        let target = Target {
            org_url: "https://dev.azure.com/contoso".to_owned(),
            token: String::new(),
            user_id: ME.to_owned(),
            project: "Shop Front".to_owned(),
            repo: "web app".to_owned(),
        };
        let evaluations: Vec<AzEvaluation> = serde_json::from_str(&format!(
            r#"[{{
                "evaluationId": "e2", "status": "running",
                "startedDate": "2026-11-20T10:00:00.5Z",
                "configuration": {{ "isBlocking": true, "type": {{ "id": "{POLICY_BUILD}", "displayName": "Build" }}, "settings": {{ "displayName": "CI" }} }},
                "context": {{ "buildId": 99 }}
            }}]"#
        ))
        .unwrap();
        let job = evaluation_job(&target, &evaluations[0]);
        assert_eq!(job.name, "CI");
        assert_eq!(job.stage, "Build validation");
        assert_eq!(job.status, "running");
        assert_eq!(job.web_url, "https://dev.azure.com/contoso/Shop%20Front/_build/results?buildId=99");
        assert_eq!(pipeline_status(&evaluations).as_deref(), Some("running"));
        assert_eq!(overall_status(&[job]), "running");
    }

    #[test]
    fn maps_threads_to_discussions() {
        let thread: AzThread = serde_json::from_str(
            r#"{
                "id": 3, "status": "active",
                "threadContext": { "filePath": "/src/a.ts", "rightFileStart": { "line": 12, "offset": 1 }, "rightFileEnd": { "line": 12, "offset": 5 } },
                "comments": [
                    { "id": 1, "author": { "id": "22222222-2222-2222-2222-222222222222", "displayName": "Ada" }, "content": "Why?", "publishedDate": "2026-11-21T09:00:00Z", "commentType": "text" },
                    { "id": 2, "author": { "displayName": "Bo" }, "content": "gone", "publishedDate": "2026-11-21T09:05:00Z", "commentType": "text", "isDeleted": true }
                ]
            }"#,
        )
        .unwrap();
        let discussion = discussion_of(&thread).unwrap();
        assert_eq!(discussion.id, "3");
        assert_eq!(discussion.notes.len(), 1);
        assert!(discussion.resolvable && !discussion.resolved);
        let position = discussion.notes[0].position.as_ref().unwrap();
        assert_eq!(position.new_path, "src/a.ts");
        assert_eq!(position.new_line, Some(12));
        assert!(!threads_resolved(&[thread.clone()]));
        let fixed = AzThread { status: "fixed".to_owned(), ..thread };
        assert!(discussion_of(&fixed).unwrap().resolved);
        assert!(threads_resolved(&[fixed]));
    }

    #[test]
    fn system_threads_have_nothing_to_resolve() {
        let thread: AzThread = serde_json::from_str(
            r#"{ "id": 1, "status": "unknown", "comments": [
                { "id": 1, "author": { "displayName": "Ada" }, "content": "Ada voted 10", "commentType": "system" } ] }"#,
        )
        .unwrap();
        let discussion = discussion_of(&thread).unwrap();
        assert!(discussion.notes[0].system);
        assert!(!discussion.resolvable);
        assert!(threads_resolved(&[thread]));
    }

    #[test]
    fn builds_the_context_of_a_line_comment() {
        let position = CommentPosition {
            kind: PositionKind::Line,
            old_path: "src/a.ts".to_owned(),
            new_path: "src/a.ts".to_owned(),
            old_line: None,
            new_line: Some(7),
            base_sha: String::new(),
            start_sha: String::new(),
            head_sha: String::new(),
        };
        let context = line_context(&position).unwrap();
        assert_eq!(context["filePath"], "/src/a.ts");
        assert_eq!(context["rightFileStart"]["line"], 7);
        let old_side = CommentPosition { new_line: None, old_line: Some(3), ..position };
        assert_eq!(line_context(&old_side).unwrap()["leftFileEnd"]["line"], 3);
    }

    #[test]
    fn builds_the_context_of_a_file_comment() {
        let position = CommentPosition {
            kind: PositionKind::File,
            old_path: "src/a.ts".to_owned(),
            new_path: "src/a.ts".to_owned(),
            old_line: None,
            new_line: Some(7),
            base_sha: String::new(),
            start_sha: String::new(),
            head_sha: String::new(),
        };
        let context = line_context(&position).unwrap();
        assert_eq!(context["filePath"], "/src/a.ts");
        assert!(context.get("rightFileStart").is_none() && context.get("leftFileStart").is_none());
    }

    #[test]
    fn reads_a_file_thread_as_a_position_without_lines() {
        let thread: AzThread = serde_json::from_str(
            r#"{ "id": 4, "status": "active", "threadContext": { "filePath": "/src/a.ts" },
                 "comments": [ { "id": 1, "author": { "displayName": "Ada" }, "content": "whole file" } ] }"#,
        )
        .unwrap();
        let position = discussion_of(&thread).unwrap().notes[0].position.clone().unwrap();
        assert_eq!(position.new_path, "src/a.ts");
        assert!(position.new_line.is_none() && position.old_line.is_none());
    }

    #[test]
    fn splits_the_draft_prefix() {
        assert_eq!(split_draft_title("Draft: Fix it"), ("Fix it", true));
        assert_eq!(split_draft_title("WIP - Fix it"), ("Fix it", true));
        assert_eq!(split_draft_title("Fix it"), ("Fix it", false));
        assert_eq!(split_draft_title("Drafting rules"), ("Drafting rules", false));
    }

    fn change(kind: &str, path: &str, original: Option<&str>) -> AzChange {
        serde_json::from_value(json!({
            "changeType": kind,
            "item": { "path": path },
            "originalPath": original,
        }))
        .unwrap()
    }

    #[test]
    fn reads_change_types() {
        let (state, old, new) = classify(&change("edit", "/a.ts", None)).unwrap();
        assert_eq!((state, old.as_str(), new.as_str()), (FileState::Modified, "a.ts", "a.ts"));
        assert_eq!(classify(&change("add", "/a.ts", None)).unwrap().0, FileState::Added);
        assert_eq!(classify(&change("delete", "/a.ts", None)).unwrap().0, FileState::Deleted);
        let (state, old, new) = classify(&change("edit, rename", "/b.ts", Some("/a.ts"))).unwrap();
        assert_eq!((state, old.as_str(), new.as_str()), (FileState::Renamed, "a.ts", "b.ts"));
        assert!(classify(&change("delete, sourceRename", "/a.ts", None)).is_none());
        let folder: AzChange = serde_json::from_value(
            json!({ "changeType": "add", "item": { "path": "/src", "isFolder": true } }),
        )
        .unwrap();
        assert!(classify(&folder).is_none());
    }

    fn file(state: FileState, old: &str, new: &str, before: Option<&[u8]>, after: Option<&[u8]>) -> FileChange {
        FileChange {
            old_path: old.to_owned(),
            new_path: new.to_owned(),
            state,
            old: before.map(<[u8]>::to_vec),
            new: after.map(<[u8]>::to_vec),
        }
    }

    #[test]
    fn builds_a_patch_for_a_modified_file() {
        let patch = build_patch(&[file(
            FileState::Modified,
            "a.txt",
            "a.txt",
            Some(b"one\ntwo\nthree\n"),
            Some(b"one\n2\nthree\n"),
        )]);
        assert_eq!(
            patch,
            "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1,3 +1,3 @@\n one\n-two\n+2\n three\n"
        );
    }

    #[test]
    fn builds_a_patch_for_an_added_and_a_deleted_file() {
        let added = build_patch(&[file(FileState::Added, "n.txt", "n.txt", None, Some(b"hi\n"))]);
        assert_eq!(
            added,
            "diff --git a/n.txt b/n.txt\nnew file mode 100644\n--- /dev/null\n+++ b/n.txt\n@@ -0,0 +1 @@\n+hi\n"
        );
        let deleted = build_patch(&[file(FileState::Deleted, "o.txt", "o.txt", Some(b"bye\n"), None)]);
        assert_eq!(
            deleted,
            "diff --git a/o.txt b/o.txt\ndeleted file mode 100644\n--- a/o.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\n"
        );
    }

    #[test]
    fn builds_a_patch_for_a_rename() {
        let same = build_patch(&[file(FileState::Renamed, "a.txt", "b.txt", Some(b"x\n"), Some(b"x\n"))]);
        assert_eq!(same, "diff --git a/a.txt b/b.txt\nrename from a.txt\nrename to b.txt\n");
        let edited = build_patch(&[file(FileState::Renamed, "a.txt", "b.txt", Some(b"x\n"), Some(b"y\n"))]);
        assert!(edited.contains("rename to b.txt\n--- a/a.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-x\n+y\n"));
    }

    #[test]
    fn marks_binary_files() {
        let patch = build_patch(&[file(
            FileState::Modified,
            "i.png",
            "i.png",
            Some(&[0, 1, 2]),
            Some(&[0, 1, 3]),
        )]);
        assert_eq!(patch, "diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ\n");
    }

    #[test]
    fn keeps_the_missing_newline_note() {
        let patch = build_patch(&[file(FileState::Modified, "a", "a", Some(b"x\n"), Some(b"x"))]);
        assert!(patch.contains("\\ No newline at end of file"));
    }

    #[test]
    fn reads_each_vote_as_a_kind() {
        assert_eq!(vote_kind(10), VoteKind::Approved);
        assert_eq!(vote_kind(5), VoteKind::ApprovedWithSuggestions);
        assert_eq!(vote_kind(0), VoteKind::None);
        assert_eq!(vote_kind(-5), VoteKind::Waiting);
        assert_eq!(vote_kind(-10), VoteKind::Rejected);
        assert_eq!(vote_kind(3), VoteKind::None);
    }

    #[test]
    fn lists_the_vote_of_each_person_and_leaves_out_teams() {
        let mut pull = pull_from(PULL);
        pull.reviewers[1].is_required = true;
        let votes = reviewer_votes(&pull.reviewers);
        assert_eq!(votes.len(), 2);
        assert_eq!(votes[0].vote, VoteKind::ApprovedWithSuggestions);
        assert!(!votes[0].required);
        assert_eq!(votes[1].vote, VoteKind::Waiting);
        assert!(votes[1].required);
    }

    #[test]
    fn reads_the_required_flag_from_azure() {
        let reviewer: AzReviewer = serde_json::from_str(
            r#"{ "id": "1", "displayName": "Bo", "vote": 10, "isRequired": true, "hasDeclined": false }"#,
        )
        .unwrap();
        assert!(reviewer.is_required);
    }

    #[test]
    fn picks_the_strategy_the_merge_box_asked_for() {
        assert_eq!(MergeStrategy::from_options(false, None), MergeStrategy::NoFastForward);
        assert_eq!(MergeStrategy::from_options(true, None), MergeStrategy::Squash);
        assert_eq!(
            MergeStrategy::from_options(true, Some(RebaseMode::FastForward)),
            MergeStrategy::Rebase
        );
        assert_eq!(
            MergeStrategy::from_options(false, Some(RebaseMode::Merge)),
            MergeStrategy::RebaseMerge
        );
        assert_eq!(MergeStrategy::NoFastForward.name(), "noFastForward");
        assert_eq!(MergeStrategy::Squash.name(), "squash");
        assert_eq!(MergeStrategy::Rebase.name(), "rebase");
        assert_eq!(MergeStrategy::RebaseMerge.name(), "rebaseMerge");
        assert_eq!(
            completion_options(MergeStrategy::RebaseMerge, true, None),
            json!({ "mergeStrategy": "rebaseMerge", "deleteSourceBranch": true })
        );
        assert_eq!(
            completion_options(MergeStrategy::Squash, false, Some("Fix (#1)\n\nWhy.")),
            json!({
                "mergeStrategy": "squash",
                "deleteSourceBranch": false,
                "mergeCommitMessage": "Fix (#1)\n\nWhy."
            })
        );
    }

    fn threads_fixture() -> Vec<AzThread> {
        serde_json::from_str(
            r#"[
                { "id": 1, "status": "active", "comments": [
                    { "id": 1, "author": { "id": "a", "uniqueName": "ada@x.com" }, "content": "one", "publishedDate": "2026-11-21T09:00:00Z", "commentType": "text" },
                    { "id": 2, "author": { "id": "b", "uniqueName": "bo@x.com" }, "content": "two", "publishedDate": "2026-11-21T10:00:00Z", "commentType": "text" },
                    { "id": 3, "author": { "id": "c" }, "content": "gone", "publishedDate": "2026-11-21T12:00:00Z", "commentType": "text", "isDeleted": true } ] },
                { "id": 2, "status": "unknown", "comments": [
                    { "id": 1, "author": { "id": "a" }, "content": "voted", "publishedDate": "2026-11-21T13:00:00Z", "commentType": "system" } ] },
                { "id": 3, "status": "active", "isDeleted": true, "comments": [
                    { "id": 1, "author": { "id": "a" }, "content": "x", "publishedDate": "2026-11-21T14:00:00Z", "commentType": "text" } ] }
            ]"#,
        )
        .unwrap()
    }

    #[test]
    fn counts_only_what_people_wrote() {
        assert_eq!(comment_count(&threads_fixture()), 2);
        assert_eq!(comment_count(&[]), 0);
    }

    #[test]
    fn finds_who_wrote_the_newest_comment() {
        let list = threads_fixture();
        let author = newest_author(&list).unwrap();
        assert_eq!(author.unique_name, "bo@x.com");
        assert!(newest_author(&[]).is_none());
    }

    #[test]
    fn schedules_changed_pulls_first_then_the_oldest_counts() {
        let jobs = vec![
            CountJob { changed: false, counted_at: Some(500) },
            CountJob { changed: false, counted_at: Some(100) },
            CountJob { changed: true, counted_at: Some(900) },
            CountJob { changed: false, counted_at: None },
            CountJob { changed: false, counted_at: Some(300) },
        ];
        // The changed one, the never counted one, then the oldest counts.
        assert_eq!(pick_counts(&jobs, 3), vec![2, 3, 1]);
        assert_eq!(pick_counts(&jobs, 99), vec![2, 3, 1, 4, 0]);
        assert!(pick_counts(&jobs, 0).is_empty());
        assert!(pick_counts(&[], 15).is_empty());
    }

    #[test]
    fn round_robin_reaches_every_pull_request() {
        // 40 pulls and 15 per refresh: after three refreshes everyone was counted once.
        let mut counted: Vec<Option<i64>> = vec![None; 40];
        let mut clock = 1;
        for _ in 0..3 {
            let jobs: Vec<CountJob> =
                counted.iter().map(|at| CountJob { changed: false, counted_at: *at }).collect();
            for index in pick_counts(&jobs, COUNTS_PER_SYNC) {
                counted[index] = Some(clock);
            }
            clock += 1;
        }
        assert!(counted.iter().all(Option::is_some));
    }

    #[test]
    fn saves_counts_under_stable_keys() {
        assert_eq!(count_key(7, 42), "threads:7:42");
        assert_eq!(count_owner(3), -1_000_003);
        assert_eq!(decode_count(&encode_count(5, 1_700_000_000)), Some((5, 1_700_000_000)));
        assert_eq!(decode_count("junk"), None);
        assert_eq!(decode_count("1:x"), None);
    }

    #[test]
    fn reads_a_pull_request_found_by_number() {
        let row = row_of("https://dev.azure.com/contoso", 7, &pull_from(PULL), "", ME);
        assert_eq!(row.project_path, "Shop Front/web app");
        assert_eq!(row.iid, 42);
    }

    // ---- reviewers and labels ----

    #[test]
    fn adds_a_reviewer_with_no_vote_and_the_required_mark() {
        let call = reviewer_put("AB-12", 0, true);
        assert_eq!(call.method, Method::PUT);
        assert_eq!(call.path, "reviewers/AB-12");
        assert_eq!(call.body, Some(json!({ "vote": 0, "isRequired": true })));
    }

    #[test]
    fn removes_a_reviewer_with_delete_and_no_body() {
        let call = reviewer_delete("33333333-3333-3333-3333-333333333333");
        assert_eq!(call.method, Method::DELETE);
        assert!(call.body.is_none());
    }

    #[test]
    fn labels_are_posted_and_deleted_by_name() {
        assert_eq!(label_post("needs design").body, Some(json!({ "name": "needs design" })));
        let call = label_delete("needs design");
        assert_eq!(call.method, Method::DELETE);
        assert_eq!(call.path, "labels/needs%20design");
    }

    #[test]
    fn diffs_labels_without_case() {
        let (add, remove) = label_diff(
            &["Bug".to_owned(), "ui".to_owned()],
            &["bug".to_owned(), "api".to_owned()],
        );
        assert_eq!(add, vec!["api".to_owned()]);
        assert_eq!(remove, vec!["ui".to_owned()]);
    }

    #[test]
    fn finds_a_reviewer_by_id_sign_in_name_or_display_name() {
        let pull = pull_from(PULL);
        assert!(find_reviewer(&pull.reviewers, "BO@contoso.com").is_some());
        assert!(find_reviewer(&pull.reviewers, "33333333-3333-3333-3333-333333333333").is_some());
        assert!(find_reviewer(&pull.reviewers, "Bo").is_some());
        assert!(find_reviewer(&pull.reviewers, "nobody").is_none());
    }

    // ---- tolerant reading of real answers ----

    #[test]
    fn reads_nulls_where_a_deleted_account_or_a_group_has_none() {
        let pull = pull_from(
            r#"{ "pullRequestId": 5, "status": "abandoned", "title": null, "description": null,
                 "createdBy": null, "reviewers": null, "labels": null,
                 "repository": { "name": "web", "project": { "id": "p1", "name": "Shop" } },
                 "lastMergeSourceCommit": null, "completionOptions": null }"#,
        );
        assert_eq!(state_of(&pull.status), "closed");
        let row = row_of("https://dev.azure.com/contoso", 1, &pull, "", ME);
        assert_eq!(row.title, "");
        assert_eq!(row.head_sha, "");
        assert!(reviewer_votes(&pull.reviewers).is_empty());
    }

    #[test]
    fn a_group_is_not_a_person_in_the_votes() {
        let votes = reviewer_votes(&pull_from(PULL).reviewers);
        assert_eq!(votes.len(), 2);
        assert!(votes.iter().all(|entry| entry.person.username != "vstfs:///x"));
    }

    #[test]
    fn a_reviewer_with_null_fields_does_not_break_the_list() {
        let pull = pull_from(
            r#"{ "pullRequestId": 6, "repository": { "name": "r", "project": { "name": "p" } },
                 "reviewers": [ { "id": null, "displayName": null, "uniqueName": null, "vote": null,
                                  "isRequired": null, "isContainer": null } ] }"#,
        );
        assert_eq!(pull.reviewers.len(), 1);
        assert_eq!(reviewer_votes(&pull.reviewers)[0].vote, VoteKind::None);
    }

    #[test]
    fn a_pull_request_from_a_fork_names_its_target_repository() {
        let pull = pull_from(
            r#"{ "pullRequestId": 8, "status": "active", "sourceRefName": "refs/heads/fix",
                 "targetRefName": "refs/heads/main", "isDraft": true,
                 "forkSource": { "repository": { "name": "web-fork" } },
                 "repository": { "name": "web", "project": { "id": "p", "name": "Shop" } } }"#,
        );
        let row = row_of("https://dev.azure.com/contoso", 1, &pull, "", ME);
        assert_eq!(row.project_path, "Shop/web");
        assert!(row.draft);
        assert_eq!(row.source_branch, "fix");
    }

    #[test]
    fn a_thread_without_comments_and_a_policy_without_configuration_still_parse() {
        let threads: List<AzThread> = serde_json::from_str(
            r#"{ "value": [ { "id": 1, "status": null, "comments": null },
                            { "id": 2, "comments": [ { "id": 1, "author": null, "content": null } ] } ] }"#,
        )
        .unwrap();
        assert!(discussion_of(&threads.value[0]).is_none());
        assert_eq!(discussion_of(&threads.value[1]).unwrap().notes.len(), 1);
        let policies: List<AzEvaluation> = serde_json::from_str(
            r#"{ "value": [ { "status": "approved", "configuration": null } ] }"#,
        )
        .unwrap();
        assert_eq!(policies.value.len(), 1);
    }

    #[test]
    fn a_pull_request_with_no_iterations_has_no_base_commit() {
        let list: List<AzIteration> = serde_json::from_str(r#"{ "value": [] }"#).unwrap();
        assert!(list.value.into_iter().last().is_none());
    }
}
