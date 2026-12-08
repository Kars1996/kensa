use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::git::exec::run as git;

/// The most branches read at once. A repo can hold thousands, so the rest wait for "show more".
pub const DEFAULT_LIMIT: u32 = 100;
/// The most `git` processes that run at the same time.
const CONCURRENCY: usize = 8;
/// How long an answer is reused. A refresh from the user skips it.
const CACHE_TTL: Duration = Duration::from_secs(30);
/// The hash of the empty tree. A branch with no common history is compared with it.
const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

#[derive(Debug, Clone, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BranchStat {
    /// The name as the user knows it, for example `feat/x` or `origin/feat/x`.
    pub name: String,
    /// The full ref, for example `refs/heads/feat/x`.
    pub full_ref: String,
    pub tip: String,
    pub current: bool,
    pub remote: bool,
    /// The ref the branch is compared with. `None` when the repo has no base.
    pub base: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub files: u32,
    pub added: u32,
    pub removed: u32,
    /// Seconds since the epoch.
    pub last_commit_at: f64,
    pub last_author: String,
    /// `true` when every commit of the branch is already in the base.
    pub merged: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BranchStats {
    pub branches: Vec<BranchStat>,
    /// All branches in the repo, so the page can offer "show more".
    pub total: u32,
    /// The base used for branches without an upstream.
    pub default_base: Option<String>,
    /// `true` when HEAD points at a commit and not at a branch.
    pub detached: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BranchDiff {
    /// The commit where the branch left the base. The "before" side of the diff.
    pub merge_base: String,
    /// The tip of the branch. The "after" side of the diff.
    pub tip: String,
    pub patch: String,
}

struct Ref {
    full_ref: String,
    tip: String,
    upstream: String,
    current: bool,
    last_commit_at: f64,
    last_author: String,
}

fn cache() -> &'static Mutex<HashMap<String, (Instant, BranchStats)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Instant, BranchStats)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn short_name(full_ref: &str) -> &str {
    full_ref
        .strip_prefix("refs/heads/")
        .or_else(|| full_ref.strip_prefix("refs/remotes/"))
        .unwrap_or(full_ref)
}

/// Read every branch with one `git for-each-ref`, newest first.
async fn read_refs(repo: &Path, include_remote: bool) -> AppResult<Vec<Ref>> {
    let mut args = vec![
        "for-each-ref",
        "--sort=-committerdate",
        "--format=%(HEAD)%00%(refname)%00%(objectname)%00%(upstream)%00%(committerdate:unix)%00%(authorname)",
        "refs/heads",
    ];
    if include_remote {
        args.push("refs/remotes");
    }
    let text = git(repo, &args, &[]).await?;
    let mut refs: Vec<Ref> = Vec::new();
    for line in text.lines().filter(|line| !line.is_empty()) {
        let parts: Vec<&str> = line.split('\0').collect();
        if parts.len() < 6 {
            continue;
        }
        // `refs/remotes/origin/HEAD` is a pointer, not a branch.
        if parts[1].ends_with("/HEAD") && parts[1].starts_with("refs/remotes/") {
            continue;
        }
        refs.push(Ref {
            full_ref: parts[1].to_owned(),
            tip: parts[2].to_owned(),
            upstream: parts[3].to_owned(),
            current: parts[0] == "*",
            last_commit_at: parts[4].parse().unwrap_or(0.0),
            last_author: parts[5].to_owned(),
        });
    }
    // A remote branch with a local copy would show twice. The local one wins.
    let local: Vec<String> = refs
        .iter()
        .filter(|item| item.full_ref.starts_with("refs/heads/"))
        .map(|item| short_name(&item.full_ref).to_owned())
        .collect();
    refs.retain(|item| {
        let Some(rest) = item.full_ref.strip_prefix("refs/remotes/") else {
            return true;
        };
        rest.split_once('/').is_some_and(|(_, name)| !local.iter().any(|known| known == name))
    });
    Ok(refs)
}

async fn ref_exists(repo: &Path, full_ref: &str) -> bool {
    git(repo, &["rev-parse", "--verify", "--quiet", full_ref], &[1, 128])
        .await
        .is_ok_and(|text| !text.trim().is_empty())
}

/// The ref that branches without an upstream are compared with: the remote default,
/// then `main` or `master`. `None` when the repo has none of them.
pub async fn default_base(repo: &Path) -> Option<String> {
    if let Ok(text) = git(repo, &["symbolic-ref", "--quiet", "refs/remotes/origin/HEAD"], &[1, 128]).await {
        let target = text.trim();
        if !target.is_empty() && ref_exists(repo, target).await {
            return Some(target.to_owned());
        }
    }
    for candidate in [
        "refs/heads/main",
        "refs/heads/master",
        "refs/remotes/origin/main",
        "refs/remotes/origin/master",
    ] {
        if ref_exists(repo, candidate).await {
            return Some(candidate.to_owned());
        }
    }
    None
}

