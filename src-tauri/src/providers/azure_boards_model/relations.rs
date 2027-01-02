use serde_json::{json, Value};

use crate::providers::issues::{IssueAttachment, IssueLink, IssueLinkKind};
use crate::util::percent_encode;

use super::work_items::work_item_url;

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
    pub links: Vec<IssueLink>,
    pub attachments: Vec<IssueAttachment>,
}

/// Azure's names for the links between work items that are not parent and child.
const LINK_KINDS: &[(&str, IssueLinkKind)] = &[
    ("System.LinkTypes.Related", IssueLinkKind::Related),
    ("System.LinkTypes.Dependency-Reverse", IssueLinkKind::Predecessor),
    ("System.LinkTypes.Dependency-Forward", IssueLinkKind::Successor),
    ("System.LinkTypes.Duplicate-Forward", IssueLinkKind::Duplicate),
    ("System.LinkTypes.Duplicate-Reverse", IssueLinkKind::DuplicateOf),
];

fn link_kind(relation: &Value) -> Option<IssueLinkKind> {
    let name = relation["rel"].as_str()?;
    LINK_KINDS.iter().find(|(known, _)| *known == name).map(|(_, kind)| *kind)
}

fn link_of(relation: &Value) -> Option<IssueLink> {
    Some(IssueLink { kind: link_kind(relation)?, id: trailing_id(relation["url"].as_str()?)? })
}

/// The operation that links a work item to another, or `None` when the link is there already.
pub fn add_link_operation(item: &Value, org_url: &str, link: IssueLink) -> Option<Value> {
    if link_index(item, link).is_some() {
        return None;
    }
    let (name, _) = LINK_KINDS.iter().find(|(_, kind)| *kind == link.kind)?;
    Some(json!({
        "op": "add",
        "path": "/relations/-",
        "value": { "rel": name, "url": work_item_url(org_url, link.id) },
    }))
}

/// Where a link to another work item sits in the relations.
pub fn link_index(item: &Value, link: IssueLink) -> Option<usize> {
    item["relations"].as_array()?.iter().position(|relation| link_of(relation) == Some(link))
}

/// An attached file. The address of Azure's store shows the file only with its name in it.
fn attachment(relation: &Value) -> Option<IssueAttachment> {
    let url = relation["url"].as_str()?;
    let name = relation["attributes"]["name"].as_str()?;
    Some(IssueAttachment {
        name: name.to_owned(),
        web_url: format!("{url}?fileName={}", percent_encode(name)),
        size: relation["attributes"]["resourceSize"].as_u64().and_then(|size| u32::try_from(size).ok()),
    })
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
            "AttachedFile" => relations.attachments.extend(attachment(relation)),
            _ => relations.links.extend(link_of(relation)),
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
