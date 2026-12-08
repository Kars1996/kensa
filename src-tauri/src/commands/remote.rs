use std::path::PathBuf;

use tauri::State;

use crate::error::{AppError, AppResult};
use crate::git::repo;
use crate::providers::remote::{self, RemoteRepo};
use crate::providers::azure_boards::Org;
use crate::providers::{azure, azure_people, github, gitlab};
use crate::secrets;
use crate::state::AppState;
use crate::providers::host::HostKind;
use crate::store::cache;
use crate::store::instances;
use crate::store::local_repos::{self, LocalRepo};

type CommandResult<T> = Result<T, AppError>;

async fn find_instance(state: &State<'_, AppState>, id: i32) -> CommandResult<instances::Instance> {
    instances::find(state.db().await?, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))
}

#[derive(serde::Serialize, serde::Deserialize)]
struct SavedRepos {
    at: i64,
    repos: Vec<RemoteRepo>,
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as i64)
}

/// The cache folder of one host's repository list, apart from the per-repo caches.
fn repo_list_namespace(instance_id: i32) -> i32 {
    -1_000_000 - instance_id
}

/// Every GitHub repository the user can reach. A saved list is always used as it is, and only a
/// missing one is read. `refresh_remote_repos` updates it in the background, so nobody waits twice.
async fn github_repos(
    state: &State<'_, AppState>,
    instance_id: i32,
    force: bool,
) -> CommandResult<Vec<RemoteRepo>> {
    let token = secrets::read_token(instance_id)?;
    saved_repos(state, instance_id, force, None, github::all_repos(&token)).await
}

/// The repositories of an Azure DevOps organisation. Nothing refreshes this list in the background,
/// so a saved list is used for ten minutes and then read again.
async fn azure_repos(
    state: &State<'_, AppState>,
    instance: &instances::Instance,
) -> CommandResult<Vec<RemoteRepo>> {
    const MAX_AGE_MS: i64 = 10 * 60 * 1000;
    let token = secrets::read_token(instance.id)?;
    let org_url = azure::organisation_url(&instance.base_url)?;
    saved_repos(state, instance.id, false, Some(MAX_AGE_MS), azure::all_repos(&org_url, &token)).await
}

/// A repository list kept in the cache. `max_age_ms` is how long a saved list counts as fresh, or
/// `None` to use it for good. A failed read keeps the last list, so the clone dialog works offline.
async fn saved_repos(
    state: &State<'_, AppState>,
    instance_id: i32,
    force: bool,
    max_age_ms: Option<i64>,
    read: impl std::future::Future<Output = AppResult<Vec<RemoteRepo>>>,
) -> CommandResult<Vec<RemoteRepo>> {
    let db = state.db().await?;
    let namespace = repo_list_namespace(instance_id);
    let saved = cache::get(db, namespace, "repos")
        .await?
        .and_then(|text| serde_json::from_str::<SavedRepos>(&text).ok());
    if let Some(saved) = &saved {
        let fresh = max_age_ms.is_none_or(|age| now_ms() - saved.at < age);
        if !force && fresh {
            return Ok(saved.repos.clone());
        }
    }
    match read.await {
        Ok(repos) => {
            let text = serde_json::to_string(&SavedRepos { at: now_ms(), repos: repos.clone() })
                .map_err(|error| AppError::Io(error.to_string()))?;
            cache::put(db, namespace, "repos", &text).await?;
            Ok(repos)
        }
        // A failed read keeps the last list, so the dialog still works offline.
        Err(error) => saved.map(|saved| saved.repos).ok_or(error),
    }
}

/// The owner of a repository: the account or organisation before the slash.
fn owner_of(full_name: &str) -> &str {
    full_name.split('/').next().unwrap_or(full_name)
}

/// The repositories of a host that match a search, for the clone dialog. `owner` narrows it to one
/// account or organisation.
#[tauri::command]
#[specta::specta]
pub async fn list_remote_repos(
    state: State<'_, AppState>,
    instance_id: i32,
    query: String,
    owner: Option<String>,
) -> CommandResult<Vec<RemoteRepo>> {
    let instance = find_instance(&state, instance_id).await?;
    let owner = owner.filter(|owner| !owner.is_empty());
    let needle = query.trim().to_lowercase();
    if HostKind::of(&instance.kind) == HostKind::Azure {
        return Ok(azure_repos(&state, &instance)
            .await?
            .into_iter()
            .filter(|repo| needle.is_empty() || repo.full_name.to_lowercase().contains(&needle))
            .take(80)
            .collect());
    }
    if instance.kind == "github" {
        let all = github_repos(&state, instance_id, false).await?;
        return Ok(all
            .into_iter()
            .filter(|repo| owner.as_deref().is_none_or(|owner| owner_of(&repo.full_name) == owner))
            .filter(|repo| needle.is_empty() || repo.full_name.to_lowercase().contains(&needle))
            .take(80)
            .collect());
    }
    let token = secrets::read_token(instance_id)?;
    let api = gitlab::Api::new(&instance.base_url, &token, instance.ca_path.as_deref())?;
    let found = gitlab::remote_projects(&api, &query).await?;
    Ok(found
        .into_iter()
        .filter(|repo| owner.as_deref().is_none_or(|owner| owner_of(&repo.full_name) == owner))
        .collect())
}

/// An account or organisation and how many repositories it has.
#[derive(Debug, Clone, serde::Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct OwnerCount {
    pub name: String,
    pub count: u32,
}

