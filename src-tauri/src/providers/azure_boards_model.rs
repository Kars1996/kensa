//! The pure half of Azure Boards: turning work item JSON into Kensa's issue types, and Kensa's
//! requests into WIQL and JSON Patch. Nothing here touches the network, so all of it has tests.

use serde_json::{Value, json};

use crate::providers::azure_markup::{html_to_markdown, markdown_to_html};
use crate::providers::gitlab::percent_encode;
use crate::providers::issues::{
    DEFAULT_PAGE, DeletedIssue, Field, Issue, IssueChange, IssueComment, IssueEvent, IssueFilter,
    IssueLabel, IssuePatch, IssuePerson, IssueScope, IssueState, MAX_PAGE, NewIssue, RequestState,
    ReviewerTally, StatusCategory, summarize_states,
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
    "System.CommentCount",
];

/// States that mean "finished" in the standard process templates. WIQL cannot filter by state
/// category, so the names narrow the query. They are the start of the list: the states of every
/// work item type in the project that Azure puts in a finished category are added to them.
pub const DEFAULT_CLOSED_STATES: &[&str] = &["Closed", "Done", "Removed", "Completed"];

/// The finished state names to leave out of a query: the defaults plus every state that belongs to
/// a done or canceled category. Names are kept once, whatever their case.
pub fn closed_names<'a>(states: impl IntoIterator<Item = &'a IssueState>) -> Vec<String> {
    let mut names: Vec<String> = DEFAULT_CLOSED_STATES.iter().map(|name| (*name).to_owned()).collect();
    for state in states {
        let closed = matches!(state.category, StatusCategory::Done | StatusCategory::Canceled);
        if closed && !names.iter().any(|name| name.eq_ignore_ascii_case(&state.name)) {
            names.push(state.name.clone());
        }
    }
    names
}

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

const ESTIMATE_FIELDS: &[&str] = &[
    "Microsoft.VSTS.Scheduling.StoryPoints",
    "Microsoft.VSTS.Scheduling.Effort",
    "Microsoft.VSTS.Scheduling.Size",
];

/// The estimate field a work item uses. One that already has a value wins. Otherwise the process
/// template decides: stories count points, requirements size, everything else effort.
pub fn estimate_field(item: &Value) -> &'static str {
    let fields = &item["fields"];
    if let Some(field) = ESTIMATE_FIELDS.iter().find(|field| !fields[**field].is_null()) {
        return field;
    }
    match fields["System.WorkItemType"].as_str().unwrap_or_default().to_lowercase().as_str() {
        "user story" => ESTIMATE_FIELDS[0],
        "requirement" => ESTIMATE_FIELDS[2],
        _ => ESTIMATE_FIELDS[1],
    }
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
    // A work item read without its relations has none to count.
    let relations = item["relations"].is_array().then(|| parse_relations(item));
    let request_ids = relations.as_ref().map(request_ids_of).unwrap_or_default();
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
        comment_count: fields["System.CommentCount"].as_u64().map_or(0, |count| count.min(u64::from(u32::MAX)) as u32),
        child_count: relations.as_ref().map(|found| u32::try_from(found.children.len()).unwrap_or(u32::MAX)),
        linked_requests: u32::try_from(request_ids.len()).unwrap_or(u32::MAX),
        request_state: if request_ids.is_empty() { RequestState::None } else { RequestState::Unknown },
        request_ids,
        created_at: fields["System.CreatedDate"].as_str().unwrap_or_default().to_owned(),
        updated_at: fields["System.ChangedDate"].as_str().unwrap_or_default().to_owned(),
    })
}

/// The pull request numbers of a set of relations, each once, in the order of the work item.
fn request_ids_of(relations: &Relations) -> Vec<i32> {
    let mut ids: Vec<i32> = Vec::new();
    for link in &relations.pull_requests {
        if !ids.contains(&link.id) {
            ids.push(link.id);
        }
    }
    ids
}

/// The state of a pull request in Azure's words: `active`, `completed` or `abandoned`. A request
/// whose status is missing counts as open, as that is the only one that can still change.
pub fn request_state_of(pull: &Value) -> RequestState {
    match pull["status"].as_str().unwrap_or("active") {
        "completed" => RequestState::Merged,
        "abandoned" => RequestState::Closed,
        _ => RequestState::Open,
    }
}

/// What the reviewers of a pull request decided. Azure votes are 10 approved, 5 approved with
/// suggestions, 0 none, -5 waiting for the author and -10 rejected. A group that stands for many
/// people is not counted, and neither is a reviewer that is not required and has not voted.
pub fn reviewer_tally(pull: &Value) -> ReviewerTally {
    let mut tally = ReviewerTally::default();
    for reviewer in pull["reviewers"].as_array().into_iter().flatten() {
        if reviewer["isContainer"].as_bool().unwrap_or(false) {
            continue;
        }
        match reviewer["vote"].as_i64().unwrap_or(0) {
            vote if vote >= 5 => tally.approved += 1,
            vote if vote <= -5 => tally.rejected += 1,
            _ if reviewer["isRequired"].as_bool().unwrap_or(false) => tally.waiting += 1,
            _ => {}
        }
    }
    tally
}

/// The state that stands for a work item's requests, from the states that are known and how many
/// requests there are in all.
pub fn state_of_requests(known: &[RequestState], total: usize) -> RequestState {
    summarize_states(known, total.saturating_sub(known.len()))
}

// ---- delete and restore ----

/// The path that deletes a work item. Without `destroy` Azure moves it to the recycle bin. With
/// it the item is gone for good, which needs a permission most people do not have.
pub fn delete_path(project: &str, id: i32, destroy: bool, api_version: &str) -> String {
    let destroy = if destroy { "destroy=true&" } else { "" };
    format!(
        "{}/_apis/wit/workitems/{id}?{destroy}api-version={api_version}",
        percent_encode(project)
    )
}

/// The path of the recycle bin of a project, or of one item in it.
pub fn recycle_bin_path(project: &str, id: Option<i32>, api_version: &str) -> String {
    let item = id.map(|id| format!("/{id}")).unwrap_or_default();
    format!("{}/_apis/wit/recyclebin{item}?api-version={api_version}", percent_encode(project))
}

/// The path that reads the details of some deleted items at once.
pub fn recycle_bin_details_path(project: &str, ids: &[i32], api_version: &str) -> String {
    let ids: Vec<String> = ids.iter().map(i32::to_string).collect();
    format!(
        "{}/_apis/wit/recyclebin?ids={}&api-version={api_version}",
        percent_encode(project),
        ids.join(",")
    )
}

