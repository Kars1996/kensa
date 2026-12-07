//! What the history menu does to one commit: revert, cherry-pick, branch, checkout, reset and
//! compare. Each action checks the state itself, because a menu can be stale.
use std::path::Path;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::git::exec::run as git;

/// How `git reset` treats the index and the files.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ResetMode {
    /// Move the branch only. The changes of the dropped commits stay staged.
    Soft,
    /// Move the branch and unstage. The changes stay in the files.
    Mixed,
    /// Move the branch and make the files match. Uncommitted work is lost.
    Hard,
}

impl ResetMode {
    fn flag(self) -> &'static str {
        match self {
            Self::Soft => "--soft",
            Self::Mixed => "--mixed",
            Self::Hard => "--hard",
        }
    }
}

/// What a commit's menu needs to know before it offers an action.
#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CommitState {
    /// Uncommitted changes exist, so an action that moves files would mix with them.
    pub dirty: bool,
    pub merge: bool,
    /// Some remote branch holds this commit, so others may have it.
    pub pushed: bool,
    pub head: bool,
}

#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RevertPreview {
    /// The files the commit changed, which the revert changes back.
    pub files: Vec<String>,
    /// Files that would conflict on the current branch. Empty when git could not tell.
    pub conflicts: Vec<String>,
    /// `false` when git is too old to dry-run, so the conflicts are unknown.
    pub checked: bool,
    pub merge: bool,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ResetPreview {
    /// Commits the branch gives up.
    pub dropped: u32,
    /// How many of those a remote branch holds.
    pub pushed: u32,
    pub dirty: bool,
    /// The target is on the current branch. A reset to anything else is refused.
    pub on_branch: bool,
}

async fn is_dirty(repo: &Path) -> AppResult<bool> {
    let text = git(repo, &["status", "--porcelain", "--untracked-files=no"], &[]).await?;
    Ok(!text.trim().is_empty())
}

async fn resolve(repo: &Path, rev: &str) -> AppResult<String> {
    let spec = format!("{rev}^{{commit}}");
    let text = git(repo, &["rev-parse", "--verify", "--end-of-options", spec.as_str()], &[]).await?;
    Ok(text.trim().to_owned())
}

async fn parent_count(repo: &Path, sha: &str) -> AppResult<usize> {
    let text = git(repo, &["rev-list", "--parents", "-n", "1", sha], &[]).await?;
    Ok(text.split_whitespace().count().saturating_sub(1))
}

async fn is_pushed(repo: &Path, sha: &str) -> bool {
    git(repo, &["for-each-ref", "--count=1", "--contains", sha, "refs/remotes"], &[])
        .await
        .is_ok_and(|text| !text.trim().is_empty())
}

async fn head_sha(repo: &Path) -> Option<String> {
    git(repo, &["rev-parse", "--verify", "HEAD"], &[]).await.ok().map(|text| text.trim().to_owned())
}

fn dirty_error() -> AppError {
    AppError::InvalidInput(
        "You have uncommitted changes. Commit or stash them first, so nothing gets mixed up.".to_owned(),
    )
}

pub async fn state(repo: &Path, sha: &str) -> AppResult<CommitState> {
    let sha = resolve(repo, sha).await?;
    let (dirty, parents, pushed, head) = tokio::join!(
        is_dirty(repo),
        parent_count(repo, &sha),
        is_pushed(repo, &sha),
        head_sha(repo)
    );
    Ok(CommitState {
        dirty: dirty?,
        merge: parents? > 1,
        pushed,
        head: head.as_deref() == Some(sha.as_str()),
    })
}

/// The parent a revert or cherry-pick of a merge is taken against: the branch merged into.
fn mainline_args(merge: bool) -> &'static [&'static str] {
    if merge { &["-m", "1"] } else { &[] }
}

