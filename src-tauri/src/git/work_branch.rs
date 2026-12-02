//! The branch side of "work on this": the name of a new branch, what to do with a dirty working
//! tree, and the git steps that put the user on the right branch. Git writes stream, so hooks run
//! and a cancel stops the whole process tree. The pure parts sit at the top and have unit tests.

use std::path::{Path, PathBuf};

use tauri::AppHandle;

use crate::error::{AppError, AppResult};
use crate::git::branches;
use crate::git::exec::run as git;
use crate::git::stream::{self, Ended};
use crate::providers::gitlab::MergeRequestRow;

/// The longest slug a branch name takes from a title.
const MAX_SLUG: usize = 40;
/// The template used when the setting is empty.
pub const DEFAULT_TEMPLATE: &str = "{type}/{id}-{slug}";

fn fold_accent(c: char) -> Option<&'static str> {
    Some(match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' => "a",
        'ç' => "c",
        'è' | 'é' | 'ê' | 'ë' => "e",
        'ì' | 'í' | 'î' | 'ï' => "i",
        'ñ' => "n",
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' => "o",
        'ù' | 'ú' | 'û' | 'ü' => "u",
        'ý' | 'ÿ' => "y",
        'ß' => "ss",
        _ => return None,
    })
}

/// A title as a short, lower-case word chain: `Fix the login (again)!` gives `fix-the-login-again`.
pub fn slugify(title: &str) -> String {
    let mut slug = String::new();
    let mut gap = false;
    for c in title.chars().flat_map(char::to_lowercase) {
        let piece: Option<String> = if c.is_ascii_alphanumeric() {
            Some(c.to_string())
        } else {
            fold_accent(c).map(str::to_owned)
        };
        match piece {
            Some(text) => {
                if gap && !slug.is_empty() {
                    slug.push('-');
                }
                gap = false;
                slug.push_str(&text);
            }
            None => gap = true,
        }
    }
    if slug.len() > MAX_SLUG {
        let next_is_gap = slug.as_bytes()[MAX_SLUG] == b'-';
        slug.truncate(MAX_SLUG);
        // Cut at a word edge, so the name does not end in half a word.
        if !next_is_gap && let Some(edge) = slug.rfind('-') {
            slug.truncate(edge);
        }
    }
    slug.trim_matches('-').to_owned()
}

/// The word a branch starts with: `bugfix` for a defect, `feature` for everything else.
pub fn branch_type(kind: &str) -> &'static str {
    let kind = kind.to_lowercase();
    if ["bug", "defect", "incident", "fix"].iter().any(|word| kind.contains(word)) {
        "bugfix"
    } else {
        "feature"
    }
}

/// Make a name that git accepts as a branch. A bad character becomes `-`, and an empty part goes.
pub fn sanitize_ref(name: &str) -> String {
    let parts: Vec<String> = name
        .split('/')
        .map(|part| {
            let mut text: String = part
                .chars()
                .map(|c| {
                    if c.is_whitespace() || c.is_control() || "~^:?*[\\".contains(c) { '-' } else { c }
                })
                .collect();
            while text.contains("..") {
                text = text.replace("..", ".");
            }
            text = text.replace("@{", "@-");
            let text = text.trim_matches(|c| c == '-' || c == '.').to_owned();
            text.strip_suffix(".lock").unwrap_or(&text).trim_end_matches(['-', '.']).to_owned()
        })
        .filter(|part| !part.is_empty() && part != "@")
        .collect();
    parts.join("/")
}

/// The name of the branch for an issue, from the user's template. `{type}`, `{id}` and `{slug}` are
/// replaced. A name that comes out empty is `work/<id>`.
pub fn branch_name(template: &str, kind: &str, id: &str, title: &str) -> String {
    let template = if template.trim().is_empty() { DEFAULT_TEMPLATE } else { template.trim() };
    let raw = template
        .replace("{type}", branch_type(kind))
        .replace("{id}", id.trim())
        .replace("{slug}", &slugify(title));
    let name = sanitize_ref(&raw);
    if name.is_empty() { format!("work/{}", id.trim()) } else { name }
}

