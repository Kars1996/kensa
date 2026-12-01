//! The pure half of Azure Boards: turning work item JSON into Kensa's issue types, and Kensa's
//! requests into WIQL and JSON Patch. Nothing here touches the network, so all of it has tests.

use serde_json::{Value, json};

use crate::error::{AppError, AppResult};
use crate::providers::azure_markup::{html_to_markdown, markdown_to_html};
use crate::providers::gitlab::percent_encode;
use crate::providers::issues::{
    Issue, IssueComment, IssueEvent, IssueFilter, IssueLabel, IssuePatch, IssuePerson, IssueState, NewIssue,
    StatusCategory,
};

/// The fields a list row needs. Asked for by name so a batch answer stays small.
pub const LIST_FIELDS: &[&str] = &[
    "System.Id",
    "System.Title",
    "System.State",
    "System.WorkItemType",
    "System.AssignedTo",
    "System.Tags",
    "System.IterationPath",
    "System.AreaPath",
    "System.Parent",
    "Microsoft.VSTS.Common.Priority",
    "Microsoft.VSTS.Scheduling.StoryPoints",
    "Microsoft.VSTS.Scheduling.Effort",
    "Microsoft.VSTS.Scheduling.Size",
    "System.CreatedDate",
    "System.ChangedDate",
    "System.TeamProject",
];

/// States that mean "finished" in the standard process templates. WIQL cannot filter by state
/// category, so these names narrow the query and the real category check runs on the rows.
pub const DEFAULT_CLOSED_STATES: &[&str] = &["Closed", "Done", "Removed", "Completed"];

const DESCRIPTION: &str = "System.Description";

// ---- states and priority ----

/// Kensa's category for an Azure state category. Azure says `Proposed` for both a fresh backlog item
/// ("New") and an item that is ready to start ("Approved", "To Do"), so the state name decides:
/// names that say ready or committed are `Todo`, the rest are `Backlog`. `Resolved` is work that
/// is finished but not yet closed, so it stays `Started`.
pub fn category_from_azure(azure_category: &str, state_name: &str) -> StatusCategory {
    match azure_category {
        "Proposed" => {
            let name = state_name.to_lowercase();
            let ready = ["ready", "committed", "approved", "to do", "todo", "accepted", "planned"];
            if ready.iter().any(|word| name.contains(word)) {
                StatusCategory::Todo
            } else {
                StatusCategory::Backlog
            }
        }
        "Completed" => StatusCategory::Done,
        "Removed" => StatusCategory::Canceled,
        _ => StatusCategory::Started,
    }
}

/// A guess from the state name alone, for when the states of the type could not be read.
pub fn category_from_name(state_name: &str) -> StatusCategory {
    match state_name.to_lowercase().as_str() {
        "closed" | "done" | "completed" => StatusCategory::Done,
        "removed" | "cut" => StatusCategory::Canceled,
        "new" | "proposed" | "to do" | "approved" | "committed" => {
            category_from_azure("Proposed", state_name)
        }
        _ => StatusCategory::Started,
    }
}

