use std::path::Path;

use crate::error::{AppError, AppResult};
use crate::git::conflict_markers as markers;
use crate::git::conflict_markers::{Piece, Side};
use crate::git::exec::run as git_read;

use super::meta::{check_path, load_meta, Meta, worktree_of};
use super::status::{stage_bytes, stages, status, unmerged};
use super::{ConflictFileContent, ConflictKind, ConflictStatus, Segment, Strategy, style, write};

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
