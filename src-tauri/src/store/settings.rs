use std::collections::HashMap;

use sqlx::SqlitePool;

use crate::error::AppResult;

/// Every setting as a key and a JSON string.
pub async fn all(db: &SqlitePool) -> AppResult<HashMap<String, String>> {
    let rows: Vec<(String, String)> = sqlx::query_as("SELECT key, value_json FROM settings")
        .fetch_all(db)
        .await?;
    Ok(rows.into_iter().collect())
}

pub async fn set(db: &SqlitePool, key: &str, value_json: &str) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO settings (key, value_json) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
    )
    .bind(key)
    .bind(value_json)
    .execute(db)
    .await?;
    Ok(())
}
