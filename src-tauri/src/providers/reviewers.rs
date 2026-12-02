//! What the review panel of a request asks for, kept apart from any one host.

use serde::Deserialize;
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::providers::gitlab::Person;

/// A person picked in the panel. `id` is what a host adds by: a GitLab user id or an Azure identity
/// id. `username` is how the page lists them, and it is the GitHub login (or `org/team`).
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PersonRef {
    pub id: String,
    pub username: String,
}

/// What to do with one reviewer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ReviewerAction {
    /// Ask for a review.
    Add,
    /// Take the request back.
    Remove,
    /// Mark the reviewer as required or optional. Azure DevOps only.
    SetRequired,
}

/// Whether text looks like a GUID, the form of an Azure identity id.
pub fn is_guid(text: &str) -> bool {
    text.len() == 36
        && text.char_indices().all(|(index, c)| match index {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        })
}

/// The GitLab user ids a request should hold after adding or removing `person`. GitLab replaces
/// the whole list, so the current people go back with the change.
pub fn next_ids(current: &[Person], add: bool, person: &PersonRef) -> AppResult<Vec<i32>> {
    let same = |item: &Person| {
        item.username.eq_ignore_ascii_case(&person.username) || item.id.to_string() == person.id
    };
    let mut ids: Vec<i32> = current.iter().filter(|item| !(!add && same(item))).map(|item| item.id).collect();
    if add && !current.iter().any(same) {
        let id: i32 = person
            .id
            .parse()
            .map_err(|_| AppError::InvalidInput(format!("{} is not a GitLab user id.", person.id)))?;
        ids.push(id);
    }
    Ok(ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn person(id: i32, username: &str) -> Person {
        Person { id, name: username.to_owned(), username: username.to_owned(), avatar_url: None }
    }

    fn picked(id: &str, username: &str) -> PersonRef {
        PersonRef { id: id.to_owned(), username: username.to_owned() }
    }

    #[test]
    fn adding_keeps_the_people_already_there() {
        let ids = next_ids(&[person(1, "ada")], true, &picked("2", "bo")).unwrap();
        assert_eq!(ids, vec![1, 2]);
    }

    #[test]
    fn adding_twice_adds_once() {
        let ids = next_ids(&[person(1, "ada")], true, &picked("1", "ada")).unwrap();
        assert_eq!(ids, vec![1]);
    }

    #[test]
    fn removing_matches_by_name_without_case() {
        let ids = next_ids(&[person(1, "ada"), person(2, "bo")], false, &picked("9", "ADA")).unwrap();
        assert_eq!(ids, vec![2]);
    }

    #[test]
    fn a_login_is_not_a_gitlab_id() {
        assert!(next_ids(&[], true, &picked("ada", "ada")).is_err());
    }

    #[test]
    fn tells_a_guid_from_an_email() {
        assert!(is_guid("11111111-1111-1111-1111-111111111111"));
        assert!(!is_guid("ada@contoso.com"));
    }
}
