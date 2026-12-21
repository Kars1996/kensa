use serde_json::Value;

use crate::providers::issues::{IssueState, StatusCategory};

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

/// The category of a state, from the states of its type. A state the type does not list is guessed.
pub fn category_in(states: &[IssueState], name: &str) -> StatusCategory {
    states
        .iter()
        .find(|state| state.name.eq_ignore_ascii_case(name))
        .map_or_else(|| category_from_name(name), |state| state.category)
}

/// The state to move a work item to when its work is finished: the first one in a done category.
pub fn done_state(states: &[IssueState]) -> Option<&str> {
    states
        .iter()
        .find(|state| state.category == StatusCategory::Done)
        .map(|state| state.name.as_str())
}

/// The JSON Patch that moves a work item to `state`.
pub fn state_operation(state: &str) -> Value {
    serde_json::json!({ "op": "add", "path": "/fields/System.State", "value": state })
}
