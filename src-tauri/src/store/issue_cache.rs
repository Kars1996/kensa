//! Saved issue lists and issue pages, so the Issues screens open at once and work offline. They
//! live in the blob cache, in one folder per connected host. Each kind has its own small limit, so
//! issues cannot crowd out the diffs and pictures that share the 512 MB cap.

use sqlx::SqlitePool;

use crate::error::AppResult;
use crate::providers::issues::{Issue, IssueDetail, IssueFilter, IssuePage};
use crate::store::cache;

/// Saved lists kept per host. One list is a filter the user has looked at, at most one page long.
const MAX_LISTS: i64 = 60;
/// Saved issue pages kept per host. With the lists, this is the "last 400 issues" of a host.
const MAX_DETAILS: i64 = 400;

const LIST_PREFIX: &str = "issues:";
const DETAIL_PREFIX: &str = "issue:";

/// The cache folder of one host's issues, apart from its pictures and repository lists.
fn namespace(instance_id: i32) -> i32 {
    -2_000_000 - instance_id
}

/// A short stable name for a list: the filter without its paging, hashed. Paging is left out because
/// only the first page of a list is saved, whatever size it was asked at.
pub fn list_key(filter: &IssueFilter) -> String {
    let unpaged = IssueFilter { limit: 0, offset: 0, ..filter.clone() };
    let text = serde_json::to_string(&unpaged).unwrap_or_default();
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in text.bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{LIST_PREFIX}{hash:016x}")
}

fn detail_key(id: i32) -> String {
    format!("{DETAIL_PREFIX}{id}")
}

pub async fn get_page(db: &SqlitePool, instance_id: i32, filter: &IssueFilter) -> AppResult<Option<IssuePage>> {
    let saved = cache::get(db, namespace(instance_id), &list_key(filter)).await?;
    // A saved copy that no longer reads, for example after a type changed, counts as missing.
    Ok(saved.and_then(|text| serde_json::from_str(&text).ok()))
}

pub async fn put_page(db: &SqlitePool, instance_id: i32, filter: &IssueFilter, page: &IssuePage) -> AppResult<()> {
    let Ok(text) = serde_json::to_string(page) else {
        return Ok(());
    };
    cache::put(db, namespace(instance_id), &list_key(filter), &text).await?;
    cache::prune_prefix(db, namespace(instance_id), LIST_PREFIX, MAX_LISTS).await
}

pub async fn get_detail(db: &SqlitePool, instance_id: i32, id: i32) -> AppResult<Option<IssueDetail>> {
    let saved = cache::get(db, namespace(instance_id), &detail_key(id)).await?;
    Ok(saved.and_then(|text| serde_json::from_str(&text).ok()))
}

pub async fn put_detail(db: &SqlitePool, instance_id: i32, detail: &IssueDetail) -> AppResult<()> {
    let Ok(text) = serde_json::to_string(detail) else {
        return Ok(());
    };
    cache::put(db, namespace(instance_id), &detail_key(detail.issue.id), &text).await?;
    cache::prune_prefix(db, namespace(instance_id), DETAIL_PREFIX, MAX_DETAILS).await
}

/// Change a saved page of one issue, for a comment or an edit that happened while the page is open.
pub async fn update_detail(
    db: &SqlitePool,
    instance_id: i32,
    id: i32,
    change: impl FnOnce(&mut IssueDetail),
) -> AppResult<()> {
    if let Some(mut detail) = get_detail(db, instance_id, id).await? {
        change(&mut detail);
        put_detail(db, instance_id, &detail).await?;
    }
    Ok(())
}

/// Put the new copy of an issue in every saved list that has it, so a list opened offline agrees
/// with what the user just changed.
pub async fn replace_row(db: &SqlitePool, instance_id: i32, issue: &Issue) -> AppResult<()> {
    for (key, text) in cache::rows_with_prefix(db, namespace(instance_id), LIST_PREFIX).await? {
        let Ok(mut page) = serde_json::from_str::<IssuePage>(&text) else {
            continue;
        };
        if replace_in_page(&mut page, issue)
            && let Ok(text) = serde_json::to_string(&page) {
                cache::put(db, namespace(instance_id), &key, &text).await?;
            }
    }
    Ok(())
}

/// Swap an issue into a page. False when the page does not hold it.
fn replace_in_page(page: &mut IssuePage, issue: &Issue) -> bool {
    match page.issues.iter_mut().find(|row| row.id == issue.id) {
        Some(row) => {
            *row = Issue { child_count: row.child_count, ..issue.clone() };
            true
        }
        None => false,
    }
}

