//! Azure DevOps. This file holds what every Azure call shares: the address of the organisation,
//! one request function that goes to the dev network log, and the connection check.

use std::time::Instant;

use reqwest::{Client, Method};
use serde::Deserialize;
use serde_json::Value;

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::providers::gitlab::Connection;
use crate::providers::remote::RemoteRepo;

pub const HOST: &str = "dev.azure.com";
/// The API version every call asks for.
pub const API_VERSION: &str = "7.1";

pub(crate) fn client() -> AppResult<Client> {
    Client::builder()
        .user_agent("Kensa")
        .build()
        .map_err(|_| AppError::Network("Could not start the network client.".to_owned()))
}

/// A stable number for an id that is text, such as a GUID. Rows and routes use numbers.
pub fn key(text: &str) -> i32 {
    let mut hash: u32 = 2_166_136_261;
    for byte in text.to_lowercase().bytes() {
        hash ^= u32::from(byte);
        hash = hash.wrapping_mul(16_777_619);
    }
    ((hash & 0x7FFF_FFFF) as i32).max(1)
}

/// The address Kensa stores for an organisation, from whatever the user typed: `org`,
/// `dev.azure.com/org`, `https://dev.azure.com/org/` or an older `https://org.visualstudio.com`.
pub fn organisation_url(input: &str) -> AppResult<String> {
    let text = input.trim().trim_end_matches('/');
    if text.is_empty() {
        return Err(AppError::InvalidInput(
            "Enter the name of your Azure DevOps organisation.".to_owned(),
        ));
    }
    let without_scheme = text.trim_start_matches("https://").trim_start_matches("http://");
    // `https://org@dev.azure.com/org` is what a clone address looks like.
    let without_user = without_scheme.split_once('@').map_or(without_scheme, |(_, rest)| rest);
    if let Some(org) = without_user.strip_suffix(".visualstudio.com") {
        return Ok(format!("https://{HOST}/{org}"));
    }
    if let Some(rest) = without_user.strip_prefix(&format!("{HOST}/")) {
        let org = rest.split('/').next().unwrap_or_default();
        if !org.is_empty() {
            return Ok(format!("https://{HOST}/{org}"));
        }
    }
    if !without_user.contains('/') && !without_user.contains('.') {
        return Ok(format!("https://{HOST}/{without_user}"));
    }
    Err(AppError::InvalidInput(
        "Kensa supports Azure DevOps Services at dev.azure.com. Enter the organisation name, for example `contoso`."
            .to_owned(),
    ))
}

/// The path and query of a call, with the API version added. `query` may be empty.
pub(crate) fn api(path: &str, query: &str) -> String {
    if query.is_empty() {
        format!("{path}?api-version={API_VERSION}")
    } else {
        format!("{path}?{query}&api-version={API_VERSION}")
    }
}

/// One call to Azure DevOps. `path_and_query` is relative to the organisation, for example
/// `_apis/projects?api-version=7.1`. A body is sent as JSON. The answer is read as `T`.
pub(crate) async fn request<T: serde::de::DeserializeOwned>(
    method: Method,
    org_url: &str,
    token: &str,
    path_and_query: &str,
    body: Option<&Value>,
) -> AppResult<T> {
    request_with_type(method, org_url, token, path_and_query, body, "application/json").await
}

/// The same call with another content type for the body. Work item edits need
/// `application/json-patch+json`.
pub(crate) async fn request_with_type<T: serde::de::DeserializeOwned>(
    method: Method,
    org_url: &str,
    token: &str,
    path_and_query: &str,
    body: Option<&Value>,
    content_type: &str,
) -> AppResult<T> {
    let bytes = send_typed(
        method,
        org_url,
        token,
        path_and_query,
        body,
        "application/json",
        content_type,
    )
    .await?;
    // A delete answers with nothing, which reads as `null`.
    let bytes = if bytes.is_empty() { b"null".to_vec() } else { bytes };
    serde_json::from_slice(&bytes)
        .map_err(|error| AppError::unreadable("Azure DevOps", path_and_query, &error))
}

/// The raw bytes of a call, for file contents and pictures. `accept` is the type asked for.
pub(crate) async fn send(
    method: Method,
    org_url: &str,
    token: &str,
    path_and_query: &str,
    body: Option<&Value>,
    accept: &str,
) -> AppResult<Vec<u8>> {
    send_typed(method, org_url, token, path_and_query, body, accept, "application/json").await
}

pub(crate) async fn send_typed(
    method: Method,
    org_url: &str,
    token: &str,
    path_and_query: &str,
    body: Option<&Value>,
    accept: &str,
    content_type: &str,
) -> AppResult<Vec<u8>> {
    send_full(method, org_url, token, path_and_query, body, accept, content_type).await.map(|(bytes, _)| bytes)
}

