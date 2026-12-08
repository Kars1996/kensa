//! People for the `@` list of the comment editors. Unlike the reviewer search it works for an issue
//! too, whose project is a bare name on Azure DevOps, so it needs no repository.

use tauri::State;

use crate::commands::pull_requests::RequestPerson;
use crate::error::AppError;
use crate::providers::azure_boards::Org;
use crate::providers::gitlab::{self, Api};
use crate::providers::host::HostKind;
use crate::providers::{azure_people, github, pr_create};
use crate::secrets;
use crate::state::AppState;
use crate::store::instances;

/// People that can be mentioned on a host: the project's members on GitLab, accounts on GitHub, and
/// the project's teams plus the organisation search on Azure DevOps. A GitLab or GitHub host that cannot
/// answer gives nobody. Azure DevOps fails with the missing token scope when that is why nobody was found.
#[tauri::command]
#[specta::specta]
pub async fn search_mention_people(
    state: State<'_, AppState>,
    instance_id: i32,
    project: String,
    query: String,
) -> Result<Vec<RequestPerson>, AppError> {
    let instance = instances::find(state.db().await?, instance_id)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("instance {instance_id}")))?;
    let token = secrets::read_token(instance_id)?;
    let query = query.trim().to_owned();
    Ok(match HostKind::of(&instance.kind) {
        HostKind::Azure => {
            // The project of `project/repo`, or the bare project of an issue.
            let name = project.split('/').next().unwrap_or_default().to_owned();
            let org = Org { instance_id, url: instance.base_url.clone(), token };
            azure_people::search(&org, &name, &query, 12)
                .await?
                .into_iter()
                .map(|person| RequestPerson { id: person.id, name: person.name, username: person.username })
                .collect()
        }
        HostKind::Github => {
            if query.chars().count() < 2 {
                return Ok(Vec::new());
            }
            github::search_people(&token, &query)
                .await
                .unwrap_or_default()
                .into_iter()
                .map(|hit| RequestPerson { id: hit.name.clone(), name: hit.name.clone(), username: hit.name })
                .collect()
        }
        HostKind::Gitlab => {
            let api = Api::new(&instance.base_url, &token, instance.ca_path.as_deref())?;
            let Ok((id, _)) = pr_create::gitlab_project(&api, &project).await else {
                return Ok(Vec::new());
            };
            gitlab::search_members(&api, id, &query)
                .await
                .unwrap_or_default()
                .into_iter()
                .take(12)
                .map(|member| RequestPerson { id: member.id.to_string(), name: member.name, username: member.username })
                .collect()
        }
    })
}
