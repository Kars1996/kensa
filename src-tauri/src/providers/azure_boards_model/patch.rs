use serde_json::{json, Value};

use crate::providers::issues::{Field, IssuePatch, NewIssue};

use super::fields::{DESCRIPTION, field_value, text_operations};
use super::relations::{add_link_operation, link_index, parse_relations, remove_relation_operation};
use super::work_items::{estimate_field, work_item_url};

fn field_op(op: &str, field: &str, value: Value) -> Value {
    json!({ "op": op, "path": format!("/fields/{field}"), "value": value })
}

fn tags_text(labels: &[String]) -> String {
    labels.join("; ")
}

/// Whether an edit has to read the work item first: a parent or link change needs the relations,
/// an estimate needs the field this process uses, a cleared sprint needs the project root, and a
/// long text needs the format it is kept in.
pub fn patch_needs_item(patch: &IssuePatch) -> bool {
    patch.description.is_some()
        || !patch.texts.is_empty()
        || patch.link.is_some()
        || patch.unlink.is_some()
        || patch.estimate != Field::Keep
        || patch.parent_id != Field::Keep
        || patch.iteration == Field::Clear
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

/// The operations of an edit. Only fields that are set are sent. `item` is the work item as it is
/// now, with relations, and is needed when `patch_needs_item` says so.
pub fn patch_operations(patch: &IssuePatch, org_url: &str, item: Option<&Value>) -> Vec<Value> {
    let mut ops = Vec::new();
    if let Some(title) = &patch.title {
        ops.push(field_op("add", "System.Title", json!(title)));
    }
    if let Some(description) = &patch.description {
        ops.extend(text_operations(item, DESCRIPTION, description));
    }
    for text in &patch.texts {
        ops.extend(text_operations(item, &text.field, &text.body));
    }
    // The type goes before the state, so a state of the new type is checked against the new type.
    if let Some(kind) = &patch.kind {
        ops.push(field_op("add", "System.WorkItemType", json!(kind)));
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
        ops.extend(patch.link.and_then(|link| add_link_operation(item, org_url, link)));
        ops.extend(patch.unlink.and_then(|link| link_index(item, link)).map(remove_relation_operation));
    }
    for change in &patch.fields {
        ops.push(match field_value(change) {
            Some(value) => field_op("add", &change.field, value),
            None => remove_field_op(&change.field),
        });
    }
    ops
}

/// The operations that create a work item. Empty optional fields are left out. `description_field`
/// is where the type keeps its description.
pub fn create_operations(issue: &NewIssue, org_url: &str, description_field: &str) -> Vec<Value> {
    let mut ops = vec![field_op("add", "System.Title", json!(issue.title))];
    if !issue.description.trim().is_empty() {
        ops.extend(text_operations(None, description_field, &issue.description));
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
