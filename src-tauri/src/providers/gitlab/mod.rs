use serde::Deserialize;

use crate::providers::lenient::nullable;
use crate::providers::model::{MergeRequestRow, Person};

mod discussions;
mod http;
mod inbox;
mod media;
mod members;
mod merge_requests;
mod pipelines;
mod repository;
#[cfg(test)]
mod tests;

pub use discussions::{
    add_award, award_emoji, create_draft, delete_draft, delete_note, discussions, drafts,
    post_diff_note, post_note, publish_drafts, remove_award, resolve_discussion, update_note,
};
pub use http::{Api, ConnectionReport, connect, token_expiry};
pub use inbox::{inbox, past};
pub use media::upload_parts;
pub use members::{
    labels, latest_commenter, member_role, milestones, project_roles, remote_projects,
    search_members, search_people,
};
pub use merge_requests::{
    approve, cancel_auto_merge, commit_file, merge, merge_request, rebase, update_merge_request,
};
pub use pipelines::{
    BuildJob, Finding, PipelineInfo, PipelineJob, job_log, merge_request_pipeline, pipeline_findings,
    retry_job, retry_pipeline,
};
pub(crate) use pipelines::plain_log;
pub use repository::{
    MrCommit, MrVersion, commit_patch, merge_request_commits, merge_request_patch,
    merge_request_versions, range_patch, repository_file, repository_file_bytes,
};

