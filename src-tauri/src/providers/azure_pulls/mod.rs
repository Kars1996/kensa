//! Azure DevOps pull requests in the shape of GitLab merge requests, so the same pages show them.
//!
//! The shapes here come from the Azure DevOps REST 7.1 documentation. Nothing in this file has
//! been run against a live organisation yet.

use reqwest::Method;
use serde_json::Value;

use crate::error::AppResult;
use crate::providers::azure::{self, segment};
use crate::providers::model::MergeRequestDetail;

use self::approvals::{
    approval_state, AzEvaluation, EMPTY_GUID, evaluations, POLICY_BUILD, POLICY_MIN_REVIEWERS,
    POLICY_REQUIRED_REVIEWERS, reviewer_votes,
};
use self::discussions::{threads, threads_resolved};
use self::inbox::row_of;
use self::model::{AzPull, commit_of, iterations, person, pull, state_of};

mod after_merge;
mod approvals;
mod checks;
mod counts;
mod diff;
mod discussions;
mod inbox;
mod model;
mod write;
#[cfg(test)]
mod tests;

pub use after_merge::settle;
pub use approvals::{
    MergeStrategy, Vote, add_reviewer, complete, remove_reviewer, reset_vote,
    set_auto_complete, set_required, vote,
};
pub use checks::{build_log, pull_checks, run_check};
pub use counts::{
    COUNTS_PER_SYNC, CountJob, ThreadSummary, count_key, count_owner, decode_count, encode_count,
    pick_counts, summarise_threads,
};
pub use diff::{
    commit_patch, file_bytes, file_text, pull_commits, pull_patch, pull_versions, range_patch,
};
pub use discussions::{
    delete_comment, discussions, edit_comment, latest_commenter, likes, post_comment,
    post_diff_comment, set_like, set_thread_status,
};
pub use inbox::{inbox, past, pull_by_number, search_pulls};
pub use write::{commit_file, set_labels, split_draft_title, update_pull};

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
