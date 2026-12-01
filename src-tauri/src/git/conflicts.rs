//! Resolving the conflicts of a request on the user's machine. A throwaway worktree in the app data
//! folder holds the merge (or the rebase), so the user's own folder is never touched. The
//! worktree stays until the result is pushed or the user gives up. A small JSON file beside it
//! remembers what the session is, so a restart of the app finds it again.

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::process::Command;

use crate::error::{AppError, AppResult};
use crate::git::checks::{self, FailureKind};
use crate::git::conflict_markers::{self as markers, Piece, Side};
use crate::git::exec::run as git_read;
use crate::git::stream::{self, Ended};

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

/// What a session remembers about one conflicted file.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct FileMeta {
    path: String,
    kind: ConflictKind,
    binary: bool,
    too_large: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Meta {
    id: String,
    repo_id: i32,
    repo_path: String,
    source_branch: String,
    target_branch: String,
    strategy: Strategy,
    diff3: bool,
    source_sha: String,
    target_sha: String,
    created_at: u64,
    files: Vec<FileMeta>,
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

// ---------- running git ----------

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

/// The bytes of a git object, or `None` when the command fails.
async fn bytes(dir: &Path, args: &[&str]) -> Option<Vec<u8>> {
    let mut command = Command::new("git");
    command
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let output = command.output().await.ok()?;
    output.status.success().then_some(output.stdout)
}

fn style(diff3: bool) -> &'static str {
    if diff3 {
        "merge.conflictStyle=diff3"
    } else {
        "merge.conflictStyle=merge"
    }
}

// ---------- names and folders ----------

fn root(data_dir: &Path) -> PathBuf {
    data_dir.join("conflicts")
}

fn worktree_of(data_dir: &Path, id: &str) -> PathBuf {
    root(data_dir).join(id)
}

fn meta_path(data_dir: &Path, id: &str) -> PathBuf {
    root(data_dir).join(format!("{id}.json"))
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs())
}

