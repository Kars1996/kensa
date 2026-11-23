use std::path::PathBuf;

use tauri::State;

use crate::error::AppError;
use crate::git::repo;
use crate::providers::remote::{self, RemoteRepo};
use crate::providers::{github, gitlab};
use crate::secrets;
use crate::state::AppState;
use crate::store::instances;
use crate::store::local_repos::{self, LocalRepo};

type CommandResult<T> = Result<T, AppError>;

async fn find_instance(state: &State<'_, AppState>, id: i32) -> CommandResult<instances::Instance> {
    instances::find(state.db().await?, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))
}

/// The repositories of a host that match a search, for the clone dialog.
#[tauri::command]
#[specta::specta]
pub async fn list_remote_repos(
    state: State<'_, AppState>,
    instance_id: i32,
    query: String,
) -> CommandResult<Vec<RemoteRepo>> {
    let instance = find_instance(&state, instance_id).await?;
    let token = secrets::read_token(instance_id)?;
    if instance.kind == "github" {
        github::repos(&token, &query).await
    } else {
        let api = gitlab::Api::new(&instance.base_url, &token, instance.ca_path.as_deref())?;
        gitlab::remote_projects(&api, &query).await
    }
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
        let on_host = url.starts_with(&instance.base_url)
            || (instance.kind == "github" && url.starts_with("https://github.com/"));
        if on_host {
            let user = if instance.kind == "github" { "x-access-token" } else { "oauth2" };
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
