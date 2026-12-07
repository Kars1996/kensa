//! Creating pull and merge requests. Each command finds the host of the repository and hands the
//! work to `providers::pr_create`. Reading the repository (branches, templates, the commits a request
//! would hold) is local and asks no host anything.

use std::path::{Path, PathBuf};

use serde::Serialize;
use specta::Type;
use tauri::State;

use crate::commands::inbox::azure_user_id;
use crate::error::{AppError, AppResult};
use crate::git::exec::run as git;
use crate::git::templates::{self, PrTemplate};
use crate::git::unpushed::CommitInfo;
use crate::git::branches;
use crate::providers::azure_boards::Org;
use crate::providers::azure_people;
use crate::providers::azure_pulls::{self, Target};
use crate::providers::gitlab::{self, Api, LabelInfo, MergeRequestRow};
use crate::providers::host::HostKind;
use crate::providers::pr_create::{self, CreatedRequest, HostBranches, NewRequest};
use crate::secrets;
use crate::state::AppState;
use crate::store::{instances, local_repos, merge_requests};

type CommandResult<T> = Result<T, AppError>;

/// The patch of a range is cut here, so a huge change cannot fill memory. The UI refuses a change
/// that big for the model anyway.
const MAX_PATCH_BYTES: usize = 3 * 1024 * 1024;
const MAX_COMMITS: usize = 100;

pub(crate) async fn repo_root(state: &State<'_, AppState>, repo_id: i32) -> CommandResult<PathBuf> {
    let repo = local_repos::find(state.db().await?, repo_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("local repo {repo_id}")))?;
    Ok(PathBuf::from(repo.path))
}

/// The host part of an address with its port and credentials removed, in lower case.
fn bare_host(url: &str) -> String {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    let rest = rest.split('/').next().unwrap_or(rest);
    let rest = rest.split_once('@').map_or(rest, |(_, after)| after);
    rest.split(':').next().unwrap_or(rest).to_lowercase()
}

/// Which connected account a repository belongs to, and the project path on it.
pub(crate) async fn resolve(
    state: &State<'_, AppState>,
    root: &Path,
) -> CommandResult<(instances::Instance, String)> {
    let all = instances::list(state.db().await?).await?;
    if let Some((org, project, repo)) = branches::origin_azure(root).await {
        let wanted = format!("https://dev.azure.com/{org}");
        let found = all
            .into_iter()
            .find(|item| HostKind::of(&item.kind) == HostKind::Azure && item.base_url.eq_ignore_ascii_case(&wanted));
        return found
            .map(|instance| (instance, format!("{project}/{repo}")))
            .ok_or_else(|| AppError::NotFound(format!("a connected Azure DevOps organisation named {org}")));
    }
    let (host, path) = branches::origin_web(root)
        .await
        .ok_or_else(|| AppError::InvalidInput("This repository has no remote called origin.".to_owned()))?;
    let found = all.into_iter().find(|item| match HostKind::of(&item.kind) {
        HostKind::Github => host.eq_ignore_ascii_case("github.com"),
        HostKind::Gitlab => bare_host(&item.base_url) == host.to_lowercase(),
        HostKind::Azure => false,
    });
    found
        .map(|instance| (instance, path))
        .ok_or_else(|| AppError::NotFound(format!("a connected account for {host}")))
}

/// A host ready for calls about one repository.
enum Host {
    Gitlab(Api),
    Github { token: String, login: String },
    Azure(Target),
}