/// The body that takes a work item out of the recycle bin.
pub fn restore_body() -> Value {
    json!({ "IsDeleted": false })
}

/// Deleted work items from the recycle bin. The list answer may name only the ids. The answer of a
/// read by ids has the title, the type and who deleted the item. An entry that cannot be read is
/// left out.
pub fn deleted_from(instance_id: i32, project: &str, answer: &Value) -> Vec<DeletedIssue> {
    // The read of one item answers with the item itself, not with a list.
    let single = std::slice::from_ref(answer);
    let entries = answer["value"]
        .as_array()
        .or_else(|| answer.as_array())
        .map(Vec::as_slice)
        .or_else(|| (!answer["id"].is_null()).then_some(single));
    entries
        .into_iter()
        .flatten()
        .filter_map(|entry| {
            let id = entry["id"]
                .as_i64()
                .or_else(|| entry["id"].as_str().and_then(|text| text.parse().ok()))
                .and_then(|id| i32::try_from(id).ok())?;
            let title = entry["name"]
                .as_str()
                .or_else(|| entry["resource"]["fields"]["System.Title"].as_str())?;
            // Azure names the person with a text or an identity object, as it does elsewhere.
            let deleted_by = entry["deletedBy"]
                .as_str()
                .map(|text| text.split('<').next().unwrap_or(text).trim().to_owned())
                .or_else(|| entry["deletedBy"]["displayName"].as_str().map(str::to_owned))
                .filter(|name| !name.is_empty());
            Some(DeletedIssue {
                instance_id,
                project: entry["project"].as_str().unwrap_or(project).to_owned(),
                id,
                key: format!("#{id}"),
                title: title.to_owned(),
                kind: entry["type"].as_str().unwrap_or_default().to_owned(),
                deleted_by,
                deleted_at: entry["deletedDate"].as_str().unwrap_or_default().to_owned(),
            })
        })
        .collect()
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

/// The work items a branch name points at: `feature/1234-new-login`, `users/ana/bug-512`. Only
/// numbers of three to seven digits count, so `v2` or `step-1` are left alone, and a date such as
/// `2026-11-20` is not mistaken for an id. The same rule as `branchWorkItemIds` in the UI.
pub fn branch_work_item_ids(branch: &str) -> Vec<i32> {
    let chars: Vec<char> = blank_dates(branch);
    let is_word = |at: usize| chars.get(at).is_some_and(|c| c.is_ascii_alphanumeric() || *c == '.');
    let mut ids: Vec<i32> = Vec::new();
    let mut at = 0;
    while at < chars.len() {
        if !chars[at].is_ascii_digit() {
            at += 1;
            continue;
        }
        let end = (at..chars.len()).find(|&next| !chars[next].is_ascii_digit()).unwrap_or(chars.len());
        let before_ok = at == 0 || !is_word(at - 1);
        if before_ok && !is_word(end) && (3..=7).contains(&(end - at)) {
            if let Ok(id) = chars[at..end].iter().collect::<String>().parse::<i32>()
                && !ids.contains(&id)
            {
                ids.push(id);
            }
        }
        at = end;
    }
    ids
}

/// The text with every date of the form `2026-11-20`, `20261120` or `2026.11.20` blanked out.
fn blank_dates(text: &str) -> Vec<char> {
    let mut chars: Vec<char> = text.chars().collect();
    let digits = |from: usize, count: usize, chars: &[char]| {
        chars.get(from..from + count).is_some_and(|run| run.iter().all(char::is_ascii_digit))
    };
    let is_separator = |c: Option<&char>| c.is_some_and(|c| matches!(c, '-' | '_' | '.' | '/'));
    let mut at = 0;
    while at + 4 <= chars.len() {
        let starts_word = at == 0 || !(chars[at - 1].is_ascii_alphanumeric() || chars[at - 1] == '_');
        let century = chars[at] == '1' && chars[at + 1] == '9' || chars[at] == '2' && chars[at + 1] == '0';
        if starts_word && century && digits(at, 4, &chars) {
            let mut end = at + 4;
            let mut parts = 0;
            while parts < 2 {
                let mut next = end;
                if is_separator(chars.get(next)) {
                    next += 1;
                }
                if !digits(next, 2, &chars) {
                    break;
                }
                end = next + 2;
                parts += 1;
            }
            let ends_word = !chars.get(end).is_some_and(|c| c.is_ascii_alphanumeric() || *c == '_');
            if parts == 2 && ends_word {
                chars[at..end].fill(' ');
                at = end;
                continue;
            }
        }
        at += 1;
    }
    chars
}

/// The most suggested work items for one pull request.
pub const SUGGESTION_CAP: usize = 10;

/// The work item numbers a pull request hints at, best hint first: its title and description, then
/// its commit messages, then its source branch. Numbers already linked are left out, and so are
/// repeats. The caller asks the host which of these are real work items.
pub fn suggestion_candidates(
    title: &str,
    description: &str,
    commit_messages: &[String],
    branch: &str,
    linked: &[i32],
) -> Vec<i32> {
    let mut ids: Vec<i32> = mentioned_work_items(&format!("{title}\n{description}"));
    for message in commit_messages {
        ids.extend(mentioned_work_items(message));
    }
    ids.extend(branch_work_item_ids(branch));
    let mut out: Vec<i32> = Vec::new();
    for id in ids {
        if !linked.contains(&id) && !out.contains(&id) {
            out.push(id);
        }
    }
    out.truncate(SUGGESTION_CAP);
    out
}

// ---- history ----

/// A text value of a change, when there is one.
fn change_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) if !text.is_empty() => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        Value::Object(_) => value["displayName"].as_str().map(str::to_owned),
        _ => None,
    }
}

/// The names in a `System.Tags` text.
fn tag_names(value: &Value) -> Vec<String> {
    value.as_str().map(|tags| labels_from(tags).into_iter().map(|label| label.name).collect()).unwrap_or_default()
}

