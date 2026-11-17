use std::path::Path;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::git::repo;

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum RangeKind {
    /// The branch has an upstream: `@{upstream}..HEAD`.
    Upstream,
    /// No upstream: `merge-base(HEAD, default branch)..HEAD`.
    DefaultBranch,
    /// No upstream and no default branch to compare with.
    NoBase,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    pub sha: String,
    pub short_sha: String,
    pub summary: String,
    pub body: String,
    pub author: String,
    /// Commit time in Unix seconds.
    pub committed_at: f64,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Unpushed {
    /// `None` when HEAD is detached.
    pub branch: Option<String>,
    pub range: RangeKind,
    /// The ref the range starts from, for example `origin/main`.
    pub base: Option<String>,
    pub commits: Vec<CommitInfo>,
    /// `true` when more commits exist than `MAX_COMMITS`.
    pub truncated: bool,
}

/// The most commits one list returns. A branch with no remote can hold thousands.
const MAX_COMMITS: usize = 300;

fn git_err(error: impl std::fmt::Display) -> AppError {
    AppError::Git(error.to_string())
}

/// Find the default branch: the remote HEAD first, then `main`, then `master`.
fn default_branch_ref(repo: &gix::Repository, own_branch: Option<&str>) -> Option<String> {
    let candidates = [
        "refs/remotes/origin/HEAD",
        "refs/remotes/origin/main",
        "refs/remotes/origin/master",
        "refs/heads/main",
        "refs/heads/master",
    ];
    // The branch itself is no base: it would hide every commit.
    let own = own_branch.map(|branch| format!("refs/heads/{branch}"));
    candidates
        .into_iter()
        .filter(|name| own.as_deref() != Some(*name))
        .find(|name| matches!(repo.try_find_reference(*name), Ok(Some(_))))
        .map(str::to_owned)
}

fn short_ref_name(full: &str) -> String {
    full.strip_prefix("refs/remotes/")
        .or_else(|| full.strip_prefix("refs/heads/"))
        .unwrap_or(full)
        .to_owned()
}

/// List the commits that are not pushed yet, newest first.
pub fn unpushed(path: &Path) -> AppResult<Unpushed> {
    let repo = repo::open(path)?;
    let head = match repo.head_id() {
        Ok(id) => id.detach(),
        // A repo with no commits has nothing to review.
        Err(_) => {
            return Ok(Unpushed {
                branch: None,
                range: RangeKind::NoBase,
                base: None,
                commits: Vec::new(),
                truncated: false,
            });
        }
    };
    let head_name = repo.head_name().map_err(git_err)?;
    let branch = head_name.as_ref().map(|name| name.shorten().to_string());

    let upstream = head_name.as_ref().and_then(|name| {
        repo.branch_remote_tracking_ref_name(name.as_ref(), gix::remote::Direction::Fetch)
            .and_then(Result::ok)
            .map(|full| full.as_bstr().to_string())
    });

    let (range, base_ref) = match upstream {
        Some(full) if matches!(repo.try_find_reference(full.as_str()), Ok(Some(_))) => {
            (RangeKind::Upstream, Some(full))
        }
        _ => match default_branch_ref(&repo, branch.as_deref()) {
            Some(full) => (RangeKind::DefaultBranch, Some(full)),
            None => (RangeKind::NoBase, None),
        },
    };

    let mut base_id = None;
    if let Some(full) = &base_ref {
        let mut reference = repo
            .find_reference(full.as_str())
            .map_err(git_err)?;
        let target = reference.peel_to_id().map_err(git_err)?.detach();
        base_id = match range {
            RangeKind::Upstream => Some(target),
            // Unrelated histories have no merge base. Then every commit counts as unpushed.
            _ => repo
                .merge_base(head, target)
                .ok()
                .flatten()
                .map(|id| id.detach()),
        };
    }

    let mut walk = repo.rev_walk([head]);
    if let Some(base) = base_id {
        walk = walk.with_hidden([base]);
    }
    let mut commits = Vec::new();
    let mut truncated = false;
    for info in walk.all().map_err(git_err)? {
        if commits.len() == MAX_COMMITS {
            truncated = true;
            break;
        }
        let info = info.map_err(git_err)?;
        commits.push(commit_info(&info.object().map_err(git_err)?)?);
    }

    Ok(Unpushed {
        branch,
        range,
        base: base_ref.map(|full| short_ref_name(&full)),
        commits,
        truncated,
    })
}

/// Read the fields the UI shows for one commit.
pub fn commit_info(commit: &gix::Commit<'_>) -> AppResult<CommitInfo> {
    let message = commit.message().map_err(git_err)?;
    let author = commit.author().map_err(git_err)?;
    let sha = commit.id.to_string();
    Ok(CommitInfo {
        short_sha: sha.chars().take(7).collect(),
        sha,
        summary: message.summary().to_string(),
        body: message
            .body()
            .map(|body| body.without_trailer().to_string())
            .unwrap_or_default(),
        author: author.name.to_string(),
        committed_at: author.time().map(|time| time.seconds as f64).unwrap_or(0.0),
    })
}
