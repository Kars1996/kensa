use serde::Serialize;
use specta::Type;
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::providers::host::HostKind;
use crate::providers::model::MergeRequestRow;
use crate::providers::{azure_pulls, github, gitlab};
use crate::secrets;
use crate::state::AppState;
use crate::store::{cache, instances, merge_requests};
use crate::util::now_secs;

use super::{api_for, azure_user_id, user_id_for};

/// The merge requests Kensa saw last time. This answers at once, with no network.
#[tauri::command]
#[specta::specta]
pub async fn get_inbox(state: State<'_, AppState>) -> AppResult<Vec<MergeRequestRow>> {
    merge_requests::all(state.db().await?).await
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct InboxRefresh {
    pub rows: Vec<MergeRequestRow>,
    /// One line per host that failed. The other hosts still update.
    pub errors: Vec<String>,
}

fn apply_summary(row: &mut MergeRequestRow, summary: &azure_pulls::ThreadSummary) {
    row.comments = summary.comments;
    row.mentioned = summary.mentioned;
    if summary.last_activity > row.updated_at {
        row.updated_at.clone_from(&summary.last_activity);
    }
}

/// An Azure list has no comment count, no mentions and no time of the last activity. This gives
/// each row what Kensa saved last, and reads the threads of a few pull requests again: the ones
/// with a new head commit first, then the ones read longest ago. A row never read has a count of
/// `-1`, so the first count is not news.
async fn with_thread_summaries(
    db: &sqlx::SqlitePool,
    org_url: &str,
    token: &str,
    me: &str,
    mut rows: Vec<MergeRequestRow>,
    before: &[MergeRequestRow],
) -> Vec<MergeRequestRow> {
    use futures_util::StreamExt;

    let Some(owner) = rows.first().map(|row| azure_pulls::count_owner(row.instance_id)) else {
        return rows;
    };
    let mut jobs = Vec::with_capacity(rows.len());
    for row in &mut rows {
        let saved = cache::get(db, owner, &azure_pulls::count_key(row.project_id, row.iid))
            .await
            .ok()
            .flatten()
            .and_then(|text| azure_pulls::decode_count(&text));
        match &saved {
            Some((summary, _)) => apply_summary(row, summary),
            None => row.comments = -1,
        }
        let old = before
            .iter()
            .find(|item| item.project_id == row.project_id && item.iid == row.iid);
        jobs.push(azure_pulls::CountJob {
            changed: old.is_none_or(|old| old.head_sha != row.head_sha),
            counted_at: saved.map(|(_, at)| at),
        });
    }
    let chosen = azure_pulls::pick_counts(&jobs, azure_pulls::COUNTS_PER_SYNC);
    let work: Vec<(usize, azure_pulls::Target)> = chosen
        .into_iter()
        .filter_map(|index| {
            let (project, repo) = azure_pulls::split_path(&rows[index].project_path)?;
            Some((
                index,
                azure_pulls::Target {
                    org_url: org_url.to_owned(),
                    token: token.to_owned(),
                    user_id: me.to_owned(),
                    project: project.to_owned(),
                    repo: repo.to_owned(),
                },
            ))
        })
        .collect();
    let found: Vec<(usize, Option<azure_pulls::ThreadSummary>)> = futures_util::stream::iter(work)
        .map(|(index, target)| {
            let iid = rows[index].iid;
            async move { (index, azure_pulls::summarise_threads(&target, iid).await.ok()) }
        })
        .buffer_unordered(5)
        .collect()
        .await;
    let at = now_secs();
    for (index, summary) in found {
        let Some(summary) = summary else { continue };
        let row = &mut rows[index];
        apply_summary(row, &summary);
        let value = azure_pulls::encode_count(&summary, at);
        let _ = cache::put(db, owner, &azure_pulls::count_key(row.project_id, row.iid), &value).await;
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    rows
}

/// Where a pull request opened by its address lives. The page opens it from these three numbers.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct OpenedPull {
    pub instance_id: i32,
    pub project_id: i32,
    pub iid: i32,
}

/// Find a pull request from its web address or its number, and save where it lives so every page
/// can open it. This asks Azure DevOps, which the user did by typing it.
#[tauri::command]
#[specta::specta]
pub async fn open_pull_request(
    state: State<'_, AppState>,
    input: String,
) -> AppResult<OpenedPull> {
    use crate::providers::azure_open::{self, Named};

    let Some(named) = azure_open::parse(&input) else {
        return Err(AppError::InvalidInput(
            "Enter the web address of an Azure DevOps pull request, or its number.".to_owned(),
        ));
    };
    let db = state.db().await?;
    let hosts: Vec<instances::Instance> = instances::list(db)
        .await?
        .into_iter()
        .filter(|item| HostKind::of(&item.kind) == HostKind::Azure)
        .collect();
    let wanted = match &named {
        Named::Link { org_url, .. } => hosts.iter().find(|item| item.base_url.eq_ignore_ascii_case(org_url)),
        Named::Number(_) if hosts.len() == 1 => hosts.first(),
        Named::Number(_) => {
            return Err(AppError::InvalidInput(
                "More than one Azure DevOps organisation is connected. Paste the web address.".to_owned(),
            ));
        }
    };
    let Some(instance) = wanted else {
        return Err(AppError::NotFound("a connected Azure DevOps organisation for that".to_owned()));
    };
    let token = secrets::read_token(instance.id)?;
    let me = azure_user_id(db, instance, &token).await?;
    let number = match &named {
        Named::Link { number, .. } | Named::Number(number) => *number,
    };
    // Asking by number needs no repository, and the answer says which one it is. This also checks
    // an address, so a wrong project or repository name is never saved.
    let row = azure_pulls::pull_by_number(&instance.base_url, &token, instance.id, &me, number).await?;
    merge_requests::remember_projects(db, instance.id, std::slice::from_ref(&row)).await?;
    Ok(OpenedPull { instance_id: instance.id, project_id: row.project_id, iid: row.iid })
}

/// Ask every connected host for its merge requests, save them, and return the full list.
#[tauri::command]
#[specta::specta]
pub async fn refresh_inbox(state: State<'_, AppState>) -> AppResult<InboxRefresh> {
    let db = state.db().await?;
    let mut errors = Vec::new();
    for instance in instances::list(db).await? {
        let outcome: AppResult<Vec<MergeRequestRow>> = async {
            if HostKind::of(&instance.kind) == HostKind::Azure {
                let token = secrets::read_token(instance.id)?;
                let me = azure_user_id(db, &instance, &token).await?;
                let rows =
                    azure_pulls::inbox(&instance.base_url, &token, instance.id, &me).await?;
                let before: Vec<MergeRequestRow> = merge_requests::all(db)
                    .await?
                    .into_iter()
                    .filter(|row| row.instance_id == instance.id)
                    .collect();
                Ok(with_thread_summaries(db, &instance.base_url, &token, &me, rows, &before).await)
            } else if instance.kind == "github" {
                let token = secrets::read_token(instance.id)?;
                github::inbox(&token, instance.id, &instance.username).await
            } else {
                let api = api_for(&state, instance.id).await?;
                let user_id = user_id_for(&state, &instance).await?;
                let before: Vec<MergeRequestRow> = merge_requests::all(db)
                    .await?
                    .into_iter()
                    .filter(|row| row.instance_id == instance.id)
                    .collect();
                gitlab::inbox(&api, instance.id, user_id, &before).await
            }
        }
        .await;
        match outcome {
            Ok(rows) => merge_requests::replace(db, instance.id, &rows).await?,
            Err(error) => errors.push(format!("{}: {error}", instance.base_url)),
        }
    }
    Ok(InboxRefresh {
        rows: merge_requests::all(db).await?,
        errors,
    })
}

/// Merged or closed merge requests of every host. These load live and are not kept.
#[tauri::command]
#[specta::specta]
pub async fn get_past_merge_requests(
    state: State<'_, AppState>,
    mr_state: String,
) -> AppResult<Vec<MergeRequestRow>> {
    if mr_state != "merged" && mr_state != "closed" {
        return Err(AppError::InvalidInput("Pick merged or closed.".to_owned()));
    }
    let db = state.db().await?;
    let mut rows = Vec::new();
    for instance in instances::list(db).await? {
        // A host that fails only leaves its own requests out of the list.
        let one: AppResult<Vec<MergeRequestRow>> = async {
            if HostKind::of(&instance.kind) == HostKind::Azure {
                let token = secrets::read_token(instance.id)?;
                let me = azure_user_id(db, &instance, &token).await?;
                azure_pulls::past(&instance.base_url, &token, instance.id, &me, &mr_state).await
            } else if instance.kind == "github" {
                let token = secrets::read_token(instance.id)?;
                github::past(&token, instance.id, &instance.username, &mr_state).await
            } else {
                let api = api_for(&state, instance.id).await?;
                let user_id = user_id_for(&state, &instance).await?;
                gitlab::past(&api, instance.id, user_id, &mr_state).await
            }
        }
        .await;
        if let Ok(found) = one {
            // Keep where each one lives, so a past request opens later without the inbox.
            merge_requests::remember_projects(db, instance.id, &found).await?;
            rows.extend(found);
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}
