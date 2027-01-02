//! Azure Boards: work items as Kensa issues. This file makes the calls. The mapping, WIQL and
//! JSON Patch building live in `azure_boards_model`, the HTML and Markdown conversion in
//! `azure_markup`.
//!
//! None of this has been run against a live organisation yet. It follows the 7.1 REST reference.

use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex};

use futures_util::future::{join_all, try_join_all};
use reqwest::Method;
use serde_json::{Value, json};

use crate::error::{AppError, AppResult};
use crate::providers::azure::{self, API_VERSION, key};
use crate::providers::azure_links;
use crate::providers::http;
use crate::providers::azure_people;
use crate::providers::azure_boards_model::{
    LIST_FIELDS, PullRequestLink, assignee_value, attachment_markdown, build_wiql, category_in, closed_names,
    done_state, state_operation,
    DESCRIPTION, FieldDef, description_field, fields_from, is_markdown_comment, plain_fields_of,
    narrow_ids_wiql, saved_queries_from, text_of, texts_of,
    comment_from, create_operations, deleted_from, delete_path, events_from,
    is_identity_id, issue_from, iteration_paths_from, me_from_connection, order_ids_wiql, page_of,
    parse_relations, patch_needs_item, patch_operations, person_from, recycle_bin_details_path,
    recycle_bin_path, request_state_of, restore_body, reviewer_tally, states_from, team_wiql_path,
    teams_from, type_and_project, union_ids, wiql_ids,
};
use crate::providers::model::UploadedFile;
use crate::util::percent_encode;
use crate::providers::issues::{
    DeletedIssue, Field, Issue, IssueComment, IssueDetail, IssueFilter, IssueLabel, IssueOptions,
    IssuePatch, IssuePerson, IssueScope, IssueState, KindChangeResult, KindStates, LinkedRequest,
    NewIssue, RelatedIssue, SavedQuery, SavedQueryRef, StatusCategory, kind_change_result,
};

/// Azure answers a batch of at most 200 work items.
const BATCH_SIZE: usize = 200;
/// The most ids a query reads. The ids are cheap; the rows of one page are fetched after. A list
/// longer than this says so with a total that stops here.
const ID_CAP: usize = 5000;
/// The most projects whose states are read to know which states are finished.
const CLOSED_PROJECT_CAP: usize = 25;
/// The comments API is still a preview in 7.1.
const COMMENTS_VERSION: &str = "7.1-preview.4";
/// Listing teams, and reading what the user belongs to, is a preview in 7.1 too.
const TEAMS_VERSION: &str = "7.1-preview.3";
/// The most teams a sprint is read for.
const MAX_SPRINT_TEAMS: usize = 20;
/// The longest list of ids that is put in order again with one query.
const ORDER_CAP: usize = 1000;
const PATCH_TYPE: &str = "application/json-patch+json";

/// One connected organisation and the token to call it with.
pub struct Org {
    pub instance_id: i32,
    pub url: String,
    pub token: String,
}

pub(crate) async fn get(org: &Org, path: &str) -> AppResult<Value> {
    azure::get(&org.url, &org.token, path).await
}

pub(crate) async fn send(org: &Org, method: Method, path: &str, body: &Value) -> AppResult<Value> {
    azure::request(method, &org.url, &org.token, path, Some(body)).await
}

pub(crate) async fn send_patch(org: &Org, method: Method, path: &str, ops: &[Value]) -> AppResult<Value> {
    let body = Value::Array(ops.to_vec());
    azure::request_with_type(method, &org.url, &org.token, path, Some(&body), PATCH_TYPE).await
}

/// The states of each work item type, kept for the life of the app. They change only when an admin
/// edits the process, and a list needs them for every row. The key is organisation, project, type.
static STATES: LazyLock<Mutex<HashMap<String, Vec<IssueState>>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

fn states_key(org_url: &str, project: &str, kind: &str) -> String {
    format!("{org_url}\n{}\n{}", project.to_lowercase(), kind.to_lowercase())
}

/// The states of one type. When they cannot be read the answer is empty and is not kept, so a
/// later call tries again and rows fall back to a guess from the state name.
async fn type_states(org: &Org, project: &str, kind: &str) -> Vec<IssueState> {
    let cache_key = states_key(&org.url, project, kind);
    if let Some(found) = STATES.lock().ok().and_then(|cache| cache.get(&cache_key).cloned()) {
        return found;
    }
    let path = format!(
        "{}/_apis/wit/workitemtypes/{}/states?api-version={API_VERSION}",
        percent_encode(project),
        percent_encode(kind)
    );
    let Ok(answer) = get(org, &path).await else {
        return Vec::new();
    };
    let states = states_from(&answer);
    if let Ok(mut cache) = STATES.lock() {
        cache.insert(cache_key, states.clone());
    }
    states
}

/// The fields of each work item type and of each organisation, kept like the states are. The first
/// key is the one of `states_key` and the second the address of the organisation.
static FIELDS: LazyLock<Mutex<HashMap<String, Vec<FieldDef>>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
static ORG_FIELDS: LazyLock<Mutex<HashMap<String, Value>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

async fn org_fields(org: &Org) -> Option<Value> {
    if let Some(found) = ORG_FIELDS.lock().ok().and_then(|cache| cache.get(&org.url).cloned()) {
        return Some(found);
    }
    let answer = get(org, &format!("_apis/wit/fields?api-version={API_VERSION}")).await.ok()?;
    if let Ok(mut cache) = ORG_FIELDS.lock() {
        cache.insert(org.url.clone(), answer.clone());
    }
    Some(answer)
}