/// The same call, also giving the continuation token of a list that pages by token, such as the
/// graph users.
pub(crate) async fn send_full(
    method: Method,
    org_url: &str,
    token: &str,
    path_and_query: &str,
    body: Option<&Value>,
    accept: &str,
    content_type: &str,
) -> AppResult<(Vec<u8>, Option<String>)> {
    let url = format!("{org_url}/{path_and_query}");
    let started_at = devtools::now_ms();
    let timer = Instant::now();
    let mut request = client()?
        .request(method.clone(), &url)
        .basic_auth("", Some(token))
        .header("Accept", accept);
    if let Some(body) = body {
        request = request.header("Content-Type", content_type).body(body.to_string());
    }
    let path = path_and_query.split('?').next().unwrap_or(path_and_query);
    let sent = request.send().await;
    let elapsed = timer.elapsed().as_secs_f64() * 1000.0;
    let response = match sent {
        Ok(response) => response,
        Err(_) => {
            let message = "Could not reach Azure DevOps. Check your network.";
            devtools::record_http(
                method.as_str(),
                HOST,
                &url,
                path,
                0,
                started_at,
                elapsed,
                0,
                Vec::new(),
                Some(message),
            );
            return Err(AppError::Network(message.to_owned()));
        }
    };
    let status = response.status();
    let response_type = response
        .headers()
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("application/json")
        .to_owned();
    let continuation = response
        .headers()
        .get("x-ms-continuationtoken")
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
    // Azure answers an expired or wrong token with a sign-in page and a 200 or a 203.
    let signed_out = response_type.contains("text/html") || status.as_u16() == 203;
    let error = (!status.is_success() || signed_out).then(|| match status.as_u16() {
        401 | 403 | 203 => format!(
            "Azure DevOps rejected the token (HTTP {}). Check that it is current and has the scopes Kensa needs.",
            status.as_u16()
        ),
        // Azure says what it could not find, such as a project or a work item type.
        404 => match message_of(&bytes) {
            Some(detail) => format!("Azure DevOps did not find that (HTTP 404): {detail}"),
            None => "Azure DevOps did not find that (HTTP 404).".to_owned(),
        },
        other if signed_out => format!("Azure DevOps answered with a sign-in page ({other})."),
        // Azure explains a refusal in its own words, such as which policy blocks a merge.
        other => message_of(&bytes).unwrap_or_else(|| format!("Azure DevOps answered with {other}.")),
    });
    devtools::record_http_detail(
        method.as_str(),
        HOST,
        &url,
        path,
        u32::from(status.as_u16()),
        started_at,
        elapsed,
        bytes.len(),
        Vec::new(),
        error.as_deref(),
        devtools::Exchange {
            request_headers: vec![("authorization".to_owned(), "[hidden]".to_owned())],
            request_body: body.map(|value| value.to_string()),
            response_body: devtools::preview(&bytes, &response_type),
        },
    );
    if let Some(message) = error {
        return Err(if matches!(status.as_u16(), 401 | 403 | 203) || signed_out {
            AppError::Unauthorized(message)
        } else if status.as_u16() == 404 {
            AppError::NotFound(message)
        } else {
            AppError::Network(message)
        });
    }
    Ok((bytes, continuation))
}

pub(crate) async fn get<T: serde::de::DeserializeOwned>(
    org_url: &str,
    token: &str,
    path_and_query: &str,
) -> AppResult<T> {
    request(Method::GET, org_url, token, path_and_query, None).await
}

/// The `message` of an Azure error body.
fn message_of(bytes: &[u8]) -> Option<String> {
    let value: Value = serde_json::from_slice(bytes).ok()?;
    value.get("message")?.as_str().map(|text| text.trim().to_owned()).filter(|text| !text.is_empty())
}

/// The file or picture at an address on Azure DevOps, signed in with the token. `url` may be a full
/// address, which is only sent the token when it is inside the organisation.
pub(crate) async fn get_bytes(org_url: &str, token: &str, url: &str) -> AppResult<Vec<u8>> {
    let relative = url.strip_prefix(&format!("{org_url}/")).unwrap_or(url);
    send(Method::GET, org_url, token, relative, None, "*/*").await
}

/// The kind of picture in some bytes, from how it starts. Avatars come with no file name.
pub(crate) fn sniff_image(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0x89, b'P', b'N', b'G', ..] => Some("image/png"),
        [0xFF, 0xD8, 0xFF, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some("image/webp"),
        _ if bytes.starts_with(b"<svg") || bytes.starts_with(b"<?xml") => Some("image/svg+xml"),
        _ => None,
    }
}

