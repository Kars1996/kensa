use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::git::exec::run as git;

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum ChangeStatus {
    Added,
    Modified,
    Deleted,
    Renamed,
    Untracked,
    Conflicted,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChangeEntry {
    pub path: String,
    pub old_path: Option<String>,
    pub status: ChangeStatus,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RepoStatus {
    /// `None` when HEAD is detached.
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub staged: Vec<ChangeEntry>,
    /// Unstaged changes and untracked files.
    pub unstaged: Vec<ChangeEntry>,
}

fn status_from(code: char) -> Option<ChangeStatus> {
    match code {
        'A' => Some(ChangeStatus::Added),
        'M' | 'T' => Some(ChangeStatus::Modified),
        'D' => Some(ChangeStatus::Deleted),
        'R' | 'C' => Some(ChangeStatus::Renamed),
        _ => None,
    }
}

/// Read `git status --porcelain=v2 --branch -z` into staged and unstaged lists.
pub async fn status(repo: &Path) -> AppResult<RepoStatus> {
    let text = git(repo, &["status", "--porcelain=v2", "--branch", "-z"], &[]).await?;
    let mut result = RepoStatus {
        branch: None,
        upstream: None,
        ahead: 0,
        behind: 0,
        staged: Vec::new(),
        unstaged: Vec::new(),
    };
    let mut tokens = text.split('\0');
    while let Some(token) = tokens.next() {
        if let Some(rest) = token.strip_prefix("# branch.head ") {
            result.branch = (rest != "(detached)").then(|| rest.to_owned());
        } else if let Some(rest) = token.strip_prefix("# branch.upstream ") {
            result.upstream = Some(rest.to_owned());
        } else if let Some(rest) = token.strip_prefix("# branch.ab ") {
            let mut parts = rest.split(' ');
            result.ahead = parts.next().and_then(|n| n.trim_start_matches('+').parse().ok()).unwrap_or(0);
            result.behind = parts.next().and_then(|n| n.trim_start_matches('-').parse().ok()).unwrap_or(0);
        } else if let Some(rest) = token.strip_prefix("1 ") {
            // 1 XY sub mH mI mW hH hI path
            let fields: Vec<&str> = rest.splitn(8, ' ').collect();
            if fields.len() == 8 {
                push_entry(&mut result, fields[0], fields[7], None);
            }
        } else if let Some(rest) = token.strip_prefix("2 ") {
            // 2 XY sub mH mI mW hH hI Xscore path, then the old path as the next token.
            let fields: Vec<&str> = rest.splitn(9, ' ').collect();
            let old = tokens.next().map(str::to_owned);
            if fields.len() == 9 {
                push_entry(&mut result, fields[0], fields[8], old);
            }
        } else if let Some(rest) = token.strip_prefix("u ") {
            // u XY sub m1 m2 m3 mW h1 h2 h3 path
            if let Some(path) = rest.splitn(10, ' ').nth(9) {
                result.unstaged.push(ChangeEntry {
                    path: path.to_owned(),
                    old_path: None,
                    status: ChangeStatus::Conflicted,
                });
            }
        } else if let Some(path) = token.strip_prefix("? ") {
            result.unstaged.push(ChangeEntry {
                path: path.to_owned(),
                old_path: None,
                status: ChangeStatus::Untracked,
            });
        }
    }
    Ok(result)
}

fn push_entry(result: &mut RepoStatus, xy: &str, path: &str, old_path: Option<String>) {
    let mut chars = xy.chars();
    let (staged, unstaged) = (chars.next().unwrap_or('.'), chars.next().unwrap_or('.'));
    if let Some(status) = status_from(staged) {
        result.staged.push(ChangeEntry {
            path: path.to_owned(),
            old_path: old_path.clone(),
            status,
        });
    }
    if let Some(status) = status_from(unstaged) {
        result.unstaged.push(ChangeEntry {
            path: path.to_owned(),
            old_path: None,
            status,
        });
    }
}

fn with_paths(base: &[&str], paths: &[String]) -> Vec<String> {
    let mut args: Vec<String> = base.iter().map(|arg| (*arg).to_owned()).collect();
    args.push("--".to_owned());
    args.extend(paths.iter().cloned());
    args
}

/// Stage paths, or everything when `paths` is empty.
pub async fn stage(repo: &Path, paths: &[String]) -> AppResult<()> {
    if paths.is_empty() {
        git(repo, &["add", "-A"], &[]).await?;
    } else {
        git(repo, &with_paths(&["add"], paths), &[]).await?;
    }
    Ok(())
}

/// Unstage paths, or everything when `paths` is empty. This works before the first commit too.
pub async fn unstage(repo: &Path, paths: &[String]) -> AppResult<()> {
    git(repo, &with_paths(&["reset", "-q"], paths), &[]).await?;
    Ok(())
}

/// Throw away changes. `tracked` files go back to the index. `untracked` files are deleted.
pub async fn discard(repo: &Path, tracked: &[String], untracked: &[String]) -> AppResult<()> {
    if !tracked.is_empty() {
        git(repo, &with_paths(&["restore"], tracked), &[]).await?;
    }
    if !untracked.is_empty() {
        git(repo, &with_paths(&["clean", "-fd"], untracked), &[]).await?;
    }
    Ok(())
}

/// Commit the index. Co-authors become `Co-authored-by` trailers. Returns the new commit hash.
pub async fn commit(
    repo: &Path,
    summary: &str,
    description: &str,
    co_authors: &[String],
) -> AppResult<String> {
    if summary.trim().is_empty() {
        return Err(AppError::InvalidInput("a commit needs a summary".to_owned()));
    }
    let mut args = vec!["commit".to_owned(), "-m".to_owned(), summary.trim().to_owned()];
    if !description.trim().is_empty() {
        args.push("-m".to_owned());
        args.push(description.trim().to_owned());
    }
    let trailers: Vec<String> = co_authors
        .iter()
        .filter(|author| !author.trim().is_empty())
        .map(|author| format!("Co-authored-by: {}", author.trim()))
        .collect();
    if !trailers.is_empty() {
        args.push("-m".to_owned());
        args.push(trailers.join("\n"));
    }
    git(repo, &args, &[]).await?;
    Ok(git(repo, &["rev-parse", "HEAD"], &[]).await?.trim().to_owned())
}

/// Add patterns to the repo's `.gitignore`, skipping lines it already has.
/// Ignoring does not untrack a file git already knows. `untrack` lists paths to remove from
/// the index with `git rm --cached`. The files stay on disk.
pub async fn ignore(repo: &Path, patterns: &[String], untrack: &[String]) -> AppResult<()> {
    let file = repo.join(".gitignore");
    let existing = std::fs::read_to_string(&file).unwrap_or_default();
    let known: std::collections::HashSet<&str> = existing.lines().map(str::trim).collect();
    let mut out = existing.clone();
    let mut changed = false;
    for pattern in patterns.iter().map(|pattern| pattern.trim()) {
        if pattern.is_empty() || pattern.contains('\n') || known.contains(pattern) {
            continue;
        }
        if !out.is_empty() && !out.ends_with('\n') {
            out.push('\n');
        }
        out.push_str(pattern);
        out.push('\n');
        changed = true;
    }
    if changed {
        std::fs::write(&file, out)?;
    }
    if !untrack.is_empty() {
        git(
            repo,
            &with_paths(&["rm", "-r", "--cached", "--ignore-unmatch", "-q"], untrack),
            &[],
        )
        .await?;
    }
    Ok(())
}
