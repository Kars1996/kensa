use serde_json::Value;

use crate::providers::issues::{DEFAULT_PAGE, IssueFilter, IssueScope, MAX_PAGE, SavedQuery};
use crate::util::percent_encode;

fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "''"))
}

fn quote_list(names: &[String]) -> String {
    names.iter().map(|name| quote(name)).collect::<Vec<_>>().join(", ")
}

/// `[Field] IN ('a', 'b')`.
fn in_clause(field: &str, values: &[String]) -> String {
    format!("[{field}] IN ({})", quote_list(values))
}

/// The clauses of the filters that narrow a list on the host: state, assignee, label and priority.
/// Each is an "any of" test, and an empty filter adds nothing.
fn narrowing_clauses(filter: &IssueFilter) -> Vec<String> {
    let mut clauses = Vec::new();
    if !filter.states.is_empty() {
        clauses.push(in_clause("System.State", &filter.states));
    }
    if !filter.assignees.is_empty() {
        let named: Vec<String> = filter.assignees.iter().filter(|name| !name.is_empty()).cloned().collect();
        let mut parts = Vec::new();
        if !named.is_empty() {
            parts.push(in_clause("System.AssignedTo", &named));
        }
        if named.len() < filter.assignees.len() {
            parts.push("[System.AssignedTo] = ''".to_owned());
        }
        clauses.push(format!("({})", parts.join(" OR ")));
    }
    if !filter.labels.is_empty() {
        let parts: Vec<String> =
            filter.labels.iter().map(|label| format!("[System.Tags] CONTAINS {}", quote(label))).collect();
        clauses.push(format!("({})", parts.join(" OR ")));
    }
    if !filter.priorities.is_empty() {
        let mut parts: Vec<String> = Vec::new();
        let set: Vec<String> =
            filter.priorities.iter().filter(|priority| **priority > 0).map(u8::to_string).collect();
        if !set.is_empty() {
            parts.push(format!("[Microsoft.VSTS.Common.Priority] IN ({})", set.join(", ")));
        }
        if filter.priorities.contains(&0) {
            parts.push("[Microsoft.VSTS.Common.Priority] = ''".to_owned());
        }
        clauses.push(format!("({})", parts.join(" OR ")));
    }
    clauses
}

/// The WIQL for a list. `sprint_paths` is only read by the `sprint` scope: `None` asks for
/// `@CurrentIteration`, which Azure answers only when the query runs at team level. `Some` lists
/// iteration paths found from the user's teams, and the query needs no team. `closed_states` are
/// the state names left out when closed issues are off.
pub fn build_wiql(filter: &IssueFilter, closed_states: &[String], sprint_paths: Option<&[String]>) -> String {
    let source = match filter.scope {
        IssueScope::Assigned => "[System.AssignedTo] = @Me".to_owned(),
        IssueScope::Created => "[System.CreatedBy] = @Me".to_owned(),
        IssueScope::Sprint => match sprint_paths {
            None => "[System.IterationPath] = @CurrentIteration".to_owned(),
            Some(paths) => {
                let parts: Vec<String> =
                    paths.iter().map(|path| format!("[System.IterationPath] UNDER {}", quote(path))).collect();
                format!("({})", parts.join(" OR "))
            }
        },
        IssueScope::Recent => "[System.ChangedDate] >= @Today - 14".to_owned(),
        IssueScope::All => "[System.Id] > 0".to_owned(),
    };
    narrowed_wiql(source, filter, closed_states)
}

/// The WIQL that keeps the ids of a saved query which pass the filters of a list.
pub fn narrow_ids_wiql(filter: &IssueFilter, closed_states: &[String], ids: &[i32]) -> String {
    narrowed_wiql(ids_clause(ids), filter, closed_states)
}

fn ids_clause(ids: &[i32]) -> String {
    format!("[System.Id] IN ({})", ids.iter().map(i32::to_string).collect::<Vec<_>>().join(", "))
}

fn narrowed_wiql(source: String, filter: &IssueFilter, closed_states: &[String]) -> String {
    let mut clauses: Vec<String> = Vec::new();
    if let Some(project) = filter.project.as_deref().filter(|project| !project.is_empty()) {
        clauses.push(format!("[System.TeamProject] = {}", quote(project)));
    }
    clauses.push(source);
    if !filter.include_closed && !closed_states.is_empty() {
        clauses.push(format!("[System.State] NOT IN ({})", quote_list(closed_states)));
    }
    clauses.extend(narrowing_clauses(filter));
    if let Some(query) = filter.query.as_deref().map(str::trim).filter(|query| !query.is_empty()) {
        clauses.push(format!("[System.Title] CONTAINS {}", quote(query)));
    }
    format!("SELECT [System.Id] FROM WorkItems WHERE {} ORDER BY [System.ChangedDate] DESC", clauses.join(" AND "))
}