/// Text made safe for one part of a path, such as a project name with a space in it.
pub(crate) fn segment(text: &str) -> String {
    crate::providers::gitlab::percent_encode(text)
}

/// A connected organisation and the user the token belongs to.
pub struct AzureConnection {
    pub connection: Connection,
    /// The user's GUID, which review votes and searches need.
    pub remote_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConnectionData {
    authenticated_user: AuthenticatedUser,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AuthenticatedUser {
    id: String,
    #[serde(default)]
    provider_display_name: String,
    #[serde(default)]
    properties: Option<Value>,
}

/// Check a token against an organisation and read who it belongs to.
pub async fn connect(org_url: &str, token: &str) -> AppResult<AzureConnection> {
    let data: ConnectionData = get(
        org_url,
        token,
        "_apis/connectionData?connectOptions=none&lastChangeId=-1&lastChangeId64=-1",
    )
    .await?;
    let user = data.authenticated_user;
    let account = user
        .properties
        .as_ref()
        .and_then(|properties| properties.pointer("/Account/$value"))
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned();
    let name = if user.provider_display_name.is_empty() {
        account.clone()
    } else {
        user.provider_display_name
    };
    Ok(AzureConnection {
        connection: Connection {
            base_url: org_url.to_owned(),
            version: format!("REST {API_VERSION}"),
            user_id: key(&user.id),
            username: if account.is_empty() { name.clone() } else { account },
            name,
            avatar_url: None,
        },
        remote_id: user.id,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepoList {
    #[serde(default)]
    value: Vec<RepoBody>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RepoBody {
    name: String,
    project: RepoProject,
    #[serde(default)]
    ssh_url: String,
    #[serde(default)]
    is_disabled: bool,
}

#[derive(Deserialize)]
struct RepoProject {
    name: String,
}

/// The address a clone uses, with the project and repository names made safe for a path.
pub fn clone_url(org_url: &str, project: &str, repo: &str) -> String {
    format!("{org_url}/{}/_git/{}", segment(project), segment(repo))
}

/// Every repository of the organisation that the token can see, as `Project/repo`. One request
/// lists them across all projects.
pub async fn all_repos(org_url: &str, token: &str) -> AppResult<Vec<RemoteRepo>> {
    let list: RepoList = get(org_url, token, &api("_apis/git/repositories", "")).await?;
    let mut repos: Vec<RemoteRepo> = list
        .value
        .into_iter()
        .filter(|repo| !repo.is_disabled)
        .map(|repo| RemoteRepo {
            full_name: format!("{}/{}", repo.project.name, repo.name),
            description: String::new(),
            http_url: clone_url(org_url, &repo.project.name, &repo.name),
            ssh_url: repo.ssh_url,
        })
        .collect();
    repos.sort_by(|a, b| a.full_name.to_lowercase().cmp(&b.full_name.to_lowercase()));
    Ok(repos)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_repository_list() {
        let list: RepoList = serde_json::from_str(
            r#"{"value":[{"name":"web app","project":{"name":"Shop Front"},"sshUrl":"git@ssh.dev.azure.com:v3/contoso/Shop%20Front/web%20app"},
            {"name":"old","project":{"name":"Shop Front"},"isDisabled":true}]}"#,
        )
        .unwrap();
        assert_eq!(list.value.len(), 2);
        assert_eq!(
            clone_url("https://dev.azure.com/contoso", "Shop Front", "web app"),
            "https://dev.azure.com/contoso/Shop%20Front/_git/web%20app"
        );
    }

    #[test]
    fn recognises_pictures() {
        assert_eq!(sniff_image(&[0x89, b'P', b'N', b'G', 1]), Some("image/png"));
        assert_eq!(sniff_image(b"hello"), None);
    }

    #[test]
    fn reads_an_organisation_from_what_people_type() {
        for input in [
            "contoso",
            "dev.azure.com/contoso",
            "https://dev.azure.com/contoso/",
            "https://contoso@dev.azure.com/contoso/Project/_git/repo",
            "https://contoso.visualstudio.com",
        ] {
            assert_eq!(organisation_url(input).unwrap(), "https://dev.azure.com/contoso", "{input}");
        }
        assert!(organisation_url("git.example.com/x").is_err());
        assert!(organisation_url("  ").is_err());
    }

    #[test]
    fn keys_are_stable_and_positive() {
        assert_eq!(key("ABC"), key("abc"));
        assert!(key("00000000-0000-0000-0000-000000000000") > 0);
    }
}
