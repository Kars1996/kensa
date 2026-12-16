use std::path::{Path, PathBuf};

use crate::error::{AppError, AppResult};

use super::meta::{load_meta, worktree_of};
use super::{REMOTE, Strategy};

/// The arguments of the commit that ends the merge, or of the step that continues a rebase.
pub fn commit_args(strategy: Strategy, message: &str, no_verify: bool) -> AppResult<Vec<String>> {
    let mut args: Vec<String> = Vec::new();
    match strategy {
        Strategy::Merge => {
            if message.trim().is_empty() {
                return Err(AppError::InvalidInput(
                    "Write a message for the merge commit.".to_owned(),
                ));
            }
            args.extend([
                "commit".to_owned(),
                "-m".to_owned(),
                message.trim().to_owned(),
            ]);
        }
        Strategy::Rebase => {
            args.extend([
                "-c".to_owned(),
                "core.editor=true".to_owned(),
                "rebase".to_owned(),
                "--continue".to_owned(),
            ]);
        }
    }
    if no_verify && strategy == Strategy::Merge {
        args.push("--no-verify".to_owned());
    }
    Ok(args)
}

/// The arguments of the push of the result to the source branch. A merge only adds a commit, so no
/// force is needed. A rebase rewrites history, so it uses a lease on the tip the session started from.
pub fn push_args(
    meta_source: &str,
    strategy: Strategy,
    source_sha: &str,
    no_verify: bool,
) -> Vec<String> {
    let mut args = vec!["push".to_owned(), "--progress".to_owned()];
    if strategy == Strategy::Rebase {
        args.push(format!(
            "--force-with-lease=refs/heads/{meta_source}:{source_sha}"
        ));
    }
    if no_verify {
        args.push("--no-verify".to_owned());
    }
    args.push(REMOTE.to_owned());
    args.push(format!("HEAD:refs/heads/{meta_source}"));
    args
}

/// What the commands layer needs to run the commit and the push through the streaming runner.
pub struct Plan {
    pub dir: PathBuf,
    pub args: Vec<String>,
}

pub fn commit_plan(data_dir: &Path, id: &str, message: &str, no_verify: bool) -> AppResult<Plan> {
    let meta = load_meta(data_dir, id)?;
    Ok(Plan {
        dir: worktree_of(data_dir, id),
        args: commit_args(meta.strategy, message, no_verify)?,
    })
}

pub fn push_plan(data_dir: &Path, id: &str, no_verify: bool) -> AppResult<Plan> {
    let meta = load_meta(data_dir, id)?;
    Ok(Plan {
        dir: worktree_of(data_dir, id),
        args: push_args(
            &meta.source_branch,
            meta.strategy,
            &meta.source_sha,
            no_verify,
        ),
    })
}
