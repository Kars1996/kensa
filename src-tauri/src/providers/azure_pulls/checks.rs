use futures_util::future::join_all;
use reqwest::Method;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::providers::azure::segment;
use crate::providers::azure;
use crate::providers::github_pulls::epoch_secs;
use crate::providers::gitlab::{plain_log, BuildJob, PipelineInfo, PipelineJob};
use crate::providers::lenient::nullable;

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

/// What a build did, as Azure lists it: stages hold phases, and phases hold jobs.
#[derive(Debug, Clone, Deserialize)]
pub(super) struct AzTimeline {
    #[serde(default, deserialize_with = "nullable")]
    records: Vec<AzRecord>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AzRecord {
    #[serde(default, deserialize_with = "nullable")]
    id: String,
    #[serde(default)]
    parent_id: Option<String>,
    #[serde(rename = "type", default, deserialize_with = "nullable")]
    kind: String,
    #[serde(default, deserialize_with = "nullable")]
    name: String,
    #[serde(default, deserialize_with = "nullable")]
    state: String,
    #[serde(default)]
    result: Option<String>,
    #[serde(default, deserialize_with = "nullable")]
    order: i32,
    #[serde(default)]
    start_time: Option<String>,
    #[serde(default)]
    finish_time: Option<String>,
    #[serde(default)]
    log: Option<AzLog>,
}

#[derive(Debug, Clone, Deserialize)]
struct AzLog {
    id: i32,
}

/// The seconds between two times, when both are known.
fn seconds_between(start: Option<&str>, end: Option<&str>) -> Option<f64> {
    Some((epoch_secs(end?)? - epoch_secs(start?)?).max(0) as f64)
}

fn record_status(record: &AzRecord) -> &'static str {
    match (record.state.as_str(), record.result.as_deref()) {
        ("completed", Some("succeeded" | "succeededWithIssues")) => "success",
        ("completed", Some("failed")) => "failed",
        ("completed", Some("canceled" | "abandoned")) => "canceled",
        ("completed", _) => "skipped",
        ("inProgress", _) => "running",
        _ => "pending",
    }
}

/// The jobs of a build in the order they run, under the name of the check that queued it. A job of
/// a build with several stages also names its stage.
pub(super) fn build_jobs(check: &PipelineJob, timeline: &AzTimeline) -> Vec<PipelineJob> {
    let Some(build) = &check.build else {
        return Vec::new();
    };
    // From the job up to its stage.
    let path = |job: &AzRecord| -> Vec<AzRecord> {
        let parent = |record: &AzRecord| {
            let id = record.parent_id.as_deref()?;
            timeline.records.iter().find(|item| item.id == id).cloned()
        };
        // Four levels at most, so a loop in the data cannot hang this.
        std::iter::successors(Some(job.clone()), parent).take(4).collect()
    };
    let stages = timeline.records.iter().filter(|record| record.kind == "Stage").count();
    let mut jobs: Vec<(Vec<i32>, PipelineJob)> = timeline
        .records
        .iter()
        .filter(|record| record.kind == "Job")
        .map(|record| {
            let path = path(record);
            let stage = path.iter().find(|item| item.kind == "Stage").filter(|_| stages > 1);
            let job = PipelineJob {
                id: azure::key(&record.id),
                name: match stage {
                    Some(stage) => format!("{}: {}", stage.name, record.name),
                    None => record.name.clone(),
                },
                stage: check.name.clone(),
                status: record_status(record).to_owned(),
                duration_secs: seconds_between(record.start_time.as_deref(), record.finish_time.as_deref()),
                web_url: format!("{}&view=logs&j={}", check.web_url, record.id),
                build: Some(BuildJob { log_id: record.log.as_ref().map(|log| log.id), ..build.clone() }),
            };
            (path.iter().rev().map(|item| item.order).collect(), job)
        })
        .collect();
    jobs.sort_by(|(left, _), (right, _)| left.cmp(right));
    jobs.into_iter().map(|(_, job)| job).collect()
}

