use serde::Deserialize;
use serde_json::Value;

use crate::error::AppResult;
use crate::providers::azure::segment;
use crate::providers::azure;
use crate::providers::github_pulls::epoch_secs;
use crate::providers::gitlab::{PipelineInfo, PipelineJob};

use super::approvals::{
    AzEvaluation, evaluations, POLICY_BUILD, POLICY_MIN_REVIEWERS, POLICY_REQUIRED_REVIEWERS,
};
use super::model::{List, pull};
use super::Target;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzStatus {
    #[serde(default)]
    pub(super) id: i32,
    #[serde(default)]
    pub(super) state: String,
    #[serde(default)]
    pub(super) description: Option<String>,
    #[serde(default)]
    context: Option<AzStatusContext>,
    #[serde(default)]
    target_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct AzStatusContext {
    #[serde(default)]
    pub(super) name: String,
    #[serde(default)]
    genre: Option<String>,
}

fn job_status(status: &str) -> &'static str {
    match status {
        "approved" | "succeeded" => "success",
        "rejected" | "broken" | "failed" | "error" => "failed",
        "running" => "running",
        "queued" | "pending" => "pending",
        _ => "skipped",
    }
}

pub(super) fn evaluation_job(target: &Target, item: &AzEvaluation) -> PipelineJob {
    let settings = &item.configuration.settings;
    let name = settings
        .get("displayName")
        .and_then(Value::as_str)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
        .or_else(|| Some(item.configuration.kind.display_name.clone()).filter(|text| !text.is_empty()))
        .unwrap_or_else(|| "Policy".to_owned());
    let build_id = item
        .context
        .as_ref()
        .and_then(|context| context.get("buildId"))
        .and_then(Value::as_i64);
    let stage = match item.configuration.kind.id.as_str() {
        POLICY_BUILD => "Build validation",
        POLICY_MIN_REVIEWERS | POLICY_REQUIRED_REVIEWERS => "Reviewers",
        _ => "Policies",
    };
    let seconds = || -> Option<f64> {
        let start = epoch_secs(item.started_date.as_deref()?)?;
        let end = epoch_secs(item.completed_date.as_deref()?)?;
        Some((end - start).max(0) as f64)
    };
    PipelineJob {
        id: azure::key(&item.evaluation_id),
        name,
        stage: stage.to_owned(),
        status: job_status(&item.status).to_owned(),
        duration_secs: seconds(),
        web_url: build_id
            .map(|id| format!("{}/{}/_build/results?buildId={id}", target.org_url, segment(&target.project)))
            .unwrap_or_default(),
    }
}

fn status_job(item: &AzStatus) -> PipelineJob {
    let context = item.context.as_ref();
    let name = context.map(|context| context.name.clone()).filter(|text| !text.is_empty());
    PipelineJob {
        id: azure::key(&format!("status:{}", item.id)),
        name: name
            .or_else(|| item.description.clone())
            .unwrap_or_else(|| "Status".to_owned()),
        stage: context
            .and_then(|context| context.genre.clone())
            .filter(|text| !text.is_empty())
            .unwrap_or_else(|| "Statuses".to_owned()),
        status: job_status(&item.state).to_owned(),
        duration_secs: None,
        web_url: item.target_url.clone().unwrap_or_default(),
    }
}

pub(super) fn overall_status(jobs: &[PipelineJob]) -> &'static str {
    if jobs.iter().any(|job| job.status == "failed") {
        "failed"
    } else if jobs.iter().any(|job| job.status == "running" || job.status == "pending") {
        "running"
    } else {
        "success"
    }
}

/// The policies and statuses of a pull request, shaped like a GitLab pipeline. Each kind of policy
/// is a stage and each policy a job.
pub async fn pull_checks(target: &Target, number: i32) -> AppResult<Option<PipelineInfo>> {
    let pull = pull(target, number).await?;
    let statuses_path = format!("{}/statuses", target.pull_path(number));
    let (evaluations, statuses) = tokio::join!(
        evaluations(target, &pull.repository.project.id, number),
        target.get::<List<AzStatus>>(&statuses_path, "")
    );
    let mut jobs: Vec<PipelineJob> = evaluations?
        .iter()
        .filter(|item| item.status != "notApplicable")
        .map(|item| evaluation_job(target, item))
        .collect();
    jobs.extend(statuses.map(|list| list.value).unwrap_or_default().iter().map(status_job));
    if jobs.is_empty() {
        return Ok(None);
    }
    Ok(Some(PipelineInfo {
        id: number,
        status: overall_status(&jobs).to_owned(),
        web_url: target.web_url(number),
        jobs,
    }))
}
