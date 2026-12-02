//! Personal notes and todos. They are the user's own writing, kept in SQLite on this machine. No
//! host ever sees them, and the cache clear leaves them alone.

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use specta::Type;
use sqlx::{AssertSqlSafe, FromRow, SqlitePool};

use crate::error::{AppError, AppResult};

const SCOPE_KINDS: [&str; 4] = ["request", "issue", "branch", "general"];
const KINDS: [&str; 2] = ["note", "todo"];
/// A note or a todo longer than this is refused, so a paste of a log cannot fill the database.
const MAX_BODY: usize = 200_000;

/// One place an item belongs to.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PersonalScope {
    pub kind: String,
    pub key: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PersonalItem {
    pub id: i32,
    pub scope_kind: String,
    pub scope_key: String,
    pub scope_label: String,
    pub repo_id: Option<i32>,
    /// `note` or `todo`.
    pub kind: String,
    pub body: String,
    pub done: bool,
    pub due: Option<String>,
    pub pinned: bool,
    pub position: i32,
    /// Unix milliseconds.
    pub created_at: f64,
    pub updated_at: f64,
    pub done_at: Option<f64>,
}

#[derive(Debug, FromRow)]
struct Row {
    id: i32,
    scope_kind: String,
    scope_key: String,
    scope_label: String,
    repo_id: Option<i32>,
    kind: String,
    body: String,
    done: bool,
    due: Option<String>,
    pinned: bool,
    position: i32,
    created_at: i64,
    updated_at: i64,
    done_at: Option<i64>,
}

impl From<Row> for PersonalItem {
    fn from(row: Row) -> Self {
        Self {
            id: row.id,
            scope_kind: row.scope_kind,
            scope_key: row.scope_key,
            scope_label: row.scope_label,
            repo_id: row.repo_id,
            kind: row.kind,
            body: row.body,
            done: row.done,
            due: row.due,
            pinned: row.pinned,
            position: row.position,
            created_at: row.created_at as f64,
            updated_at: row.updated_at as f64,
            done_at: row.done_at.map(|value| value as f64),
        }
    }
}

/// The columns of a row, as a macro so `concat!` can build whole static statements.
macro_rules! columns {
    () => {
        "id, scope_kind, scope_key, scope_label, repo_id, kind, body, done, due, pinned, position, \
         created_at, updated_at, done_at"
    };
}
const COLUMNS: &str = columns!();

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NewPersonalItem {
    pub scope_kind: String,
    pub scope_key: String,
    pub scope_label: String,
    pub repo_id: Option<i32>,
    pub kind: String,
    pub body: String,
    pub due: Option<String>,
    pub pinned: bool,
}

/// A change to an item. A field left out stays as it is. An empty `due` clears the date.
#[derive(Debug, Clone, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PersonalPatch {
    pub body: Option<String>,
    pub done: Option<bool>,
    pub due: Option<String>,
    pub pinned: Option<bool>,
    /// Move the item to another place.
    pub scope: Option<PersonalScope>,
    pub scope_label: Option<String>,
    pub repo_id: Option<i32>,
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |span| span.as_millis() as i64)
}

fn check_scope(kind: &str, key: &str) -> AppResult<()> {
    if !SCOPE_KINDS.contains(&kind) {
        return Err(AppError::InvalidInput(format!("{kind} is not a place for a note.")));
    }
    if kind == "general" && !key.is_empty() {
        return Err(AppError::InvalidInput("General notes have no key.".to_owned()));
    }
    if kind != "general" && key.trim().is_empty() {
        return Err(AppError::InvalidInput("That place has no key.".to_owned()));
    }
    Ok(())
}

/// A due date as `YYYY-MM-DD` with an optional `THH:MM`. Anything else is refused.
fn check_due(due: &str) -> AppResult<()> {
    let bytes = due.as_bytes();
    let digit = |index: usize| bytes.get(index).is_some_and(u8::is_ascii_digit);
    let date = bytes.len() >= 10
        && (0..4).all(digit)
        && bytes[4] == b'-'
        && (5..7).all(digit)
        && bytes[7] == b'-'
        && (8..10).all(digit);
    let time = bytes.len() == 10
        || (bytes.len() == 16
            && bytes[10] == b'T'
            && (11..13).all(digit)
            && bytes[13] == b':'
            && (14..16).all(digit));
    if date && time { Ok(()) } else { Err(AppError::InvalidInput("That is not a date.".to_owned())) }
}