/// A short stable name for one request, so a repeat visit finds the same worktree.
pub fn session_id(repo_id: i32, source: &str, target: &str) -> String {
    let mut hash: u32 = 0x811c_9dc5;
    for byte in source.bytes().chain([0]).chain(target.bytes()) {
        hash ^= u32::from(byte);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    format!("{repo_id}-{hash:08x}")
}

fn valid_session(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-')
}

fn check_branch(name: &str) -> AppResult<()> {
    let bad = name.is_empty()
        || name.starts_with('-')
        || name.contains("..")
        || name
            .chars()
            .any(|ch| ch.is_control() || ch.is_whitespace() || "~^:?*[\\".contains(ch));
    if bad {
        return Err(AppError::InvalidInput(format!(
            "{name} is not a branch name git accepts."
        )));
    }
    Ok(())
}

/// A path inside the worktree: relative, with no `..`.
fn check_path(path: &str) -> AppResult<()> {
    let candidate = Path::new(path);
    let ok = !path.is_empty()
        && candidate
            .components()
            .all(|part| matches!(part, Component::Normal(_)));
    if ok {
        Ok(())
    } else {
        Err(AppError::InvalidInput(format!(
            "{path} is not a path in the repository."
        )))
    }
}

fn load_meta(data_dir: &Path, id: &str) -> AppResult<Meta> {
    if !valid_session(id) {
        return Err(AppError::InvalidInput(
            "That is not a conflict session.".to_owned(),
        ));
    }
    let text = std::fs::read_to_string(meta_path(data_dir, id))
        .map_err(|_| AppError::NotFound(format!("conflict session {id}")))?;
    serde_json::from_str(&text).map_err(|error| AppError::Io(error.to_string()))
}

fn save_meta(data_dir: &Path, meta: &Meta) -> AppResult<()> {
    std::fs::create_dir_all(root(data_dir))?;
    let text = serde_json::to_string(meta).map_err(|error| AppError::Io(error.to_string()))?;
    std::fs::write(meta_path(data_dir, &meta.id), text)?;
    Ok(())
}

// ---------- reading the worktree ----------

/// The stages git keeps for each unmerged path: bit 1 is the base, bit 2 stage 2, bit 4 stage 3.
async fn unmerged(dir: &Path) -> AppResult<BTreeMap<String, u8>> {
    let text = git_read(dir, &["ls-files", "-u", "-z"], &[]).await?;
    let mut found: BTreeMap<String, u8> = BTreeMap::new();
    for entry in text.split('\0').filter(|entry| !entry.is_empty()) {
        let Some((head, path)) = entry.split_once('\t') else {
            continue;
        };
        let stage: u8 = head
            .rsplit(' ')
            .next()
            .and_then(|value| value.parse().ok())
            .unwrap_or(0);
        if (1..=3).contains(&stage) {
            *found.entry(path.to_owned()).or_default() |= 1 << (stage - 1);
        }
    }
    Ok(found)
}

/// The stage that holds the source branch's version and the one that holds the target's.
/// A merge keeps the current branch (the source) as stage 2. A rebase replays the source commits,
/// so there the source is stage 3.
fn stages(strategy: Strategy) -> (u8, u8) {
    match strategy {
        Strategy::Merge => (2, 3),
        Strategy::Rebase => (3, 2),
    }
}

fn kind_of(mask: u8, strategy: Strategy) -> ConflictKind {
    let (source, target) = stages(strategy);
    let has = |stage: u8| mask & (1 << (stage - 1)) != 0;
    match (mask & 1 != 0, has(source), has(target)) {
        (base, true, true) => {
            if base {
                ConflictKind::BothModified
            } else {
                ConflictKind::BothAdded
            }
        }
        (_, false, true) => ConflictKind::DeletedBySource,
        (_, true, false) => ConflictKind::DeletedByTarget,
        (_, false, false) => ConflictKind::BothDeleted,
    }
}

async fn stage_size(dir: &Path, stage: u8, path: &str) -> Option<u64> {
    let out = bytes(dir, &["cat-file", "-s", &format!(":{stage}:{path}")]).await?;
    String::from_utf8_lossy(&out).trim().parse().ok()
}

async fn stage_bytes(dir: &Path, stage: u8, path: &str) -> Option<Vec<u8>> {
    bytes(dir, &["show", &format!(":{stage}:{path}")]).await
}

/// Look at a conflicted file once: its kind, and whether it is binary or too big to edit.
async fn describe(
    dir: &Path,
    path: &str,
    mask: u8,
    strategy: Strategy,
    renamed: &[String],
) -> FileMeta {
    let mut too_large = false;
    let mut binary = false;
    for stage in 1..=3u8 {
        if mask & (1 << (stage - 1)) == 0 {
            continue;
        }
        match stage_size(dir, stage, path).await {
            Some(size) if size > BIG_FILE => too_large = true,
            Some(_) => {
                if let Some(content) = stage_bytes(dir, stage, path).await
                    && (content.iter().take(8000).any(|byte| *byte == 0)
                        || std::str::from_utf8(&content).is_err())
                {
                    binary = true;
                }
            }
            None => {}
        }
    }
    let mut kind = kind_of(mask, strategy);
    if renamed.iter().any(|line| line.contains(path)) {
        kind = ConflictKind::Rename;
    }
    FileMeta {
        path: path.to_owned(),
        kind,
        binary,
        too_large,
    }
}

/// The `CONFLICT (rename/...)` lines of a merge or rebase.
fn rename_lines(output: &str) -> Vec<String> {
    output
        .lines()
        .filter(|line| {
            line.starts_with("CONFLICT (rename") || line.starts_with("CONFLICT (file/directory")
        })
        .map(str::to_owned)
        .collect()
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

fn session_of(data_dir: &Path, meta: &Meta) -> ConflictSession {
    ConflictSession {
        id: meta.id.clone(),
        repo_id: meta.repo_id,
        source_branch: meta.source_branch.clone(),
        target_branch: meta.target_branch.clone(),
        strategy: meta.strategy,
        diff3: meta.diff3,
        source_sha: meta.source_sha.clone(),
        target_sha: meta.target_sha.clone(),
        path: worktree_of(data_dir, &meta.id)
            .to_string_lossy()
            .into_owned(),
    }
}

fn read_number(path: &Path) -> Option<u32> {
    std::fs::read_to_string(path).ok()?.trim().parse().ok()
}

/// Where the session is: the files, the phase and the step of a rebase.
pub async fn status(data_dir: &Path, id: &str) -> AppResult<ConflictStatus> {
    let mut meta = load_meta(data_dir, id)?;
    let dir = worktree_of(data_dir, id);
    if !dir.exists() {
        return Err(AppError::NotFound(format!(
            "the worktree of conflict session {id}"
        )));
    }
    let open = unmerged(&dir).await?;
    // A rebase brings new conflicted files with each step.
    let mut changed = false;
    for (path, mask) in &open {
        if !meta.files.iter().any(|file| &file.path == path) {
            meta.files
                .push(describe(&dir, path, *mask, meta.strategy, &[]).await);
            changed = true;
        }
    }
    if changed {
        save_meta(data_dir, &meta)?;
    }
    let mut files = Vec::new();
    for file in &meta.files {
        let resolved = !open.contains_key(&file.path);
        let hunks = if resolved || file.binary || file.too_large {
            0
        } else {
            std::fs::read_to_string(dir.join(&file.path)).map_or(0, |text| markers::count(&text))
        };
        files.push(ConflictFileInfo {
            path: file.path.clone(),
            kind: file.kind,
            binary: file.binary,
            too_large: file.too_large,
            resolved,
            hunks,
        });
    }
    let total = u32::try_from(files.len()).unwrap_or(u32::MAX);
    let left = u32::try_from(open.len()).unwrap_or(u32::MAX);

    let git = git_dir(&dir).await?;
    let rebasing = git.join("rebase-merge").exists() || git.join("rebase-apply").exists();
    let merging = git.join("MERGE_HEAD").exists();
    let head = rev(&dir, "HEAD").await.unwrap_or_default();
    let phase = if (merging || rebasing) && left > 0 {
        Phase::Resolving
    } else if merging || rebasing {
        Phase::ReadyToCommit
    } else if head != meta.source_sha {
        Phase::Committed
    } else {
        Phase::UpToDate
    };
    let (step, steps) = if rebasing {
        let base = git.join("rebase-merge");
        (
            read_number(&base.join("msgnum")),
            read_number(&base.join("end")),
        )
    } else {
        (None, None)
    };
    let stale = rev(
        &dir,
        &format!("refs/remotes/{REMOTE}/{}", meta.source_branch),
    )
    .await
    .is_some_and(|sha| sha != meta.source_sha)
        || rev(
            &dir,
            &format!("refs/remotes/{REMOTE}/{}", meta.target_branch),
        )
        .await
        .is_some_and(|sha| sha != meta.target_sha);
    Ok(ConflictStatus {
        session: session_of(data_dir, &meta),
        phase,
        resolved: total.saturating_sub(left.min(total)),
        total,
        files,
        step,
        steps,
        stale,
        merge_message: format!(
            "Merge branch '{}' into '{}'",
            meta.target_branch, meta.source_branch
        ),
        head,
    })
}

// ---------- start, stop ----------

/// Remove the worktree and the notes of a session. A merge or rebase in it is abandoned.
pub async fn remove(data_dir: &Path, id: &str) -> AppResult<()> {
    if !valid_session(id) {
        return Err(AppError::InvalidInput(
            "That is not a conflict session.".to_owned(),
        ));
    }
    let dir = worktree_of(data_dir, id);
    let meta = load_meta(data_dir, id).ok();
    if dir.exists() {
        // Both fail when nothing is in progress, which is fine.
        let _ = git_read(&dir, &["merge", "--abort"], &[]).await;
        let _ = git_read(&dir, &["rebase", "--abort"], &[]).await;
    }
    if let Some(meta) = &meta {
        let repo = PathBuf::from(&meta.repo_path);
        let _ = git_read(
            &repo,
            &["worktree", "remove", "--force", &dir.to_string_lossy()],
            &[],
        )
        .await;
    }
    if dir.exists() {
        // Git leaves read-only files on Windows. Clear the flag and try again.
        if std::fs::remove_dir_all(&dir).is_err() {
            clear_readonly(&dir);
            let _ = std::fs::remove_dir_all(&dir);
        }
    }
    if let Some(meta) = &meta {
        let _ = git_read(Path::new(&meta.repo_path), &["worktree", "prune"], &[]).await;
    }
    let _ = std::fs::remove_file(meta_path(data_dir, id));
    Ok(())
}

fn clear_readonly(dir: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if let Ok(info) = entry.metadata() {
            let mut permissions = info.permissions();
            #[allow(clippy::permissions_set_readonly_false)]
            permissions.set_readonly(false);
            let _ = std::fs::set_permissions(&path, permissions);
            if info.is_dir() {
                clear_readonly(&path);
            }
        }
    }
}

/// Remove sessions nobody touched for two weeks and folders with no notes. It runs at start-up.
pub async fn cleanup_stale(data_dir: &Path) {
    let Ok(entries) = std::fs::read_dir(root(data_dir)) else {
        return;
    };
    let mut known = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
        else {
            continue;
        };
        if let Some(id) = name.strip_suffix(".json") {
            known.push(id.to_owned());
            let old = load_meta(data_dir, id).map_or(true, |meta| {
                now().saturating_sub(meta.created_at) > STALE_AFTER.as_secs()
            });
            if old {
                let _ = remove(data_dir, id).await;
            }
        }
    }
    let Ok(entries) = std::fs::read_dir(root(data_dir)) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        if path.is_dir() && !known.contains(&name) {
            if std::fs::remove_dir_all(&path).is_err() {
                clear_readonly(&path);
                let _ = std::fs::remove_dir_all(&path);
            }
        }
    }
}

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
        created_at: now(),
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

