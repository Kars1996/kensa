use std::collections::HashMap;

use tauri::State;

use crate::error::AppError;
use crate::state::AppState;
use crate::store::settings;

/// Every saved setting as a key and a JSON string.
#[tauri::command]
#[specta::specta]
pub async fn get_settings(state: State<'_, AppState>) -> Result<HashMap<String, String>, AppError> {
    let saved = settings::all(state.db().await?).await?;
    apply_git_timeout(&saved);
    Ok(saved)
}

/// The silence limit for git writes lives here as well as in the database, so a write started
/// from anywhere in the core uses it.
fn apply_git_timeout(saved: &HashMap<String, String>) {
    if let Some(secs) = saved.get("gitHookTimeoutSecs").and_then(|value| value.trim().parse().ok()) {
        crate::git::stream::set_inactivity_secs(secs);
    }
}

#[tauri::command]
#[specta::specta]
pub async fn set_setting(
    state: State<'_, AppState>,
    key: String,
    value_json: String,
) -> Result<(), AppError> {
    if key == "gitHookTimeoutSecs" {
        apply_git_timeout(&HashMap::from([(key.clone(), value_json.clone())]));
    }
    settings::set(state.db().await?, &key, &value_json).await
}

/// Bytes the local cache uses on disk.
#[tauri::command]
#[specta::specta]
pub async fn get_cache_size(state: State<'_, AppState>) -> Result<f64, AppError> {
    Ok(crate::store::cache::total_size(state.db().await?).await? as f64)
}

/// What the cache holds, by kind, and its biggest rows. For the dev toolbar.
#[tauri::command]
#[specta::specta]
pub async fn get_cache_breakdown(
    state: State<'_, AppState>,
) -> Result<crate::store::cache::CacheBreakdown, AppError> {
    crate::store::cache::breakdown(state.db().await?).await
}

/// Delete cached diffs and file versions. They load again from git when needed.
#[tauri::command]
#[specta::specta]
pub async fn clear_cache(state: State<'_, AppState>) -> Result<(), AppError> {
    crate::store::cache::clear_all(state.db().await?).await
}
