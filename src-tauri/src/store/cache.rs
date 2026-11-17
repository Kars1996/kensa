use sqlx::SqlitePool;

use crate::error::AppResult;

/// The most bytes the blob cache keeps. The oldest rows go first.
const MAX_BYTES: i64 = 512 * 1024 * 1024;
/// How many rows one prune pass removes.
const PRUNE_BATCH: i64 = 64;

pub async fn get(db: &SqlitePool, repo_id: i32, key: &str) -> AppResult<Option<String>> {
    let row: Option<(String,)> =
        sqlx::query_as("SELECT value FROM blob_cache WHERE repo_id = ? AND key = ?")
            .bind(repo_id)
            .bind(key)
            .fetch_optional(db)
            .await?;
    Ok(row.map(|(value,)| value))
}

/// Store immutable data. Then drop the oldest rows while the cache is over its cap.
pub async fn put(db: &SqlitePool, repo_id: i32, key: &str, value: &str) -> AppResult<()> {
    sqlx::query("INSERT OR REPLACE INTO blob_cache (repo_id, key, value, size) VALUES (?, ?, ?, ?)")
        .bind(repo_id)
        .bind(key)
        .bind(value)
        .bind(value.len() as i64)
        .execute(db)
        .await?;
    loop {
        let (total,): (i64,) = sqlx::query_as("SELECT COALESCE(SUM(size), 0) FROM blob_cache")
            .fetch_one(db)
            .await?;
        if total <= MAX_BYTES {
            return Ok(());
        }
        sqlx::query(
            "DELETE FROM blob_cache WHERE rowid IN
             (SELECT rowid FROM blob_cache ORDER BY created_at LIMIT ?)",
        )
        .bind(PRUNE_BATCH)
        .execute(db)
        .await?;
    }
}

/// Delete the cache of a repo, for example when the user removes it.
pub async fn clear_repo(db: &SqlitePool, repo_id: i32) -> AppResult<()> {
    sqlx::query("DELETE FROM blob_cache WHERE repo_id = ?")
        .bind(repo_id)
        .execute(db)
        .await?;
    Ok(())
}

/// Bytes of cached data, for the size shown in Settings.
pub async fn total_size(db: &SqlitePool) -> AppResult<i64> {
    let (total,): (i64,) = sqlx::query_as("SELECT COALESCE(SUM(size), 0) FROM blob_cache")
        .fetch_one(db)
        .await?;
    Ok(total)
}

pub async fn clear_all(db: &SqlitePool) -> AppResult<()> {
    sqlx::query("DELETE FROM blob_cache").execute(db).await?;
    Ok(())
}
