use std::time::Instant;

use reqwest::Method;
use reqwest::multipart::{Form, Part};

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::providers::model::UploadedFile;
use crate::util::{is_on_host, percent_encode};

use super::http::{Api, api_message, describe_network_error, safe_headers, sent_headers};

impl Api {
    /// An image from GitLab: an avatar, or a picture in a description or a comment.
    /// The token goes only to the instance host. Gravatar pictures load with no token.
    /// Any other host gives `None`, so a hostile comment cannot make Kensa call it.
    pub async fn get_image(&self, url: &str) -> AppResult<Option<(String, Vec<u8>)>> {
        const MAX_BYTES: usize = 10 * 1024 * 1024;
        let (full, send_token) = if url.starts_with('/') {
            (format!("{}/{}", self.base_url, url.trim_start_matches('/')), true)
        } else if is_on_host(url, &self.base_url) {
            (url.to_owned(), true)
        } else if url.starts_with("https://secure.gravatar.com/")
            || url.starts_with("https://www.gravatar.com/")
            || url.starts_with("https://avatars.githubusercontent.com/")
        {
            (url.to_owned(), false)
        } else {
            return Ok(None);
        };
        // A host with a trailing slash in its address hands out pictures at `https://host//uploads/…`,
        // which GitLab answers with 401. Collapse the slashes after the host.
        let full = match full.split_once("://").and_then(|(scheme, rest)| {
            rest.split_once('/').map(|(host, path)| (scheme, host, path))
        }) {
            Some((scheme, host, path)) => format!("{scheme}://{host}/{}", path.trim_start_matches('/')),
            None => full,
        };
        let started_at = devtools::now_ms();
        let timer = Instant::now();
        // The token is for the API. GitLab answers 401 when a token comes with a request for a
        // user's picture, because that address is a web page and not an API route. Pictures are
        // fetched without it first. Anything else under the host still goes with the token.
        let is_avatar = full.contains("/uploads/-/system/");
        let mut builder = self.client.get(&full);
        // A bearer token is dropped when the host redirects to another one. `PRIVATE-TOKEN` is not.
        if send_token && !is_avatar {
            builder = builder.bearer_auth(&self.token);
        }
        let host = full
            .split_once("://")
            .map_or(full.as_str(), |(_, rest)| rest)
            .split('/')
            .next()
            .unwrap_or_default()
            .to_owned();
        let path = full.split_once(&host).map_or("", |(_, rest)| rest).to_owned();
        let mut response = match builder.send().await {
            Ok(response) => response,
            Err(error) => {
                let message = describe_network_error(&error);
                devtools::record_http("GET", &host, &full, &path, 0, started_at, timer.elapsed().as_secs_f64() * 1000.0, 0, Vec::new(), Some(&message));
                return Ok(None);
            }
        };
        // Some hosts want the token as a bearer for a picture, and others want no token. The
        // first try had none, so a 401 gets one more try with it.
        if is_avatar && send_token && response.status().as_u16() == 401 {
            devtools::record_http("GET", &host, &full, &path, 401, started_at, timer.elapsed().as_secs_f64() * 1000.0, 0, Vec::new(), None);
            if let Ok(second) = self.client.get(&full).bearer_auth(&self.token).send().await {
                response = second;
            }
        }
        let status = response.status();
        let content_type = response
            .headers()
            .get("content-type")
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .split(';')
            .next()
            .unwrap_or_default()
            .to_owned();
        let bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
        devtools::record_http(
            "GET",
            &host,
            &full,
            &path,
            u32::from(status.as_u16()),
            started_at,
            timer.elapsed().as_secs_f64() * 1000.0,
            bytes.len(),
            Vec::new(),
            None,
        );
        if !status.is_success() || !content_type.starts_with("image/") || bytes.len() > MAX_BYTES {
            return Ok(None);
        }
        Ok(Some((content_type, bytes)))
    }

