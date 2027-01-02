use reqwest::Method;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::providers::azure::segment;
use crate::providers::azure;
use crate::providers::lenient::nullable;
use crate::providers::model::{
    ApprovalRule, ApprovalState, Person, RebaseMode, ReviewerVote, VoteKind,
};

use super::model::{AzReviewer, List, person, pull, reviewer_person};
use super::Target;

pub(super) const POLICY_MIN_REVIEWERS: &str = "fa4e907d-c16b-4a4c-9dfa-4906e5d171dd";

pub(super) const POLICY_REQUIRED_REVIEWERS: &str = "fd2167ab-b0be-447a-8ec8-39368250530e";

pub(super) const POLICY_BUILD: &str = "0609b952-1397-4640-95ec-e00a01b2c241";

/// The id Azure reads as "nobody", used to take auto-complete back.
pub(super) const EMPTY_GUID: &str = "00000000-0000-0000-0000-000000000000";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzEvaluation {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) evaluation_id: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) status: String,
    #[serde(default)]
    pub(super) started_date: Option<String>,
    #[serde(default)]
    pub(super) completed_date: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) configuration: AzPolicy,
    #[serde(default)]
    pub(super) context: Option<Value>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzPolicy {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) is_blocking: bool,
    #[serde(rename = "type", default, deserialize_with = "nullable")]
    pub(super) kind: AzPolicyType,
    #[serde(default)]
    pub(super) settings: Value,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzPolicyType {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) id: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) display_name: String,
}

/// The policies that apply to a pull request, with how each one stands. The caller treats a failed
/// read as no policies, since the detail page is worth showing without them.
pub(super) async fn evaluations(target: &Target, project_id: &str, number: i32) -> AppResult<Vec<AzEvaluation>> {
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
pub(super) fn vote_kind(vote: i32) -> VoteKind {
    match vote {
        10 => VoteKind::Approved,
        5 => VoteKind::ApprovedWithSuggestions,
        -5 => VoteKind::Waiting,
        -10 => VoteKind::Rejected,
        _ => VoteKind::None,
    }
}

/// What each reviewer decided, people first. A team carries the vote its members gave for it.
pub(super) fn reviewer_votes(reviewers: &[AzReviewer]) -> Vec<ReviewerVote> {
    let (teams, people): (Vec<_>, Vec<_>) = reviewers.iter().partition(|item| item.is_container);
    people
        .into_iter()
        .chain(teams)
        .map(|item| ReviewerVote {
            person: reviewer_person(item),
            vote: vote_kind(item.vote),
            required: item.is_required,
            team: item.is_container,
        })
        .collect()
}

/// A vote of 5 or 10 counts as an approval. Azure gives "approved with suggestions" the same weight.
pub(super) fn approves(vote: i32) -> bool {
    vote >= 5
}

pub(super) fn approval_state(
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
        .map(|item| rule_of(item, reviewers))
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

fn rule_of(evaluation: &AzEvaluation, reviewers: &[AzReviewer]) -> ApprovalRule {
    let policy = &evaluation.configuration;
    let required_ids: Vec<String> = policy
        .settings
        .get("requiredReviewerIds")
        .and_then(Value::as_array)
        .map(|ids| ids.iter().filter_map(Value::as_str).map(str::to_lowercase).collect())
        .unwrap_or_default();
    let required = |id: &str| required_ids.contains(&id.to_lowercase());
    let minimum = policy.kind.id == POLICY_MIN_REVIEWERS;
    let eligible = reviewers.iter().filter(|item| {
        if required_ids.is_empty() { !item.is_container } else { required(&item.who.id) }
    });
    // A person meets the rule by being named in it, or by voting for a team that is.
    let approved_by = reviewers.iter().filter(|item| {
        !item.is_container
            && approves(item.vote)
            && (required_ids.is_empty()
                || required(&item.who.id)
                || item.voted_for.iter().any(|team| required(&team.id)))
    });
    ApprovalRule {
        name: if minimum {
            "Minimum number of reviewers".to_owned()
        } else {
            "Required reviewers".to_owned()
        },
        kind: if minimum { "any_approver" } else { "regular" }.to_owned(),
        // A policy that names one team can ask for more than one approval from it.
        approvals_required: if minimum || required_ids.len() == 1 {
            setting_i32(policy, "minimumApproverCount").max(1)
        } else {
            required_ids.len().max(1) as i32
        },
        approved_by: approved_by.map(|item| person(&item.who)).collect(),
        eligible: eligible.map(reviewer_person).collect(),
        approved: evaluation.status == "approved",
    }
}

/// What a reviewer can decide in Azure DevOps, with the number the service stores.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Vote {
    Approved,
    ApprovedWithSuggestions,
    Reset,
    WaitingForAuthor,
    Rejected,
}

impl Vote {
    pub fn value(self) -> i32 {
        match self {
            Self::Approved => 10,
            Self::ApprovedWithSuggestions => 5,
            Self::Reset => 0,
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
    pub(super) fn name(self) -> &'static str {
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

pub(super) fn completion_options(strategy: MergeStrategy, delete_source: bool, message: Option<&str>) -> Value {
    let mut options =
        json!({
            "mergeStrategy": strategy.name(),
            "deleteSourceBranch": delete_source,
            "transitionWorkItems": true
        });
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
        .write(Method::PUT, &path, Some(&json!({ "vote": Vote::Reset.value() })))
        .await
        .map(|_| ())
}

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

/// The reviewer that `who` names: an identity id, a sign-in name or a display name.
pub(super) fn find_reviewer<'a>(reviewers: &'a [AzReviewer], who: &str) -> Option<&'a AzReviewer> {
    reviewers.iter().find(|item| {
        item.who.id.eq_ignore_ascii_case(who)
            || item.who.unique_name.eq_ignore_ascii_case(who)
            || (!item.is_container && item.who.display_name.eq_ignore_ascii_case(who))
    })
}

impl Target {
    pub(super) async fn run(&self, number: i32, call: Call) -> AppResult<()> {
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
