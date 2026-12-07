use std::path::Path;
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::AppResult;
use crate::git::exec::run as git;

/// Commits in one page of the history.
pub const PAGE_COMMITS: usize = 200;
/// The most one call returns. A jump far down the list asks for a long span in one go.
const MAX_SPAN: usize = 5_000;

#[derive(Debug, Clone, Copy, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum RefKind {
    /// The checked-out branch, or a detached HEAD.
    Head,
    Branch,
    Remote,
    Tag,
}

#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RefLabel {
    pub name: String,
    pub kind: RefKind,
}

/// One commit as the history list needs it. The UI lays out the lanes from `parents`.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogCommit {
    pub sha: String,
    pub short_sha: String,
    pub parents: Vec<String>,
    pub author: String,
    /// Commit time in Unix seconds.
    pub committed_at: f64,
    pub summary: String,
    pub refs: Vec<RefLabel>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogPage {
    pub commits: Vec<LogCommit>,
    /// All commits the log can reach, so the list knows its length before it has them all.
    pub total: u32,
    pub has_more: bool,
    /// When the repo last fetched, in Unix milliseconds. `None` when it never did.
    pub fetched_at: Option<f64>,
}

const FORMAT: &str = "--format=%H%x00%P%x00%an%x00%at%x00%s%x00%D";

fn parse_refs(decoration: &str, remotes: &[String]) -> Vec<RefLabel> {
    let mut labels = Vec::new();
    for part in decoration.split(", ").map(str::trim).filter(|part| !part.is_empty()) {
        if let Some(name) = part.strip_prefix("HEAD -> ") {
            labels.push(RefLabel {
                name: name.to_owned(),
                kind: RefKind::Head,
            });
        } else if part == "HEAD" {
            labels.push(RefLabel {
                name: "HEAD".to_owned(),
                kind: RefKind::Head,
            });
        } else if let Some(name) = part.strip_prefix("tag: ") {
            labels.push(RefLabel {
                name: name.to_owned(),
                kind: RefKind::Tag,
            });
        } else {
            let remote = remotes
                .iter()
                .any(|remote| part.strip_prefix(remote.as_str()).is_some_and(|rest| rest.starts_with('/')));
            labels.push(RefLabel {
                name: part.to_owned(),
                kind: if remote { RefKind::Remote } else { RefKind::Branch },
            });
        }
    }
    labels
}

/// Read the lines of `git log` made with `FORMAT`. A line that does not parse is skipped.
fn parse_log(text: &str, remotes: &[String]) -> Vec<LogCommit> {
    text.lines()
        .filter_map(|line| {
            let mut fields = line.split('\0');
            let sha = fields.next()?.to_owned();
            let parents = fields
                .next()?
                .split(' ')
                .filter(|parent| !parent.is_empty())
                .map(str::to_owned)
                .collect();
            let author = fields.next()?.to_owned();
            let committed_at = fields.next()?.parse().unwrap_or(0.0);
            let summary = fields.next()?.to_owned();
            let decoration = fields.next().unwrap_or_default();
            Some(LogCommit {
                short_sha: sha.chars().take(6).collect(),
                refs: parse_refs(decoration, remotes),
                sha,
                parents,
                author,
                committed_at,
                summary,
            })
        })
        .collect()
}

/// When the repo last fetched. Git touches `FETCH_HEAD` on every fetch.
async fn fetched_at(repo: &Path) -> Option<f64> {
    let dir = git(repo, &["rev-parse", "--absolute-git-dir"], &[]).await.ok()?;
    let modified = std::fs::metadata(Path::new(dir.trim()).join("FETCH_HEAD"))
        .and_then(|meta| meta.modified())
        .ok()?;
    Some(modified.duration_since(UNIX_EPOCH).ok()?.as_millis() as f64)
}

/// Which commits the log walks from.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum LogScope {
    /// Every branch, tag and remote branch.
    #[default]
    All,
    /// Only what the checked-out branch can reach.
    Current,
}

/// What the history search narrows to. Git does the matching, so a long history stays fast.
#[derive(Debug, Clone, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LogFilter {
    #[serde(default)]
    pub scope: LogScope,
    /// Text in the commit message.
    pub query: Option<String>,
    pub author: Option<String>,
    /// A file whose history to follow across renames.
    pub path: Option<String>,
    /// First day to include, as `YYYY-MM-DD`.
    pub since: Option<String>,
    /// Last day to include, as `YYYY-MM-DD`.
    pub until: Option<String>,
}

fn clean(value: &Option<String>) -> Option<&str> {
    value.as_deref().map(str::trim).filter(|text| !text.is_empty())
}

