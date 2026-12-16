//! Pull requests in the shape of GitLab merge requests, so the same pages show them.

use std::time::Instant;

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::providers::github::API;
use crate::providers::http::client;

mod detail;
mod discussions;
mod model;
mod write;
#[cfg(test)]
mod tests;

pub use detail::{
    commit_patch, file_bytes, file_text, pull_checks, pull_commits, pull_detail, pull_patch,
    range_patch,
};
pub use discussions::{
    add_reaction, delete_comment, discussions, edit_comment, post_comment, post_diff_comment,
    reactions, remove_reaction, submit_review,
};
pub use write::{
    commit_file, merge, request_review, set_assignees, set_labels, set_reviewers,
    update_branch, update_pull,
};

/// One request with a body. Used for comments and reviews.
pub(crate) async fn send_json(
    method: reqwest::Method,
    token: &str,
    path: &str,
    body: &serde_json::Value,
) -> AppResult<serde_json::Value> {
    let url = format!("{API}/{path}");
    let started_at = devtools::now_ms();
    let timer = Instant::now();
    let sent = client()?
        .request(method.clone(), &url)
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .json(body)
        .send()
        .await;
    let elapsed = timer.elapsed().as_secs_f64() * 1000.0;
    let response = sent.map_err(|_| AppError::Network("Could not reach GitHub.".to_owned()))?;
    let status = response.status();
    let bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
    let message = (!status.is_success()).then(|| {
        serde_json::from_slice::<serde_json::Value>(&bytes)
            .ok()
            .and_then(|value| error_text(&value))
            .unwrap_or_else(|| format!("GitHub answered with {}.", status.as_u16()))
    });
    devtools::record_http_detail(
        method.as_str(),
        "api.github.com",
        &url,
        path,
        u32::from(status.as_u16()),
        started_at,
        elapsed,
        bytes.len(),
        Vec::new(),
        message.as_deref(),
        devtools::Exchange {
            request_headers: vec![("authorization".to_owned(), "[hidden]".to_owned())],
            request_body: serde_json::to_string_pretty(body).ok(),
            response_body: devtools::preview(&bytes, "application/json"),
        },
    );
    if let Some(message) = message {
        return Err(AppError::Network(message));
    }
    Ok(serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null))
}

/// What GitHub says went wrong: its `message`, and the `errors` that explain a 422, since
/// "Validation Failed" alone does not say what to fix.
pub(crate) fn error_text(value: &serde_json::Value) -> Option<String> {
    let message = value.get("message")?.as_str()?.to_owned();
    let details: Vec<String> = value
        .get("errors")
        .and_then(|errors| errors.as_array())
        .map(|errors| {
            errors
                .iter()
                .filter_map(|error| {
                    error.get("message").and_then(|text| text.as_str()).map(str::to_owned).or_else(|| {
                        error.as_str().map(str::to_owned)
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Some(if details.is_empty() { message } else { format!("{message}: {}", details.join(" ")) })
}

/// Seconds since 1970 for a GitHub time such as `2026-11-23T12:34:56Z`.
pub(crate) fn epoch_secs(text: &str) -> Option<i64> {
    let (date, time) = text.trim_end_matches('Z').split_once('T')?;
    let mut d = date.split('-').map(|part| part.parse::<i64>().ok());
    let (year, month, day) = (d.next()??, d.next()??, d.next()??);
    let mut t = time.split(':').map(|part| part.get(..2).and_then(|n| n.parse::<i64>().ok()));
    let (hour, minute, second) = (t.next()??, t.next()??, t.next()??);
    // Days from the civil date, as in Howard Hinnant's algorithm.
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(days * 86_400 + hour * 3_600 + minute * 60 + second)
}