/// The fields one type has. When they cannot be read the answer is empty and is not kept.
async fn type_fields(org: &Org, project: &str, kind: &str) -> Vec<FieldDef> {
    let cache_key = states_key(&org.url, project, kind);
    if let Some(found) = FIELDS.lock().ok().and_then(|cache| cache.get(&cache_key).cloned()) {
        return found;
    }
    let path = format!(
        "{}/_apis/wit/workitemtypes/{}/fields?$expand=all&api-version={API_VERSION}",
        percent_encode(project),
        percent_encode(kind)
    );
    let (of_type, of_org) = tokio::join!(get(org, &path), org_fields(org));
    let (Ok(of_type), Some(of_org)) = (of_type, of_org) else {
        return Vec::new();
    };
    let fields = fields_from(&of_type, &of_org);
    if let Ok(mut cache) = FIELDS.lock() {
        cache.insert(cache_key, fields.clone());
    }
    fields
}

/// The finished state names of each project, kept for the life of the app like the states are.
/// The key is organisation and project, or the organisation alone for a query over every project.
static CLOSED: LazyLock<Mutex<HashMap<String, Vec<String>>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

/// The names of finished states to leave out of a query. WIQL has no state category, so the states
/// of every work item type of the project are read, and those Azure puts in a done or canceled
/// category are named. A list of one project reads that project, a list of all reads the first few.
/// When Azure cannot be asked, the usual names are used and nothing is kept, so the next list tries
/// again.
async fn closed_state_names(org: &Org, project: Option<&str>) -> Vec<String> {
    let cache_key = format!("{}\n{}", org.url, project.map(str::to_lowercase).unwrap_or_default());
    if let Some(found) = CLOSED.lock().ok().and_then(|cache| cache.get(&cache_key).cloned()) {
        return found;
    }
    let projects: Vec<String> = match project {
        Some(project) => vec![project.to_owned()],
        None => {
            let path = format!("_apis/projects?$top=200&api-version={API_VERSION}");
            let Ok(answer) = get(org, &path).await else {
                return closed_names([]);
            };
            names_of(&answer, "name").into_iter().take(CLOSED_PROJECT_CAP).collect()
        }
    };
    let loaded = join_all(projects.iter().map(|project| async move {
        let path = format!("{}/_apis/wit/workitemtypes?api-version={API_VERSION}", percent_encode(project));
        let kinds = names_of(&get(org, &path).await.ok()?, "name");
        Some(join_all(kinds.iter().map(|kind| type_states(org, project, kind))).await)
    }))
    .await;
    // One project that cannot be read leaves its states out, and the answer is not kept.
    let complete = loaded.iter().all(Option::is_some);
    let states: Vec<IssueState> = loaded.into_iter().flatten().flatten().flatten().collect();
    let names = closed_names(&states);
    if complete && !states.is_empty()
        && let Ok(mut cache) = CLOSED.lock() {
            cache.insert(cache_key, names.clone());
        }
    names
}

static ME: LazyLock<Mutex<HashMap<String, IssuePerson>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

/// Who the token belongs to, as an issue person, so "assigned to me" and "my comment" can be told.
/// Kept for the life of the app. `None` when Azure cannot say.
pub async fn current_user(org: &Org) -> Option<IssuePerson> {
    if let Some(found) = ME.lock().ok().and_then(|cache| cache.get(&org.url).cloned()) {
        return Some(found);
    }
    let answer = get(org, "_apis/connectionData?api-version=7.1-preview.1").await.ok()?;
    let me = me_from_connection(&answer)?;
    if let Ok(mut cache) = ME.lock() {
        cache.insert(org.url.clone(), me.clone());
    }
    Some(me)
}

/// The work items of some ids. The relations come with them, as they hold the sub-issues and the
/// pull requests of each row. Azure may refuse relations together with a field list, so the
/// rows are read once more by field and then have no relations. They show as having no requests.
async fn fetch_items(org: &Org, ids: &[i32]) -> AppResult<Vec<Value>> {
    match fetch_batches(org, ids, true).await {
        Ok(items) => Ok(items),
        Err(AppError::InvalidInput(_) | AppError::NotFound(_)) => fetch_batches(org, ids, false).await,
        Err(error) => Err(error),
    }
}

async fn fetch_batches(org: &Org, ids: &[i32], with_relations: bool) -> AppResult<Vec<Value>> {
    let path = format!("_apis/wit/workitemsbatch?api-version={API_VERSION}");
    let path = path.as_str();
    let calls = ids.chunks(BATCH_SIZE).map(|chunk| async move {
        // `Omit` drops the numbers that are no work item. By default one of them fails the batch.
        let body = if with_relations {
            json!({ "ids": chunk, "$expand": "relations", "errorPolicy": "Omit" })
        } else {
            json!({ "ids": chunk, "fields": LIST_FIELDS, "errorPolicy": "Omit" })
        };
        send(org, Method::POST, path, &body).await
    });
    let answers = try_join_all(calls).await?;
    let mut items: Vec<Value> = answers
        .into_iter()
        .flat_map(|answer| answer["value"].as_array().cloned().unwrap_or_default())
        // An omitted number can come back as `null`.
        .filter(|item| !item.is_null())
        .collect();
    // The batch answer is in no particular order. The query had the order the user sees.
    let position: HashMap<i32, usize> = ids.iter().enumerate().map(|(at, id)| (*id, at)).collect();
    items.sort_by_key(|item| {
        let id = item["id"].as_i64().and_then(|id| i32::try_from(id).ok());
        id.and_then(|id| position.get(&id).copied()).unwrap_or(usize::MAX)
    });
    Ok(items)
}

/// Rows for work items, with the category of each state from the states of its type.
async fn issues_from_items(org: &Org, items: &[Value]) -> Vec<Issue> {
    let kinds: HashSet<(String, String)> = items.iter().map(type_and_project).collect();
    let loaded = join_all(kinds.iter().map(|(kind, project)| async move {
        ((kind.clone(), project.clone()), type_states(org, project, kind).await)
    }))
    .await;
    let states: HashMap<(String, String), Vec<IssueState>> = loaded.into_iter().collect();
    items
        .iter()
        .filter_map(|item| {
            let found = states.get(&type_and_project(item)).map(Vec::as_slice).unwrap_or_default();
            issue_from(org.instance_id, &org.url, item, found)
        })
        .collect()
}

