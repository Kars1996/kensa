//! Finding people on Azure DevOps, for reviewers, assignees and mentions.
//!
//! No single call lists everyone. A project's team members only cover people who joined one of its
//! teams, and a person added through an Entra group, or to the organisation without a team, is
//! missing from them. So the lookup combines two sources: the team roster of the project (cached,
//! paged over every team) and the identity search of the organisation, which finds anyone with an
//! account. Matching is done here, on the display name, the sign-in name and the mail, so that a
//! partial name, another word order or a missing accent still finds the person.
//!
//! None of this has been run against a live organisation. It follows the 7.1 REST reference.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use serde_json::Value;

use crate::providers::azure::API_VERSION;
use crate::providers::azure_boards::{Org, get};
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

static ROSTERS: LazyLock<Mutex<HashMap<String, (Instant, Vec<IssuePerson>)>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static SEARCHES: LazyLock<Mutex<HashMap<String, (Instant, Vec<IssuePerson>)>>> =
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

/// Filter by the search and put the best matches first, ties by name.
pub fn filter_ranked(people: Vec<IssuePerson>, query: &str, limit: usize) -> Vec<IssuePerson> {
    let mut hits: Vec<IssuePerson> =
        people.into_iter().filter(|person| matches(person, "", query)).collect();
    hits.sort_by(|a, b| rank(a, query).cmp(&rank(b, query)).then_with(|| fold(&a.name).cmp(&fold(&b.name))));
    hits.truncate(limit);
    hits
}

// ---- reading answers ----

/// A person from one entry of the identities answer (`GET _apis/identities`). The entry has the
/// display name in `providerDisplayName`, the sign-in name in `properties.Account` and the mail in
/// `properties.Mail`. Groups and disabled accounts are not people.
pub fn identity_person(entry: &Value) -> Option<(IssuePerson, String)> {
    if entry["isContainer"].as_bool().unwrap_or(false) || !entry["isActive"].as_bool().unwrap_or(true) {
        return None;
    }
    let id = entry["id"].as_str().filter(|id| !id.is_empty())?;
    let property = |name: &str| entry["properties"][name]["$value"].as_str().unwrap_or_default().trim().to_owned();
    let mail = property("Mail");
    let account = property("Account");
    let name = [entry["customDisplayName"].as_str(), entry["providerDisplayName"].as_str()]
        .into_iter()
        .flatten()
        .map(str::trim)
        .find(|name| !name.is_empty())?
        .to_owned();
    let username = if account.is_empty() { mail.clone() } else { account };
    Some((IssuePerson { id: id.to_owned(), name, username, avatar_url: None }, mail))
}

pub fn identities_from(answer: &Value) -> Vec<(IssuePerson, String)> {
    answer["value"].as_array().into_iter().flatten().filter_map(identity_person).collect()
}

/// The identity search lives on `vssps.dev.azure.com`. Other address forms (an older
/// `visualstudio.com` organisation or a server) have no such host, so they use the team roster only.
pub fn vssps_url(org_url: &str) -> Option<String> {
    let rest = org_url.trim_end_matches('/').strip_prefix("https://dev.azure.com/")?;
    (!rest.is_empty() && !rest.contains('/')).then(|| format!("https://vssps.dev.azure.com/{rest}"))
}