/// Commits ahead and behind, from `rev-list --left-right --count base...tip`.
fn parse_counts(text: &str) -> (u32, u32) {
    let mut parts = text.split_whitespace();
    let behind = parts.next().and_then(|part| part.parse().ok()).unwrap_or(0);
    let ahead = parts.next().and_then(|part| part.parse().ok()).unwrap_or(0);
    (ahead, behind)
}

/// Files, added lines and removed lines from `git diff --numstat`. A binary file counts as a file only.
pub fn parse_numstat(text: &str) -> (u32, u32, u32) {
    let (mut files, mut added, mut removed) = (0, 0, 0);
    for line in text.lines().filter(|line| !line.is_empty()) {
        let mut parts = line.split('\t');
        let (Some(add), Some(del), Some(_)) = (parts.next(), parts.next(), parts.next()) else {
            continue;
        };
        files += 1;
        added += add.parse::<u32>().unwrap_or(0);
        removed += del.parse::<u32>().unwrap_or(0);
    }
    (files, added, removed)
}

async fn stat_one(repo: &Path, item: Ref, default: Option<String>) -> BranchStat {
    let remote = item.full_ref.starts_with("refs/remotes/");
    // The upstream wins. A branch that is its own upstream or has none uses the default base.
    let base = Some(item.upstream.clone())
        .filter(|upstream| !upstream.is_empty() && *upstream != item.full_ref)
        .or(default);
    let mut stat = BranchStat {
        name: short_name(&item.full_ref).to_owned(),
        full_ref: item.full_ref.clone(),
        tip: item.tip.clone(),
        current: item.current,
        remote,
        base: base.clone(),
        ahead: 0,
        behind: 0,
        files: 0,
        added: 0,
        removed: 0,
        last_commit_at: item.last_commit_at,
        last_author: item.last_author,
        merged: false,
    };
    let Some(base) = base else {
        return stat;
    };
    let range = format!("{base}...{}", item.tip);
    let count_args = ["rev-list", "--left-right", "--count", range.as_str()];
    // Branches with no common history fail here. They show zero lines.
    let diff_args = ["diff", "--numstat", "-M", "--no-ext-diff", range.as_str()];
    let (counts, numstat) = tokio::join!(git(repo, &count_args, &[]), git(repo, &diff_args, &[]));
    if let Ok(text) = counts {
        let (ahead, behind) = parse_counts(&text);
        stat.ahead = ahead;
        stat.behind = behind;
        stat.merged = ahead == 0;
    }
    if let Ok(text) = numstat {
        (stat.files, stat.added, stat.removed) = parse_numstat(&text);
    }
    stat
}

/// How every local branch (and optionally every remote branch) stands against its base.
/// At most `limit` branches are read, newest first. `fresh` skips the short cache.
pub async fn stats(repo: &Path, limit: u32, include_remote: bool, fresh: bool) -> AppResult<BranchStats> {
    let limit = if limit == 0 { DEFAULT_LIMIT } else { limit };
    let key = format!("{}|{limit}|{include_remote}", repo.display());
    if !fresh
        && let Ok(map) = cache().lock()
        && let Some((at, found)) = map.get(&key)
        && at.elapsed() < CACHE_TTL
    {
        return Ok(found.clone());
    }
    let (refs, default, head) = tokio::join!(
        read_refs(repo, include_remote),
        default_base(repo),
        git(repo, &["symbolic-ref", "--quiet", "HEAD"], &[1, 128])
    );
    let refs = refs?;
    // An empty answer means HEAD is not a branch. A repo with no commits has no refs, so it is not "detached".
    let detached = head.is_ok_and(|text| text.trim().is_empty()) && !refs.is_empty();
    let total = refs.len() as u32;
    let selected: Vec<Ref> = refs.into_iter().take(limit as usize).collect();
    let branches = futures_util::stream::iter(selected.into_iter().map(|item| stat_one(repo, item, default.clone())))
        .buffered(CONCURRENCY)
        .collect::<Vec<_>>()
        .await;
    let result = BranchStats {
        branches,
        total,
        default_base: default,
        detached,
    };
    if let Ok(mut map) = cache().lock() {
        map.retain(|_, (at, _)| at.elapsed() < CACHE_TTL);
        map.insert(key, (Instant::now(), result.clone()));
    }
    Ok(result)
}