/// Take a deleted issue out of every saved list, and drop its saved page. Its sub-issues stay, with
/// no parent, as the host removes the link when it deletes the parent.
pub async fn remove_issue(db: &SqlitePool, instance_id: i32, id: i32) -> AppResult<()> {
    for (key, text) in cache::rows_with_prefix(db, namespace(instance_id), LIST_PREFIX).await? {
        let Ok(mut page) = serde_json::from_str::<IssuePage>(&text) else {
            continue;
        };
        if remove_from_page(&mut page, id)
            && let Ok(text) = serde_json::to_string(&page) {
                cache::put(db, namespace(instance_id), &key, &text).await?;
            }
    }
    for (key, text) in cache::rows_with_prefix(db, namespace(instance_id), DETAIL_PREFIX).await? {
        let Ok(mut detail) = serde_json::from_str::<IssueDetail>(&text) else {
            continue;
        };
        if detail.issue.id == id {
            continue;
        }
        if detach_from_detail(&mut detail, id)
            && let Ok(text) = serde_json::to_string(&detail) {
                cache::put(db, namespace(instance_id), &key, &text).await?;
            }
    }
    cache::delete(db, namespace(instance_id), &detail_key(id)).await
}

/// Take an issue out of a page, and its children's parent link. False when nothing changed.
fn remove_from_page(page: &mut IssuePage, id: i32) -> bool {
    let before = page.issues.len();
    page.issues.retain(|row| row.id != id);
    let removed = page.issues.len() < before;
    let mut detached = false;
    for row in page.issues.iter_mut().filter(|row| row.parent_id == Some(id)) {
        row.parent_id = None;
        detached = true;
    }
    if removed {
        page.total = page.total.saturating_sub(1);
    }
    removed || detached
}

/// Remove a deleted issue from the children and the parent of a saved page. False when nothing
/// changed.
fn detach_from_detail(detail: &mut IssueDetail, id: i32) -> bool {
    let children = detail.children.len();
    detail.children.retain(|row| row.id != id);
    let mut changed = detail.children.len() < children;
    if detail.parent.as_ref().is_some_and(|parent| parent.id == id) {
        detail.parent = None;
        detail.issue.parent_id = None;
        changed = true;
    }
    changed
}

