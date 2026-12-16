use tauri::State;

use crate::error::{AppError, AppResult};
use crate::providers::gitlab::Api;
use crate::providers::host::HostKind;
use crate::providers::{azure, azure_pulls, gitlab};
use crate::secrets;
use crate::state::AppState;
use crate::store::{instances, merge_requests};

pub(crate) mod actions;
pub(crate) mod detail;
pub(crate) mod discussions;
pub(crate) mod list;
pub(crate) mod media;

pub use detail::get_merge_request_file;

pub(crate) async fn api_for(state: &State<'_, AppState>, instance_id: i32) -> AppResult<Api> {
    let db = state.db().await?;
    let instance = instances::find(db, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    // A call that falls through to here is a GitLab call. Azure has its own paths before this.
    if HostKind::of(&instance.kind) == HostKind::Azure {
        return Err(HostKind::Azure.unsupported());
    }
    let token = secrets::read_token(instance_id)?;
    Api::new(&instance.base_url, &token, instance.ca_path.as_deref())
}

/// For a GitHub host, the token, the login and the `owner/name` of the repository.
/// `None` for any other host, which the GitLab code then handles.
pub(crate) async fn github_target(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> AppResult<Option<(String, String, String)>> {
    let db = state.db().await?;
    let Some(instance) = instances::find(db, instance_id).await? else {
        return Ok(None);
    };
    if HostKind::of(&instance.kind) != HostKind::Github {
        return Ok(None);
    }
    let full_name = merge_requests::project_path(db, instance_id, project_id)
        .await?
        .ok_or_else(|| AppError::NotFound("that repository. Refresh the inbox.".to_owned()))?;
    Ok(Some((secrets::read_token(instance_id)?, instance.username, full_name)))
}

/// The user's GUID on an Azure organisation. A host added before Kensa saved it has none, so ask once.
pub(crate) async fn azure_user_id(
    db: &sqlx::SqlitePool,
    instance: &instances::Instance,
    token: &str,
) -> AppResult<String> {
    let saved = instances::remote_id(db, instance.id).await?;
    if !saved.is_empty() {
        return Ok(saved);
    }
    let found = azure::connect(&instance.base_url, token).await?;
    instances::set_remote_id(db, instance.id, &found.remote_id).await?;
    Ok(found.remote_id)
}

/// For an Azure DevOps host, everything a call about one repository needs. `None` for any other
/// host.
pub(crate) async fn azure_target(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> AppResult<Option<azure_pulls::Target>> {
    let db = state.db().await?;
    let Some(instance) = instances::find(db, instance_id).await? else {
        return Ok(None);
    };
    if HostKind::of(&instance.kind) != HostKind::Azure {
        return Ok(None);
    }
    // The inbox and every list Kensa showed know where a request lives. A request opened by its
    // address is saved by `open_pull_request` before it reaches here.
    let path = merge_requests::project_path(db, instance_id, project_id)
        .await?
        .ok_or_else(|| AppError::NotFound("that repository. Refresh the inbox.".to_owned()))?;
    let (project, repo) = azure_pulls::split_path(&path)
        .ok_or_else(|| AppError::NotFound("that repository. Refresh the inbox.".to_owned()))?;
    let token = secrets::read_token(instance_id)?;
    let user_id = azure_user_id(db, &instance, &token).await?;
    Ok(Some(azure_pulls::Target {
        org_url: instance.base_url,
        token,
        user_id,
        project: project.to_owned(),
        repo: repo.to_owned(),
    }))
}

/// The kind of a connected host. Calls only GitLab understands check it first, so they answer
/// without asking another host a question it does not know.
pub(crate) async fn host_of(state: &State<'_, AppState>, instance_id: i32) -> AppResult<HostKind> {
    Ok(instances::find(state.db().await?, instance_id)
        .await?
        .map_or(HostKind::Gitlab, |item| HostKind::of(&item.kind)))
}

/// The answer for a call the host of this request cannot do yet.
fn unsupported() -> AppError {
    AppError::InvalidInput("Kensa cannot do that on this host yet.".to_owned())
}

/// The user's id on a host. A host added before Kensa stored the id has none, so ask once.
pub(crate) async fn user_id_for(
    state: &State<'_, AppState>,
    instance: &instances::Instance,
) -> AppResult<i32> {
    let db = state.db().await?;
    if let Some(user_id) = instances::user_id(db, instance.id).await? {
        return Ok(user_id);
    }
    let token = secrets::read_token(instance.id)?;
    let connection =
        gitlab::connect(&instance.base_url, &token, instance.ca_path.as_deref()).await?;
    instances::set_user_id(db, instance.id, connection.user_id).await?;
    Ok(connection.user_id)
}
