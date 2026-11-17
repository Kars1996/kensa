use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::{AppError, AppResult};

#[derive(Serialize)]
struct Remote {
    name: String,
    url: String,
}

/// What Kensa stores when the user adds a repo.
pub struct RepoInfo {
    pub root: PathBuf,
    pub name: String,
    pub remotes_json: String,
}

/// Open the repo that contains `path`. Bare repos are not supported.
pub fn open(path: &Path) -> AppResult<gix::Repository> {
    gix::discover(path).map_err(|_| AppError::NotARepo(path.display().to_string()))
}

pub fn inspect(path: &Path) -> AppResult<RepoInfo> {
    let repo = open(path)?;
    let root = repo
        .workdir()
        .ok_or_else(|| AppError::NotARepo(path.display().to_string()))?
        .to_path_buf();
    let name = root
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| root.display().to_string());
    let remotes: Vec<Remote> = repo
        .remote_names()
        .iter()
        .filter_map(|remote_name| {
            let remote = repo.find_remote(&**remote_name).ok()?;
            let url = remote.url(gix::remote::Direction::Fetch)?.to_bstring();
            Some(Remote {
                name: remote_name.to_string(),
                url: url.to_string(),
            })
        })
        .collect();
    let remotes_json =
        serde_json::to_string(&remotes).map_err(|error| AppError::Git(error.to_string()))?;
    Ok(RepoInfo {
        root,
        name,
        remotes_json,
    })
}
