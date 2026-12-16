use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::util::fnv1a;

use super::{ConflictKind, ConflictSession, Strategy};

/// What a session remembers about one conflicted file.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct FileMeta {
    pub(super) path: String,
    pub(super) kind: ConflictKind,
    pub(super) binary: bool,
    pub(super) too_large: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Meta {
    pub(super) id: String,
    pub(super) repo_id: i32,
    pub(super) repo_path: String,
    pub(super) source_branch: String,
    pub(super) target_branch: String,
    pub(super) strategy: Strategy,
    pub(super) diff3: bool,
    pub(super) source_sha: String,
    pub(super) target_sha: String,
    pub(super) created_at: u64,
    pub(super) files: Vec<FileMeta>,
}

pub(super) fn root(data_dir: &Path) -> PathBuf {
    data_dir.join("conflicts")
}

pub(super) fn worktree_of(data_dir: &Path, id: &str) -> PathBuf {
    root(data_dir).join(id)
}

pub(super) fn meta_path(data_dir: &Path, id: &str) -> PathBuf {
    root(data_dir).join(format!("{id}.json"))
}

/// A short stable name for one request, so a repeat visit finds the same worktree.
pub fn session_id(repo_id: i32, source: &str, target: &str) -> String {
    let hash = fnv1a(source.bytes().chain([0]).chain(target.bytes()));
    format!("{repo_id}-{hash:08x}")
}

pub(super) fn valid_session(id: &str) -> bool {
    !id.is_empty() && id.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-')
}

pub(super) fn check_branch(name: &str) -> AppResult<()> {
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
pub(super) fn check_path(path: &str) -> AppResult<()> {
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

pub(super) fn load_meta(data_dir: &Path, id: &str) -> AppResult<Meta> {
    if !valid_session(id) {
        return Err(AppError::InvalidInput(
            "That is not a conflict session.".to_owned(),
        ));
    }
    let text = std::fs::read_to_string(meta_path(data_dir, id))
        .map_err(|_| AppError::NotFound(format!("conflict session {id}")))?;
    serde_json::from_str(&text).map_err(|error| AppError::Io(error.to_string()))
}

pub(super) fn save_meta(data_dir: &Path, meta: &Meta) -> AppResult<()> {
    std::fs::create_dir_all(root(data_dir))?;
    let text = serde_json::to_string(meta).map_err(|error| AppError::Io(error.to_string()))?;
    std::fs::write(meta_path(data_dir, &meta.id), text)?;
    Ok(())
}

pub(super) fn session_of(data_dir: &Path, meta: &Meta) -> ConflictSession {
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

pub(super) fn read_number(path: &Path) -> Option<u32> {
    std::fs::read_to_string(path).ok()?.trim().parse().ok()
}
