use serde::Deserialize;

use crate::error::AppResult;
use crate::providers::azure;
use crate::providers::lenient::nullable;
use crate::providers::model::Person;

use super::Target;

#[derive(Deserialize)]
pub(super) struct List<T> {
    #[serde(default = "Vec::new")]
    pub(super) value: Vec<T>,
}

/// A person, group or service account. A deleted account can come with `null` in any field.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzIdentity {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) id: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) display_name: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) unique_name: String,
    #[serde(default)]
    image_url: Option<String>,
}

pub(super) fn person(identity: &AzIdentity) -> Person {
    Person {
        id: if identity.id.is_empty() { 0 } else { azure::key(&identity.id) },
        name: identity.display_name.clone(),
        username: if identity.unique_name.is_empty() {
            identity.display_name.clone()
        } else {
            identity.unique_name.clone()
        },
        avatar_url: identity.image_url.clone().filter(|url| !url.is_empty()),
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzReviewer {
    #[serde(flatten)]
    pub(super) who: AzIdentity,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) vote: i32,
    /// A team or group. Its members vote for it.
    #[serde(default, deserialize_with = "nullable")]
    pub(super) is_container: bool,
    /// A policy asks for this reviewer.
    #[serde(default, deserialize_with = "nullable")]
    pub(super) is_required: bool,
    /// The teams and groups this person's vote also counts for.
    #[serde(default, deserialize_with = "nullable")]
    pub(super) voted_for: Vec<AzIdentity>,
}

/// A reviewer as the page shows it. Azure names a team `[Project]\Team`, and the page shows `Team`.
pub(super) fn reviewer_person(reviewer: &AzReviewer) -> Person {
    let mut found = person(&reviewer.who);
    if reviewer.is_container
        && let Some((_, name)) = found.name.rsplit_once('\\')
    {
        found.name = name.to_owned();
    }
    found
}

#[derive(Debug, Clone, Default, Deserialize)]
pub(super) struct AzProject {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) id: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) name: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub(super) struct AzRepository {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) name: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) project: AzProject,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzCommitId {
    #[serde(default)]
    pub(super) commit_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzLabel {
    #[serde(default, deserialize_with = "nullable")]
    pub(super) name: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(super) struct AzCompletion {
    pub(super) merge_strategy: Option<String>,
    pub(super) delete_source_branch: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzPull {
    pub(super) pull_request_id: i32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) status: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) title: String,
    #[serde(default)]
    pub(super) description: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) creation_date: String,
    #[serde(default)]
    pub(super) closed_date: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) source_ref_name: String,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) target_ref_name: String,
    #[serde(default)]
    pub(super) merge_status: Option<String>,
    #[serde(default)]
    pub(super) merge_failure_message: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) is_draft: bool,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) created_by: AzIdentity,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) reviewers: Vec<AzReviewer>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) labels: Vec<AzLabel>,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) repository: AzRepository,
    #[serde(default)]
    pub(super) last_merge_source_commit: Option<AzCommitId>,
    #[serde(default)]
    pub(super) last_merge_target_commit: Option<AzCommitId>,
    #[serde(default)]
    pub(super) completion_options: Option<AzCompletion>,
    #[serde(default)]
    pub(super) auto_complete_set_by: Option<AzIdentity>,
}

pub(super) fn branch(reference: &str) -> String {
    reference.strip_prefix("refs/heads/").unwrap_or(reference).to_owned()
}

/// The `Project/repo` path a row carries, and the number rows and routes use for it.
pub(super) fn project_of(pull: &AzPull) -> (String, i32) {
    let path = format!("{}/{}", pull.repository.project.name, pull.repository.name);
    let key = azure::key(&path);
    (path, key)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AzIteration {
    pub(super) id: i32,
    #[serde(default, deserialize_with = "nullable")]
    pub(super) created_date: String,
    #[serde(default)]
    pub(super) source_ref_commit: Option<AzCommitId>,
    #[serde(default)]
    pub(super) target_ref_commit: Option<AzCommitId>,
    #[serde(default)]
    pub(super) common_ref_commit: Option<AzCommitId>,
}

pub(super) fn commit_of(commit: &Option<AzCommitId>) -> String {
    commit.as_ref().map(|commit| commit.commit_id.clone()).unwrap_or_default()
}

pub(super) async fn iterations(target: &Target, number: i32) -> AppResult<Vec<AzIteration>> {
    let list: List<AzIteration> =
        target.get(&format!("{}/iterations", target.pull_path(number)), "").await?;
    Ok(list.value)
}

pub(super) fn state_of(status: &str) -> &'static str {
    match status {
        "completed" => "merged",
        "abandoned" => "closed",
        _ => "opened",
    }
}

pub(super) async fn pull(target: &Target, number: i32) -> AppResult<AzPull> {
    target.get(&target.pull_path(number), "").await
}