/// How many rows a page holds: what was asked for, between one and the largest page.
pub fn page_size(limit: u32) -> usize {
    (if limit == 0 { DEFAULT_PAGE } else { limit.min(MAX_PAGE) }) as usize
}

/// The ids of one page of a longer list. An offset past the end gives an empty page.
pub fn page_of(ids: &[i32], offset: u32, limit: u32) -> &[i32] {
    let start = (offset as usize).min(ids.len());
    let end = start.saturating_add(page_size(limit)).min(ids.len());
    &ids[start..end]
}

/// The ids in a WIQL answer, each once. A flat query lists work items. A saved query over links
/// lists pairs, and the work item of a row is the target of its pair.
pub fn wiql_ids(answer: &Value) -> Vec<i32> {
    let flat = answer["workItems"].as_array().into_iter().flatten().map(|item| &item["id"]);
    let linked = answer["workItemRelations"].as_array().into_iter().flatten().map(|pair| &pair["target"]["id"]);
    let mut seen = std::collections::HashSet::new();
    flat.chain(linked)
        .filter_map(|id| i32::try_from(id.as_i64()?).ok())
        .filter(|id| seen.insert(*id))
        .collect()
}

/// The saved queries in an answer, and the ids of the folders whose content it leaves out. Azure
/// answers only a few levels of folders at a time.
pub fn saved_queries_from(project: &str, items: &[Value]) -> (Vec<SavedQuery>, Vec<String>) {
    let mut queries = Vec::new();
    let mut unread = Vec::new();
    for item in items {
        let Some(id) = item["id"].as_str() else {
            continue;
        };
        if item["isFolder"].as_bool().unwrap_or(false) {
            match item["children"].as_array() {
                Some(children) => {
                    let (found, more) = saved_queries_from(project, children);
                    queries.extend(found);
                    unread.extend(more);
                }
                None if item["hasChildren"].as_bool().unwrap_or(false) => unread.push(id.to_owned()),
                None => {}
            }
            continue;
        }
        let path = item["path"].as_str().unwrap_or_default();
        queries.push(SavedQuery {
            id: id.to_owned(),
            name: item["name"].as_str().unwrap_or_default().to_owned(),
            project: project.to_owned(),
            folder: path.rsplit_once('/').map_or("", |(folder, _)| folder).to_owned(),
        });
    }
    (queries, unread)
}

/// Where a WIQL query runs for one team. `@CurrentIteration` is only known at this level.
pub fn team_wiql_path(project: &str, team: &str, top: usize) -> String {
    format!(
        "{}/{}/_apis/wit/wiql?$top={top}&api-version={}",
        percent_encode(project),
        percent_encode(team),
        crate::providers::azure::API_VERSION
    )
}

/// Teams the user belongs to, as (project, team) names, from `_apis/teams?$mine=true`. A project
/// name limits the answer to that project. Each pair is kept once.
pub fn teams_from(answer: &Value, project: Option<&str>) -> Vec<(String, String)> {
    let mut found: Vec<(String, String)> = Vec::new();
    for team in answer["value"].as_array().into_iter().flatten() {
        let (Some(team_project), Some(name)) = (team["projectName"].as_str(), team["name"].as_str()) else {
            continue;
        };
        if project.is_some_and(|wanted| !wanted.eq_ignore_ascii_case(team_project)) {
            continue;
        }
        let pair = (team_project.to_owned(), name.to_owned());
        if !found.contains(&pair) {
            found.push(pair);
        }
    }
    found
}

/// The ids of several answers as one list without repeats. Each answer is in recency order, so the
/// lists are taken turn by turn, which keeps the newest of every team near the top.
pub fn union_ids(lists: &[Vec<i32>]) -> Vec<i32> {
    let longest = lists.iter().map(Vec::len).max().unwrap_or(0);
    let mut seen = std::collections::HashSet::new();
    let mut merged = Vec::new();
    for at in 0..longest {
        for list in lists {
            if let Some(id) = list.get(at).filter(|id| seen.insert(**id)) {
                merged.push(*id);
            }
        }
    }
    merged
}

/// The query that puts known ids in recency order. It uses no macro, so it needs no team.
pub fn order_ids_wiql(ids: &[i32]) -> String {
    format!("SELECT [System.Id] FROM WorkItems WHERE {} ORDER BY [System.ChangedDate] DESC", ids_clause(ids))
}

/// The iteration paths in a `teamsettings/iterations` answer.
pub fn iteration_paths_from(answer: &Value) -> Vec<String> {
    answer["value"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|iteration| iteration["path"].as_str().map(str::to_owned))
        .collect()
}
