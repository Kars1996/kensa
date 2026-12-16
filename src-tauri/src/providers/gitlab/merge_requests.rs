use reqwest::Method;

use crate::error::{AppError, AppResult};
use crate::providers::model::{
    ApprovalRule, ApprovalState, MergeOptions, MergeRequestDetail, MergeRequestUpdate, Milestone,
};

use super::http::Api;
use super::{person, RawApprovals, RawApprovalState, RawMr, to_row};

/// Hosts that answered 404 or 403 to the approval rules route, which plans without code owner
/// rules do. They are not asked again, so one answer saves a failed request for every request.
fn no_approval_rules() -> &'static std::sync::Mutex<std::collections::HashSet<String>> {
    static SET: std::sync::OnceLock<std::sync::Mutex<std::collections::HashSet<String>>> =
        std::sync::OnceLock::new();
    SET.get_or_init(Default::default)
}

pub async fn merge_request(
    api: &Api,
    instance_id: i32,
    project_id: i32,
    iid: i32,
) -> AppResult<MergeRequestDetail> {
    let mr_path = format!("projects/{project_id}/merge_requests/{iid}");
    let approvals_path = format!("{mr_path}/approvals");
    let state_path = format!("{mr_path}/approval_state");
    let host = api.host().to_owned();
    let skip_rules = no_approval_rules().lock().is_ok_and(|set| set.contains(&host));
    let (raw, approvals, rules) = tokio::join!(
        api.get::<RawMr>(&mr_path),
        api.get::<RawApprovals>(&approvals_path),
        async {
            if skip_rules {
                Err(AppError::NotFound("approval rules".to_owned()))
            } else {
                api.get::<RawApprovalState>(&state_path).await
            }
        }
    );
    if matches!(rules, Err(AppError::NotFound(_)) | Err(AppError::Unauthorized(_))) && !skip_rules {
        if let Ok(mut set) = no_approval_rules().lock() {
            set.insert(host);
        }
    }
    let raw = raw?;
    let row = to_row(&raw, instance_id, "");
    let mut warnings = Vec::new();
    if let Err(error) = &approvals
        && !is_expected_gap(error)
    {
        warnings.push(format!("Approvals: {error}"));
    }
    if let Err(error) = &rules
        && !is_expected_gap(error)
        && !skip_rules
    {
        warnings.push(format!("Approval rules: {error}"));
    }
    Ok(MergeRequestDetail {
        warnings,
        description: raw.description.unwrap_or_default(),
        state: raw.state,
        labels: raw.labels,
        reviewers: raw.reviewers.into_iter().map(person).collect(),
        assignees: raw.assignees.into_iter().map(person).collect(),
        head_sha: raw.sha.unwrap_or_default(),
        base_sha: raw
            .diff_refs
            .as_ref()
            .map(|refs| refs.base_sha.clone())
            .unwrap_or_default(),
        start_sha: raw
            .diff_refs
            .map(|refs| refs.start_sha)
            .unwrap_or_default(),
        merge_status: raw.detailed_merge_status.unwrap_or_default(),
        created_at: raw.created_at,
        pipeline_status: raw.head_pipeline.map(|pipeline| pipeline.status),
        milestone: raw.milestone.map(|milestone| Milestone {
            id: milestone.id,
            title: milestone.title,
        }),
        auto_merge: raw.merge_when_pipeline_succeeds,
        files_changed: raw
            .changes_count
            .as_deref()
            .and_then(|count| count.trim_end_matches('+').parse().ok()),
        lines_added: None,
        lines_removed: None,
        squash: raw.squash,
        blocking_discussions_resolved: raw.blocking_discussions_resolved,
        remove_source_branch: raw.force_remove_source_branch.unwrap_or(false),
        merge_error: raw.merge_error,
        reviewer_votes: Vec::new(),
        // A host without approvals (Free tier) answers with an error. That is not a failure here.
        approvals: approvals.ok().map(|approvals| ApprovalState {
            approved: approvals.approved,
            approvals_required: approvals.approvals_required,
            approvals_left: approvals.approvals_left,
            approved_by: approvals
                .approved_by
                .into_iter()
                .map(|entry| person(entry.user))
                .collect(),
            user_has_approved: approvals.user_has_approved,
            user_can_approve: approvals.user_can_approve,
            // Not every plan has rules, and a failed call only leaves the list empty.
            rules: rules
                .map(|state| {
                    state
                        .rules
                        .into_iter()
                        .map(|rule| ApprovalRule {
                            name: rule.name,
                            kind: rule.rule_type,
                            approvals_required: rule.approvals_required,
                            approved: rule.approved,
                            approved_by: rule.approved_by.into_iter().map(person).collect(),
                            eligible: rule.eligible_approvers.into_iter().take(6).map(person).collect(),
                        })
                        .collect()
                })
                .unwrap_or_default(),
        }),
        row,
    })
}

