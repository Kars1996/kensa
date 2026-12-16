use base64::Engine;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::providers::host::HostKind;
use crate::providers::{azure, gitlab};
use crate::secrets;
use crate::state::AppState;
use crate::store::{cache, instances};
use crate::util::data_url;

use super::api_for;
use super::detail::merge_request_blob;

/// A picture of a merge request at one commit, as a data URL, for the before and after view.
#[tauri::command]
#[specta::specta]
pub async fn get_merge_request_image(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    git_ref: String,
    path: String,
) -> AppResult<Option<String>> {
    let db = state.db().await?;
    let namespace = -instance_id;
    let key = format!("img:{project_id}:{git_ref}:{path}");
    if let Some(url) = cache::get(db, namespace, &key).await? {
        return Ok(Some(url));
    }
    let bytes = merge_request_blob(&state, instance_id, project_id, &git_ref, &path).await?;
    let url = bytes.and_then(|bytes| crate::git::diff::image_data_url(&path, &bytes));
    // A long video stays out of the cache. It would fill the cache and load again when needed.
    if let Some(url) = url.as_ref().filter(|url| url.len() <= crate::git::diff::MAX_CACHED_MEDIA) {
        cache::put(db, namespace, &key, url).await?;
    }
    Ok(url)
}

/// Save a picture, video or other file of a request, at one commit, to a path the user chose. The
/// bytes go from the host to the file in the core and never pass through the webview. Returns
/// the size in bytes.
#[tauri::command]
#[specta::specta]
pub async fn save_merge_request_media(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    git_ref: String,
    path: String,
    dest: String,
) -> AppResult<f64> {
    let bytes = merge_request_blob(&state, instance_id, project_id, &git_ref, &path)
        .await?
        .ok_or_else(|| AppError::NotFound("that file".to_owned()))?;
    let size = bytes.len() as f64;
    tokio::fs::write(&dest, bytes).await?;
    Ok(size)
}

/// A picture behind an Azure DevOps sign-in, such as an avatar, as a data URL. `None` when the
/// host is not Azure or the picture is not inside the organisation.
async fn azure_image(
    state: &State<'_, AppState>,
    instance_id: i32,
    url: &str,
) -> AppResult<Option<String>> {
    let Some(instance) = instances::find(state.db().await?, instance_id).await? else {
        return Ok(None);
    };
    if HostKind::of(&instance.kind) != HostKind::Azure || !url.starts_with(&instance.base_url) {
        return Ok(None);
    }
    let token = secrets::read_token(instance_id)?;
    let Ok(bytes) = azure::get_bytes(&instance.base_url, &token, url).await else {
        return Ok(None);
    };
    Ok(azure::sniff_image(&bytes).map(|mime| data_url(mime, &bytes)))
}

/// An image behind GitLab's login, as a data URL. Saved after the first load.
async fn image_data_url(
    state: &State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: &str,
) -> AppResult<Option<String>> {
    let db = state.db().await?;
    let namespace = -instance_id;
    let key = format!("asset:{url}");
    if let Some(data_url) = cache::get(db, namespace, &key).await? {
        return Ok(Some(data_url));
    }
    if let Some(found) = azure_image(state, instance_id, url).await? {
        cache::put(db, namespace, &key, &found).await?;
        return Ok(Some(found));
    }
    let api = api_for(state, instance_id).await?;
    // A project upload loads through the API, which accepts the token. Other pictures use the web address.
    let mut found = None;
    if let (Some(project_id), Some((secret, name))) = (project_id, gitlab::upload_parts(url)) {
        found = api.get_upload(project_id, &secret, &name).await;
    }
    let found = match found {
        Some(found) => Some(found),
        None => api.get_image(url).await?,
    };
    let Some((content_type, bytes)) = found else {
        return Ok(None);
    };
    let url = data_url(&content_type, &bytes);
    cache::put(db, namespace, &key, &url).await?;
    Ok(Some(url))
}

/// Keep the media folder under a size. The oldest files go first.
fn prune_media(folder: &std::path::Path) {
    const MAX_BYTES: u64 = 1024 * 1024 * 1024;
    let Ok(entries) = std::fs::read_dir(folder) else {
        return;
    };
    let mut files: Vec<_> = entries
        .flatten()
        .filter_map(|entry| {
            let meta = entry.metadata().ok()?;
            Some((meta.modified().ok()?, meta.len(), entry.path()))
        })
        .collect();
    let mut total: u64 = files.iter().map(|(_, size, _)| size).sum();
    files.sort_by_key(|(time, _, _)| *time);
    for (_, size, path) in files {
        if total <= MAX_BYTES {
            break;
        }
        if std::fs::remove_file(path).is_ok() {
            total -= size;
        }
    }
}

/// A video or other large file behind GitLab's login, saved to the cache folder. The page plays
/// it from there through the asset protocol, so it can seek without loading all of it into memory.
#[tauri::command]
#[specta::specta]
pub async fn get_media(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: String,
) -> AppResult<Option<String>> {
    use std::hash::{Hash, Hasher};
    use tauri::Manager;

    // The extension comes from text that anyone can write, so it is kept plain.
    let raw = url.split('?').next().unwrap_or_default().rsplit('.').next().unwrap_or("bin");
    let extension = if raw.len() <= 5 && raw.chars().all(|c| c.is_ascii_alphanumeric()) { raw } else { "bin" };
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (instance_id, &url).hash(&mut hasher);
    let folder = app
        .path()
        .app_cache_dir()
        .map_err(|error| AppError::Io(error.to_string()))?
        .join("media");
    let file = folder.join(format!("{:016x}.{extension}", hasher.finish()));
    if file.exists() {
        return Ok(Some(file.to_string_lossy().into_owned()));
    }
    let api = api_for(&state, instance_id).await?;
    let (Some(project_id), Some((secret, name))) = (project_id, gitlab::upload_parts(&url)) else {
        return Ok(None);
    };
    let Some(bytes) = api.get_upload_raw(project_id, &secret, &name).await else {
        return Ok(None);
    };
    std::fs::create_dir_all(&folder)?;
    // Write beside, then rename, so a half-written file is never played.
    let partial = file.with_extension("part");
    std::fs::write(&partial, bytes)?;
    std::fs::rename(&partial, &file)?;
    prune_media(&folder);
    Ok(Some(file.to_string_lossy().into_owned()))
}

/// An image as a data URL the page can show. This covers avatars and the pictures in
/// descriptions and comments.
#[tauri::command]
#[specta::specta]
pub async fn get_asset(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: String,
) -> AppResult<Option<String>> {
    image_data_url(&state, instance_id, project_id, &url).await
}

/// Save an image to a file the user chose.
#[tauri::command]
#[specta::specta]
pub async fn save_asset(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: Option<i32>,
    url: String,
    path: String,
) -> AppResult<()> {
    let data_url = image_data_url(&state, instance_id, project_id, &url)
        .await?
        .ok_or_else(|| AppError::NotFound("that image".to_owned()))?;
    let encoded = data_url
        .split_once(',')
        .map(|(_, rest)| rest)
        .ok_or_else(|| AppError::Io("the image is damaged".to_owned()))?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|_| AppError::Io("the image is damaged".to_owned()))?;
    std::fs::write(path, bytes)?;
    Ok(())
}