// ---------- reading one file ----------

fn pieces_to_segments(pieces: &[Piece]) -> Vec<Segment> {
    let mut next = 0;
    pieces
        .iter()
        .map(|piece| match piece {
            Piece::Text(lines) => Segment::Text {
                lines: lines.clone(),
            },
            Piece::Conflict(hunk) => {
                next += 1;
                Segment::Conflict {
                    id: next,
                    source: hunk.source.clone(),
                    target: hunk.target.clone(),
                    base: hunk.base.clone(),
                    source_label: hunk.source_label.clone(),
                    target_label: hunk.target_label.clone(),
                    start_line: hunk.start_line,
                }
            }
        })
        .collect()
}

async fn stage_text(dir: &Path, stage: u8, path: &str) -> Option<String> {
    String::from_utf8(stage_bytes(dir, stage, path).await?).ok()
}

/// The three versions of a file, the file as it is now, and its conflicts split out.
pub async fn file(data_dir: &Path, id: &str, path: &str) -> AppResult<ConflictFileContent> {
    check_path(path)?;
    let meta = load_meta(data_dir, id)?;
    let entry = meta
        .files
        .iter()
        .find(|file| file.path == path)
        .ok_or_else(|| AppError::NotFound(format!("{path} in this session")))?;
    let dir = worktree_of(data_dir, id);
    let open = unmerged(&dir).await?;
    let resolved = !open.contains_key(path);
    let mut content = ConflictFileContent {
        path: path.to_owned(),
        kind: entry.kind,
        resolved,
        binary: entry.binary,
        too_large: entry.too_large,
        crlf: false,
        base: None,
        source: None,
        target: None,
        merged: String::new(),
        segments: Vec::new(),
    };
    if entry.binary || entry.too_large {
        return Ok(content);
    }
    let Ok(raw) = std::fs::read(dir.join(path)).map(String::from_utf8) else {
        // A file the conflict deleted has no text in the worktree.
        return Ok(file_without_text(content, &dir, &meta, resolved).await);
    };
    let Ok(merged) = raw else {
        content.binary = true;
        return Ok(content);
    };
    content.crlf = merged.contains("\r\n");
    let swap = meta.strategy == Strategy::Rebase;
    content.segments = if resolved {
        vec![Segment::Text {
            lines: merged.split_inclusive('\n').map(str::to_owned).collect(),
        }]
    } else {
        pieces_to_segments(&markers::parse(&merged, swap))
    };
    content.merged = merged;
    if !resolved {
        let (source, target) = stages(meta.strategy);
        content.base = stage_text(&dir, 1, path).await;
        content.source = stage_text(&dir, source, path).await;
        content.target = stage_text(&dir, target, path).await;
    }
    Ok(content)
}

