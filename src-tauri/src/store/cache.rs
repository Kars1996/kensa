use serde::Serialize;
use specta::Type;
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

/// Every row of a folder whose key starts with `prefix`, as key and value. `prefix` is plain text.
pub async fn rows_with_prefix(db: &SqlitePool, repo_id: i32, prefix: &str) -> AppResult<Vec<(String, String)>> {
    let rows: Vec<(String, String)> =
        sqlx::query_as("SELECT key, value FROM blob_cache WHERE repo_id = ? AND substr(key, 1, ?) = ?")
            .bind(repo_id)
            .bind(prefix.len() as i64)
            .bind(prefix)
            .fetch_all(db)
            .await?;
    Ok(rows)
}

/// Delete the rows of a folder whose key starts with `prefix`.
pub async fn delete_prefix(db: &SqlitePool, repo_id: i32, prefix: &str) -> AppResult<()> {
    sqlx::query("DELETE FROM blob_cache WHERE repo_id = ? AND substr(key, 1, ?) = ?")
        .bind(repo_id)
        .bind(prefix.len() as i64)
        .bind(prefix)
        .execute(db)
        .await?;
    Ok(())
}

/// Delete one row of a folder.
pub async fn delete(db: &SqlitePool, repo_id: i32, key: &str) -> AppResult<()> {
    sqlx::query("DELETE FROM blob_cache WHERE repo_id = ? AND key = ?")
        .bind(repo_id)
        .bind(key)
        .execute(db)
        .await?;
    Ok(())
}

/// Keep only the newest `keep` rows of a folder whose key starts with `prefix`. A kind of data that
/// has its own small limit, such as saved issue lists, uses this so it cannot crowd out the rest.
pub async fn prune_prefix(db: &SqlitePool, repo_id: i32, prefix: &str, keep: i64) -> AppResult<()> {
    sqlx::query(
        "DELETE FROM blob_cache WHERE rowid IN
         (SELECT rowid FROM blob_cache WHERE repo_id = ? AND substr(key, 1, ?) = ?
          ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?)",
    )
    .bind(repo_id)
    .bind(prefix.len() as i64)
    .bind(prefix)
    .bind(keep)
    .execute(db)
    .await?;
    Ok(())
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

/// One kind of cached data: its rows and their size.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CacheGroup {
    /// The start of the key: `mr`, `range`, `file`, `asset` or `commit`.
    pub kind: String,
    pub entries: f64,
    pub bytes: f64,
}

/// One cached row, for the list of the biggest.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CacheEntry {
    /// A local repo id, or a negative number for a host.
    pub owner: i32,
    pub key: String,
    pub bytes: f64,
    /// Unix seconds.
    pub created_at: f64,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CacheBreakdown {
    pub groups: Vec<CacheGroup>,
    pub largest: Vec<CacheEntry>,
    /// Unix seconds of the oldest row, `None` when the cache is empty.
    pub oldest: Option<f64>,
}

/// What the blob cache holds, by kind, and its biggest rows.
pub async fn breakdown(db: &SqlitePool) -> AppResult<CacheBreakdown> {
    let groups: Vec<(String, i64, i64)> = sqlx::query_as(
        "SELECT CASE WHEN instr(key, ':') > 0 THEN substr(key, 1, instr(key, ':') - 1) ELSE key END AS kind,
                COUNT(*), COALESCE(SUM(size), 0)
         FROM blob_cache GROUP BY kind ORDER BY SUM(size) DESC",
    )
    .fetch_all(db)
    .await?;
    let largest: Vec<(i32, String, i64, i64)> = sqlx::query_as(
        "SELECT repo_id, key, size, created_at FROM blob_cache ORDER BY size DESC LIMIT 25",
    )
    .fetch_all(db)
    .await?;
    let (oldest,): (Option<i64>,) = sqlx::query_as("SELECT MIN(created_at) FROM blob_cache")
        .fetch_one(db)
        .await?;
    Ok(CacheBreakdown {
        groups: groups
            .into_iter()
            .map(|(kind, entries, bytes)| CacheGroup {
                kind,
                entries: entries as f64,
                bytes: bytes as f64,
            })
            .collect(),
        largest: largest
            .into_iter()
            .map(|(owner, key, bytes, created_at)| CacheEntry {
                owner,
                key: key.chars().take(240).collect(),
                bytes: bytes as f64,
                created_at: created_at as f64,
            })
            .collect(),
        oldest: oldest.map(|value| value as f64),
    })
}
