use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::providers::github::{API, get};
use crate::providers::gitlab::{MrCommit, PipelineInfo, PipelineJob};
use crate::providers::http::client;
use crate::providers::model::{
    ApprovalState, MergeRequestDetail, MergeRequestRow, Milestone, Person, VoteKind,
};

use super::epoch_secs;
use super::model::{
    GhCompare, GhPull, GhReview, merge_status, person, pull_path, team_person, votes_of,
};

/// A pull request in the shape of a GitLab merge request. The pull request itself has to load.
/// The reviews and the merge base are best effort: a failure leaves a warning and a sane default.
pub async fn pull_detail(
    token: &str,
    instance_id: i32,
    project_id: i32,
    full_name: &str,
    number: i32,
    login: &str,
) -> AppResult<MergeRequestDetail> {
    let path = pull_path(full_name, number);
    let reviews_path = format!("{path}/reviews?per_page=100");
    let (pull, reviews) = tokio::join!(
        get::<GhPull>(token, &path),
        get::<Vec<GhReview>>(token, &reviews_path)
    );
    let pull = pull?;
    let mut warnings = Vec::new();
    let reviews = match reviews {
        Ok(list) => list,
        Err(error) => {
            warnings.push(format!("Reviews: {error}"));
            Vec::new()
        }
    };
    // The diff of a pull request starts at the merge base, not at the tip of the target branch.
    // Reading the old side of a file at the tip makes its lines drift from the hunks.
    let merge_base = match get::<GhCompare>(
        token,
        &format!("repos/{full_name}/compare/{}...{}?per_page=1", pull.base.sha, pull.head.sha),
    )
    .await
    {
        Ok(compare) => compare.merge_base_commit.map(|commit| commit.sha).filter(|sha| !sha.is_empty()),
        Err(error) => {
            warnings.push(format!("Merge base: {error}"));
            None
        }
    };
    Ok(build_detail(pull, &reviews, merge_base, instance_id, project_id, full_name, login, warnings))
}

#[allow(clippy::too_many_arguments)]
pub(super) fn build_detail(
    pull: GhPull,
    reviews: &[GhReview],
    merge_base: Option<String>,
    instance_id: i32,
    project_id: i32,
    full_name: &str,
    login: &str,
    warnings: Vec<String>,
) -> MergeRequestDetail {
    let owner = full_name.split('/').next().unwrap_or_default();
    let merge_base = merge_base.unwrap_or_else(|| pull.base.sha.clone());
    let GhPull {
        number, title, body, state, merged, draft, user, head, base, labels, requested_reviewers,
        requested_teams, assignees, mergeable_state, created_at, updated_at, html_url, comments,
        review_comments, changed_files, additions, deletions, milestone, ..
    } = pull;
    let mut asked: Vec<Person> = requested_reviewers.into_iter().map(person).collect();
    asked.extend(requested_teams.iter().map(|team| team_person(owner, team)));
    let votes = votes_of(reviews, &asked);
    let approved_by: Vec<Person> = votes
        .iter()
        .filter(|entry| entry.vote == VoteKind::Approved)
        .map(|entry| entry.person.clone())
        .collect();
    let user_has_approved = approved_by.iter().any(|item| item.username == login);
    let is_open = state == "open";
    let state_name = if merged {
        "merged"
    } else if is_open {
        "opened"
    } else {
        "closed"
    };
    let has_conflicts = mergeable_state.as_deref() == Some("dirty");
    let author_login = user.login.clone();
    let row = MergeRequestRow {
        instance_id,
        project_id,
        iid: number,
        title,
        project_path: full_name.to_owned(),
        author: person(user),
        source_branch: head.name,
        target_branch: base.name,
        draft,
        has_conflicts,
        comments: comments + review_comments,
        web_url: html_url,
        updated_at,
        reason: String::new(),
        reviewing: false,
        mentioned: false,
        head_sha: head.sha.clone(),
    };
    MergeRequestDetail {
        row,
        auto_merge: false,
        files_changed: Some(changed_files),
        lines_added: Some(additions),
        lines_removed: Some(deletions),
        description: body.unwrap_or_default(),
        state: state_name.to_owned(),
        labels: labels.into_iter().map(|label| label.name).filter(|name| !name.is_empty()).collect(),
        reviewers: asked,
        assignees: assignees.into_iter().map(person).collect(),
        head_sha: head.sha,
        merge_status: merge_status(mergeable_state.as_deref(), draft).to_owned(),
        base_sha: merge_base,
        start_sha: String::new(),
        created_at,
        pipeline_status: None,
        milestone: milestone.map(|milestone| Milestone {
            id: milestone.id as i32,
            title: milestone.title,
        }),
        squash: false,
        blocking_discussions_resolved: true,
        remove_source_branch: false,
        merge_error: None,
        reviewer_votes: votes,
        warnings,
        approvals: Some(ApprovalState {
            approved: !approved_by.is_empty(),
            approvals_required: 1,
            approvals_left: if approved_by.is_empty() { 1 } else { 0 },
            approved_by,
            user_has_approved,
            user_can_approve: is_open && author_login != login,
            rules: Vec::new(),
        }),
    }
}