pub(crate) async fn rows_for(org: &Org, ids: &[i32]) -> Vec<Issue> {
    rows_checked(org, ids).await.0
}

/// The same rows, and whether they could all be read. A failed read gives no rows and `false`, so a
/// caller can tell "none" from "could not load".
pub(crate) async fn rows_checked(org: &Org, ids: &[i32]) -> (Vec<Issue>, bool) {
    if ids.is_empty() {
        return (Vec::new(), true);
    }
    match fetch_items(org, ids).await {
        Ok(items) => (issues_from_items(org, &items).await, true),
        Err(_) => (Vec::new(), false),
    }
}

async fn run_wiql(org: &Org, project: Option<&str>, query: &str) -> AppResult<Vec<i32>> {
    let scope = project.map(|project| format!("{}/", percent_encode(project))).unwrap_or_default();
    let path = format!("{scope}_apis/wit/wiql?$top={ID_CAP}&api-version={API_VERSION}");
    Ok(wiql_ids(&send(org, Method::POST, &path, &json!({ "query": query })).await?))
}

/// The same query run for one team. Only a team gives `@CurrentIteration` a meaning.
async fn run_team_wiql(org: &Org, project: &str, team: &str, query: &str) -> AppResult<Vec<i32>> {
    let path = team_wiql_path(project, team, ID_CAP);
    Ok(wiql_ids(&send(org, Method::POST, &path, &json!({ "query": query })).await?))
}

/// The teams to read a sprint for: the ones the user is in, or the default team of the chosen
/// project when Azure names none.
async fn sprint_teams(org: &Org, project: Option<&str>) -> Vec<(String, String)> {
    let path = format!("_apis/teams?$mine=true&$top=100&api-version={TEAMS_VERSION}");
    let mut teams = get(org, &path).await.map(|answer| teams_from(&answer, project)).unwrap_or_default();
    if teams.is_empty()
        && let Some(project) = project {
            let known = project_teams(org, project).await;
            let default_name = format!("{project} Team").to_lowercase();
            let chosen = known.iter().find(|(_, name)| name.to_lowercase() == default_name).or(known.first());
            teams.extend(chosen.map(|(_, name)| (project.to_owned(), name.clone())));
        }
    teams.truncate(MAX_SPRINT_TEAMS);
    teams
}

/// The iterations that are running now for these teams, as paths WIQL understands.
async fn current_iteration_paths(org: &Org, teams: &[(String, String)]) -> Vec<String> {
    let answers = join_all(teams.iter().map(|(project, team)| {
        let path = format!(
            "{}/{}/_apis/work/teamsettings/iterations?$timeframe=current&api-version={API_VERSION}",
            percent_encode(project),
            percent_encode(team)
        );
        async move { get(org, &path).await }
    }))
    .await;
    let mut paths: Vec<String> = Vec::new();
    for answer in answers.into_iter().flatten() {
        for path in iteration_paths_from(&answer) {
            if !paths.contains(&path) {
                paths.push(path);
            }
        }
    }
    paths
}

/// What the user reads when the sprint cannot be found. The host's own words stay out of it.
fn sprint_unreadable() -> AppError {
    AppError::Network("Could not read your sprint. Pick another scope or retry.".to_owned())
}

/// The ids of the current sprint. The query runs once for each team of the user and the answers are
/// united. When no team can answer, the current iteration of each team is read and the query asks
/// for those paths, which needs no team. Any failure is one friendly error; a rejected token is not.
async fn sprint_ids(org: &Org, filter: &IssueFilter, closed: &[String]) -> AppResult<Vec<i32>> {
    let project = filter.project.as_deref().filter(|project| !project.is_empty());
    let teams = sprint_teams(org, project).await;
    if teams.is_empty() {
        return Err(sprint_unreadable());
    }
    let macro_query = build_wiql(filter, closed, None);
    let answers =
        join_all(teams.iter().map(|(project, team)| run_team_wiql(org, project, team, &macro_query))).await;
    let mut lists: Vec<Vec<i32>> = Vec::new();
    for answer in answers {
        match answer {
            Ok(ids) => lists.push(ids),
            Err(error @ AppError::Unauthorized(_)) => return Err(error),
            Err(_) => {}
        }
    }
    if lists.is_empty() {
        let paths = current_iteration_paths(org, &teams).await;
        if paths.is_empty() {
            return Err(sprint_unreadable());
        }
        return match run_wiql(org, project, &build_wiql(filter, closed, Some(&paths))).await {
            Err(error @ AppError::Unauthorized(_)) => Err(error),
            Err(_) => Err(sprint_unreadable()),
            Ok(ids) => Ok(ids),
        };
    }
    let mut ids = union_ids(&lists);
    // Several teams give several recency orders. One query orders the united list, when it is short
    // enough for a query. A failure keeps the turn-by-turn order.
    if lists.iter().filter(|list| !list.is_empty()).count() > 1 && ids.len() <= ORDER_CAP
        && let Ok(ordered) = run_wiql(org, None, &order_ids_wiql(&ids)).await
            && ordered.len() == ids.len() {
                ids = ordered;
            }
    Ok(ids)
}

