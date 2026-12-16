//! Resolving the conflicts of a request on the user's machine. A throwaway worktree in the app data
//! folder holds the merge (or the rebase), so the user's own folder is never touched. The
//! worktree stays until the result is pushed or the user gives up. A small JSON file beside it
//! remembers what the session is, so a restart of the app finds it again.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::git::checks::FailureKind;
use crate::git::exec::run as git_read;
use crate::git::stream::Ended;
use crate::git::{checks, stream};

mod file;
mod meta;
mod plan;
mod prepare;
mod status;
#[cfg(test)]
mod tests;

pub use file::{choose, choose_all, file, reopen, save};
pub use plan::{commit_plan, push_plan};
pub use prepare::{Prepare, prepare};
pub use status::{cleanup_stale, remove, status};

/// Files above this size are not shown in the editor. The user picks a side for them.
const BIG_FILE: u64 = 1024 * 1024;

/// A session nobody touched for this long is removed when the app starts.
const STALE_AFTER: Duration = Duration::from_secs(14 * 24 * 3600);

const REMOTE: &str = "origin";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Strategy {
    /// One merge commit that brings the target into the source branch.
    Merge,
    /// Replay the source commits on the target. Conflicts arrive commit by commit.
    Rebase,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ConflictKind {
    BothModified,
    BothAdded,
    /// The source branch deleted the file and the target changed it.
    DeletedBySource,
    /// The target deleted the file and the source changed it.
    DeletedByTarget,
    BothDeleted,
    Rename,
}

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    /// Some files still have conflicts.
    Resolving,
    /// Every file is resolved. The next step is the commit.
    ReadyToCommit,
    /// The commit exists in the worktree and is not pushed yet.
    Committed,
    /// The target is already part of the source. There is nothing to do.
    UpToDate,
}

/// The session, as the UI needs to name it.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConflictSession {
    pub id: String,
    pub repo_id: i32,
    pub source_branch: String,
    pub target_branch: String,
    pub strategy: Strategy,
    pub diff3: bool,
    pub source_sha: String,
    pub target_sha: String,
    /// The worktree folder.
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConflictFileInfo {
    pub path: String,
    pub kind: ConflictKind,
    pub binary: bool,
    pub too_large: bool,
    pub resolved: bool,
    /// How many conflicts are left in a text file.
    pub hunks: u32,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConflictStatus {
    pub session: ConflictSession,
    pub phase: Phase,
    pub files: Vec<ConflictFileInfo>,
    pub resolved: u32,
    pub total: u32,
    /// The step of a rebase that is in progress, and how many there are.
    pub step: Option<u32>,
    pub steps: Option<u32>,
    /// The remote branches moved after the session started.
    pub stale: bool,
    pub merge_message: String,
    /// The commit at the tip of the worktree.
    pub head: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Segment {
    Text {
        lines: Vec<String>,
    },
    #[serde(rename_all = "camelCase")]
    Conflict {
        id: u32,
        source: Vec<String>,
        target: Vec<String>,
        base: Option<Vec<String>>,
        source_label: String,
        target_label: String,
        start_line: u32,
    },
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConflictFileContent {
    pub path: String,
    pub kind: ConflictKind,
    pub resolved: bool,
    pub binary: bool,
    pub too_large: bool,
    pub crlf: bool,
    pub base: Option<String>,
    pub source: Option<String>,
    pub target: Option<String>,
    /// The file in the worktree, with markers where it is not resolved.
    pub merged: String,
    pub segments: Vec<Segment>,
}

/// Run git for a write with the silence timeout, never a fixed one.
async fn write(dir: &Path, args: &[&str], ok: &[i32]) -> AppResult<(i32, String)> {
    let args: Vec<String> = args.iter().map(|arg| (*arg).to_owned()).collect();
    let done = stream::run_streamed(None, None, dir, &args, stream::inactivity())
        .await
        .map_err(AppError::Git)?;
    match done.ended {
        Ended::TimedOut => Err(AppError::Git(
            "git stopped: nothing was printed for a long time".to_owned(),
        )),
        Ended::Cancelled => Err(AppError::Git("git was cancelled".to_owned())),
        Ended::Exited => {
            let code = done.code.unwrap_or(-1);
            if code != 0 && !ok.contains(&code) {
                Err(typed(done.output.trim()))
            } else {
                Ok((code, done.output))
            }
        }
    }
}

/// An error with a code the UI can act on: a sign-in problem or no network.
fn typed(message: &str) -> AppError {
    let text = if message.is_empty() {
        "git failed".to_owned()
    } else {
        message.to_owned()
    };
    match checks::classify("pull", message, &[]).kind {
        FailureKind::Auth => AppError::Unauthorized(text),
        FailureKind::Network => AppError::Network(text),
        _ => AppError::Git(text),
    }
}

fn style(diff3: bool) -> &'static str {
    if diff3 {
        "merge.conflictStyle=diff3"
    } else {
        "merge.conflictStyle=merge"
    }
}

async fn git_dir(dir: &Path) -> AppResult<PathBuf> {
    let text = git_read(dir, &["rev-parse", "--absolute-git-dir"], &[]).await?;
    Ok(PathBuf::from(text.trim()))
}

async fn rev(dir: &Path, name: &str) -> Option<String> {
    let text = git_read(dir, &["rev-parse", "--verify", "--quiet", name], &[1])
        .await
        .ok()?;
    let sha = text.trim().to_owned();
    (!sha.is_empty()).then_some(sha)
}
