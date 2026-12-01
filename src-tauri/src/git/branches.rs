use std::path::Path;

use serde::Serialize;
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::git::exec::run as git;

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    pub name: String,
    pub current: bool,
    /// `true` for a branch that exists only on a remote.
    pub remote_only: bool,
}

#[derive(Debug, Clone, Serialize, Type, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Contributor {
    pub name: String,
    pub email: String,
}

/// Local branches, then remote branches that have no local copy. One `git` call reads both.
pub async fn list(repo: &Path) -> AppResult<Vec<Branch>> {
    let text = git(
        repo,
        &[
            "for-each-ref",
            "--format=%(HEAD)%(refname)",
            "refs/heads",
            "refs/remotes",
        ],
        &[],
    )
    .await?;
    let mut branches: Vec<Branch> = Vec::new();
    let mut remote_names: Vec<String> = Vec::new();
    for line in text.lines().filter(|line| !line.is_empty()) {
        let current = line.starts_with('*');
        let full = &line[1..];
        if let Some(name) = full.strip_prefix("refs/heads/") {
            branches.push(Branch {
                name: name.to_owned(),
                current,
                remote_only: false,
            });
        } else if let Some(rest) = full.strip_prefix("refs/remotes/") {
            // `refs/remotes/origin/HEAD` is a pointer, not a branch.
            if let Some((_, name)) = rest.split_once('/')
                && name != "HEAD"
            {
                remote_names.push(name.to_owned());
            }
        }
    }
    for name in remote_names {
        if !branches.iter().any(|branch| branch.name == name) {
            branches.push(Branch {
                name,
                current: false,
                remote_only: true,
            });
        }
    }
    Ok(branches)
}

/// Switch branch. A remote-only branch gets a local branch that tracks it.
pub async fn switch(repo: &Path, name: &str) -> AppResult<()> {
    git(repo, &["switch", name], &[]).await?;
    Ok(())
}

/// Set the address of `origin`, adding the remote when there is none.
pub async fn set_origin(repo: &Path, url: &str) -> AppResult<()> {
    if url.is_empty() {
        return Err(AppError::InvalidInput("Enter an address for the remote.".to_owned()));
    }
    let has_origin = git(repo, &["remote", "get-url", "origin"], &[2, 128]).await.is_ok_and(|text| !text.trim().is_empty());
    let action = if has_origin { "set-url" } else { "add" };
    git(repo, &["remote", action, "origin", url], &[]).await?;
    Ok(())
}

/// The host and project path of the `origin` remote, in the form the web pages use.
pub async fn origin_web(repo: &Path) -> Option<(String, String)> {
    let remote = git(repo, &["remote", "get-url", "origin"], &[]).await.ok()?;
    split_remote(&remote)
}

/// The organisation, project and repository of the `origin` remote, when it is on Azure DevOps.
pub async fn origin_azure(repo: &Path) -> Option<(String, String, String)> {
    let remote = git(repo, &["remote", "get-url", "origin"], &[]).await.ok()?;
    azure_remote(&remote)
}

/// Add a worktree for `branch` inside `folder`, in a subfolder named after the branch.
pub async fn add_worktree(repo: &Path, folder: &Path, branch: &str) -> AppResult<String> {
    let name: String = branch
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '-' })
        .collect();
    let dest = folder.join(&name);
    if dest.exists() {
        // A worktree made earlier for this branch is reused.
        return Ok(dest.to_string_lossy().into_owned());
    }
    std::fs::create_dir_all(folder).map_err(|error| AppError::Io(error.to_string()))?;
    let dest_text = dest.to_string_lossy().into_owned();
    let local = git(repo, &["rev-parse", "--verify", &format!("refs/heads/{branch}")], &[1, 128])
        .await
        .map(|text| !text.trim().is_empty())
        .unwrap_or(false);
    if local {
        git(repo, &["worktree", "add", &dest_text, branch], &[]).await?;
    } else {
        git(
            repo,
            &["worktree", "add", "--track", "-b", branch, &dest_text, &format!("origin/{branch}")],
            &[],
        )
        .await?;
    }
    Ok(dest_text)
}

/// Apply one commit on top of the current branch. A conflict is undone, so the repo is left clean.
pub async fn cherry_pick(repo: &Path, sha: &str) -> AppResult<()> {
    if let Err(error) = git(repo, &["cherry-pick", sha], &[]).await {
        let _ = git(repo, &["cherry-pick", "--abort"], &[]).await;
        return Err(error);
    }
    Ok(())
}

/// Set uncommitted work aside, including new files, so a switch cannot lose it.
pub async fn stash(repo: &Path, message: &str) -> AppResult<()> {
    git(repo, &["stash", "push", "--include-untracked", "-m", message], &[]).await?;
    Ok(())
}

/// Delete a merged branch. Git refuses an unmerged branch, and so does Kensa.
pub async fn delete(repo: &Path, name: &str) -> AppResult<()> {
    git(repo, &["branch", "-d", name], &[]).await?;
    Ok(())
}

/// Read new commits from the remote and drop branches it deleted.
pub async fn fetch(repo: &Path) -> AppResult<()> {
    git(repo, &["fetch", "--prune"], &[]).await?;
    Ok(())
}

/// Move the branch forward to its upstream. It never merges or rewrites.
pub async fn pull(repo: &Path) -> AppResult<()> {
    git(repo, &["pull", "--ff-only"], &[]).await?;
    Ok(())
}