async fn file_without_text(
    mut content: ConflictFileContent,
    dir: &Path,
    meta: &Meta,
    resolved: bool,
) -> ConflictFileContent {
    if !resolved {
        let (source, target) = stages(meta.strategy);
        content.base = stage_text(dir, 1, &content.path).await;
        content.source = stage_text(dir, source, &content.path).await;
        content.target = stage_text(dir, target, &content.path).await;
    }
    content
}

// ---------- resolving ----------

/// Write the text the user settled on and stage it. A text that still holds conflict markers is refused.
pub async fn save(
    data_dir: &Path,
    id: &str,
    path: &str,
    text: &str,
    crlf: bool,
) -> AppResult<ConflictStatus> {
    check_path(path)?;
    let meta = load_meta(data_dir, id)?;
    if !meta.files.iter().any(|file| file.path == path) {
        return Err(AppError::NotFound(format!("{path} in this session")));
    }
    if markers::count(text) > 0 {
        return Err(AppError::InvalidInput(
            "The text still has conflict markers.".to_owned(),
        ));
    }
    let text = if crlf {
        text.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        text.to_owned()
    };
    let dir = worktree_of(data_dir, id);
    let full = dir.join(path);
    if let Some(parent) = full.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&full, text)?;
    git_read(&dir, &["add", "--", path], &[]).await?;
    status(data_dir, id).await
}

fn side_flag(stage: u8) -> &'static str {
    if stage == 2 { "--ours" } else { "--theirs" }
}

/// Settle one file by taking a whole side, or every conflict in it the same way.
pub async fn choose(
    data_dir: &Path,
    id: &str,
    path: &str,
    side: Side,
) -> AppResult<ConflictStatus> {
    choose_one(data_dir, id, path, side).await?;
    status(data_dir, id).await
}

