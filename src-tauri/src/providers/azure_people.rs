//! Finding people on Azure DevOps, for reviewers, assignees and mentions.
//!
//! No single call lists everyone, and each one needs its own token scope. So a search asks, in this
//! order, and merges what comes back by identity id:
//!
//! 1. the team roster of the project (cached, every team, every page; scope Project and Team read),
//! 2. the identity picker of the organisation, which is what the web portal uses for its people
//!    boxes (`POST vssps/_apis/IdentityPicker/Identities`; scope Identity read),
//! 3. the graph users of the organisation, read in full, cached and filtered here, only when the
//!    first two found nobody (`GET vssps/_apis/graph/users`; scope Graph read).
//!
//! A source that the token may not use is not hidden. When nobody was found and a source was
//! refused, the search fails with a message that names the missing scope. Matching is done here, on
//! display name, mail and sign-in name, so a partial name, another word order or a missing accent
//! still finds the person.
//!
//! None of this has been run against a live organisation. It follows the 7.1 REST reference, and the
//! unit tests use bodies in the documented shapes.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use reqwest::Method;
use serde_json::{Value, json};

use crate::error::{AppError, AppResult};
use crate::providers::azure::{self, API_VERSION};
use crate::providers::azure_boards::{Org, get, send};
use crate::providers::gitlab::percent_encode as encode;
use crate::providers::issues::IssuePerson;

/// How long a project's roster is trusted before it is read again.
const ROSTER_TTL: Duration = Duration::from_secs(10 * 60);
/// A roster that found nobody for a search is read again once it is this old.
const ROSTER_RETRY: Duration = Duration::from_secs(60);
/// How long the answer to one identity search is kept.
const SEARCH_TTL: Duration = Duration::from_secs(5 * 60);

/// Rows per page, and the most pages one list is read for.
pub const TEAM_PAGE: usize = 100;
pub const MEMBER_PAGE: usize = 200;
pub const MAX_PAGES: usize = 10;

type Store = Mutex<HashMap<String, (Instant, Vec<IssuePerson>)>>;

static ROSTERS: LazyLock<Store> = LazyLock::new(|| Mutex::new(HashMap::new()));
static SEARCHES: LazyLock<Store> = LazyLock::new(|| Mutex::new(HashMap::new()));
static DIRECTORIES: LazyLock<Mutex<HashMap<String, (Instant, Vec<(IssuePerson, String)>)>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

// ---- matching ----

/// Lower case with the common Latin accents removed, so "Zoë" is found by "zoe" and the other way.
pub fn fold(text: &str) -> String {
    text.chars()
        .flat_map(|c| c.to_lowercase())
        .map(|c| match c {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
            'ç' | 'ć' | 'ĉ' | 'ċ' | 'č' => 'c',
            'ď' | 'đ' => 'd',
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => 'e',
            'ĝ' | 'ğ' | 'ġ' | 'ģ' => 'g',
            'ì' | 'í' | 'î' | 'ï' | 'ī' | 'ĭ' | 'į' | 'ı' => 'i',
            'ñ' | 'ń' | 'ņ' | 'ň' => 'n',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ŏ' | 'ő' => 'o',
            'ŕ' | 'ř' => 'r',
            'ś' | 'ŝ' | 'ş' | 'š' => 's',
            'ţ' | 'ť' => 't',
            'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => 'u',
            'ý' | 'ÿ' => 'y',
            'ź' | 'ż' | 'ž' => 'z',
            other => other,
        })
        .collect()
}

/// The words of a search. A comma, as in "Khurana, Inmeet", is only a separator.
fn words(query: &str) -> Vec<String> {
    fold(query)
        .split(|c: char| c.is_whitespace() || c == ',')
        .filter(|word| !word.is_empty())
        .map(str::to_owned)
        .collect()
}

/// Whether every word of the search is part of the name, the sign-in name or the mail, in any order.
pub fn matches(person: &IssuePerson, mail: &str, query: &str) -> bool {
    let wanted = words(query);
    if wanted.is_empty() {
        return true;
    }
    let haystack = fold(&format!("{} {} {mail}", person.name, person.username));
    wanted.iter().all(|word| haystack.contains(word.as_str()))
}

