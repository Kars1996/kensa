//! Commit, push and pull with their hooks. Each one streams output to the UI while it runs, can
//! be cancelled, and returns a typed result instead of an error string, so the UI can say which
//! hook failed and what to do next.

use std::path::{Path, PathBuf};
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use crate::error::{AppError, AppResult};
use crate::git::checks::{self, FailureKind, ParsedChecks, RunState};
use crate::git::exec::run as git;
use crate::git::hooks;
use crate::git::stream::{self, Ended};
use crate::git::{changes, unpushed};
use crate::state::AppState;
use crate::store::{local_repos, settings};

type CommandResult<T> = Result<T, AppError>;

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RunOutcome {
    Passed,
    Failed,
    Cancelled,
    TimedOut,
}

/// The result of one commit, push or pull. A hook that fails is a normal result here, not an error.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct GitRun {
    pub op_id: String,
    /// `commit`, `push` or `pull`.
    pub op: String,
    pub outcome: RunOutcome,
    pub exit_code: Option<i32>,
    pub failure: Option<FailureKind>,
    /// The hook that failed, when it is known.
    pub hook: Option<String>,
    /// Everything git and the hooks printed, in order.
    pub output: String,
    pub elapsed_ms: u32,
    /// The new commit, after a commit.
    pub sha: Option<String>,
    /// What `post-commit` hooks printed after a commit.
    pub post_output: Option<String>,
    /// The branch and remote of a push.
    pub branch: Option<String>,
    pub remote: Option<String>,
    pub pushed_commits: Option<u32>,
    pub new_branch: bool,
    pub set_upstream: bool,
    /// The page the host offered for opening a pull request, read from the push output.
    pub pull_request_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitRequest {
    pub summary: String,
    pub description: String,
    pub co_authors: Vec<String>,
    /// Skip the `pre-commit` and `commit-msg` hooks. The UI asks the user first.
    pub no_verify: bool,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PushRequest {
    /// Use `--force-with-lease`. The UI asks the user first.
    pub force_with_lease: bool,
    /// Skip the `pre-push` hook. The UI asks the user first.
    pub no_verify: bool,
    /// Publish the branch and track it, even when it already tracks something.
    pub set_upstream: bool,
}

async fn repo_path(state: &State<'_, AppState>, repo_id: i32) -> CommandResult<PathBuf> {
    let repo = local_repos::find(state.db().await?, repo_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("local repo {repo_id}")))?;
    Ok(PathBuf::from(repo.path))
}

/// The silence limit the user chose in Settings.
pub(crate) async fn inactivity(state: &State<'_, AppState>) -> std::time::Duration {
    let saved = match state.db().await {
        Ok(db) => settings::all(db).await.unwrap_or_default(),
        Err(_) => Default::default(),
    };
    let secs = saved
        .get("gitHookTimeoutSecs")
        .and_then(|value| value.trim().parse::<u64>().ok())
        .unwrap_or(stream::DEFAULT_INACTIVITY_SECS);
    stream::set_inactivity_secs(secs);
    std::time::Duration::from_secs(secs)
}

/// The names of the hooks that can stop this kind of operation.
async fn hooks_for(repo: &Path, op: &str) -> Vec<String> {
    let wanted: &[&str] = match op {
        "commit" => &["pre-commit", "commit-msg", "prepare-commit-msg"],
        "push" => &["pre-push"],
        _ => &[],
    };
    if wanted.is_empty() {
        return Vec::new();
    }
    hooks::detect(repo)
        .await
        .map(|found| {
            found
                .hooks
                .into_iter()
                .filter(|hook| hook.executable && wanted.contains(&hook.name.as_str()))
                .map(|hook| hook.name)
                .collect()
        })
        .unwrap_or_default()
}

fn blank(op_id: &str, op: &str) -> GitRun {
    GitRun {
        op_id: op_id.to_owned(),
        op: op.to_owned(),
        outcome: RunOutcome::Passed,
        exit_code: Some(0),
        failure: None,
        hook: None,
        output: String::new(),
        elapsed_ms: 0,
        sha: None,
        post_output: None,
        branch: None,
        remote: None,
        pushed_commits: None,
        new_branch: false,
        set_upstream: false,
        pull_request_url: None,
    }
}