/// The arguments that select commits. Each value sits in its own `--name=value` argument, so a
/// value that starts with a dash is never read as an option.
fn filter_args(filter: &LogFilter) -> Vec<String> {
    let mut args = vec![if filter.scope == LogScope::All { "--all" } else { "HEAD" }.to_owned()];
    if let Some(query) = clean(&filter.query) {
        args.push("--regexp-ignore-case".to_owned());
        args.push("--fixed-strings".to_owned());
        args.push(format!("--grep={query}"));
    }
    if let Some(author) = clean(&filter.author) {
        args.push("--regexp-ignore-case".to_owned());
        args.push("--fixed-strings".to_owned());
        args.push(format!("--author={author}"));
    }
    if let Some(since) = clean(&filter.since) {
        args.push(format!("--since={since} 00:00:00"));
    }
    if let Some(until) = clean(&filter.until) {
        args.push(format!("--until={until} 23:59:59"));
    }
    args
}

/// One page of the history, newest first, parents after children.
pub async fn log(repo: &Path, skip: usize, limit: usize, filter: &LogFilter) -> AppResult<LogPage> {
    let limit = limit.clamp(1, MAX_SPAN);
    let selection = filter_args(filter);
    let path = clean(&filter.path).map(str::to_owned);

    let mut log_args: Vec<String> = vec!["log".to_owned(), "--topo-order".to_owned()];
    log_args.push(format!("--skip={skip}"));
    // One more than asked, to learn whether a next page exists.
    log_args.push(format!("--max-count={}", limit + 1));
    log_args.push(FORMAT.to_owned());
    log_args.extend(selection.iter().cloned());
    if let Some(path) = &path {
        // `--follow` keeps the history of a file across a rename.
        log_args.push("--follow".to_owned());
        log_args.push("--".to_owned());
        log_args.push(path.clone());
    }

    let mut count_args: Vec<String> = vec!["rev-list".to_owned(), "--count".to_owned()];
    count_args.extend(selection);
    if let Some(path) = &path {
        count_args.push("--".to_owned());
        count_args.push(path.clone());
    }

    let (log, remote_text, total, fetched) = tokio::join!(
        git(repo, &log_args, &[]),
        git(repo, &["remote"], &[]),
        git(repo, &count_args, &[]),
        fetched_at(repo)
    );
    let remotes: Vec<String> = remote_text.unwrap_or_default().lines().map(str::to_owned).collect();
    // A repo with no commits makes `git log` fail. That is an empty page, not an error.
    let mut commits = parse_log(&log.unwrap_or_default(), &remotes);
    let has_more = commits.len() > limit;
    commits.truncate(limit);
    let counted = total.ok().and_then(|text| text.trim().parse().ok()).unwrap_or(0);
    // A followed file can have more commits than a plain path count, because of renames.
    let total = if path.is_some() { counted.max((skip + commits.len()) as u32) } else { counted };
    Ok(LogPage {
        commits,
        total,
        has_more,
        fetched_at: fetched,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SHA_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const SHA_B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const SHA_C: &str = "cccccccccccccccccccccccccccccccccccccccc";

    #[test]
    fn parses_a_commit_with_parents_and_refs() {
        let line = format!(
            "{SHA_A}\0{SHA_B} {SHA_C}\0Ada\01700000000\0Merge feature (#4)\0HEAD -> main, tag: v1, origin/main, feat/x"
        );
        let commits = parse_log(&line, &["origin".to_owned()]);
        assert_eq!(commits.len(), 1);
        let commit = &commits[0];
        assert_eq!(commit.short_sha, "aaaaaa");
        assert_eq!(commit.parents, vec![SHA_B, SHA_C]);
        assert_eq!(commit.author, "Ada");
        assert_eq!(commit.committed_at, 1_700_000_000.0);
        assert_eq!(commit.summary, "Merge feature (#4)");
        let kinds: Vec<_> = commit.refs.iter().map(|label| (label.name.as_str(), label.kind)).collect();
        assert_eq!(
            kinds,
            vec![
                ("main", RefKind::Head),
                ("v1", RefKind::Tag),
                ("origin/main", RefKind::Remote),
                ("feat/x", RefKind::Branch)
            ]
        );
    }

    #[test]
    fn a_root_commit_has_no_parents_and_a_bad_line_is_skipped() {
        let text = format!("{SHA_A}\0\0Ada\01\0First\0\nnot a log line\n");
        let commits = parse_log(&text, &[]);
        assert_eq!(commits.len(), 1);
        assert!(commits[0].parents.is_empty());
        assert!(commits[0].refs.is_empty());
    }

    #[test]
    fn a_detached_head_is_a_head_ref() {
        let refs = parse_refs("HEAD, origin/HEAD", &["origin".to_owned()]);
        assert_eq!(refs[0].kind, RefKind::Head);
        assert_eq!(refs[1].kind, RefKind::Remote);
    }

    /// Runs the real `git log` against a scratch repo with a merge, to check the page edges.
    #[tokio::test]
    async fn pages_a_real_repo() {
        let dir = std::env::temp_dir().join(format!("kensa-log-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let run = |args: &[&str]| {
            let out = std::process::Command::new("git")
                .arg("-C")
                .arg(&dir)
                .args(["-c", "user.name=T", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"])
                .args(args)
                .output()
                .unwrap();
            assert!(out.status.success(), "{args:?}: {}", String::from_utf8_lossy(&out.stderr));
        };
        run(&["init", "-q", "-b", "main"]);
        run(&["commit", "-q", "--allow-empty", "-m", "one"]);
        run(&["switch", "-q", "-c", "feat"]);
        run(&["commit", "-q", "--allow-empty", "-m", "side"]);
        run(&["switch", "-q", "main"]);
        run(&["commit", "-q", "--allow-empty", "-m", "two"]);
        run(&["merge", "-q", "--no-ff", "feat", "-m", "merge feat"]);
        let first = log(&dir, 0, 2, &LogFilter::default()).await.unwrap();
        assert_eq!(first.total, 4);
        assert!(first.has_more);
        assert_eq!(first.commits[0].summary, "merge feat");
        assert_eq!(first.commits[0].parents.len(), 2);
        let second = log(&dir, 2, 2, &LogFilter::default()).await.unwrap();
        assert!(!second.has_more);
        assert_eq!(second.commits.len(), 2);
        // A parent comes after its child, which the lane layout relies on.
        let all: Vec<_> = first.commits.iter().chain(&second.commits).collect();
        for (index, commit) in all.iter().enumerate() {
            for parent in &commit.parents {
                let at = all.iter().position(|other| &other.sha == parent).unwrap();
                assert!(at > index);
            }
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    fn git_in(dir: &std::path::Path, args: &[&str]) {
        let out = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "user.name=Ada", "-c", "user.email=ada@t", "-c", "commit.gpgsign=false"])
            .args(args)
            .output()
            .unwrap();
        assert!(out.status.success(), "{args:?}: {}", String::from_utf8_lossy(&out.stderr));
    }

    #[test]
    fn a_value_with_a_dash_is_not_an_option() {
        let filter = LogFilter { query: Some("--output=x".to_owned()), ..LogFilter::default() };
        let args = filter_args(&filter);
        assert!(args.contains(&"--grep=--output=x".to_owned()));
        assert!(!args.contains(&"--output=x".to_owned()));
    }

    /// Message, author, date, branch scope and a followed file, all through real `git log`.
    #[tokio::test]
    async fn filters_a_real_repo() {
        let dir = std::env::temp_dir().join(format!("kensa-filter-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        git_in(&dir, &["init", "-q", "-b", "main"]);
        std::fs::write(dir.join("old.txt"), "one\ntwo\nthree\nfour\nfive\n").unwrap();
        git_in(&dir, &["add", "."]);
        git_in(&dir, &["commit", "-q", "-m", "Add the old file"]);
        git_in(&dir, &["mv", "old.txt", "new.txt"]);
        git_in(&dir, &["commit", "-q", "-m", "Rename the file"]);
        std::fs::write(dir.join("other.txt"), "x").unwrap();
        git_in(&dir, &["add", "."]);
        git_in(&dir, &["commit", "-q", "--author=Bob <bob@t>", "-m", "Add other"]);
        git_in(&dir, &["switch", "-q", "-c", "side"]);
        git_in(&dir, &["commit", "-q", "--allow-empty", "-m", "Only on side"]);
        git_in(&dir, &["switch", "-q", "main"]);

        let summaries = |page: &LogPage| -> Vec<String> {
            page.commits.iter().map(|commit| commit.summary.clone()).collect()
        };
        let all = log(&dir, 0, 50, &LogFilter::default()).await.unwrap();
        assert_eq!(all.total, 4);

        let current = LogFilter { scope: LogScope::Current, ..LogFilter::default() };
        assert_eq!(log(&dir, 0, 50, &current).await.unwrap().total, 3);

        let query = LogFilter { query: Some("RENAME".to_owned()), ..LogFilter::default() };
        assert_eq!(summaries(&log(&dir, 0, 50, &query).await.unwrap()), vec!["Rename the file"]);

        let author = LogFilter { author: Some("bob".to_owned()), ..LogFilter::default() };
        assert_eq!(summaries(&log(&dir, 0, 50, &author).await.unwrap()), vec!["Add other"]);

        let before = LogFilter { until: Some("2000-01-01".to_owned()), ..LogFilter::default() };
        assert!(log(&dir, 0, 50, &before).await.unwrap().commits.is_empty());
        let after = LogFilter { since: Some("2000-01-01".to_owned()), ..LogFilter::default() };
        assert_eq!(log(&dir, 0, 50, &after).await.unwrap().commits.len(), 4);

        // The file was renamed, so following it reaches the commit that added it as old.txt.
        let file = LogFilter { path: Some("new.txt".to_owned()), ..LogFilter::default() };
        let followed = log(&dir, 0, 50, &file).await.unwrap();
        assert_eq!(summaries(&followed), vec!["Rename the file", "Add the old file"]);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