/// How well a person fits a search, lower is better: a name that starts with it, then a word of the
/// name that starts with it, then anything else that matched.
fn rank(person: &IssuePerson, query: &str) -> u8 {
    let name = fold(&person.name);
    let needle = fold(query.trim());
    if needle.is_empty() || name.starts_with(&needle) {
        0
    } else if name.split_whitespace().any(|word| word.starts_with(&needle)) {
        1
    } else if words(query).iter().all(|word| name.split_whitespace().any(|part| part.starts_with(word.as_str()))) {
        2
    } else {
        3
    }
}

/// The people found by several sources, once each (by id, else by sign-in name), the first source's
/// entry winning. Rows with no name are dropped.
pub fn merge(lists: Vec<Vec<IssuePerson>>) -> Vec<IssuePerson> {
    let mut seen = std::collections::HashSet::new();
    let mut merged = Vec::new();
    for person in lists.into_iter().flatten() {
        let key = if person.id.is_empty() { person.username.to_lowercase() } else { person.id.to_lowercase() };
        if person.name.trim().is_empty() || !seen.insert(key) {
            continue;
        }
        merged.push(person);
    }
    merged
}

fn order(people: &mut [IssuePerson], query: &str) {
    people.sort_by(|a, b| rank(a, query).cmp(&rank(b, query)).then_with(|| fold(&a.name).cmp(&fold(&b.name))));
}

/// Filter by the search and put the best matches first, ties by name.
pub fn filter_ranked(people: Vec<IssuePerson>, query: &str, limit: usize) -> Vec<IssuePerson> {
    let mut hits: Vec<IssuePerson> = people.into_iter().filter(|person| matches(person, "", query)).collect();
    order(&mut hits, query);
    hits.truncate(limit);
    hits
}

// ---- reading answers ----

/// The version the identity picker and the graph still ask for.
const PREVIEW: &str = "7.1-preview.1";

/// A person from one entry of the identity picker's answer, with the mail. The picker gives the
/// identity id of the organisation in `localId`; `entityId` is the directory's own id, used only
/// when there is nothing else. Groups and disabled accounts are not people.
pub fn picker_person(entry: &Value) -> Option<(IssuePerson, String)> {
    let kind = entry["entityType"].as_str().unwrap_or("User");
    if !kind.eq_ignore_ascii_case("user") || !entry["active"].as_bool().unwrap_or(true) {
        return None;
    }
    let text = |name: &str| entry[name].as_str().unwrap_or_default().trim().to_owned();
    let id = [text("localId"), text("entityId")].into_iter().find(|id| !id.is_empty())?;
    let mail = text("mail");
    let username = [text("signInAddress"), mail.clone(), text("samAccountName")]
        .into_iter()
        .find(|name| !name.is_empty())
        .unwrap_or_default();
    let name = [text("displayName"), username.clone()].into_iter().find(|name| !name.is_empty())?;
    Some((IssuePerson { id, name, username, avatar_url: None }, mail))
}

/// The people of the identity picker's answer, `results[].identities[]`.
pub fn picker_from(answer: &Value) -> Vec<(IssuePerson, String)> {
    answer["results"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|result| result["identities"].as_array().into_iter().flatten())
        .filter_map(picker_person)
        .collect()
}

/// The body of an identity picker search.
pub fn picker_body(query: &str) -> Value {
    json!({
        "query": query.trim(),
        "identityTypes": ["user"],
        "operationScopes": ["ims", "source"],
        "options": { "MinResults": 5, "MaxResults": 40 },
        "properties": ["DisplayName", "Mail", "SubjectDescriptor", "SamAccountName", "SignInAddress", "Active"]
    })
}

/// A person from one entry of the graph users answer. The graph names a user by `descriptor`, not by
/// the identity id that a reviewer needs, so the id is the descriptor until it is looked up.
pub fn graph_person(entry: &Value) -> Option<(IssuePerson, String)> {
    if entry["subjectKind"].as_str().is_some_and(|kind| kind != "user") {
        return None;
    }
    let text = |name: &str| entry[name].as_str().unwrap_or_default().trim().to_owned();
    let descriptor = text("descriptor");
    let mail = text("mailAddress");
    let username = if text("principalName").is_empty() { mail.clone() } else { text("principalName") };
    let name = [text("displayName"), username.clone()].into_iter().find(|name| !name.is_empty())?;
    (!descriptor.is_empty()).then(|| (IssuePerson { id: descriptor, name, username, avatar_url: None }, mail))
}

pub fn graph_from(answer: &Value) -> Vec<(IssuePerson, String)> {
    answer["value"].as_array().into_iter().flatten().filter_map(graph_person).collect()
}

