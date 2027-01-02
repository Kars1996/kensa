use futures_util::StreamExt;
use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::providers::azure;
use crate::providers::azure_pull_search::{filter_rows, PullQuery};
use crate::providers::lenient::nullable;
use crate::providers::model::MergeRequestRow;

use super::model::{AzPull, branch, List, person, project_of};
use super::pull_web_url;

/// An Azure pull request has no "updated" time. The row gets when it was made, or closed. The inbox
/// then moves it to the last activity in its threads.
pub(super) fn row_of(
    org_url: &str,
    instance_id: i32,
    pull: &AzPull,
    reason: &str,
    me: &str,
) -> MergeRequestRow {
    let (project_path, project_id) = project_of(pull);
    // The user has started a review when they have voted, as with a GitLab reviewer state.
    let voted = pull
        .reviewers
        .iter()
        .any(|reviewer| reviewer.who.id.eq_ignore_ascii_case(me) && reviewer.vote != 0);
    MergeRequestRow {
        instance_id,
        project_id,
        iid: pull.pull_request_id,
        title: pull.title.clone(),
        project_path,
        author: person(&pull.created_by),
        source_branch: branch(&pull.source_ref_name),
        target_branch: branch(&pull.target_ref_name),
        draft: pull.is_draft,
        has_conflicts: pull.merge_status.as_deref() == Some("conflicts"),
        // Comments and mentions need a request per pull request, which is too much for a list.
        comments: 0,
        web_url: pull_web_url(
            org_url,
            &pull.repository.project.name,
            &pull.repository.name,
            pull.pull_request_id,
        ),
        updated_at: pull
            .closed_date
            .clone()
            .filter(|date| !date.is_empty())
            .unwrap_or_else(|| pull.creation_date.clone()),
        reason: reason.to_owned(),
        reviewing: reason == "review" && voted,
        mentioned: false,
        head_sha: pull
            .last_merge_source_commit
            .as_ref()
            .map(|commit| commit.commit_id.clone())
            .unwrap_or_default(),
    }
}

/// Pull requests of the whole organisation that match a filter, a page at a time.
async fn list_pulls(
    org_url: &str,
    token: &str,
    status: &str,
    filter: &str,
    limit: usize,
) -> AppResult<Vec<AzPull>> {
    let page_size = limit.min(100);
    let mut found: Vec<AzPull> = Vec::new();
    // A few pages are enough. An inbox with more than this is not an inbox.
    for page in 0..5 {
        let query = format!(
            "searchCriteria.status={status}&{filter}&$top={page_size}&$skip={}",
            page * page_size
        );
        let list: List<AzPull> =
            azure::get(org_url, token, &azure::api("_apis/git/pullrequests", &query)).await?;
        let count = list.value.len();
        found.extend(list.value);
        if count < page_size || found.len() >= limit {
            break;
        }
    }
    Ok(found)
}

/// The pull requests of one status where the user is a reviewer, and where they are the author.
async fn both_lists(
    org_url: &str,
    token: &str,
    status: &str,
    me: &str,
    limit: usize,
) -> (AppResult<Vec<AzPull>>, AppResult<Vec<AzPull>>) {
    let as_reviewer = format!("searchCriteria.reviewerId={me}");
    let as_author = format!("searchCriteria.creatorId={me}");
    tokio::join!(
        list_pulls(org_url, token, status, &as_reviewer, limit),
        list_pulls(org_url, token, status, &as_author, limit)
    )
}

/// How many of the user's teams the inbox asks about. Each one costs a request.
const MAX_TEAMS: usize = 20;

#[derive(Deserialize)]
struct AzTeam {
    #[serde(default, deserialize_with = "nullable")]
    id: String,
}

/// Open pull requests that ask one of the user's teams to review. A token that may not read teams,
/// or a team that fails, only leaves those requests out.
async fn team_pulls(org_url: &str, token: &str) -> Vec<AzPull> {
    let path = format!("_apis/teams?$mine=true&$top={MAX_TEAMS}&api-version=7.1-preview.3");
    let teams = azure::get::<List<AzTeam>>(org_url, token, &path).await.map(|list| list.value);
    let searches = teams.unwrap_or_default().into_iter().filter(|team| !team.id.is_empty()).map(|team| async move {
        let filter = format!("searchCriteria.reviewerId={}", azure::segment(&team.id));
        list_pulls(org_url, token, "active", &filter, 100).await.unwrap_or_default()
    });
    futures_util::stream::iter(searches).buffered(5).concat().await
}

/// Open pull requests where the user is the author, a reviewer, or in a team that reviews. A pull
/// request in more than one list counts as the user's own first.
pub async fn inbox(
    org_url: &str,
    token: &str,
    instance_id: i32,
    me: &str,
) -> AppResult<Vec<MergeRequestRow>> {
    let ((reviewing, mine), teams) =
        tokio::join!(both_lists(org_url, token, "active", me, 300), team_pulls(org_url, token));
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for (list, reason) in [(mine?, "mine"), (reviewing?, "review"), (teams, "review")] {
        for pull in list {
            let row = row_of(org_url, instance_id, &pull, reason, me);
            if !rows.iter().any(|known| known.project_id == row.project_id && known.iid == row.iid) {
                rows.push(row);
            }
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

/// Completed or abandoned pull requests of the user, newest first. `state` is `merged` or `closed`.
pub async fn past(
    org_url: &str,
    token: &str,
    instance_id: i32,
    me: &str,
    state: &str,
) -> AppResult<Vec<MergeRequestRow>> {
    let status = if state == "merged" { "completed" } else { "abandoned" };
    let (reviewing, mine) = both_lists(org_url, token, status, me, 50).await;
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for pull in mine?.into_iter().chain(reviewing?) {
        let row = row_of(org_url, instance_id, &pull, "", me);
        if !rows.iter().any(|known| known.project_id == row.project_id && known.iid == row.iid) {
            rows.push(row);
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    rows.truncate(50);
    Ok(rows)
}

/// The pull request with this number in the organisation, found with no project or repository.
/// The answer says where it lives, so the row can be saved and opened later.
pub async fn pull_by_number(
    org_url: &str,
    token: &str,
    instance_id: i32,
    me: &str,
    number: i32,
) -> AppResult<MergeRequestRow> {
    let path = format!("_apis/git/pullrequests/{number}");
    let pull: AzPull = azure::get(org_url, token, &azure::api(&path, "")).await?;
    Ok(row_of(org_url, instance_id, &pull, "", me))
}

/// Find pull requests of the organisation for the picker that links one to a work item. A number or
/// an address asks for that one pull request. Words filter the newest hundred, since Azure has no
/// title search. Nothing here runs unless the user asks for it.
pub async fn search_pulls(
    org_url: &str,
    token: &str,
    instance_id: i32,
    query: &PullQuery,
) -> AppResult<Vec<MergeRequestRow>> {
    match query {
        PullQuery::Number(number) => {
            let path = azure::api(&format!("_apis/git/pullrequests/{number}"), "");
            match azure::get::<AzPull>(org_url, token, &path).await {
                Ok(pull) => Ok(vec![row_of(org_url, instance_id, &pull, "", "")]),
                Err(AppError::NotFound(_)) => Ok(Vec::new()),
                Err(error) => Err(error),
            }
        }
        PullQuery::Words(words) => {
            let pulls = list_pulls(org_url, token, "all", "searchCriteria.includeLinks=false", 100).await?;
            let rows = pulls.iter().map(|pull| row_of(org_url, instance_id, pull, "", "")).collect();
            Ok(filter_rows(rows, words))
        }
    }
}