pub fn identity_search_path(query: &str) -> String {
    format!(
        "_apis/identities?searchFilter=General&filterValue={}&queryMembership=None&api-version={API_VERSION}",
        encode(query.trim())
    )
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

fn cached(
    store: &Mutex<HashMap<String, (Instant, Vec<IssuePerson>)>>,
    key: &str,
    ttl: Duration,
) -> Option<(Duration, Vec<IssuePerson>)> {
    let guard = store.lock().ok()?;
    let (at, people) = guard.get(key)?;
    (at.elapsed() < ttl).then(|| (at.elapsed(), people.clone()))
}

fn keep(store: &Mutex<HashMap<String, (Instant, Vec<IssuePerson>)>>, key: String, people: &[IssuePerson]) {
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

/// People of the organisation that match a search, by the identity picker's own search. A failure
/// (a token without the identity scope, a host with no such service) gives nobody.
pub async fn search_organisation(org: &Org, query: &str) -> Vec<IssuePerson> {
    let query = query.trim();
    let Some(base) = vssps_url(&org.url) else {
        return Vec::new();
    };
    let key = cache_key(&org.url, &fold(query));
    if let Some((_, people)) = cached(&SEARCHES, &key, SEARCH_TTL) {
        return people;
    }
    let vssps = Org { instance_id: org.instance_id, url: base, token: org.token.clone() };
    let Ok(answer) = get(&vssps, &identity_search_path(query)).await else {
        return Vec::new();
    };
    let people: Vec<IssuePerson> = identities_from(&answer).into_iter().map(|(person, _)| person).collect();
    keep(&SEARCHES, key, &people);
    people
}

/// People for a picker or a mention: the project's roster and the organisation's identity search,
/// matched on name, sign-in name and mail, best first. An empty search lists the roster.
pub async fn search(org: &Org, project: &str, query: &str, limit: usize) -> Vec<IssuePerson> {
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
        return local;
    }
    let remote = search_organisation(org, query).await;
    // The remote list was matched by Azure on its own rules, so it is only ordered here.
    let mut remote = merge(vec![remote]);
    remote.sort_by(|a, b| rank(a, query).cmp(&rank(b, query)).then_with(|| fold(&a.name).cmp(&fold(&b.name))));
    let mut all = merge(vec![local, remote]);
    all.truncate(limit);
    all
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn person(id: &str, name: &str, username: &str) -> IssuePerson {
        IssuePerson { id: id.to_owned(), name: name.to_owned(), username: username.to_owned(), avatar_url: None }
    }

    // Built from the 7.1 reference for Identities - Read Identities.
    fn identities() -> Value {
        json!({
            "count": 3,
            "value": [
                {
                    "id": "6a8d8c60-9d9e-4f43-8a6e-0f4f1c1d2e01",
                    "descriptor": "aad.OTk",
                    "subjectDescriptor": "aad.OTk",
                    "providerDisplayName": "Inmeet Khurana",
                    "isActive": true,
                    "isContainer": false,
                    "properties": {
                        "Account": { "$type": "System.String", "$value": "inmeet.khurana@contoso.com" },
                        "Mail": { "$type": "System.String", "$value": "Inmeet.Khurana@contoso.com" }
                    }
                },
                {
                    "id": "11111111-2222-3333-4444-555555555555",
                    "providerDisplayName": "[contoso]\\Project Valid Users",
                    "isActive": true,
                    "isContainer": true
                },
                {
                    "id": "99999999-2222-3333-4444-555555555555",
                    "providerDisplayName": "Gone Person",
                    "isActive": false,
                    "isContainer": false,
                    "properties": { "Account": { "$value": "gone@contoso.com" } }
                }
            ]
        })
    }

    #[test]
    fn reads_identities_and_drops_groups_and_disabled_accounts() {
        let found = identities_from(&identities());
        assert_eq!(found.len(), 1);
        let (person, mail) = &found[0];
        assert_eq!(person.id, "6a8d8c60-9d9e-4f43-8a6e-0f4f1c1d2e01");
        assert_eq!(person.name, "Inmeet Khurana");
        assert_eq!(person.username, "inmeet.khurana@contoso.com");
        assert_eq!(mail, "Inmeet.Khurana@contoso.com");
    }

    #[test]
    fn an_identity_without_an_account_falls_back_to_the_mail() {
        let entry = json!({
            "id": "aaaaaaaa-0000-0000-0000-000000000001",
            "providerDisplayName": "Mail Only",
            "properties": { "Mail": { "$value": "mail.only@contoso.com" } }
        });
        assert_eq!(identity_person(&entry).unwrap().0.username, "mail.only@contoso.com");
    }

    #[test]
    fn a_custom_display_name_wins_over_the_provider_one() {
        let entry = json!({
            "id": "aaaaaaaa-0000-0000-0000-000000000002",
            "providerDisplayName": "J. Doe",
            "customDisplayName": "Jane Doe"
        });
        assert_eq!(identity_person(&entry).unwrap().0.name, "Jane Doe");
    }

    #[test]
    fn matches_partial_names_in_any_order_and_any_case() {
        let who = person("1", "Inmeet Khurana", "inmeet.khurana@contoso.com");
        for query in ["inmeet", "KHUR", "khurana inmeet", "Khurana, Inmeet", "inm khu", "contoso"] {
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
    fn builds_the_identity_search_address() {
        assert_eq!(vssps_url("https://dev.azure.com/contoso").as_deref(), Some("https://vssps.dev.azure.com/contoso"));
        assert_eq!(vssps_url("https://dev.azure.com/contoso/").as_deref(), Some("https://vssps.dev.azure.com/contoso"));
        assert_eq!(vssps_url("https://contoso.visualstudio.com"), None);
        assert_eq!(vssps_url("https://dev.azure.com/contoso/proj"), None);
        let path = identity_search_path(" Inmeet K ");
        assert!(path.starts_with("_apis/identities?searchFilter=General&filterValue=Inmeet%20K&"));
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
