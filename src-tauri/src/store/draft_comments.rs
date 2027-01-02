//! The pending review of a host that has none of its own.

use sqlx::SqlitePool;

use crate::error::{AppError, AppResult};
use crate::providers::model::{CommentPosition, DraftNote};

/// The request a pending comment belongs to.
#[derive(Debug, Clone, Copy)]
pub struct Request {
    pub instance_id: i32,
    pub project_id: i32,
    pub iid: i32,
}

pub struct DraftComment {
    pub id: i32,
    pub body: String,
    pub position: Option<CommentPosition>,
    pub reply_to: Option<String>,
}

impl From<DraftComment> for DraftNote {
    fn from(draft: DraftComment) -> Self {
        Self {
            id: draft.id,
            body: draft.body,
            position: draft.position.map(Into::into),
            reply_to: draft.reply_to,
        }
    }
}

/// The pending comments of a request, in the order they were written.
pub async fn list(db: &SqlitePool, request: Request) -> AppResult<Vec<DraftComment>> {
    let rows: Vec<(i32, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT id, body, position, reply_to FROM draft_comments
         WHERE instance_id = ? AND project_id = ? AND iid = ? ORDER BY id",
    )
    .bind(request.instance_id)
    .bind(request.project_id)
    .bind(request.iid)
    .fetch_all(db)
    .await?;
    rows.into_iter()
        .map(|(id, body, position, reply_to)| {
            let position = position
                .map(|text| serde_json::from_str(&text))
                .transpose()
                .map_err(|_| AppError::Io("a pending comment is damaged".to_owned()))?;
            Ok(DraftComment { id, body, position, reply_to })
        })
        .collect()
}

pub async fn add(
    db: &SqlitePool,
    request: Request,
    body: &str,
    position: Option<&CommentPosition>,
    reply_to: Option<&str>,
) -> AppResult<()> {
    let position = position
        .map(serde_json::to_string)
        .transpose()
        .map_err(|error| AppError::Io(error.to_string()))?;
    sqlx::query(
        "INSERT INTO draft_comments (instance_id, project_id, iid, body, position, reply_to)
         VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(request.instance_id)
    .bind(request.project_id)
    .bind(request.iid)
    .bind(body)
    .bind(position)
    .bind(reply_to)
    .execute(db)
    .await?;
    Ok(())
}

pub async fn remove(db: &SqlitePool, id: i32) -> AppResult<()> {
    sqlx::query("DELETE FROM draft_comments WHERE id = ?").bind(id).execute(db).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use sqlx::sqlite::SqlitePoolOptions;

    use crate::providers::model::PositionKind;

    use super::*;

    #[tokio::test]
    async fn keeps_the_pending_comments_of_each_request() {
        let db = SqlitePoolOptions::new().max_connections(1).connect("sqlite::memory:").await.unwrap();
        sqlx::migrate!("./migrations").run(&db).await.unwrap();
        sqlx::query("INSERT INTO instances (id, kind, base_url, keychain_ref) VALUES (1, 'azure', 'x', 'k')")
            .execute(&db)
            .await
            .unwrap();
        let request = Request { instance_id: 1, project_id: 7, iid: 42 };
        let position = CommentPosition {
            kind: PositionKind::Line,
            old_path: "a.ts".to_owned(),
            new_path: "a.ts".to_owned(),
            old_line: None,
            new_line: Some(9),
            start_line: Some(6),
            base_sha: "b".to_owned(),
            start_sha: "s".to_owned(),
            head_sha: "h".to_owned(),
        };
        add(&db, request, "on lines", Some(&position), None).await.unwrap();
        add(&db, request, "a reply", None, Some("12")).await.unwrap();
        add(&db, Request { iid: 43, ..request }, "elsewhere", None, None).await.unwrap();

        let found = list(&db, request).await.unwrap();
        assert_eq!(found.iter().map(|draft| draft.body.as_str()).collect::<Vec<_>>(), ["on lines", "a reply"]);
        assert_eq!(found[1].reply_to.as_deref(), Some("12"));
        let shown = DraftNote::from(list(&db, request).await.unwrap().remove(0)).position.unwrap();
        assert_eq!((shown.new_line, shown.start_line), (Some(9), Some(6)));

        remove(&db, found[0].id).await.unwrap();
        assert_eq!(list(&db, request).await.unwrap().len(), 1);
    }
}
