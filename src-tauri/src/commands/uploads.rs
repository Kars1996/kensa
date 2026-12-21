use base64::Engine;
use tauri::State;

use crate::commands::inbox::{api_for, azure_target, github_target, host_of};
use crate::error::{AppError, AppResult};
use crate::providers::model::UploadedFile;
use crate::providers::host::{HostKind, Uploads};
use crate::providers::uploads::{self, Payload};
use crate::state::AppState;
use crate::store::settings;

/// The answer on GitHub while the user has not let Kensa store files in the repository.
const GITHUB_OFF: &str = "GitHub has no API for attachments. Turn on \"Store uploads in the repository\" in Settings to keep the file in the repository instead.";

fn decode(data_base64: &str) -> AppResult<Vec<u8>> {
    base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| AppError::InvalidInput("The file could not be read.".to_owned()))
}

/// The upload branch, when the user opted in to storing files in the repository.
async fn repo_branch(state: &State<'_, AppState>) -> AppResult<String> {
    let saved = settings::all(state.db().await?).await?;
    if saved.get(uploads::REPO_STORE_SETTING).map(|value| value.trim()) != Some("true") {
        return Err(AppError::InvalidInput(GITHUB_OFF.to_owned()));
    }
    Ok(uploads::branch_or_default(saved.get(uploads::REPO_BRANCH_SETTING).map(String::as_str)))
}

async fn upload_for_request(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    name: &str,
    payload: Payload,
) -> AppResult<UploadedFile> {
    // A bucket of the user's own takes every upload, whatever the host.
    if let Some(target) = crate::commands::s3::enabled(state).await? {
        return crate::commands::s3::upload(&target, name, payload).await;
    }
    let host = host_of(state, instance_id).await?;
    match host.uploads() {
        Uploads::None => Err(host.unsupported()),
        Uploads::Repo => {
            let branch = repo_branch(state).await?;
            let (token, _, full_name) = github_target(state, instance_id, project_id)
                .await?
                .ok_or_else(|| host.unsupported())?;
            uploads::upload_github_repo(&token, &full_name, &branch, name, payload).await
        }
        // A request that does not exist yet (the create dialog) has no pull request to attach to.
        Uploads::Native if host == HostKind::Azure && iid <= 0 => {
            crate::commands::issues::upload_issue_payload(state, instance_id, name, payload, None).await
        }
        Uploads::Native if host == HostKind::Azure => {
            let target = azure_target(state, instance_id, project_id)
                .await?
                .ok_or_else(|| host.unsupported())?;
            uploads::upload_azure_pull(&target, iid, name, payload).await
        }
        Uploads::Native => {
            let api = api_for(state, instance_id).await?;
            api.upload(project_id, &uploads::clean_name(name), payload).await
        }
    }
}

/// Upload a file for the description or a comment of a request. The data comes as base64 text,
/// which suits a pasted picture. A file on disk goes through `upload_file_path`.
#[tauri::command]
#[specta::specta]
pub async fn upload_file(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    file_name: String,
    data_base64: String,
) -> AppResult<UploadedFile> {
    let bytes = decode(&data_base64)?;
    upload_for_request(&state, instance_id, project_id, iid, &file_name, Payload::Bytes(bytes)).await
}

/// The name to upload under. The page may send a new name for a file on disk, as its own name
/// can be generic. Only the last part counts, so the name never holds a path.
fn upload_name(found: String, file_name: Option<String>) -> String {
    file_name
        .as_deref()
        .and_then(|name| name.rsplit(['/', '\\']).next())
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map_or(found, str::to_owned)
}

/// Upload a file from disk. Rust reads it in chunks, so a big file never passes through the page.
/// `file_name` replaces the name of the file on disk when it is set.
#[tauri::command]
#[specta::specta]
pub async fn upload_file_path(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    path: String,
    file_name: Option<String>,
) -> AppResult<UploadedFile> {
    let (name, payload) = Payload::from_path(&path).await?;
    let name = upload_name(name, file_name);
    upload_for_request(&state, instance_id, project_id, iid, &name, payload).await
}

/// Upload a file from disk for an issue's description or a comment. See `upload_issue_attachment`.
#[tauri::command]
#[specta::specta]
pub async fn upload_issue_file_path(
    state: State<'_, AppState>,
    instance_id: i32,
    path: String,
    issue_id: Option<i32>,
    file_name: Option<String>,
) -> AppResult<UploadedFile> {
    let (name, payload) = Payload::from_path(&path).await?;
    let name = upload_name(name, file_name);
    crate::commands::issues::upload_issue_payload(&state, instance_id, &name, payload, issue_id).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_name_replaces_the_name_on_disk() {
        assert_eq!(upload_name("image.png".into(), Some("k3j9x2ab.png".into())), "k3j9x2ab.png");
        assert_eq!(upload_name("image.png".into(), None), "image.png");
        assert_eq!(upload_name("image.png".into(), Some("  ".into())), "image.png");
        assert_eq!(upload_name("image.png".into(), Some("..\\..\\evil/a.png".into())), "a.png");
    }
}