fn check_body(body: &str) -> AppResult<()> {
    if body.len() > MAX_BODY {
        return Err(AppError::InvalidInput("That text is too long to keep.".to_owned()));
    }
    Ok(())
}

pub async fn get(db: &SqlitePool, id: i32) -> AppResult<PersonalItem> {
    let row: Option<Row> =
        sqlx::query_as(concat!("SELECT ", columns!(), " FROM personal_items WHERE id = ?"))
            .bind(id)
            .fetch_optional(db)
            .await?;
    row.map(Into::into).ok_or_else(|| AppError::NotFound(format!("personal item {id}")))
}

/// The items of many places at once, in the order the user set: pinned first, then by position.
pub async fn list(db: &SqlitePool, scopes: &[PersonalScope]) -> AppResult<Vec<PersonalItem>> {
    if scopes.is_empty() {
        return Ok(Vec::new());
    }
    let wanted = vec!["(scope_kind = ? AND scope_key = ?)"; scopes.len()].join(" OR ");
    let sql = format!(
        "SELECT {COLUMNS} FROM personal_items WHERE {wanted} ORDER BY pinned DESC, position, id"
    );
    // Only fixed fragments and `?` marks go into the text. Every value is bound.
    let mut query = sqlx::query_as::<_, Row>(AssertSqlSafe(sql));
    for scope in scopes {
        query = query.bind(&scope.kind).bind(&scope.key);
    }
    Ok(query.fetch_all(db).await?.into_iter().map(Into::into).collect())
}

/// Every todo, open ones first, for the page that lists them all. Done ones come when asked for.
pub async fn todos(db: &SqlitePool, include_done: bool) -> AppResult<Vec<PersonalItem>> {
    let filter = if include_done { "" } else { "AND done = 0" };
    let sql = format!(
        "SELECT {COLUMNS} FROM personal_items WHERE kind = 'todo' {filter}
         ORDER BY done, pinned DESC, scope_kind, scope_key, position, id"
    );
    let rows: Vec<Row> = sqlx::query_as(AssertSqlSafe(sql)).fetch_all(db).await?;
    Ok(rows.into_iter().map(Into::into).collect())
}

/// How many todos are open, for the badge.
pub async fn open_count(db: &SqlitePool) -> AppResult<i32> {
    let (count,): (i32,) =
        sqlx::query_as("SELECT COUNT(*) FROM personal_items WHERE kind = 'todo' AND done = 0")
            .fetch_one(db)
            .await?;
    Ok(count)
}