/// The identity id for each descriptor, from `GET _apis/identities?subjectDescriptors=`.
pub fn ids_by_descriptor(answer: &Value) -> HashMap<String, String> {
    answer["value"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|entry| {
            let descriptor = entry["subjectDescriptor"].as_str()?;
            let id = entry["id"].as_str().filter(|id| !id.is_empty())?;
            Some((descriptor.to_lowercase(), id.to_owned()))
        })
        .collect()
}

/// The identity service lives on `vssps.dev.azure.com`. Other address forms (an older
/// `visualstudio.com` organisation or a server) have no such host, so they use the team roster only.
pub fn vssps_url(org_url: &str) -> Option<String> {
    let rest = org_url.trim_end_matches('/').strip_prefix("https://dev.azure.com/")?;
    (!rest.is_empty() && !rest.contains('/')).then(|| format!("https://vssps.dev.azure.com/{rest}"))
}

pub const PICKER_PATH: &str = "_apis/IdentityPicker/Identities?api-version=7.1-preview.1";

pub fn graph_path(continuation: Option<&str>) -> String {
    match continuation {
        Some(token) => format!("_apis/graph/users?continuationToken={}&api-version={PREVIEW}", encode(token)),
        None => format!("_apis/graph/users?api-version={PREVIEW}"),
    }
}

pub fn descriptors_path(descriptors: &[String]) -> String {
    format!("_apis/identities?subjectDescriptors={}&api-version={API_VERSION}", descriptors.join(","))
}

// ---- what a token may not do ----

/// A source of people that the token was refused.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Scope {
    Identity,
    Graph,
}

impl Scope {
    pub fn label(self) -> &'static str {
        match self {
            Scope::Identity => "Identity (Read)",
            Scope::Graph => "Graph (Read)",
        }
    }
}

/// The error for a search that found nobody because a source was refused. It names the scopes and
/// where to add them.
pub fn refusal(scopes: &[Scope]) -> AppError {
    let names: Vec<&str> = scopes.iter().map(|scope| scope.label()).collect();
    AppError::Unauthorized(format!(
        "Azure DevOps would not search people: the token is missing the scope {}. Open Settings, Connections, edit the Azure DevOps account and give the token {}, then search again.",
        names.join(" and "),
        if names.len() == 1 { "that scope" } else { "those scopes" }
    ))
}

/// The path of one page of a list, `$top` rows after `$skip`.
pub fn page_path(path: &str, top: usize, skip: usize) -> String {
    let joiner = if path.contains('?') { '&' } else { '?' };
    format!("{path}{joiner}$top={top}&$skip={skip}&api-version={API_VERSION}")
}

/// Every row of a list that pages with `$top` and `$skip`, up to `MAX_PAGES` pages.
pub async fn all_pages(org: &Org, path: &str, top: usize) -> Vec<Value> {
    let mut rows = Vec::new();
    for page in 0..MAX_PAGES {
        let Ok(answer) = get(org, &page_path(path, top, page * top)).await else {
            break;
        };
        let items = answer["value"].as_array().cloned().unwrap_or_default();
        let full = items.len() >= top;
        rows.extend(items);
        if !full {
            break;
        }
    }
    rows
}

// ---- cache ----

fn cache_key(org_url: &str, part: &str) -> String {
    format!("{}\n{}", org_url.to_lowercase(), part.to_lowercase())
}

fn cached(store: &Store, key: &str, ttl: Duration) -> Option<(Duration, Vec<IssuePerson>)> {
    let guard = store.lock().ok()?;
    let (at, people) = guard.get(key)?;
    (at.elapsed() < ttl).then(|| (at.elapsed(), people.clone()))
}

fn keep(store: &Store, key: String, people: &[IssuePerson]) {
    if let Ok(mut guard) = store.lock() {
        guard.insert(key, (Instant::now(), people.to_vec()));
    }
}

/// The roster of a project, from the cache while it is fresh. An empty answer is not kept, since it
/// is more likely a token that could not read teams than a project nobody works on.
pub async fn roster_cached(org: &Org, project: &str, fetch: impl std::future::Future<Output = Vec<IssuePerson>>) -> Vec<IssuePerson> {
    let key = cache_key(&org.url, project);
    if let Some((_, people)) = cached(&ROSTERS, &key, ROSTER_TTL) {
        return people;
    }
    let people = fetch.await;
    if !people.is_empty() {
        keep(&ROSTERS, key, &people);
    }
    people
}