pub fn states_from(value: &Value) -> Vec<IssueState> {
    value["value"]
        .as_array()
        .map(|states| {
            states
                .iter()
                .filter_map(|state| {
                    let name = state["name"].as_str()?;
                    let category = category_from_azure(state["category"].as_str()?, name);
                    Some(IssueState { name: name.to_owned(), category })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// Azure priority is 1 (most urgent) to 4. Kensa uses the same numbers and 0 for none.
pub fn priority_from_azure(value: &Value) -> u8 {
    match value.as_i64() {
        Some(priority @ 1..=4) => priority as u8,
        _ => 0,
    }
}

// ---- people ----

/// A picture address Kensa can load without a token. Azure's own identity images need the token,
/// so only addresses on other hosts count as public.
fn public_avatar(url: &str) -> Option<String> {
    let azure = ["dev.azure.com", "visualstudio.com", "vssps"];
    (url.starts_with("http") && !azure.iter().any(|host| url.contains(host))).then(|| url.to_owned())
}

/// A person from an identity reference object, or from the older `Name <email>` text.
pub fn person_from(value: &Value) -> Option<IssuePerson> {
    if let Some(text) = value.as_str() {
        let (name, rest) = text.split_once('<').unwrap_or((text, ""));
        let username = rest.trim_end_matches('>').trim().to_owned();
        let name = name.trim().to_owned();
        return (!name.is_empty()).then(|| IssuePerson {
            id: if username.is_empty() { name.clone() } else { username.clone() },
            name,
            username,
            avatar_url: None,
        });
    }
    let name = value["displayName"].as_str()?.to_owned();
    let username = value["uniqueName"].as_str().unwrap_or_default().to_owned();
    let id = value["id"].as_str().filter(|id| !id.is_empty()).unwrap_or(&username).to_owned();
    Some(IssuePerson {
        id,
        name,
        username,
        avatar_url: value["imageUrl"].as_str().and_then(public_avatar),
    })
}

/// Stand-in for an actor that is missing from a record.
pub fn unknown_person() -> IssuePerson {
    IssuePerson { id: String::new(), name: "Unknown".to_owned(), username: String::new(), avatar_url: None }
}

// ---- work items ----

pub fn web_url(org_url: &str, project: &str, id: i32) -> String {
    format!("{org_url}/{}/_workitems/edit/{id}", percent_encode(project))
}

fn labels_from(tags: &str) -> Vec<IssueLabel> {
    tags.split(';')
        .map(str::trim)
        .filter(|tag| !tag.is_empty())
        .map(|tag| IssueLabel { name: tag.to_owned(), color: None })
        .collect()
}

fn estimate_from(fields: &Value) -> Option<f64> {
    [
        "Microsoft.VSTS.Scheduling.StoryPoints",
        "Microsoft.VSTS.Scheduling.Effort",
        "Microsoft.VSTS.Scheduling.Size",
    ]
    .iter()
    .find_map(|field| fields[*field].as_f64())
}

/// The category of a state, from the states of its type. A state the type does not list is guessed.
pub fn category_in(states: &[IssueState], name: &str) -> StatusCategory {
    states
        .iter()
        .find(|state| state.name.eq_ignore_ascii_case(name))
        .map_or_else(|| category_from_name(name), |state| state.category)
}

/// The kind and project a work item belongs to. These choose which states apply to it.
pub fn type_and_project(item: &Value) -> (String, String) {
    let fields = &item["fields"];
    (
        fields["System.WorkItemType"].as_str().unwrap_or_default().to_owned(),
        fields["System.TeamProject"].as_str().unwrap_or_default().to_owned(),
    )
}

pub fn issue_from(instance_id: i32, org_url: &str, item: &Value, states: &[IssueState]) -> Option<Issue> {
    let id = i32::try_from(item["id"].as_i64()?).ok()?;
    let fields = &item["fields"];
    let (kind, project) = type_and_project(item);
    let state = fields["System.State"].as_str().unwrap_or_default().to_owned();
    Some(Issue {
        instance_id,
        web_url: web_url(org_url, &project, id),
        project,
        id,
        key: format!("#{id}"),
        title: fields["System.Title"].as_str().unwrap_or_default().to_owned(),
        category: category_in(states, &state),
        state,
        priority: priority_from_azure(&fields["Microsoft.VSTS.Common.Priority"]),
        kind,
        assignee: person_from(&fields["System.AssignedTo"]),
        labels: labels_from(fields["System.Tags"].as_str().unwrap_or_default()),
        iteration: fields["System.IterationPath"].as_str().map(str::to_owned),
        parent_id: fields["System.Parent"].as_i64().and_then(|parent| i32::try_from(parent).ok()),
        estimate: estimate_from(fields),
        created_at: fields["System.CreatedDate"].as_str().unwrap_or_default().to_owned(),
        updated_at: fields["System.ChangedDate"].as_str().unwrap_or_default().to_owned(),
    })
}

/// The description of a work item as Markdown.
pub fn description_of(item: &Value) -> String {
    html_to_markdown(item["fields"][DESCRIPTION].as_str().unwrap_or_default())
}

// ---- relations ----

/// A pull request named by a work item link.
#[derive(Debug, PartialEq, Eq)]
pub struct PullRequestLink {
    pub project_id: String,
    pub repo_id: String,
    pub id: i32,
}

/// A commit named by a work item link.
#[derive(Debug, PartialEq, Eq)]
pub struct CommitLink {
    pub project_id: String,
    pub repo_id: String,
    pub sha: String,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Relations {
    pub parent: Option<i32>,
    pub children: Vec<i32>,
    pub pull_requests: Vec<PullRequestLink>,
    pub commits: Vec<CommitLink>,
}

/// The work item id at the end of a relation address such as `.../_apis/wit/workItems/123`.
fn trailing_id(url: &str) -> Option<i32> {
    url.rsplit('/').next()?.parse().ok()
}

/// `vstfs:///Git/PullRequestId/{projectId}%2F{repoId}%2F{pullRequestId}`
fn pull_request_link(url: &str) -> Option<PullRequestLink> {
    let rest = url.strip_prefix("vstfs:///Git/PullRequestId/")?;
    let decoded = rest.replace("%2F", "/").replace("%2f", "/");
    let mut parts = decoded.split('/');
    Some(PullRequestLink {
        project_id: parts.next()?.to_owned(),
        repo_id: parts.next()?.to_owned(),
        id: parts.next()?.parse().ok()?,
    })
}

/// `vstfs:///Git/Commit/{projectId}%2F{repoId}%2F{sha}`
fn commit_link(url: &str) -> Option<CommitLink> {
    let rest = url.strip_prefix("vstfs:///Git/Commit/")?;
    let decoded = rest.replace("%2F", "/").replace("%2f", "/");
    let mut parts = decoded.split('/');
    Some(CommitLink {
        project_id: parts.next()?.to_owned(),
        repo_id: parts.next()?.to_owned(),
        sha: parts.next()?.to_owned(),
    })
}

pub fn parse_relations(item: &Value) -> Relations {
    let mut relations = Relations::default();
    for relation in item["relations"].as_array().into_iter().flatten() {
        let url = relation["url"].as_str().unwrap_or_default();
        match relation["rel"].as_str().unwrap_or_default() {
            "System.LinkTypes.Hierarchy-Reverse" => relations.parent = trailing_id(url),
            "System.LinkTypes.Hierarchy-Forward" => relations.children.extend(trailing_id(url)),
            "ArtifactLink" => {
                relations.pull_requests.extend(pull_request_link(url));
                relations.commits.extend(commit_link(url));
            }
            _ => {}
        }
    }
    relations
}

/// The address a work item uses for a pull request. Azure writes the slashes as `%2F`.
pub fn pull_request_artifact_url(project_id: &str, repo_id: &str, id: i32) -> String {
    format!("vstfs:///Git/PullRequestId/{project_id}%2F{repo_id}%2F{id}")
}

/// The address a work item uses for a commit.
pub fn commit_artifact_url(project_id: &str, repo_id: &str, sha: &str) -> String {
    format!("vstfs:///Git/Commit/{project_id}%2F{repo_id}%2F{sha}")
}

/// The operation that links a work item to an artifact such as a pull request or a commit.
pub fn add_artifact_link_operation(url: &str, name: &str) -> Value {
    json!({
        "op": "add",
        "path": "/relations/-",
        "value": { "rel": "ArtifactLink", "url": url, "attributes": { "name": name } },
    })
}

/// Where a link to `url` sits in the relations of a work item. The case of the address does not
/// matter: Azure may hand back the hex of a GUID in another case.
pub fn artifact_link_index(item: &Value, url: &str) -> Option<usize> {
    item["relations"].as_array()?.iter().position(|relation| {
        relation["rel"].as_str() == Some("ArtifactLink")
            && relation["url"].as_str().is_some_and(|found| found.eq_ignore_ascii_case(url))
    })
}

/// The operation that removes the relation at an index.
pub fn remove_relation_operation(index: usize) -> Value {
    json!({ "op": "remove", "path": format!("/relations/{index}") })
}

/// The work item ids of a pull request's `workitems` answer. Azure writes the ids as text.
pub fn pull_work_item_ids(answer: &Value) -> Vec<i32> {
    let mut ids: Vec<i32> = Vec::new();
    for entry in answer["value"].as_array().into_iter().flatten() {
        let id = entry["id"]
            .as_str()
            .and_then(|text| text.parse().ok())
            .or_else(|| entry["id"].as_i64().and_then(|number| i32::try_from(number).ok()));
        if let Some(id) = id.filter(|id| !ids.contains(id)) {
            ids.push(id);
        }
    }
    ids
}

/// The work item ids of a `commitsbatch` answer.
pub fn commit_work_item_ids(answer: &Value) -> Vec<i32> {
    let mut ids: Vec<i32> = Vec::new();
    for commit in answer["value"].as_array().into_iter().flatten() {
        for entry in commit["workItems"].as_array().into_iter().flatten() {
            let id = entry["id"].as_str().and_then(|text| text.parse().ok());
            if let Some(id) = id.filter(|id| !ids.contains(id)) {
                ids.push(id);
            }
        }
    }
    ids
}

// ---- mentions ----

/// The work items a text names with `#123` or `AB#123`, in the order they first appear. A `#` counts
/// only after a space, a bracket or a line start, so anchors in addresses, entities such as `&#38;`
/// and headings such as `# Title` never match. Fenced code and inline code are skipped.
pub fn mentioned_work_items(text: &str) -> Vec<i32> {
    let mut ids: Vec<i32> = Vec::new();
    let mut fenced = false;
    for line in text.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            fenced = !fenced;
            continue;
        }
        if fenced {
            continue;
        }
        for id in mentions_in_line(&strip_inline_code(line)) {
            if !ids.contains(&id) {
                ids.push(id);
            }
        }
    }
    ids
}

/// The line with the text between backticks blanked out.
fn strip_inline_code(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut in_code = false;
    for character in line.chars() {
        if character == '`' {
            in_code = !in_code;
            out.push(' ');
        } else if !in_code {
            out.push(character);
        }
    }
    out
}

fn mentions_in_line(line: &str) -> Vec<i32> {
    let bytes = line.as_bytes();
    let mut ids = Vec::new();
    for (at, byte) in bytes.iter().enumerate() {
        if *byte != b'#' {
            continue;
        }
        let digits = bytes[at + 1..].iter().take_while(|next| next.is_ascii_digit()).count();
        let end = at + 1 + digits;
        // At most nine digits, and not the start of a longer word such as `#12abc`.
        let word_goes_on = bytes.get(end).is_some_and(|next| next.is_ascii_alphanumeric() || *next == b'_');
        if digits == 0 || digits > 9 || word_goes_on {
            continue;
        }
        // The `AB` of `AB#12` belongs to the mention.
        let before = &bytes[..at];
        let start = if before.len() >= 2 && before[before.len() - 2..].eq_ignore_ascii_case(b"AB") {
            at - 2
        } else {
            at
        };
        if start > 0 && !matches!(bytes[start - 1], b' ' | b'\t' | b'(' | b'[' | b',' | b';' | b':' | b'"' | b'\'') {
            continue;
        }
        if let Ok(id) = line[at + 1..end].parse::<i32>()
            && id > 0
        {
            ids.push(id);
        }
    }
    ids
}

// ---- history ----

/// How a changed value reads: text as is, a person by name, a number as digits.
fn change_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) if !text.is_empty() => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        Value::Object(_) => value["displayName"].as_str().map(str::to_owned),
        _ => None,
    }
}

/// The field changes of one `updates` entry that people care about. Edits to other fields, such as
/// rank or area, are left out as noise.
fn update_events(update: &Value) -> Vec<IssueEvent> {
    const TRACKED: &[(&str, &str)] = &[
        ("System.State", "state"),
        ("System.AssignedTo", "assignee"),
        ("Microsoft.VSTS.Common.Priority", "priority"),
        ("System.Title", "title"),
        ("System.IterationPath", "iteration"),
        ("System.Tags", "labels"),
    ];
    let fields = &update["fields"];
    let at = change_text(&fields["System.ChangedDate"]["newValue"])
        .or_else(|| update["revisedDate"].as_str().map(str::to_owned))
        .unwrap_or_default();
    let actor = person_from(&update["revisedBy"]).unwrap_or_else(unknown_person);
    let update_id = update["id"].as_i64().unwrap_or_default();
    TRACKED
        .iter()
        .filter_map(|(field, name)| {
            let change = fields.get(*field)?;
            let from = change_text(&change["oldValue"]);
            let to = change_text(&change["newValue"]);
            (from != to).then(|| IssueEvent {
                id: format!("{update_id}-{name}"),
                actor: actor.clone(),
                at: at.clone(),
                field: (*name).to_owned(),
                from,
                to,
            })
        })
        .collect()
}

/// The history of a work item from its `updates` answer, oldest first. The first update is the
/// creation, which sets every field at once, so it is skipped.
pub fn events_from(updates: &Value) -> Vec<IssueEvent> {
    updates["value"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|update| update["rev"].as_i64().unwrap_or(2) > 1)
        .flat_map(update_events)
        .collect()
}

// ---- comments ----

/// A comment. Azure says in `format` whether the text is Markdown or HTML, and old comments have
/// no format, which means HTML.
pub fn comment_from(comment: &Value) -> Option<IssueComment> {
    let id = comment["id"].as_i64().or_else(|| comment["commentId"].as_i64())?;
    let text = comment["text"].as_str().unwrap_or_default();
    let body = if comment["format"].as_str() == Some("markdown") {
        text.trim().to_owned()
    } else {
        html_to_markdown(text)
    };
    let created = comment["createdDate"].as_str().unwrap_or_default();
    let modified = comment["modifiedDate"].as_str().unwrap_or_default();
    // Both dates are set when a comment is made, a moment apart. Compare to the second.
    let second = |date: &str| date.chars().take(19).collect::<String>();
    Some(IssueComment {
        id: id.to_string(),
        author: person_from(&comment["createdBy"]).unwrap_or_else(unknown_person),
        body,
        created_at: created.to_owned(),
        edited: !modified.is_empty() && second(created) != second(modified),
    })
}

// ---- WIQL ----

fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "''"))
}

