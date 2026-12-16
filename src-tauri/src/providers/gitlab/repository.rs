use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::AppResult;
use crate::util::percent_encode;

use super::http::Api;

#[derive(Deserialize)]
struct RawDiff {
    old_path: String,
    new_path: String,
    #[serde(default)]
    new_file: bool,
    #[serde(default)]
    deleted_file: bool,
    #[serde(default)]
    renamed_file: bool,
    #[serde(default)]
    diff: String,
}

/// The diff of a merge request as one git patch, the same shape the local views read.
pub async fn merge_request_patch(
    api: &Api,
    project_id: i32,
    iid: i32,
) -> AppResult<String> {
    let files: Vec<RawDiff> = api
        .get_all(&format!("projects/{project_id}/merge_requests/{iid}/diffs"))
        .await?;
    Ok(files_to_patch(files))
}

fn files_to_patch(files: Vec<RawDiff>) -> String {
    let mut patch = String::new();
    for file in files {
        let (old, new) = (&file.old_path, &file.new_path);
        patch.push_str(&format!("diff --git a/{old} b/{new}\n"));
        if file.new_file {
            patch.push_str("new file mode 100644\n");
        } else if file.deleted_file {
            patch.push_str("deleted file mode 100644\n");
        } else if file.renamed_file {
            patch.push_str(&format!("rename from {old}\nrename to {new}\n"));
        }
        if file.diff.trim().is_empty() {
            // Binary, empty and too-large files come with no text.
            if !file.renamed_file && !file.new_file && !file.deleted_file {
                patch.push_str(&format!("Binary files a/{old} and b/{new} differ\n"));
            }
            continue;
        }
        let from = if file.new_file { "/dev/null".to_owned() } else { format!("a/{old}") };
        let to = if file.deleted_file { "/dev/null".to_owned() } else { format!("b/{new}") };
        patch.push_str(&format!("--- {from}\n+++ {to}\n{}", file.diff));
        if !file.diff.ends_with('\n') {
            patch.push('\n');
        }
    }
    patch
}

/// A commit of a merge request.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MrCommit {
    pub sha: String,
    pub short_sha: String,
    pub title: String,
    pub author_name: String,
    pub committed_at: String,
    /// The commit before it. The old side of its diff.
    pub parent_sha: String,
}

#[derive(Deserialize)]
struct RawCommit {
    id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    author_name: String,
    #[serde(default)]
    committed_date: String,
    #[serde(default)]
    parent_ids: Vec<String>,
}

/// The commits of a merge request, the first one made first.
pub async fn merge_request_commits(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<MrCommit>> {
    let raw: Vec<RawCommit> = api
        .get_all(&format!("projects/{project_id}/merge_requests/{iid}/commits"))
        .await?;
    let mut commits: Vec<MrCommit> = raw
        .into_iter()
        .map(|commit| MrCommit {
            short_sha: commit.id.chars().take(6).collect(),
            sha: commit.id,
            title: commit.title,
            author_name: commit.author_name,
            committed_at: commit.committed_date,
            parent_sha: commit.parent_ids.into_iter().next().unwrap_or_default(),
        })
        .collect();
    // GitLab lists the newest first.
    commits.reverse();
    Ok(commits)
}

/// One push to a merge request. Its head and base are the two sides of that push's diff.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MrVersion {
    pub id: i32,
    pub head_sha: String,
    pub base_sha: String,
    pub start_sha: String,
    pub created_at: String,
}

#[derive(Deserialize)]
struct RawVersion {
    id: i32,
    #[serde(default)]
    head_commit_sha: String,
    #[serde(default)]
    base_commit_sha: String,
    #[serde(default)]
    start_commit_sha: String,
    #[serde(default)]
    created_at: String,
}

/// The pushes to a merge request, the newest first.
pub async fn merge_request_versions(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<MrVersion>> {
    let raw: Vec<RawVersion> = api
        .get_all(&format!("projects/{project_id}/merge_requests/{iid}/versions"))
        .await?;
    Ok(raw
        .into_iter()
        .map(|version| MrVersion {
            id: version.id,
            head_sha: version.head_commit_sha,
            base_sha: version.base_commit_sha,
            start_sha: version.start_commit_sha,
            created_at: version.created_at,
        })
        .collect())
}

/// What one commit changed, as a git patch.
pub async fn commit_patch(api: &Api, project_id: i32, sha: &str) -> AppResult<String> {
    let files: Vec<RawDiff> = api
        .get_all(&format!("projects/{project_id}/repository/commits/{sha}/diff"))
        .await?;
    Ok(files_to_patch(files))
}

#[derive(Deserialize)]
struct RawCompare {
    #[serde(default)]
    diffs: Vec<RawDiff>,
}

/// What changed from one commit to another, as a git patch.
pub async fn range_patch(api: &Api, project_id: i32, from: &str, to: &str) -> AppResult<String> {
    let compare: RawCompare = api
        .get(&format!(
            "projects/{project_id}/repository/compare?from={from}&to={to}&straight=true"
        ))
        .await?;
    Ok(files_to_patch(compare.diffs))
}

/// A file at one commit, so a diff can show the lines around a change.
pub async fn repository_file(
    api: &Api,
    project_id: i32,
    git_ref: &str,
    path: &str,
) -> AppResult<Option<String>> {
    api.get_text(&format!(
        "projects/{project_id}/repository/files/{}/raw?ref={}",
        percent_encode(path),
        percent_encode(git_ref)
    ))
    .await
}

/// A file at one commit as bytes, for pictures.
pub async fn repository_file_bytes(
    api: &Api,
    project_id: i32,
    git_ref: &str,
    path: &str,
) -> Option<Vec<u8>> {
    let (bytes, _) = api
        .get_bytes(&format!(
            "projects/{project_id}/repository/files/{}/raw?ref={}",
            percent_encode(path),
            percent_encode(git_ref)
        ))
        .await
        .ok()?;
    Some(bytes)
}