/// Dry-run a revert with `merge-tree`, so the files stay untouched.
pub async fn revert_preview(repo: &Path, sha: &str) -> AppResult<RevertPreview> {
    let sha = resolve(repo, sha).await?;
    let parents = parent_count(repo, &sha).await?;
    let files = git(repo, &["show", "--name-only", "--format=", "-m", "--first-parent", &sha], &[])
        .await?
        .lines()
        .filter(|line| !line.is_empty())
        .map(str::to_owned)
        .collect();
    let dirty = is_dirty(repo).await?;
    let parent = format!("{sha}^1");
    let base = format!("--merge-base={sha}");
    let merged = if parents == 0 {
        None
    } else {
        git(
            repo,
            &["merge-tree", "--write-tree", "--name-only", "--no-messages", &base, "HEAD", &parent],
            &[1],
        )
        .await
        .ok()
    };
    let (conflicts, checked) = match merged {
        // The first line is the tree. Conflicted paths follow, then a blank line.
        Some(text) => (
            text.lines().skip(1).take_while(|line| !line.is_empty()).map(str::to_owned).collect(),
            true,
        ),
        None => (Vec::new(), false),
    };
    Ok(RevertPreview { files, conflicts, checked, merge: parents > 1, dirty })
}

/// Add a commit that undoes `sha`. A conflict is undone, so the repo is left as it was.
pub async fn revert(repo: &Path, sha: &str) -> AppResult<()> {
    let sha = resolve(repo, sha).await?;
    if is_dirty(repo).await? {
        return Err(dirty_error());
    }
    let merge = parent_count(repo, &sha).await? > 1;
    let mut args = vec!["revert", "--no-edit"];
    args.extend(mainline_args(merge));
    args.push(&sha);
    if let Err(error) = git(repo, &args, &[]).await {
        let conflicted =
            git(repo, &["diff", "--name-only", "--diff-filter=U"], &[]).await.unwrap_or_default();
        let _ = git(repo, &["revert", "--abort"], &[]).await;
        let files: Vec<&str> = conflicted.lines().filter(|line| !line.is_empty()).collect();
        return Err(if files.is_empty() {
            error
        } else {
            AppError::Git(format!(
                "The revert conflicts with later changes in {}. Nothing was changed.",
                files.join(", ")
            ))
        });
    }
    Ok(())
}

/// Apply one commit on top of the current branch. A conflict is undone.
pub async fn cherry_pick(repo: &Path, sha: &str) -> AppResult<()> {
    let sha = resolve(repo, sha).await?;
    if is_dirty(repo).await? {
        return Err(dirty_error());
    }
    let merge = parent_count(repo, &sha).await? > 1;
    let mut args = vec!["cherry-pick"];
    args.extend(mainline_args(merge));
    args.push(&sha);
    if let Err(error) = git(repo, &args, &[]).await {
        let _ = git(repo, &["cherry-pick", "--abort"], &[]).await;
        return Err(error);
    }
    Ok(())
}

async fn ensure_clean_unless_head(repo: &Path, sha: &str) -> AppResult<()> {
    if head_sha(repo).await.as_deref() != Some(sha) && is_dirty(repo).await? {
        return Err(dirty_error());
    }
    Ok(())
}

/// Start a branch at `sha` and switch to it.
pub async fn branch_here(repo: &Path, name: &str, sha: &str) -> AppResult<()> {
    let name = name.trim();
    if name.is_empty() {
        return Err(AppError::InvalidInput("A branch needs a name.".to_owned()));
    }
    git(repo, &["check-ref-format", "--branch", name], &[])
        .await
        .map_err(|_| AppError::InvalidInput(format!("\"{name}\" is not a valid branch name.")))?;
    let sha = resolve(repo, sha).await?;
    ensure_clean_unless_head(repo, &sha).await?;
    git(repo, &["switch", "-c", name, &sha], &[]).await?;
    Ok(())
}

/// Look at `sha` with HEAD detached. Nothing on any branch moves.
pub async fn checkout(repo: &Path, sha: &str) -> AppResult<()> {
    let sha = resolve(repo, sha).await?;
    ensure_clean_unless_head(repo, &sha).await?;
    git(repo, &["switch", "--detach", &sha], &[]).await?;
    Ok(())
}