/// Forget the saved lists of a host. A new issue can belong in any of them, and Kensa cannot tell
/// which, so the next visit reads them again.
pub async fn drop_lists(db: &SqlitePool, instance_id: i32) -> AppResult<()> {
    cache::delete_prefix(db, namespace(instance_id), LIST_PREFIX).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::providers::issues::{IssuePerson, IssueScope, StatusCategory};

    fn filter(scope: IssueScope) -> IssueFilter {
        IssueFilter {
            scope,
            saved_query: None,
            query: None,
            project: None,
            include_closed: false,
            states: Vec::new(),
            assignees: Vec::new(),
            labels: Vec::new(),
            priorities: Vec::new(),
            limit: 200,
            offset: 0,
        }
    }

    fn person() -> IssuePerson {
        IssuePerson { id: "me".to_owned(), name: "Me".to_owned(), username: "me@x".to_owned(), avatar_url: None }
    }

    fn issue(id: i32, title: &str) -> Issue {
        Issue {
            instance_id: 1,
            project: "P".to_owned(),
            id,
            key: format!("#{id}"),
            title: title.to_owned(),
            state: "New".to_owned(),
            category: StatusCategory::Backlog,
            priority: 0,
            kind: "Bug".to_owned(),
            assignee: None,
            labels: Vec::new(),
            iteration: None,
            parent_id: None,
            estimate: None,
            comment_count: 0,
            child_count: None,
            linked_requests: 0,
            request_ids: Vec::new(),
            request_state: crate::providers::issues::RequestState::None,
            created_at: String::new(),
            updated_at: String::new(),
            web_url: String::new(),
        }
    }

    fn page(issues: Vec<Issue>) -> IssuePage {
        IssuePage { total: issues.len() as u32, issues, me: person(), fetched_at: 1.0 }
    }

    async fn pool(name: &str) -> SqlitePool {
        let dir = std::env::temp_dir().join(format!("kensa-issue-cache-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        crate::store::db::open(&dir).await.unwrap()
    }

    #[test]
    fn the_key_ignores_paging_but_not_the_filter() {
        let base = filter(IssueScope::Assigned);
        let paged = IssueFilter { limit: 50, offset: 100, ..base.clone() };
        assert_eq!(list_key(&base), list_key(&paged));
        assert_ne!(list_key(&base), list_key(&filter(IssueScope::All)));
        let narrowed = IssueFilter { states: vec!["Active".to_owned()], ..base.clone() };
        assert_ne!(list_key(&base), list_key(&narrowed));
    }

    #[test]
    fn replaces_a_row_and_keeps_its_child_count() {
        let mut saved = page(vec![Issue { child_count: Some(3), ..issue(7, "Old") }]);
        assert!(replace_in_page(&mut saved, &issue(7, "Renamed")));
        assert_eq!(saved.issues[0].title, "Renamed");
        assert_eq!(saved.issues[0].child_count, Some(3));
        assert!(!replace_in_page(&mut saved, &issue(8, "Other")));
    }

    #[tokio::test]
    async fn saves_and_reads_a_list_and_keeps_the_newest_lists() {
        let db = pool("lists").await;
        let first = filter(IssueScope::Assigned);
        assert!(get_page(&db, 1, &first).await.unwrap().is_none());
        put_page(&db, 1, &first, &page(vec![issue(1, "One")])).await.unwrap();
        let read = get_page(&db, 1, &first).await.unwrap().unwrap();
        assert_eq!(read.issues[0].title, "One");
        // Another host has its own folder.
        assert!(get_page(&db, 2, &first).await.unwrap().is_none());
        // Past the limit, the oldest lists go.
        for number in 0..(MAX_LISTS + 5) {
            let other = IssueFilter { query: Some(format!("q{number}")), ..first.clone() };
            put_page(&db, 1, &other, &page(vec![])).await.unwrap();
        }
        let kept = cache::rows_with_prefix(&db, namespace(1), LIST_PREFIX).await.unwrap();
        assert_eq!(kept.len() as i64, MAX_LISTS);
    }

    #[tokio::test]
    async fn a_write_reaches_saved_lists_and_pages() {
        let db = pool("writes").await;
        let first = filter(IssueScope::All);
        put_page(&db, 1, &first, &page(vec![issue(1, "One"), issue(2, "Two")])).await.unwrap();
        replace_row(&db, 1, &issue(2, "Two, renamed")).await.unwrap();
        let read = get_page(&db, 1, &first).await.unwrap().unwrap();
        assert_eq!(read.issues[1].title, "Two, renamed");
        drop_lists(&db, 1).await.unwrap();
        assert!(get_page(&db, 1, &first).await.unwrap().is_none());
    }

    #[test]
    fn removing_an_issue_from_a_page_detaches_its_children() {
        let mut saved = page(vec![
            issue(1, "Parent"),
            Issue { parent_id: Some(1), ..issue(2, "Child") },
            Issue { parent_id: Some(9), ..issue(3, "Other child") },
        ]);
        assert!(remove_from_page(&mut saved, 1));
        assert_eq!(saved.issues.len(), 2);
        assert_eq!(saved.total, 2);
        assert_eq!(saved.issues[0].parent_id, None);
        assert_eq!(saved.issues[1].parent_id, Some(9));
        // A page without the issue or its children does not change.
        assert!(!remove_from_page(&mut saved, 77));
    }

    #[tokio::test]
    async fn a_delete_reaches_saved_lists_and_pages() {
        let db = pool("deletes").await;
        let first = filter(IssueScope::All);
        put_page(&db, 1, &first, &page(vec![issue(1, "One"), Issue { parent_id: Some(1), ..issue(2, "Two") }]))
            .await
            .unwrap();
        let detail = IssueDetail {
            issue: issue(1, "One"),
            description: String::new(),
            texts: Vec::new(),
            fields: Vec::new(),
            related: Vec::new(),
            attachments: Vec::new(),
            comments: Vec::new(),
            events: Vec::new(),
            requests: Vec::new(),
            commits: Vec::new(),
            children: vec![issue(2, "Two")],
            parent: None,
            states: Vec::new(),
            me: person(),
            partial: false,
            fetched_at: 1.0,
        };
        put_detail(&db, 1, &detail).await.unwrap();
        let other = IssueDetail {
            issue: Issue { parent_id: Some(1), ..issue(2, "Two") },
            children: Vec::new(),
            parent: Some(issue(1, "One")),
            ..detail.clone()
        };
        put_detail(&db, 1, &other).await.unwrap();

        remove_issue(&db, 1, 1).await.unwrap();

        let read = get_page(&db, 1, &first).await.unwrap().unwrap();
        assert_eq!(read.issues.len(), 1);
        assert_eq!(read.issues[0].parent_id, None);
        assert!(get_detail(&db, 1, 1).await.unwrap().is_none());
        let child = get_detail(&db, 1, 2).await.unwrap().unwrap();
        assert!(child.parent.is_none());
        assert_eq!(child.issue.parent_id, None);
    }
}
