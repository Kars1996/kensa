use serde_json::Value;

use crate::providers::azure_markup::html_to_markdown;
use crate::providers::issues::{IssueChange, IssueComment, IssueEvent};

use super::people::{person_from, unknown_person};
use super::states::priority_from_azure;
use super::work_items::labels_from;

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
pub(super) fn typed_change(field: &str, change: &Value) -> Option<(&'static str, IssueChange)> {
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

/// Azure says in `format` whether the text of a comment is Markdown or HTML. Old comments have no
/// format, which means HTML.
pub fn is_markdown_comment(comment: &Value) -> bool {
    comment["format"].as_str().is_some_and(|format| format.eq_ignore_ascii_case("markdown"))
}

pub fn comment_from(comment: &Value) -> Option<IssueComment> {
    let id = comment["id"].as_i64().or_else(|| comment["commentId"].as_i64())?;
    let text = comment["text"].as_str().unwrap_or_default();
    let body = if is_markdown_comment(comment) {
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