pub async fn reset_preview(repo: &Path, sha: &str) -> AppResult<ResetPreview> {
    let sha = resolve(repo, sha).await?;
    let on_branch = git(repo, &["merge-base", "--is-ancestor", &sha, "HEAD"], &[]).await.is_ok();
    let range = format!("{sha}..HEAD");
    let count = |not_remote: bool| {
        let mut args: Vec<String> = ["rev-list", "--count", range.as_str()].map(str::to_owned).to_vec();
        if not_remote {
            args.extend(["--not", "--remotes"].map(str::to_owned));
        }
        async move { git(repo, &args, &[]).await.map(|text| text.trim().parse::<u32>().unwrap_or(0)) }
    };
    let (dropped, local_only, dirty) = tokio::join!(count(false), count(true), is_dirty(repo));
    let dropped = dropped?;
    Ok(ResetPreview {
        dropped,
        pushed: dropped.saturating_sub(local_only?),
        dirty: dirty?,
        on_branch,
    })
}

/// Move the current branch to `sha`. The caller must say it knows about pushed commits and about
/// uncommitted work a hard reset would lose.
pub async fn reset(
    repo: &Path,
    sha: &str,
    mode: ResetMode,
    allow_pushed: bool,
    discard_changes: bool,
) -> AppResult<()> {
    let preview = reset_preview(repo, sha).await?;
    if !preview.on_branch {
        return Err(AppError::InvalidInput("That commit is not on the current branch.".to_owned()));
    }
    if preview.pushed > 0 && !allow_pushed {
        return Err(AppError::InvalidInput(
            "That would drop commits that are already pushed. Confirm that first.".to_owned(),
        ));
    }
    if mode == ResetMode::Hard && preview.dirty && !discard_changes {
        return Err(AppError::InvalidInput(
            "A hard reset would throw away your uncommitted changes. Confirm that first.".to_owned(),
        ));
    }
    let sha = resolve(repo, sha).await?;
    git(repo, &["reset", mode.flag(), &sha], &[]).await?;
    Ok(())
}

