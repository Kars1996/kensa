use std::time::Duration;

use reqwest::{Certificate, Client, StatusCode};
use serde::Deserialize;

use crate::error::{AppError, AppResult};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);

/// What Kensa learns about a host and the user when it connects.
#[derive(Debug, Clone)]
pub struct Connection {
    pub base_url: String,
    pub version: String,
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
fn client(ca_path: Option<&str>) -> AppResult<Client> {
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

async fn get<T: serde::de::DeserializeOwned>(
    client: &Client,
    base_url: &str,
    path: &str,
    token: &str,
) -> AppResult<T> {
    let response = client
        .get(format!("{base_url}/api/v4/{path}"))
        .header("PRIVATE-TOKEN", token)
        .send()
        .await
        .map_err(|error| AppError::Network(describe_network_error(&error)))?;
    match response.status() {
        StatusCode::OK => response
            .json::<T>()
            .await
            .map_err(|_| AppError::Network("That address did not answer like GitLab.".to_owned())),
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => Err(AppError::Unauthorized(
            "GitLab rejected the token. Check that it is current and has the api scope.".to_owned(),
        )),
        StatusCode::NOT_FOUND => Err(AppError::Network(
            "That address did not answer like GitLab. Check the host name.".to_owned(),
        )),
        status => Err(AppError::Network(format!("GitLab answered with {status}."))),
    }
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

/// Check a token against a host and read the version and the user.
pub async fn connect(base_url: &str, token: &str, ca_path: Option<&str>) -> AppResult<Connection> {
    let base_url = normalise_base_url(base_url)?;
    let client = client(ca_path)?;
    let version: VersionBody = get(&client, &base_url, "version", token).await?;
    let user: UserBody = get(&client, &base_url, "user", token).await?;
    Ok(Connection {
        base_url,
        version: version.version,
        username: user.username,
        name: user.name,
        avatar_url: user.avatar_url,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalises_addresses() {
        assert_eq!(normalise_base_url("gitlab.example.com/").unwrap(), "https://gitlab.example.com");
        assert_eq!(normalise_base_url("https://git.corp.io/").unwrap(), "https://git.corp.io");
        assert!(normalise_base_url("http://git.corp.io").is_err());
        assert!(normalise_base_url("http://localhost:8080").is_ok());
        assert!(normalise_base_url("  ").is_err());
    }
}
