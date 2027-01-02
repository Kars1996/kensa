use reqwest::Method;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::AppResult;

use super::discussions::mr_path;
use super::http::Api;

/// One job of a pipeline.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PipelineJob {
    pub id: i32,
    pub name: String,
    pub stage: String,
    pub status: String,
    pub duration_secs: Option<f64>,
    pub web_url: String,
    /// Set for a job of an Azure DevOps build.
    pub build: Option<BuildJob>,
}

/// What Azure DevOps needs to read the log of a job and to run its build again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BuildJob {
    /// The policy check that queued the build.
    pub check_id: String,
    /// `None` when the check has not started a build yet.
    pub build_id: Option<i32>,
    /// `None` when the job has written no log yet.
    pub log_id: Option<i32>,
}

/// The latest pipeline of a merge request with its jobs.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PipelineInfo {
    pub id: i32,
    pub status: String,
    pub web_url: String,
    pub jobs: Vec<PipelineJob>,
    /// The token may not read builds, so their jobs and logs are missing.
    pub builds_locked: bool,
}

#[derive(Deserialize)]
struct RawPipelineRef {
    id: i32,
    #[serde(default)]
    status: String,
    #[serde(default)]
    web_url: String,
}

#[derive(Deserialize)]
struct RawJob {
    id: i32,
    #[serde(default)]
    name: String,
    #[serde(default)]
    stage: String,
    #[serde(default)]
    status: String,
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    web_url: String,
}

/// The latest pipeline of a merge request, or `None` when it has not run one.
pub async fn merge_request_pipeline(
    api: &Api,
    project_id: i32,
    iid: i32,
) -> AppResult<Option<PipelineInfo>> {
    let pipelines: Vec<RawPipelineRef> = api
        .get(&format!("{}/pipelines", mr_path(project_id, iid)))
        .await?;
    // GitLab lists the newest first.
    let Some(latest) = pipelines.into_iter().next() else {
        return Ok(None);
    };
    let jobs: Vec<RawJob> = api
        .get_all(&format!("projects/{project_id}/pipelines/{}/jobs", latest.id))
        .await?;
    Ok(Some(PipelineInfo {
        id: latest.id,
        status: latest.status,
        web_url: latest.web_url,
        jobs: jobs
            .into_iter()
            .map(|job| PipelineJob {
                id: job.id,
                name: job.name,
                stage: job.stage,
                status: job.status,
                duration_secs: job.duration,
                web_url: job.web_url,
                build: None,
            })
            .collect(),
        builds_locked: false,
    }))
}

/// One problem a security job reported.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    /// The job it came from, such as `sast`.
    pub job: String,
    pub severity: String,
    pub title: String,
    pub file: Option<String>,
    pub line: Option<i32>,
}

/// The report file a security job leaves, chosen from the job's name.
fn report_name(job: &str) -> Option<&'static str> {
    let lower = job.to_lowercase();
    if lower.contains("secret") {
        Some("gl-secret-detection-report.json")
    } else if lower.contains("dependency") {
        Some("gl-dependency-scanning-report.json")
    } else if lower.contains("container") {
        Some("gl-container-scanning-report.json")
    } else if lower.contains("sast") || lower.contains("semgrep") {
        Some("gl-sast-report.json")
    } else {
        None
    }
}

/// What the security jobs of a pipeline found. A job without a report, or a report that cannot be
/// read, is skipped: findings are extra, and the pipeline page works without them.
pub async fn pipeline_findings(
    api: &Api,
    project_id: i32,
    pipeline_id: i32,
) -> AppResult<Vec<Finding>> {
    let jobs: Vec<RawJob> = api
        .get_all(&format!("projects/{project_id}/pipelines/{pipeline_id}/jobs"))
        .await?;
    let mut findings = Vec::new();
    for job in jobs {
        let Some(report) = report_name(&job.name) else {
            continue;
        };
        let path = format!("projects/{project_id}/jobs/{}/artifacts/{report}", job.id);
        let Ok((bytes, _)) = api.request(Method::GET, &path, None).await else {
            continue;
        };
        let Ok(value) = serde_json::from_slice::<serde_json::Value>(&bytes) else {
            continue;
        };
        let Some(items) = value.get("vulnerabilities").and_then(|items| items.as_array()) else {
            continue;
        };
        for item in items {
            let text = |key: &str| item.get(key).and_then(|v| v.as_str()).map(str::to_owned);
            let location = item.get("location");
            findings.push(Finding {
                job: job.name.clone(),
                severity: text("severity").unwrap_or_else(|| "Unknown".to_owned()).to_lowercase(),
                title: text("message").or_else(|| text("name")).unwrap_or_default(),
                file: location
                    .and_then(|l| l.get("file"))
                    .and_then(|v| v.as_str())
                    .map(str::to_owned),
                line: location
                    .and_then(|l| l.get("start_line"))
                    .and_then(|v| v.as_i64())
                    .and_then(|n| i32::try_from(n).ok()),
            });
        }
    }
    Ok(findings)
}

/// Run the failed jobs of a pipeline again.
pub async fn retry_pipeline(api: &Api, project_id: i32, pipeline_id: i32) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("projects/{project_id}/pipelines/{pipeline_id}/retry"),
        None,
    )
    .await
}

/// Run one job again, or start a manual one.
pub async fn retry_job(api: &Api, project_id: i32, job_id: i32, manual: bool) -> AppResult<()> {
    let action = if manual { "play" } else { "retry" };
    api.send_empty(Method::POST, &format!("projects/{project_id}/jobs/{job_id}/{action}"), None)
        .await
}

/// The log of a job as plain text.
pub async fn job_log(api: &Api, project_id: i32, job_id: i32) -> AppResult<String> {
    let (bytes, _) = api
        .request(Method::GET, &format!("projects/{project_id}/jobs/{job_id}/trace"), None)
        .await?;
    Ok(plain_log(&String::from_utf8_lossy(&bytes)))
}

/// A job log without colour codes, cut to its last part.
pub(crate) fn plain_log(text: &str) -> String {
    const KEEP_BYTES: usize = 200 * 1024;
    let mut clean = String::with_capacity(text.len());
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            // An escape sequence ends at its first letter.
            for next in chars.by_ref() {
                if next.is_ascii_alphabetic() {
                    break;
                }
            }
        } else if c != '\r' {
            clean.push(c);
        }
    }
    if clean.len() > KEEP_BYTES {
        let mut start = clean.len() - KEEP_BYTES;
        while !clean.is_char_boundary(start) {
            start += 1;
        }
        return format!("…\n{}", &clean[start..]);
    }
    clean
}
