use serde_json::{json, Value};

use crate::providers::issues::DeletedIssue;
use crate::util::percent_encode;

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