/// The ids of a saved query, in its own order, that pass the filters of the list.
async fn saved_query_ids(
    org: &Org,
    saved: &SavedQueryRef,
    filter: &IssueFilter,
    closed: &[String],
) -> AppResult<Vec<i32>> {
    let path = format!(
        "{}/_apis/wit/wiql/{}?$top={ID_CAP}&api-version={API_VERSION}",
        percent_encode(&saved.project),
        percent_encode(&saved.id)
    );
    let ids = wiql_ids(&get(org, &path).await?);
    let kept = join_all(ids.chunks(ORDER_CAP).map(|chunk| async move {
        run_wiql(org, None, &narrow_ids_wiql(filter, closed, chunk)).await
    }))
    .await;
    let mut passing = HashSet::new();
    for part in kept {
        passing.extend(part?);
    }
    Ok(ids.into_iter().filter(|id| passing.contains(id)).collect())
}

/// How many times folders inside folders are read, and the most folders each time.
const QUERY_ROUNDS: usize = 4;
const QUERY_FOLDER_CAP: usize = 30;

async fn queries_of_project(org: &Org, project: &str) -> AppResult<Vec<SavedQuery>> {
    let base = format!("{}/_apis/wit/queries", percent_encode(project));
    let answer = get(org, &format!("{base}?$depth=2&api-version={API_VERSION}")).await?;
    let (mut queries, mut unread) =
        saved_queries_from(project, answer["value"].as_array().map(Vec::as_slice).unwrap_or_default());
    for _ in 0..QUERY_ROUNDS {
        unread.truncate(QUERY_FOLDER_CAP);
        let folders = join_all(unread.iter().map(|id| {
            let path = format!("{base}/{}?$depth=2&api-version={API_VERSION}", percent_encode(id));
            async move { get(org, &path).await }
        }))
        .await;
        let folders: Vec<Value> = folders.into_iter().flatten().collect();
        if folders.is_empty() {
            break;
        }
        let (found, more) = saved_queries_from(project, &folders);
        queries.extend(found);
        unread = more;
    }
    Ok(queries)
}

/// The saved queries of a project, or of the first projects of the organisation.
pub async fn list_saved_queries(org: &Org, project: Option<&str>) -> AppResult<Vec<SavedQuery>> {
    of_projects(org, project, |project| async move { queries_of_project(org, &project).await }).await
}

async fn list_ids(org: &Org, filter: &IssueFilter, closed: &[String]) -> AppResult<Vec<i32>> {
    if let Some(saved) = &filter.saved_query {
        return saved_query_ids(org, saved, filter, closed).await;
    }
    if filter.scope == IssueScope::Sprint {
        return sprint_ids(org, filter, closed).await;
    }
    let project = filter.project.as_deref().filter(|project| !project.is_empty());
    run_wiql(org, project, &build_wiql(filter, closed, None)).await
}

/// One page of a list, and how many issues match in all. The query names the ids and the page is cut
/// from them, so finished issues are left out before the page is cut and every page is full.
pub async fn list_issues(org: &Org, filter: &IssueFilter) -> AppResult<(Vec<Issue>, u32)> {
    let project = filter.project.as_deref().filter(|project| !project.is_empty());
    let closed = if filter.include_closed { Vec::new() } else { closed_state_names(org, project).await };
    let ids = list_ids(org, filter, &closed).await?;
    let total = u32::try_from(ids.len()).unwrap_or(u32::MAX);
    let page = page_of(&ids, filter.offset, filter.limit);
    if page.is_empty() {
        return Ok((Vec::new(), total));
    }
    let items = fetch_items(org, page).await?;
    let mut issues = issues_from_items(org, &items).await;
    if !filter.include_closed {
        // The query only knew state names. The category is the real test.
        issues.retain(|issue| !matches!(issue.category, StatusCategory::Done | StatusCategory::Canceled));
    }
    Ok((issues, total))
}

async fn comments_of(org: &Org, project: &str, id: i32) -> AppResult<Vec<IssueComment>> {
    let path = format!(
        "{}/_apis/wit/workItems/{id}/comments?api-version={COMMENTS_VERSION}",
        percent_encode(project)
    );
    let answer = get(org, &path).await?;
    let mut comments: Vec<IssueComment> = answer["comments"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|comment| !comment["isDeleted"].as_bool().unwrap_or(false))
        .filter_map(comment_from)
        .collect();
    comments.sort_by(|a, b| a.created_at.cmp(&b.created_at));
    Ok(comments)
}

async fn history_of(org: &Org, id: i32) -> AppResult<Vec<crate::providers::issues::IssueEvent>> {
    let path = format!("_apis/wit/workItems/{id}/updates?api-version={API_VERSION}");
    Ok(events_from(&get(org, &path).await?))
}

/// A pull request by its number, with its title, state, author and what the reviewers decided. A
/// request that cannot be read is left out.
async fn linked_request(org: &Org, id: i32) -> Option<LinkedRequest> {
    let path = format!("_apis/git/pullrequests/{id}?api-version={API_VERSION}");
    let pull = get(org, &path).await.ok()?;
    let repo = pull["repository"]["name"].as_str()?;
    let project = pull["repository"]["project"]["name"].as_str()?;
    Some(LinkedRequest {
        instance_id: org.instance_id,
        project_id: key(&format!("{project}/{repo}")),
        iid: id,
        title: pull["title"].as_str().unwrap_or_default().to_owned(),
        web_url: format!("{}/{}/_git/{}/pullrequest/{}", org.url, percent_encode(project), percent_encode(repo), id),
        state: request_state_of(&pull),
        repo: format!("{project}/{repo}"),
        author: pull["createdBy"]["displayName"].as_str().map(str::to_owned),
        draft: pull["isDraft"].as_bool().unwrap_or(false),
        reviewers: reviewer_tally(&pull),
    })
}

async fn linked_requests(org: &Org, links: &[PullRequestLink]) -> Vec<LinkedRequest> {
    let mut seen = HashSet::new();
    let unique: Vec<i32> = links.iter().map(|link| link.id).filter(|id| seen.insert(*id)).collect();
    join_all(unique.into_iter().map(|id| linked_request(org, id))).await.into_iter().flatten().collect()
}

