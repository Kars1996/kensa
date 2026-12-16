use serde::Deserialize;

use crate::error::AppResult;
use crate::providers::model::{LabelInfo, Member, Milestone};
use crate::util::percent_encode;

use super::discussions::mr_path;
use super::http::Api;
use super::{RawMilestone, RawPerson};

#[derive(Deserialize)]
struct RawMember {
    id: i32,
    name: String,
    username: String,
}

#[derive(Deserialize)]
struct RawLabel {
    name: String,
    #[serde(default)]
    color: String,
}

pub async fn search_members(api: &Api, project_id: i32, query: &str) -> AppResult<Vec<Member>> {
    let raw: Vec<RawMember> = api
        .get(&format!(
            "projects/{project_id}/members/all?per_page=30&query={}",
            percent_encode(query)
        ))
        .await?;
    Ok(raw
        .into_iter()
        .map(|member| Member {
            id: member.id,
            name: member.name,
            username: member.username,
        })
        .collect())
}

pub async fn labels(api: &Api, project_id: i32) -> AppResult<Vec<LabelInfo>> {
    let raw: Vec<RawLabel> = api
        .get_all(&format!("projects/{project_id}/labels?include_ancestor_groups=true"))
        .await?;
    Ok(raw
        .into_iter()
        .map(|label| LabelInfo {
            name: label.name,
            color: label.color,
        })
        .collect())
}

pub async fn milestones(api: &Api, project_id: i32) -> AppResult<Vec<Milestone>> {
    let raw: Vec<RawMilestone> = api
        .get_all(&format!("projects/{project_id}/milestones?state=active"))
        .await?;
    Ok(raw
        .into_iter()
        .map(|milestone| Milestone {
            id: milestone.id,
            title: milestone.title,
        })
        .collect())
}

#[derive(Deserialize)]
struct RawProject {
    path_with_namespace: String,
    #[serde(default)]
    description: Option<String>,
    http_url_to_repo: String,
    #[serde(default)]
    ssh_url_to_repo: String,
}

/// The projects the user belongs to that match a search, the most recently active first.
#[derive(Deserialize)]
struct RawUserHit {
    id: i32,
    name: String,
    username: String,
    #[serde(default)]
    public_email: Option<String>,
}

/// People on a GitLab host whose name or username matches. A person who shows no email gets the
/// host's noreply address, which GitLab links to the account.
pub async fn search_people(
    api: &Api,
    query: &str,
) -> AppResult<Vec<crate::providers::remote::PersonHit>> {
    let users: Vec<RawUserHit> = api
        .get(&format!("users?active=true&per_page=8&search={}", percent_encode(query.trim())))
        .await?;
    let host = api.host().to_owned();
    Ok(users
        .into_iter()
        .map(|user| crate::providers::remote::PersonHit {
            email: user
                .public_email
                .filter(|email| !email.is_empty())
                .unwrap_or_else(|| format!("{}-{}@users.noreply.{host}", user.id, user.username)),
            name: user.name,
            host: host.clone(),
        })
        .collect())
}

pub async fn remote_projects(
    api: &Api,
    query: &str,
) -> AppResult<Vec<crate::providers::remote::RemoteRepo>> {
    let projects: Vec<RawProject> = api
        .get(&format!(
            "projects?membership=true&simple=true&order_by=last_activity_at&per_page=40&search={}",
            percent_encode(query.trim())
        ))
        .await?;
    Ok(projects
        .into_iter()
        .map(|project| crate::providers::remote::RemoteRepo {
            full_name: project.path_with_namespace,
            description: project.description.unwrap_or_default(),
            http_url: project.http_url_to_repo,
            ssh_url: project.ssh_url_to_repo,
        })
        .collect())
}

#[derive(Deserialize)]
struct RawAccess {
    #[serde(default)]
    access_level: i32,
}

/// The role of a user in a project, from the members they hold it through. `None` when the user
/// is not a member or the host says no.
pub async fn member_role(api: &Api, project_id: i32, user_id: i32) -> Option<String> {
    let member: RawAccess = api
        .get(&format!("projects/{project_id}/members/all/{user_id}"))
        .await
        .ok()?;
    Some(
        match member.access_level {
            50 => "Owner",
            40 => "Maintainer",
            30 => "Developer",
            20 => "Reporter",
            10 => "Guest",
            _ => return None,
        }
        .to_owned(),
    )
}

/// The username of whoever wrote the newest comment, leaving out the notes GitLab writes itself.
/// It tells a notification apart from the user's own comment.
pub async fn latest_commenter(api: &Api, project_id: i32, iid: i32) -> Option<String> {
    #[derive(Deserialize)]
    struct Note {
        #[serde(default)]
        system: bool,
        author: RawPerson,
    }
    let notes: Vec<Note> = api
        .get(&format!(
            "{}/notes?sort=desc&order_by=created_at&per_page=5",
            mr_path(project_id, iid)
        ))
        .await
        .ok()?;
    notes.into_iter().find(|note| !note.system).map(|note| note.author.username)
}

/// Everyone with a role in a project, as `(user id, role)`, in one request. It replaces a
/// request per commenter.
pub async fn project_roles(api: &Api, project_id: i32) -> Vec<(i32, String)> {
    #[derive(Deserialize)]
    struct Member {
        id: i32,
        #[serde(default)]
        access_level: i32,
    }
    let members: Vec<Member> = api
        .get_all(&format!("projects/{project_id}/members/all"))
        .await
        .unwrap_or_default();
    members
        .into_iter()
        .filter_map(|member| {
            let role = match member.access_level {
                50 => "Owner",
                40 => "Maintainer",
                30 => "Developer",
                20 => "Reporter",
                10 => "Guest",
                _ => return None,
            };
            Some((member.id, role.to_owned()))
        })
        .collect()
}