#[derive(Deserialize)]
struct GhFile {
    filename: String,
    #[serde(default)]
    previous_filename: Option<String>,
    #[serde(default)]
    pub(super) status: String,
    #[serde(default)]
    patch: Option<String>,
}

/// Files with their hunks as one git patch, the same shape the local views read.
fn files_to_patch(files: Vec<GhFile>) -> String {
    let mut patch = String::new();
    for file in files {
        let new = &file.filename;
        let old = file.previous_filename.as_deref().unwrap_or(new);
        patch.push_str(&format!("diff --git a/{old} b/{new}\n"));
        match file.status.as_str() {
            "added" => patch.push_str("new file mode 100644\n"),
            "removed" => patch.push_str("deleted file mode 100644\n"),
            "renamed" => patch.push_str(&format!("rename from {old}\nrename to {new}\n")),
            _ => {}
        }
        let Some(hunks) = file.patch.filter(|text| !text.trim().is_empty()) else {
            // Binary and very large files come with no text.
            if !matches!(file.status.as_str(), "renamed" | "added" | "removed") {
                patch.push_str(&format!("Binary files a/{old} and b/{new} differ\n"));
            }
            continue;
        };
        let from = if file.status == "added" { "/dev/null".to_owned() } else { format!("a/{old}") };
        let to = if file.status == "removed" { "/dev/null".to_owned() } else { format!("b/{new}") };
        patch.push_str(&format!("--- {from}\n+++ {to}\n{hunks}"));
        if !hunks.ends_with('\n') {
            patch.push('\n');
        }
    }
    patch
}

async fn all_files(token: &str, path: &str) -> AppResult<Vec<GhFile>> {
    let mut files = Vec::new();
    for page in 1..=30 {
        let chunk: Vec<GhFile> = get(token, &format!("{path}?per_page=100&page={page}")).await?;
        let last = chunk.len() < 100;
        files.extend(chunk);
        if last {
            break;
        }
    }
    Ok(files)
}

/// The changes of a pull request as one git patch.
pub async fn pull_patch(token: &str, full_name: &str, number: i32) -> AppResult<String> {
    let path = format!("{}/files", pull_path(full_name, number));
    Ok(files_to_patch(all_files(token, &path).await?))
}

#[derive(Deserialize)]
struct GhFiles {
    #[serde(default)]
    files: Vec<GhFile>,
}

/// What changed from one commit to another.
pub async fn range_patch(token: &str, full_name: &str, from: &str, to: &str) -> AppResult<String> {
    let compare: GhFiles = get(token, &format!("repos/{full_name}/compare/{from}...{to}")).await?;
    Ok(files_to_patch(compare.files))
}

/// What one commit changed.
pub async fn commit_patch(token: &str, full_name: &str, sha: &str) -> AppResult<String> {
    let commit: GhFiles = get(token, &format!("repos/{full_name}/commits/{sha}")).await?;
    Ok(files_to_patch(commit.files))
}

#[derive(Deserialize)]
pub(super) struct GhCommitAuthor {
    #[serde(default)]
    pub(super) name: String,
    #[serde(default)]
    date: String,
}

#[derive(Deserialize)]
struct GhCommitBody {
    #[serde(default)]
    message: String,
    pub(super) author: Option<GhCommitAuthor>,
    committer: Option<GhCommitAuthor>,
}

#[derive(Deserialize)]
struct GhParent {
    pub(super) sha: String,
}

#[derive(Deserialize)]
struct GhCommit {
    pub(super) sha: String,
    commit: GhCommitBody,
    #[serde(default)]
    parents: Vec<GhParent>,
}

/// The commits of a pull request, the first one made first.
pub async fn pull_commits(token: &str, full_name: &str, number: i32) -> AppResult<Vec<MrCommit>> {
    let commits: Vec<GhCommit> =
        get(token, &format!("{}/commits?per_page=100", pull_path(full_name, number))).await?;
    Ok(commits
        .into_iter()
        .map(|item| MrCommit {
            short_sha: item.sha.chars().take(6).collect(),
            title: item.commit.message.lines().next().unwrap_or_default().to_owned(),
            author_name: item.commit.author.as_ref().map(|a| a.name.clone()).unwrap_or_default(),
            committed_at: item
                .commit
                .committer
                .or(item.commit.author)
                .map(|a| a.date)
                .unwrap_or_default(),
            parent_sha: item.parents.into_iter().next().map(|p| p.sha).unwrap_or_default(),
            sha: item.sha,
        })
        .collect())
}

