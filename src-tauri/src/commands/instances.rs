use tauri::State;

use crate::error::AppError;
use crate::providers::host::HostKind;
use crate::providers::{azure, github, gitlab};
use crate::secrets;
use crate::state::AppState;
use crate::store::instances::{self, Instance, NewInstance};

type CommandResult<T> = Result<T, AppError>;

/// Check a token against the host it belongs to, whatever the kind of host.
async fn identify(
    kind: &str,
    base_url: &str,
    token: &str,
    ca_path: Option<&str>,
) -> CommandResult<gitlab::Connection> {
    if HostKind::of(kind) == HostKind::Azure {
        Ok(azure::connect(&azure::organisation_url(base_url)?, token).await?.connection)
    } else if kind == "github" {
        github::connect(token).await
    } else {
        gitlab::connect(base_url, token, ca_path).await
    }
}

/// Connect github.com with a personal access token.
#[tauri::command]
#[specta::specta]
pub async fn add_github_instance(
    state: State<'_, AppState>,
    token: String,
) -> CommandResult<Instance> {
    let token = token.trim().to_owned();
    if token.is_empty() {
        return Err(AppError::InvalidInput("Paste a personal access token.".to_owned()));
    }
    let connection = github::connect(&token).await?;
    let db = state.db().await?;
    let id = instances::insert(
        db,
        &NewInstance {
            kind: "github",
            base_url: &connection.base_url,
            version: &connection.version,
            username: &connection.username,
            name: &connection.name,
            avatar_url: connection.avatar_url.as_deref(),
            ca_path: None,
        },
    )
    .await?;
    if let Err(error) = secrets::save_token(id, &token) {
        instances::remove(db, id).await?;
        return Err(error);
    }
    instances::set_user_id(db, id, connection.user_id).await?;
    instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))
}

/// Check a connected host and its token, and report what was found.
#[tauri::command]
#[specta::specta]
pub async fn get_connection_report(
    state: State<'_, AppState>,
    id: i32,
) -> CommandResult<gitlab::ConnectionReport> {
    let instance = instances::find(state.db().await?, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))?;
    let token = secrets::read_token(id)?;
    if HostKind::of(&instance.kind) == HostKind::Azure {
        let started = std::time::Instant::now();
        azure::connect(&instance.base_url, &token).await?;
        return Ok(gitlab::ConnectionReport {
            reachable_ms: started.elapsed().as_secs_f64() * 1000.0,
            tls: "system certificates".to_owned(),
            version: format!("REST {}", azure::API_VERSION),
            edition: "Azure DevOps Services".to_owned(),
            scopes: Vec::new(),
            expires_at: None,
        });
    }
    if instance.kind == "github" {
        let started = std::time::Instant::now();
        github::connect(&token).await?;
        return Ok(gitlab::ConnectionReport {
            reachable_ms: started.elapsed().as_secs_f64() * 1000.0,
            tls: "system certificates".to_owned(),
            version: "REST 2022-11-28".to_owned(),
            edition: "github.com".to_owned(),
            scopes: Vec::new(),
            expires_at: None,
        });
    }
    let api = gitlab::Api::new(&instance.base_url, &token, instance.ca_path.as_deref())?;
    api.connection_report(instance.ca_path.as_deref()).await
}

#[tauri::command]
#[specta::specta]
pub async fn list_instances(state: State<'_, AppState>) -> CommandResult<Vec<Instance>> {
    instances::list(state.db().await?).await
}

/// Connect an Azure DevOps organisation with a personal access token. `organisation` is the name
/// or any address inside it.
#[tauri::command]
#[specta::specta]
pub async fn add_azure_instance(
    state: State<'_, AppState>,
    organisation: String,
    token: String,
) -> CommandResult<Instance> {
    let token = token.trim().to_owned();
    if token.is_empty() {
        return Err(AppError::InvalidInput("Paste a personal access token.".to_owned()));
    }
    let org_url = azure::organisation_url(&organisation)?;
    let found = azure::connect(&org_url, &token).await?;
    let connection = found.connection;
    let db = state.db().await?;
    let id = instances::insert(
        db,
        &NewInstance {
            kind: "azure",
            base_url: &connection.base_url,
            version: &connection.version,
            username: &connection.username,
            name: &connection.name,
            avatar_url: connection.avatar_url.as_deref(),
            ca_path: None,
        },
    )
    .await?;
    if let Err(error) = secrets::save_token(id, &token) {
        instances::remove(db, id).await?;
        return Err(error);
    }
    instances::set_user_id(db, id, connection.user_id).await?;
    instances::set_remote_id(db, id, &found.remote_id).await?;
    instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))
}