/// The typed change of one tracked field, or `None` when the field is not tracked or did not really
/// change. The second part is the name that makes the event id unique inside one update.
fn typed_change(field: &str, change: &Value) -> Option<(&'static str, IssueChange)> {
    let (old, new) = (&change["oldValue"], &change["newValue"]);
    let (from, to) = (change_text(old), change_text(new));
    let typed = match field {
        "System.State" => ("state", IssueChange::State { from, to }),
        "System.Title" => ("title", IssueChange::Title { from, to }),
        "System.IterationPath" => ("iteration", IssueChange::Iteration { from, to }),
        "System.AssignedTo" => {
            let (from, to) = (person_from(old), person_from(new));
            if from.as_ref().map(|person| &person.id) == to.as_ref().map(|person| &person.id) {
                return None;
            }
            ("assignee", IssueChange::Assignee { from, to })
        }
        "Microsoft.VSTS.Common.Priority" => {
            let (from, to) = (priority_from_azure(old), priority_from_azure(new));
            if from == to {
                return None;
            }
            ("priority", IssueChange::Priority { from, to })
        }
        "System.Tags" => {
            let (before, after) = (tag_names(old), tag_names(new));
            let added: Vec<String> = after.iter().filter(|tag| !before.contains(tag)).cloned().collect();
            let removed: Vec<String> = before.iter().filter(|tag| !after.contains(tag)).cloned().collect();
            if added.is_empty() && removed.is_empty() {
                return None;
            }
            ("labels", IssueChange::Labels { added, removed })
        }
        _ => return None,
    };
    // Text fields compare as text. An unchanged value is not an event.
    let same_text = match &typed.1 {
        IssueChange::State { from, to }
        | IssueChange::Title { from, to }
        | IssueChange::Iteration { from, to } => from == to,
        _ => false,
    };
    (!same_text).then_some(typed)
}

