use std::time::{Duration, Instant};

use reqwest::header::HeaderMap;
use reqwest::{Certificate, Client, Method, StatusCode};
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::providers::model::Connection;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);

/// The most pages one list reads. GitLab gives up to 100 rows a page.
const MAX_PAGES: usize = 20;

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
pub(super) fn api_message(bytes: &[u8]) -> Option<String> {
    let value: serde_json::Value = serde_json::from_slice(bytes).ok()?;
    let message = value.get("message").or_else(|| value.get("error"))?;
    Some(match message {
        serde_json::Value::String(text) => text.clone(),
        other => other.to_string(),
    })
}

/// Response headers for the dev log. Cookies and anything that could carry a token are left out.
pub(super) fn safe_headers(headers: &HeaderMap) -> Vec<(String, String)> {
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
pub(super) fn sent_headers(content_type: Option<&str>) -> Vec<(String, String)> {
    let mut list = vec![("private-token".to_owned(), "[hidden]".to_owned())];
    if let Some(content_type) = content_type {
        list.push(("content-type".to_owned(), content_type.to_owned()));
    }
    list
}

pub(super) fn describe_network_error(error: &reqwest::Error) -> String {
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
    pub(super) client: Client,
    pub(super) base_url: String,
    pub(super) token: String,
}

impl Api {
    pub fn new(base_url: &str, token: &str, ca_path: Option<&str>) -> AppResult<Self> {
        Ok(Self {
            client: build_client(ca_path)?,
            base_url: base_url.trim_end_matches('/').to_owned(),
            token: token.to_owned(),
        })
    }

    pub(super) fn host(&self) -> &str {
        self.base_url
            .split_once("://")
            .map_or(self.base_url.as_str(), |(_, rest)| rest)
    }

    /// One request. Returns the status, the body and the next page number, if the answer has one.
    /// Every request goes to the dev network log with its safe response headers.
    pub(super) async fn request(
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

/// The expiry date of the token in use, from the token's own record. Older GitLab versions do not
/// have that route, so any failure gives `None`.
pub async fn token_expiry(api: &Api) -> Option<String> {
    let value: serde_json::Value = api.get("personal_access_tokens/self").await.ok()?;
    value.get("expires_at")?.as_str().map(str::to_owned)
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