/// The most pull requests one "load status" call reads. Each one is a call to the host.
const REQUEST_CAP: usize = 60;

/// Pull requests by number, for the list's "Load PR status". It is asked for only by that action.
pub async fn requests_by_id(org: &Org, ids: &[i32]) -> Vec<LinkedRequest> {
    let mut seen = HashSet::new();
    let unique: Vec<i32> = ids.iter().copied().filter(|id| seen.insert(*id)).take(REQUEST_CAP).collect();
    join_all(unique.into_iter().map(|id| linked_request(org, id))).await.into_iter().flatten().collect()
}

pub async fn get_issue(org: &Org, id: i32) -> AppResult<IssueDetail> {
    let path = format!("_apis/wit/workitems/{id}?$expand=relations&api-version={API_VERSION}");
    let item = get(org, &path).await?;
    let (kind, project) = type_and_project(&item);
    let relations = parse_relations(&item);
    let states = type_states(org, &project, &kind).await;
    let mut issue = issue_from(org.instance_id, &org.url, &item, &states)
        .ok_or_else(|| AppError::NotFound(format!("work item {id}")))?;
    issue.child_count = u32::try_from(relations.children.len()).ok();
    let parent_id = relations.parent.or(issue.parent_id);
    let mut related_ids: Vec<i32> = parent_id.into_iter().chain(relations.children.iter().copied()).collect();
    for link in &relations.links {
        if !related_ids.contains(&link.id) {
            related_ids.push(link.id);
        }
    }
    let (comments, events, (related, related_ok), requests, commits, me, fields) = tokio::join!(
        comments_of(org, &project, id),
        history_of(org, id),
        rows_checked(org, &related_ids),
        linked_requests(org, &relations.pull_requests),
        azure_links::linked_commits(org, &relations.commits),
        current_user(org),
        type_fields(org, &project, &kind),
    );
    let linked = relations
        .links
        .iter()
        .filter_map(|link| {
            let issue = related.iter().find(|row| row.id == link.id)?.clone();
            Some(RelatedIssue { kind: link.kind, issue })
        })
        .collect();
    let (parents, others): (Vec<Issue>, Vec<Issue>) =
        related.into_iter().partition(|row| Some(row.id) == parent_id);
    let children = others.into_iter().filter(|row| relations.children.contains(&row.id)).collect();
    // A pull request that cannot be read is left out of the list, so a short list is a partial one.
    let unique_requests = relations.pull_requests.iter().map(|link| link.id).collect::<HashSet<_>>().len();
    // The page read each request, so its row knows the state a list could only guess.
    let known: Vec<_> = requests.iter().map(|request| request.state).collect();
    issue.request_state = crate::providers::azure_boards_model::state_of_requests(&known, unique_requests);
    Ok(IssueDetail {
        description: text_of(&item, DESCRIPTION),
        texts: texts_of(&item, &fields),
        fields: plain_fields_of(&item, &fields),
        related: linked,
        attachments: relations.attachments,
        comments: comments?,
        events: events?,
        partial: !related_ok || requests.len() < unique_requests,
        requests,
        commits,
        children,
        parent: parents.into_iter().next(),
        states,
        me: me.unwrap_or_else(crate::providers::azure_boards_model::unknown_person),
        fetched_at: crate::devtools::now_ms(),
        issue,
    })
}

/// Delete a work item. It goes to the recycle bin and can be restored. With `destroy` it is gone for
/// good, and Azure asks the user for a permission that most people do not have.
pub async fn delete_issue(org: &Org, project: &str, id: i32, destroy: bool) -> AppResult<()> {
    let path = delete_path(project, id, destroy, API_VERSION);
    let answer: Value = azure::request(Method::DELETE, &org.url, &org.token, &path, None).await?;
    drop(answer);
    Ok(())
}

/// Take a work item out of the recycle bin. The restore is done once Azure answers, so a read of the
/// item after it cannot turn a restore that worked into an error.
pub async fn restore_issue(org: &Org, project: &str, id: i32) -> AppResult<()> {
    let path = recycle_bin_path(project, Some(id), API_VERSION);
    send(org, Method::PATCH, &path, &restore_body()).await?;
    Ok(())
}

/// Delete a work item of the recycle bin for good. This cannot be undone.
pub async fn destroy_deleted(org: &Org, project: &str, id: i32) -> AppResult<()> {
    let path = recycle_bin_path(project, Some(id), API_VERSION);
    let answer: Value = azure::request(Method::DELETE, &org.url, &org.token, &path, None).await?;
    drop(answer);
    Ok(())
}

/// The most projects that are read one by one when no project is named.
const PROJECT_CAP: usize = 25;

/// What `read` answers for a project, or for the first projects of the organisation together. With
/// one project named, its failure is the answer. Among many, one that cannot be read is left out,
/// as one without the permission is no failure of the others.
async fn of_projects<T, F>(org: &Org, project: Option<&str>, read: impl Fn(String) -> F) -> AppResult<Vec<T>>
where
    F: Future<Output = AppResult<Vec<T>>>,
{
    if let Some(project) = project.filter(|project| !project.is_empty()) {
        return read(project.to_owned()).await;
    }
    let path = format!("_apis/projects?$top=200&api-version={API_VERSION}");
    let projects = names_of(&get(org, &path).await?, "name");
    let loaded = join_all(projects.into_iter().take(PROJECT_CAP).map(read)).await;
    Ok(loaded.into_iter().flatten().flatten().collect())
}

/// The deleted work items of a project, or of the first projects of the organisation.
pub async fn list_deleted(org: &Org, project: Option<&str>) -> AppResult<Vec<DeletedIssue>> {
    let mut deleted =
        of_projects(org, project, |project| async move { deleted_of_project(org, &project).await }).await?;
    deleted.sort_by(|a, b| b.deleted_at.cmp(&a.deleted_at));
    Ok(deleted)
}