/// A log line without the time Azure writes before it.
pub(super) fn without_time(line: &str) -> &str {
    match line.split_once(' ') {
        Some((time, rest)) if time.ends_with('Z') && epoch_secs(time).is_some() => rest,
        _ => line,
    }
}

/// The log of one job of a build, as plain text.
pub async fn build_log(target: &Target, build_id: i32, log_id: i32) -> AppResult<String> {
    let path = format!("{}/_apis/build/builds/{build_id}/logs/{log_id}", segment(&target.project));
    let bytes = azure::send(
        Method::GET,
        &target.org_url,
        &target.token,
        &azure::api(&path, ""),
        None,
        "text/plain",
    )
    .await?;
    let text = String::from_utf8_lossy(&bytes);
    let lines: Vec<&str> =
        text.trim_start_matches('\u{feff}').lines().map(without_time).collect();
    Ok(plain_log(&lines.join("\n")))
}

/// Queue the build of a check again. Azure cancels one that is still running.
pub async fn run_check(target: &Target, check_id: &str) -> AppResult<()> {
    // The policy API is still a preview version.
    let path = format!(
        "{}/_apis/policy/evaluations/{}?api-version=7.1-preview.1",
        segment(&target.project),
        segment(check_id)
    );
    let body = json!({ "status": "queued" });
    azure::request::<Value>(Method::PATCH, &target.org_url, &target.token, &path, Some(&body))
        .await
        .map(|_| ())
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
        .and_then(Value::as_i64)
        .and_then(|id| i32::try_from(id).ok());
    let stage = match item.configuration.kind.id.as_str() {
        POLICY_BUILD => "Build validation",
        POLICY_MIN_REVIEWERS | POLICY_REQUIRED_REVIEWERS => "Reviewers",
        _ => "Policies",
    };
    PipelineJob {
        id: azure::key(&item.evaluation_id),
        name,
        stage: stage.to_owned(),
        status: job_status(&item.status).to_owned(),
        duration_secs: seconds_between(item.started_date.as_deref(), item.completed_date.as_deref()),
        web_url: build_id
            .map(|id| format!("{}/{}/_build/results?buildId={id}", target.org_url, segment(&target.project)))
            .unwrap_or_default(),
        build: (item.configuration.kind.id == POLICY_BUILD).then(|| BuildJob {
            check_id: item.evaluation_id.clone(),
            build_id,
            log_id: None,
        }),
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
        build: None,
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

/// Put the jobs of each build in the place of the check that queued it. A build that cannot be read
/// keeps its one row. Also says whether the token was refused.
async fn with_build_jobs(target: &Target, checks: Vec<PipelineJob>) -> (Vec<PipelineJob>, bool) {
    let timelines = join_all(checks.iter().map(|check| async {
        let id = check.build.as_ref()?.build_id?;
        let path = format!("{}/_apis/build/builds/{id}/timeline", segment(&target.project));
        Some(target.get::<Option<AzTimeline>>(&path, "").await)
    }))
    .await;
    let locked = timelines.iter().any(|item| matches!(item, Some(Err(AppError::Unauthorized(_)))));
    let jobs = checks
        .into_iter()
        .zip(timelines)
        .flat_map(|(check, timeline)| {
            let jobs = match timeline {
                Some(Ok(Some(timeline))) => build_jobs(&check, &timeline),
                _ => Vec::new(),
            };
            if jobs.is_empty() { vec![check] } else { jobs }
        })
        .collect();
    (jobs, locked)
}

/// The policies and statuses of a pull request, shaped like a GitLab pipeline. Each kind of policy
/// is a stage and each policy a job. A build is a stage of its own, with the jobs it ran.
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
    // The checks decide the status: a build that is out of date has green jobs and still blocks.
    let status = overall_status(&jobs).to_owned();
    let (jobs, builds_locked) = with_build_jobs(target, jobs).await;
    Ok(Some(PipelineInfo { id: number, status, web_url: target.web_url(number), jobs, builds_locked }))
}