pub async fn create(repo: &Path, name: &str) -> AppResult<()> {
    if name.trim().is_empty() {
        return Err(AppError::InvalidInput("a branch needs a name".to_owned()));
    }
    git(repo, &["switch", "-c", name.trim()], &[]).await?;
    Ok(())
}

/// Push the current branch. A branch with no upstream gets `-u origin`.
pub async fn push(repo: &Path, has_upstream: bool, branch: &str) -> AppResult<()> {
    if has_upstream {
        git(repo, &["push"], &[]).await?;
    } else {
        git(repo, &["push", "-u", "origin", branch], &[]).await?;
    }
    Ok(())
}

/// The most active authors, for the co-author picker.
pub async fn contributors(repo: &Path) -> AppResult<Vec<Contributor>> {
    let text = git(repo, &["shortlog", "-sne", "HEAD"], &[]).await.unwrap_or_default();
    let mut people = Vec::new();
    for line in text.lines().take(40) {
        // "   12\tName <email>"
        let Some((_, rest)) = line.split_once('\t') else { continue };
        let Some((name, email)) = rest.rsplit_once(" <") else { continue };
        people.push(Contributor {
            name: name.trim().to_owned(),
            email: email.trim_end_matches('>').to_owned(),
        });
    }
    Ok(people)
}

fn encode(value: &str) -> String {
    value
        .bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (byte as char).to_string()
            }
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

/// The organisation, project and repository of an Azure DevOps remote, in either of its forms:
/// `https://org@dev.azure.com/org/Project/_git/repo` and `git@ssh.dev.azure.com:v3/org/Project/repo`.
fn azure_remote(url: &str) -> Option<(String, String, String)> {
    let url = url.trim().trim_end_matches('/');
    let parts: Vec<&str> = if let Some(rest) = url.split_once("ssh.dev.azure.com:").map(|(_, rest)| rest) {
        rest.strip_prefix("v3/")?.split('/').collect()
    } else {
        let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
        let rest = rest.split_once('@').map_or(rest, |(_, after)| after);
        let path = rest.strip_prefix("dev.azure.com/")?;
        let mut parts: Vec<&str> = path.split('/').collect();
        // Drop the `_git` between the project and the repository.
        if parts.len() == 4 && parts[2] == "_git" {
            parts.remove(2);
        }
        parts
    };
    let [org, project, repo] = parts[..] else {
        return None;
    };
    let decode = |text: &str| text.replace("%20", " ");
    Some((decode(org), decode(project), decode(repo)))
}

/// Split a remote URL into host and project path. Handles `https://`, `ssh://` and `git@host:path`.
/// An Azure DevOps remote gives `dev.azure.com` and `Project/repo`, the way Kensa names its repos.
fn split_remote(url: &str) -> Option<(String, String)> {
    if let Some((_, project, repo)) = azure_remote(url) {
        return Some(("dev.azure.com".to_owned(), format!("{project}/{repo}")));
    }
    let url = url.trim().trim_end_matches('/').trim_end_matches(".git");
    let (host, path) = if let Some(rest) = url.split_once("://").map(|(_, rest)| rest) {
        let rest = rest.split_once('@').map_or(rest, |(_, after)| after);
        rest.split_once('/')?
    } else {
        let rest = url.split_once('@').map_or(url, |(_, after)| after);
        rest.split_once(':')?
    };
    // A port in an `ssh://` URL is not part of the web host.
    let host = host.split(':').next()?;
    Some((host.to_owned(), path.trim_start_matches('/').to_owned()))
}

/// The web page that starts a pull or merge request for `branch`.
pub async fn pull_request_url(repo: &Path, branch: &str) -> AppResult<Option<String>> {
    let remote = git(repo, &["remote", "get-url", "origin"], &[]).await.unwrap_or_default();
    if let Some((org, project, repo)) = azure_remote(&remote) {
        return Ok(Some(format!(
            "https://dev.azure.com/{}/{}/_git/{}/pullrequestcreate?sourceRef={}",
            encode(&org),
            encode(&project),
            encode(&repo),
            encode(branch)
        )));
    }
    let Some((host, path)) = split_remote(&remote) else {
        return Ok(None);
    };
    let url = if host.contains("github") {
        format!("https://{host}/{path}/compare/{}?expand=1", encode(branch))
    } else {
        format!(
            "https://{host}/{path}/-/merge_requests/new?merge_request%5Bsource_branch%5D={}",
            encode(branch)
        )
    };
    Ok(Some(url))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_remote_urls() {
        let expected = Some(("github.com".to_owned(), "Kars1996/kensa".to_owned()));
        assert_eq!(split_remote("git@github.com:Kars1996/kensa.git"), expected);
        assert_eq!(split_remote("https://github.com/Kars1996/kensa.git"), expected);
        assert_eq!(split_remote("ssh://git@github.com:22/Kars1996/kensa.git"), expected);
    }

    #[test]
    fn splits_azure_remotes() {
        let expected = Some(("dev.azure.com".to_owned(), "Shop Front/web".to_owned()));
        assert_eq!(split_remote("https://contoso@dev.azure.com/contoso/Shop%20Front/_git/web"), expected);
        assert_eq!(split_remote("git@ssh.dev.azure.com:v3/contoso/Shop%20Front/web"), expected);
        assert_eq!(
            azure_remote("https://dev.azure.com/contoso/Shop/_git/web"),
            Some(("contoso".to_owned(), "Shop".to_owned(), "web".to_owned()))
        );
        assert_eq!(azure_remote("https://github.com/a/b"), None);
    }
}