async fn deleted_of_project(org: &Org, project: &str) -> AppResult<Vec<DeletedIssue>> {
    let listed = get(org, &recycle_bin_path(project, None, API_VERSION)).await?;
    // The list may name the items only by id. The details come from a second read.
    let direct = deleted_from(org.instance_id, project, &listed);
    let ids: Vec<i32> = crate::providers::azure_boards_model::pull_work_item_ids(&listed);
    if ids.is_empty() || direct.len() == ids.len() {
        return Ok(direct);
    }
    let mut deleted = Vec::new();
    for chunk in ids.chunks(BATCH_SIZE) {
        let answer = get(org, &recycle_bin_details_path(project, chunk, API_VERSION)).await?;
        deleted.extend(deleted_from(org.instance_id, project, &answer));
    }
    Ok(deleted)
}

pub async fn update_issue(org: &Org, id: i32, patch: &IssuePatch) -> AppResult<IssueDetail> {
    // Only an edit that depends on the work item as it is now reads it first.
    let current = if patch_needs_item(patch) {
        let path = format!("_apis/wit/workitems/{id}?$expand=relations&api-version={API_VERSION}");
        Some(get(org, &path).await?)
    } else {
        None
    };
    let mut patch = patch.clone();
    if let Field::Set(person) = &patch.assignee_id
        && is_identity_id(person) {
            let project = project_of(org, id).await?;
            patch.assignee_id = Field::Set(resolved_assignee(org, &project, person).await);
        }
    let ops = patch_operations(&patch, &org.url, current.as_ref());
    if !ops.is_empty() {
        let path = format!("_apis/wit/workitems/{id}?api-version={API_VERSION}");
        send_patch(org, Method::PATCH, &path, &ops).await?;
    }
    get_issue(org, id).await
}

/// How many work items change kind at the same time.
const KIND_CHANGE_PARALLEL: usize = 5;

/// Change the kind of many work items. Each one is its own edit, so one that Azure refuses is
/// reported and the others still change.
pub async fn change_kinds(org: &Org, ids: &[i32], kind: &str) -> KindChangeResult {
    let patch = IssuePatch { kind: Some(kind.to_owned()), ..Default::default() };
    let mut answers = Vec::with_capacity(ids.len());
    for chunk in ids.chunks(KIND_CHANGE_PARALLEL) {
        let done = join_all(chunk.iter().map(|id| update_issue(org, *id, &patch))).await;
        answers.extend(
            chunk.iter().copied().zip(done.into_iter().map(|answer| answer.map_err(|error| error.to_string()))),
        );
    }
    kind_change_result(answers)
}

/// The text Azure takes for an assignee given as an identity id: the sign-in name of the person,
/// found among the people of the project's teams.
async fn resolved_assignee(org: &Org, project: &str, raw: &str) -> String {
    let teams = project_teams(org, project).await;
    let people = project_people(org, project, &teams).await;
    assignee_value(raw, &people)
}

/// The project of a work item. The comments route needs it in the path.
async fn project_of(org: &Org, id: i32) -> AppResult<String> {
    let path = format!("_apis/wit/workitems/{id}?fields=System.TeamProject&api-version={API_VERSION}");
    let item = get(org, &path).await?;
    item["fields"]["System.TeamProject"]
        .as_str()
        .map(str::to_owned)
        .ok_or_else(|| AppError::NotFound(format!("work item {id}")))
}

pub async fn add_comment(org: &Org, id: i32, body: &str) -> AppResult<IssueComment> {
    let project = project_of(org, id).await?;
    let path = format!(
        "{}/_apis/wit/workItems/{id}/comments?api-version={COMMENTS_VERSION}",
        percent_encode(&project)
    );
    let html = crate::providers::azure_markup::markdown_to_html(body);
    let answer = send(org, Method::POST, &path, &json!({ "text": html })).await?;
    comment_from(&answer).ok_or_else(unreadable_comment)
}

fn unreadable_comment() -> AppError {
    AppError::Network("Azure DevOps sent a comment Kensa could not read.".to_owned())
}

/// Change the text of a comment. Azure lets only its author do this. A comment that is kept as
/// Markdown stays Markdown, so it is read first.
pub async fn edit_comment(org: &Org, id: i32, comment_id: &str, body: &str) -> AppResult<IssueComment> {
    let project = project_of(org, id).await?;
    let path = format!(
        "{}/_apis/wit/workItems/{id}/comments/{}?api-version={COMMENTS_VERSION}",
        percent_encode(&project),
        percent_encode(comment_id)
    );
    let current = get(org, &path).await?;
    let answer = if is_markdown_comment(&current) {
        send(org, Method::PATCH, &format!("{path}&format=markdown"), &json!({ "text": body })).await?
    } else {
        let html = crate::providers::azure_markup::markdown_to_html(body);
        send(org, Method::PATCH, &path, &json!({ "text": html })).await?
    };
    comment_from(&answer).ok_or_else(unreadable_comment)
}

/// Delete a comment. Azure keeps it as a deleted entry, which `comments_of` leaves out.
pub async fn delete_comment(org: &Org, id: i32, comment_id: &str) -> AppResult<()> {
    let project = project_of(org, id).await?;
    let path = format!(
        "{}/_apis/wit/workItems/{id}/comments/{}?api-version={COMMENTS_VERSION}",
        percent_encode(&project),
        percent_encode(comment_id)
    );
    let answer: Value = azure::request(Method::DELETE, &org.url, &org.token, &path, None).await?;
    drop(answer);
    Ok(())
}

