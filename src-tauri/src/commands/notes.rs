use serde::Serialize;
use specta::Type;
use tauri::State;

use crate::commands::inbox::{api_for, azure_target, github_target, host_of, user_id_for};
use crate::error::AppError;
use crate::providers::azure;
use crate::providers::github_pulls;
use crate::providers::gitlab::Person;
use crate::providers::host::HostKind;
use crate::providers::azure_pulls;
use crate::providers::gitlab;
use crate::state::AppState;
use crate::store::instances;

type CommandResult<T> = Result<T, AppError>;

/// The reactions GitHub has, as the GitLab name and the GitHub name. GitLab accepts any emoji.
const REACTIONS: [(&str, &str); 8] = [
    ("thumbsup", "+1"),
    ("thumbsdown", "-1"),
    ("smile", "laugh"),
    ("tada", "hooray"),
    ("heart", "heart"),
    ("eyes", "eyes"),
    ("confused", "confused"),
    ("rocket", "rocket"),
];

/// The only reaction on Azure DevOps. It is its own name, as it is neither a GitLab nor a GitHub one.
const AZURE_LIKE: &str = "like";

/// One kind of reaction on a comment.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Reaction {
    /// The GitLab name, such as `thumbsup`. GitHub names are mapped to it.
    pub name: String,
    pub count: i32,
    /// The id of the user's own reaction, to take it back. `None` when they have not reacted.
    pub mine: Option<String>,
}

fn gitlab_note(id: &str) -> CommandResult<i32> {
    id.parse().map_err(|_| AppError::InvalidInput("That comment id is not valid.".to_owned()))
}

fn github_name(name: &str) -> Option<&'static str> {
    REACTIONS.iter().find(|(gitlab, _)| *gitlab == name).map(|(_, github)| *github)
}

fn gitlab_name(github: &str) -> Option<&'static str> {
    REACTIONS.iter().find(|(_, name)| *name == github).map(|(gitlab, _)| *gitlab)
}

/// Change the text of a comment the user wrote.
#[tauri::command]
#[specta::specta]
pub async fn edit_note(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    note_id: String,
    discussion_id: String,
    body: String,
) -> CommandResult<()> {
    if body.trim().is_empty() {
        return Err(AppError::InvalidInput("A comment cannot be empty.".to_owned()));
    }
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::edit_comment(&token, &name, &discussion_id, &note_id, &body).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::edit_comment(&target, iid, &discussion_id, &note_id, &body).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::update_note(&api, project_id, iid, gitlab_note(&note_id)?, &body).await
}

/// Delete a comment the user wrote.
#[tauri::command]
#[specta::specta]
pub async fn delete_note(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    note_id: String,
    discussion_id: String,
) -> CommandResult<()> {
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        return github_pulls::delete_comment(&token, &name, &discussion_id, &note_id).await;
    }
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        return azure_pulls::delete_comment(&target, iid, &discussion_id, &note_id).await;
    }
    let api = api_for(&state, instance_id).await?;
    gitlab::delete_note(&api, project_id, iid, gitlab_note(&note_id)?).await
}

/// The reactions on a comment.
#[tauri::command]
#[specta::specta]
pub async fn get_reactions(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    note_id: String,
    discussion_id: String,
) -> CommandResult<Vec<Reaction>> {
    // Azure has one reaction, a like. The user's own like is named by `like` too, since it is
    // taken back with the same call.
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let people = azure_pulls::likes(&target, iid, &discussion_id, &note_id).await?;
        return Ok(azure_likes(&people, &target.user_id));
    }
    let db = state.db().await?;
    let instance = instances::find(db, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    let me = user_id_for(&state, &instance).await?;
    if let Some((token, _, name)) = github_target(&state, instance_id, project_id).await? {
        let raw = github_pulls::reactions(&token, &name, &discussion_id, &note_id).await?;
        return Ok(group(raw.into_iter().filter_map(|(id, content, user)| {
            gitlab_name(&content).map(|mapped| (id, mapped.to_owned(), user == me))
        })));
    }
    let api = api_for(&state, instance_id).await?;
    let raw = gitlab::award_emoji(&api, project_id, iid, gitlab_note(&note_id)?).await?;
    Ok(group(raw.into_iter().map(|(id, name, user)| (id, name, user == me))))
}

/// The like on an Azure comment, with how many gave it and whether the user did.
fn azure_likes(people: &[Person], me: &str) -> Vec<Reaction> {
    if people.is_empty() {
        return Vec::new();
    }
    let mine = people.iter().any(|person| person.id == azure::key(me));
    vec![Reaction {
        name: AZURE_LIKE.to_owned(),
        count: people.len() as i32,
        mine: mine.then(|| AZURE_LIKE.to_owned()),
    }]
}