#[derive(Deserialize)]
struct GhCheckRuns {
    #[serde(default)]
    check_runs: Vec<GhCheckRun>,
}

#[derive(Deserialize)]
struct GhCheckRun {
    pub(super) id: i64,
    pub(super) name: String,
    pub(super) status: String,
    #[serde(default)]
    conclusion: Option<String>,
    #[serde(default)]
    html_url: Option<String>,
    #[serde(default)]
    started_at: Option<String>,
    #[serde(default)]
    completed_at: Option<String>,
    #[serde(default)]
    app: Option<GhApp>,
}

#[derive(Deserialize)]
struct GhApp {
    pub(super) name: String,
}

/// The checks of a pull request's head commit, shaped like a GitLab pipeline. Each app is a stage.
pub async fn pull_checks(
    token: &str,
    full_name: &str,
    number: i32,
) -> AppResult<Option<PipelineInfo>> {
    let pull: GhPull = get(token, &pull_path(full_name, number)).await?;
    let runs: GhCheckRuns = get(
        token,
        &format!("repos/{full_name}/commits/{}/check-runs?per_page=100", pull.head.sha),
    )
    .await?;
    if runs.check_runs.is_empty() {
        return Ok(None);
    }
    let seconds = |run: &GhCheckRun| -> Option<f64> {
        let start = epoch_secs(run.started_at.as_deref()?)?;
        let end = epoch_secs(run.completed_at.as_deref()?)?;
        Some((end - start) as f64)
    };
    let status_of = |run: &GhCheckRun| -> String {
        match (run.status.as_str(), run.conclusion.as_deref()) {
            ("completed", Some("success")) => "success",
            ("completed", Some("failure" | "timed_out" | "startup_failure")) => "failed",
            ("completed", Some("cancelled")) => "canceled",
            ("completed", Some("action_required")) => "manual",
            ("completed", _) => "skipped",
            ("in_progress", _) => "running",
            _ => "pending",
        }
        .to_owned()
    };
    let jobs: Vec<PipelineJob> = runs
        .check_runs
        .iter()
        .map(|run| PipelineJob {
            // Check run ids can be longer than the integers the UI uses, and only GitLab jobs
            // are acted on by id, so a folded value is enough to tell rows apart.
            id: i32::try_from(run.id % i64::from(i32::MAX)).unwrap_or_default(),
            name: run.name.clone(),
            stage: run.app.as_ref().map_or_else(|| "Checks".to_owned(), |app| app.name.clone()),
            status: status_of(run),
            duration_secs: seconds(run),
            web_url: run.html_url.clone().unwrap_or_default(),
            build: None,
        })
        .collect();
    let status = if jobs.iter().any(|job| job.status == "failed") {
        "failed"
    } else if jobs.iter().any(|job| job.status == "running" || job.status == "pending") {
        "running"
    } else {
        "success"
    };
    Ok(Some(PipelineInfo {
        id: number,
        status: status.to_owned(),
        web_url: format!("{}/checks", pull.html_url),
        jobs,
        builds_locked: false,
    }))
}

/// A file at one commit, as text. Missing and binary files give `None`.
pub async fn file_text(
    token: &str,
    full_name: &str,
    git_ref: &str,
    path: &str,
) -> AppResult<Option<String>> {
    let url = format!("{API}/repos/{full_name}/contents/{path}?ref={git_ref}");
    let response = client()?
        .get(&url)
        .bearer_auth(token)
        .header("Accept", "application/vnd.github.raw+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|_| AppError::Network("Could not reach GitHub.".to_owned()))?;
    if !response.status().is_success() {
        return Ok(None);
    }
    let bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
    Ok(if bytes.contains(&0) {
        None
    } else {
        Some(String::from_utf8_lossy(&bytes).into_owned())
    })
}

/// A file at one commit as bytes, for pictures.
pub async fn file_bytes(token: &str, full_name: &str, git_ref: &str, path: &str) -> Option<Vec<u8>> {
    let url = format!("{API}/repos/{full_name}/contents/{path}?ref={git_ref}");
    let response = client()
        .ok()?
        .get(&url)
        .bearer_auth(token)
        .header("Accept", "application/vnd.github.raw+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    response.bytes().await.ok().map(|bytes| bytes.to_vec())
}