/// Run git, streaming, and turn the result into a `GitRun`.
pub(crate) async fn execute(
    app: &AppHandle,
    repo: &Path,
    op_id: &str,
    op: &str,
    args: Vec<String>,
    limit: std::time::Duration,
) -> CommandResult<GitRun> {
    let done = stream::run_streamed(Some(app), Some(op_id), repo, &args, limit)
        .await
        .map_err(AppError::Git)?;
    let mut run = blank(op_id, op);
    run.exit_code = done.code;
    run.elapsed_ms = u32::try_from(done.elapsed_ms).unwrap_or(u32::MAX);
    run.outcome = match done.ended {
        Ended::Cancelled => RunOutcome::Cancelled,
        Ended::TimedOut => RunOutcome::TimedOut,
        Ended::Exited if done.code == Some(0) => RunOutcome::Passed,
        Ended::Exited => RunOutcome::Failed,
    };
    if run.outcome == RunOutcome::Failed {
        let names = hooks_for(repo, op).await;
        let found = checks::classify(op, &done.output, &names);
        run.failure = Some(found.kind);
        run.hook = found.hook;
    }
    run.output = done.output;
    Ok(run)
}

/// Commit what is staged. Hooks run and stream. A failed hook leaves no commit behind.
#[tauri::command]
#[specta::specta]
pub async fn commit_changes(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: i32,
    op_id: String,
    request: CommitRequest,
) -> CommandResult<GitRun> {
    let path = repo_path(&state, repo_id).await?;
    let args = changes::commit_args(
        &request.summary,
        &request.description,
        &request.co_authors,
        request.no_verify,
    )?;
    let limit = inactivity(&state).await;
    let mut run = execute(&app, &path, &op_id, "commit", args, limit).await?;
    if run.outcome == RunOutcome::Passed {
        run.sha = git(&path, &["rev-parse", "HEAD"], &[]).await.ok().map(|sha| sha.trim().to_owned());
        let post = checks::post_commit_output(&run.output);
        run.post_output = (!post.is_empty()).then_some(post);
    }
    Ok(run)
}

/// The remote a new branch should be pushed to: the one the user set for this branch, the
/// repo's push default, `origin`, or the only remote there is.
async fn choose_remote(repo: &Path, branch: &str) -> AppResult<String> {
    for key in [
        format!("branch.{branch}.pushRemote"),
        "remote.pushDefault".to_owned(),
        format!("branch.{branch}.remote"),
    ] {
        if let Ok(value) = git(repo, &["config", "--get", &key], &[1]).await {
            let value = value.trim();
            // A remote of `.` means a local branch, which is no place to push.
            if !value.is_empty() && value != "." {
                return Ok(value.to_owned());
            }
        }
    }
    let remotes = git(repo, &["remote"], &[]).await?;
    let names: Vec<&str> = remotes.lines().map(str::trim).filter(|name| !name.is_empty()).collect();
    if names.contains(&"origin") {
        return Ok("origin".to_owned());
    }
    names.first().map(|name| (*name).to_owned()).ok_or_else(|| {
        AppError::InvalidInput(
            "This repository has no remote to push to. Add one from the branch menu first.".to_owned(),
        )
    })
}

static PULL_REQUEST_LINK: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"https?://\S+").expect("a fixed pattern is valid")
});

/// The link a host prints after a push for opening a pull or merge request.
fn pull_request_link(output: &str) -> Option<String> {
    output
        .lines()
        .map(checks::strip_ansi)
        .filter(|line| line.contains("remote:"))
        .filter_map(|line| PULL_REQUEST_LINK.find(&line).map(|found| found.as_str().to_owned()))
        .find(|url| {
            ["/pull/new", "merge_requests/new", "pullrequestcreate", "/compare/", "pull-requests/new"]
                .iter()
                .any(|needle| url.contains(needle))
        })
}

/// Push the current branch. A branch with no upstream is published and starts tracking. This is a
/// user action, never a background write.
#[tauri::command]
#[specta::specta]
pub async fn push_branch(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: i32,
    op_id: String,
    request: PushRequest,
) -> CommandResult<GitRun> {
    let path = repo_path(&state, repo_id).await?;
    let status = changes::status(&path).await?;
    let branch = status.branch.clone().ok_or_else(|| {
        AppError::InvalidInput("HEAD is detached. Switch to a branch first.".to_owned())
    })?;
    let publish = status.upstream.is_none() || request.set_upstream;
    let remote = if publish {
        choose_remote(&path, &branch).await?
    } else {
        status.upstream.as_deref().and_then(|upstream| upstream.split('/').next()).unwrap_or("origin").to_owned()
    };
    let to_push = if status.upstream.is_some() {
        status.ahead
    } else {
        let probe = path.clone();
        tokio::task::spawn_blocking(move || unpushed::unpushed(&probe))
            .await
            .ok()
            .and_then(Result::ok)
            .map_or(0, |found| u32::try_from(found.commits.len()).unwrap_or(0))
    };

    let mut args = vec!["push".to_owned(), "--progress".to_owned()];
    if request.force_with_lease {
        args.push("--force-with-lease".to_owned());
    }
    if request.no_verify {
        args.push("--no-verify".to_owned());
    }
    if publish {
        args.extend(["-u".to_owned(), remote.clone(), branch.clone()]);
    }
    let limit = inactivity(&state).await;
    let mut run = execute(&app, &path, &op_id, "push", args, limit).await?;
    run.branch = Some(branch);
    run.remote = Some(remote);
    run.set_upstream = publish;
    if run.outcome == RunOutcome::Passed {
        run.pushed_commits = Some(to_push);
        run.new_branch = run.output.contains("[new branch]") || status.upstream.is_none();
        run.pull_request_url = pull_request_link(&run.output);
    }
    Ok(run)
}