/// Upload a file to the organisation's attachment store and give the markdown that shows it. With
/// an issue id the file is attached to the issue too, so it also shows in its attachments. Without
/// one, as when the issue is still being written, only the address is used.
pub async fn upload_attachment(
    org: &Org,
    file_name: &str,
    payload: crate::providers::uploads::Payload,
    issue_id: Option<i32>,
) -> AppResult<UploadedFile> {
    // The work item limit is 130 MB. The host has the last word.
    if payload.len() > crate::providers::uploads::AZURE_LIMIT {
        return Err(AppError::InvalidInput("That file is too big. Azure DevOps takes files up to 130 MB.".to_owned()));
    }
    let path = format!(
        "_apis/wit/attachments?fileName={}&api-version={API_VERSION}",
        percent_encode(file_name)
    );
    let url = format!("{}/{path}", org.url);
    let response = http::client()?
        .post(&url)
        .basic_auth("", Some(&org.token))
        .header("Content-Type", "application/octet-stream")
        .header("Content-Length", payload.len().to_string())
        .body(payload.body())
        .send()
        .await
        .map_err(|_| AppError::Network("Could not reach Azure DevOps. Check your network.".to_owned()))?;
    let status = response.status();
    let answer: Value = response.json().await.unwrap_or_default();
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(AppError::Unauthorized(
            "Azure DevOps rejected the token. Check that it is current and has the scopes Kensa needs."
                .to_owned(),
        ));
    }
    let address = answer["url"].as_str().filter(|_| status.is_success()).ok_or_else(|| {
        AppError::Network(
            answer["message"].as_str().map_or_else(
                || format!("Azure DevOps answered with {}.", status.as_u16()),
                str::to_owned,
            ),
        )
    })?;
    if let Some(id) = issue_id {
        let relation = json!({
            "op": "add",
            "path": "/relations/-",
            "value": { "rel": "AttachedFile", "url": address, "attributes": { "name": file_name } },
        });
        let patch_path = format!("_apis/wit/workitems/{id}?api-version={API_VERSION}");
        send_patch(org, Method::PATCH, &patch_path, &[relation]).await?;
    }
    Ok(UploadedFile {
        alt: file_name.to_owned(),
        url: address.to_owned(),
        markdown: attachment_markdown(file_name, address),
    })
}

pub async fn create_issue(org: &Org, issue: &NewIssue) -> AppResult<Issue> {
    if issue.title.trim().is_empty() {
        return Err(AppError::InvalidInput("Give the issue a title.".to_owned()));
    }
    // The type is checked against the project first. A missing project or type would otherwise
    // come back as a bare "not found" from the create call, which says nothing about what to fix.
    let kind = resolve_kind(org, &issue.project, &issue.kind).await?;
    let path = format!(
        "{}/_apis/wit/workitems/${}?api-version={API_VERSION}",
        percent_encode(&issue.project),
        percent_encode(&kind)
    );
    let mut issue = issue.clone();
    if let Some(person) = issue.assignee_id.as_deref().filter(|person| is_identity_id(person)) {
        issue.assignee_id = Some(resolved_assignee(org, &issue.project, person).await);
    }
    // A new item starts in the first state of its type. Asking for another one in the same call is
    // refused by many processes, so it is set afterwards and a refusal only leaves the default.
    let wanted_state = issue.state.take().filter(|state| !state.is_empty());
    let fields = type_fields(org, &issue.project, &kind).await;
    let ops = create_operations(&issue, &org.url, description_field(&fields));
    let item = send_patch(org, Method::POST, &path, &ops).await?;
    let id = item["id"].as_i64();
    let current = item["fields"]["System.State"].as_str().unwrap_or_default().to_owned();
    if let (Some(state), Some(id)) = (wanted_state, id)
        && !state.eq_ignore_ascii_case(&current) {
            let patch = IssuePatch { state: Some(state), ..IssuePatch::default() };
            if update_issue(org, id as i32, &patch).await.is_ok() {
                return fetched_issue(org, id as i32).await;
            }
        }
    issues_from_items(org, &[item])
        .await
        .into_iter()
        .next()
        .ok_or_else(|| AppError::Network("Azure DevOps sent a work item Kensa could not read.".to_owned()))
}

/// The work item type to create, matched to the ones the project has. A type the project does not
/// have is named in the error together with the ones it does.
async fn resolve_kind(org: &Org, project: &str, kind: &str) -> AppResult<String> {
    let path = format!("{}/_apis/wit/workitemtypes?api-version={API_VERSION}", percent_encode(project));
    let answer = match get(org, &path).await {
        Ok(answer) => answer,
        Err(AppError::NotFound(_)) => {
            return Err(AppError::InvalidInput(format!(
                "Azure DevOps has no project named \"{project}\" that this token can see. Pick another project."
            )));
        }
        Err(error) => return Err(error),
    };
    let kinds = names_of(&answer, "name");
    if let Some(found) = kinds.iter().find(|name| name.eq_ignore_ascii_case(kind)) {
        return Ok(found.clone());
    }
    if kind.is_empty()
        && let Some(first) = kinds.first() {
            return Ok(first.clone());
        }
    Err(AppError::InvalidInput(format!(
        "{project} has no work item type \"{kind}\". It has: {}.",
        kinds.join(", ")
    )))
}

/// One work item as an issue row, read again after a change.
async fn fetched_issue(org: &Org, id: i32) -> AppResult<Issue> {
    let detail = get_issue(org, id).await?;
    Ok(detail.issue)
}

fn names_of(answer: &Value, field: &str) -> Vec<String> {
    answer["value"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|entry| !entry["isDisabled"].as_bool().unwrap_or(false))
        .filter_map(|entry| entry[field].as_str().map(str::to_owned))
        .collect()
}

/// Every team of the project. The list pages, and a project with many teams has more than one page.
async fn project_teams(org: &Org, project: &str) -> Vec<(String, String)> {
    let path = format!("_apis/projects/{}/teams", percent_encode(project));
    azure_people::all_pages(org, &path, azure_people::TEAM_PAGE)
        .await
        .into_iter()
        .filter_map(|team| Some((team["id"].as_str()?.to_owned(), team["name"].as_str()?.to_owned())))
        .collect()
}