fn quote_list(names: &[String]) -> String {
    names.iter().map(|name| quote(name)).collect::<Vec<_>>().join(", ")
}

/// The WIQL for a list. `sprint_paths` is only read by the `sprint` scope: `None` asks for
/// `@CurrentIteration`, which Azure answers only with a team context. `Some` lists iteration paths
/// found from the user's teams. `closed_states` are the state names left out when closed issues
/// are off.
pub fn build_wiql(
    filter: &IssueFilter,
    closed_states: &[String],
    sprint_paths: Option<&[String]>,
) -> AppResult<String> {
    let mut clauses: Vec<String> = Vec::new();
    if let Some(project) = filter.project.as_deref().filter(|project| !project.is_empty()) {
        clauses.push(format!("[System.TeamProject] = {}", quote(project)));
    }
    clauses.push(match filter.scope.as_str() {
        "assigned" => "[System.AssignedTo] = @Me".to_owned(),
        "created" => "[System.CreatedBy] = @Me".to_owned(),
        "sprint" => match sprint_paths {
            None => "[System.IterationPath] = @CurrentIteration".to_owned(),
            Some(paths) => format!("[System.IterationPath] IN ({})", quote_list(paths)),
        },
        "recent" => "[System.ChangedDate] >= @Today - 14".to_owned(),
        "all" => "[System.Id] > 0".to_owned(),
        other => return Err(AppError::InvalidInput(format!("Unknown issue scope: {other}."))),
    });
    if !filter.include_closed && !closed_states.is_empty() {
        clauses.push(format!("[System.State] NOT IN ({})", quote_list(closed_states)));
    }
    if let Some(query) = filter.query.as_deref().map(str::trim).filter(|query| !query.is_empty()) {
        clauses.push(format!("[System.Title] CONTAINS {}", quote(query)));
    }
    Ok(format!(
        "SELECT [System.Id] FROM WorkItems WHERE {} ORDER BY [System.ChangedDate] DESC",
        clauses.join(" AND ")
    ))
}