    /// A file a user uploaded to a project, through the API. The web address of an upload needs a
    /// browser session, but this route accepts the token.
    pub async fn get_upload(
        &self,
        project_id: i32,
        secret: &str,
        file_name: &str,
    ) -> Option<(String, Vec<u8>)> {
        const MAX_BYTES: usize = 10 * 1024 * 1024;
        let path = format!(
            "projects/{project_id}/uploads/{}/{}",
            percent_encode(secret),
            percent_encode(file_name)
        );
        let (bytes, _) = self.request(Method::GET, &path, None).await.ok()?;
        if bytes.is_empty() || bytes.len() > MAX_BYTES {
            return None;
        }
        let extension = file_name.rsplit('.').next().unwrap_or_default().to_lowercase();
        let content_type = match extension.as_str() {
            "png" => "image/png",
            "jpg" | "jpeg" => "image/jpeg",
            "gif" => "image/gif",
            "webp" => "image/webp",
            "svg" => "image/svg+xml",
            _ => return None,
        };
        Some((content_type.to_owned(), bytes))
    }

    /// The bytes of a file uploaded to a project, whatever its kind. For video, which is too big to
    /// hold as text, the caller writes it to disk.
    pub async fn get_upload_raw(&self, project_id: i32, secret: &str, file_name: &str) -> Option<Vec<u8>> {
        const MAX_BYTES: usize = 250 * 1024 * 1024;
        let path = format!(
            "projects/{project_id}/uploads/{}/{}",
            percent_encode(secret),
            percent_encode(file_name)
        );
        let (bytes, _) = self.request(Method::GET, &path, None).await.ok()?;
        (!bytes.is_empty() && bytes.len() <= MAX_BYTES).then_some(bytes)
    }

    /// Upload a file to a project. GitLab answers with the markdown to put in the text.
    pub async fn upload(
        &self,
        project_id: i32,
        file_name: &str,
        payload: crate::providers::uploads::Payload,
    ) -> AppResult<UploadedFile> {
        let path = format!("projects/{project_id}/uploads");
        let url = format!("{}/api/v4/{path}", self.base_url);
        let started_at = devtools::now_ms();
        let timer = Instant::now();
        let size = payload.len() as usize;
        // A file on disk is streamed, so a big file never sits in memory.
        let part = Part::stream_with_length(payload.body(), size as u64).file_name(file_name.to_owned());
        let form = Form::new().part("file", part);
        let sent = self
            .client
            .post(&url)
            .header("PRIVATE-TOKEN", &self.token)
            .multipart(form)
            .send()
            .await;
        let elapsed = timer.elapsed().as_secs_f64() * 1000.0;
        let response = match sent {
            Ok(response) => response,
            Err(error) => {
                let message = describe_network_error(&error);
                devtools::record_http("POST", self.host(), &url, &path, 0, started_at, elapsed, size, Vec::new(), Some(&message));
                return Err(AppError::Network(message));
            }
        };
        let status = response.status();
        let headers = safe_headers(response.headers());
        let bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
        let error = (!status.is_success())
            .then(|| api_message(&bytes).unwrap_or_else(|| format!("GitLab answered with {status}.")));
        devtools::record_http_detail(
            "POST",
            self.host(),
            &url,
            &path,
            u32::from(status.as_u16()),
            started_at,
            elapsed,
            size,
            headers,
            error.as_deref(),
            devtools::Exchange {
                request_headers: sent_headers(Some("multipart/form-data")),
                request_body: Some(format!("multipart/form-data\nfile: {file_name} ({size} bytes)")),
                response_body: devtools::preview(&bytes, "application/json"),
            },
        );
        if let Some(message) = error {
            return Err(AppError::Network(message));
        }
        serde_json::from_slice(&bytes)
            .map_err(|_| AppError::Network("GitLab sent an answer Kensa could not read.".to_owned()))
    }
}

/// Split `/group/project/uploads/<32 hex>/<name>` into the secret and the file name.
pub fn upload_parts(url: &str) -> Option<(String, String)> {
    let start = url.find("/uploads/")? + "/uploads/".len();
    let (secret, name) = url[start..].split_once('/')?;
    let valid = secret.len() == 32 && secret.bytes().all(|byte| byte.is_ascii_hexdigit());
    (valid && !name.is_empty()).then(|| (secret.to_owned(), name.to_owned()))
}