/// What changes from `sha` to the commit you are on, as one patch.
pub async fn compare_with_head(repo: &Path, sha: &str) -> AppResult<String> {
    let sha = resolve(repo, sha).await?;
    git(repo, &["diff", "-M", "--no-ext-diff", "--unified=3", &sha, "HEAD"], &[]).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(dir: &Path, args: &[&str]) -> String {
        let out = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "user.name=Ada", "-c", "user.email=ada@t", "-c", "commit.gpgsign=false"])
            .args(args)
            .output()
            .unwrap();
        assert!(out.status.success(), "{args:?}: {}", String::from_utf8_lossy(&out.stderr));
        String::from_utf8_lossy(&out.stdout).trim().to_owned()
    }

    fn commit_file(dir: &Path, name: &str, text: &str) -> String {
        std::fs::write(dir.join(name), text).unwrap();
        run(dir, &["add", "."]);
        run(dir, &["commit", "-q", "-m", &format!("change {name}")]);
        run(dir, &["rev-parse", "HEAD"])
    }

    fn temp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("kensa-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        run(&dir, &["init", "-q", "-b", "main"]);
        dir
    }

    fn text_of(dir: &Path, name: &str) -> String {
        std::fs::read_to_string(dir.join(name)).unwrap_or_default().replace("\r\n", "\n")
    }

    #[tokio::test]
    async fn reverts_cleanly_and_previews_a_conflict() {
        let dir = temp("revert");
        commit_file(&dir, "a.txt", "one\n");
        let second = commit_file(&dir, "a.txt", "two\n");
        let clean = revert_preview(&dir, &second).await.unwrap();
        assert_eq!(clean.files, vec!["a.txt"]);
        assert!(clean.conflicts.is_empty());
        commit_file(&dir, "a.txt", "three\n");
        let conflicting = revert_preview(&dir, &second).await.unwrap();
        if conflicting.checked {
            assert_eq!(conflicting.conflicts, vec!["a.txt"]);
        }
        // A conflicting revert leaves the tree as it was.
        let error = revert(&dir, &second).await.unwrap_err();
        assert!(error.to_string().contains("conflicts"), "{error}");
        assert_eq!(text_of(&dir, "a.txt"), "three\n");
        assert!(!state(&dir, &second).await.unwrap().dirty);
        let head = state(&dir, "HEAD").await.unwrap();
        assert!(head.head && !head.pushed);
        // A revert of an untouched change adds a commit.
        let added = commit_file(&dir, "b.txt", "b\n");
        revert(&dir, &added).await.unwrap();
        assert!(!dir.join("b.txt").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn guards_a_dirty_tree() {
        let dir = temp("dirty");
        let first = commit_file(&dir, "a.txt", "one\n");
        commit_file(&dir, "a.txt", "two\n");
        std::fs::write(dir.join("a.txt"), "edited\n").unwrap();
        assert!(state(&dir, &first).await.unwrap().dirty);
        assert!(revert(&dir, &first).await.is_err());
        assert!(cherry_pick(&dir, &first).await.is_err());
        assert!(checkout(&dir, &first).await.is_err());
        assert!(branch_here(&dir, "topic", &first).await.is_err());
        // A hard reset needs to be told the changes may go.
        assert!(reset(&dir, &first, ResetMode::Hard, false, false).await.is_err());
        reset(&dir, &first, ResetMode::Hard, false, true).await.unwrap();
        assert_eq!(text_of(&dir, "a.txt"), "one\n");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn resets_in_three_modes_and_counts_pushed_commits() {
        let dir = temp("reset");
        let first = commit_file(&dir, "a.txt", "one\n");
        let second = commit_file(&dir, "a.txt", "two\n");
        commit_file(&dir, "a.txt", "three\n");
        // Fake a remote branch at the second commit.
        run(&dir, &["update-ref", "refs/remotes/origin/main", &second]);
        let preview = reset_preview(&dir, &first).await.unwrap();
        assert_eq!((preview.dropped, preview.pushed, preview.on_branch), (2, 1, true));
        assert!(state(&dir, &second).await.unwrap().pushed);
        assert!(reset(&dir, &first, ResetMode::Soft, false, false).await.is_err());
        reset(&dir, &first, ResetMode::Soft, true, false).await.unwrap();
        assert_eq!(text_of(&dir, "a.txt"), "three\n");
        run(&dir, &["commit", "-q", "-m", "again"]);
        reset(&dir, &first, ResetMode::Mixed, true, false).await.unwrap();
        assert_eq!(text_of(&dir, "a.txt"), "three\n");
        run(&dir, &["commit", "-q", "-a", "-m", "again"]);
        reset(&dir, &first, ResetMode::Hard, true, false).await.unwrap();
        assert_eq!(text_of(&dir, "a.txt"), "one\n");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn branches_checks_out_picks_and_compares() {
        let dir = temp("misc");
        let first = commit_file(&dir, "a.txt", "one\n");
        commit_file(&dir, "a.txt", "two\n");
        let patch = compare_with_head(&dir, &first).await.unwrap();
        assert!(patch.contains("+two"));
        assert!(branch_here(&dir, "bad name", &first).await.is_err());
        branch_here(&dir, "topic", &first).await.unwrap();
        assert_eq!(text_of(&dir, "a.txt"), "one\n");
        let extra = commit_file(&dir, "c.txt", "c\n");
        run(&dir, &["switch", "-q", "main"]);
        cherry_pick(&dir, &extra).await.unwrap();
        assert!(dir.join("c.txt").exists());
        checkout(&dir, &first).await.unwrap();
        assert!(state(&dir, &first).await.unwrap().head);
        let _ = std::fs::remove_dir_all(&dir);
    }
}