/// Whether an error is how GitLab says "this plan has no such feature": a missing route or a
/// refusal. A page does not warn about these. Anything else is a real problem to show.
pub(super) fn is_expected_gap(error: &AppError) -> bool {
    match error {
        AppError::Unauthorized(_) | AppError::NotFound(_) => true,
        AppError::Network(message) => message.contains("HTTP 404"),
        _ => false,
    }
}

/// Change fields of a merge request.
pub async fn update_merge_request(
    api: &Api,
    project_id: i32,
    iid: i32,
    update: &MergeRequestUpdate,
) -> AppResult<()> {
    let mut body = serde_json::Map::new();
    if let Some(title) = &update.title {
        body.insert("title".to_owned(), title.clone().into());
    }
    if let Some(description) = &update.description {
        body.insert("description".to_owned(), description.clone().into());
    }
    if let Some(ids) = &update.reviewer_ids {
        body.insert("reviewer_ids".to_owned(), serde_json::json!(ids));
    }
    if let Some(ids) = &update.assignee_ids {
        body.insert("assignee_ids".to_owned(), serde_json::json!(ids));
    }
    if let Some(labels) = &update.labels {
        body.insert("labels".to_owned(), labels.join(",").into());
    }
    if let Some(id) = update.milestone_id {
        body.insert("milestone_id".to_owned(), id.into());
    }
    if let Some(event) = &update.state_event {
        body.insert("state_event".to_owned(), event.clone().into());
    }
    api.send_empty(
        Method::PUT,
        &format!("projects/{project_id}/merge_requests/{iid}"),
        Some(serde_json::Value::Object(body)),
    )
    .await
}

pub async fn approve(api: &Api, project_id: i32, iid: i32, approve: bool) -> AppResult<()> {
    let action = if approve { "approve" } else { "unapprove" };
    api.send_empty(
        Method::POST,
        &format!("projects/{project_id}/merge_requests/{iid}/{action}"),
        Some(serde_json::json!({})),
    )
    .await
}

pub(super) fn merge_body(options: &MergeOptions) -> serde_json::Value {
    let mut body = serde_json::json!({
        "squash": options.squash,
        "should_remove_source_branch": options.remove_source_branch,
        "merge_when_pipeline_succeeds": options.when_pipeline_succeeds,
        "sha": options.sha,
    });
    if let Some(message) = options.squash_message() {
        body["squash_commit_message"] = message.into();
    }
    body
}

pub async fn merge(api: &Api, project_id: i32, iid: i32, options: &MergeOptions) -> AppResult<()> {
    api.send_empty(
        Method::PUT,
        &format!("projects/{project_id}/merge_requests/{iid}/merge"),
        Some(merge_body(options)),
    )
    .await
}

/// Replace the text of one file on a branch with a new commit. This is how a suggestion is applied.
pub async fn commit_file(
    api: &Api,
    project_id: i32,
    branch: &str,
    path: &str,
    content: &str,
    message: &str,
) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("projects/{project_id}/repository/commits"),
        Some(serde_json::json!({
            "branch": branch,
            "commit_message": message,
            "actions": [{ "action": "update", "file_path": path, "content": content }],
        })),
    )
    .await
}

/// Stop GitLab from merging when the pipeline succeeds.
pub async fn cancel_auto_merge(api: &Api, project_id: i32, iid: i32) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("projects/{project_id}/merge_requests/{iid}/cancel_merge_when_pipeline_succeeds"),
        None,
    )
    .await
}

/// Ask GitLab to rebase the source branch on the target. It works when there is no conflict.
pub async fn rebase(api: &Api, project_id: i32, iid: i32) -> AppResult<()> {
    api.send_empty(
        Method::PUT,
        &format!("projects/{project_id}/merge_requests/{iid}/rebase"),
        None,
    )
    .await
}
