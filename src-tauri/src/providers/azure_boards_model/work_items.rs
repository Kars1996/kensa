use serde_json::Value;

use crate::providers::azure_markup::html_to_markdown;
use crate::providers::issues::{
    Issue, IssueLabel, IssueState, RequestState, ReviewerTally, summarize_states,
};
use crate::util::percent_encode;

use super::people::person_from;
use super::relations::{parse_relations, Relations};
use super::states::{category_in, priority_from_azure};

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

pub(super) const DESCRIPTION: &str = "System.Description";

pub fn web_url(org_url: &str, project: &str, id: i32) -> String {
    format!("{org_url}/{}/_workitems/edit/{id}", percent_encode(project))
}

pub(super) fn labels_from(tags: &str) -> Vec<IssueLabel> {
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

/// The description of a work item as Markdown.
pub fn description_of(item: &Value) -> String {
    html_to_markdown(item["fields"][DESCRIPTION].as_str().unwrap_or_default())
}

/// The address Azure uses for a work item in a relation.
pub(super) fn work_item_url(org_url: &str, id: i32) -> String {
    format!("{org_url}/_apis/wit/workItems/{id}")
}

/// An attachment as markdown: a picture shows inline, any other file is a link.
pub fn attachment_markdown(file_name: &str, url: &str) -> String {
    let lower = file_name.to_lowercase();
    let picture = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].iter().any(|ext| lower.ends_with(&format!(".{ext}")));
    let label = file_name.replace(['[', ']'], "");
    if picture { format!("![{label}]({url})") } else { format!("[{label}]({url})") }
}