/// Bring the branch up to date with its upstream. Fast-forward only, unless `rebase` is set. A
/// rebase that hits a conflict is stopped, so the repo is not left in the middle of one.
#[tauri::command]
#[specta::specta]
pub async fn pull_branch(
    app: AppHandle,
    state: State<'_, AppState>,
    repo_id: i32,
    op_id: String,
    rebase: bool,
) -> CommandResult<GitRun> {
    let path = repo_path(&state, repo_id).await?;
    let args = vec![
        "pull".to_owned(),
        "--progress".to_owned(),
        if rebase { "--rebase" } else { "--ff-only" }.to_owned(),
    ];
    let limit = inactivity(&state).await;
    let run = execute(&app, &path, &op_id, "pull", args, limit).await?;
    if rebase && run.outcome != RunOutcome::Passed {
        // Fails when no rebase is in progress, which is fine.
        let _ = git(&path, &["rebase", "--abort"], &[]).await;
    }
    Ok(run)
}

/// Stop a running commit, push or pull, and everything its hooks started.
#[tauri::command]
#[specta::specta]
pub fn cancel_git_op(op_id: String) {
    stream::cancel(&op_id);
}

/// The hooks and checks this repo runs.
#[tauri::command]
#[specta::specta]
pub async fn get_repo_hooks(
    state: State<'_, AppState>,
    repo_id: i32,
) -> CommandResult<hooks::RepoHooks> {
    hooks::detect(&repo_path(&state, repo_id).await?).await
}

/// Read hook output into steps and file locations. Pure text work, so it can run while output streams.
#[tauri::command]
#[specta::specta]
pub async fn parse_git_output(output: String, state: RunState) -> ParsedChecks {
    checks::parse(&output, state)
}

/// File names that may hold secrets. Their contents never go to a model, not even a few lines.
fn looks_secret(name: &str) -> bool {
    let low = name.to_lowercase();
    low.starts_with(".env")
        || low.starts_with("id_rsa")
        || low.starts_with("id_ed25519")
        || low.contains("secret")
        || low.contains("credential")
        || [".pem", ".key", ".p12", ".pfx", ".keystore", ".kdbx"].iter().any(|end| low.ends_with(end))
}

/// A few numbered lines around a reported location, for explaining a failure. Only files inside the
/// repo, never ones that look like they hold secrets, and never more than a small window.
#[tauri::command]
#[specta::specta]
pub async fn read_context_lines(
    state: State<'_, AppState>,
    repo_id: i32,
    path: String,
    line: u32,
    radius: u32,
) -> CommandResult<Option<String>> {
    let repo = repo_path(&state, repo_id).await?;
    tokio::task::spawn_blocking(move || {
        let candidate = PathBuf::from(&path);
        let full = if candidate.is_absolute() { candidate } else { repo.join(candidate) };
        let (Ok(full), Ok(root)) = (full.canonicalize(), repo.canonicalize()) else {
            return Ok(None);
        };
        let name = full.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default();
        if !full.starts_with(&root) || looks_secret(&name) || line == 0 {
            return Ok(None);
        }
        let meta = std::fs::metadata(&full)?;
        if !meta.is_file() || meta.len() > 2 * 1024 * 1024 {
            return Ok(None);
        }
        let Ok(text) = std::fs::read_to_string(&full) else { return Ok(None) };
        let radius = radius.clamp(1, 6) as usize;
        let first = (line as usize).saturating_sub(radius).max(1);
        let window: Vec<String> = text
            .lines()
            .enumerate()
            .skip(first - 1)
            .take(radius * 2 + 1)
            .map(|(index, text)| format!("{}: {}", index + 1, text.chars().take(200).collect::<String>()))
            .collect();
        Ok((!window.is_empty()).then(|| window.join("
")))
    })
    .await
    .map_err(|error| AppError::Git(error.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_pull_request_link() {
        let output = "remote: Create a pull request for 'feat/x' on GitHub by visiting:\nremote:      https://github.com/a/b/pull/new/feat/x\nremote:\n";
        assert_eq!(pull_request_link(output).as_deref(), Some("https://github.com/a/b/pull/new/feat/x"));
        assert!(looks_secret(".env.local") && looks_secret("server.pem") && !looks_secret("main.rs"));
        assert_eq!(pull_request_link("remote: Resolving deltas: 100%\n"), None);
    }
}