/// The ids in a WIQL answer.
pub fn wiql_ids(answer: &Value) -> Vec<i32> {
    answer["workItems"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| item["id"].as_i64().and_then(|id| i32::try_from(id).ok()))
        .collect()
}

// ---- JSON Patch ----

fn field_op(op: &str, field: &str, value: Value) -> Value {
    json!({ "op": op, "path": format!("/fields/{field}"), "value": value })
}

fn tags_text(labels: &[String]) -> String {
    labels.join("; ")
}

/// The operations of an edit. Only fields that are set are sent. HTML is written for the
/// description, see `azure_markup`. A priority of 0 means none, which removes the field.
pub fn patch_operations(patch: &IssuePatch) -> Vec<Value> {
    let mut ops = Vec::new();
    if let Some(title) = &patch.title {
        ops.push(field_op("add", "System.Title", json!(title)));
    }
    if let Some(description) = &patch.description {
        ops.push(field_op("add", DESCRIPTION, json!(markdown_to_html(description))));
    }
    if let Some(state) = &patch.state {
        ops.push(field_op("add", "System.State", json!(state)));
    }
    if let Some(assignee) = &patch.assignee_id {
        ops.push(field_op("add", "System.AssignedTo", json!(assignee)));
    }
    match patch.priority {
        Some(0) => ops.push(json!({ "op": "remove", "path": "/fields/Microsoft.VSTS.Common.Priority" })),
        Some(priority) => ops.push(field_op("add", "Microsoft.VSTS.Common.Priority", json!(priority))),
        None => {}
    }
    if let Some(labels) = &patch.labels {
        ops.push(field_op("add", "System.Tags", json!(tags_text(labels))));
    }
    if let Some(iteration) = &patch.iteration {
        ops.push(field_op("add", "System.IterationPath", json!(iteration)));
    }
    ops
}

