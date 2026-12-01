use sqlx::SqlitePool;

use crate::error::AppResult;
use crate::providers::gitlab::MergeRequestRow;

/// Every cached merge request, newest first.
pub async fn all(db: &SqlitePool) -> AppResult<Vec<MergeRequestRow>> {
    let rows: Vec<(String,)> =
        sqlx::query_as("SELECT row_json FROM merge_requests ORDER BY updated_at DESC")
            .fetch_all(db)
            .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(json,)| serde_json::from_str(&json).ok())
        .collect())
}

/// Replace the cached rows of one instance in one transaction.
pub async fn replace(db: &SqlitePool, instance_id: i32, rows: &[MergeRequestRow]) -> AppResult<()> {
    let mut transaction = db.begin().await?;
    sqlx::query("DELETE FROM merge_requests WHERE instance_id = ?")
        .bind(instance_id)
        .execute(&mut *transaction)
        .await?;
    for row in rows {
        let json = serde_json::to_string(row).unwrap_or_default();
        sqlx::query(
            "INSERT OR REPLACE INTO merge_requests (instance_id, project_id, iid, row_json, updated_at)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(instance_id)
        .bind(row.project_id)
        .bind(row.iid)
        .bind(json)
        .bind(&row.updated_at)
        .execute(&mut *transaction)
        .await?;
    }
    transaction.commit().await?;
    remember_projects(db, instance_id, rows).await
}

/// Keep where each of these requests lives, so one that leaves the inbox can still be opened.
pub async fn remember_projects(
    db: &SqlitePool,
    instance_id: i32,
    rows: &[MergeRequestRow],
) -> AppResult<()> {
    let mut transaction = db.begin().await?;
    for row in rows {
        sqlx::query(
            "INSERT OR REPLACE INTO known_projects (instance_id, project_id, project_path)
             VALUES (?, ?, ?)",
        )
        .bind(instance_id)
        .bind(row.project_id)
        .bind(&row.project_path)
        .execute(&mut *transaction)
        .await?;
    }
    transaction.commit().await?;
    Ok(())
}

/// The `owner/name` of a request, for hosts that address a repository by name. The inbox answers
/// first. Then come the repositories any list ever showed, such as the past requests.
pub async fn project_path(
    db: &SqlitePool,
    instance_id: i32,
    project_id: i32,
) -> AppResult<Option<String>> {
    let row: Option<(String,)> = sqlx::query_as(
        "SELECT row_json FROM merge_requests WHERE instance_id = ? AND project_id = ? LIMIT 1",
    )
    .bind(instance_id)
    .bind(project_id)
    .fetch_optional(db)
    .await?;
    if let Some(path) = row
        .and_then(|(json,)| serde_json::from_str::<MergeRequestRow>(&json).ok())
        .map(|row| row.project_path)
    {
        return Ok(Some(path));
    }
    let known: Option<(String,)> = sqlx::query_as(
        "SELECT project_path FROM known_projects WHERE instance_id = ? AND project_id = ?",
    )
    .bind(instance_id)
    .bind(project_id)
    .fetch_optional(db)
    .await?;
    Ok(known.map(|(path,)| path))
}
