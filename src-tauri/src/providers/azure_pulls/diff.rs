use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::providers::azure::segment;
use crate::providers::azure;
use crate::providers::gitlab::{MrCommit, MrVersion};

use super::discussions::plain_path;
use super::model::{commit_of, iterations, List};
use super::Target;

/// Files larger than this are shown as changed and not diffed.
const MAX_DIFF_BYTES: usize = 2 * 1024 * 1024;

/// The pushes to a pull request, newest first. Azure calls them iterations.
pub async fn pull_versions(target: &Target, number: i32) -> AppResult<Vec<MrVersion>> {
    let mut list = iterations(target, number).await?;
    list.reverse();
    Ok(list
        .into_iter()
        .map(|item| MrVersion {
            id: item.id,
            head_sha: commit_of(&item.source_ref_commit),
            base_sha: commit_of(&item.common_ref_commit),
            start_sha: commit_of(&item.target_ref_commit),
            created_at: item.created_date,
        })
        .collect())
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzCommit {
    pub(super) commit_id: String,
    #[serde(default)]
    comment: Option<String>,
    #[serde(default)]
    pub(super) author: Option<AzCommitAuthor>,
    #[serde(default)]
    committer: Option<AzCommitAuthor>,
    #[serde(default)]
    parents: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub(super) struct AzCommitAuthor {
    #[serde(default)]
    pub(super) name: String,
    #[serde(default)]
    date: String,
}

/// The commits of a pull request, the first one made first.
pub async fn pull_commits(target: &Target, number: i32) -> AppResult<Vec<MrCommit>> {
    let list: List<AzCommit> = target
        .get(&format!("{}/commits", target.pull_path(number)), "$top=250")
        .await?;
    let mut commits: Vec<MrCommit> = list
        .value
        .into_iter()
        .map(|item| MrCommit {
            short_sha: item.commit_id.chars().take(6).collect(),
            title: item.comment.unwrap_or_default().lines().next().unwrap_or_default().to_owned(),
            author_name: item.author.as_ref().map(|who| who.name.clone()).unwrap_or_default(),
            committed_at: item.committer.or(item.author).map(|who| who.date).unwrap_or_default(),
            // The list does not always carry parents. Without one, the commit's own patch asks.
            parent_sha: item.parents.into_iter().next().unwrap_or_default(),
            sha: item.commit_id,
        })
        .collect();
    // Azure lists the newest first.
    commits.reverse();
    Ok(commits)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(super) struct AzChangeList {
    #[serde(alias = "changes")]
    change_entries: Vec<AzChange>,
    next_skip: i32,
}

impl Default for AzChangeList {
    fn default() -> Self {
        Self { change_entries: Vec::new(), next_skip: 0 }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzChange {
    #[serde(default)]
    pub(super) change_type: String,
    #[serde(default)]
    pub(super) item: Option<AzItem>,
    #[serde(default)]
    pub(super) original_path: Option<String>,
    #[serde(default)]
    pub(super) source_server_item: Option<String>,
    #[serde(default)]
    pub(super) change_tracking_id: Option<i32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzItem {
    #[serde(default)]
    pub(super) path: Option<String>,
    #[serde(default)]
    is_folder: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum FileState {
    Added,
    Deleted,
    Renamed,
    Modified,
}

/// One file of a patch, with the text on both sides already read.
pub(super) struct FileChange {
    pub(super) old_path: String,
    pub(super) new_path: String,
    pub(super) state: FileState,
    pub(super) old: Option<Vec<u8>>,
    pub(super) new: Option<Vec<u8>>,
}

/// What a change is, and the path on each side. Folders and the old half of a rename give `None`.
pub(super) fn classify(change: &AzChange) -> Option<(FileState, String, String)> {
    let item = change.item.as_ref()?;
    if item.is_folder {
        return None;
    }
    let path = plain_path(item.path.as_deref()?);
    let kinds: Vec<&str> = change.change_type.split(',').map(str::trim).collect();
    // The old path of a rename is listed once more as a deletion. The rename entry covers it.
    if kinds.contains(&"sourceRename") {
        return None;
    }
    let state = if kinds.contains(&"delete") {
        FileState::Deleted
    } else if kinds.contains(&"add") || kinds.contains(&"undelete") {
        FileState::Added
    } else if kinds.contains(&"rename") {
        FileState::Renamed
    } else {
        FileState::Modified
    };
    let old = change
        .original_path
        .as_deref()
        .or(change.source_server_item.as_deref())
        .map_or_else(|| path.clone(), plain_path);
    Some((state, old, path))
}

fn is_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8000).any(|byte| *byte == 0)
}

/// Files with their text on both sides as one git patch, the same shape the local views read.
pub(super) fn build_patch(files: &[FileChange]) -> String {
    use similar::TextDiff;
    let mut patch = String::new();
    for file in files {
        let (old, new) = (&file.old_path, &file.new_path);
        patch.push_str(&format!("diff --git a/{old} b/{new}\n"));
        match file.state {
            FileState::Added => patch.push_str("new file mode 100644\n"),
            FileState::Deleted => patch.push_str("deleted file mode 100644\n"),
            FileState::Renamed => patch.push_str(&format!("rename from {old}\nrename to {new}\n")),
            FileState::Modified => {}
        }
        let before = file.old.as_deref().unwrap_or_default();
        let after = file.new.as_deref().unwrap_or_default();
        let from = if file.state == FileState::Added { "/dev/null".to_owned() } else { format!("a/{old}") };
        let to = if file.state == FileState::Deleted { "/dev/null".to_owned() } else { format!("b/{new}") };
        if is_binary(before) || is_binary(after) || before.len().max(after.len()) > MAX_DIFF_BYTES {
            patch.push_str(&format!("Binary files {from} and {to} differ\n"));
            continue;
        }
        if before == after {
            // A rename with no edit, or an empty new file, has a header and no hunks.
            continue;
        }
        let hunks = TextDiff::from_lines(
            String::from_utf8_lossy(before).as_ref(),
            String::from_utf8_lossy(after).as_ref(),
        )
        .unified_diff()
        .context_radius(3)
        .to_string();
        patch.push_str(&format!("--- {from}\n+++ {to}\n{hunks}"));
    }
    patch
}

/// The bytes of a file at a commit, or `None` when it is not there.
async fn file_content(target: &Target, commit: &str, path: &str) -> AppResult<Option<Vec<u8>>> {
    let query = format!(
        "path={}&versionDescriptor.version={}&versionDescriptor.versionType=commit&$format=octetStream&resolveLfs=true",
        segment(&format!("/{}", path.trim_start_matches('/'))),
        segment(commit)
    );
    let url = azure::api(&format!("{}/items", target.repo_path()), &query);
    match azure::get_bytes(&target.org_url, &target.token, &url).await {
        Ok(bytes) => Ok(Some(bytes)),
        Err(AppError::NotFound(_)) => Ok(None),
        Err(error) => Err(error),
    }
}

/// Read both sides of every change and build the patch. `base` is empty for a root commit.
async fn patch_of(
    target: &Target,
    changes: Vec<AzChange>,
    base: Option<&str>,
    head: &str,
) -> AppResult<String> {
    use futures_util::StreamExt;
    let wanted: Vec<(FileState, String, String)> = changes.iter().filter_map(classify).collect();
    let files: Vec<AppResult<FileChange>> = futures_util::stream::iter(wanted)
        .map(|(state, old_path, new_path)| async move {
            let old = match (state, base) {
                (FileState::Added, _) | (_, None) => None,
                (_, Some(base)) => file_content(target, base, &old_path).await?,
            };
            let new = match state {
                FileState::Deleted => None,
                _ => file_content(target, head, &new_path).await?,
            };
            Ok(FileChange { old_path, new_path, state, old, new })
        })
        .buffered(8)
        .collect()
        .await;
    let files: Vec<FileChange> = files.into_iter().collect::<AppResult<_>>()?;
    Ok(build_patch(&files))
}

/// Every change of an iteration against the merge base, a page at a time.
pub(super) async fn iteration_changes(target: &Target, number: i32, iteration: i32) -> AppResult<Vec<AzChange>> {
    let path = format!("{}/iterations/{iteration}/changes", target.pull_path(number));
    let mut found = Vec::new();
    let mut skip = 0;
    for _ in 0..10 {
        let list: AzChangeList = target.get(&path, &format!("$top=1000&$skip={skip}&$compareTo=0")).await?;
        let count = list.change_entries.len();
        found.extend(list.change_entries);
        if list.next_skip <= skip || count == 0 {
            break;
        }
        skip = list.next_skip;
    }
    Ok(found)
}

/// The changes of a pull request as one git patch: the merge base against the newest push. The
/// head commit the patch was built from comes with it, as the cache is keyed by that commit.
pub async fn pull_patch(target: &Target, number: i32) -> AppResult<(String, String)> {
    let Some(latest) = iterations(target, number).await?.into_iter().last() else {
        return Ok((String::new(), String::new()));
    };
    let changes = iteration_changes(target, number, latest.id).await?;
    let base = commit_of(&latest.common_ref_commit);
    let head = commit_of(&latest.source_ref_commit);
    let patch = patch_of(target, changes, (!base.is_empty()).then_some(base.as_str()), &head).await?;
    Ok((patch, head))
}

/// What changed from one commit to another.
pub async fn range_patch(target: &Target, from: &str, to: &str) -> AppResult<String> {
    let query = format!(
        "baseVersion={}&baseVersionType=commit&targetVersion={}&targetVersionType=commit&$top=2000",
        segment(from),
        segment(to)
    );
    let list: AzChangeList = target.get(&format!("{}/diffs/commits", target.repo_path()), &query).await?;
    patch_of(target, list.change_entries, Some(from), to).await
}

/// What one commit changed, against its first parent.
pub async fn commit_patch(target: &Target, sha: &str) -> AppResult<String> {
    let commit: AzCommit = target
        .get(&format!("{}/commits/{}", target.repo_path(), segment(sha)), "")
        .await?;
    let list: AzChangeList = target
        .get(&format!("{}/commits/{}/changes", target.repo_path(), segment(sha)), "")
        .await?;
    patch_of(target, list.change_entries, commit.parents.first().map(String::as_str), sha).await
}

/// A file at one commit, as text. Missing and binary files give `None`.
pub async fn file_text(target: &Target, git_ref: &str, path: &str) -> AppResult<Option<String>> {
    Ok(file_content(target, git_ref, path)
        .await?
        .filter(|bytes| !is_binary(bytes))
        .map(|bytes| String::from_utf8_lossy(&bytes).into_owned()))
}

/// A file at one commit as bytes, for pictures.
pub async fn file_bytes(target: &Target, git_ref: &str, path: &str) -> Option<Vec<u8>> {
    file_content(target, git_ref, path).await.ok().flatten()
}