/// The operations that create a work item. Empty optional fields are left out.
pub fn create_operations(issue: &NewIssue) -> Vec<Value> {
    let mut ops = vec![field_op("add", "System.Title", json!(issue.title))];
    if !issue.description.trim().is_empty() {
        ops.push(field_op("add", DESCRIPTION, json!(markdown_to_html(&issue.description))));
    }
    if let Some(assignee) = issue.assignee_id.as_deref().filter(|id| !id.is_empty()) {
        ops.push(field_op("add", "System.AssignedTo", json!(assignee)));
    }
    if let Some(priority @ 1..=4) = issue.priority {
        ops.push(field_op("add", "Microsoft.VSTS.Common.Priority", json!(priority)));
    }
    if !issue.labels.is_empty() {
        ops.push(field_op("add", "System.Tags", json!(tags_text(&issue.labels))));
    }
    ops
}

#[cfg(test)]
mod tests {
    use super::*;

    fn filter(scope: &str) -> IssueFilter {
        IssueFilter { scope: scope.to_owned(), query: None, project: None, include_closed: true }
    }

    fn work_item() -> Value {
        json!({
            "id": 42,
            "fields": {
                "System.Id": 42,
                "System.Title": "Fix login",
                "System.State": "Active",
                "System.WorkItemType": "Bug",
                "System.TeamProject": "Shop & Co",
                "System.AssignedTo": {
                    "displayName": "Ada Lovelace",
                    "uniqueName": "ada@example.com",
                    "id": "d291b0c4-a05c-4ea6-8df1-4b41d5f39eff",
                    "imageUrl": "https://dev.azure.com/o/_apis/GraphProfile/MemberAvatars/x"
                },
                "System.Tags": "web; urgent ;",
                "System.IterationPath": "Shop & Co\\Sprint 5",
                "System.Parent": 7,
                "Microsoft.VSTS.Common.Priority": 1,
                "Microsoft.VSTS.Scheduling.Effort": 5.0,
                "System.CreatedDate": "2026-11-01T10:00:00Z",
                "System.ChangedDate": "2026-11-20T10:00:00Z",
                "System.Description": "<div>Cannot <b>sign in</b></div>"
            }
        })
    }