/// The cached roster of a project, when it is still fresh.
pub fn cached_roster(org_url: &str, project: &str) -> Option<Vec<IssuePerson>> {
    cached(&ROSTERS, &cache_key(org_url, project), ROSTER_TTL).map(|(_, people)| people)
}

/// Drop a project's roster, so the next lookup reads the teams again.
pub fn forget_roster(org_url: &str, project: &str) {
    if let Ok(mut guard) = ROSTERS.lock() {
        guard.remove(&cache_key(org_url, project));
    }
}

/// The age of a project's cached roster, when it has one.
fn roster_age(org_url: &str, project: &str) -> Option<Duration> {
    cached(&ROSTERS, &cache_key(org_url, project), ROSTER_TTL).map(|(age, _)| age)
}

// ---- search ----

fn vssps(org: &Org) -> Option<Org> {
    Some(Org { instance_id: org.instance_id, url: vssps_url(&org.url)?, token: org.token.clone() })
}

/// What a source answered: people, or the scope it was refused. Any other failure (a network
/// error) is only an empty answer, as the other sources may still find the person.
fn outcome(answer: AppResult<Vec<IssuePerson>>, scope: Scope, refused: &mut Vec<Scope>) -> Vec<IssuePerson> {
    match answer {
        Ok(people) => people,
        Err(AppError::Unauthorized(_)) => {
            refused.push(scope);
            Vec::new()
        }
        Err(_) => Vec::new(),
    }
}

/// People that match a search, by the identity picker. A refusal is an error.
async fn picker_search(org: &Org, query: &str) -> AppResult<Vec<IssuePerson>> {
    let Some(vssps) = vssps(org) else {
        return Ok(Vec::new());
    };
    let key = cache_key(&org.url, &format!("picker:{}", fold(query)));
    if let Some((_, people)) = cached(&SEARCHES, &key, SEARCH_TTL) {
        return Ok(people);
    }
    let answer = send(&vssps, Method::POST, PICKER_PATH, &picker_body(query)).await?;
    let people: Vec<IssuePerson> = picker_from(&answer).into_iter().map(|(person, _)| person).collect();
    keep(&SEARCHES, key, &people);
    Ok(people)
}

/// Every graph user of the organisation, the pages followed, cached. An empty list is not kept.
async fn graph_directory(org: &Org) -> AppResult<Vec<(IssuePerson, String)>> {
    let Some(vssps) = vssps(org) else {
        return Ok(Vec::new());
    };
    let key = cache_key(&org.url, "graph");
    if let Ok(guard) = DIRECTORIES.lock()
        && let Some((at, users)) = guard.get(&key)
        && at.elapsed() < ROSTER_TTL
    {
        return Ok(users.clone());
    }
    let mut users = Vec::new();
    let mut continuation: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let path = graph_path(continuation.as_deref());
        let (bytes, next) =
            azure::send_full(Method::GET, &vssps.url, &vssps.token, &path, None, "application/json", "application/json")
                .await?;
        let answer: Value =
            serde_json::from_slice(&bytes).map_err(|error| AppError::unreadable("Azure DevOps", &path, &error))?;
        users.extend(graph_from(&answer));
        continuation = next;
        if continuation.is_none() {
            break;
        }
    }
    if !users.is_empty()
        && let Ok(mut guard) = DIRECTORIES.lock()
    {
        guard.insert(key, (Instant::now(), users.clone()));
    }
    Ok(users)
}

/// The graph users that match a search, with their identity ids looked up, and how many users the
/// graph listed in all.
async fn graph_search(org: &Org, query: &str, limit: usize) -> AppResult<(Vec<IssuePerson>, usize)> {
    let users = graph_directory(org).await?;
    let total = users.len();
    let mut hits: Vec<IssuePerson> =
        users.into_iter().filter(|(person, mail)| matches(person, mail, query)).map(|(person, _)| person).collect();
    order(&mut hits, query);
    hits.truncate(limit);
    if let (Some(vssps), false) = (vssps(org), hits.is_empty()) {
        let descriptors: Vec<String> = hits.iter().map(|person| person.id.clone()).collect();
        if let Ok(answer) = get(&vssps, &descriptors_path(&descriptors)).await {
            let ids = ids_by_descriptor(&answer);
            for person in &mut hits {
                if let Some(id) = ids.get(&person.id.to_lowercase()) {
                    person.id = id.clone();
                }
            }
        }
    }
    Ok((hits, total))
}

