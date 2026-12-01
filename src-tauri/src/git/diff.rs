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

/// The bytes of a file at one point. `rev` is as for `read_version`. Used for pictures.
pub async fn read_bytes(repo: &Path, rev: &str, path: &str) -> Option<Vec<u8>> {
    use tokio::process::Command;
    if rev == "WORKTREE" {
        return std::fs::read(repo.join(path)).ok();
    }
    let spec = if rev == "INDEX" { format!(":{path}") } else { format!("{rev}:{path}") };
    let mut command = Command::new("git");
    command.arg("-C").arg(repo).args(["show", &spec]).kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let output = command.output().await.ok()?;
    output.status.success().then_some(output.stdout)
}

/// The picture type for a file name, or `None` when the name is not a picture.
pub fn image_mime(path: &str) -> Option<&'static str> {
    let extension = path.rsplit('.').next()?.to_lowercase();
    Some(match extension.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "bmp" => "image/bmp",
        _ => return None,
    })
}

/// The video type for a file name, or `None` when the name is not a video.
pub fn video_mime(path: &str) -> Option<&'static str> {
    let extension = path.rsplit('.').next()?.to_lowercase();
    Some(match extension.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "ogv" => "video/ogg",
        _ => return None,
    })
}

/// The most bytes of a picture the preview takes. A larger file can still be saved.
const MAX_IMAGE_BYTES: usize = 12 * 1024 * 1024;
/// The most bytes of a video the preview takes. A data URL costs a third more in memory.
const MAX_VIDEO_BYTES: usize = 24 * 1024 * 1024;

/// The longest data URL that goes into the cache. A picture is under it. A long video is not.
pub const MAX_CACHED_MEDIA: usize = 8 * 1024 * 1024;

/// A picture or a video as a data URL, or `None` when it is neither or is over the preview cap.
pub fn image_data_url(path: &str, bytes: &[u8]) -> Option<String> {
    use base64::Engine;
    let (mime, cap) = match image_mime(path) {
        Some(mime) => (mime, MAX_IMAGE_BYTES),
        None => (video_mime(path)?, MAX_VIDEO_BYTES),
    };
    (!bytes.is_empty() && bytes.len() <= cap).then(|| {
        format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))
    })
}

/// `true` for a full commit hash, or a hash with `^` for its first parent. These never change.
pub fn is_immutable_rev(rev: &str) -> bool {
    let hash = rev.strip_suffix('^').unwrap_or(rev);
    hash.len() == 40 && hash.bytes().all(|byte| byte.is_ascii_hexdigit())
}

#[cfg(test)]
mod media_tests {
    use super::*;

    #[test]
    fn names_pictures_and_videos() {
        assert_eq!(image_mime("a/logo.PNG"), Some("image/png"));
        assert_eq!(video_mime("clip.webm"), Some("video/webm"));
        assert_eq!(video_mime("clip.MP4"), Some("video/mp4"));
        assert_eq!(video_mime("notes.txt"), None);
    }

    #[test]
    fn makes_a_data_url_for_a_video_and_skips_the_empty_and_the_oversized() {
        let url = image_data_url("clip.mp4", b"abc").unwrap();
        assert!(url.starts_with("data:video/mp4;base64,"));
        assert!(image_data_url("clip.mp4", b"").is_none());
        assert!(image_data_url("notes.txt", b"abc").is_none());
        let big = vec![0u8; MAX_IMAGE_BYTES + 1];
        assert!(image_data_url("a.png", &big).is_none());
        // A video may be larger than a picture.
        assert!(image_data_url("a.mp4", &big).is_some());
    }
}