    #[test]
    fn maps_azure_state_categories() {
        assert_eq!(category_from_azure("Proposed", "New"), StatusCategory::Backlog);
        assert_eq!(category_from_azure("Proposed", "To Do"), StatusCategory::Todo);
        assert_eq!(category_from_azure("Proposed", "Approved"), StatusCategory::Todo);
        assert_eq!(category_from_azure("InProgress", "Active"), StatusCategory::Started);
        assert_eq!(category_from_azure("Resolved", "Resolved"), StatusCategory::Started);
        assert_eq!(category_from_azure("Completed", "Closed"), StatusCategory::Done);
        assert_eq!(category_from_azure("Removed", "Removed"), StatusCategory::Canceled);
        assert_eq!(category_from_name("Closed"), StatusCategory::Done);
        assert_eq!(category_from_name("Whatever"), StatusCategory::Started);
    }

    #[test]
    fn reads_states_of_a_type() {
        let answer = json!({"value": [
            {"name": "New", "color": "b2b2b2", "category": "Proposed"},
            {"name": "Closed", "color": "339933", "category": "Completed"}
        ]});
        let states = states_from(&answer);
        assert_eq!(states.len(), 2);
        assert_eq!(category_in(&states, "closed"), StatusCategory::Done);
        assert_eq!(category_in(&states, "Unlisted"), StatusCategory::Started);
    }

    #[test]
    fn maps_priority() {
        assert_eq!(priority_from_azure(&json!(1)), 1);
        assert_eq!(priority_from_azure(&json!(4)), 4);
        assert_eq!(priority_from_azure(&json!(0)), 0);
        assert_eq!(priority_from_azure(&json!(9)), 0);
        assert_eq!(priority_from_azure(&Value::Null), 0);
    }

    #[test]
    fn maps_a_work_item_to_an_issue() {
        let states = vec![IssueState { name: "Active".to_owned(), category: StatusCategory::Started }];
        let issue = issue_from(3, "https://dev.azure.com/o", &work_item(), &states).unwrap();
        assert_eq!(issue.key, "#42");
        assert_eq!(issue.project, "Shop & Co");
        assert_eq!(issue.kind, "Bug");
        assert_eq!(issue.priority, 1);
        assert_eq!(issue.category, StatusCategory::Started);
        assert_eq!(issue.parent_id, Some(7));
        assert_eq!(issue.estimate, Some(5.0));
        assert_eq!(issue.labels.iter().map(|l| l.name.as_str()).collect::<Vec<_>>(), ["web", "urgent"]);
        assert_eq!(issue.web_url, "https://dev.azure.com/o/Shop%20%26%20Co/_workitems/edit/42");
        let assignee = issue.assignee.unwrap();
        assert_eq!(assignee.id, "d291b0c4-a05c-4ea6-8df1-4b41d5f39eff");
        assert_eq!(assignee.avatar_url, None);
        assert_eq!(description_of(&work_item()), "Cannot **sign in**");
    }

    #[test]
    fn reads_people_in_both_shapes_and_public_avatars() {
        let person = person_from(&json!("Ada Lovelace <ada@example.com>")).unwrap();
        assert_eq!(person.username, "ada@example.com");
        let avatar = person_from(&json!({"displayName": "B", "imageUrl": "https://cdn.example.com/b.png"}));
        assert_eq!(avatar.unwrap().avatar_url.as_deref(), Some("https://cdn.example.com/b.png"));
        assert!(person_from(&Value::Null).is_none());
    }

    #[test]
    fn builds_wiql_per_scope() {
        let wiql = |scope: &str| build_wiql(&filter(scope), &[], None).unwrap();
        assert!(wiql("assigned").contains("WHERE [System.AssignedTo] = @Me ORDER BY [System.ChangedDate] DESC"));
        assert!(wiql("created").contains("[System.CreatedBy] = @Me"));
        assert!(wiql("sprint").contains("[System.IterationPath] = @CurrentIteration"));
        assert!(wiql("recent").contains("[System.ChangedDate] >= @Today - 14"));
        assert!(wiql("all").contains("[System.Id] > 0"));
        assert!(build_wiql(&filter("bogus"), &[], None).is_err());
    }

    #[test]
    fn wiql_filters_project_search_closed_and_sprint_paths() {
        let mut query = filter("sprint");
        query.project = Some("Bob's App".to_owned());
        query.query = Some("log'in".to_owned());
        query.include_closed = false;
        let closed = vec!["Closed".to_owned(), "Removed".to_owned()];
        let paths = vec!["App\\Sprint 5".to_owned()];
        let wiql = build_wiql(&query, &closed, Some(&paths)).unwrap();
        assert_eq!(
            wiql,
            "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = 'Bob''s App' AND [System.IterationPath] IN ('App\\Sprint 5') AND [System.State] NOT IN ('Closed', 'Removed') AND [System.Title] CONTAINS 'log''in' ORDER BY [System.ChangedDate] DESC"
        );
    }