/// Everything the branch changes at once: `git diff base...branch`, built from the merge base
/// so the viewer can load both file versions by hash.
pub async fn diff(repo: &Path, branch: &str, base: &str) -> AppResult<BranchDiff> {
    for name in [branch, base] {
        if name.is_empty() || name.starts_with('-') {
            return Err(AppError::InvalidInput("Pick a branch to compare.".to_owned()));
        }
    }
    let tip = git(repo, &["rev-parse", "--verify", &format!("{branch}^{{commit}}")], &[])
        .await?
        .trim()
        .to_owned();
    let merge_base = git(repo, &["merge-base", base, &tip], &[1])
        .await
        .map(|text| text.trim().to_owned())
        .ok()
        .filter(|text| !text.is_empty())
        .unwrap_or_else(|| EMPTY_TREE.to_owned());
    let patch = git(
        repo,
        &["diff", "-M", "--no-ext-diff", "--unified=3", &merge_base, &tip],
        &[],
    )
    .await?;
    Ok(BranchDiff { merge_base, tip, patch })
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

    fn commit_file(dir: &Path, name: &str, text: &str) {
        std::fs::write(dir.join(name), text).unwrap();
        run(dir, &["add", "."]);
        run(dir, &["commit", "-q", "-m", &format!("change {name}")]);
    }

    fn temp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("kensa-branch-stats-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        run(&dir, &["init", "-q", "-b", "main"]);
        dir
    }

    /// `main` has two commits after the fork. `feat` has two commits and three changed lines.
    fn forked(name: &str) -> std::path::PathBuf {
        let dir = temp(name);
        commit_file(&dir, "a.txt", "one\ntwo\n");
        run(&dir, &["switch", "-q", "-c", "feat"]);
        commit_file(&dir, "a.txt", "one\ntwo\nthree\n");
        commit_file(&dir, "b.txt", "x\ny\n");
        run(&dir, &["switch", "-q", "main"]);
        commit_file(&dir, "m1.txt", "m\n");
        commit_file(&dir, "m2.txt", "m\n");
        dir
    }

    #[test]
    fn parses_counts_and_numstat() {
        assert_eq!(parse_counts("2\t5\n"), (5, 2));
        assert_eq!(parse_numstat("3\t1\ta.txt\n-\t-\timg.png\n\n"), (2, 3, 1));
        assert_eq!(parse_numstat(""), (0, 0, 0));
    }

    #[tokio::test]
    async fn counts_ahead_behind_and_lines() {
        let dir = forked("counts");
        let result = stats(&dir, 100, false, true).await.unwrap();
        assert_eq!(result.total, 2);
        assert!(!result.detached);
        assert_eq!(result.default_base.as_deref(), Some("refs/heads/main"));
        let feat = result.branches.iter().find(|item| item.name == "feat").unwrap();
        assert_eq!((feat.ahead, feat.behind), (2, 2));
        assert_eq!((feat.files, feat.added, feat.removed), (2, 3, 0));
        assert!(!feat.merged);
        assert_eq!(feat.last_author, "Ada");
        let main = result.branches.iter().find(|item| item.name == "main").unwrap();
        assert!(main.current && main.merged);
        assert_eq!((main.ahead, main.behind), (0, 0));
        // A merged branch reports zero ahead.
        run(&dir, &["merge", "-q", "--no-ff", "-m", "merge", "feat"]);
        let after = stats(&dir, 100, false, true).await.unwrap();
        let feat = after.branches.iter().find(|item| item.name == "feat").unwrap();
        assert!(feat.merged);
        assert_eq!((feat.ahead, feat.behind), (0, 3));
    }

    #[tokio::test]
    async fn diff_is_taken_from_the_merge_base() {
        let dir = forked("diff");
        let result = diff(&dir, "refs/heads/feat", "refs/heads/main").await.unwrap();
        assert_eq!(result.merge_base, run(&dir, &["merge-base", "main", "feat"]));
        assert_eq!(result.tip, run(&dir, &["rev-parse", "feat"]));
        // Changes made on main after the fork stay out.
        assert!(result.patch.contains("+three"));
        assert!(result.patch.contains("b.txt"));
        assert!(!result.patch.contains("m1.txt"));
        let expected = run(&dir, &["diff", "-M", "--no-ext-diff", "--unified=3", "main...feat"]);
        assert_eq!(result.patch.trim(), expected.trim());
        assert!(diff(&dir, "--bad", "main").await.is_err());
    }

    #[tokio::test]
    async fn limits_branches_and_handles_odd_repos() {
        let empty = temp("empty");
        let none = stats(&empty, 100, true, true).await.unwrap();
        assert!(none.branches.is_empty() && none.default_base.is_none() && !none.detached);

        let dir = forked("limit");
        run(&dir, &["branch", "extra"]);
        let page = stats(&dir, 2, false, true).await.unwrap();
        assert_eq!((page.branches.len(), page.total), (2, 3));

        // Detached HEAD.
        run(&dir, &["checkout", "-q", "--detach"]);
        let detached = stats(&dir, 100, false, true).await.unwrap();
        assert!(detached.detached);
        assert!(detached.branches.iter().all(|item| !item.current));

        // No main or master: no base, so no numbers.
        run(&dir, &["branch", "-q", "-m", "main", "trunk"]);
        let no_base = stats(&dir, 100, false, true).await.unwrap();
        assert!(no_base.default_base.is_none());
        let feat = no_base.branches.iter().find(|item| item.name == "feat").unwrap();
        assert!(feat.base.is_none() && feat.ahead == 0 && !feat.merged);
    }
}