#[derive(Deserialize, Default)]
struct RawPerson {
    #[serde(default, deserialize_with = "nullable")]
    id: i32,
    #[serde(default, deserialize_with = "nullable")]
    name: String,
    #[serde(default, deserialize_with = "nullable")]
    username: String,
    #[serde(default)]
    avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct RawPipeline {
    #[serde(default, deserialize_with = "nullable")]
    status: String,
}

#[derive(Deserialize, Default)]
struct RawReferences {
    #[serde(default, deserialize_with = "nullable")]
    full: String,
}

#[derive(Deserialize)]
struct RawMilestone {
    #[serde(default, deserialize_with = "nullable")]
    id: i32,
    #[serde(default, deserialize_with = "nullable")]
    title: String,
}

#[derive(Deserialize)]
struct RawApprovedBy {
    #[serde(default, deserialize_with = "nullable")]
    user: RawPerson,
}

#[derive(Deserialize)]
struct RawApprovalState {
    #[serde(default)]
    rules: Vec<RawApprovalRule>,
}

#[derive(Deserialize)]
struct RawApprovalRule {
    #[serde(default)]
    name: String,
    #[serde(default)]
    rule_type: String,
    #[serde(default)]
    approvals_required: i32,
    #[serde(default)]
    approved: bool,
    #[serde(default)]
    approved_by: Vec<RawPerson>,
    #[serde(default)]
    eligible_approvers: Vec<RawPerson>,
}

#[derive(Deserialize)]
struct RawApprovals {
    #[serde(default, deserialize_with = "nullable")]
    approved: bool,
    #[serde(default, deserialize_with = "nullable")]
    approvals_required: i32,
    #[serde(default, deserialize_with = "nullable")]
    approvals_left: i32,
    #[serde(default, deserialize_with = "nullable")]
    approved_by: Vec<RawApprovedBy>,
    #[serde(default, deserialize_with = "nullable")]
    user_has_approved: bool,
    #[serde(default, deserialize_with = "nullable")]
    user_can_approve: bool,
}

#[derive(Deserialize)]
struct RawDiffRefs {
    #[serde(default, deserialize_with = "nullable")]
    base_sha: String,
    #[serde(default, deserialize_with = "nullable")]
    start_sha: String,
}

fn yes() -> bool {
    true
}

/// A flag that reads `null` as true. A host that does not know whether threads block a merge does
/// not block it either.
fn true_if_null<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<bool, D::Error> {
    Ok(Option::<bool>::deserialize(deserializer)?.unwrap_or(true))
}

#[derive(Deserialize)]
struct RawMr {
    iid: i32,
    project_id: i32,
    #[serde(default, deserialize_with = "nullable")]
    title: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    state: String,
    #[serde(default, deserialize_with = "nullable")]
    draft: bool,
    #[serde(default, deserialize_with = "nullable")]
    work_in_progress: bool,
    /// A deleted account comes as a ghost user, and some old requests have no author at all.
    #[serde(default, deserialize_with = "nullable")]
    author: RawPerson,
    #[serde(default, deserialize_with = "nullable")]
    reviewers: Vec<RawPerson>,
    #[serde(default, deserialize_with = "nullable")]
    assignees: Vec<RawPerson>,
    #[serde(default, deserialize_with = "nullable")]
    labels: Vec<String>,
    #[serde(default, deserialize_with = "nullable")]
    source_branch: String,
    #[serde(default, deserialize_with = "nullable")]
    target_branch: String,
    #[serde(default, deserialize_with = "nullable")]
    web_url: String,
    #[serde(default, deserialize_with = "nullable")]
    updated_at: String,
    #[serde(default, deserialize_with = "nullable")]
    created_at: String,
    #[serde(default, deserialize_with = "nullable")]
    user_notes_count: i32,
    #[serde(default, deserialize_with = "nullable")]
    has_conflicts: bool,
    /// A number as text, with a plus sign when GitLab stopped counting ("1000+").
    #[serde(default)]
    changes_count: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    merge_when_pipeline_succeeds: bool,
    #[serde(default)]
    detailed_merge_status: Option<String>,
    #[serde(default)]
    sha: Option<String>,
    #[serde(default)]
    milestone: Option<RawMilestone>,
    #[serde(default, deserialize_with = "nullable")]
    squash: bool,
    #[serde(default = "yes", deserialize_with = "true_if_null")]
    blocking_discussions_resolved: bool,
    #[serde(default)]
    force_remove_source_branch: Option<bool>,
    #[serde(default)]
    merge_error: Option<String>,
    #[serde(default)]
    diff_refs: Option<RawDiffRefs>,
    #[serde(default)]
    head_pipeline: Option<RawPipeline>,
    #[serde(default, deserialize_with = "nullable")]
    references: RawReferences,
}

fn person(raw: RawPerson) -> Person {
    Person {
        id: raw.id,
        name: raw.name,
        username: raw.username,
        avatar_url: raw.avatar_url,
    }
}

/// `group/project!12` gives `group/project`.
fn project_path(reference: &str) -> String {
    reference.split('!').next().unwrap_or(reference).to_owned()
}

/// The project path of a request. A reply without `references.full` still names it in `web_url`,
/// as `https://host/group/project/-/merge_requests/12`.
fn path_of(raw: &RawMr) -> String {
    if !raw.references.full.is_empty() {
        return project_path(&raw.references.full);
    }
    let after_scheme = raw.web_url.split_once("://").map_or(raw.web_url.as_str(), |(_, rest)| rest);
    let path = after_scheme.split_once('/').map_or("", |(_, rest)| rest);
    path.split("/-/").next().unwrap_or_default().trim_matches('/').to_owned()
}

fn to_row(raw: &RawMr, instance_id: i32, reason: &str) -> MergeRequestRow {
    MergeRequestRow {
        instance_id,
        project_id: raw.project_id,
        iid: raw.iid,
        title: raw.title.clone(),
        project_path: path_of(raw),
        author: Person {
            id: raw.author.id,
            name: raw.author.name.clone(),
            username: raw.author.username.clone(),
            avatar_url: raw.author.avatar_url.clone(),
        },
        source_branch: raw.source_branch.clone(),
        target_branch: raw.target_branch.clone(),
        draft: raw.draft || raw.work_in_progress,
        has_conflicts: raw.has_conflicts,
        comments: raw.user_notes_count,
        web_url: raw.web_url.clone(),
        updated_at: raw.updated_at.clone(),
        reason: reason.to_owned(),
        reviewing: false,
        mentioned: false,
        head_sha: raw.sha.clone().unwrap_or_default(),
    }
}
