use std::path::{Path, PathBuf};

use serde::Serialize;
use specta::Type;

use crate::git::exec::run as git;

/// How deep below a folder a clone may sit. `~/code/work/api` is three deep.
const MAX_DEPTH: usize = 4;
/// The most clones one scan returns, so a home folder full of clones stays quick.
const MAX_FOUND: usize = 120;

/// A clone found on disk.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct FoundRepo {
    pub path: String,
    pub name: String,
    /// The address of `origin`, or empty for a repo with no remote.
    pub remote_url: String,
    /// `gitlab`, `github` or empty when the remote is neither or there is none.
    pub provider: String,
}

/// Folders that usually hold a developer's clones, the ones that exist.
pub fn default_folders() -> Vec<String> {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from);
    let Some(home) = home else {
        return Vec::new();
    };
    ["code", "dev", "projects", "work", "src", "Documents/GitHub", "repos"]
        .iter()
        .map(|name| home.join(name))
        .filter(|path| path.is_dir())
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

fn skip(name: &str) -> bool {
    name.starts_with('.') || matches!(name, "node_modules" | "target" | "dist" | "build" | "vendor")
}

/// Every folder with a `.git` inside, to a fixed depth. A clone is not searched further.
fn find(root: &Path, depth: usize, found: &mut Vec<PathBuf>) {
    if found.len() >= MAX_FOUND || depth > MAX_DEPTH {
        return;
    }
    if root.join(".git").exists() {
        found.push(root.to_path_buf());
        return;
    }
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if path.is_dir() && !skip(&name) {
            find(&path, depth + 1, found);
        }
    }
}

fn provider_of(url: &str) -> &'static str {
    let lower = url.to_lowercase();
    if lower.contains("github.com") {
        "github"
    } else if lower.contains("dev.azure.com") {
        "azure"
    } else if lower.contains("gitlab") {
        "gitlab"
    } else {
        ""
    }
}

/// Look for clones in these folders. With none given, the usual places are searched.
pub async fn scan(folders: Vec<String>) -> Vec<FoundRepo> {
    let folders = if folders.is_empty() { default_folders() } else { folders };
    let paths = tokio::task::spawn_blocking(move || {
        let mut found = Vec::new();
        for folder in folders {
            find(Path::new(&folder), 0, &mut found);
        }
        found.sort();
        found.dedup();
        found
    })
    .await
    .unwrap_or_default();

    let lookups = paths.into_iter().map(|path| async move {
        let remote = git(&path, &["config", "--get", "remote.origin.url"], &[1])
            .await
            .unwrap_or_default()
            .trim()
            .to_owned();
        FoundRepo {
            name: path
                .file_name()
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_default(),
            provider: provider_of(&remote).to_owned(),
            remote_url: remote,
            path: path.to_string_lossy().into_owned(),
        }
    });
    futures_util::future::join_all(lookups).await
}
