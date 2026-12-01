use serde::Serialize;
use specta::Type;
use sqlx::{FromRow, SqlitePool};

use crate::error::{AppError, AppResult};

/// A connected GitLab or GitHub host. The token is not here. It lives in the OS keychain.
#[derive(Debug, Clone, Serialize, Type, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    pub id: i32,
    pub kind: String,
    pub base_url: String,
    pub version: String,
    pub username: String,
    pub name: String,
    pub avatar_url: Option<String>,
    pub ca_path: Option<String>,
    pub poll_focused_secs: i32,
    pub poll_background_secs: i32,
}

const SELECT_ALL: &str = "SELECT id, kind, base_url, version, username, name, avatar_url, ca_path, \
                          poll_focused_secs, poll_background_secs FROM instances ORDER BY id";
const SELECT_ONE: &str = "SELECT id, kind, base_url, version, username, name, avatar_url, ca_path, \
                          poll_focused_secs, poll_background_secs FROM instances WHERE id = ?";

pub async fn list(db: &SqlitePool) -> AppResult<Vec<Instance>> {
    Ok(
        sqlx::query_as(SELECT_ALL)
            .fetch_all(db)
            .await?,
    )
}

pub async fn find(db: &SqlitePool, id: i32) -> AppResult<Option<Instance>> {
    Ok(
        sqlx::query_as(SELECT_ONE)
            .bind(id)
            .fetch_optional(db)
            .await?,
    )
}

pub struct NewInstance<'a> {
    pub kind: &'a str,
    pub base_url: &'a str,
    pub version: &'a str,
    pub username: &'a str,
    pub name: &'a str,
    pub avatar_url: Option<&'a str>,
    pub ca_path: Option<&'a str>,
}

/// Insert a row. The keychain reference is set after the id is known.
pub async fn insert(db: &SqlitePool, new: &NewInstance<'_>) -> AppResult<i32> {
    let result = sqlx::query(
        "INSERT INTO instances (kind, base_url, version, username, name, avatar_url, ca_path, keychain_ref)
         VALUES (?, ?, ?, ?, ?, ?, ?, '')",
    )
    .bind(new.kind)
    .bind(new.base_url)
    .bind(new.version)
    .bind(new.username)
    .bind(new.name)
    .bind(new.avatar_url)
    .bind(new.ca_path)
    .execute(db)
    .await
    .map_err(|error| match error {
        sqlx::Error::Database(database) if database.is_unique_violation() => {
            AppError::InvalidInput("This host is already connected.".to_owned())
        }
        other => other.into(),
    })?;
    let id = result.last_insert_rowid() as i32;
    sqlx::query("UPDATE instances SET keychain_ref = ? WHERE id = ?")
        .bind(crate::secrets::entry_name(id))
        .bind(id)
        .execute(db)
        .await?;
    Ok(id)
}

pub async fn update_identity(
    db: &SqlitePool,
    id: i32,
    version: &str,
    username: &str,
    name: &str,
    avatar_url: Option<&str>,
) -> AppResult<()> {
    sqlx::query(
        "UPDATE instances SET version = ?, username = ?, name = ?, avatar_url = ? WHERE id = ?",
    )
    .bind(version)
    .bind(username)
    .bind(name)
    .bind(avatar_url)
    .bind(id)
    .execute(db)
    .await?;
    Ok(())
}

pub async fn update_polling(
    db: &SqlitePool,
    id: i32,
    focused_secs: i32,
    background_secs: i32,
) -> AppResult<()> {
    sqlx::query("UPDATE instances SET poll_focused_secs = ?, poll_background_secs = ? WHERE id = ?")
        .bind(focused_secs)
        .bind(background_secs)
        .bind(id)
        .execute(db)
        .await?;
    Ok(())
}

pub async fn remove(db: &SqlitePool, id: i32) -> AppResult<()> {
    sqlx::query("DELETE FROM instances WHERE id = ?")
        .bind(id)
        .execute(db)
        .await?;
    Ok(())
}

pub async fn user_id(db: &SqlitePool, id: i32) -> AppResult<Option<i32>> {
    let row: Option<(Option<i32>,)> = sqlx::query_as("SELECT user_id FROM instances WHERE id = ?")
        .bind(id)
        .fetch_optional(db)
        .await?;
    Ok(row.and_then(|(user_id,)| user_id))
}

/// The id the host uses for the user when it is text, such as Azure's GUID.
pub async fn set_remote_id(db: &SqlitePool, id: i32, remote_id: &str) -> AppResult<()> {
    sqlx::query("UPDATE instances SET remote_id = ? WHERE id = ?")
        .bind(remote_id)
        .bind(id)
        .execute(db)
        .await?;
    Ok(())
}

#[allow(dead_code)] // read by the Azure provider
pub async fn remote_id(db: &SqlitePool, id: i32) -> AppResult<String> {
    let found: Option<(String,)> = sqlx::query_as("SELECT remote_id FROM instances WHERE id = ?")
        .bind(id)
        .fetch_optional(db)
        .await?;
    Ok(found.map(|row| row.0).unwrap_or_default())
}

pub async fn set_user_id(db: &SqlitePool, id: i32, user_id: i32) -> AppResult<()> {
    sqlx::query("UPDATE instances SET user_id = ? WHERE id = ?")
        .bind(user_id)
        .bind(id)
        .execute(db)
        .await?;
    Ok(())
}
