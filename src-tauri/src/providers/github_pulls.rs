//! Pull requests in the shape of GitLab merge requests, so the same pages show them.

use std::time::Instant;

use serde::Deserialize;

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::providers::github::{client, get, API};
use crate::providers::gitlab::{
    ApprovalState, CommentPosition, PositionKind, PipelineInfo, PipelineJob, Discussion, MergeRequestDetail, MergeRequestRow, Milestone,
    MrCommit, Note, NotePosition, Person, ReviewerVote, VoteKind,
};
use crate::providers::lenient::nullable;

/// One request with a body. Used for comments and reviews.
pub(crate) async fn send_json(
    method: reqwest::Method,
    token: &str,
    path: &str,
    body: &serde_json::Value,
) -> AppResult<serde_json::Value> {
    let url = format!("{API}/{path}");
    let started_at = devtools::now_ms();
    let timer = Instant::now();
    let sent = client()?
        .request(method.clone(), &url)
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .json(body)
        .send()
        .await;
    let elapsed = timer.elapsed().as_secs_f64() * 1000.0;
    let response = sent.map_err(|_| AppError::Network("Could not reach GitHub.".to_owned()))?;
    let status = response.status();
    let bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
    let message = (!status.is_success()).then(|| {
        serde_json::from_slice::<serde_json::Value>(&bytes)
            .ok()
            .and_then(|value| error_text(&value))
            .unwrap_or_else(|| format!("GitHub answered with {}.", status.as_u16()))
    });
    devtools::record_http_detail(
        method.as_str(),
        "api.github.com",
        &url,
        path,
        u32::from(status.as_u16()),
        started_at,
        elapsed,
        bytes.len(),
        Vec::new(),
        message.as_deref(),
        devtools::Exchange {
            request_headers: vec![("authorization".to_owned(), "[hidden]".to_owned())],
            request_body: serde_json::to_string_pretty(body).ok(),
            response_body: devtools::preview(&bytes, "application/json"),
        },
    );
    if let Some(message) = message {
        return Err(AppError::Network(message));
    }
    Ok(serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null))
}

