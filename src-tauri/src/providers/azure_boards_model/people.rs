use serde_json::Value;

use crate::providers::issues::IssuePerson;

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

/// The signed-in person from a `connectionData` answer.
pub fn me_from_connection(answer: &Value) -> Option<IssuePerson> {
    let user = &answer["authenticatedUser"];
    let id = user["id"].as_str()?.to_owned();
    let name = user["providerDisplayName"].as_str().or_else(|| user["customDisplayName"].as_str())?.to_owned();
    let username = user["properties"]["Account"]["$value"].as_str().unwrap_or_default().to_owned();
    Some(IssuePerson { id, name, username, avatar_url: None })
}