async fn host_for(
    state: &State<'_, AppState>,
    instance_id: i32,
    project: &str,
) -> CommandResult<(Host, instances::Instance)> {
    let db = state.db().await?;
    let instance = instances::find(db, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    let token = secrets::read_token(instance_id)?;
    let host = match HostKind::of(&instance.kind) {
        HostKind::Github => Host::Github { token, login: instance.username.clone() },
        HostKind::Gitlab => Host::Gitlab(Api::new(&instance.base_url, &token, instance.ca_path.as_deref())?),
        HostKind::Azure => {
            let (name, repo) = azure_pulls::split_path(project)
                .ok_or_else(|| AppError::InvalidInput("That is not an Azure DevOps project and repository.".to_owned()))?;
            let user_id = azure_user_id(db, &instance, &token).await?;
            Host::Azure(Target {
                org_url: instance.base_url.clone(),
                token,
                user_id,
                project: name.to_owned(),
                repo: repo.to_owned(),
            })
        }
    };
    Ok((host, instance))
}

/// The default branch from what the clone knows: the remote HEAD, then `main`, then `master`.
async fn local_default_branch(root: &Path) -> Option<String> {
    if let Ok(text) = git(root, &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], &[1, 128]).await
        && let Some(name) = text.trim().strip_prefix("origin/")
        && !name.is_empty()
    {
        return Some(name.to_owned());
    }
    let names = remote_branches(root).await;
    ["main", "master"].into_iter().find(|candidate| names.iter().any(|name| name == candidate)).map(str::to_owned)
}

/// The branches `origin` has, as far as the last fetch knew.
async fn remote_branches(root: &Path) -> Vec<String> {
    let text = git(root, &["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin"], &[]).await.unwrap_or_default();
    let mut names: Vec<String> = text
        .lines()
        .filter_map(|line| line.trim().strip_prefix("origin/"))
        .filter(|name| !name.is_empty() && *name != "HEAD")
        .map(str::to_owned)
        .collect();
    names.sort();
    names
}

/// What the create dialog needs to open: where the repository lives, its default branch, and the
/// branches known locally. The host is asked for the default branch; a failure falls back to what
/// the clone knows, so the dialog opens offline.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PrContext {
    pub instance_id: i32,
    pub kind: String,
    /// `group/project`, `owner/name` or `Project/repo`.
    pub project_path: String,
    pub default_branch: String,
    pub source_branch: Option<String>,
    pub branches: Vec<String>,
    /// The host answered, so the default branch is its own word.
    pub online: bool,
    /// The sign-in name of the connected account.
    pub me: String,
}

#[tauri::command]
#[specta::specta]
pub async fn get_pr_context(state: State<'_, AppState>, repo_id: i32) -> CommandResult<PrContext> {
    let root = repo_root(&state, repo_id).await?;
    let (instance, project) = resolve(&state, &root).await?;
    let local = remote_branches(&root).await;
    let source = git(&root, &["symbolic-ref", "--short", "-q", "HEAD"], &[1]).await.ok().map(|text| text.trim().to_owned()).filter(|name| !name.is_empty());
    let asked = match host_for(&state, instance.id, &project).await {
        Ok((host, _)) => match &host {
            Host::Gitlab(api) => match pr_create::gitlab_project(api, &project).await {
                Ok((_, default)) => Some(default),
                Err(_) => None,
            },
            Host::Github { token, .. } => pr_create::github_info(token, &project, "").await.ok().map(|info| info.default_branch),
            Host::Azure(target) => pr_create::azure_info(target, "").await.ok().map(|info| info.default_branch),
        },
        Err(_) => None,
    };
    let online = asked.as_ref().is_some_and(Option::is_some);
    let default_branch = match asked.flatten() {
        Some(name) => name,
        None => local_default_branch(&root).await.unwrap_or_else(|| "main".to_owned()),
    };
    Ok(PrContext {
        instance_id: instance.id,
        kind: instance.kind,
        project_path: project,
        default_branch,
        source_branch: source,
        branches: local,
        online,
        me: instance.username,
    })
}

/// The branches of the repository on its host, narrowed by a search. This is a call to the host, so
/// the dialog uses it only when the user types in the branch picker.
#[tauri::command]
#[specta::specta]
pub async fn list_remote_branches(
    state: State<'_, AppState>,
    repo_id: i32,
    query: String,
) -> CommandResult<Vec<String>> {
    let root = repo_root(&state, repo_id).await?;
    let (instance, project) = resolve(&state, &root).await?;
    let needle = query.trim().to_lowercase();
    let local: Vec<String> = remote_branches(&root)
        .await
        .into_iter()
        .filter(|name| needle.is_empty() || name.to_lowercase().contains(&needle))
        .collect();
    let (host, _) = host_for(&state, instance.id, &project).await?;
    let asked: AppResult<HostBranches> = match &host {
        Host::Gitlab(api) => match pr_create::gitlab_project(api, &project).await {
            Ok((id, _)) => pr_create::gitlab_branches(api, id, &query).await,
            Err(error) => Err(error),
        },
        Host::Github { token, .. } => pr_create::github_info(token, &project, &query).await,
        Host::Azure(target) => pr_create::azure_info(target, &query).await,
    };
    // A host that does not answer leaves the branches the clone knows.
    Ok(asked.map_or(local, |found| found.branches))
}