/// What GitHub says went wrong: its `message`, and the `errors` that explain a 422, since
/// "Validation Failed" alone does not say what to fix.
pub(crate) fn error_text(value: &serde_json::Value) -> Option<String> {
    let message = value.get("message")?.as_str()?.to_owned();
    let details: Vec<String> = value
        .get("errors")
        .and_then(|errors| errors.as_array())
        .map(|errors| {
            errors
                .iter()
                .filter_map(|error| {
                    error.get("message").and_then(|text| text.as_str()).map(str::to_owned).or_else(|| {
                        error.as_str().map(str::to_owned)
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Some(if details.is_empty() { message } else { format!("{message}: {}", details.join(" ")) })
}

#[derive(Deserialize, Default)]
struct GhUser {
    #[serde(default, deserialize_with = "nullable")]
    id: i64,
    #[serde(default, deserialize_with = "nullable")]
    login: String,
    #[serde(default)]
    avatar_url: Option<String>,
}

fn person(user: GhUser) -> Person {
    // A deleted account has no login in some replies. GitHub shows it as `ghost`.
    let login = if user.login.is_empty() { "ghost".to_owned() } else { user.login };
    Person {
        id: user.id as i32,
        name: login.clone(),
        username: login,
        avatar_url: user.avatar_url,
    }
}

#[derive(Deserialize, Default)]
struct GhRef {
    #[serde(rename = "ref", default, deserialize_with = "nullable")]
    name: String,
    #[serde(default, deserialize_with = "nullable")]
    sha: String,
}

#[derive(Deserialize)]
struct GhLabel {
    #[serde(default, deserialize_with = "nullable")]
    name: String,
}

#[derive(Deserialize)]
struct GhMilestone {
    #[serde(default, deserialize_with = "nullable")]
    id: i64,
    #[serde(default, deserialize_with = "nullable")]
    title: String,
}

/// A team asked to review. Its members review for it, so it shows as one reviewer.
#[derive(Deserialize)]
struct GhTeam {
    #[serde(default, deserialize_with = "nullable")]
    slug: String,
    #[serde(default, deserialize_with = "nullable")]
    name: String,
}

#[derive(Deserialize)]
struct GhPull {
    number: i32,
    #[serde(default, deserialize_with = "nullable")]
    title: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    state: String,
    #[serde(default, deserialize_with = "nullable")]
    merged: bool,
    #[serde(default, deserialize_with = "nullable")]
    draft: bool,
    /// `null` for an account that was deleted. The fork behind `head` can be gone too.
    #[serde(default, deserialize_with = "nullable")]
    user: GhUser,
    #[serde(default, deserialize_with = "nullable")]
    head: GhRef,
    #[serde(default, deserialize_with = "nullable")]
    base: GhRef,
    #[serde(default, deserialize_with = "nullable")]
    labels: Vec<GhLabel>,
    #[serde(default, deserialize_with = "nullable")]
    requested_reviewers: Vec<GhUser>,
    #[serde(default, deserialize_with = "nullable")]
    requested_teams: Vec<GhTeam>,
    #[serde(default, deserialize_with = "nullable")]
    assignees: Vec<GhUser>,
    /// `null` while GitHub works out whether the branches merge. `mergeable` is `null` then too.
    #[serde(default)]
    mergeable_state: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    created_at: String,
    #[serde(default, deserialize_with = "nullable")]
    updated_at: String,
    #[serde(default, deserialize_with = "nullable")]
    html_url: String,
    #[serde(default, deserialize_with = "nullable")]
    comments: i32,
    #[serde(default, deserialize_with = "nullable")]
    review_comments: i32,
    #[serde(default, deserialize_with = "nullable")]
    changed_files: u32,
    #[serde(default, deserialize_with = "nullable")]
    additions: u32,
    #[serde(default, deserialize_with = "nullable")]
    deletions: u32,
    #[serde(default)]
    milestone: Option<GhMilestone>,
}

#[derive(Deserialize)]
struct GhReview {
    #[serde(default)]
    user: Option<GhUser>,
    #[serde(default, deserialize_with = "nullable")]
    state: String,
}

/// The part of a branch comparison that names the merge base.
#[derive(Deserialize)]
struct GhCompare {
    #[serde(default)]
    merge_base_commit: Option<GhCommitSha>,
}

#[derive(Deserialize)]
struct GhCommitSha {
    #[serde(default, deserialize_with = "nullable")]
    sha: String,
}

fn pull_path(full_name: &str, number: i32) -> String {
    format!("repos/{full_name}/pulls/{number}")
}

/// The merge state in the words the merge box knows. GitHub's own words (`clean`, `dirty`) mean
/// something else there. `None` and `unknown` mean GitHub is still working it out.
fn merge_status(state: Option<&str>, draft: bool) -> &'static str {
    if draft {
        return "draft_status";
    }
    match state.unwrap_or("unknown") {
        "clean" | "unstable" | "has_hooks" => "mergeable",
        "dirty" => "conflict",
        "behind" => "need_rebase",
        "blocked" => "branch_protection",
        "draft" => "draft_status",
        _ => "checking",
    }
}

/// The team as one reviewer. Its name is `owner/slug`, which no user login can be.
fn team_person(owner: &str, team: &GhTeam) -> Person {
    Person {
        id: 0,
        name: if team.name.is_empty() { team.slug.clone() } else { team.name.clone() },
        username: format!("{owner}/{}", team.slug),
        avatar_url: None,
    }
}

/// What each person reviewing decided. The latest word of each reviewer counts. A person asked
/// again has not decided yet, whatever they said before.
fn votes_of(reviews: &[GhReview], requested: &[Person]) -> Vec<ReviewerVote> {
    let mut latest: Vec<(Person, VoteKind)> = Vec::new();
    for review in reviews {
        let Some(user) = review.user.as_ref().filter(|user| !user.login.is_empty()) else { continue };
        let vote = match review.state.as_str() {
            "APPROVED" => VoteKind::Approved,
            "CHANGES_REQUESTED" => VoteKind::Rejected,
            _ => continue,
        };
        latest.retain(|(known, _)| known.username != user.login);
        latest.push((
            Person {
                id: user.id as i32,
                name: user.login.clone(),
                username: user.login.clone(),
                avatar_url: user.avatar_url.clone(),
            },
            vote,
        ));
    }
    latest.retain(|(known, _)| !requested.iter().any(|asked| asked.username == known.username));
    requested
        .iter()
        .map(|asked| ReviewerVote { person: asked.clone(), vote: VoteKind::None, required: false })
        .chain(latest.into_iter().map(|(person, vote)| ReviewerVote { person, vote, required: false }))
        .collect()
}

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
fn build_detail(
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
    status: String,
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
struct GhCommitAuthor {
    #[serde(default)]
    name: String,
    #[serde(default)]
    date: String,
}

#[derive(Deserialize)]
struct GhCommitBody {
    #[serde(default)]
    message: String,
    author: Option<GhCommitAuthor>,
    committer: Option<GhCommitAuthor>,
}

#[derive(Deserialize)]
struct GhParent {
    sha: String,
}

#[derive(Deserialize)]
struct GhCommit {
    sha: String,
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
    id: i64,
    name: String,
    status: String,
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
    name: String,
}

/// Seconds since 1970 for a GitHub time such as `2026-11-23T12:34:56Z`.
pub(crate) fn epoch_secs(text: &str) -> Option<i64> {
    let (date, time) = text.trim_end_matches('Z').split_once('T')?;
    let mut d = date.split('-').map(|part| part.parse::<i64>().ok());
    let (year, month, day) = (d.next()??, d.next()??, d.next()??);
    let mut t = time.split(':').map(|part| part.get(..2).and_then(|n| n.parse::<i64>().ok()));
    let (hour, minute, second) = (t.next()??, t.next()??, t.next()??);
    // Days from the civil date, as in Howard Hinnant's algorithm.
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(days * 86_400 + hour * 3_600 + minute * 60 + second)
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

#[derive(Deserialize)]
struct GhComment {
    id: i64,
    user: Option<GhUser>,
    #[serde(default)]
    body: String,
    #[serde(default)]
    created_at: String,
    #[serde(default)]
    in_reply_to_id: Option<i64>,
    #[serde(default)]
    path: Option<String>,
    #[serde(default)]
    line: Option<i32>,
    #[serde(default)]
    original_line: Option<i32>,
    #[serde(default)]
    start_line: Option<i32>,
    #[serde(default)]
    original_start_line: Option<i32>,
    #[serde(default)]
    side: Option<String>,
    #[serde(default)]
    author_association: Option<String>,
}

fn note_of(comment: GhComment) -> Note {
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
        })
        .collect();
    for comment in plain.unwrap_or_default() {
        result.push(Discussion {
            id: format!("issue-{}", comment.id),
            notes: vec![note_of(comment)],
            resolvable: false,
            resolved: false,
        });
    }
    let at = |discussion: &Discussion| {
        discussion.notes.first().map(|note| note.created_at.clone()).unwrap_or_default()
    };
    result.sort_by_key(at);
    Ok(result)
}

#[derive(Deserialize)]
struct GhContent {
    sha: String,
}

/// Replace the text of one file on a branch with a new commit. This is how a suggestion is applied.
pub async fn commit_file(
    token: &str,
    full_name: &str,
    branch: &str,
    path: &str,
    content: &str,
    message: &str,
) -> AppResult<()> {
    use base64::Engine;
    let url = format!("repos/{full_name}/contents/{path}?ref={branch}");
    let current: GhContent = get(token, &url).await?;
    let payload = serde_json::json!({
        "message": message,
        "content": base64::engine::general_purpose::STANDARD.encode(content),
        "sha": current.sha,
        "branch": branch,
    });
    send_json(reqwest::Method::PUT, token, &format!("repos/{full_name}/contents/{path}"), &payload)
        .await
        .map(|_| ())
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
fn review_comment_payload(body: &str, position: &CommentPosition) -> AppResult<serde_json::Value> {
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
    Ok(serde_json::json!({
        "body": body,
        "commit_id": position.head_sha,
        "path": position.new_path,
        "line": line,
        "side": side,
    }))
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
    id: i64,
    content: String,
    user: Option<GhUser>,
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

/// Merge a pull request. `sha` is the head the user looked at, so a push in between is refused.
pub async fn merge(
    token: &str,
    full_name: &str,
    number: i32,
    squash: bool,
    sha: &str,
    message: Option<&str>,
) -> AppResult<()> {
    let payload = merge_payload(squash, sha, message);
    let path = format!("{}/merge", pull_path(full_name, number));
    send_json(reqwest::Method::PUT, token, &path, &payload).await.map(|_| ())
}

/// The merge body. GitHub takes the subject and the rest of the message as two fields.
fn merge_payload(squash: bool, sha: &str, message: Option<&str>) -> serde_json::Value {
    let mut payload = serde_json::json!({
        "merge_method": if squash { "squash" } else { "merge" },
        "sha": sha,
    });
    if let Some(message) = message {
        let (title, body) = message.split_once('\n').unwrap_or((message, ""));
        payload["commit_title"] = title.trim().into();
        payload["commit_message"] = body.trim().into();
    }
    payload
}

/// Bring the branch up to date with its base, the nearest thing GitHub has to a rebase button.
pub async fn update_branch(token: &str, full_name: &str, number: i32, sha: &str) -> AppResult<()> {
    let payload = serde_json::json!({ "expected_head_sha": sha });
    let path = format!("{}/update-branch", pull_path(full_name, number));
    send_json(reqwest::Method::PUT, token, &path, &payload).await.map(|_| ())
}

/// Change the title, the description or the state of a pull request. `state` is `open` or `closed`.
pub async fn update_pull(
    token: &str,
    full_name: &str,
    number: i32,
    title: Option<&str>,
    body: Option<&str>,
    state: Option<&str>,
) -> AppResult<()> {
    let mut payload = serde_json::Map::new();
    if let Some(title) = title {
        payload.insert("title".to_owned(), title.into());
    }
    if let Some(body) = body {
        payload.insert("body".to_owned(), body.into());
    }
    if let Some(state) = state {
        payload.insert("state".to_owned(), state.into());
    }
    send_json(
        reqwest::Method::PATCH,
        token,
        &pull_path(full_name, number),
        &serde_json::Value::Object(payload),
    )
    .await
    .map(|_| ())
}

/// One call to GitHub, as data. The builders below make it, so a test can check it without a network.
#[derive(Debug, PartialEq)]
pub struct Call {
    pub method: reqwest::Method,
    pub path: String,
    pub body: serde_json::Value,
}

impl Call {
    async fn send(self, token: &str) -> AppResult<()> {
        send_json(self.method, token, &self.path, &self.body).await.map(|_| ())
    }
}

/// Split names into user logins and team slugs. A team is written `org/slug`, which no login can be.
fn split_reviewers(names: &[String]) -> (Vec<&str>, Vec<&str>) {
    let mut users = Vec::new();
    let mut teams = Vec::new();
    for name in names {
        match name.split_once('/') {
            Some((_, slug)) if !slug.is_empty() => teams.push(slug),
            Some(_) => {}
            None => users.push(name.as_str()),
        }
    }
    (users, teams)
}

/// Ask people and teams for a review, or take the request back. Asking a person who reviewed
/// before asks them again.
pub fn reviewers_call(full_name: &str, number: i32, add: bool, names: &[String]) -> Call {
    let (users, teams) = split_reviewers(names);
    Call {
        method: if add { reqwest::Method::POST } else { reqwest::Method::DELETE },
        path: format!("{}/requested_reviewers", pull_path(full_name, number)),
        body: serde_json::json!({ "reviewers": users, "team_reviewers": teams }),
    }
}

/// Add or remove assignees. GitHub keeps them on the issue behind the pull request.
pub fn assignees_call(full_name: &str, number: i32, add: bool, logins: &[String]) -> Call {
    Call {
        method: if add { reqwest::Method::POST } else { reqwest::Method::DELETE },
        path: format!("repos/{full_name}/issues/{number}/assignees"),
        body: serde_json::json!({ "assignees": logins }),
    }
}

/// Replace the labels of a pull request with exactly these.
pub fn labels_call(full_name: &str, number: i32, labels: &[String]) -> Call {
    Call {
        method: reqwest::Method::PUT,
        path: format!("repos/{full_name}/issues/{number}/labels"),
        body: serde_json::json!({ "labels": labels }),
    }
}

/// Ask a reviewer to look again.
pub async fn request_review(token: &str, full_name: &str, number: i32, login: &str) -> AppResult<()> {
    set_reviewers(token, full_name, number, true, &[login.to_owned()]).await
}

/// Ask people or teams for a review (`add`), or take the request back.
pub async fn set_reviewers(
    token: &str,
    full_name: &str,
    number: i32,
    add: bool,
    names: &[String],
) -> AppResult<()> {
    reviewers_call(full_name, number, add, names).send(token).await
}

/// Add or remove assignees.
pub async fn set_assignees(
    token: &str,
    full_name: &str,
    number: i32,
    add: bool,
    logins: &[String],
) -> AppResult<()> {
    assignees_call(full_name, number, add, logins).send(token).await
}

/// Replace the labels.
pub async fn set_labels(token: &str, full_name: &str, number: i32, labels: &[String]) -> AppResult<()> {
    labels_call(full_name, number, labels).send(token).await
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_the_squash_message_for_github() {
        let payload = merge_payload(true, "abc", Some("Fix (#1)\n\nWhy.\nMore."));
        assert_eq!(payload["merge_method"], "squash");
        assert_eq!(payload["commit_title"], "Fix (#1)");
        assert_eq!(payload["commit_message"], "Why.\nMore.");
        let single = merge_payload(true, "abc", Some("Fix (#1)"));
        assert_eq!(single["commit_title"], "Fix (#1)");
        assert_eq!(single["commit_message"], "");
        assert!(merge_payload(false, "abc", None).get("commit_title").is_none());
    }

    fn comment_of(json: &str) -> Note {
        note_of(serde_json::from_str(json).unwrap())
    }

    #[test]
    fn a_single_line_comment_has_no_range() {
        let note = comment_of(r#"{ "id": 1, "path": "a.rs", "line": 12, "start_line": null, "side": "RIGHT" }"#);
        let position = note.position.unwrap();
        assert_eq!((position.new_line, position.old_line, position.start_line), (Some(12), None, None));
    }

    #[test]
    fn a_multi_line_comment_ends_on_its_last_line() {
        let note = comment_of(
            r#"{ "id": 2, "path": "a.rs", "line": 14, "start_line": 11, "side": "RIGHT", "start_side": "RIGHT" }"#,
        );
        let position = note.position.unwrap();
        assert_eq!((position.new_line, position.start_line), (Some(14), Some(11)));
    }

    #[test]
    fn an_old_side_comment_keeps_its_side() {
        let note = comment_of(r#"{ "id": 3, "path": "a.rs", "line": 5, "start_line": 3, "side": "LEFT" }"#);
        let position = note.position.unwrap();
        assert_eq!((position.old_line, position.new_line, position.start_line), (Some(5), None, Some(3)));
    }

    fn position(kind: PositionKind) -> CommentPosition {
        CommentPosition {
            kind,
            old_path: "old.rs".to_owned(),
            new_path: "src/new.rs".to_owned(),
            old_line: None,
            new_line: Some(9),
            base_sha: String::new(),
            start_sha: String::new(),
            head_sha: "abc123".to_owned(),
        }
    }

    #[test]
    fn a_line_comment_has_a_line_and_a_side() {
        let payload = review_comment_payload("hi", &position(PositionKind::Line)).unwrap();
        assert_eq!(payload["line"], 9);
        assert_eq!(payload["side"], "RIGHT");
        assert!(payload.get("subject_type").is_none());
    }

    #[test]
    fn a_file_comment_has_the_file_subject_and_no_line() {
        let payload = review_comment_payload("hi", &position(PositionKind::File)).unwrap();
        assert_eq!(payload["subject_type"], "file");
        assert_eq!(payload["path"], "src/new.rs");
        assert_eq!(payload["commit_id"], "abc123");
        assert!(payload.get("line").is_none() && payload.get("side").is_none());
    }

    #[test]
    fn a_file_comment_on_a_removed_file_uses_the_old_path() {
        let removed = CommentPosition { new_path: String::new(), ..position(PositionKind::File) };
        assert_eq!(review_comment_payload("hi", &removed).unwrap()["path"], "old.rs");
    }

    #[test]
    fn a_review_comment_without_lines_reads_back_as_a_file_comment() {
        let comment: GhComment = serde_json::from_str(
            r#"{ "id": 5, "body": "x", "path": "a.rs", "subject_type": "file", "line": null }"#,
        )
        .unwrap();
        let position = note_of(comment).position.unwrap();
        assert_eq!(position.new_path, "a.rs");
        assert!(position.new_line.is_none() && position.old_line.is_none());
    }

    // ---- reviewers, assignees and labels ----

    #[test]
    fn asks_people_and_teams_for_a_review() {
        let call = reviewers_call("octo/app", 7, true, &["ada".to_owned(), "octo/core".to_owned()]);
        assert_eq!(call.method, reqwest::Method::POST);
        assert_eq!(call.path, "repos/octo/app/pulls/7/requested_reviewers");
        assert_eq!(
            call.body,
            serde_json::json!({ "reviewers": ["ada"], "team_reviewers": ["core"] })
        );
    }

    #[test]
    fn takes_a_review_request_back_with_delete() {
        let call = reviewers_call("octo/app", 7, false, &["ada".to_owned()]);
        assert_eq!(call.method, reqwest::Method::DELETE);
        assert_eq!(call.body, serde_json::json!({ "reviewers": ["ada"], "team_reviewers": [] }));
    }

    #[test]
    fn assignees_go_through_the_issue_route() {
        let call = assignees_call("octo/app", 7, true, &["ada".to_owned()]);
        assert_eq!(call.path, "repos/octo/app/issues/7/assignees");
        assert_eq!(call.body, serde_json::json!({ "assignees": ["ada"] }));
        assert_eq!(assignees_call("octo/app", 7, false, &[]).method, reqwest::Method::DELETE);
    }

    #[test]
    fn labels_replace_the_whole_set() {
        let call = labels_call("octo/app", 7, &["bug".to_owned(), "ui".to_owned()]);
        assert_eq!(call.method, reqwest::Method::PUT);
        assert_eq!(call.path, "repos/octo/app/issues/7/labels");
        assert_eq!(call.body, serde_json::json!({ "labels": ["bug", "ui"] }));
    }

    // ---- tolerant reading of real answers ----

    fn detail(json: &str, reviews: &str) -> MergeRequestDetail {
        let pull: GhPull = serde_json::from_str(json).expect("pull parses");
        let reviews: Vec<GhReview> = serde_json::from_str(reviews).expect("reviews parse");
        build_detail(pull, &reviews, None, 1, 2, "octo/app", "me", Vec::new())
    }

    #[test]
    fn reads_a_pull_request_from_a_deleted_fork_and_a_deleted_user() {
        let found = detail(
            r#"{ "number": 3, "title": "From a fork", "body": null, "state": "open",
                 "user": null, "labels": null, "assignees": null, "requested_reviewers": null,
                 "head": { "ref": "patch-1", "sha": "aaa", "repo": null, "label": "gone:patch-1" },
                 "base": { "ref": "main", "sha": "bbb" },
                 "mergeable": null, "mergeable_state": "unknown", "milestone": null,
                 "html_url": "https://github.com/octo/app/pull/3" }"#,
            "[]",
        );
        assert_eq!(found.row.author.username, "ghost");
        assert_eq!(found.description, "");
        assert_eq!(found.merge_status, "checking");
        assert_eq!(found.row.source_branch, "patch-1");
        assert!(found.labels.is_empty() && found.reviewers.is_empty());
    }

    #[test]
    fn maps_github_merge_states_to_the_words_the_merge_box_knows() {
        assert_eq!(merge_status(Some("clean"), false), "mergeable");
        assert_eq!(merge_status(Some("unstable"), false), "mergeable");
        assert_eq!(merge_status(Some("dirty"), false), "conflict");
        assert_eq!(merge_status(Some("behind"), false), "need_rebase");
        assert_eq!(merge_status(Some("blocked"), false), "branch_protection");
        assert_eq!(merge_status(None, false), "checking");
        assert_eq!(merge_status(Some("clean"), true), "draft_status");
    }

    #[test]
    fn reads_a_draft_a_merged_and_a_closed_pull_request() {
        let base = r#""number": 1, "title": "t", "user": { "login": "ada", "id": 1 },
            "head": { "ref": "a", "sha": "1" }, "base": { "ref": "main", "sha": "2" }"#;
        let draft = detail(&format!(r#"{{ {base}, "state": "open", "draft": true }}"#), "[]");
        assert!(draft.row.draft);
        assert_eq!(draft.state, "opened");
        let merged = detail(&format!(r#"{{ {base}, "state": "closed", "merged": true }}"#), "[]");
        assert_eq!(merged.state, "merged");
        let closed = detail(&format!(r#"{{ {base}, "state": "closed", "merged": false }}"#), "[]");
        assert_eq!(closed.state, "closed");
    }

    #[test]
    fn a_huge_pull_request_keeps_its_counts() {
        let found = detail(
            r#"{ "number": 9, "title": "big", "state": "open", "user": { "login": "ada" },
                 "head": { "ref": "a", "sha": "1" }, "base": { "ref": "main", "sha": "2" },
                 "changed_files": 3000, "additions": 120000, "deletions": 90000 }"#,
            "[]",
        );
        assert_eq!(found.files_changed, Some(3000));
        assert_eq!(found.lines_added, Some(120000));
    }

    #[test]
    fn shows_requested_teams_and_who_has_already_decided() {
        let found = detail(
            r#"{ "number": 4, "title": "t", "state": "open", "user": { "login": "ada", "id": 1 },
                 "head": { "ref": "a", "sha": "1" }, "base": { "ref": "main", "sha": "2" },
                 "requested_reviewers": [ { "login": "bo", "id": 2 } ],
                 "requested_teams": [ { "slug": "core", "name": "Core team" } ] }"#,
            r#"[ { "user": { "login": "cy", "id": 3 }, "state": "APPROVED" },
                 { "user": { "login": "di", "id": 4 }, "state": "CHANGES_REQUESTED" },
                 { "user": { "login": "bo", "id": 2 }, "state": "APPROVED" },
                 { "user": { "login": "ed", "id": 5 }, "state": "COMMENTED" },
                 { "user": null, "state": "APPROVED" } ]"#,
        );
        let names: Vec<(&str, VoteKind)> = found
            .reviewer_votes
            .iter()
            .map(|entry| (entry.person.username.as_str(), entry.vote))
            .collect();
        // Bo was asked again, so the old approval no longer counts.
        assert_eq!(
            names,
            vec![
                ("bo", VoteKind::None),
                ("octo/core", VoteKind::None),
                ("cy", VoteKind::Approved),
                ("di", VoteKind::Rejected)
            ]
        );
        assert_eq!(found.approvals.unwrap().approved_by.len(), 1);
    }
}
