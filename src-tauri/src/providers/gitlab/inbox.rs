use serde::Deserialize;

use crate::error::AppResult;
use crate::providers::model::MergeRequestRow;

use super::http::Api;
use super::{RawMr, RawPerson, to_row};

/// The open merge requests that involve the user, newest first. A request that matches several
/// lists keeps the strongest reason: review, then assigned, then mine.
pub async fn inbox(
    api: &Api,
    instance_id: i32,
    user_id: i32,
    previous: &[MergeRequestRow],
) -> AppResult<Vec<MergeRequestRow>> {
    let base = "merge_requests?scope=all&state=opened&order_by=updated_at";
    let reviewer_path = format!("{base}&reviewer_id={user_id}");
    let assignee_path = format!("{base}&assignee_id={user_id}");
    let author_path = format!("{base}&author_id={user_id}");
    let (reviews, assigned, mine) = tokio::join!(
        api.get_all::<RawMr>(&reviewer_path),
        api.get_all::<RawMr>(&assignee_path),
        api.get_all::<RawMr>(&author_path),
    );
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for (list, reason) in [(reviews?, "review"), (assigned?, "assigned"), (mine?, "mine")] {
        for raw in &list {
            let known = rows
                .iter()
                .any(|row| row.project_id == raw.project_id && row.iid == raw.iid);
            if !known {
                rows.push(to_row(raw, instance_id, reason));
            }
        }
    }
    // Two more lookups. A failure in either leaves the rows as they are.
    // A request that has not changed since the last sync keeps its review state, so only the
    // ones that moved cost a request.
    let (mentions, states) = tokio::join!(
        mentions(api),
        review_states(api, &rows, user_id, previous)
    );
    for raw in mentions {
        match rows
            .iter_mut()
            .find(|row| row.project_id == raw.project_id && row.iid == raw.iid)
        {
            Some(row) => row.mentioned = true,
            None => {
                let mut row = to_row(&raw, instance_id, "mention");
                row.mentioned = true;
                rows.push(row);
            }
        }
    }
    for (project_id, iid) in states {
        if let Some(row) = rows
            .iter_mut()
            .find(|row| row.project_id == project_id && row.iid == iid)
        {
            row.reviewing = true;
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

#[derive(Deserialize)]
struct RawTodo {
    #[serde(default)]
    action_name: String,
    #[serde(default)]
    target: Option<serde_json::Value>,
}

/// Open merge requests where the user is mentioned or addressed, from their to-do list.
async fn mentions(api: &Api) -> Vec<RawMr> {
    // One request for every pending to-do on a merge request, then the two kinds that matter.
    let todos: AppResult<Vec<RawTodo>> = api
        .get_all("todos?type=MergeRequest&state=pending")
        .await;
    todos
        .unwrap_or_default()
        .into_iter()
        .filter(|todo| matches!(todo.action_name.as_str(), "mentioned" | "directly_addressed"))
        .filter_map(|todo| {
            todo.target
                .and_then(|target| serde_json::from_value::<RawMr>(target).ok())
        })
        .filter(|raw| raw.state == "opened")
        .collect()
}

#[derive(Deserialize)]
struct RawReviewer {
    user: RawPerson,
    #[serde(default)]
    state: String,
}

/// The requests the user has started reviewing, as `(project id, iid)`.
async fn review_states(
    api: &Api,
    rows: &[MergeRequestRow],
    user_id: i32,
    previous: &[MergeRequestRow],
) -> Vec<(i32, i32)> {
    let lookups = rows.iter().filter(|row| row.reason == "review").map(|row| async move {
        let before = previous
            .iter()
            .find(|old| old.project_id == row.project_id && old.iid == row.iid);
        if let Some(old) = before.filter(|old| old.updated_at == row.updated_at) {
            return old.reviewing.then_some((row.project_id, row.iid));
        }
        let reviewers: AppResult<Vec<RawReviewer>> = api
            .get(&format!(
                "projects/{}/merge_requests/{}/reviewers",
                row.project_id, row.iid
            ))
            .await;
        let started = reviewers.unwrap_or_default().iter().any(|reviewer| {
            reviewer.user.id == user_id && !matches!(reviewer.state.as_str(), "" | "unreviewed")
        });
        started.then_some((row.project_id, row.iid))
    });
    futures_util::future::join_all(lookups)
        .await
        .into_iter()
        .flatten()
        .collect()
}

/// Merged or closed merge requests that involve the user. One page of each list, newest first.
pub async fn past(
    api: &Api,
    instance_id: i32,
    user_id: i32,
    state: &str,
) -> AppResult<Vec<MergeRequestRow>> {
    let base = format!("merge_requests?scope=all&state={state}&order_by=updated_at&per_page=50");
    let reviewer_path = format!("{base}&reviewer_id={user_id}");
    let assignee_path = format!("{base}&assignee_id={user_id}");
    let author_path = format!("{base}&author_id={user_id}");
    let (reviews, assigned, mine) = tokio::join!(
        api.get::<Vec<RawMr>>(&reviewer_path),
        api.get::<Vec<RawMr>>(&assignee_path),
        api.get::<Vec<RawMr>>(&author_path),
    );
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for (list, reason) in [(reviews?, "review"), (assigned?, "assigned"), (mine?, "mine")] {
        for raw in &list {
            let known = rows
                .iter()
                .any(|row| row.project_id == raw.project_id && row.iid == raw.iid);
            if !known {
                rows.push(to_row(raw, instance_id, reason));
            }
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}
