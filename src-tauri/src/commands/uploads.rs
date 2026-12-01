use base64::Engine;
use tauri::State;

use crate::commands::inbox::{api_for, azure_target, github_target, host_of};
use crate::error::AppError;
use crate::providers::gitlab::UploadedFile;
use crate::providers::host::{HostKind, Uploads};
use crate::providers::uploads::{self, Payload};
use crate::state::AppState;
use crate::store::settings;

type CommandResult<T> = Result<T, AppError>;

/// The answer on GitHub while the user has not let Kensa store files in the repository.
const GITHUB_OFF: &str = "GitHub has no API for attachments. Turn on \"Store uploads in the repository\" in Settings to keep the file in the repository instead.";

fn decode(data_base64: &str) -> CommandResult<Vec<u8>> {
    base64::engine::general_purpose::STANDARD
        .decode(data_base64.as_bytes())
        .map_err(|_| AppError::InvalidInput("The file could not be read.".to_owned()))
}

/// The upload branch, when the user opted in to storing files in the repository.
async fn repo_branch(state: &State<'_, AppState>) -> CommandResult<String> {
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
) -> CommandResult<UploadedFile> {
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
) -> CommandResult<UploadedFile> {
    let bytes = decode(&data_base64)?;
    upload_for_request(&state, instance_id, project_id, iid, &file_name, Payload::Bytes(bytes)).await
}

/// Upload a file from disk. Rust reads it in chunks, so a big file never passes through the page.
#[tauri::command]
#[specta::specta]
pub async fn upload_file_path(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    path: String,
) -> CommandResult<UploadedFile> {
    let (name, payload) = Payload::from_path(&path).await?;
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
) -> CommandResult<UploadedFile> {
    let (name, payload) = Payload::from_path(&path).await?;
    crate::commands::issues::upload_issue_payload(&state, instance_id, &name, payload, issue_id).await
}