pub async fn create(db: &SqlitePool, input: &NewPersonalItem) -> AppResult<PersonalItem> {
    check_scope(&input.scope_kind, &input.scope_key)?;
    if !KINDS.contains(&input.kind.as_str()) {
        return Err(AppError::InvalidInput(format!("{} is not a kind of item.", input.kind)));
    }
    check_body(&input.body)?;
    let due = input.due.as_deref().filter(|text| !text.is_empty());
    if let Some(text) = due {
        check_due(text)?;
    }
    let now = now_ms();
    // New items go to the end of their place.
    let (next,): (i32,) = sqlx::query_as(
        "SELECT COALESCE(MAX(position), -1) + 1 FROM personal_items
         WHERE scope_kind = ? AND scope_key = ?",
    )
    .bind(&input.scope_kind)
    .bind(&input.scope_key)
    .fetch_one(db)
    .await?;
    let result = sqlx::query(
        "INSERT INTO personal_items
           (scope_kind, scope_key, scope_label, repo_id, kind, body, due, pinned, position,
            created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&input.scope_kind)
    .bind(&input.scope_key)
    .bind(&input.scope_label)
    .bind(input.repo_id)
    .bind(&input.kind)
    .bind(&input.body)
    .bind(due)
    .bind(input.pinned)
    .bind(next)
    .bind(now)
    .bind(now)
    .execute(db)
    .await?;
    get(db, result.last_insert_rowid() as i32).await
}

pub async fn update(db: &SqlitePool, id: i32, patch: &PersonalPatch) -> AppResult<PersonalItem> {
    let current = get(db, id).await?;
    if let Some(body) = &patch.body {
        check_body(body)?;
    }
    if let Some(due) = patch.due.as_deref().filter(|text| !text.is_empty()) {
        check_due(due)?;
    }
    if let Some(scope) = &patch.scope {
        check_scope(&scope.kind, &scope.key)?;
    }
    let now = now_ms();
    let body = patch.body.as_ref().unwrap_or(&current.body);
    let done = patch.done.unwrap_or(current.done);
    // An empty text clears the date. No change keeps it.
    let due = match patch.due.as_deref() {
        Some("") => None,
        Some(text) => Some(text.to_owned()),
        None => current.due.clone(),
    };
    let pinned = patch.pinned.unwrap_or(current.pinned);
    let done_at = match (current.done, done) {
        (false, true) => Some(now),
        (true, false) => None,
        _ => current.done_at.map(|value| value as i64),
    };
    let (scope_kind, scope_key) = match &patch.scope {
        Some(scope) => (scope.kind.clone(), scope.key.clone()),
        None => (current.scope_kind.clone(), current.scope_key.clone()),
    };
    let moved = scope_kind != current.scope_kind || scope_key != current.scope_key;
    let label = patch.scope_label.clone().unwrap_or_else(|| current.scope_label.clone());
    let repo_id = if moved { patch.repo_id } else { patch.repo_id.or(current.repo_id) };
    let position = if moved {
        let (next,): (i32,) = sqlx::query_as(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM personal_items
             WHERE scope_kind = ? AND scope_key = ?",
        )
        .bind(&scope_kind)
        .bind(&scope_key)
        .fetch_one(db)
        .await?;
        next
    } else {
        current.position
    };
    sqlx::query(
        "UPDATE personal_items SET body = ?, done = ?, due = ?, pinned = ?, scope_kind = ?,
           scope_key = ?, scope_label = ?, repo_id = ?, position = ?, updated_at = ?, done_at = ?
         WHERE id = ?",
    )
    .bind(body)
    .bind(done)
    .bind(due)
    .bind(pinned)
    .bind(scope_kind)
    .bind(scope_key)
    .bind(label)
    .bind(repo_id)
    .bind(position)
    .bind(now)
    .bind(done_at)
    .bind(id)
    .execute(db)
    .await?;
    get(db, id).await
}

pub async fn delete(db: &SqlitePool, id: i32) -> AppResult<()> {
    sqlx::query("DELETE FROM personal_items WHERE id = ?").bind(id).execute(db).await?;
    Ok(())
}

/// Give the items these positions, in the order of `ids`. Items that are not listed keep theirs.
pub async fn reorder(db: &SqlitePool, ids: &[i32]) -> AppResult<()> {
    let mut transaction = db.begin().await?;
    for (position, id) in ids.iter().enumerate() {
        sqlx::query("UPDATE personal_items SET position = ? WHERE id = ?")
            .bind(position as i32)
            .bind(id)
            .execute(&mut *transaction)
            .await?;
    }
    transaction.commit().await?;
    Ok(())
}

/// Items whose text holds all the words, newest first. The match ignores case.
pub async fn search(db: &SqlitePool, query: &str, limit: i32) -> AppResult<Vec<PersonalItem>> {
    let words: Vec<String> = query
        .split_whitespace()
        .map(|word| {
            let escaped = word.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
            format!("%{escaped}%")
        })
        .collect();
    if words.is_empty() {
        return Ok(Vec::new());
    }
    let filter = vec!["(body LIKE ? ESCAPE '\\' OR scope_label LIKE ? ESCAPE '\\')"; words.len()]
        .join(" AND ");
    let sql = format!(
        "SELECT {COLUMNS} FROM personal_items WHERE {filter} ORDER BY done, updated_at DESC LIMIT ?"
    );
    let mut statement = sqlx::query_as::<_, Row>(AssertSqlSafe(sql));
    for word in &words {
        statement = statement.bind(word).bind(word);
    }
    Ok(statement.bind(limit).fetch_all(db).await?.into_iter().map(Into::into).collect())
}

/// Everything as one Markdown document, grouped by place, for a backup or a copy to another tool.
pub async fn export(db: &SqlitePool) -> AppResult<String> {
    let rows: Vec<Row> = sqlx::query_as(concat!(
        "SELECT ",
        columns!(),
        " FROM personal_items ORDER BY scope_kind, scope_key, kind DESC, position, id"
    ))
    .fetch_all(db)
    .await?;
    Ok(to_markdown(&rows.into_iter().map(Into::into).collect::<Vec<_>>()))
}

fn to_markdown(items: &[PersonalItem]) -> String {
    let mut out = String::from("# Kensa notes and todos\n");
    let mut place: Option<(&str, &str)> = None;
    for item in items {
        let here = (item.scope_kind.as_str(), item.scope_key.as_str());
        if place != Some(here) {
            place = Some(here);
            let name = if item.scope_label.is_empty() { item.scope_key.as_str() } else { &item.scope_label };
            let name = if item.scope_kind == "general" { "General" } else { name };
            out.push_str(&format!("\n## {name}\n\n"));
        }
        if item.kind == "todo" {
            let mark = if item.done { 'x' } else { ' ' };
            let due = item.due.as_deref().map(|date| format!(" (due {date})")).unwrap_or_default();
            out.push_str(&format!("- [{mark}] {}{due}\n", item.body.replace('\n', " ")));
        } else {
            out.push_str(item.body.trim_end());
            out.push_str("\n\n");
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use sqlx::sqlite::SqlitePoolOptions;

    use super::*;

    async fn pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("open memory database");
        sqlx::migrate!("./migrations").run(&pool).await.expect("migrate");
        pool
    }

    fn new(kind: &str, scope: (&str, &str), body: &str) -> NewPersonalItem {
        NewPersonalItem {
            scope_kind: scope.0.to_owned(),
            scope_key: scope.1.to_owned(),
            scope_label: String::new(),
            repo_id: None,
            kind: kind.to_owned(),
            body: body.to_owned(),
            due: None,
            pinned: false,
        }
    }

    fn scope(kind: &str, key: &str) -> PersonalScope {
        PersonalScope { kind: kind.to_owned(), key: key.to_owned() }
    }

    #[tokio::test]
    async fn create_update_and_delete() {
        let db = pool().await;
        let item = create(&db, &new("todo", ("request", "1:2:3"), "write tests")).await.unwrap();
        assert!(!item.done);
        assert_eq!(item.position, 0);
        let changed = update(
            &db,
            item.id,
            &PersonalPatch { done: Some(true), due: Some("2026-12-05".into()), ..Default::default() },
        )
        .await
        .unwrap();
        assert!(changed.done);
        assert!(changed.done_at.is_some());
        assert_eq!(changed.due.as_deref(), Some("2026-12-05"));
        // Opening it again clears the finish time. An empty date clears the date.
        let reopened = update(
            &db,
            item.id,
            &PersonalPatch { done: Some(false), due: Some(String::new()), ..Default::default() },
        )
        .await
        .unwrap();
        assert!(reopened.done_at.is_none());
        assert!(reopened.due.is_none());
        delete(&db, item.id).await.unwrap();
        assert!(get(&db, item.id).await.is_err());
    }

    #[tokio::test]
    async fn refuses_bad_input() {
        let db = pool().await;
        assert!(create(&db, &new("todo", ("planet", "x"), "a")).await.is_err());
        assert!(create(&db, &new("todo", ("issue", ""), "a")).await.is_err());
        assert!(create(&db, &new("memo", ("general", ""), "a")).await.is_err());
        let mut late = new("todo", ("general", ""), "a");
        late.due = Some("tomorrow".into());
        assert!(create(&db, &late).await.is_err());
        late.due = Some("2026-12-05T09:30".into());
        assert!(create(&db, &late).await.is_ok());
    }

    #[tokio::test]
    async fn batch_list_reads_many_places_and_leaves_others() {
        let db = pool().await;
        create(&db, &new("todo", ("request", "1:2:3"), "on the request")).await.unwrap();
        create(&db, &new("note", ("issue", "1:456"), "on the issue")).await.unwrap();
        create(&db, &new("todo", ("branch", "1:team/api:feat/x"), "on the branch")).await.unwrap();
        create(&db, &new("todo", ("request", "1:2:99"), "elsewhere")).await.unwrap();
        let found = list(&db, &[scope("request", "1:2:3"), scope("issue", "1:456"), scope("branch", "1:team/api:feat/x")])
            .await
            .unwrap();
        let bodies: Vec<_> = found.iter().map(|item| item.body.as_str()).collect();
        assert_eq!(found.len(), 3);
        assert!(bodies.contains(&"on the issue") && !bodies.contains(&"elsewhere"));
        assert!(list(&db, &[]).await.unwrap().is_empty());
        // The same key under another kind is another place.
        assert!(list(&db, &[scope("issue", "1:2:3")]).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn reorder_sets_positions_and_pinned_come_first() {
        let db = pool().await;
        let here = ("issue", "1:7");
        let a = create(&db, &new("todo", here, "a")).await.unwrap();
        let b = create(&db, &new("todo", here, "b")).await.unwrap();
        let c = create(&db, &new("todo", here, "c")).await.unwrap();
        assert_eq!((a.position, b.position, c.position), (0, 1, 2));
        reorder(&db, &[c.id, a.id, b.id]).await.unwrap();
        let order = |items: Vec<PersonalItem>| items.into_iter().map(|item| item.body).collect::<Vec<_>>();
        assert_eq!(order(list(&db, &[scope("issue", "1:7")]).await.unwrap()), ["c", "a", "b"]);
        update(&db, b.id, &PersonalPatch { pinned: Some(true), ..Default::default() }).await.unwrap();
        assert_eq!(order(list(&db, &[scope("issue", "1:7")]).await.unwrap()), ["b", "c", "a"]);
    }

    #[tokio::test]
    async fn moving_an_item_changes_its_place_and_goes_last() {
        let db = pool().await;
        let first = create(&db, &new("todo", ("issue", "1:7"), "stay")).await.unwrap();
        let other = create(&db, &new("todo", ("request", "1:2:3"), "there")).await.unwrap();
        let moved = update(
            &db,
            first.id,
            &PersonalPatch { scope: Some(scope("request", "1:2:3")), scope_label: Some("!3".into()), ..Default::default() },
        )
        .await
        .unwrap();
        assert_eq!(moved.scope_key, "1:2:3");
        assert_eq!(moved.scope_label, "!3");
        assert_eq!(moved.position, other.position + 1);
    }

    #[tokio::test]
    async fn todo_lists_search_count_and_export() {
        let db = pool().await;
        let a = create(&db, &new("todo", ("request", "1:2:3"), "Check the Migration")).await.unwrap();
        create(&db, &new("todo", ("general", ""), "buy milk")).await.unwrap();
        create(&db, &new("note", ("issue", "1:9"), "migration notes\n\nlong")).await.unwrap();
        update(&db, a.id, &PersonalPatch { done: Some(true), ..Default::default() }).await.unwrap();
        assert_eq!(open_count(&db).await.unwrap(), 1);
        assert_eq!(todos(&db, false).await.unwrap().len(), 1);
        assert_eq!(todos(&db, true).await.unwrap().len(), 2);
        // Words match in any order and any case, and a note counts.
        assert_eq!(search(&db, "MIGRATION", 10).await.unwrap().len(), 2);
        assert_eq!(search(&db, "check migration", 10).await.unwrap().len(), 1);
        assert!(search(&db, "100%", 10).await.unwrap().is_empty());
        let text = export(&db).await.unwrap();
        assert!(text.contains("- [x] Check the Migration"));
        assert!(text.contains("- [ ] buy milk"));
        assert!(text.contains("migration notes"));
    }
}