    #[test]
    fn reads_ids_from_a_wiql_answer() {
        let answer = json!({"workItems": [{"id": 5, "url": "x"}, {"id": 9, "url": "y"}]});
        assert_eq!(wiql_ids(&answer), [5, 9]);
        assert!(wiql_ids(&json!({})).is_empty());
    }

    #[test]
    fn builds_a_patch() {
        let patch = IssuePatch {
            title: Some("New".to_owned()),
            description: Some("**hi**".to_owned()),
            state: Some("Active".to_owned()),
            assignee_id: Some(String::new()),
            priority: Some(2),
            labels: Some(vec!["a".to_owned(), "b".to_owned()]),
            iteration: Some("P\\S1".to_owned()),
        };
        let ops = patch_operations(&patch);
        assert_eq!(ops.len(), 7);
        assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.Title", "value": "New"}));
        assert_eq!(ops[1]["value"], "<p><strong>hi</strong></p>");
        assert_eq!(ops[3], json!({"op": "add", "path": "/fields/System.AssignedTo", "value": ""}));
        assert_eq!(ops[5]["value"], "a; b");
        assert!(patch_operations(&IssuePatch::default()).is_empty());
        let none = IssuePatch { priority: Some(0), ..Default::default() };
        assert_eq!(patch_operations(&none)[0]["op"], "remove");
    }

    #[test]
    fn builds_create_operations() {
        let issue = NewIssue {
            project: "P".to_owned(),
            kind: "Bug".to_owned(),
            title: "T".to_owned(),
            description: String::new(),
            assignee_id: None,
            priority: Some(0),
            labels: vec!["x".to_owned()],
        };
        let ops = create_operations(&issue);
        assert_eq!(ops.len(), 2);
        assert_eq!(ops[1]["path"], "/fields/System.Tags");
    }