/// The pull request templates the repository keeps, for the host it is on.
#[tauri::command]
#[specta::specta]
pub async fn get_pr_templates(state: State<'_, AppState>, repo_id: i32) -> CommandResult<Vec<PrTemplate>> {
    let root = repo_root(&state, repo_id).await?;
    let (instance, _) = resolve(&state, &root).await?;
    let kind = HostKind::of(&instance.kind);
    tokio::task::spawn_blocking(move || templates::discover(&root, kind))
        .await
        .map_err(|error| AppError::Io(error.to_string()))
}

/// One file a request would change.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RangeFile {
    pub path: String,
    pub added: u32,
    pub removed: u32,
    pub binary: bool,
}

/// The commits and changes a request from `head` into `base` would hold.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BranchRange {
    /// The ref the range was read against, for example `origin/main`. `None` when the base is not known.
    pub base: Option<String>,
    pub commits: Vec<CommitInfo>,
    pub files: Vec<RangeFile>,
    pub patch: String,
    pub truncated: bool,
}

/// Read a numstat line: `12\t3\tpath`, or `-\t-\tpath` for a binary file.
pub fn parse_numstat(text: &str) -> Vec<RangeFile> {
    text.lines()
        .filter_map(|line| {
            let mut parts = line.splitn(3, '\t');
            let (added, removed, path) = (parts.next()?, parts.next()?, parts.next()?);
            let binary = added == "-";
            Some(RangeFile {
                path: path.to_owned(),
                added: added.parse().unwrap_or(0),
                removed: removed.parse().unwrap_or(0),
                binary,
            })
        })
        .collect()
}

const FIELD: char = '\u{1f}';
const RECORD: char = '\u{1e}';

/// Read `git log` output made with the separators above.
pub fn parse_log(text: &str) -> Vec<CommitInfo> {
    text.split(RECORD)
        .filter_map(|record| {
            let record = record.trim_start_matches('\n');
            let mut parts = record.split(FIELD);
            let sha = parts.next()?.trim();
            if sha.len() < 7 {
                return None;
            }
            let author = parts.next()?.to_owned();
            let time: f64 = parts.next()?.trim().parse().unwrap_or(0.0);
            let summary = parts.next()?.to_owned();
            let body = parts.next().unwrap_or_default().trim().to_owned();
            Some(CommitInfo {
                short_sha: sha.chars().take(6).collect(),
                sha: sha.to_owned(),
                summary,
                body,
                author,
                committed_at: time,
            })
        })
        .collect()
}

/// The ref to compare against: the remote branch when the clone has it, else a local branch.
async fn base_ref(root: &Path, base: &str) -> Option<String> {
    for candidate in [format!("origin/{base}"), base.to_owned()] {
        let spec = format!("{candidate}^{{commit}}");
        if git(root, &["rev-parse", "--verify", "-q", &spec], &[1]).await.is_ok_and(|text| !text.trim().is_empty()) {
            return Some(candidate);
        }
    }
    None
}

