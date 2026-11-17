use serde::{Deserialize, Serialize};
use specta::Type;
use sqlx::{FromRow, SqlitePool};

use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize, Type, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct LocalRepo {
    pub id: i32,
    pub path: String,
    pub name: String,
}

pub async fn list(db: &SqlitePool) -> AppResult<Vec<LocalRepo>> {
    Ok(
        sqlx::query_as("SELECT id, path, name FROM local_repos ORDER BY name COLLATE NOCASE")
            .fetch_all(db)
            .await?,
    )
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

pub async fn remove(db: &SqlitePool, id: i32) -> AppResult<()> {
    sqlx::query("DELETE FROM local_repos WHERE id = ?")
        .bind(id)
        .execute(db)
        .await?;
    Ok(())
}