/// What to do when the working tree has changes and the branch changes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Dirty {
    Ask,
    Stash,
    Worktree,
    /// Switch anyway. Git keeps the changes when they do not clash, and refuses when they do.
    Switch,
}

impl Dirty {
    pub fn parse(text: &str) -> Self {
        match text {
            "stash" => Self::Stash,
            "worktree" => Self::Worktree,
            "switch" => Self::Switch,
            _ => Self::Ask,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Plan {
    Proceed,
    Stash,
    Worktree,
    Ask,
}

/// Decide what happens to uncommitted work. A worktree never touches the current folder, so it
/// needs no decision. Nothing here deletes changes.
pub fn plan(dirty_files: u32, in_place: bool, policy: Dirty) -> Plan {
    if dirty_files == 0 || !in_place {
        return Plan::Proceed;
    }
    match policy {
        Dirty::Ask => Plan::Ask,
        Dirty::Stash => Plan::Stash,
        Dirty::Worktree => Plan::Worktree,
        Dirty::Switch => Plan::Proceed,
    }
}

/// The host of a connected instance, as `match_local_repo` compares it: no scheme, no path.
pub fn host_of(base_url: &str) -> String {
    let rest = base_url.split_once("://").map_or(base_url, |(_, rest)| rest);
    rest.split('/').next().unwrap_or("").to_ascii_lowercase()
}

/// The requests whose source branch is `branch` on this project of this host. `hosts` maps an
/// instance id to its host.
pub fn matching_requests(
    rows: Vec<MergeRequestRow>,
    hosts: &[(i32, String)],
    host: &str,
    project: &str,
    branch: &str,
) -> Vec<MergeRequestRow> {
    rows.into_iter()
        .filter(|row| {
            row.source_branch == branch
                && row.project_path.eq_ignore_ascii_case(project)
                && hosts
                    .iter()
                    .any(|(id, instance_host)| *id == row.instance_id && instance_host.eq_ignore_ascii_case(host))
        })
        .collect()
}

/// The worktrees of a repo from `git worktree list --porcelain`: the folder and its branch.
pub fn parse_worktrees(text: &str) -> Vec<(String, Option<String>)> {
    let mut found = Vec::new();
    for block in text.split("\n\n") {
        let mut path = None;
        let mut branch = None;
        for line in block.lines() {
            if let Some(rest) = line.strip_prefix("worktree ") {
                path = Some(rest.trim().to_owned());
            } else if let Some(rest) = line.strip_prefix("branch refs/heads/") {
                branch = Some(rest.trim().to_owned());
            }
        }
        if let Some(path) = path {
            found.push((path, branch));
        }
    }
    found
}

fn same_folder(a: &str, b: &Path) -> bool {
    let normal = |text: &str| text.replace('\\', "/").trim_end_matches('/').to_lowercase();
    normal(a) == normal(&b.to_string_lossy())
}

/// Where git output goes while a write runs. With an app and an id, lines stream to the UI and a
/// cancel can stop the run.
#[derive(Clone, Copy)]
pub struct Progress<'a> {
    pub app: Option<&'a AppHandle>,
    pub op_id: Option<&'a str>,
}

impl Progress<'_> {
    #[cfg(test)]
    pub const NONE: Progress<'static> = Progress { app: None, op_id: None };

    /// Run a git write through the streaming runner.
    async fn write(&self, repo: &Path, args: &[&str]) -> AppResult<String> {
        let args: Vec<String> = args.iter().map(|arg| (*arg).to_owned()).collect();
        let name = args.first().cloned().unwrap_or_default();
        let done = stream::run_streamed(self.app, self.op_id, repo, &args, stream::inactivity())
            .await
            .map_err(AppError::Git)?;
        match done.ended {
            Ended::Cancelled => Err(AppError::Git(format!("git {name} was cancelled"))),
            Ended::TimedOut => Err(AppError::Git(format!("git {name} stopped: nothing was printed for a long time"))),
            Ended::Exited if done.code == Some(0) => Ok(done.output),
            Ended::Exited => {
                let text = done.output.trim().to_owned();
                Err(AppError::Git(if text.is_empty() {
                    format!("git {name} exited with code {}", done.code.unwrap_or(-1))
                } else {
                    text
                }))
            }
        }
    }
}

async fn ref_exists(repo: &Path, full_ref: &str) -> bool {
    git(repo, &["rev-parse", "--verify", "--quiet", full_ref], &[1, 128])
        .await
        .is_ok_and(|text| !text.trim().is_empty())
}

pub async fn local_exists(repo: &Path, branch: &str) -> bool {
    ref_exists(repo, &format!("refs/heads/{branch}")).await
}

pub async fn remote_exists(repo: &Path, branch: &str) -> bool {
    ref_exists(repo, &format!("refs/remotes/origin/{branch}")).await
}

/// The number of changed and untracked paths. Ignored files do not count.
pub async fn dirty_count(repo: &Path) -> AppResult<u32> {
    let text = git(repo, &["status", "--porcelain"], &[]).await?;
    Ok(u32::try_from(text.lines().filter(|line| !line.trim().is_empty()).count()).unwrap_or(u32::MAX))
}

/// The branch the remote calls its default, or `main` or `master` when the remote does not say.
pub async fn default_branch(repo: &Path) -> Option<String> {
    if let Ok(text) = git(repo, &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], &[1, 128]).await
        && let Some(name) = text.trim().strip_prefix("origin/")
        && !name.is_empty()
    {
        return Some(name.to_owned());
    }
    for name in ["main", "master"] {
        if local_exists(repo, name).await || remote_exists(repo, name).await {
            return Some(name.to_owned());
        }
    }
    None
}

