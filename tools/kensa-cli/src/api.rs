//! A small GitHub REST client for one repository.

use reqwest::{Client, Method};
use serde_json::Value;

pub struct Api {
    http: Client,
    token: String,
    pub owner: String,
    pub repo: String,
}

impl Api {
    pub fn new(token: String, owner: String, repo: String) -> Result<Self, String> {
        let http = Client::builder()
            .user_agent("kensa-cli")
            .build()
            .map_err(|error| format!("Could not start the network client: {error}"))?;
        Ok(Self { http, token, owner, repo })
    }

    /// One call. `path` starts with `/` and is relative to the repository, except `/user`.
    async fn send(&self, method: Method, path: &str, body: Option<Value>) -> Result<Value, String> {
        let url = if path.starts_with("/user") {
            format!("https://api.github.com{path}")
        } else {
            format!("https://api.github.com/repos/{}/{}{path}", self.owner, self.repo)
        };
        let mut request = self
            .http
            .request(method.clone(), &url)
            .bearer_auth(&self.token)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28");
        if let Some(body) = &body {
            request = request.json(body);
        }
        let response = request.send().await.map_err(|_| "Could not reach GitHub.".to_owned())?;
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        if status.is_success() {
            return Ok(serde_json::from_str(&text).unwrap_or(Value::Null));
        }
        let detail = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|value| value.get("message").and_then(Value::as_str).map(str::to_owned))
            .unwrap_or_default();
        Err(match status.as_u16() {
            401 => "GitHub rejected the token Kensa has saved. Reconnect GitHub in Kensa, Settings, Connections.".to_owned(),
            code => format!("GitHub answered {code} to {method} {path}: {detail}"),
        })
    }

    pub async fn get(&self, path: &str) -> Result<Value, String> {
        self.send(Method::GET, path, None).await
    }

    pub async fn post(&self, path: &str, body: Value) -> Result<Value, String> {
        self.send(Method::POST, path, Some(body)).await
    }

    pub async fn patch(&self, path: &str, body: Value) -> Result<Value, String> {
        self.send(Method::PATCH, path, Some(body)).await
    }

    pub async fn put(&self, path: &str, body: Value) -> Result<Value, String> {
        self.send(Method::PUT, path, Some(body)).await
    }

    pub async fn delete(&self, path: &str) -> Result<Value, String> {
        self.send(Method::DELETE, path, None).await
    }

    /// Every item of a list, a hundred at a time.
    pub async fn list(&self, path: &str) -> Result<Vec<Value>, String> {
        let mut all = Vec::new();
        for page in 1..=10 {
            let joiner = if path.contains('?') { '&' } else { '?' };
            let batch = self.get(&format!("{path}{joiner}per_page=100&page={page}")).await?;
            let items = batch.as_array().cloned().unwrap_or_default();
            let count = items.len();
            all.extend(items);
            if count < 100 {
                break;
            }
        }
        Ok(all)
    }

    /// The token as an HTTP basic header value, for git over https. It goes to git in the
    /// environment, never on a command line where other programs could read it.
    pub fn git_auth_header(&self) -> String {
        use base64::Engine;
        let pair = format!("x-access-token:{}", self.token);
        format!("AUTHORIZATION: basic {}", base64::engine::general_purpose::STANDARD.encode(pair))
    }
}