/// People of the organisation that match a search, for the co-author picker.
pub async fn search_organisation(org: &Org, query: &str, limit: usize) -> AppResult<Vec<IssuePerson>> {
    search_sources(org, Vec::new(), query, limit).await
}

/// The organisation sources after the roster: the identity picker, then the graph when the picker
/// and the roster found nobody. Nobody found with a source refused is an error naming the scope.
async fn search_sources(org: &Org, local: Vec<IssuePerson>, query: &str, limit: usize) -> AppResult<Vec<IssuePerson>> {
    let mut refused = Vec::new();
    let mut remote = outcome(picker_search(org, query).await, Scope::Identity, &mut refused);
    // The picker matched on Azure's own rules, so it is only ordered here.
    order(&mut remote, query);
    let mut all = merge(vec![local, remote]);
    if all.is_empty() {
        match graph_search(org, query, limit).await {
            Ok((people, total)) => {
                // A token without the scope can be answered with an empty list, not a refusal.
                if people.is_empty() && total == 0 && vssps_url(&org.url).is_some() && !refused.contains(&Scope::Graph) {
                    refused.push(Scope::Graph);
                }
                all = people;
            }
            Err(AppError::Unauthorized(_)) => refused.push(Scope::Graph),
            Err(_) => {}
        }
    }
    all.truncate(limit);
    if all.is_empty() && !refused.is_empty() {
        return Err(refusal(&refused));
    }
    Ok(all)
}