    #[test]
    fn reads_relations() {
        let item = json!({"relations": [
            {"rel": "System.LinkTypes.Hierarchy-Reverse", "url": "https://dev.azure.com/o/_apis/wit/workItems/7"},
            {"rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://dev.azure.com/o/_apis/wit/workItems/50"},
            {"rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://dev.azure.com/o/_apis/wit/workItems/51"},
            {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/proj-guid%2Frepo-guid%2F123", "attributes": {"name": "Pull Request"}},
            {"rel": "ArtifactLink", "url": "vstfs:///Git/Commit/a%2Fb%2Fc"},
            {"rel": "AttachedFile", "url": "https://x"}
        ]});
        let relations = parse_relations(&item);
        assert_eq!(relations.parent, Some(7));
        assert_eq!(relations.children, [50, 51]);
        assert_eq!(
            relations.pull_requests,
            [PullRequestLink { project_id: "proj-guid".to_owned(), repo_id: "repo-guid".to_owned(), id: 123 }]
        );
    }

    #[test]
    fn maps_comments_in_both_formats() {
        let html = json!({"id": 50, "text": "<div>Hi <b>there</b></div>", "createdDate": "2026-11-01T10:00:00.97Z",
            "modifiedDate": "2026-11-01T10:00:00.99Z", "createdBy": {"displayName": "Ada"}});
        let comment = comment_from(&html).unwrap();
        assert_eq!(comment.id, "50");
        assert_eq!(comment.body, "Hi **there**");
        assert!(!comment.edited);
        let markdown = json!({"commentId": 51, "format": "markdown", "text": "**x**",
            "createdDate": "2026-11-01T10:00:00Z", "modifiedDate": "2026-11-02T10:00:00Z"});
        let comment = comment_from(&markdown).unwrap();
        assert_eq!(comment.body, "**x**");
        assert!(comment.edited);
        assert_eq!(comment.author.name, "Unknown");
    }

    #[test]
    fn maps_updates_to_events() {
        let updates = json!({"value": [
            {"id": 1, "rev": 1, "revisedBy": {"displayName": "Ada"}, "fields": {"System.State": {"newValue": "New"}}},
            {"id": 2, "rev": 2, "revisedDate": "2026-11-02T00:00:00Z",
             "revisedBy": {"displayName": "Ada", "id": "g1", "uniqueName": "ada@x"},
             "fields": {
                "System.State": {"oldValue": "New", "newValue": "Active"},
                "System.AssignedTo": {"newValue": {"displayName": "Bob"}},
                "System.Rev": {"oldValue": 1, "newValue": 2},
                "System.ChangedDate": {"oldValue": "2026-11-01T00:00:00Z", "newValue": "2026-11-02T01:00:00Z"},
                "System.Title": {"oldValue": "Same", "newValue": "Same"}
             }}
        ]});
        let events = events_from(&updates);
        assert_eq!(events.len(), 2);
        assert_eq!(events[0].field, "state");
        assert_eq!(events[0].from.as_deref(), Some("New"));
        assert_eq!(events[0].to.as_deref(), Some("Active"));
        assert_eq!(events[0].at, "2026-11-02T01:00:00Z");
        assert_eq!(events[1].field, "assignee");
        assert_eq!(events[1].to.as_deref(), Some("Bob"));
        assert_eq!(events[1].from, None);
    }

    #[test]
    fn reads_commit_relations() {
        let item = json!({"relations": [
            {"rel": "ArtifactLink", "url": "vstfs:///Git/Commit/p1%2Fr1%2Fabc123", "attributes": {"name": "Fixed in Commit"}},
            {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/p1%2Fr1%2F9"}
        ]});
        let relations = parse_relations(&item);
        assert_eq!(
            relations.commits,
            [CommitLink { project_id: "p1".to_owned(), repo_id: "r1".to_owned(), sha: "abc123".to_owned() }]
        );
        assert_eq!(relations.pull_requests.len(), 1);
    }

    #[test]
    fn builds_artifact_link_operations() {
        let url = pull_request_artifact_url("p", "r", 12);
        assert_eq!(url, "vstfs:///Git/PullRequestId/p%2Fr%2F12");
        assert_eq!(commit_artifact_url("p", "r", "abc"), "vstfs:///Git/Commit/p%2Fr%2Fabc");
        let op = add_artifact_link_operation(&url, "Pull Request");
        assert_eq!(op["op"], "add");
        assert_eq!(op["path"], "/relations/-");
        assert_eq!(op["value"]["rel"], "ArtifactLink");
        assert_eq!(op["value"]["url"], url);
        assert_eq!(op["value"]["attributes"]["name"], "Pull Request");
        assert_eq!(remove_relation_operation(3), json!({"op": "remove", "path": "/relations/3"}));
    }

    #[test]
    fn a_pull_link_reads_back_what_was_written() {
        let url = pull_request_artifact_url("proj-guid", "repo-guid", 77);
        let item = json!({"relations": [add_artifact_link_operation(&url, "Pull Request")["value"].clone()]});
        let links = parse_relations(&item).pull_requests;
        assert_eq!(links.len(), 1);
        assert_eq!(links[0].id, 77);
        assert_eq!(links[0].repo_id, "repo-guid");
    }

    #[test]
    fn finds_the_relation_to_remove() {
        let item = json!({"relations": [
            {"rel": "System.LinkTypes.Hierarchy-Reverse", "url": "https://x/_apis/wit/workItems/7"},
            {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/P%2FR%2F5"},
            {"rel": "ArtifactLink", "url": "vstfs:///Git/PullRequestId/P%2FR%2F12"}
        ]});
        assert_eq!(artifact_link_index(&item, "vstfs:///Git/PullRequestId/p%2fr%2f12"), Some(2));
        assert_eq!(artifact_link_index(&item, "vstfs:///Git/PullRequestId/P%2FR%2F99"), None);
        assert_eq!(artifact_link_index(&json!({}), "x"), None);
    }

    #[test]
    fn reads_work_item_ids_of_pulls_and_commits() {
        let pull = json!({"count": 3, "value": [
            {"id": "12", "url": "https://x/_apis/wit/workItems/12"},
            {"id": "13"}, {"id": "12"}
        ]});
        assert_eq!(pull_work_item_ids(&pull), [12, 13]);
        let commits = json!({"value": [
            {"commitId": "a", "workItems": [{"id": "5"}, {"id": "6"}]},
            {"commitId": "b"}
        ]});
        assert_eq!(commit_work_item_ids(&commits), [5, 6]);
    }

    #[test]
    fn finds_mentioned_work_items() {
        assert_eq!(mentioned_work_items("Fixes #12"), [12]);
        assert_eq!(mentioned_work_items("#12 first thing"), [12]);
        assert_eq!(mentioned_work_items("See AB#34 and ab#35."), [34, 35]);
        assert_eq!(mentioned_work_items("Fixes #12, #13 and (#14)"), [12, 13, 14]);
        assert_eq!(mentioned_work_items("#12 and #12 again"), [12]);
    }

    #[test]
    fn ignores_what_is_not_a_mention() {
        assert!(mentioned_work_items("# Title\n## Second\n### 3").is_empty());
        assert!(mentioned_work_items("https://example.com/page#12").is_empty());
        assert!(mentioned_work_items("color #fff, id#12, abc#12, a&#38;b").is_empty());
        assert!(mentioned_work_items("#12abc and #1_2 and ##12").is_empty());
        assert!(mentioned_work_items("`#12` inline").is_empty());
        assert!(mentioned_work_items("```\nfix #12\n```\n~~~\n#13\n~~~").is_empty());
        assert!(mentioned_work_items("#0 and #1234567890").is_empty());
        assert_eq!(mentioned_work_items("```\n#1\n```\nafter #2"), [2]);
    }
}