/// The accounts and organisations the user has repositories in, biggest first. GitHub only.
#[tauri::command]
#[specta::specta]
pub async fn list_remote_owners(
    state: State<'_, AppState>,
    instance_id: i32,
) -> CommandResult<Vec<OwnerCount>> {
    let instance = find_instance(&state, instance_id).await?;
    if !HostKind::of(&instance.kind).repo_owners() {
        return Ok(Vec::new());
    }
    let mut counts: std::collections::HashMap<String, u32> = std::collections::HashMap::new();
    for repo in github_repos(&state, instance_id, false).await? {
        *counts.entry(owner_of(&repo.full_name).to_owned()).or_default() += 1;
    }
    let mut owners: Vec<OwnerCount> =
        counts.into_iter().map(|(name, count)| OwnerCount { name, count }).collect();
    owners.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.name.cmp(&b.name)));
    Ok(owners)
}

/// Read the repository list ahead of time, so the clone dialog opens with everything in it. It
/// returns how many repositories there are.
#[tauri::command]
#[specta::specta]
pub async fn warm_remote_repos(state: State<'_, AppState>, instance_id: i32) -> CommandResult<u32> {
    let instance = find_instance(&state, instance_id).await?;
    if !HostKind::of(&instance.kind).repo_owners() {
        return Ok(0);
    }
    Ok(github_repos(&state, instance_id, false).await?.len() as u32)
}

/// People on every connected host who match a search, for the co-author picker.
#[tauri::command]
#[specta::specta]
pub async fn search_people(
    state: State<'_, AppState>,
    query: String,
) -> CommandResult<Vec<remote::PersonHit>> {
    if query.trim().len() < 2 {
        return Ok(Vec::new());
    }
    let mut found = Vec::new();
    for instance in instances::list(state.db().await?).await? {
        let Ok(token) = secrets::read_token(instance.id) else {
            continue;
        };
        // A host that is down or refuses the search only leaves its people out.
        if HostKind::of(&instance.kind) == HostKind::Azure {
            let org = Org { instance_id: instance.id, url: instance.base_url.clone(), token };
            let host = instance.base_url.trim_start_matches("https://").to_owned();
            found.extend(azure_people::search_organisation(&org, &query, 20).await.unwrap_or_default().into_iter().map(|person| {
                remote::PersonHit {
                    name: person.name,
                    email: if person.username.contains('@') { person.username } else { String::new() },
                    host: host.clone(),
                }
            }));
            continue;
        }
        let hits = if instance.kind == "github" {
            github::search_people(&token, &query).await
        } else {
            match gitlab::Api::new(&instance.base_url, &token, instance.ca_path.as_deref()) {
                Ok(api) => gitlab::search_people(&api, &query).await,
                Err(error) => Err(error),
            }
        };
        if let Ok(hits) = hits {
            found.extend(hits);
        }
    }
    Ok(found)
}

/// Clone a repository into `parent_dir` and add it to the local repos. With a host given, the
/// host's token signs the clone when the address is on that host.
#[tauri::command]
#[specta::specta]
pub async fn clone_repo(
    state: State<'_, AppState>,
    instance_id: Option<i32>,
    url: String,
    parent_dir: String,
) -> CommandResult<LocalRepo> {
    let url = url.trim().to_owned();
    if url.is_empty() {
        return Err(AppError::InvalidInput("Enter the address of a repository.".to_owned()));
    }
    let name = remote::folder_name(&url);
    if name.is_empty() {
        return Err(AppError::InvalidInput("That address has no repository name.".to_owned()));
    }
    let dest = PathBuf::from(&parent_dir).join(&name);
    if dest.exists() && dest.read_dir().map(|mut entries| entries.next().is_some()).unwrap_or(false) {
        return Err(AppError::InvalidInput(format!(
            "{} already exists and is not empty.",
            dest.display()
        )));
    }

    // Sign the clone only when the address is on the host the token belongs to.
    let mut login: Option<(String, String)> = None;
    if let Some(id) = instance_id {
        let instance = find_instance(&state, id).await?;
        // An Azure clone address can carry the organisation as a user name, `https://org@dev.azure.com/org/...`.
        let on_azure = HostKind::of(&instance.kind) == HostKind::Azure
            && azure::organisation_url(&url)
                .is_ok_and(|org_url| org_url.eq_ignore_ascii_case(&instance.base_url));
        let on_host = url.starts_with(&instance.base_url)
            || on_azure
            || (instance.kind == "github" && url.starts_with("https://github.com/"));
        if on_host {
            let user = HostKind::of(&instance.kind).clone_user();
            login = Some((user.to_owned(), secrets::read_token(id)?));
        }
    }
    remote::clone(
        &url,
        &dest,
        login.as_ref().map(|(user, token)| (user.as_str(), token.as_str())),
    )
    .await?;

    let info = tokio::task::spawn_blocking(move || repo::inspect(&dest))
        .await
        .map_err(|_| AppError::Git("The clone could not be opened.".to_owned()))??;
    local_repos::add(
        state.db().await?,
        &info.root.to_string_lossy(),
        &info.name,
        &info.remotes_json,
    )
    .await
}

/// Read the repository list again and save it. The answers carry ETags, so when nothing changed
/// this costs a few cheap requests. It runs in the background and returns the count.
#[tauri::command]
#[specta::specta]
pub async fn refresh_remote_repos(
    state: State<'_, AppState>,
    instance_id: i32,
) -> CommandResult<u32> {
    let instance = find_instance(&state, instance_id).await?;
    if !HostKind::of(&instance.kind).repo_owners() {
        return Ok(0);
    }
    Ok(github_repos(&state, instance_id, true).await?.len() as u32)
}