/// The field changes of one `updates` entry that people care about. Edits to other fields, such as
/// rank or area, are left out as noise.
fn update_events(update: &Value) -> Vec<IssueEvent> {
    let fields = &update["fields"];
    let at = change_text(&fields["System.ChangedDate"]["newValue"])
        .or_else(|| update["revisedDate"].as_str().map(str::to_owned))
        .unwrap_or_default();
    let actor = person_from(&update["revisedBy"]).unwrap_or_else(unknown_person);
    let update_id = update["id"].as_i64().unwrap_or_default();
    const TRACKED: &[&str] = &[
        "System.State",
        "System.AssignedTo",
        "Microsoft.VSTS.Common.Priority",
        "System.Title",
        "System.IterationPath",
        "System.Tags",
    ];
    TRACKED
        .iter()
        .filter_map(|field| {
            let (name, change) = typed_change(field, fields.get(*field)?)?;
            Some(IssueEvent { id: format!("{update_id}-{name}"), actor: actor.clone(), at: at.clone(), change })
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
/// iteration paths found from the user's teams, and the query needs no team. `closed_states` are the state names left out when closed issues
/// are off.
pub fn build_wiql(filter: &IssueFilter, closed_states: &[String], sprint_paths: Option<&[String]>) -> String {
    let mut clauses: Vec<String> = Vec::new();
    if let Some(project) = filter.project.as_deref().filter(|project| !project.is_empty()) {
        clauses.push(format!("[System.TeamProject] = {}", quote(project)));
    }
    clauses.push(match filter.scope {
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
    });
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

/// The ids in a WIQL answer.
pub fn wiql_ids(answer: &Value) -> Vec<i32> {
    answer["workItems"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| item["id"].as_i64().and_then(|id| i32::try_from(id).ok()))
        .collect()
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
    let list = ids.iter().map(i32::to_string).collect::<Vec<_>>().join(", ");
    format!("SELECT [System.Id] FROM WorkItems WHERE [System.Id] IN ({list}) ORDER BY [System.ChangedDate] DESC")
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

/// Whether a text is an identity id, such as `292f8b2f-1b67-6dc2-967d-925930be74ae`.
pub fn is_identity_id(text: &str) -> bool {
    let parts: Vec<&str> = text.split('-').collect();
    let lengths = [8, 4, 4, 4, 12];
    parts.len() == lengths.len()
        && parts.iter().zip(lengths).all(|(part, len)| part.len() == len && part.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// The text `System.AssignedTo` takes. Azure refuses an identity id there: it wants the sign-in name
/// of the person. An id is looked up in `people`, and the display name stands in when the person has
/// no sign-in name. Any other text is sent as it is.
pub fn assignee_value(raw: &str, people: &[IssuePerson]) -> String {
    if !is_identity_id(raw) {
        return raw.to_owned();
    }
    match people.iter().find(|person| person.id.eq_ignore_ascii_case(raw)) {
        Some(person) if !person.username.is_empty() => person.username.clone(),
        Some(person) => person.name.clone(),
        None => raw.to_owned(),
    }
}

// ---- JSON Patch ----

fn field_op(op: &str, field: &str, value: Value) -> Value {
    json!({ "op": op, "path": format!("/fields/{field}"), "value": value })
}

fn tags_text(labels: &[String]) -> String {
    labels.join("; ")
}

/// Whether an edit has to read the work item first: a parent change needs the relation to replace,
/// an estimate needs the field this process uses, and a cleared sprint needs the project root.
pub fn patch_needs_item(patch: &IssuePatch) -> bool {
    patch.estimate != Field::Keep || patch.parent_id != Field::Keep || patch.iteration == Field::Clear
}

/// The address Azure uses for a work item in a relation.
fn work_item_url(org_url: &str, id: i32) -> String {
    format!("{org_url}/_apis/wit/workItems/{id}")
}

/// Where the parent relation sits in the relations of a work item.
fn parent_index(item: &Value) -> Option<usize> {
    item["relations"]
        .as_array()?
        .iter()
        .position(|relation| relation["rel"].as_str() == Some("System.LinkTypes.Hierarchy-Reverse"))
}

/// The operations that move a work item under a parent, or detach it.
fn parent_operations(org_url: &str, item: &Value, parent: &Field<i32>) -> Vec<Value> {
    let current = parse_relations(item).parent;
    let mut ops = Vec::new();
    match parent {
        Field::Keep => {}
        Field::Clear => ops.extend(parent_index(item).map(remove_relation_operation)),
        Field::Set(id) if current == Some(*id) => {}
        Field::Set(id) => {
            ops.extend(parent_index(item).map(remove_relation_operation));
            ops.push(json!({
                "op": "add",
                "path": "/relations/-",
                "value": { "rel": "System.LinkTypes.Hierarchy-Reverse", "url": work_item_url(org_url, *id) },
            }));
        }
    }
    ops
}

fn remove_field_op(field: &str) -> Value {
    json!({ "op": "remove", "path": format!("/fields/{field}") })
}

/// The operations of an edit. Only fields that are set are sent. HTML is written for the
/// description, see `azure_markup`. `item` is the work item as it is now, with relations, and is
/// needed when `patch_needs_item` says so.
pub fn patch_operations(patch: &IssuePatch, org_url: &str, item: Option<&Value>) -> Vec<Value> {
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
    match &patch.assignee_id {
        Field::Keep => {}
        // An empty text is how Azure takes "nobody" for a person field.
        Field::Clear => ops.push(field_op("add", "System.AssignedTo", json!(""))),
        Field::Set(person) => ops.push(field_op("add", "System.AssignedTo", json!(person))),
    }
    match &patch.priority {
        Field::Keep => {}
        Field::Clear => ops.push(remove_field_op("Microsoft.VSTS.Common.Priority")),
        Field::Set(priority) => ops.push(field_op("add", "Microsoft.VSTS.Common.Priority", json!(priority))),
    }
    if let Some(labels) = &patch.labels {
        ops.push(field_op("add", "System.Tags", json!(tags_text(labels))));
    }
    match (&patch.iteration, item) {
        (Field::Set(path), _) => ops.push(field_op("add", "System.IterationPath", json!(path))),
        // The root iteration of a project has the name of the project.
        (Field::Clear, Some(item)) => {
            if let Some(project) = item["fields"]["System.TeamProject"].as_str() {
                ops.push(field_op("add", "System.IterationPath", json!(project)));
            }
        }
        _ => {}
    }
    if let Some(item) = item {
        match &patch.estimate {
            Field::Keep => {}
            Field::Clear => {
                let field = estimate_field(item);
                if !item["fields"][field].is_null() {
                    ops.push(remove_field_op(field));
                }
            }
            Field::Set(points) => ops.push(field_op("add", estimate_field(item), json!(points))),
        }
        ops.extend(parent_operations(org_url, item, &patch.parent_id));
    }
    ops
}

/// The operations that create a work item. Empty optional fields are left out.
pub fn create_operations(issue: &NewIssue, org_url: &str) -> Vec<Value> {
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
    if let Some(state) = issue.state.as_deref().filter(|state| !state.is_empty()) {
        ops.push(field_op("add", "System.State", json!(state)));
    }
    if let Some(iteration) = issue.iteration.as_deref().filter(|path| !path.is_empty()) {
        ops.push(field_op("add", "System.IterationPath", json!(iteration)));
    }
    if let Some(parent) = issue.parent_id {
        ops.extend(parent_operations(org_url, &json!({}), &Field::Set(parent)));
    }
    ops
}

/// The signed-in person from a `connectionData` answer.
pub fn me_from_connection(answer: &Value) -> Option<IssuePerson> {
    let user = &answer["authenticatedUser"];
    let id = user["id"].as_str()?.to_owned();
    let name = user["providerDisplayName"].as_str().or_else(|| user["customDisplayName"].as_str())?.to_owned();
    let username = user["properties"]["Account"]["$value"].as_str().unwrap_or_default().to_owned();
    Some(IssuePerson { id, name, username, avatar_url: None })
}

/// An attachment as markdown: a picture shows inline, any other file is a link.
pub fn attachment_markdown(file_name: &str, url: &str) -> String {
    let lower = file_name.to_lowercase();
    let picture = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].iter().any(|ext| lower.ends_with(&format!(".{ext}")));
    let label = file_name.replace(['[', ']'], "");
    if picture { format!("![{label}]({url})") } else { format!("[{label}]({url})") }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn filter(scope: IssueScope) -> IssueFilter {
        IssueFilter {
            scope,
            query: None,
            project: None,
            include_closed: true,
            states: Vec::new(),
            assignees: Vec::new(),
            labels: Vec::new(),
            priorities: Vec::new(),
            limit: 0,
            offset: 0,
        }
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
                "System.CommentCount": 3,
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
        assert_eq!(issue.comment_count, 3);
        assert_eq!(issue.child_count, None);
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

    fn person(id: &str, name: &str, username: &str) -> IssuePerson {
        IssuePerson { id: id.to_owned(), name: name.to_owned(), username: username.to_owned(), avatar_url: None }
    }

    #[test]
    fn an_identity_id_becomes_the_sign_in_name_for_assigned_to() {
        // The exact id Azure refused as "an unknown identity".
        let id = "292f8b2f-1b67-6dc2-967d-925930be74ae";
        assert!(is_identity_id(id));
        assert!(!is_identity_id("ada@example.com"));
        let people = vec![person(id, "Ada Lovelace", "ada@example.com"), person("x", "Bob", "bob@example.com")];
        assert_eq!(assignee_value(id, &people), "ada@example.com");
        assert_eq!(assignee_value(&id.to_uppercase(), &people), "ada@example.com");
        // No sign-in name: the display name stands in. Unknown ids and names pass through.
        let nameless = vec![person(id, "Ada Lovelace", "")];
        assert_eq!(assignee_value(id, &nameless), "Ada Lovelace");
        assert_eq!(assignee_value(id, &[]), id);
        assert_eq!(assignee_value("ada@example.com", &people), "ada@example.com");
        let patch = IssuePatch { assignee_id: Field::Set(assignee_value(id, &people)), ..Default::default() };
        let ops = patch_operations(&patch, ORG, None);
        assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.AssignedTo", "value": "ada@example.com"}));
    }

    #[test]
    fn sprint_queries_run_at_team_level_with_encoded_names() {
        assert_eq!(
            team_wiql_path("Bob's App", "Core Team/A", 5000),
            "Bob%27s%20App/Core%20Team%2FA/_apis/wit/wiql?$top=5000&api-version=7.1"
        );
        let answer = json!({"value": [
            {"id": "t1", "name": "Core Team", "projectName": "Shop", "projectId": "p1"},
            {"id": "t1", "name": "Core Team", "projectName": "Shop", "projectId": "p1"},
            {"id": "t2", "name": "Ops", "projectName": "Infra", "projectId": "p2"},
            {"id": "t3", "name": "Broken"}
        ]});
        let both = [("Shop".to_owned(), "Core Team".to_owned()), ("Infra".to_owned(), "Ops".to_owned())];
        assert_eq!(teams_from(&answer, None), both);
        assert_eq!(teams_from(&answer, Some("infra")), [("Infra".to_owned(), "Ops".to_owned())]);
    }

    #[test]
    fn the_ids_of_several_teams_are_united_without_repeats() {
        let lists = vec![vec![1, 2, 3], vec![9, 2, 8, 7], Vec::new()];
        assert_eq!(union_ids(&lists), [1, 9, 2, 3, 8, 7]);
        assert!(union_ids(&[]).is_empty());
        assert_eq!(
            order_ids_wiql(&[4, 5]),
            "SELECT [System.Id] FROM WorkItems WHERE [System.Id] IN (4, 5) ORDER BY [System.ChangedDate] DESC"
        );
        let answer = json!({"value": [{"path": "Shop\\Sprint 4"}, {"name": "no path"}]});
        assert_eq!(iteration_paths_from(&answer), ["Shop\\Sprint 4"]);
    }


    #[test]
    fn builds_wiql_per_scope() {
        let wiql = |scope: IssueScope| build_wiql(&filter(scope), &[], None);
        assert!(wiql(IssueScope::Assigned).contains("WHERE [System.AssignedTo] = @Me ORDER BY [System.ChangedDate] DESC"));
        assert!(wiql(IssueScope::Created).contains("[System.CreatedBy] = @Me"));
        assert!(wiql(IssueScope::Sprint).contains("[System.IterationPath] = @CurrentIteration"));
        assert!(wiql(IssueScope::Recent).contains("[System.ChangedDate] >= @Today - 14"));
        assert!(wiql(IssueScope::All).contains("[System.Id] > 0"));
    }

    #[test]
    fn the_scope_has_the_names_the_screens_send() {
        let scope: IssueScope = serde_json::from_str("\"sprint\"").unwrap();
        assert_eq!(scope, IssueScope::Sprint);
        assert!(serde_json::from_str::<IssueScope>("\"bogus\"").is_err());
    }

    #[test]
    fn wiql_filters_project_search_closed_and_sprint_paths() {
        let mut query = filter(IssueScope::Sprint);
        query.project = Some("Bob's App".to_owned());
        query.query = Some("log'in".to_owned());
        query.include_closed = false;
        let closed = vec!["Closed".to_owned(), "Removed".to_owned()];
        let paths = vec!["App\\Sprint 5".to_owned()];
        let wiql = build_wiql(&query, &closed, Some(&paths));
        assert_eq!(
            wiql,
            "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = 'Bob''s App' AND ([System.IterationPath] UNDER 'App\\Sprint 5') AND [System.State] NOT IN ('Closed', 'Removed') AND [System.Title] CONTAINS 'log''in' ORDER BY [System.ChangedDate] DESC"
        );
    }

    #[test]
    fn wiql_filters_state_assignee_label_and_priority_on_the_host() {
        let mut query = filter(IssueScope::All);
        query.states = vec!["Active".to_owned(), "New".to_owned()];
        query.assignees = vec!["ada@example.com".to_owned(), String::new()];
        query.labels = vec!["bug".to_owned(), "it's".to_owned()];
        query.priorities = vec![1, 0, 2];
        let wiql = build_wiql(&query, &[], None);
        assert!(wiql.contains("[System.State] IN ('Active', 'New')"));
        assert!(wiql.contains("([System.AssignedTo] IN ('ada@example.com') OR [System.AssignedTo] = '')"));
        assert!(wiql.contains("([System.Tags] CONTAINS 'bug' OR [System.Tags] CONTAINS 'it''s')"));
        assert!(wiql.contains("([Microsoft.VSTS.Common.Priority] IN (1, 2) OR [Microsoft.VSTS.Common.Priority] = '')"));
        // Empty filters add nothing.
        let plain = build_wiql(&filter(IssueScope::All), &[], None);
        assert!(!plain.contains("System.State") && !plain.contains("Tags") && !plain.contains("Priority"));
    }

    #[test]
    fn closed_states_come_from_the_categories_of_the_process() {
        let states = vec![
            IssueState { name: "Active".to_owned(), category: StatusCategory::Started },
            IssueState { name: "Shipped".to_owned(), category: StatusCategory::Done },
            IssueState { name: "closed".to_owned(), category: StatusCategory::Done },
            IssueState { name: "Wont Fix".to_owned(), category: StatusCategory::Canceled },
        ];
        let names = closed_names(&states);
        assert!(names.contains(&"Shipped".to_owned()) && names.contains(&"Wont Fix".to_owned()));
        assert!(!names.contains(&"Active".to_owned()));
        // The default "Closed" is kept once, whatever its case.
        assert_eq!(names.iter().filter(|name| name.eq_ignore_ascii_case("closed")).count(), 1);
    }

    #[test]
    fn pages_are_cut_from_the_ids() {
        let ids: Vec<i32> = (1..=450).collect();
        assert_eq!(page_of(&ids, 0, 0).len(), 200);
        assert_eq!(page_of(&ids, 200, 200), &ids[200..400]);
        assert_eq!(page_of(&ids, 400, 200).len(), 50);
        assert!(page_of(&ids, 900, 200).is_empty());
        // No page is longer than the largest page.
        assert_eq!(page_of(&ids, 0, 10_000).len(), 400);
        assert_eq!(page_of(&ids, 0, 5).len(), 5);
    }

    #[test]
    fn reads_ids_from_a_wiql_answer() {
        let answer = json!({"workItems": [{"id": 5, "url": "x"}, {"id": 9, "url": "y"}]});
        assert_eq!(wiql_ids(&answer), [5, 9]);
        assert!(wiql_ids(&json!({})).is_empty());
    }

    const ORG: &str = "https://dev.azure.com/o";

    #[test]
    fn builds_a_patch() {
        let patch = IssuePatch {
            title: Some("New".to_owned()),
            description: Some("**hi**".to_owned()),
            state: Some("Active".to_owned()),
            assignee_id: Field::Set("ada@example.com".to_owned()),
            priority: Field::Set(2),
            labels: Some(vec!["a".to_owned(), "b".to_owned()]),
            iteration: Field::Set("P\\S1".to_owned()),
            ..Default::default()
        };
        let ops = patch_operations(&patch, ORG, None);
        assert_eq!(ops.len(), 7);
        assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.Title", "value": "New"}));
        assert_eq!(ops[1]["value"], "<p><strong>hi</strong></p>");
        assert_eq!(ops[3], json!({"op": "add", "path": "/fields/System.AssignedTo", "value": "ada@example.com"}));
        assert_eq!(ops[5]["value"], "a; b");
        assert!(patch_operations(&IssuePatch::default(), ORG, None).is_empty());
    }

    #[test]
    fn a_field_says_whether_to_keep_clear_or_set() {
        // Nothing sent keeps everything. A clear and a set both name themselves.
        let kept: IssuePatch = serde_json::from_str("{}").unwrap();
        assert_eq!(kept.priority, Field::Keep);
        let patch: IssuePatch = serde_json::from_str(
            r#"{"assigneeId": {"op": "clear"}, "priority": {"op": "set", "value": 3}, "estimate": {"op": "keep"}}"#,
        )
        .unwrap();
        assert_eq!(patch.assignee_id, Field::Clear);
        assert_eq!(patch.priority, Field::Set(3));
        assert_eq!(patch.estimate, Field::Keep);
        let ops = patch_operations(&patch, ORG, None);
        assert_eq!(ops[0], json!({"op": "add", "path": "/fields/System.AssignedTo", "value": ""}));
        let none = IssuePatch { priority: Field::Clear, ..Default::default() };
        assert_eq!(
            patch_operations(&none, ORG, None),
            [json!({"op": "remove", "path": "/fields/Microsoft.VSTS.Common.Priority"})]
        );
        // Priority 0 is a value of its own now, not a way to clear.
        let zero = IssuePatch { priority: Field::Set(0), ..Default::default() };
        assert_eq!(patch_operations(&zero, ORG, None)[0]["op"], "add");
    }

    #[test]
    fn the_estimate_goes_to_the_field_the_process_uses() {
        assert_eq!(estimate_field(&work_item()), "Microsoft.VSTS.Scheduling.Effort");
        let story = json!({"fields": {"System.WorkItemType": "User Story"}});
        assert_eq!(estimate_field(&story), "Microsoft.VSTS.Scheduling.StoryPoints");
        let requirement = json!({"fields": {"System.WorkItemType": "Requirement"}});
        assert_eq!(estimate_field(&requirement), "Microsoft.VSTS.Scheduling.Size");
        let task = json!({"fields": {"System.WorkItemType": "Task"}});
        assert_eq!(estimate_field(&task), "Microsoft.VSTS.Scheduling.Effort");
        let set = IssuePatch { estimate: Field::Set(8.0), ..Default::default() };
        assert!(patch_needs_item(&set));
        let ops = patch_operations(&set, ORG, Some(&story));
        assert_eq!(ops, [json!({"op": "add", "path": "/fields/Microsoft.VSTS.Scheduling.StoryPoints", "value": 8.0})]);
        let clear = IssuePatch { estimate: Field::Clear, ..Default::default() };
        let ops = patch_operations(&clear, ORG, Some(&work_item()));
        assert_eq!(ops, [json!({"op": "remove", "path": "/fields/Microsoft.VSTS.Scheduling.Effort"})]);
        // Nothing to remove when no estimate field has a value.
        assert!(patch_operations(&clear, ORG, Some(&story)).is_empty());
    }

    #[test]
    fn a_cleared_sprint_goes_back_to_the_project_root() {
        let clear = IssuePatch { iteration: Field::Clear, ..Default::default() };
        assert!(patch_needs_item(&clear));
        let ops = patch_operations(&clear, ORG, Some(&work_item()));
        assert_eq!(ops, [json!({"op": "add", "path": "/fields/System.IterationPath", "value": "Shop & Co"})]);
    }

    #[test]
    fn moves_and_detaches_a_parent() {
        let item = json!({"relations": [
            {"rel": "AttachedFile", "url": "https://x"},
            {"rel": "System.LinkTypes.Hierarchy-Reverse", "url": "https://dev.azure.com/o/_apis/wit/workItems/7"}
        ]});
        let set = |id| IssuePatch { parent_id: Field::Set(id), ..Default::default() };
        let ops = patch_operations(&set(9), ORG, Some(&item));
        assert_eq!(ops[0], json!({"op": "remove", "path": "/relations/1"}));
        assert_eq!(ops[1]["path"], "/relations/-");
        assert_eq!(ops[1]["value"]["rel"], "System.LinkTypes.Hierarchy-Reverse");
        assert_eq!(ops[1]["value"]["url"], "https://dev.azure.com/o/_apis/wit/workItems/9");
        // The same parent is no change. No parent yet needs no removal.
        assert!(patch_operations(&set(7), ORG, Some(&item)).is_empty());
        assert_eq!(patch_operations(&set(9), ORG, Some(&json!({}))).len(), 1);
        let clear = IssuePatch { parent_id: Field::Clear, ..Default::default() };
        assert_eq!(patch_operations(&clear, ORG, Some(&item)), [json!({"op": "remove", "path": "/relations/1"})]);
        assert!(patch_operations(&clear, ORG, Some(&json!({}))).is_empty());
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
            state: None,
            iteration: None,
            parent_id: None,
        };
        let ops = create_operations(&issue, ORG);
        assert_eq!(ops.len(), 2);
        assert_eq!(ops[1]["path"], "/fields/System.Tags");
    }

    #[test]
    fn create_sets_state_sprint_and_parent_without_a_second_call() {
        let issue = NewIssue {
            project: "P".to_owned(),
            kind: "Task".to_owned(),
            title: "T".to_owned(),
            description: String::new(),
            assignee_id: None,
            priority: None,
            labels: Vec::new(),
            state: Some("Active".to_owned()),
            iteration: Some("P\\Sprint 2".to_owned()),
            parent_id: Some(12),
        };
        let ops = create_operations(&issue, ORG);
        assert_eq!(ops[1], json!({"op": "add", "path": "/fields/System.State", "value": "Active"}));
        assert_eq!(ops[2]["path"], "/fields/System.IterationPath");
        assert_eq!(ops[3]["path"], "/relations/-");
        assert_eq!(ops[3]["value"]["url"], "https://dev.azure.com/o/_apis/wit/workItems/12");
        let blank = NewIssue { state: Some(String::new()), iteration: Some(String::new()), parent_id: None, ..issue };
        assert_eq!(create_operations(&blank, ORG).len(), 1);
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
    fn maps_updates_to_typed_events() {
        let updates = json!({"value": [
            {"id": 1, "rev": 1, "revisedBy": {"displayName": "Ada"}, "fields": {"System.State": {"newValue": "New"}}},
            {"id": 2, "rev": 2, "revisedDate": "2026-11-02T00:00:00Z",
             "revisedBy": {"displayName": "Ada", "id": "g1", "uniqueName": "ada@x"},
             "fields": {
                "System.State": {"oldValue": "New", "newValue": "Active"},
                "System.AssignedTo": {"newValue": {"displayName": "Bob", "id": "g2"}},
                "System.Rev": {"oldValue": 1, "newValue": 2},
                "System.ChangedDate": {"oldValue": "2026-11-01T00:00:00Z", "newValue": "2026-11-02T01:00:00Z"},
                "System.Title": {"oldValue": "Same", "newValue": "Same"},
                "Microsoft.VSTS.Common.Priority": {"oldValue": 3, "newValue": 2},
                "System.Tags": {"oldValue": "web; old", "newValue": "web; bug"}
             }}
        ]});
        let events = events_from(&updates);
        assert_eq!(events.len(), 4);
        assert!(matches!(&events[0].change, IssueChange::State { from, to }
            if from.as_deref() == Some("New") && to.as_deref() == Some("Active")));
        assert_eq!(events[0].at, "2026-11-02T01:00:00Z");
        assert_eq!(events[0].id, "2-state");
        assert!(matches!(&events[1].change, IssueChange::Assignee { from: None, to: Some(person) } if person.name == "Bob"));
        assert!(matches!(events[2].change, IssueChange::Priority { from: 3, to: 2 }));
        assert!(matches!(&events[3].change, IssueChange::Labels { added, removed }
            if added == &["bug"] && removed == &["old"]));
    }

    #[test]
    fn a_change_that_changes_nothing_is_not_an_event() {
        let same_person = json!({"oldValue": {"displayName": "Bob", "id": "g2"}, "newValue": {"displayName": "Bob B.", "id": "g2"}});
        assert!(typed_change("System.AssignedTo", &same_person).is_none());
        let same_tags = json!({"oldValue": "a; b", "newValue": "b ; a"});
        assert!(typed_change("System.Tags", &same_tags).is_none());
        let unset = json!({"oldValue": 9, "newValue": null});
        assert!(typed_change("Microsoft.VSTS.Common.Priority", &unset).is_none());
        assert!(typed_change("System.Rank", &json!({"oldValue": 1, "newValue": 2})).is_none());
        // Priority removed is a change to "none".
        let removed = json!({"oldValue": 2, "newValue": null});
        assert!(matches!(
            typed_change("Microsoft.VSTS.Common.Priority", &removed).unwrap().1,
            IssueChange::Priority { from: 2, to: 0 }
        ));
    }

    #[test]
    fn reads_the_signed_in_person_and_builds_attachment_markdown() {
        let answer = json!({"authenticatedUser": {
            "id": "g1", "providerDisplayName": "Ada Lovelace",
            "properties": {"Account": {"$type": "System.String", "$value": "ada@example.com"}}}});
        let me = me_from_connection(&answer).unwrap();
        assert_eq!((me.id.as_str(), me.username.as_str()), ("g1", "ada@example.com"));
        assert!(me_from_connection(&json!({})).is_none());
        assert_eq!(attachment_markdown("shot.PNG", "https://x/a"), "![shot.PNG](https://x/a)");
        assert_eq!(attachment_markdown("report [v2].pdf", "https://x/b"), "[report v2.pdf](https://x/b)");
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
    fn finds_work_items_in_branch_names() {
        assert_eq!(branch_work_item_ids("feature/1234-new-login"), [1234]);
        assert_eq!(branch_work_item_ids("users/ana/bug-512"), [512]);
        assert_eq!(branch_work_item_ids("1234_fix"), [1234]);
        assert_eq!(branch_work_item_ids("feat/101-and-202-and-101"), [101, 202]);
        assert!(branch_work_item_ids("release/v2.10").is_empty());
        assert!(branch_work_item_ids("step-1").is_empty());
        assert!(branch_work_item_ids("fix/12345678").is_empty());
        assert!(branch_work_item_ids("abc123").is_empty());
        assert!(branch_work_item_ids("hotfix/2026-11-20").is_empty());
        assert!(branch_work_item_ids("hotfix/20261120-cleanup").is_empty());
        assert_eq!(branch_work_item_ids("hotfix/2026-11-20-bug-4411"), [4411]);
    }

    #[test]
    fn candidates_come_from_text_commits_and_branch_without_repeats() {
        let commits = vec!["Fix retry\n\nRelated work items: #7, #8".to_owned(), "More #7".to_owned()];
        let found = suggestion_candidates("Retry (#5)", "Closes AB#6", &commits, "feat/900-retry", &[8]);
        assert_eq!(found, [5, 6, 7, 900]);
    }

    #[test]
    fn candidates_are_capped() {
        let text: String = (1..=30).map(|n| format!("#{n} ")).collect();
        assert_eq!(suggestion_candidates(&text, "", &[], "", &[]).len(), SUGGESTION_CAP);
        assert!(suggestion_candidates("", "", &[], "main", &[]).is_empty());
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

    // ---- delete, restore and linked pull requests ----

    #[test]
    fn delete_goes_to_the_recycle_bin_unless_destroy_is_set() {
        assert_eq!(
            delete_path("Shop & Co", 42, false, "7.1"),
            "Shop%20%26%20Co/_apis/wit/workitems/42?api-version=7.1"
        );
        assert_eq!(
            delete_path("Shop", 42, true, "7.1"),
            "Shop/_apis/wit/workitems/42?destroy=true&api-version=7.1"
        );
    }

    #[test]
    fn restore_and_recycle_bin_requests_are_built() {
        assert_eq!(restore_body(), json!({ "IsDeleted": false }));
        assert_eq!(
            recycle_bin_path("Shop", Some(7), "7.1"),
            "Shop/_apis/wit/recyclebin/7?api-version=7.1"
        );
        assert_eq!(recycle_bin_path("Shop", None, "7.1"), "Shop/_apis/wit/recyclebin?api-version=7.1");
        assert_eq!(
            recycle_bin_details_path("Shop", &[3, 9], "7.1"),
            "Shop/_apis/wit/recyclebin?ids=3,9&api-version=7.1"
        );
    }

    #[test]
    fn reads_deleted_items_from_a_detail_answer() {
        let answer = json!({ "count": 3, "value": [
            {
                "id": 12, "name": "Old login bug", "type": "Bug", "project": "Shop",
                "deletedBy": "Sam Rivera <sam@example.com>", "deletedDate": "2026-11-30T09:00:00Z"
            },
            {
                "id": "13", "name": "Second", "type": "Task",
                "deletedBy": { "displayName": "Alex Kim" }, "deletedDate": "2026-11-29T09:00:00Z"
            },
            { "id": 14, "code": 200 }
        ]});
        let found = deleted_from(1, "Fallback", &answer);
        // The entry with no title is left out.
        assert_eq!(found.len(), 2);
        assert_eq!(found[0].key, "#12");
        assert_eq!(found[0].project, "Shop");
        assert_eq!(found[0].deleted_by.as_deref(), Some("Sam Rivera"));
        assert_eq!(found[1].id, 13);
        assert_eq!(found[1].project, "Fallback");
        assert_eq!(found[1].deleted_by.as_deref(), Some("Alex Kim"));
        assert!(deleted_from(1, "Shop", &json!({ "count": 0, "value": [] })).is_empty());
    }

    #[test]
    fn a_list_that_names_only_ids_reads_no_item_but_gives_the_ids() {
        let answer = json!({ "count": 2, "value": [
            { "id": 21, "url": "https://dev.azure.com/o/p/_apis/wit/recycleBin/21" },
            { "id": 22, "url": "https://dev.azure.com/o/p/_apis/wit/recycleBin/22" }
        ]});
        assert!(deleted_from(1, "Shop", &answer).is_empty());
        assert_eq!(pull_work_item_ids(&answer), [21, 22]);
    }

    #[test]
    fn reads_one_deleted_item_with_its_resource() {
        let answer = json!({
            "id": 31, "code": 200, "name": "Fix the footer", "type": "Task", "project": "Shop",
            "deletedBy": "Sam Rivera <sam@example.com>", "deletedDate": "2026-12-01T08:30:00Z",
            "resource": { "id": 31, "fields": { "System.Title": "Fix the footer" } }
        });
        let found = deleted_from(4, "Fallback", &answer);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].instance_id, 4);
        assert_eq!(found[0].id, 31);
        assert_eq!(found[0].title, "Fix the footer");
        assert_eq!(found[0].deleted_at, "2026-12-01T08:30:00Z");
        // A read that failed names no title and no item.
        assert!(deleted_from(4, "Shop", &json!({ "id": 32, "code": 404 })).is_empty());
        assert!(deleted_from(4, "Shop", &json!(null)).is_empty());
    }

    #[test]
    fn restore_and_destroy_share_the_item_path_of_the_bin() {
        // Restore is a PATCH with the body, Delete permanently is a DELETE with none. Both name the
        // same address, and the project is encoded.
        let path = recycle_bin_path("Shop & Co", Some(8), "7.1");
        assert_eq!(path, "Shop%20%26%20Co/_apis/wit/recyclebin/8?api-version=7.1");
        assert_ne!(path, delete_path("Shop & Co", 8, true, "7.1"));
        assert_eq!(restore_body().to_string(), r#"{"IsDeleted":false}"#);
    }

    fn pull_link(id: i32) -> Value {
        json!({
            "rel": "ArtifactLink",
            "url": format!("vstfs:///Git/PullRequestId/proj-guid%2Frepo-guid%2F{id}"),
            "attributes": { "name": "Pull Request" }
        })
    }

    #[test]
    fn counts_the_linked_pull_requests_of_a_list_row() {
        let mut item = work_item();
        item["relations"] = json!([
            pull_link(5),
            pull_link(5),
            pull_link(9),
            {
                "rel": "ArtifactLink",
                "url": "vstfs:///Git/Commit/proj-guid%2Frepo-guid%2Fabc123",
                "attributes": { "name": "Fixed in Commit" }
            },
            { "rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://x/_apis/wit/workItems/50" },
            { "rel": "System.LinkTypes.Hierarchy-Forward", "url": "https://x/_apis/wit/workItems/51" }
        ]);
        let issue = issue_from(1, "https://dev.azure.com/o", &item, &[]).unwrap();
        // A request linked twice counts once, and a commit is not a request.
        assert_eq!(issue.linked_requests, 2);
        assert_eq!(issue.request_ids, [5, 9]);
        assert_eq!(issue.request_state, RequestState::Unknown);
        assert_eq!(issue.child_count, Some(2));
    }

    #[test]
    fn a_row_read_without_relations_has_no_requests_and_no_child_count() {
        let issue = issue_from(1, "https://dev.azure.com/o", &work_item(), &[]).unwrap();
        assert_eq!(issue.linked_requests, 0);
        assert!(issue.request_ids.is_empty());
        assert_eq!(issue.request_state, RequestState::None);
        assert_eq!(issue.child_count, None);
        let mut empty = work_item();
        empty["relations"] = json!([]);
        let issue = issue_from(1, "https://dev.azure.com/o", &empty, &[]).unwrap();
        assert_eq!(issue.request_state, RequestState::None);
        assert_eq!(issue.child_count, Some(0));
    }

    #[test]
    fn maps_the_status_of_a_pull_request() {
        assert_eq!(request_state_of(&json!({ "status": "active" })), RequestState::Open);
        assert_eq!(request_state_of(&json!({ "status": "completed" })), RequestState::Merged);
        assert_eq!(request_state_of(&json!({ "status": "abandoned" })), RequestState::Closed);
        assert_eq!(request_state_of(&json!({})), RequestState::Open);
    }

    #[test]
    fn one_state_stands_for_many_requests() {
        use RequestState::*;
        assert_eq!(state_of_requests(&[], 0), None);
        assert_eq!(state_of_requests(&[Closed, Merged], 2), Merged);
        assert_eq!(state_of_requests(&[Closed, Open, Merged], 3), Open);
        assert_eq!(state_of_requests(&[Closed], 1), Closed);
        // A request that is not known leaves the answer open to doubt, unless one is open.
        assert_eq!(state_of_requests(&[Merged], 2), Unknown);
        assert_eq!(state_of_requests(&[Open], 2), Open);
        assert_eq!(state_of_requests(&[], 2), Unknown);
    }

    #[test]
    fn tallies_the_reviewers_of_a_pull_request() {
        let pull = json!({ "reviewers": [
            { "displayName": "A", "vote": 10 },
            { "displayName": "B", "vote": 5 },
            { "displayName": "C", "vote": -10 },
            { "displayName": "D", "vote": 0, "isRequired": true },
            { "displayName": "E", "vote": 0 },
            { "displayName": "Team", "vote": 0, "isRequired": true, "isContainer": true }
        ]});
        assert_eq!(reviewer_tally(&pull), ReviewerTally { approved: 2, rejected: 1, waiting: 1 });
        assert_eq!(reviewer_tally(&json!({})), ReviewerTally::default());
    }
}
