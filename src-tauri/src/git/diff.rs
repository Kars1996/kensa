use std::path::Path;

use crate::error::AppResult;
use crate::git::exec::run as git;

/// The most untracked files the unstaged patch includes.
const MAX_UNTRACKED_FILES: usize = 300;
/// The largest untracked file Kensa reads as text.
const MAX_UNTRACKED_BYTES: u64 = 1_000_000;

/// The patch for one commit, compared with its first parent.
pub async fn commit_patch(repo: &Path, sha: &str) -> AppResult<String> {
    git(
        repo,
        &[
            "show",
            "--format=",
            "-m",
            "--first-parent",
            "-M",
            "--no-ext-diff",
            "--unified=3",
            sha,
        ],
        &[],
    )
    .await
}

/// Every staged change as one patch.
pub async fn staged_patch(repo: &Path) -> AppResult<String> {
    git(
        repo,
        &["diff", "--cached", "-M", "--no-ext-diff", "--unified=3"],
        &[],
    )
    .await
}

/// Every unstaged change as one patch, then each untracked file as a new file.
/// The untracked patches are built here, so no extra `git` process starts per file.
pub async fn unstaged_patch(repo: &Path) -> AppResult<String> {
    let (tracked, untracked) = tokio::join!(
        git(repo, &["diff", "-M", "--no-ext-diff", "--unified=3"], &[]),
        git(
            repo,
            &["ls-files", "--others", "--exclude-standard", "-z"],
            &[],
        )
    );
    let mut patch = tracked?;
    let repo = repo.to_owned();
    let new_files = tokio::task::spawn_blocking(move || {
        untracked
            .unwrap_or_default()
            .split('\0')
            .filter(|path| !path.is_empty())
            .take(MAX_UNTRACKED_FILES)
            .filter_map(|path| new_file_patch(&repo, path))
            .collect::<String>()
    })
    .await
    .unwrap_or_default();
    if !patch.is_empty() && !patch.ends_with('\n') {
        patch.push('\n');
    }
    patch.push_str(&new_files);
    Ok(patch)
}

/// Write the patch git would show for a new file. Binary and very large files get a header only.
fn new_file_patch(repo: &Path, path: &str) -> Option<String> {
    let full = repo.join(path);
    let metadata = std::fs::metadata(&full).ok()?;
    if !metadata.is_file() {
        return None;
    }
    let mut out = format!("diff --git a/{path} b/{path}\nnew file mode 100644\n");
    let bytes = if metadata.len() > MAX_UNTRACKED_BYTES {
        None
    } else {
        std::fs::read(&full).ok()
    };
    let Some(bytes) = bytes.filter(|bytes| !bytes.contains(&0)) else {
        out.push_str(&format!("Binary files /dev/null and b/{path} differ\n"));
        return Some(out);
    };
    let text = String::from_utf8_lossy(&bytes);
    // An empty new file has no hunk.
    if text.is_empty() {
        return Some(out);
    }
    let lines: Vec<&str> = text.split_inclusive('\n').collect();
    out.push_str(&format!(
        "--- /dev/null\n+++ b/{path}\n@@ -0,0 +1,{} @@\n",
        lines.len()
    ));
    for line in &lines {
        out.push('+');
        out.push_str(line.strip_suffix('\n').unwrap_or(line));
        out.push('\n');
    }
    if !text.ends_with('\n') {
        out.push_str("\\ No newline at end of file\n");
    }
    Some(out)
}

/// The full text of a file at one point, so the diff can show unchanged lines.
/// `rev` is `WORKTREE`, `INDEX`, or any commit-ish. Binary and missing files give `None`.
pub async fn read_version(repo: &Path, rev: &str, path: &str) -> AppResult<Option<String>> {
    let text = match rev {
        "WORKTREE" => std::fs::read(repo.join(path))
            .ok()
            .map(|bytes| String::from_utf8_lossy(&bytes).into_owned()),
        "INDEX" => git(repo, &["show", &format!(":{path}")], &[]).await.ok(),
        _ => git(repo, &["show", &format!("{rev}:{path}")], &[]).await.ok(),
    };
    Ok(text.filter(|text| !text.contains('\0')))
}

/// `true` for a full commit hash, or a hash with `^` for its first parent. These never change.
pub fn is_immutable_rev(rev: &str) -> bool {
    let hash = rev.strip_suffix('^').unwrap_or(rev);
    hash.len() == 40 && hash.bytes().all(|byte| byte.is_ascii_hexdigit())
}