/// People for a picker or a mention: the project's roster, the identity picker and the graph,
/// matched on name, sign-in name and mail, best first. An empty search lists the roster. When nobody
/// is found because a token scope is missing, the answer is an error that says which.
pub async fn search(org: &Org, project: &str, query: &str, limit: usize) -> AppResult<Vec<IssuePerson>> {
    let query = query.trim();
    let mut roster = super::azure_boards::project_members(org, project).await;
    let mut local = filter_ranked(roster.clone(), query, limit);
    // A roster that is not fresh and found nobody may just be out of date.
    if local.is_empty() && !query.is_empty() && roster_age(&org.url, project).is_some_and(|age| age > ROSTER_RETRY) {
        forget_roster(&org.url, project);
        roster = super::azure_boards::project_members(org, project).await;
        local = filter_ranked(roster, query, limit);
    }
    if query.chars().count() < 2 {
        return Ok(local);
    }
    search_sources(org, local, query, limit).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn person(id: &str, name: &str, username: &str) -> IssuePerson {
        IssuePerson { id: id.to_owned(), name: name.to_owned(), username: username.to_owned(), avatar_url: None }
    }

    // The shape of Identity Picker - Identities, as the web portal's people boxes read it.
    fn picker() -> Value {
        json!({
            "results": [{
                "queryToken": "inmeet",
                "identities": [
                    {
                        "entityType": "User",
                        "entityId": "aad-object-id-0001",
                        "localId": "6a8d8c60-9d9e-4f43-8a6e-0f4f1c1d2e01",
                        "displayName": "Inmeet Khurana",
                        "mail": "Inmeet.Khurana@contoso.com",
                        "signInAddress": "inmeet.khurana@contoso.com",
                        "samAccountName": "ikhurana",
                        "subjectDescriptor": "aad.OTk",
                        "originDirectory": "aad",
                        "active": true
                    },
                    {
                        "entityType": "Group",
                        "localId": "11111111-2222-3333-4444-555555555555",
                        "displayName": "Project Valid Users"
                    },
                    {
                        "entityType": "User",
                        "localId": "99999999-2222-3333-4444-555555555555",
                        "displayName": "Gone Person",
                        "active": false
                    },
                    { "entityType": "User", "entityId": "aad-object-id-0002", "displayName": "Directory Only", "mail": "d.only@contoso.com" }
                ]
            }]
        })
    }

    // The shape of Graph - List users (7.1-preview.1).
    fn graph() -> Value {
        json!({
            "count": 3,
            "value": [
                {
                    "subjectKind": "user",
                    "displayName": "Inmeet Khurana",
                    "mailAddress": "Inmeet.Khurana@contoso.com",
                    "principalName": "inmeet.khurana@contoso.com",
                    "descriptor": "aad.OTk",
                    "origin": "aad",
                    "originId": "aad-object-id-0001"
                },
                { "subjectKind": "group", "displayName": "A Group", "descriptor": "vssgp.xx" },
                { "subjectKind": "user", "displayName": "", "mailAddress": "", "principalName": "", "descriptor": "aad.empty" }
            ]
        })
    }

    #[test]
    fn reads_the_identity_picker_and_drops_groups_and_disabled_accounts() {
        let found = picker_from(&picker());
        assert_eq!(found.len(), 2);
        let (first, mail) = &found[0];
        assert_eq!(first.id, "6a8d8c60-9d9e-4f43-8a6e-0f4f1c1d2e01");
        assert_eq!(first.name, "Inmeet Khurana");
        assert_eq!(first.username, "inmeet.khurana@contoso.com");
        assert_eq!(mail, "Inmeet.Khurana@contoso.com");
        // With no local id the directory id is used, and the mail stands in for the sign-in name.
        assert_eq!(found[1].0.id, "aad-object-id-0002");
        assert_eq!(found[1].0.username, "d.only@contoso.com");
    }

    #[test]
    fn an_empty_or_unexpected_picker_answer_gives_nobody() {
        assert!(picker_from(&json!({ "results": [{ "queryToken": "x", "identities": [] }] })).is_empty());
        assert!(picker_from(&json!({ "results": [] })).is_empty());
        assert!(picker_from(&json!({})).is_empty());
    }

    #[test]
    fn the_picker_body_asks_for_users_in_both_scopes() {
        let body = picker_body("  inmeet ");
        assert_eq!(body["query"], "inmeet");
        assert_eq!(body["identityTypes"], json!(["user"]));
        assert_eq!(body["operationScopes"], json!(["ims", "source"]));
        assert!(body["options"]["MaxResults"].as_u64().unwrap() >= 20);
    }

    #[test]
    fn reads_graph_users_and_drops_groups_and_unnamed_rows() {
        let found = graph_from(&graph());
        assert_eq!(found.len(), 1);
        let (who, mail) = &found[0];
        assert_eq!(who.id, "aad.OTk");
        assert_eq!(who.username, "inmeet.khurana@contoso.com");
        assert_eq!(mail, "Inmeet.Khurana@contoso.com");
        assert!(matches(who, mail, "inmeet"));
    }

    #[test]
    fn maps_descriptors_to_identity_ids() {
        // Identities - Read Identities, by subject descriptor.
        let answer = json!({ "value": [
            { "id": "6a8d8c60-9d9e-4f43-8a6e-0f4f1c1d2e01", "subjectDescriptor": "aad.OTk" },
            { "id": "", "subjectDescriptor": "aad.none" }
        ]});
        let ids = ids_by_descriptor(&answer);
        assert_eq!(ids.get("aad.otk").map(String::as_str), Some("6a8d8c60-9d9e-4f43-8a6e-0f4f1c1d2e01"));
        assert_eq!(ids.len(), 1);
    }

    #[test]
    fn builds_the_service_addresses() {
        assert_eq!(vssps_url("https://dev.azure.com/contoso").as_deref(), Some("https://vssps.dev.azure.com/contoso"));
        assert_eq!(vssps_url("https://dev.azure.com/contoso/").as_deref(), Some("https://vssps.dev.azure.com/contoso"));
        assert_eq!(vssps_url("https://contoso.visualstudio.com"), None);
        assert_eq!(vssps_url("https://dev.azure.com/contoso/proj"), None);
        assert_eq!(PICKER_PATH, "_apis/IdentityPicker/Identities?api-version=7.1-preview.1");
        assert_eq!(graph_path(None), "_apis/graph/users?api-version=7.1-preview.1");
        assert_eq!(graph_path(Some("a b+c")), "_apis/graph/users?continuationToken=a%20b%2Bc&api-version=7.1-preview.1");
        assert_eq!(
            descriptors_path(&["aad.a".to_owned(), "aad.b".to_owned()]),
            "_apis/identities?subjectDescriptors=aad.a,aad.b&api-version=7.1"
        );
    }

    #[test]
    fn a_refusal_names_the_missing_scope_and_where_to_add_it() {
        let AppError::Unauthorized(text) = refusal(&[Scope::Identity]) else { panic!("not unauthorized") };
        assert!(text.contains("Identity (Read)"));
        assert!(text.contains("Settings, Connections"));
        let AppError::Unauthorized(both) = refusal(&[Scope::Identity, Scope::Graph]) else { panic!("not unauthorized") };
        assert!(both.contains("Identity (Read) and Graph (Read)"));
    }

    #[test]
    fn only_a_refusal_counts_as_a_missing_scope() {
        let mut refused = Vec::new();
        let people = outcome(Err(AppError::Unauthorized("no".to_owned())), Scope::Identity, &mut refused);
        assert!(people.is_empty());
        assert_eq!(refused, vec![Scope::Identity]);
        let people = outcome(Err(AppError::Network("down".to_owned())), Scope::Graph, &mut refused);
        assert!(people.is_empty());
        assert_eq!(refused.len(), 1);
        let people = outcome(Ok(vec![person("1", "A", "a")]), Scope::Graph, &mut refused);
        assert_eq!(people.len(), 1);
    }

    #[test]
    fn matches_partial_names_in_any_order_and_any_case() {
        let who = person("1", "Inmeet Khurana", "inmeet.khurana@contoso.com");
        for query in ["inmeet", "INMEET", "KHUR", "khurana inmeet", "Khurana, Inmeet", "inm khu", "contoso"] {
            assert!(matches(&who, "", query), "{query}");
        }
        assert!(!matches(&who, "", "inmeet smith"));
    }

    #[test]
    fn matches_without_accents_both_ways() {
        let who = person("1", "Zoë Müller", "zoe.mueller@contoso.com");
        assert!(matches(&who, "", "zoe muller"));
        assert!(matches(&who, "", "ZOË"));
        let plain = person("2", "Zoe Muller", "z@contoso.com");
        assert!(matches(&plain, "", "zoë müller"));
    }

    #[test]
    fn matches_the_mail_when_the_sign_in_name_differs() {
        let who = person("1", "Inmeet Khurana", "ikhurana_contoso.com#EXT#@tenant.onmicrosoft.com");
        assert!(!matches(&who, "", "inmeet.k@"));
        assert!(matches(&who, "inmeet.k@contoso.com", "inmeet.k@"));
    }

    #[test]
    fn ranks_name_starts_before_other_matches() {
        let people = vec![
            person("1", "Anna Khurana-Smith", "anna@x.com"),
            person("2", "Khurana Inmeet", "k@x.com"),
            person("3", "Inmeet Khurana", "i@x.com"),
        ];
        let found = filter_ranked(people, "khurana", 10);
        assert_eq!(found[0].id, "2");
        assert_eq!(found.len(), 3);
        assert_eq!(filter_ranked(vec![person("1", "A B", "a")], "", 10).len(), 1);
    }

    #[test]
    fn merges_by_id_then_sign_in_name_and_keeps_the_first() {
        let first = vec![person("AAA", "From Team", "a@x.com")];
        let second = vec![person("aaa", "From Search", "a@x.com"), person("", "No Id", "n@x.com"), person("", "No Id Again", "N@x.com")];
        let merged = merge(vec![first, second]);
        assert_eq!(merged.len(), 2);
        assert_eq!(merged[0].name, "From Team");
        assert_eq!(merged[1].name, "No Id");
    }

    #[test]
    fn pages_with_top_and_skip() {
        assert_eq!(page_path("_apis/projects/p/teams", 100, 200), "_apis/projects/p/teams?$top=100&$skip=200&api-version=7.1");
        assert_eq!(page_path("a?x=1", 5, 0), "a?x=1&$top=5&$skip=0&api-version=7.1");
    }

    #[test]
    fn reads_team_members_in_the_documented_shape() {
        // Teams - Get Team Members With Extended Properties: value[].identity.
        let answer = json!({
            "value": [
                { "identity": { "id": "6a8d8c60-9d9e-4f43-8a6e-0f4f1c1d2e01", "displayName": "Inmeet Khurana", "uniqueName": "inmeet.khurana@contoso.com", "isContainer": false } },
                { "identity": { "id": "22222222-2222-3333-4444-555555555555", "displayName": "Some Group", "uniqueName": "vstfs:///x", "isContainer": true } }
            ],
            "count": 2
        });
        let people: Vec<IssuePerson> = answer["value"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|member| !member["identity"]["isContainer"].as_bool().unwrap_or(false))
            .filter_map(|member| crate::providers::azure_boards_model::person_from(&member["identity"]))
            .collect();
        assert_eq!(people.len(), 1);
        assert!(matches(&people[0], "", "khurana"));
    }
}
