//! Personal uploads to an S3-compatible bucket. The settings page saves the config in settings and
//! the secret access key in the keychain. The page only learns whether a secret is saved.

use tauri::State;

use crate::error::AppError;
use crate::providers::gitlab::UploadedFile;
use crate::providers::s3::{self, S3Config};
use crate::providers::uploads::Payload;
use crate::secrets;
use crate::state::AppState;
use crate::store::settings;

type CommandResult<T> = Result<T, AppError>;

/// The setting that sends every upload to the bucket.
pub const ENABLED_SETTING: &str = "uploadsS3";
/// The setting that holds the bucket config as an object.
pub const CONFIG_SETTING: &str = "uploadsS3Config";

/// Whether a secret access key is saved in the keychain.
#[tauri::command]
#[specta::specta]
pub fn s3_secret_saved() -> bool {
    matches!(secrets::read_s3_secret(), Ok(Some(_)))
}

/// Save the secret access key in the OS keychain. It is never sent back to the page.
#[tauri::command]
#[specta::specta]
pub fn s3_set_secret(secret: String) -> CommandResult<()> {
    let secret = secret.trim();
    if secret.is_empty() {
        return Err(AppError::InvalidInput("Paste the secret access key first.".to_owned()));
    }
    secrets::save_s3_secret(secret)
}

#[tauri::command]
#[specta::specta]
pub fn s3_clear_secret() -> CommandResult<()> {
    secrets::delete_s3_secret()
}

fn saved_secret() -> CommandResult<String> {
    secrets::read_s3_secret()?
        .ok_or_else(|| AppError::InvalidInput("Save the secret access key first.".to_owned()))
}

/// Upload a tiny object with the config on the page and give the address it can be read at. The
/// error is the answer of the bucket, word for word.
#[tauri::command]
#[specta::specta]
pub async fn s3_test(config: S3Config) -> CommandResult<String> {
    if let Some(problem) = config.problem() {
        return Err(AppError::InvalidInput(problem.to_owned()));
    }
    let secret = saved_secret()?;
    let body = b"Kensa upload test".to_vec();
    let key = s3::object_key(&config.prefix, "kensa-test.txt", &body);
    s3::put_object(&config, &secret, &key, "text/plain", body).await
}

/// The bucket and its secret, when the user turned on uploads to a bucket. `None` means the
/// host's own upload applies.
pub async fn enabled(state: &State<'_, AppState>) -> CommandResult<Option<(S3Config, String)>> {
    let saved = settings::all(state.db().await?).await?;
    if saved.get(ENABLED_SETTING).map(|value| value.trim()) != Some("true") {
        return Ok(None);
    }
    let config: S3Config = saved
        .get(CONFIG_SETTING)
        .and_then(|json| serde_json::from_str(json).ok())
        .unwrap_or_default();
    if let Some(problem) = config.problem() {
        return Err(AppError::InvalidInput(format!(
            "Uploads go to your bucket, but it is not set up. {problem}"
        )));
    }
    Ok(Some((config, saved_secret()?)))
}

/// Upload a file to the bucket and give the markdown that shows it.
pub async fn upload(
    target: &(S3Config, String),
    name: &str,
    payload: Payload,
) -> CommandResult<UploadedFile> {
    if payload.len() > s3::S3_LIMIT {
        return Err(AppError::InvalidInput(format!(
            "That file is too big. Uploads to a bucket take files up to {} MB.",
            s3::S3_LIMIT / (1024 * 1024)
        )));
    }
    let bytes = payload.read_all().await?;
    s3::upload(&target.0, &target.1, name, bytes).await
}
