use std::path::Path;

use crate::error::{AppError, AppResult};
use crate::git::exec::run as git_read;
use crate::util::now_secs;

use super::meta::{check_branch, load_meta, Meta, root, save_meta, session_id, worktree_of};
use super::status::{clear_readonly, describe, remove, rename_lines, status, unmerged};
use super::{ConflictStatus, REMOTE, rev, Strategy, style, write};

pub struct Prepare<'a> {
    pub data_dir: &'a Path,
    pub repo_id: i32,
    pub repo: &'a Path,
    pub source: &'a str,
    pub target: &'a str,
    pub strategy: Strategy,
    pub diff3: bool,
    /// Throw an earlier session of this request away and start again.
    pub restart: bool,
}

/// Fetch both branches, make the worktree at the source tip and start the merge. A session that
/// exists for the same request and way is reused, so the work in it is not lost.
pub async fn prepare(request: Prepare<'_>) -> AppResult<ConflictStatus> {
    let Prepare {
        data_dir,
        repo_id,
        repo,
        source,
        target,
        strategy,
        diff3,
        restart,
    } = request;
    check_branch(source)?;
    check_branch(target)?;
    let id = session_id(repo_id, source, target);

    // Fetch first. A failure here is usually sign-in or network, and the old session stays.
    let refspecs = [
        format!("+refs/heads/{source}:refs/remotes/{REMOTE}/{source}"),
        format!("+refs/heads/{target}:refs/remotes/{REMOTE}/{target}"),
    ];
    let mut fetch = vec!["fetch", "--no-tags", REMOTE];
    fetch.extend(refspecs.iter().map(String::as_str));
    write(repo, &fetch, &[]).await?;
    let source_sha = rev(repo, &format!("refs/remotes/{REMOTE}/{source}"))
        .await
        .ok_or_else(|| AppError::NotFound(format!("the branch {source} on {REMOTE}")))?;
    let target_sha = rev(repo, &format!("refs/remotes/{REMOTE}/{target}"))
        .await
        .ok_or_else(|| AppError::NotFound(format!("the branch {target} on {REMOTE}")))?;

    let dir = worktree_of(data_dir, &id);
    if let Ok(existing) = load_meta(data_dir, &id) {
        let usable = dir.join(".git").exists()
            && existing.strategy == strategy
            && existing.repo_path == repo.to_string_lossy()
            && !restart;
        if usable {
            return status(data_dir, &id).await;
        }
        remove(data_dir, &id).await?;
    } else if dir.exists() {
        remove(data_dir, &id).await?;
    }

    std::fs::create_dir_all(root(data_dir))?;
    let dir_text = dir.to_string_lossy().into_owned();
    write(
        repo,
        &["worktree", "add", "--detach", &dir_text, &source_sha],
        &[],
    )
    .await?;
    let started = start(&dir, strategy, diff3, target).await;
    let output = match started {
        Ok(output) => output,
        Err(error) => {
            let _ = remove_dir_only(repo, &dir).await;
            return Err(error);
        }
    };

    let open = unmerged(&dir).await?;
    let renamed = rename_lines(&output);
    let mut files = Vec::new();
    for (path, mask) in &open {
        files.push(describe(&dir, path, *mask, strategy, &renamed).await);
    }
    let meta = Meta {
        id: id.clone(),
        repo_id,
        repo_path: repo.to_string_lossy().into_owned(),
        source_branch: source.to_owned(),
        target_branch: target.to_owned(),
        strategy,
        diff3,
        source_sha,
        target_sha,
        created_at: now_secs() as u64,
        files,
    };
    save_meta(data_dir, &meta)?;
    status(data_dir, &id).await
}

async fn remove_dir_only(repo: &Path, dir: &Path) {
    let _ = git_read(
        repo,
        &["worktree", "remove", "--force", &dir.to_string_lossy()],
        &[],
    )
    .await;
    if dir.exists() {
        clear_readonly(dir);
        let _ = std::fs::remove_dir_all(dir);
    }
    let _ = git_read(repo, &["worktree", "prune"], &[]).await;
}

/// Run the merge or the rebase. Exit code 1 means conflicts, which is what the user came for.
async fn start(dir: &Path, strategy: Strategy, diff3: bool, target: &str) -> AppResult<String> {
    let upstream = format!("{REMOTE}/{target}");
    let (_, output) = match strategy {
        Strategy::Merge => {
            write(
                dir,
                &[
                    "-c",
                    style(diff3),
                    "merge",
                    "--no-commit",
                    "--no-ff",
                    &upstream,
                ],
                &[1],
            )
            .await?
        }
        Strategy::Rebase => write(dir, &["-c", style(diff3), "rebase", &upstream], &[1]).await?,
    };
    Ok(output)
}
