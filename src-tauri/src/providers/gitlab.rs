use std::time::{Duration, Instant};

use reqwest::header::HeaderMap;
use reqwest::multipart::{Form, Part};
use reqwest::{Certificate, Client, Method, StatusCode};
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::providers::lenient::nullable;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);
/// The most pages one list reads. GitLab gives up to 100 rows a page.
const MAX_PAGES: usize = 20;

/// What Kensa learns about a host and the user when it connects.
#[derive(Debug, Clone)]
pub struct Connection {
    pub base_url: String,
    pub version: String,
    pub user_id: i32,
    pub username: String,
    pub name: String,
    pub avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct VersionBody {
    version: String,
}

#[derive(Deserialize)]
struct UserBody {
    id: i32,
    username: String,
    name: String,
    avatar_url: Option<String>,
}

/// Clean a host address the user typed. TLS stays on, so only HTTPS is allowed.
/// Plain HTTP works for a host on this machine, for testing.
pub fn normalise_base_url(input: &str) -> AppResult<String> {
    let trimmed = input.trim().trim_end_matches('/');
    let url = if trimmed.contains("://") {
        trimmed.to_owned()
    } else {
        format!("https://{trimmed}")
    };
    let (scheme, rest) = url
        .split_once("://")
        .ok_or_else(|| AppError::InvalidInput("Enter the address of your GitLab.".to_owned()))?;
    let host = rest.split(['/', ':']).next().unwrap_or_default();
    if host.is_empty() {
        return Err(AppError::InvalidInput("Enter the address of your GitLab.".to_owned()));
    }
    let local = matches!(host, "localhost" | "127.0.0.1" | "[::1]");
    if scheme != "https" && !(scheme == "http" && local) {
        return Err(AppError::InvalidInput(
            "Kensa only connects over HTTPS. Use an https:// address.".to_owned(),
        ));
    }
    Ok(url)
}

/// Build the HTTP client for one instance. A custom CA bundle adds trust. It never turns checks off.
fn build_client(ca_path: Option<&str>) -> AppResult<Client> {
    let mut builder = Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .user_agent(concat!("Kensa/", env!("CARGO_PKG_VERSION")));
    if let Some(path) = ca_path.filter(|path| !path.trim().is_empty()) {
        let pem = std::fs::read(path)
            .map_err(|error| AppError::InvalidInput(format!("Cannot read the CA file: {error}")))?;
        let certificates = Certificate::from_pem_bundle(&pem)
            .map_err(|_| AppError::InvalidInput("The CA file is not a PEM bundle.".to_owned()))?;
        for certificate in certificates {
            builder = builder.add_root_certificate(certificate);
        }
    }
    builder
        .build()
        .map_err(|error| AppError::Network(error.to_string()))
}

/// The message GitLab puts in an error answer: `{"message": ...}` or `{"error": ...}`.
fn api_message(bytes: &[u8]) -> Option<String> {
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    let message = value.get("message").or_else(|| value.get("error"))?;
    Some(match message {
        serde_json::Value::String(text) => text.clone(),
        other => other.to_string(),
    })
}

/// Response headers for the dev log. Cookies and anything that could carry a token are left out.
fn safe_headers(headers: &HeaderMap) -> Vec<(String, String)> {
    headers
        .iter()
        .filter_map(|(name, value)| {
            let name = name.as_str();
            let secret = matches!(name, "set-cookie" | "cookie" | "authorization" | "private-token");
            (!secret).then(|| (name.to_owned(), value.to_str().unwrap_or_default().to_owned()))
        })
        .collect()
}

/// The headers Kensa sends, for the dev log. The token is hidden.
fn sent_headers(content_type: Option<&str>) -> Vec<(String, String)> {
    let mut list = vec![("private-token".to_owned(), "[hidden]".to_owned())];
    if let Some(content_type) = content_type {
        list.push(("content-type".to_owned(), content_type.to_owned()));
    }
    list
}

fn describe_network_error(error: &reqwest::Error) -> String {
    if error.is_timeout() {
        "The host did not answer in time.".to_owned()
    } else if error.is_connect() {
        "Could not reach the host. Check the address, your network and the CA file.".to_owned()
    } else {
        "The connection failed.".to_owned()
    }
}

/// A client for one GitLab host. Every request goes to the dev network log.
pub struct Api {
    client: Client,
    base_url: String,
    token: String,
}

impl Api {
    pub fn new(base_url: &str, token: &str, ca_path: Option<&str>) -> AppResult<Self> {
        Ok(Self {
            client: build_client(ca_path)?,
            base_url: base_url.trim_end_matches('/').to_owned(),
            token: token.to_owned(),
        })
    }

    fn host(&self) -> &str {
        self.base_url
            .split_once("://")
            .map_or(self.base_url.as_str(), |(_, rest)| rest)
    }

    /// One request. Returns the status, the body and the next page number, if the answer has one.
    /// Every request goes to the dev network log with its safe response headers.
    async fn request(
        &self,
        method: Method,
        path: &str,
        body: Option<&serde_json::Value>,
    ) -> AppResult<(Vec<u8>, Option<usize>)> {
        let url = format!("{}/api/v4/{path}", self.base_url);
        let started_at = devtools::now_ms();
        let timer = Instant::now();
        let mut builder = self
            .client
            .request(method.clone(), &url)
            .header("PRIVATE-TOKEN", &self.token);
        if let Some(body) = body {
            builder = builder.json(body);
        }
        let sent = builder.send().await;
        let elapsed = |timer: Instant| timer.elapsed().as_secs_f64() * 1000.0;
        let response = match sent {
            Ok(response) => response,
            Err(error) => {
                let message = describe_network_error(&error);
                devtools::record_http(
                    method.as_str(),
                    self.host(),
                    &url,
                    path,
                    0,
                    started_at,
                    elapsed(timer),
                    0,
                    Vec::new(),
                    Some(&message),
                );
                return Err(AppError::Network(message));
            }
        };
        let status = response.status();
        let next_page = response
            .headers()
            .get("x-next-page")
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.parse::<usize>().ok());
        let headers = safe_headers(response.headers());
        let content_type = headers
            .iter()
            .find(|(name, _)| name == "content-type")
            .map(|(_, value)| value.clone())
            .unwrap_or_default();
        let bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
        let error = if status.is_success() {
            None
        } else {
            Some(match status {
                StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => format!(
                    "GitLab rejected the request (HTTP {}). Check that the token is current, has the api scope, and that you may do this.",
                    status.as_u16()
                ),
                StatusCode::NOT_FOUND => {
                    "GitLab did not find that (HTTP 404). Check the address, and that the token may see this project.".to_owned()
                }
                other => api_message(&bytes).unwrap_or_else(|| format!("GitLab answered with {other}.")),
            })
        };
        devtools::record_http_detail(
            method.as_str(),
            self.host(),
            &url,
            path,
            u32::from(status.as_u16()),
            started_at,
            elapsed(timer),
            bytes.len(),
            headers,
            error.as_deref(),
            devtools::Exchange {
                request_headers: sent_headers(body.map(|_| "application/json")),
                request_body: body
                    .and_then(|body| serde_json::to_string_pretty(body).ok())
                    .map(|text| text.chars().take(8000).collect()),
                response_body: devtools::preview(&bytes, &content_type),
            },
        );
        match (status.is_success(), error) {
            (true, _) => Ok((bytes, next_page)),
            (false, Some(message)) => {
                if matches!(status, StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN) {
                    Err(AppError::Unauthorized(message))
                } else {
                    Err(AppError::Network(message))
                }
            }
            (false, None) => Err(AppError::Network("GitLab did not answer.".to_owned())),
        }
    }