#[tauri::command]
#[specta::specta]
pub async fn get_branch_range(
    state: State<'_, AppState>,
    repo_id: i32,
    base: String,
    head: String,
) -> CommandResult<BranchRange> {
    let root = repo_root(&state, repo_id).await?;
    let Some(base_name) = base_ref(&root, &base).await else {
        return Ok(BranchRange { base: None, commits: Vec::new(), files: Vec::new(), patch: String::new(), truncated: false });
    };
    let log_range = format!("{base_name}..{head}");
    let diff_range = format!("{base_name}...{head}");
    let format = format!("--format=%H{FIELD}%an{FIELD}%ct{FIELD}%s{FIELD}%b{RECORD}");
    let max = format!("--max-count={}", MAX_COMMITS + 1);
    let log_args = ["log", "--no-merges", max.as_str(), format.as_str(), log_range.as_str()];
    let stat_args = ["diff", "--numstat", "-M", "--no-ext-diff", diff_range.as_str()];
    let patch_args = ["diff", "-M", "--no-ext-diff", "--unified=3", diff_range.as_str()];
    let (log, numstat, patch) =
        tokio::join!(git(&root, &log_args, &[]), git(&root, &stat_args, &[]), git(&root, &patch_args, &[]));
    let mut commits = parse_log(&log?);
    let mut truncated = commits.len() > MAX_COMMITS;
    commits.truncate(MAX_COMMITS);
    let mut patch = patch?;
    if patch.len() > MAX_PATCH_BYTES {
        // Cut at a character boundary so the text stays valid.
        let mut end = MAX_PATCH_BYTES;
        while !patch.is_char_boundary(end) {
            end -= 1;
        }
        patch.truncate(end);
        truncated = true;
    }
    Ok(BranchRange { base: Some(base_name), commits, files: parse_numstat(&numstat?), patch, truncated })
}

/// A person a request can name as a reviewer or assignee. `id` is what `create_merge_request` takes:
/// a GitLab user id, a GitHub login or an Azure identity id.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RequestPerson {
    pub id: String,
    pub name: String,
    pub username: String,
}

/// Find reviewers and assignees. GitLab searches the project's members, GitHub searches accounts,
/// and Azure DevOps combines the project's team members with the organisation's identity search.
#[tauri::command]
#[specta::specta]
pub async fn search_request_people(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    query: String,
) -> CommandResult<Vec<RequestPerson>> {
    // Azure DevOps people belong to the organisation. The project is the part before the repository,
    // and an issue gives a bare project, so no repository or user lookup is needed.
    let instance = instances::find(state.db().await?, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    if HostKind::of(&instance.kind) == HostKind::Azure {
        let token = secrets::read_token(instance_id)?;
        let org = Org { instance_id, url: instance.base_url.clone(), token };
        let name = project.split('/').next().unwrap_or_default();
        return Ok(azure_people::search(&org, name, &query, 30)
            .await?
            .into_iter()
            // Azure takes an identity id. A person known only by an email cannot be a reviewer here.
            .filter(|person| uuid_like(&person.id))
            .map(|person| RequestPerson { id: person.id, name: person.name, username: person.username })
            .collect());
    }
    let (host, _) = host_for(&state, instance_id, &project).await?;
    let needle = query.trim().to_lowercase();
    match host {
        Host::Gitlab(api) => {
            let (id, _) = pr_create::gitlab_project(&api, &project).await?;
            Ok(gitlab::search_members(&api, id, query.trim())
                .await?
                .into_iter()
                .map(|member| RequestPerson { id: member.id.to_string(), name: member.name, username: member.username })
                .collect())
        }
        Host::Github { token, .. } => {
            if needle.len() < 2 {
                return Ok(Vec::new());
            }
            Ok(crate::providers::github::search_people(&token, &query)
                .await?
                .into_iter()
                .map(|hit| RequestPerson { id: hit.name.clone(), name: hit.name.clone(), username: hit.name })
                .collect())
        }
        Host::Azure(_) => Ok(Vec::new()),
    }
}

/// Whether text looks like a GUID, the form of an Azure identity id.
fn uuid_like(text: &str) -> bool {
    text.len() == 36
        && text.char_indices().all(|(index, c)| match index {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        })
}

/// The labels of a repository, for GitLab and GitHub. Azure DevOps has none that a request takes.
#[tauri::command]
#[specta::specta]
pub async fn list_request_labels(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
) -> CommandResult<Vec<LabelInfo>> {
    let (host, _) = host_for(&state, instance_id, &project).await?;
    match host {
        Host::Gitlab(api) => {
            let (id, _) = pr_create::gitlab_project(&api, &project).await?;
            gitlab::labels(&api, id).await
        }
        Host::Github { token, .. } => Ok(pr_create::github_labels(&token, &project)
            .await?
            .into_iter()
            .map(|(name, color)| LabelInfo { name, color: format!("#{color}") })
            .collect()),
        Host::Azure(_) => Ok(Vec::new()),
    }
}

/// Create the request, remember where it lives so its page opens, and return it.
#[tauri::command]
#[specta::specta]
pub async fn create_merge_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    params: NewRequest,
) -> CommandResult<CreatedRequest> {
    if params.title.trim().is_empty() {
        return Err(AppError::InvalidInput("A request needs a title.".to_owned()));
    }
    if params.source_branch == params.target_branch {
        return Err(AppError::InvalidInput("The source and the target branch are the same.".to_owned()));
    }
    let (host, instance) = host_for(&state, instance_id, &project).await?;
    let params = params.for_host(HostKind::of(&instance.kind));
    let created = match host {
        Host::Gitlab(api) => {
            let (id, _) = pr_create::gitlab_project(&api, &project).await?;
            pr_create::create_gitlab(&api, instance_id, id, &params).await?
        }
        Host::Github { token, login } => {
            pr_create::create_github(&token, &login, instance_id, &project, &params).await?
        }
        Host::Azure(target) => pr_create::create_azure(&target, instance_id, &params).await?,
    };
    merge_requests::remember_projects(state.db().await?, instance_id, std::slice::from_ref(&created.row)).await?;
    Ok(created)
}