/// Read one branch from `origin`. It is best effort: offline work goes on with what the clone has.
async fn fetch_branch(repo: &Path, branch: &str) -> bool {
    let spec = format!("+refs/heads/{branch}:refs/remotes/origin/{branch}");
    git(repo, &["fetch", "origin", &spec], &[]).await.is_ok()
}

/// The folder of a worktree that has `branch` checked out, when there is one.
pub async fn worktree_of(repo: &Path, branch: &str) -> Option<String> {
    let text = git(repo, &["worktree", "list", "--porcelain"], &[]).await.ok()?;
    parse_worktrees(&text)
        .into_iter()
        .find(|(_, name)| name.as_deref() == Some(branch))
        .map(|(path, _)| path)
}

/// What the work is about: a branch that exists (a request's source), or a new one for an issue.
#[derive(Debug, Clone, Copy)]
pub enum Target<'a> {
    Existing(&'a str),
    New(&'a str),
}

impl Target<'_> {
    fn name(&self) -> &str {
        match self {
            Self::Existing(name) | Self::New(name) => name,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Options {
    /// `true` to switch the clone's own folder, `false` to use a worktree.
    pub in_place: bool,
    pub worktree_folder: Option<PathBuf>,
    pub dirty: Dirty,
    pub stash_message: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Done {
    pub path: PathBuf,
    pub branch: String,
    pub worktree: bool,
    pub stashed: bool,
    pub created: bool,
    /// The branch was checked out already, so nothing changed.
    pub already: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Step {
    /// The tree has changes and the policy is to ask. Nothing was changed.
    NeedsDecision { dirty_files: u32 },
    Done(Done),
}

async fn current_branch(repo: &Path) -> Option<String> {
    let text = git(repo, &["symbolic-ref", "--short", "-q", "HEAD"], &[1, 128]).await.ok()?;
    let name = text.trim();
    (!name.is_empty()).then(|| name.to_owned())
}

/// Put the branch in front of the user. It reads the branch from `origin`, then switches the clone,
/// or adds a worktree. Changes in the working tree are never discarded: they are stashed, left in
/// place for git to carry, or left alone in the main folder.
pub async fn work_on(
    progress: Progress<'_>,
    repo: &Path,
    target: Target<'_>,
    options: &Options,
) -> AppResult<Step> {
    let branch = target.name().to_owned();
    if branch.trim().is_empty() {
        return Err(AppError::InvalidInput("There is no branch to work on.".to_owned()));
    }
    // A branch that is checked out somewhere already is used where it is.
    if let Some(folder) = worktree_of(repo, &branch).await {
        let in_main = same_folder(&folder, repo);
        return Ok(Step::Done(Done {
            path: PathBuf::from(folder),
            branch,
            worktree: !in_main,
            stashed: false,
            created: false,
            already: true,
        }));
    }
    let dirty_files = if options.in_place { dirty_count(repo).await? } else { 0 };
    let mut use_worktree = !options.in_place;
    let mut stash_first = false;
    match plan(dirty_files, options.in_place, options.dirty) {
        Plan::Ask => return Ok(Step::NeedsDecision { dirty_files }),
        Plan::Stash => stash_first = true,
        Plan::Worktree => use_worktree = true,
        Plan::Proceed => {}
    }
    if stash_first {
        branches::stash(repo, &options.stash_message).await?;
    }
    let outcome = if use_worktree {
        add_in_worktree(progress, repo, target, options).await
    } else {
        switch_in_place(progress, repo, target).await
    };
    match outcome {
        Ok((path, created)) => Ok(Step::Done(Done {
            path,
            branch,
            worktree: use_worktree,
            stashed: stash_first,
            created,
            already: false,
        })),
        Err(error) => {
            // The switch failed after the stash, so give the work back.
            if stash_first {
                let _ = git(repo, &["stash", "pop"], &[]).await;
            }
            Err(error)
        }
    }
}

/// The start point of a new branch: the default branch on the remote when there is one.
async fn new_branch_base(repo: &Path) -> AppResult<String> {
    let default = default_branch(repo)
        .await
        .ok_or_else(|| AppError::NotFound("a default branch to start from".to_owned()))?;
    fetch_branch(repo, &default).await;
    if remote_exists(repo, &default).await {
        Ok(format!("origin/{default}"))
    } else if local_exists(repo, &default).await {
        Ok(default)
    } else {
        Err(AppError::NotFound(format!("the branch {default}")))
    }
}

async fn switch_in_place(
    progress: Progress<'_>,
    repo: &Path,
    target: Target<'_>,
) -> AppResult<(PathBuf, bool)> {
    match target {
        Target::Existing(branch) => {
            fetch_branch(repo, branch).await;
            let remote = remote_exists(repo, branch).await;
            if local_exists(repo, branch).await {
                progress.write(repo, &["switch", branch]).await?;
                // Take new commits from the remote when the branch has none of its own.
                if remote && current_branch(repo).await.as_deref() == Some(branch) {
                    let upstream = format!("origin/{branch}");
                    let _ = progress.write(repo, &["merge", "--ff-only", &upstream]).await;
                }
            } else if remote {
                let upstream = format!("origin/{branch}");
                progress.write(repo, &["switch", "--track", "-c", branch, &upstream]).await?;
            } else {
                return Err(AppError::NotFound(format!("the branch {branch} on origin")));
            }
            Ok((repo.to_path_buf(), false))
        }
        Target::New(name) => {
            if local_exists(repo, name).await {
                progress.write(repo, &["switch", name]).await?;
                return Ok((repo.to_path_buf(), false));
            }
            let base = new_branch_base(repo).await?;
            progress.write(repo, &["switch", "-c", name, "--no-track", &base]).await?;
            Ok((repo.to_path_buf(), true))
        }
    }
}

async fn add_in_worktree(
    progress: Progress<'_>,
    repo: &Path,
    target: Target<'_>,
    options: &Options,
) -> AppResult<(PathBuf, bool)> {
    let folder = options
        .worktree_folder
        .clone()
        .or_else(|| repo.parent().map(|parent| parent.join(".worktrees")))
        .ok_or_else(|| AppError::InvalidInput("Set a worktree folder in Settings.".to_owned()))?;
    let dest = branches::worktree_dir(&folder, target.name());
    std::fs::create_dir_all(&folder).map_err(|error| AppError::Io(error.to_string()))?;
    let dest_text = dest.to_string_lossy().into_owned();
    match target {
        Target::Existing(branch) => {
            fetch_branch(repo, branch).await;
            if dest.exists() {
                return Ok((dest, false));
            }
            if local_exists(repo, branch).await {
                progress.write(repo, &["worktree", "add", &dest_text, branch]).await?;
            } else if remote_exists(repo, branch).await {
                let upstream = format!("origin/{branch}");
                progress
                    .write(repo, &["worktree", "add", "--track", "-b", branch, &dest_text, &upstream])
                    .await?;
            } else {
                return Err(AppError::NotFound(format!("the branch {branch} on origin")));
            }
            Ok((dest, false))
        }
        Target::New(name) => {
            if dest.exists() {
                return Ok((dest, false));
            }
            if local_exists(repo, name).await {
                progress.write(repo, &["worktree", "add", &dest_text, name]).await?;
                return Ok((dest, false));
            }
            let base = new_branch_base(repo).await?;
            progress
                .write(repo, &["worktree", "add", "--no-track", "-b", name, &dest_text, &base])
                .await?;
            Ok((dest, true))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;
    use std::sync::atomic::{AtomicU32, Ordering};

    #[test]
    fn slugs_are_short_lower_case_words() {
        assert_eq!(slugify("Fix the login (again)!"), "fix-the-login-again");
        assert_eq!(slugify("  Über  Café -- Crème  "), "uber-cafe-creme");
        assert_eq!(slugify("***"), "");
        assert_eq!(slugify("Rate limit the public API per token and burst"), "rate-limit-the-public-api-per-token-and");
        let long = slugify(&"a".repeat(80));
        assert_eq!(long.len(), MAX_SLUG);
    }

    #[test]
    fn names_follow_the_template() {
        assert_eq!(branch_name("{type}/{id}-{slug}", "User Story", "1234", "Short title"), "feature/1234-short-title");
        assert_eq!(branch_name("", "Bug", "77", "Crash on save"), "bugfix/77-crash-on-save");
        assert_eq!(branch_name("users/me/{id}", "Task", "5", "x"), "users/me/5");
        // An empty slug leaves no dangling dash.
        assert_eq!(branch_name("{type}/{id}-{slug}", "Task", "9", "!!!"), "feature/9");
        assert_eq!(branch_name("{slug}", "Task", "9", "!!!"), "work/9");
    }

    #[test]
    fn refs_lose_what_git_refuses() {
        assert_eq!(sanitize_ref("feat/a b..c"), "feat/a-b.c");
        assert_eq!(sanitize_ref("/feat//x.lock/"), "feat/x");
        assert_eq!(sanitize_ref("a:b?c*d[e"), "a-b-c-d-e");
        assert_eq!(sanitize_ref("-lead.trail."), "lead.trail");
    }

    #[test]
    fn dirty_tree_decisions() {
        assert_eq!(plan(0, true, Dirty::Ask), Plan::Proceed);
        assert_eq!(plan(3, false, Dirty::Ask), Plan::Proceed);
        assert_eq!(plan(3, true, Dirty::Ask), Plan::Ask);
        assert_eq!(plan(3, true, Dirty::Stash), Plan::Stash);
        assert_eq!(plan(3, true, Dirty::Worktree), Plan::Worktree);
        assert_eq!(plan(3, true, Dirty::Switch), Plan::Proceed);
        assert_eq!(Dirty::parse("stash"), Dirty::Stash);
        assert_eq!(Dirty::parse("nonsense"), Dirty::Ask);
    }

    fn row(instance_id: i32, project: &str, branch: &str, iid: i32) -> MergeRequestRow {
        serde_json::from_value(serde_json::json!({
            "instanceId": instance_id, "projectId": 1, "iid": iid, "title": "t",
            "projectPath": project,
            "author": {"id": 1, "name": "A", "username": "a", "avatarUrl": null},
            "sourceBranch": branch, "targetBranch": "main", "draft": false,
            "hasConflicts": false, "comments": 0, "webUrl": "u", "updatedAt": "x", "reason": "mine"
        }))
        .expect("a valid row")
    }

    #[test]
    fn requests_link_by_host_project_and_branch() {
        let rows = vec![
            row(1, "Shop/web", "feat/x", 10),
            row(1, "Shop/web", "feat/y", 11),
            row(2, "Shop/web", "feat/x", 12),
            row(1, "Shop/api", "feat/x", 13),
        ];
        let hosts = vec![(1, "dev.azure.com".to_owned()), (2, "gitlab.example.com".to_owned())];
        let found = matching_requests(rows, &hosts, "dev.azure.com", "shop/web", "feat/x");
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].iid, 10);
        assert_eq!(host_of("https://dev.azure.com/contoso"), "dev.azure.com");
        assert_eq!(host_of("https://GitLab.example.com:8443/x"), "gitlab.example.com:8443");
    }

    #[test]
    fn worktree_lists_are_read() {
        let text = "worktree C:/work/web\nHEAD abc\nbranch refs/heads/main\n\nworktree C:/work/.worktrees/feat-x\nHEAD def\nbranch refs/heads/feat/x\n\nworktree C:/work/old\nHEAD 123\ndetached\n";
        let found = parse_worktrees(text);
        assert_eq!(found.len(), 3);
        assert_eq!(found[1], ("C:/work/.worktrees/feat-x".to_owned(), Some("feat/x".to_owned())));
        assert_eq!(found[2].1, None);
    }

    // The tests below run a real git in a scratch folder, with a bare repo as `origin`.
    static COUNTER: AtomicU32 = AtomicU32::new(0);

    fn sh(dir: &Path, args: &[&str]) {
        let status = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "commit.gpgsign=false"])
            .args(args)
            .env("GIT_AUTHOR_NAME", "T")
            .env("GIT_AUTHOR_EMAIL", "t@example.com")
            .env("GIT_COMMITTER_NAME", "T")
            .env("GIT_COMMITTER_EMAIL", "t@example.com")
            .status()
            .expect("git runs");
        assert!(status.success(), "git {args:?} failed");
    }

    struct Scratch {
        root: PathBuf,
        repo: PathBuf,
    }

    impl Scratch {
        fn new() -> Self {
            let n = COUNTER.fetch_add(1, Ordering::SeqCst);
            let root = std::env::temp_dir().join(format!("kensa-wf-{}-{n}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(&root).expect("scratch");
            let origin = root.join("origin.git");
            let repo = root.join("clone");
            std::fs::create_dir_all(&origin).expect("origin dir");
            std::fs::create_dir_all(&repo).expect("clone dir");
            sh(&origin, &["init", "--bare", "-b", "main"]);
            sh(&repo, &["init", "-b", "main"]);
            std::fs::write(repo.join("a.txt"), "one\n").expect("write");
            sh(&repo, &["add", "."]);
            sh(&repo, &["commit", "-m", "first"]);
            sh(&repo, &["remote", "add", "origin", &origin.to_string_lossy()]);
            sh(&repo, &["push", "-u", "origin", "main"]);
            // A branch that exists only on origin, as a request's source branch does.
            sh(&repo, &["switch", "-c", "feat/x"]);
            std::fs::write(repo.join("b.txt"), "two\n").expect("write");
            sh(&repo, &["add", "."]);
            sh(&repo, &["commit", "-m", "second"]);
            sh(&repo, &["push", "origin", "feat/x"]);
            sh(&repo, &["switch", "main"]);
            sh(&repo, &["branch", "-D", "feat/x"]);
            sh(&repo, &["remote", "set-head", "origin", "main"]);
            Self { root, repo }
        }

        fn options(&self, in_place: bool, dirty: Dirty) -> Options {
            Options {
                in_place,
                worktree_folder: Some(self.root.join("trees")),
                dirty,
                stash_message: "kensa test".to_owned(),
            }
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn done(step: Step) -> Done {
        match step {
            Step::Done(done) => done,
            other => panic!("expected done, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn a_remote_branch_becomes_a_tracking_branch() {
        let scratch = Scratch::new();
        let step = work_on(Progress::NONE, &scratch.repo, Target::Existing("feat/x"), &scratch.options(true, Dirty::Ask))
            .await
            .expect("works");
        let result = done(step);
        assert!(!result.worktree && !result.stashed);
        assert_eq!(current_branch(&scratch.repo).await.as_deref(), Some("feat/x"));
        assert!(scratch.repo.join("b.txt").exists());
        let upstream = git(&scratch.repo, &["rev-parse", "--abbrev-ref", "feat/x@{upstream}"], &[]).await.expect("upstream");
        assert_eq!(upstream.trim(), "origin/feat/x");
    }

    #[tokio::test]
    async fn a_dirty_tree_asks_and_changes_nothing() {
        let scratch = Scratch::new();
        std::fs::write(scratch.repo.join("a.txt"), "changed\n").expect("write");
        let step = work_on(Progress::NONE, &scratch.repo, Target::Existing("feat/x"), &scratch.options(true, Dirty::Ask))
            .await
            .expect("works");
        assert_eq!(step, Step::NeedsDecision { dirty_files: 1 });
        assert_eq!(current_branch(&scratch.repo).await.as_deref(), Some("main"));
        assert_eq!(std::fs::read_to_string(scratch.repo.join("a.txt")).expect("read"), "changed\n");
    }

    #[tokio::test]
    async fn a_dirty_tree_is_stashed_when_asked_to() {
        let scratch = Scratch::new();
        std::fs::write(scratch.repo.join("a.txt"), "changed\n").expect("write");
        let result = done(
            work_on(Progress::NONE, &scratch.repo, Target::Existing("feat/x"), &scratch.options(true, Dirty::Stash))
                .await
                .expect("works"),
        );
        assert!(result.stashed);
        assert_eq!(current_branch(&scratch.repo).await.as_deref(), Some("feat/x"));
        let stashes = git(&scratch.repo, &["stash", "list"], &[]).await.expect("stash list");
        assert!(stashes.contains("kensa test"));
    }

    #[tokio::test]
    async fn a_worktree_leaves_the_current_branch_alone() {
        let scratch = Scratch::new();
        std::fs::write(scratch.repo.join("a.txt"), "changed\n").expect("write");
        let result = done(
            work_on(Progress::NONE, &scratch.repo, Target::Existing("feat/x"), &scratch.options(false, Dirty::Ask))
                .await
                .expect("works"),
        );
        assert!(result.worktree);
        assert!(result.path.join("b.txt").exists());
        assert_eq!(current_branch(&scratch.repo).await.as_deref(), Some("main"));
        // The branch is now checked out in the worktree, so a second try uses it as it is.
        let again = done(
            work_on(Progress::NONE, &scratch.repo, Target::Existing("feat/x"), &scratch.options(true, Dirty::Ask))
                .await
                .expect("works"),
        );
        assert!(again.already && again.worktree);
    }

    #[tokio::test]
    async fn an_issue_gets_a_branch_from_the_default_branch() {
        let scratch = Scratch::new();
        let result = done(
            work_on(Progress::NONE, &scratch.repo, Target::New("feature/1234-short-title"), &scratch.options(true, Dirty::Ask))
                .await
                .expect("works"),
        );
        assert!(result.created);
        assert_eq!(current_branch(&scratch.repo).await.as_deref(), Some("feature/1234-short-title"));
        // The new branch starts at main, so the second commit of feat/x is not in it.
        assert!(!scratch.repo.join("b.txt").exists());
        // Asking again reuses the branch.
        sh(&scratch.repo, &["switch", "main"]);
        let again = done(
            work_on(Progress::NONE, &scratch.repo, Target::New("feature/1234-short-title"), &scratch.options(true, Dirty::Ask))
                .await
                .expect("works"),
        );
        assert!(!again.created);
    }

    #[tokio::test]
    async fn a_missing_branch_is_an_error_not_a_guess() {
        let scratch = Scratch::new();
        let result = work_on(Progress::NONE, &scratch.repo, Target::Existing("nope/none"), &scratch.options(true, Dirty::Ask)).await;
        assert!(matches!(result, Err(AppError::NotFound(_))));
        assert_eq!(current_branch(&scratch.repo).await.as_deref(), Some("main"));
    }
}
