use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::error::{AppError, AppResult};
use crate::git::conflict_markers as markers;
use crate::git::exec::{run as git_read, run_bytes};
use crate::util::now_secs;

use super::meta::{
    FileMeta, load_meta, meta_path, read_number, root, save_meta, session_of, valid_session,
    worktree_of,
};
use super::{
    BIG_FILE, ConflictFileInfo, ConflictKind, ConflictStatus, git_dir, Phase, REMOTE, rev,
    STALE_AFTER, Strategy,
};

/// The stages git keeps for each unmerged path: bit 1 is the base, bit 2 stage 2, bit 4 stage 3.
pub(super) async fn unmerged(dir: &Path) -> AppResult<BTreeMap<String, u8>> {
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
pub(super) fn stages(strategy: Strategy) -> (u8, u8) {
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
    let out = run_bytes(dir, &["cat-file", "-s", &format!(":{stage}:{path}")]).await?;
    String::from_utf8_lossy(&out).trim().parse().ok()
}

pub(super) async fn stage_bytes(dir: &Path, stage: u8, path: &str) -> Option<Vec<u8>> {
    run_bytes(dir, &["show", &format!(":{stage}:{path}")]).await
}

/// Look at a conflicted file once: its kind, and whether it is binary or too big to edit.
pub(super) async fn describe(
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
pub(super) fn rename_lines(output: &str) -> Vec<String> {
    output
        .lines()
        .filter(|line| {
            line.starts_with("CONFLICT (rename") || line.starts_with("CONFLICT (file/directory")
        })
        .map(str::to_owned)
        .collect()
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

pub(super) fn clear_readonly(dir: &Path) {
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
                (now_secs() as u64).saturating_sub(meta.created_at) > STALE_AFTER.as_secs()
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