/// Connect a self-managed GitLab with a personal access token.
/// The token goes to the OS keychain. SQLite keeps only the host and the user.
#[tauri::command]
#[specta::specta]
pub async fn add_gitlab_instance(
    state: State<'_, AppState>,
    base_url: String,
    token: String,
    ca_path: Option<String>,
) -> CommandResult<Instance> {
    let token = token.trim().to_owned();
    if token.is_empty() {
        return Err(AppError::InvalidInput("Paste a personal access token.".to_owned()));
    }
    let ca_path = ca_path.filter(|path| !path.trim().is_empty());
    let connection = gitlab::connect(&base_url, &token, ca_path.as_deref()).await?;
    let db = state.db().await?;
    let id = instances::insert(
        db,
        &NewInstance {
            kind: "gitlab",
            base_url: &connection.base_url,
            version: &connection.version,
            username: &connection.username,
            name: &connection.name,
            avatar_url: connection.avatar_url.as_deref(),
            ca_path: ca_path.as_deref(),
        },
    )
    .await?;
    // A row without its token is useless, so undo the row when the keychain fails.
    if let Err(error) = secrets::save_token(id, &token) {
        instances::remove(db, id).await?;
        return Err(error);
    }
    instances::set_user_id(db, id, connection.user_id).await?;
    instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))
}

/// When the saved token stops working, as the date GitLab gives, or `None` when it never expires
/// or the host is not GitLab.
#[tauri::command]
#[specta::specta]
pub async fn get_token_expiry(state: State<'_, AppState>, id: i32) -> CommandResult<Option<String>> {
    let db = state.db().await?;
    let instance = instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))?;
    if instance.kind != "gitlab" {
        return Ok(None);
    }
    let token = secrets::read_token(id)?;
    let api = gitlab::Api::new(&instance.base_url, &token, instance.ca_path.as_deref())?;
    Ok(gitlab::token_expiry(&api).await)
}

/// Check the saved token again and refresh the version and the user.
#[tauri::command]
#[specta::specta]
pub async fn check_instance(state: State<'_, AppState>, id: i32) -> CommandResult<Instance> {
    let db = state.db().await?;
    let instance = instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))?;
    let token = secrets::read_token(id)?;
    let connection =
        identify(&instance.kind, &instance.base_url, &token, instance.ca_path.as_deref()).await?;
    instances::update_identity(
        db,
        id,
        &connection.version,
        &connection.username,
        &connection.name,
        connection.avatar_url.as_deref(),
    )
    .await?;
    instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))
}

/// Replace the token of a connected host. The old token is checked out of use first.
#[tauri::command]
#[specta::specta]
pub async fn replace_instance_token(
    state: State<'_, AppState>,
    id: i32,
    token: String,
) -> CommandResult<Instance> {
    let db = state.db().await?;
    let instance = instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))?;
    let token = token.trim().to_owned();
    let connection =
        identify(&instance.kind, &instance.base_url, &token, instance.ca_path.as_deref()).await?;
    secrets::save_token(id, &token)?;
    instances::update_identity(
        db,
        id,
        &connection.version,
        &connection.username,
        &connection.name,
        connection.avatar_url.as_deref(),
    )
    .await?;
    instances::find(db, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {id}")))
}

#[tauri::command]
#[specta::specta]
pub async fn set_instance_polling(
    state: State<'_, AppState>,
    id: i32,
    focused_secs: i32,
    background_secs: i32,
) -> CommandResult<()> {
    instances::update_polling(
        state.db().await?,
        id,
        focused_secs.max(15),
        background_secs.max(60),
    )
    .await
}

/// Remove a host. Its token leaves the keychain and its rows leave SQLite.
#[tauri::command]
#[specta::specta]
pub async fn remove_instance(state: State<'_, AppState>, id: i32) -> CommandResult<()> {
    secrets::delete_token(id)?;
    instances::remove(state.db().await?, id).await
}