/// The open request for a branch, if there is one. The dialog asks this after a host says one exists.
#[tauri::command]
#[specta::specta]
pub async fn find_existing_request(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    source_branch: String,
) -> CommandResult<Option<MergeRequestRow>> {
    let (host, _) = host_for(&state, instance_id, &project).await?;
    let found = match host {
        Host::Gitlab(api) => {
            let (id, _) = pr_create::gitlab_project(&api, &project).await?;
            pr_create::existing_gitlab(&api, instance_id, id, &source_branch).await?
        }
        Host::Github { token, login } => {
            pr_create::existing_github(&token, &login, instance_id, &project, &source_branch).await?
        }
        Host::Azure(target) => pr_create::existing_azure(&target, instance_id, &source_branch).await?,
    };
    if let Some(row) = &found {
        merge_requests::remember_projects(state.db().await?, instance_id, std::slice::from_ref(row)).await?;
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_numstat_with_binary_files() {
        let files = parse_numstat("12\t3\tsrc/a.rs\n-\t-\tlogo.png\n0\t5\tdocs/old name.md\n");
        assert_eq!(files.len(), 3);
        assert_eq!((files[0].added, files[0].removed, files[0].binary), (12, 3, false));
        assert!(files[1].binary);
        assert_eq!(files[2].path, "docs/old name.md");
    }

    #[test]
    fn reads_a_log_with_bodies() {
        let text = format!(
            "aaaaaaa1{FIELD}Ada{FIELD}1790000000{FIELD}Add retry{FIELD}Why.\n\nMore.{RECORD}\nbbbbbbb2{FIELD}Bo{FIELD}1790000100{FIELD}Fix typo{FIELD}{RECORD}"
        );
        let commits = parse_log(&text);
        assert_eq!(commits.len(), 2);
        assert_eq!(commits[0].summary, "Add retry");
        assert_eq!(commits[0].body, "Why.\n\nMore.");
        assert_eq!(commits[1].author, "Bo");
        assert_eq!(commits[1].body, "");
    }

    #[test]
    fn compares_hosts_without_port_or_user() {
        assert_eq!(bare_host("https://GitLab.Example.com:8443/sub"), "gitlab.example.com");
        assert_eq!(bare_host("https://me@host.io"), "host.io");
    }

    #[test]
    fn spots_a_guid() {
        assert!(uuid_like("d6245f20-2af8-44f4-9451-8107cb2767db"));
        assert!(!uuid_like("ada@contoso.com"));
    }
}