async fn choose_one(data_dir: &Path, id: &str, path: &str, side: Side) -> AppResult<()> {
    check_path(path)?;
    let meta = load_meta(data_dir, id)?;
    let entry = meta
        .files
        .iter()
        .find(|file| file.path == path)
        .ok_or_else(|| AppError::NotFound(format!("{path} in this session")))?;
    let dir = worktree_of(data_dir, id);
    let open = unmerged(&dir).await?;
    let Some(mask) = open.get(path).copied() else {
        return Ok(());
    };
    let (source_stage, target_stage) = stages(meta.strategy);
    let whole_file = entry.binary
        || entry.too_large
        || entry.kind != ConflictKind::BothModified && entry.kind != ConflictKind::BothAdded;
    if !whole_file
        && let Ok(text) = std::fs::read_to_string(dir.join(path))
        && markers::count(&text) > 0
    {
        let pieces = markers::parse(&text, meta.strategy == Strategy::Rebase);
        std::fs::write(dir.join(path), markers::resolve_all(&pieces, side))?;
        git_read(&dir, &["add", "--", path], &[]).await?;
        return Ok(());
    }
    let stage = match side {
        Side::Source => source_stage,
        Side::Target => target_stage,
        Side::Both => {
            return Err(AppError::InvalidInput(
                "This file cannot keep both sides. Keep the source or the target.".to_owned(),
            ));
        }
    };
    if mask & (1 << (stage - 1)) == 0 {
        // The side deleted the file, so taking it deletes the file.
        git_read(&dir, &["rm", "-f", "--", path], &[]).await?;
    } else {
        git_read(&dir, &["checkout", side_flag(stage), "--", path], &[]).await?;
        git_read(&dir, &["add", "--", path], &[]).await?;
    }
    Ok(())
}

/// Settle every file that is still open with one side. Files that cannot keep both sides are left open.
pub async fn choose_all(data_dir: &Path, id: &str, side: Side) -> AppResult<ConflictStatus> {
    let current = status(data_dir, id).await?;
    for file in current.files.iter().filter(|file| !file.resolved) {
        if side == Side::Both && (file.binary || file.too_large) {
            continue;
        }
        if let Err(error) = choose_one(data_dir, id, &file.path, side).await
            && !matches!(error, AppError::InvalidInput(_))
        {
            return Err(error);
        }
    }
    status(data_dir, id).await
}

/// Put the conflict back in a file that was resolved, so it can be done again.
pub async fn reopen(data_dir: &Path, id: &str, path: &str) -> AppResult<ConflictStatus> {
    check_path(path)?;
    let meta = load_meta(data_dir, id)?;
    let dir = worktree_of(data_dir, id);
    write(
        &dir,
        &["-c", style(meta.diff3), "checkout", "--merge", "--", path],
        &[],
    )
    .await?;
    status(data_dir, id).await
}

// ---------- finishing ----------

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