    pub async fn get_bytes(&self, path: &str) -> AppResult<(Vec<u8>, Option<usize>)> {
        self.request(Method::GET, path, None).await
    }

    /// A write whose answer Kensa does not read.
    pub async fn send_empty(
        &self,
        method: Method,
        path: &str,
        body: Option<serde_json::Value>,
    ) -> AppResult<()> {
        self.request(method, path, body.as_ref()).await.map(|_| ())
    }

    /// A write whose answer is read as JSON, such as the merge request a create returns.
    pub async fn send_json(
        &self,
        method: Method,
        path: &str,
        body: serde_json::Value,
    ) -> AppResult<serde_json::Value> {
        let (bytes, _) = self.request(method, path, Some(&body)).await?;
        serde_json::from_slice(&bytes).map_err(|error| AppError::unreadable("GitLab", path, &error))
    }

    /// An image from GitLab: an avatar, or a picture in a description or a comment.
    /// The token goes only to the instance host. Gravatar pictures load with no token.
    /// Any other host gives `None`, so a hostile comment cannot make Kensa call it.
    pub async fn get_image(&self, url: &str) -> AppResult<Option<(String, Vec<u8>)>> {
        const MAX_BYTES: usize = 10 * 1024 * 1024;
        let (full, send_token) = if url.starts_with('/') {
            (format!("{}/{}", self.base_url, url.trim_start_matches('/')), true)
        } else if url.starts_with(&self.base_url) {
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
        if send_token && !is_avatar {
            builder = builder.header("PRIVATE-TOKEN", &self.token);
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

    /// A file body as text. Missing and binary files give `None`.
    pub async fn get_text(&self, path: &str) -> AppResult<Option<String>> {
        match self.get_bytes(path).await {
            Ok((bytes, _)) if !bytes.contains(&0) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
            Ok(_) => Ok(None),
            Err(AppError::Network(_)) => Ok(None),
            Err(other) => Err(other),
        }
    }

    pub async fn get<T: serde::de::DeserializeOwned>(&self, path: &str) -> AppResult<T> {
        let (bytes, _) = self.get_bytes(path).await?;
        serde_json::from_slice(&bytes).map_err(|error| AppError::unreadable("GitLab", path, &error))
    }

    /// Read every page of a list, up to `MAX_PAGES`.
    pub async fn get_all<T: serde::de::DeserializeOwned>(&self, path: &str) -> AppResult<Vec<T>> {
        let mut items = Vec::new();
        let mut page = 1;
        for _ in 0..MAX_PAGES {
            let separator = if path.contains('?') { '&' } else { '?' };
            let (bytes, next) = self
                .get_bytes(&format!("{path}{separator}per_page=100&page={page}"))
                .await?;
            let mut batch: Vec<T> = serde_json::from_slice(&bytes)
                .map_err(|error| AppError::unreadable("GitLab", path, &error))?;
            items.append(&mut batch);
            match next {
                Some(next_page) => page = next_page,
                None => break,
            }
        }
        Ok(items)
    }
}

/// Check a token against a host and read the version and the user.
pub async fn connect(base_url: &str, token: &str, ca_path: Option<&str>) -> AppResult<Connection> {
    let base_url = normalise_base_url(base_url)?;
    let api = Api::new(&base_url, token, ca_path)?;
    let version: VersionBody = api.get("version").await?;
    let user: UserBody = api.get("user").await?;
    Ok(Connection {
        base_url,
        version: version.version,
        user_id: user.id,
        username: user.username,
        name: user.name,
        avatar_url: user.avatar_url,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    /// The GitLab user id. Older saved rows have none, so it defaults to 0.
    #[serde(default)]
    pub id: i32,
    pub name: String,
    pub username: String,
    pub avatar_url: Option<String>,
}

/// A merge request as the inbox shows it.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestRow {
    pub instance_id: i32,
    pub project_id: i32,
    pub iid: i32,
    pub title: String,
    pub project_path: String,
    pub author: Person,
    pub source_branch: String,
    pub target_branch: String,
    pub draft: bool,
    pub has_conflicts: bool,
    pub comments: i32,
    pub web_url: String,
    pub updated_at: String,
    /// `review`, `assigned`, `mine` or `mention`.
    pub reason: String,
    /// The user has started a review of this request.
    #[serde(default)]
    pub reviewing: bool,
    /// The user has an unread mention on this request.
    #[serde(default)]
    pub mentioned: bool,
    /// The head commit, when the list gives it. It lets the flags check skip a request.
    #[serde(default)]
    pub head_sha: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestDetail {
    pub row: MergeRequestRow,
    /// How many files changed, and the lines added and removed when the host says so.
    /// GitLab will merge it when the pipeline succeeds.
    pub auto_merge: bool,
    pub files_changed: Option<u32>,
    pub lines_added: Option<u32>,
    pub lines_removed: Option<u32>,
    pub description: String,
    pub state: String,
    pub labels: Vec<String>,
    pub reviewers: Vec<Person>,
    pub assignees: Vec<Person>,
    pub head_sha: String,
    pub merge_status: String,
    /// The merge base. The old side of every file diff.
    pub base_sha: String,
    pub start_sha: String,
    pub created_at: String,
    pub pipeline_status: Option<String>,
    pub milestone: Option<Milestone>,
    pub squash: bool,
    pub blocking_discussions_resolved: bool,
    pub remove_source_branch: bool,
    pub merge_error: Option<String>,
    /// `None` when the host has no approval feature or the call failed.
    pub approvals: Option<ApprovalState>,
    /// What each reviewer decided. Azure DevOps and GitHub fill it, since their reviews are per person.
    pub reviewer_votes: Vec<ReviewerVote>,
    /// Parts of the page that could not load, in plain words. The request still shows without them.
    pub warnings: Vec<String>,
}

/// What a reviewer decided, as Azure DevOps stores it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum VoteKind {
    Approved,
    ApprovedWithSuggestions,
    None,
    Waiting,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ReviewerVote {
    pub person: Person,
    pub vote: VoteKind,
    /// A policy asks for this person.
    pub required: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Milestone {
    pub id: i32,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalState {
    pub approved: bool,
    pub approvals_required: i32,
    pub approvals_left: i32,
    pub approved_by: Vec<Person>,
    pub user_has_approved: bool,
    pub user_can_approve: bool,
    /// The approval rules, such as code owners. Empty when the host does not list them.
    pub rules: Vec<ApprovalRule>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalRule {
    pub name: String,
    /// `code_owner`, `regular` or `any_approver`.
    pub kind: String,
    pub approvals_required: i32,
    pub approved_by: Vec<Person>,
    pub eligible: Vec<Person>,
    pub approved: bool,
}

/// A file Kensa uploaded. `markdown` is ready to put in a description or a comment.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UploadedFile {
    #[serde(default)]
    pub alt: String,
    pub url: String,
    pub markdown: String,
}

/// Where a comment sits in the diff. A new-side line has `new_line`. An old-side line has `old_line`.
/// A position with neither line is a comment on the whole file. A comment on several lines sits
/// on its last line, and `start_line` is the first one on the same side.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NotePosition {
    pub old_path: String,
    pub new_path: String,
    pub old_line: Option<i32>,
    pub new_line: Option<i32>,
    pub start_line: Option<i32>,
}

/// The shapes a position comes in: GitLab's snake_case with a `line_range`, or the page's own.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawNotePosition {
    #[serde(default, alias = "old_path")]
    old_path: String,
    #[serde(default, alias = "new_path")]
    new_path: String,
    #[serde(default, alias = "old_line")]
    old_line: Option<i32>,
    #[serde(default, alias = "new_line")]
    new_line: Option<i32>,
    #[serde(default, alias = "start_line")]
    start_line: Option<i32>,
    #[serde(default, alias = "line_range")]
    line_range: Option<RawLineRange>,
}

#[derive(Deserialize)]
struct RawLineRange {
    start: Option<RawRangeEnd>,
}

#[derive(Deserialize)]
struct RawRangeEnd {
    old_line: Option<i32>,
    new_line: Option<i32>,
}

impl<'de> Deserialize<'de> for NotePosition {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        RawNotePosition::deserialize(deserializer).map(Self::from)
    }
}

impl From<RawNotePosition> for NotePosition {
    fn from(raw: RawNotePosition) -> Self {
        // The range start counts on the side of the line the comment sits on.
        let from_range = raw.line_range.and_then(|range| range.start).and_then(|start| {
            if raw.new_line.is_some() { start.new_line } else { start.old_line }
        });
        let last = raw.new_line.or(raw.old_line);
        let start_line = raw.start_line.or(from_range).filter(|start| last.is_some_and(|end| *start < end));
        NotePosition {
            old_path: raw.old_path,
            new_path: raw.new_path,
            old_line: raw.old_line,
            new_line: raw.new_line,
            start_line
        }
    }
}

/// What a new comment is attached to: one line of the diff, or the whole file.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum PositionKind {
    Line,
    File,
}

/// A position plus the commits it was made against, to send when creating a comment. For a `File`
/// comment the line fields are ignored.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CommentPosition {
    pub kind: PositionKind,
    pub old_path: String,
    pub new_path: String,
    pub old_line: Option<i32>,
    pub new_line: Option<i32>,
    pub base_sha: String,
    pub start_sha: String,
    pub head_sha: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: i32,
    /// The id the host knows the note by, as text. GitHub comment ids are too big for `id`.
    #[serde(default)]
    pub remote_id: String,
    pub author: Person,
    pub body: String,
    pub created_at: String,
    /// GitLab writes system notes itself: "added 2 commits", "approved this merge request".
    pub system: bool,
    pub resolvable: bool,
    pub resolved: bool,
    pub position: Option<NotePosition>,
    /// The author's role, when the host says it with the comment. GitHub does. GitLab is asked apart.
    #[serde(default)]
    pub role: Option<String>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Discussion {
    pub id: String,
    pub notes: Vec<Note>,
    pub resolvable: bool,
    pub resolved: bool,
}

/// A comment saved on GitLab but not sent to anyone until the review is submitted.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DraftNote {
    pub id: i32,
    pub body: String,
    pub position: Option<NotePosition>,
    /// Set when the draft replies in an existing thread.
    pub reply_to: Option<String>,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Member {
    pub id: i32,
    pub name: String,
    pub username: String,
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LabelInfo {
    pub name: String,
    pub color: String,
}

/// The fields of a merge request Kensa can change. A field left out stays as it is.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeRequestUpdate {
    pub title: Option<String>,
    pub description: Option<String>,
    pub reviewer_ids: Option<Vec<i32>>,
    pub assignee_ids: Option<Vec<i32>>,
    pub labels: Option<Vec<String>>,
    /// `0` clears the milestone.
    pub milestone_id: Option<i32>,
    /// `close` or `reopen`.
    pub state_event: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MergeOptions {
    pub squash: bool,
    pub remove_source_branch: bool,
    /// Wait for the pipeline, then merge. GitLab does the merge.
    pub when_pipeline_succeeds: bool,
    /// The head commit the user looked at. GitLab refuses if the branch moved since.
    pub sha: String,
    /// Join by rebasing the branch first. Only hosts that list a rebase strategy accept this.
    pub rebase: Option<RebaseMode>,
    /// The full message of the squash commit: subject, blank line, body. Empty keeps the host's own.
    pub commit_message: Option<String>,
}

impl MergeOptions {
    /// The message to send. A message only means something for a squash, which makes one commit.
    pub fn squash_message(&self) -> Option<&str> {
        if !self.squash || self.rebase.is_some() {
            return None;
        }
        self.commit_message.as_deref().map(str::trim).filter(|text| !text.is_empty())
    }
}

/// How a rebase merge joins the target branch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum RebaseMode {
    /// Rebase, then fast-forward the target branch.
    FastForward,
    /// Rebase, then make a merge commit.
    Merge,
}

impl RebaseMode {
    /// The name the merge box and the host table use for this way to merge.
    pub fn name(self) -> &'static str {
        match self {
            Self::FastForward => "rebase",
            Self::Merge => "rebaseMerge",
        }
    }
}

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

/// The open merge requests that involve the user, newest first. A request that matches several
/// lists keeps the strongest reason: review, then assigned, then mine.
pub async fn inbox(
    api: &Api,
    instance_id: i32,
    user_id: i32,
    previous: &[MergeRequestRow],
) -> AppResult<Vec<MergeRequestRow>> {
    let base = "merge_requests?scope=all&state=opened&order_by=updated_at";
    let reviewer_path = format!("{base}&reviewer_id={user_id}");
    let assignee_path = format!("{base}&assignee_id={user_id}");
    let author_path = format!("{base}&author_id={user_id}");
    let (reviews, assigned, mine) = tokio::join!(
        api.get_all::<RawMr>(&reviewer_path),
        api.get_all::<RawMr>(&assignee_path),
        api.get_all::<RawMr>(&author_path),
    );
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for (list, reason) in [(reviews?, "review"), (assigned?, "assigned"), (mine?, "mine")] {
        for raw in &list {
            let known = rows
                .iter()
                .any(|row| row.project_id == raw.project_id && row.iid == raw.iid);
            if !known {
                rows.push(to_row(raw, instance_id, reason));
            }
        }
    }
    // Two more lookups. A failure in either leaves the rows as they are.
    // A request that has not changed since the last sync keeps its review state, so only the
    // ones that moved cost a request.
    let (mentions, states) = tokio::join!(
        mentions(api),
        review_states(api, &rows, user_id, previous)
    );
    for raw in mentions {
        match rows
            .iter_mut()
            .find(|row| row.project_id == raw.project_id && row.iid == raw.iid)
        {
            Some(row) => row.mentioned = true,
            None => {
                let mut row = to_row(&raw, instance_id, "mention");
                row.mentioned = true;
                rows.push(row);
            }
        }
    }
    for (project_id, iid) in states {
        if let Some(row) = rows
            .iter_mut()
            .find(|row| row.project_id == project_id && row.iid == iid)
        {
            row.reviewing = true;
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

#[derive(Deserialize)]
struct RawTodo {
    #[serde(default)]
    action_name: String,
    #[serde(default)]
    target: Option<serde_json::Value>,
}

/// Open merge requests where the user is mentioned or addressed, from their to-do list.
async fn mentions(api: &Api) -> Vec<RawMr> {
    // One request for every pending to-do on a merge request, then the two kinds that matter.
    let todos: AppResult<Vec<RawTodo>> = api
        .get_all("todos?type=MergeRequest&state=pending")
        .await;
    todos
        .unwrap_or_default()
        .into_iter()
        .filter(|todo| matches!(todo.action_name.as_str(), "mentioned" | "directly_addressed"))
        .filter_map(|todo| {
            todo.target
                .and_then(|target| serde_json::from_value::<RawMr>(target).ok())
        })
        .filter(|raw| raw.state == "opened")
        .collect()
}

#[derive(Deserialize)]
struct RawReviewer {
    user: RawPerson,
    #[serde(default)]
    state: String,
}

/// The requests the user has started reviewing, as `(project id, iid)`.
async fn review_states(
    api: &Api,
    rows: &[MergeRequestRow],
    user_id: i32,
    previous: &[MergeRequestRow],
) -> Vec<(i32, i32)> {
    let lookups = rows.iter().filter(|row| row.reason == "review").map(|row| async move {
        let before = previous
            .iter()
            .find(|old| old.project_id == row.project_id && old.iid == row.iid);
        if let Some(old) = before.filter(|old| old.updated_at == row.updated_at) {
            return old.reviewing.then_some((row.project_id, row.iid));
        }
        let reviewers: AppResult<Vec<RawReviewer>> = api
            .get(&format!(
                "projects/{}/merge_requests/{}/reviewers",
                row.project_id, row.iid
            ))
            .await;
        let started = reviewers.unwrap_or_default().iter().any(|reviewer| {
            reviewer.user.id == user_id && !matches!(reviewer.state.as_str(), "" | "unreviewed")
        });
        started.then_some((row.project_id, row.iid))
    });
    futures_util::future::join_all(lookups)
        .await
        .into_iter()
        .flatten()
        .collect()
}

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
fn is_expected_gap(error: &AppError) -> bool {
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

fn merge_body(options: &MergeOptions) -> serde_json::Value {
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

/// Merged or closed merge requests that involve the user. One page of each list, newest first.
pub async fn past(
    api: &Api,
    instance_id: i32,
    user_id: i32,
    state: &str,
) -> AppResult<Vec<MergeRequestRow>> {
    let base = format!("merge_requests?scope=all&state={state}&order_by=updated_at&per_page=50");
    let reviewer_path = format!("{base}&reviewer_id={user_id}");
    let assignee_path = format!("{base}&assignee_id={user_id}");
    let author_path = format!("{base}&author_id={user_id}");
    let (reviews, assigned, mine) = tokio::join!(
        api.get::<Vec<RawMr>>(&reviewer_path),
        api.get::<Vec<RawMr>>(&assignee_path),
        api.get::<Vec<RawMr>>(&author_path),
    );
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for (list, reason) in [(reviews?, "review"), (assigned?, "assigned"), (mine?, "mine")] {
        for raw in &list {
            let known = rows
                .iter()
                .any(|row| row.project_id == raw.project_id && row.iid == raw.iid);
            if !known {
                rows.push(to_row(raw, instance_id, reason));
            }
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

#[derive(Deserialize)]
struct RawDiff {
    old_path: String,
    new_path: String,
    #[serde(default)]
    new_file: bool,
    #[serde(default)]
    deleted_file: bool,
    #[serde(default)]
    renamed_file: bool,
    #[serde(default)]
    diff: String,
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

/// The diff of a merge request as one git patch, the same shape the local views read.
pub async fn merge_request_patch(
    api: &Api,
    project_id: i32,
    iid: i32,
) -> AppResult<String> {
    let files: Vec<RawDiff> = api
        .get_all(&format!("projects/{project_id}/merge_requests/{iid}/diffs"))
        .await?;
    Ok(files_to_patch(files))
}

fn files_to_patch(files: Vec<RawDiff>) -> String {
    let mut patch = String::new();
    for file in files {
        let (old, new) = (&file.old_path, &file.new_path);
        patch.push_str(&format!("diff --git a/{old} b/{new}\n"));
        if file.new_file {
            patch.push_str("new file mode 100644\n");
        } else if file.deleted_file {
            patch.push_str("deleted file mode 100644\n");
        } else if file.renamed_file {
            patch.push_str(&format!("rename from {old}\nrename to {new}\n"));
        }
        if file.diff.trim().is_empty() {
            // Binary, empty and too-large files come with no text.
            if !file.renamed_file && !file.new_file && !file.deleted_file {
                patch.push_str(&format!("Binary files a/{old} and b/{new} differ\n"));
            }
            continue;
        }
        let from = if file.new_file { "/dev/null".to_owned() } else { format!("a/{old}") };
        let to = if file.deleted_file { "/dev/null".to_owned() } else { format!("b/{new}") };
        patch.push_str(&format!("--- {from}\n+++ {to}\n{}", file.diff));
        if !file.diff.ends_with('\n') {
            patch.push('\n');
        }
    }
    patch
}

/// A commit of a merge request.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MrCommit {
    pub sha: String,
    pub short_sha: String,
    pub title: String,
    pub author_name: String,
    pub committed_at: String,
    /// The commit before it. The old side of its diff.
    pub parent_sha: String,
}

#[derive(Deserialize)]
struct RawCommit {
    id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    author_name: String,
    #[serde(default)]
    committed_date: String,
    #[serde(default)]
    parent_ids: Vec<String>,
}

/// The commits of a merge request, the first one made first.
pub async fn merge_request_commits(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<MrCommit>> {
    let raw: Vec<RawCommit> = api
        .get_all(&format!("projects/{project_id}/merge_requests/{iid}/commits"))
        .await?;
    let mut commits: Vec<MrCommit> = raw
        .into_iter()
        .map(|commit| MrCommit {
            short_sha: commit.id.chars().take(6).collect(),
            sha: commit.id,
            title: commit.title,
            author_name: commit.author_name,
            committed_at: commit.committed_date,
            parent_sha: commit.parent_ids.into_iter().next().unwrap_or_default(),
        })
        .collect();
    // GitLab lists the newest first.
    commits.reverse();
    Ok(commits)
}

/// One push to a merge request. Its head and base are the two sides of that push's diff.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MrVersion {
    pub id: i32,
    pub head_sha: String,
    pub base_sha: String,
    pub start_sha: String,
    pub created_at: String,
}

#[derive(Deserialize)]
struct RawVersion {
    id: i32,
    #[serde(default)]
    head_commit_sha: String,
    #[serde(default)]
    base_commit_sha: String,
    #[serde(default)]
    start_commit_sha: String,
    #[serde(default)]
    created_at: String,
}

/// The pushes to a merge request, the newest first.
pub async fn merge_request_versions(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<MrVersion>> {
    let raw: Vec<RawVersion> = api
        .get_all(&format!("projects/{project_id}/merge_requests/{iid}/versions"))
        .await?;
    Ok(raw
        .into_iter()
        .map(|version| MrVersion {
            id: version.id,
            head_sha: version.head_commit_sha,
            base_sha: version.base_commit_sha,
            start_sha: version.start_commit_sha,
            created_at: version.created_at,
        })
        .collect())
}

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
}

/// The latest pipeline of a merge request with its jobs.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PipelineInfo {
    pub id: i32,
    pub status: String,
    pub web_url: String,
    pub jobs: Vec<PipelineJob>,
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
            })
            .collect(),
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

/// The expiry date of the token in use, from the token's own record. Older GitLab versions do not
/// have that route, so any failure gives `None`.
pub async fn token_expiry(api: &Api) -> Option<String> {
    let value: serde_json::Value = api.get("personal_access_tokens/self").await.ok()?;
    value.get("expires_at")?.as_str().map(str::to_owned)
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

/// The log of a job as plain text. Colour codes are removed and only the last part is kept.
pub async fn job_log(api: &Api, project_id: i32, job_id: i32) -> AppResult<String> {
    const KEEP_BYTES: usize = 200 * 1024;
    let (bytes, _) = api
        .request(Method::GET, &format!("projects/{project_id}/jobs/{job_id}/trace"), None)
        .await?;
    let text = String::from_utf8_lossy(&bytes);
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
        return Ok(format!("…\n{}", &clean[start..]));
    }
    Ok(clean)
}

/// Change the text of a note.
pub async fn update_note(api: &Api, project_id: i32, iid: i32, note_id: i32, body: &str) -> AppResult<()> {
    api.send_empty(
        Method::PUT,
        &format!("{}/notes/{note_id}", mr_path(project_id, iid)),
        Some(serde_json::json!({ "body": body })),
    )
    .await
}

pub async fn delete_note(api: &Api, project_id: i32, iid: i32, note_id: i32) -> AppResult<()> {
    api.send_empty(
        Method::DELETE,
        &format!("{}/notes/{note_id}", mr_path(project_id, iid)),
        None,
    )
    .await
}

#[derive(Deserialize)]
struct RawAward {
    id: i32,
    name: String,
    user: RawPerson,
}

/// Every reaction on a note as `(award id, name, user id)`.
pub async fn award_emoji(
    api: &Api,
    project_id: i32,
    iid: i32,
    note_id: i32,
) -> AppResult<Vec<(String, String, i32)>> {
    let list: Vec<RawAward> = api
        .get_all(&format!("{}/notes/{note_id}/award_emoji", mr_path(project_id, iid)))
        .await?;
    Ok(list
        .into_iter()
        .map(|award| (award.id.to_string(), award.name, award.user.id))
        .collect())
}

pub async fn add_award(api: &Api, project_id: i32, iid: i32, note_id: i32, name: &str) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("{}/notes/{note_id}/award_emoji?name={name}", mr_path(project_id, iid)),
        None,
    )
    .await
}

pub async fn remove_award(
    api: &Api,
    project_id: i32,
    iid: i32,
    note_id: i32,
    award_id: &str,
) -> AppResult<()> {
    api.send_empty(
        Method::DELETE,
        &format!("{}/notes/{note_id}/award_emoji/{award_id}", mr_path(project_id, iid)),
        None,
    )
    .await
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

/// What a check of a connection found, for the onboarding checklist.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionReport {
    /// How long the host took to answer, in milliseconds.
    pub reachable_ms: f64,
    /// How the certificate was trusted: the CA file's name, or the system's roots.
    pub tls: String,
    pub version: String,
    /// `Enterprise`, `Community`, or empty when the host does not say.
    pub edition: String,
    pub scopes: Vec<String>,
    /// When the token stops working, if it expires.
    pub expires_at: Option<String>,
}

impl Api {
    /// Check the host and the token again and say what was found. The pieces are separate
    /// requests, so one that fails leaves the others in the report.
    pub async fn connection_report(&self, ca_path: Option<&str>) -> AppResult<ConnectionReport> {
        let started = Instant::now();
        let version: serde_json::Value = self.get("version").await?;
        let reachable_ms = started.elapsed().as_secs_f64() * 1000.0;
        let token: Option<serde_json::Value> = self.get("personal_access_tokens/self").await.ok();
        let scopes = token
            .as_ref()
            .and_then(|value| value.get("scopes"))
            .and_then(|value| value.as_array())
            .map(|list| list.iter().filter_map(|scope| scope.as_str().map(str::to_owned)).collect())
            .unwrap_or_default();
        Ok(ConnectionReport {
            reachable_ms,
            tls: ca_path
                .and_then(|path| std::path::Path::new(path).file_name())
                .map(|name| name.to_string_lossy().into_owned())
                .unwrap_or_else(|| "system certificates".to_owned()),
            version: version.get("version").and_then(|v| v.as_str()).unwrap_or_default().to_owned(),
            edition: match version.get("enterprise").and_then(|v| v.as_bool()) {
                Some(true) => "Enterprise".to_owned(),
                Some(false) => "Community".to_owned(),
                None => String::new(),
            },
            scopes,
            expires_at: token
                .as_ref()
                .and_then(|value| value.get("expires_at"))
                .and_then(|value| value.as_str())
                .map(str::to_owned),
        })
    }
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

/// What one commit changed, as a git patch.
pub async fn commit_patch(api: &Api, project_id: i32, sha: &str) -> AppResult<String> {
    let files: Vec<RawDiff> = api
        .get_all(&format!("projects/{project_id}/repository/commits/{sha}/diff"))
        .await?;
    Ok(files_to_patch(files))
}

#[derive(Deserialize)]
struct RawCompare {
    #[serde(default)]
    diffs: Vec<RawDiff>,
}

/// What changed from one commit to another, as a git patch.
pub async fn range_patch(api: &Api, project_id: i32, from: &str, to: &str) -> AppResult<String> {
    let compare: RawCompare = api
        .get(&format!(
            "projects/{project_id}/repository/compare?from={from}&to={to}&straight=true"
        ))
        .await?;
    Ok(files_to_patch(compare.diffs))
}

#[derive(Deserialize)]
struct RawNote {
    id: i32,
    author: RawPerson,
    #[serde(default)]
    body: String,
    #[serde(default)]
    created_at: String,
    #[serde(default)]
    system: bool,
    #[serde(default)]
    resolvable: bool,
    #[serde(default)]
    resolved: bool,
    #[serde(default)]
    position: Option<NotePosition>,
}

#[derive(Deserialize)]
struct RawDiscussion {
    id: String,
    #[serde(default)]
    notes: Vec<RawNote>,
}

#[derive(Deserialize)]
struct RawDraft {
    id: i32,
    #[serde(default)]
    note: String,
    #[serde(default)]
    position: Option<serde_json::Value>,
    #[serde(default)]
    in_reply_to_discussion_id: Option<String>,
}

fn mr_path(project_id: i32, iid: i32) -> String {
    format!("projects/{project_id}/merge_requests/{iid}")
}

pub async fn discussions(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<Discussion>> {
    let raw: Vec<RawDiscussion> = api
        .get_all(&format!("{}/discussions", mr_path(project_id, iid)))
        .await?;
    Ok(raw
        .into_iter()
        .map(|discussion| {
            let notes: Vec<Note> = discussion
                .notes
                .into_iter()
                .map(|note| Note {
                    id: note.id,
                    remote_id: note.id.to_string(),
                    author: person(note.author),
                    body: note.body,
                    created_at: note.created_at,
                    system: note.system,
                    resolvable: note.resolvable,
                    resolved: note.resolved,
                    position: note.position,
                    role: None,
                })
                .collect();
            let resolvable = notes.iter().any(|note| note.resolvable);
            let resolved = resolvable
                && notes
                    .iter()
                    .filter(|note| note.resolvable)
                    .all(|note| note.resolved);
            Discussion {
                id: discussion.id,
                notes,
                resolvable,
                resolved,
            }
        })
        .collect())
}

pub(crate) fn position_json(position: &CommentPosition) -> serde_json::Value {
    let file = position.kind == PositionKind::File;
    let mut map = serde_json::json!({
        "position_type": if file { "file" } else { "text" },
        "base_sha": position.base_sha,
        "start_sha": position.start_sha,
        "head_sha": position.head_sha,
        "old_path": position.old_path,
        "new_path": position.new_path,
    });
    if file {
        return map;
    }
    if let Some(line) = position.new_line {
        map["new_line"] = line.into();
    }
    if let Some(line) = position.old_line {
        map["old_line"] = line.into();
    }
    map
}

/// The position of a draft. A draft with no position, or an empty one, has none. A file draft has
/// a path and no line.
fn draft_position(value: Option<serde_json::Value>) -> Option<NotePosition> {
    let value = value?;
    let file = value.get("position_type").and_then(|kind| kind.as_str()) == Some("file");
    let position: NotePosition = serde_json::from_value(value).ok()?;
    let has_line = position.new_line.is_some() || position.old_line.is_some();
    let has_path = !position.new_path.is_empty() || !position.old_path.is_empty();
    (has_line || (file && has_path)).then_some(position)
}

/// Post a comment now. With `reply_to` it joins a thread. Without it, it starts a general comment.
pub async fn post_note(
    api: &Api,
    project_id: i32,
    iid: i32,
    body: &str,
    reply_to: Option<&str>,
) -> AppResult<()> {
    let base = mr_path(project_id, iid);
    let path = match reply_to {
        Some(discussion) => format!("{base}/discussions/{discussion}/notes"),
        None => format!("{base}/notes"),
    };
    api.send_empty(Method::POST, &path, Some(serde_json::json!({ "body": body })))
        .await
}

/// Start a thread on a line of the diff and post it now.
pub async fn post_diff_note(
    api: &Api,
    project_id: i32,
    iid: i32,
    body: &str,
    position: &CommentPosition,
) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("{}/discussions", mr_path(project_id, iid)),
        Some(serde_json::json!({ "body": body, "position": position_json(position) })),
    )
    .await
}

pub async fn resolve_discussion(
    api: &Api,
    project_id: i32,
    iid: i32,
    discussion_id: &str,
    resolved: bool,
) -> AppResult<()> {
    api.send_empty(
        Method::PUT,
        &format!("{}/discussions/{discussion_id}", mr_path(project_id, iid)),
        Some(serde_json::json!({ "resolved": resolved })),
    )
    .await
}

pub async fn drafts(api: &Api, project_id: i32, iid: i32) -> AppResult<Vec<DraftNote>> {
    let raw: Vec<RawDraft> = api
        .get_all(&format!("{}/draft_notes", mr_path(project_id, iid)))
        .await?;
    Ok(raw
        .into_iter()
        .map(|draft| DraftNote {
            id: draft.id,
            body: draft.note,
            position: draft_position(draft.position),
            reply_to: draft.in_reply_to_discussion_id.filter(|id| !id.is_empty()),
        })
        .collect())
}

/// Save a comment as part of the pending review. Nobody sees it until the review is submitted.
pub async fn create_draft(
    api: &Api,
    project_id: i32,
    iid: i32,
    body: &str,
    position: Option<&CommentPosition>,
    reply_to: Option<&str>,
) -> AppResult<()> {
    let mut payload = serde_json::json!({ "note": body });
    if let Some(position) = position {
        payload["position"] = position_json(position);
    }
    if let Some(discussion) = reply_to {
        payload["in_reply_to_discussion_id"] = discussion.into();
    }
    api.send_empty(
        Method::POST,
        &format!("{}/draft_notes", mr_path(project_id, iid)),
        Some(payload),
    )
    .await
}

pub async fn delete_draft(api: &Api, project_id: i32, iid: i32, draft_id: i32) -> AppResult<()> {
    api.send_empty(
        Method::DELETE,
        &format!("{}/draft_notes/{draft_id}", mr_path(project_id, iid)),
        None,
    )
    .await
}

/// Send every pending comment at once.
pub async fn publish_drafts(api: &Api, project_id: i32, iid: i32) -> AppResult<()> {
    api.send_empty(
        Method::POST,
        &format!("{}/draft_notes/bulk_publish", mr_path(project_id, iid)),
        None,
    )
    .await
}

pub(crate) fn percent_encode(value: &str) -> String {
    value
        .bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (byte as char).to_string()
            }
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

/// Split `/group/project/uploads/<32 hex>/<name>` into the secret and the file name.
pub fn upload_parts(url: &str) -> Option<(String, String)> {
    let start = url.find("/uploads/")? + "/uploads/".len();
    let (secret, name) = url[start..].split_once('/')?;
    let valid = secret.len() == 32 && secret.bytes().all(|byte| byte.is_ascii_hexdigit());
    (valid && !name.is_empty()).then(|| (secret.to_owned(), name.to_owned()))
}

/// A file at one commit, so a diff can show the lines around a change.
pub async fn repository_file(
    api: &Api,
    project_id: i32,
    git_ref: &str,
    path: &str,
) -> AppResult<Option<String>> {
    api.get_text(&format!(
        "projects/{project_id}/repository/files/{}/raw?ref={}",
        percent_encode(path),
        percent_encode(git_ref)
    ))
    .await
}

/// A file at one commit as bytes, for pictures.
pub async fn repository_file_bytes(
    api: &Api,
    project_id: i32,
    git_ref: &str,
    path: &str,
) -> Option<Vec<u8>> {
    let (bytes, _) = api
        .get_bytes(&format!(
            "projects/{project_id}/repository/files/{}/raw?ref={}",
            percent_encode(path),
            percent_encode(git_ref)
        ))
        .await
        .ok()?;
    Some(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn merge_options(squash: bool, message: Option<&str>) -> MergeOptions {
        MergeOptions {
            squash,
            remove_source_branch: false,
            when_pipeline_succeeds: false,
            sha: "abc".to_owned(),
            rebase: None,
            commit_message: message.map(str::to_owned),
        }
    }

    #[test]
    fn sends_the_squash_message_only_for_a_squash() {
        let body = merge_body(&merge_options(true, Some("Fix (!1)\n\nWhy.\n")));
        assert_eq!(body["squash_commit_message"], "Fix (!1)\n\nWhy.");
        assert!(merge_body(&merge_options(false, Some("Fix"))).get("squash_commit_message").is_none());
        assert!(merge_body(&merge_options(true, Some("  "))).get("squash_commit_message").is_none());
        assert!(merge_body(&merge_options(true, None)).get("squash_commit_message").is_none());
    }

    #[test]
    fn reads_a_single_line_and_a_range_position() {
        let single: NotePosition = serde_json::from_str(
            r#"{ "old_path": "a.rs", "new_path": "a.rs", "old_line": null, "new_line": 7,
                 "line_range": { "start": { "type": "new", "new_line": 7, "old_line": null },
                                 "end": { "type": "new", "new_line": 7, "old_line": null } } }"#,
        )
        .unwrap();
        assert_eq!((single.new_line, single.start_line), (Some(7), None));
        let range: NotePosition = serde_json::from_str(
            r#"{ "old_path": "a.rs", "new_path": "a.rs", "new_line": 9,
                 "line_range": { "start": { "type": "new", "new_line": 6, "old_line": null },
                                 "end": { "type": "new", "new_line": 9, "old_line": null } } }"#,
        )
        .unwrap();
        assert_eq!((range.new_line, range.start_line), (Some(9), Some(6)));
        let old_side: NotePosition = serde_json::from_str(
            r#"{ "old_path": "a.rs", "new_path": "a.rs", "old_line": 4, "new_line": null,
                 "line_range": { "start": { "type": "old", "new_line": null, "old_line": 2 } } }"#,
        )
        .unwrap();
        assert_eq!((old_side.old_line, old_side.start_line), (Some(4), Some(2)));
    }

    #[test]
    fn a_position_survives_a_round_trip() {
        let position: NotePosition = serde_json::from_str(
            r#"{ "oldPath": "a.rs", "newPath": "a.rs", "oldLine": null, "newLine": 9, "startLine": 6 }"#,
        )
        .unwrap();
        assert_eq!(position.start_line, Some(6));
        let json = serde_json::to_string(&position).unwrap();
        let again: NotePosition = serde_json::from_str(&json).unwrap();
        assert_eq!((again.new_line, again.start_line), (Some(9), Some(6)));
    }

    #[test]
    fn normalises_addresses() {
        assert_eq!(normalise_base_url("gitlab.example.com/").unwrap(), "https://gitlab.example.com");
        assert_eq!(normalise_base_url("https://git.corp.io/").unwrap(), "https://git.corp.io");
        assert!(normalise_base_url("http://git.corp.io").is_err());
        assert!(normalise_base_url("http://localhost:8080").is_ok());
        assert!(normalise_base_url("  ").is_err());
    }

    fn position(kind: PositionKind) -> CommentPosition {
        CommentPosition {
            kind,
            old_path: "src/a.ts".to_owned(),
            new_path: "src/b.ts".to_owned(),
            old_line: None,
            new_line: Some(4),
            base_sha: "b".to_owned(),
            start_sha: "s".to_owned(),
            head_sha: "h".to_owned(),
        }
    }

    #[test]
    fn builds_a_line_position() {
        let json = position_json(&position(PositionKind::Line));
        assert_eq!(json["position_type"], "text");
        assert_eq!(json["new_line"], 4);
        assert_eq!(json["new_path"], "src/b.ts");
    }

    #[test]
    fn builds_a_file_position_without_lines() {
        let json = position_json(&position(PositionKind::File));
        assert_eq!(json["position_type"], "file");
        assert_eq!(json["new_path"], "src/b.ts");
        assert_eq!(json["old_path"], "src/a.ts");
        assert_eq!(json["head_sha"], "h");
        assert!(json.get("new_line").is_none() && json.get("old_line").is_none());
    }

    #[test]
    fn reads_file_and_line_drafts() {
        let file = serde_json::json!({ "position_type": "file", "old_path": "a", "new_path": "a" });
        assert!(draft_position(Some(file)).is_some_and(|p| p.new_line.is_none()));
        let line = serde_json::json!({ "position_type": "text", "new_path": "a", "new_line": 3 });
        assert_eq!(draft_position(Some(line)).and_then(|p| p.new_line), Some(3));
        let empty = serde_json::json!({ "position_type": "text", "new_path": "", "old_path": "" });
        assert!(draft_position(Some(empty)).is_none());
        assert!(draft_position(None).is_none());
    }

    #[test]
    fn reads_the_project_path() {
        assert_eq!(project_path("group/sub/project!42"), "group/sub/project");
    }

    // ---- tolerant reading of real answers ----

    const MINIMAL: &str = r#"{ "iid": 12, "project_id": 3, "title": "Fix it",
        "author": { "id": 1, "name": "Ada", "username": "ada" },
        "source_branch": "fix", "target_branch": "main",
        "web_url": "https://gitlab.example/group/sub/project/-/merge_requests/12",
        "updated_at": "2026-01-01T00:00:00Z", "references": { "full": "group/sub/project!12" } }"#;

    #[test]
    fn reads_a_minimal_merge_request() {
        let raw: RawMr = serde_json::from_str(MINIMAL).unwrap();
        assert_eq!(to_row(&raw, 1, "").project_path, "group/sub/project");
        assert!(raw.blocking_discussions_resolved, "a missing flag does not block the merge");
    }

    #[test]
    fn reads_nulls_from_a_ghost_author_a_deleted_milestone_and_no_pipeline() {
        let raw: RawMr = serde_json::from_str(
            r#"{ "iid": 1, "project_id": 3, "title": null, "description": null, "state": "merged",
                 "draft": null, "has_conflicts": null, "author": null, "reviewers": null,
                 "assignees": null, "labels": null, "source_branch": null, "target_branch": "main",
                 "web_url": "https://gitlab.example/g/p/-/merge_requests/1", "updated_at": "x",
                 "diff_refs": { "base_sha": null, "start_sha": null }, "head_pipeline": null,
                 "milestone": null, "sha": null, "squash": null,
                 "blocking_discussions_resolved": null, "references": null }"#,
        )
        .unwrap();
        let row = to_row(&raw, 1, "");
        assert_eq!(row.source_branch, "");
        assert_eq!(row.author.username, "");
        assert!(!row.draft && !row.has_conflicts);
        assert!(raw.blocking_discussions_resolved);
        // `references` is gone, so the path comes from the address.
        assert_eq!(row.project_path, "g/p");
    }

    #[test]
    fn reads_a_draft_with_a_closed_state_and_a_fork_source() {
        let raw: RawMr = serde_json::from_str(
            r#"{ "iid": 2, "project_id": 3, "title": "Draft: wip", "state": "closed",
                 "work_in_progress": true, "author": { "id": 9, "name": "Ghost User", "username": "ghost" },
                 "source_branch": "a", "target_branch": "main", "source_project_id": 77,
                 "web_url": "https://gitlab.example/g/p/-/merge_requests/2", "updated_at": "x",
                 "references": { "full": "g/p!2" }, "changes_count": "1000+" }"#,
        )
        .unwrap();
        assert!(to_row(&raw, 1, "").draft);
        assert_eq!(raw.changes_count.as_deref(), Some("1000+"));
    }

    #[test]
    fn reads_approvals_with_nulls() {
        let raw: RawApprovals = serde_json::from_str(
            r#"{ "approved": null, "approvals_required": null, "approvals_left": null,
                 "approved_by": [ { "user": null }, { "user": { "id": 1, "name": "A", "username": "a" } } ] }"#,
        )
        .unwrap();
        assert_eq!(raw.approved_by.len(), 2);
        assert_eq!(raw.approvals_left, 0);
    }

    #[test]
    fn a_missing_route_is_not_a_warning_but_a_server_error_is() {
        assert!(is_expected_gap(&AppError::Unauthorized("no".to_owned())));
        assert!(is_expected_gap(&AppError::Network("GitLab did not find that (HTTP 404).".to_owned())));
        assert!(!is_expected_gap(&AppError::Network("GitLab answered with 502 Bad Gateway.".to_owned())));
    }

    #[test]
    fn an_unreadable_answer_names_the_call_and_the_reason() {
        let error = serde_json::from_str::<RawApprovals>("[1]").err().unwrap();
        let message = AppError::unreadable("GitLab", "projects/1/merge_requests/2?x=1", &error).to_string();
        assert!(message.contains("projects/1/merge_requests/2 "), "{message}");
        assert!(!message.contains("x=1"));
        assert!(message.contains("invalid type"), "{message}");
    }
}