fn group(items: impl Iterator<Item = (String, String, bool)>) -> Vec<Reaction> {
    let mut list: Vec<Reaction> = Vec::new();
    for (id, name, mine) in items {
        let entry = match list.iter_mut().find(|reaction| reaction.name == name) {
            Some(entry) => entry,
            None => {
                list.push(Reaction { name, count: 0, mine: None });
                list.last_mut().expect("just pushed")
            }
        };
        entry.count += 1;
        if mine {
            entry.mine = Some(id);
        }
    }
    list
}

/// React to a comment, or take the reaction back when the user already has it.
#[tauri::command]
#[specta::specta]
#[allow(clippy::too_many_arguments)]
pub async fn toggle_reaction(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
    note_id: String,
    discussion_id: String,
    name: String,
    mine: Option<String>,
) -> CommandResult<()> {
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        if name != AZURE_LIKE {
            return Err(AppError::InvalidInput("Azure DevOps only has the like.".to_owned()));
        }
        return azure_pulls::set_like(&target, iid, &discussion_id, &note_id, mine.is_none()).await;
    }
    if let Some((token, _, full_name)) = github_target(&state, instance_id, project_id).await? {
        let Some(github) = github_name(&name) else {
            return Err(AppError::InvalidInput("GitHub only has eight reactions.".to_owned()));
        };
        return match mine {
            Some(id) => {
                github_pulls::remove_reaction(&token, &full_name, &discussion_id, &note_id, &id).await
            }
            None => {
                github_pulls::add_reaction(&token, &full_name, &discussion_id, &note_id, github).await
            }
        };
    }
    // GitLab takes any emoji by its short name. Keep the name plain, since it goes in a URL.
    if name.is_empty() || name.len() > 50 || !name.chars().all(|c| c.is_ascii_alphanumeric() || "_+-".contains(c)) {
        return Err(AppError::InvalidInput("That is not an emoji name.".to_owned()));
    }
    let api = api_for(&state, instance_id).await?;
    match mine {
        Some(id) => gitlab::remove_award(&api, project_id, iid, gitlab_note(&note_id)?, &id).await,
        None => gitlab::add_award(&api, project_id, iid, gitlab_note(&note_id)?, &name).await,
    }
}

/// Who wrote the newest comment on a request, or `None` when the host cannot say cheaply. A
/// notification is skipped when it was the user.
#[tauri::command]
#[specta::specta]
pub async fn get_latest_commenter(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> CommandResult<Option<String>> {
    if let Some(target) = azure_target(&state, instance_id, project_id).await? {
        let Some((id, name)) = azure_pulls::latest_commenter(&target, iid).await else {
            return Ok(None);
        };
        // The page compares this with the user's sign-in name, so the user's own comment says so.
        if id.eq_ignore_ascii_case(&target.user_id) {
            let instance = instances::find(state.db().await?, instance_id).await?;
            return Ok(instance.map(|item| item.username));
        }
        return Ok(Some(name));
    }
    if host_of(&state, instance_id).await? != HostKind::Gitlab {
        return Ok(None);
    }
    let api = api_for(&state, instance_id).await?;
    Ok(gitlab::latest_commenter(&api, project_id, iid).await)
}

/// Everyone's role in a project, such as `Owner` or `Maintainer`, in one request. GitHub says it
/// with each comment, so it answers with nothing.
#[tauri::command]
#[specta::specta]
pub async fn get_project_roles(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
) -> CommandResult<Vec<ProjectRole>> {
    if host_of(&state, instance_id).await? != HostKind::Gitlab {
        return Ok(Vec::new());
    }
    let api = api_for(&state, instance_id).await?;
    Ok(gitlab::project_roles(&api, project_id)
        .await
        .into_iter()
        .map(|(user_id, role)| ProjectRole { user_id, role })
        .collect())
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRole {
    pub user_id: i32,
    pub role: String,
}

/// A person's role in a project, such as `Owner` or `Maintainer`. `None` when it is not known.
#[tauri::command]
#[specta::specta]
pub async fn get_member_role(
    state: State<'_, AppState>,
    instance_id: i32,
    project_id: i32,
    user_id: i32,
) -> CommandResult<Option<String>> {
    if host_of(&state, instance_id).await? != HostKind::Gitlab {
        return Ok(None);
    }
    let api = api_for(&state, instance_id).await?;
    Ok(gitlab::member_role(&api, project_id, user_id).await)
}