/// The most teams whose members are read, so a very large project still answers.
const MAX_TEAMS: usize = 60;

/// People on the teams of the project, once each, every page of every team. The roster is cached,
/// and a token that cannot read teams gives an empty list that is not kept. People who are on no
/// team are found by the organisation search in `azure_people` instead.
async fn project_people(org: &Org, project: &str, teams: &[(String, String)]) -> Vec<IssuePerson> {
    azure_people::roster_cached(org, project, async {
        let lists = join_all(teams.iter().take(MAX_TEAMS).map(|(team_id, _)| {
            let path = format!("_apis/projects/{}/teams/{team_id}/members", percent_encode(project));
            async move { azure_people::all_pages(org, &path, azure_people::MEMBER_PAGE).await }
        }))
        .await;
        let mut seen = HashSet::new();
        let mut people: Vec<IssuePerson> = lists
            .into_iter()
            .flatten()
            .filter(|member| !member["identity"]["isContainer"].as_bool().unwrap_or(false))
            .filter_map(|member| person_from(&member["identity"]))
            .filter(|person| seen.insert(person.id.to_lowercase()))
            .collect();
        people.sort_by_key(|person| azure_people::fold(&person.name));
        people
    })
    .await
}

/// The people of a project's teams, for a pull request reviewer picker.
pub async fn project_members(org: &Org, project: &str) -> Vec<IssuePerson> {
    if let Some(people) = azure_people::cached_roster(&org.url, project) {
        return people;
    }
    let teams = project_teams(org, project).await;
    project_people(org, project, &teams).await
}

async fn project_labels(org: &Org, project: &str) -> Vec<IssueLabel> {
    let path = format!("{}/_apis/wit/tags?api-version={API_VERSION}", percent_encode(project));
    let answer = get(org, &path).await.unwrap_or_default();
    names_of(&answer, "name").into_iter().map(|name| IssueLabel { name, color: None }).collect()
}

/// The iterations of the project's default team, which is the one named after the project when
/// there is one, else the first team.
async fn project_iterations(org: &Org, project: &str, teams: &[(String, String)]) -> Vec<String> {
    let default_name = format!("{project} Team").to_lowercase();
    let Some((team_id, _)) =
        teams.iter().find(|(_, name)| name.to_lowercase() == default_name).or_else(|| teams.first())
    else {
        return Vec::new();
    };
    let path = format!(
        "{}/{team_id}/_apis/work/teamsettings/iterations?api-version={API_VERSION}",
        percent_encode(project)
    );
    let answer = get(org, &path).await.unwrap_or_default();
    answer["value"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|iteration| iteration["path"].as_str().map(str::to_owned))
        .collect()
}

pub async fn list_options(org: &Org, project: Option<&str>) -> AppResult<IssueOptions> {
    let projects_path = format!("_apis/projects?$top=200&api-version={API_VERSION}");
    let mut projects = names_of(&get(org, &projects_path).await?, "name");
    projects.sort_by_key(|name| name.to_lowercase());
    let mut options = IssueOptions {
        projects,
        kinds: Vec::new(),
        states_by_kind: Vec::new(),
        people: Vec::new(),
        labels: Vec::new(),
        iterations: Vec::new(),
    };
    let Some(project) = project.filter(|project| !project.is_empty()) else {
        return Ok(options);
    };
    let kinds_path = format!("{}/_apis/wit/workitemtypes?api-version={API_VERSION}", percent_encode(project));
    options.kinds = names_of(&get(org, &kinds_path).await?, "name");
    let teams = project_teams(org, project).await;
    let (states, people, labels, iterations) = tokio::join!(
        join_all(options.kinds.iter().map(|kind| type_states(org, project, kind))),
        project_people(org, project, &teams),
        project_labels(org, project),
        project_iterations(org, project, &teams),
    );
    // A kind whose states could not be read is left out, so a picker never offers a guess.
    options.states_by_kind = options
        .kinds
        .iter()
        .zip(states)
        .filter(|(_, states)| !states.is_empty())
        .map(|(kind, states)| KindStates { kind: kind.clone(), states })
        .collect();
    options.people = people;
    options.labels = labels;
    options.iterations = iterations;
    Ok(options)
}

/// Move a work item to the done state of its type. A work item that is already finished stays as
/// it is. Answers whether the state changed.
pub async fn finish_work_item(org: &Org, id: i32) -> AppResult<bool> {
    let fields = "System.TeamProject,System.WorkItemType,System.State";
    let path = format!("_apis/wit/workitems/{id}?fields={fields}&api-version={API_VERSION}");
    let item = get(org, &path).await?;
    let field = |name: &str| item["fields"][name].as_str().unwrap_or_default();
    let states = type_states(org, field("System.TeamProject"), field("System.WorkItemType")).await;
    if matches!(category_in(&states, field("System.State")), StatusCategory::Done | StatusCategory::Canceled) {
        return Ok(false);
    }
    let Some(done) = done_state(&states) else {
        return Ok(false);
    };
    let patch_path = format!("_apis/wit/workitems/{id}?api-version={API_VERSION}");
    send_patch(org, Method::PATCH, &patch_path, &[state_operation(done)]).await?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn state_cache_keys_ignore_case() {
        assert_eq!(states_key("o", "Shop", "Bug"), states_key("o", "shop", "bug"));
        assert_ne!(states_key("o", "Shop", "Bug"), states_key("p", "Shop", "Bug"));
    }

    #[test]
    fn closed_names_start_with_the_defaults() {
        let names = closed_names([]);
        assert!(names.iter().any(|name| name == "Closed"));
        assert!(names.iter().any(|name| name == "Removed"));
    }
}
