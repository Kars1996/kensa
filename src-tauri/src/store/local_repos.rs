use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use specta::Type;
use sqlx::{FromRow, SqlitePool};
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::state::AppState;

#[derive(Debug, Clone, Serialize, Deserialize, Type, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct LocalRepo {
    pub id: i32,
    pub path: String,
    pub name: String,
}

/// A path in one form, so different spellings of one folder are the same repo.
fn key_of(path: &str) -> String {
    let text = path.trim().replace('\\', "/");
    let text = text.strip_prefix("//?/").unwrap_or(&text).trim_end_matches('/');
    if cfg!(windows) { text.to_lowercase() } else { text.to_owned() }
}

/// Remove repos that were added twice under different spellings of one path. The oldest stays.
async fn dedupe(db: &SqlitePool) -> AppResult<()> {
    let rows: Vec<LocalRepo> =
        sqlx::query_as("SELECT id, path, name FROM local_repos ORDER BY id")
            .fetch_all(db)
            .await?;
    let mut seen = std::collections::HashSet::new();
    for row in rows {
        if !seen.insert(key_of(&row.path)) {
            crate::store::cache::clear_repo(db, row.id).await?;
            sqlx::query("DELETE FROM local_repos WHERE id = ?")
                .bind(row.id)
                .execute(db)
                .await?;
        }
    }
    Ok(())
}

pub async fn list(db: &SqlitePool) -> AppResult<Vec<LocalRepo>> {
    dedupe(db).await?;
    Ok(
        sqlx::query_as("SELECT id, path, name FROM local_repos ORDER BY name COLLATE NOCASE")
            .fetch_all(db)
            .await?,
    )
}

/// The folder of a saved repo, or `NotFound` when the id is unknown.
pub async fn repo_path(state: &State<'_, AppState>, id: i32) -> AppResult<PathBuf> {
    let repo = find(state.db().await?, id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("local repo {id}")))?;
    Ok(PathBuf::from(repo.path))
}

pub async fn find(db: &SqlitePool, id: i32) -> AppResult<Option<LocalRepo>> {
    Ok(
        sqlx::query_as("SELECT id, path, name FROM local_repos WHERE id = ?")
            .bind(id)
            .fetch_optional(db)
            .await?,
    )
}

/// Add a repo, or return the existing row when the path is already known.
pub async fn add(
    db: &SqlitePool,
    path: &str,
    name: &str,
    remotes_json: &str,
) -> AppResult<LocalRepo> {
    // The same folder under another spelling is the same repo.
    let wanted = key_of(path);
    let known: Vec<LocalRepo> = sqlx::query_as("SELECT id, path, name FROM local_repos ORDER BY id")
        .fetch_all(db)
        .await?;
    if let Some(existing) = known.into_iter().find(|row| key_of(&row.path) == wanted) {
        return Ok(existing);
    }
    sqlx::query("INSERT OR IGNORE INTO local_repos (path, name, remotes_json) VALUES (?, ?, ?)")
        .bind(path)
        .bind(name)
        .bind(remotes_json)
        .execute(db)
        .await?;
    Ok(
        sqlx::query_as("SELECT id, path, name FROM local_repos WHERE path = ?")
            .bind(path)
            .fetch_one(db)
            .await?,
    )
}

#[cfg(test)]
mod tests {
    use super::key_of;

    #[test]
    fn spellings_of_one_folder_share_a_key() {
        let a = key_of(r"C:\code\api");
        let b = key_of("C:/code/api/");
        let c = key_of(r"\\?\C:\code\api");
        assert_eq!(a, b);
        assert_eq!(a, c);
    }

    #[test]
    fn different_folders_differ() {
        assert_ne!(key_of("/code/api"), key_of("/code/web"));
    }
}

pub async fn remove(db: &SqlitePool, id: i32) -> AppResult<()> {
    sqlx::query("DELETE FROM local_repos WHERE id = ?")
        .bind(id)
        .execute(db)
        .await?;
    Ok(())
}