// ---------- tests ----------

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    static COUNTER: AtomicU32 = AtomicU32::new(0);

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "kensa-cr-{}-{}-{name}",
            std::process::id(),
            COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn git_sync(dir: &Path, args: &[&str]) -> String {
        let output = std::process::Command::new("git")
            .arg("-C")
            .arg(dir)
            .args([
                "-c",
                "user.name=Test",
                "-c",
                "user.email=test@example.com",
                "-c",
                "commit.gpgsign=false",
            ])
            .args([
                "-c",
                "core.autocrlf=false",
                "-c",
                "protocol.file.allow=always",
            ])
            .args(args)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "git {args:?} failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8_lossy(&output.stdout).into_owned()
    }

    fn put(dir: &Path, path: &str, content: &[u8]) {
        if let Some(parent) = dir.join(path).parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(dir.join(path), content).unwrap();
    }

    fn commit_all(dir: &Path, message: &str) {
        git_sync(dir, &["add", "-A"]);
        git_sync(dir, &["commit", "-m", message]);
    }

    struct Fixture {
        data: PathBuf,
        clone: PathBuf,
        origin: PathBuf,
    }

    /// A remote with `main` and `feature` that both changed some files, and a clone of it.
    fn fixture(
        name: &str,
        setup: impl Fn(&Path),
        on_feature: impl Fn(&Path),
        on_main: impl Fn(&Path),
    ) -> Fixture {
        let base = scratch(name);
        let origin = base.join("origin.git");
        let work = base.join("work");
        let clone = base.join("clone");
        let data = base.join("data");
        std::fs::create_dir_all(&origin).unwrap();
        git_sync(&origin, &["init", "--bare", "-b", "main"]);
        std::fs::create_dir_all(&work).unwrap();
        git_sync(&work, &["init", "-b", "main"]);
        git_sync(
            &work,
            &["remote", "add", "origin", &origin.to_string_lossy()],
        );
        setup(&work);
        commit_all(&work, "base");
        git_sync(&work, &["push", "origin", "main"]);
        git_sync(&work, &["checkout", "-b", "feature"]);
        on_feature(&work);
        commit_all(&work, "feature change");
        git_sync(&work, &["push", "origin", "feature"]);
        git_sync(&work, &["checkout", "main"]);
        on_main(&work);
        commit_all(&work, "main change");
        git_sync(&work, &["push", "origin", "main"]);
        let parent = base.clone();
        git_sync(&parent, &["clone", &origin.to_string_lossy(), "clone"]);
        // A global autocrlf setting would change the line endings the tests check.
        git_sync(&clone, &["config", "core.autocrlf", "false"]);
        Fixture {
            data,
            clone,
            origin,
        }
    }

    fn lines(items: &[&str]) -> Vec<u8> {
        let mut text = items.join("\n");
        text.push('\n');
        text.into_bytes()
    }

    fn request<'a>(f: &'a Fixture, strategy: Strategy, restart: bool) -> Prepare<'a> {
        Prepare {
            data_dir: &f.data,
            repo_id: 1,
            repo: &f.clone,
            source: "feature",
            target: "main",
            strategy,
            diff3: true,
            restart,
        }
    }

    fn simple(name: &str) -> Fixture {
        fixture(
            name,
            |dir| {
                put(dir, "a.txt", &lines(&["one", "two", "three"]));
                put(dir, "b.txt", &lines(&["keep"]));
            },
            |dir| put(dir, "a.txt", &lines(&["one", "two feature", "three"])),
            |dir| put(dir, "a.txt", &lines(&["one", "two main", "three"])),
        )
    }

    #[tokio::test]
    async fn prepares_a_merge_and_lists_the_conflicted_files() {
        let f = simple("prepare");
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        assert_eq!(status.phase, Phase::Resolving);
        assert_eq!(status.total, 1);
        assert_eq!(status.resolved, 0);
        assert_eq!(status.files[0].path, "a.txt");
        assert_eq!(status.files[0].kind, ConflictKind::BothModified);
        assert_eq!(status.files[0].hunks, 1);
        assert_eq!(status.merge_message, "Merge branch 'main' into 'feature'");
        // The user's own folder was never touched.
        assert!(
            git_sync(&f.clone, &["status", "--porcelain"])
                .trim()
                .is_empty()
        );
        assert!(!f.clone.join(".git").join("MERGE_HEAD").exists());
        let content = file(&f.data, &status.session.id, "a.txt").await.unwrap();
        assert!(!content.resolved && !content.binary);
        assert_eq!(content.base.as_deref(), Some("one\ntwo\nthree\n"));
        assert_eq!(content.source.as_deref(), Some("one\ntwo feature\nthree\n"));
        assert_eq!(content.target.as_deref(), Some("one\ntwo main\nthree\n"));
        assert_eq!(content.segments.len(), 3);
        match &content.segments[1] {
            Segment::Conflict {
                source,
                target,
                base,
                ..
            } => {
                assert_eq!(source, &vec!["two feature\n".to_owned()]);
                assert_eq!(target, &vec!["two main\n".to_owned()]);
                assert_eq!(base.as_ref().map(Vec::len), Some(1));
            }
            Segment::Text { .. } => panic!("expected a conflict"),
        }
        remove(&f.data, &status.session.id).await.unwrap();
        let _ = f.origin;
    }

    #[tokio::test]
    async fn saves_a_resolution_and_commits_a_merge_with_two_parents() {
        let f = simple("finish");
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        let id = status.session.id.clone();
        let refused = save(
            &f.data,
            &id,
            "a.txt",
            "<<<<<<< x\na\n=======\nb\n>>>>>>> y\n",
            false,
        )
        .await;
        assert!(refused.is_err());
        let after = save(&f.data, &id, "a.txt", "one\ntwo both\nthree\n", false)
            .await
            .unwrap();
        assert_eq!((after.phase, after.resolved), (Phase::ReadyToCommit, 1));
        let plan = commit_plan(&f.data, &id, &after.merge_message, false).unwrap();
        git_sync(&plan.dir, &["commit", "-m", &after.merge_message]);
        let done = status_after_commit(&f, &id).await;
        assert_eq!(done.phase, Phase::Committed);
        let parents = git_sync(&plan.dir, &["rev-list", "--parents", "-n", "1", "HEAD"]);
        assert_eq!(parents.split_whitespace().count(), 3);
        // The push goes to the source branch of the remote.
        let push = push_plan(&f.data, &id, false).unwrap();
        let args: Vec<&str> = push.args.iter().map(String::as_str).collect();
        git_sync(&plan.dir, &args);
        let tip = git_sync(&f.origin, &["rev-parse", "feature"]);
        assert_eq!(tip.trim(), done.head);
        remove(&f.data, &id).await.unwrap();
        assert!(!worktree_of(&f.data, &id).exists());
        assert!(!meta_path(&f.data, &id).exists());
        // The worktree is gone from the user's repo too.
        assert!(!git_sync(&f.clone, &["worktree", "list"]).contains("conflicts"));
    }

    async fn status_after_commit(f: &Fixture, id: &str) -> ConflictStatus {
        status(&f.data, id).await.unwrap()
    }

    #[tokio::test]
    async fn chooses_a_side_for_one_file_and_for_all() {
        let f = fixture(
            "sides",
            |dir| {
                put(dir, "a.txt", &lines(&["1", "2", "3"]));
                put(dir, "b.txt", &lines(&["x", "y", "z"]));
            },
            |dir| {
                put(dir, "a.txt", &lines(&["1", "feature", "3"]));
                put(dir, "b.txt", &lines(&["x", "feature b", "z"]));
            },
            |dir| {
                put(dir, "a.txt", &lines(&["1", "main", "3"]));
                put(dir, "b.txt", &lines(&["x", "main b", "z"]));
            },
        );
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        let id = status.session.id.clone();
        assert_eq!(status.total, 2);
        let one = choose(&f.data, &id, "a.txt", Side::Target).await.unwrap();
        assert_eq!(one.resolved, 1);
        let dir = worktree_of(&f.data, &id);
        assert_eq!(
            std::fs::read_to_string(dir.join("a.txt")).unwrap(),
            "1\nmain\n3\n"
        );
        let all = choose_all(&f.data, &id, Side::Both).await.unwrap();
        assert_eq!(all.phase, Phase::ReadyToCommit);
        assert_eq!(
            std::fs::read_to_string(dir.join("b.txt")).unwrap(),
            "x\nfeature b\nmain b\nz\n"
        );
        // A resolved file can be opened again.
        let again = reopen(&f.data, &id, "a.txt").await.unwrap();
        assert_eq!(again.resolved, 1);
        assert_eq!(again.files[0].hunks, 1);
        remove(&f.data, &id).await.unwrap();
    }

    #[tokio::test]
    async fn keeps_crlf_line_endings() {
        let f = fixture(
            "crlf",
            |dir| put(dir, "w.txt", b"one\r\ntwo\r\nthree\r\n"),
            |dir| put(dir, "w.txt", b"one\r\ntwo feature\r\nthree\r\n"),
            |dir| put(dir, "w.txt", b"one\r\ntwo main\r\nthree\r\n"),
        );
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        let id = status.session.id.clone();
        let content = file(&f.data, &id, "w.txt").await.unwrap();
        assert!(content.crlf);
        match &content.segments[1] {
            Segment::Conflict { source, target, .. } => {
                assert_eq!(source, &vec!["two feature\r\n".to_owned()]);
                assert_eq!(target, &vec!["two main\r\n".to_owned()]);
            }
            Segment::Text { .. } => panic!("expected a conflict"),
        }
        save(&f.data, &id, "w.txt", "one\ntwo both\nthree\n", true)
            .await
            .unwrap();
        let written = std::fs::read(worktree_of(&f.data, &id).join("w.txt")).unwrap();
        assert_eq!(written, b"one\r\ntwo both\r\nthree\r\n");
        remove(&f.data, &id).await.unwrap();
    }

    #[tokio::test]
    async fn handles_a_file_that_one_side_deleted() {
        let f = fixture(
            "delete",
            |dir| {
                put(dir, "gone.txt", &lines(&["a", "b"]));
                put(dir, "other.txt", &lines(&["o"]));
            },
            |dir| std::fs::remove_file(dir.join("gone.txt")).unwrap(),
            |dir| put(dir, "gone.txt", &lines(&["a", "b changed"])),
        );
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        let id = status.session.id.clone();
        assert_eq!(status.files[0].kind, ConflictKind::DeletedBySource);
        let content = file(&f.data, &id, "gone.txt").await.unwrap();
        assert!(content.source.is_none());
        assert_eq!(content.target.as_deref(), Some("a\nb changed\n"));
        assert!(choose(&f.data, &id, "gone.txt", Side::Both).await.is_err());
        let kept = choose(&f.data, &id, "gone.txt", Side::Target)
            .await
            .unwrap();
        assert_eq!(kept.phase, Phase::ReadyToCommit);
        assert!(worktree_of(&f.data, &id).join("gone.txt").exists());
        let again = prepare(request(&f, Strategy::Merge, true)).await.unwrap();
        assert_eq!(again.resolved, 0);
        let deleted = choose(&f.data, &id, "gone.txt", Side::Source)
            .await
            .unwrap();
        assert_eq!(deleted.resolved, 1);
        assert!(!worktree_of(&f.data, &id).join("gone.txt").exists());
        remove(&f.data, &id).await.unwrap();
    }

    #[tokio::test]
    async fn offers_only_a_side_for_a_binary_file() {
        let f = fixture(
            "binary",
            |dir| put(dir, "img.bin", &[0, 1, 2, 3]),
            |dir| put(dir, "img.bin", &[0, 9, 9, 9]),
            |dir| put(dir, "img.bin", &[0, 7, 7, 7]),
        );
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        let id = status.session.id.clone();
        assert!(status.files[0].binary);
        let content = file(&f.data, &id, "img.bin").await.unwrap();
        assert!(content.binary && content.segments.is_empty());
        assert!(choose(&f.data, &id, "img.bin", Side::Both).await.is_err());
        choose(&f.data, &id, "img.bin", Side::Source).await.unwrap();
        assert_eq!(
            std::fs::read(worktree_of(&f.data, &id).join("img.bin")).unwrap(),
            vec![0, 9, 9, 9]
        );
        remove(&f.data, &id).await.unwrap();
    }

    #[tokio::test]
    async fn reuses_a_session_and_notices_when_the_branches_moved() {
        let f = simple("reuse");
        let first = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        let id = first.session.id.clone();
        choose(&f.data, &id, "a.txt", Side::Source).await.unwrap();
        // A second visit finds the work that was done.
        let second = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        assert_eq!(second.resolved, 1);
        assert!(!second.stale);
        // The target moves on the remote. The session says so.
        let work = f.data.parent().unwrap().join("work");
        git_sync(&work, &["checkout", "main"]);
        put(&work, "c.txt", b"new\n");
        commit_all(&work, "more main");
        git_sync(&work, &["push", "origin", "main"]);
        git_sync(&f.clone, &["fetch", "origin"]);
        assert!(status(&f.data, &id).await.unwrap().stale);
        // Starting again throws the old work away.
        let fresh = prepare(request(&f, Strategy::Merge, true)).await.unwrap();
        assert_eq!((fresh.resolved, fresh.stale), (0, false));
        remove(&f.data, &id).await.unwrap();
    }

    #[tokio::test]
    async fn a_clean_merge_and_an_up_to_date_branch_have_nothing_to_resolve() {
        let f = fixture(
            "clean",
            |dir| put(dir, "a.txt", &lines(&["1"])),
            |dir| put(dir, "f.txt", &lines(&["feature"])),
            |dir| put(dir, "m.txt", &lines(&["main"])),
        );
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        assert_eq!((status.phase, status.total), (Phase::ReadyToCommit, 0));
        remove(&f.data, &status.session.id).await.unwrap();
    }

    #[tokio::test]
    async fn rebases_commit_by_commit_and_pushes_with_a_lease() {
        let f = simple("rebase");
        let status = prepare(request(&f, Strategy::Rebase, false)).await.unwrap();
        let id = status.session.id.clone();
        assert_eq!(status.phase, Phase::Resolving);
        assert_eq!((status.step, status.steps), (Some(1), Some(1)));
        // The source is stage 3 in a rebase, and the parser swaps the sides to match.
        let content = file(&f.data, &id, "a.txt").await.unwrap();
        assert_eq!(content.source.as_deref(), Some("one\ntwo feature\nthree\n"));
        match &content.segments[1] {
            Segment::Conflict { source, target, .. } => {
                assert_eq!(source, &vec!["two feature\n".to_owned()]);
                assert_eq!(target, &vec!["two main\n".to_owned()]);
            }
            Segment::Text { .. } => panic!("expected a conflict"),
        }
        choose(&f.data, &id, "a.txt", Side::Source).await.unwrap();
        assert_eq!(
            std::fs::read_to_string(worktree_of(&f.data, &id).join("a.txt")).unwrap(),
            "one\ntwo feature\nthree\n"
        );
        let plan = commit_plan(&f.data, &id, "", false).unwrap();
        let args: Vec<&str> = plan.args.iter().map(String::as_str).collect();
        let (_, _) = write(&plan.dir, &args, &[]).await.unwrap();
        let done = status_after_commit(&f, &id).await;
        assert_eq!(done.phase, Phase::Committed);
        let push = push_plan(&f.data, &id, false).unwrap();
        assert!(
            push.args
                .iter()
                .any(|arg| arg.starts_with("--force-with-lease=refs/heads/feature:"))
        );
        remove(&f.data, &id).await.unwrap();
    }

    #[tokio::test]
    async fn abort_removes_the_worktree_and_cleanup_removes_strays() {
        let f = simple("abort");
        let status = prepare(request(&f, Strategy::Merge, false)).await.unwrap();
        let id = status.session.id.clone();
        remove(&f.data, &id).await.unwrap();
        assert!(!worktree_of(&f.data, &id).exists());
        assert!(!git_sync(&f.clone, &["worktree", "list"]).contains("conflicts"));
        assert!(status_error(&f, &id).await);
        // A folder with no notes is removed at start-up.
        std::fs::create_dir_all(root(&f.data).join("9-deadbeef")).unwrap();
        cleanup_stale(&f.data).await;
        assert!(!root(&f.data).join("9-deadbeef").exists());
    }

    async fn status_error(f: &Fixture, id: &str) -> bool {
        status(&f.data, id).await.is_err()
    }

    #[tokio::test]
    async fn refuses_paths_and_branches_that_could_escape() {
        let f = simple("paths");
        assert!(check_path("../x").is_err());
        assert!(check_path("/etc/passwd").is_err());
        assert!(check_path("a/b.txt").is_ok());
        assert!(check_branch("--upload-pack=x").is_err());
        assert!(check_branch("feat/ok-1").is_ok());
        let mut bad = request(&f, Strategy::Merge, false);
        bad.source = "-x";
        assert!(prepare(bad).await.is_err());
    }
}
