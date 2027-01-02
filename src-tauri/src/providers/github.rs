use std::time::Instant;

use serde::Deserialize;

use crate::devtools;
use crate::error::{AppError, AppResult};
use crate::providers::http::client;
use crate::providers::model::{Connection, MergeRequestRow, Person};
use crate::providers::remote::RemoteRepo;
use crate::util::stable_key;

pub(crate) const API: &str = "https://api.github.com";
/// What Kensa stores as the address of github.com.
pub const BASE_URL: &str = "https://github.com";

/// One GET. It goes to the dev network log like every GitLab request.
pub(crate) async fn get<T: serde::de::DeserializeOwned>(
    token: &str,
    path_and_query: &str,
) -> AppResult<T> {
    let url = format!("{API}/{path_and_query}");
    let started_at = devtools::now_ms();
    let timer = Instant::now();
    let cached = etags()
        .lock()
        .ok()
        .and_then(|map| map.get(&url).cloned());
    let mut request = client()?
        .get(&url)
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28");
    if let Some((tag, _)) = &cached {
        request = request.header("If-None-Match", tag);
    }
    let sent = request.send().await;
    let elapsed = timer.elapsed().as_secs_f64() * 1000.0;
    let path = path_and_query.split('?').next().unwrap_or(path_and_query);
    let response = match sent {
        Ok(response) => response,
        Err(_) => {
            let message = "Could not reach GitHub. Check your network.";
            devtools::record_http("GET", "api.github.com", &url, path, 0, started_at, elapsed, 0, Vec::new(), Some(message));
            return Err(AppError::Network(message.to_owned()));
        }
    };
    let status = response.status();
    let tag = response
        .headers()
        .get("etag")
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);
    let mut bytes = response.bytes().await.map(|bytes| bytes.to_vec()).unwrap_or_default();
    // Not modified: the answer GitHub gave last time still stands.
    let reused = status.as_u16() == 304;
    if let (true, Some((_, body))) = (reused, cached) {
        bytes = body;
    }
    let error = (!status.is_success() && !reused).then(|| match status.as_u16() {
        401 | 403 => format!(
            "GitHub rejected the token (HTTP {}). Check that it is current and may read pull requests.",
            status.as_u16()
        ),
        404 => "GitHub did not find that (HTTP 404). Check that the token may see this repository.".to_owned(),
        other => format!("GitHub answered with {other}."),
    });
    devtools::record_http_detail(
        "GET",
        "api.github.com",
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
            request_body: None,
            response_body: devtools::preview(&bytes, "application/json"),
        },
    );
    if let Some(message) = error {
        return Err(if matches!(status.as_u16(), 401 | 403) {
            AppError::Unauthorized(message)
        } else {
            AppError::Network(message)
        });
    }
    if let (Some(tag), false, Ok(mut map)) = (tag, reused, etags().lock()) {
        // A small cap, so the memory held for this stays small.
        if map.len() > 200 {
            map.clear();
        }
        map.insert(url.clone(), (tag, bytes.clone()));
    }
    serde_json::from_slice(&bytes).map_err(|error| AppError::unreadable("GitHub", path, &error))
}

type EtagMap = std::collections::HashMap<String, (String, Vec<u8>)>;

/// The last answer and its tag for each address, kept in memory for the run.
fn etags() -> &'static std::sync::Mutex<EtagMap> {
    static MAP: std::sync::OnceLock<std::sync::Mutex<EtagMap>> = std::sync::OnceLock::new();
    MAP.get_or_init(Default::default)
}

#[derive(Deserialize)]
struct UserBody {
    id: i64,
    login: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    avatar_url: Option<String>,
}

/// Check a token and learn who it belongs to.
pub async fn connect(token: &str) -> AppResult<Connection> {
    let user: UserBody = get(token, "user").await?;
    Ok(Connection {
        base_url: BASE_URL.to_owned(),
        version: "REST 2022-11-28".to_owned(),
        user_id: user.id as i32,
        name: user.name.filter(|name| !name.is_empty()).unwrap_or_else(|| user.login.clone()),
        username: user.login,
        avatar_url: user.avatar_url,
    })
}

#[derive(Deserialize)]
struct SearchBody {
    #[serde(default)]
    items: Vec<SearchItem>,
}

#[derive(Deserialize)]
struct SearchUser {
    id: i64,
    login: String,
    #[serde(default)]
    avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct SearchItem {
    number: i32,
    title: String,
    repository_url: String,
    user: SearchUser,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    comments: i32,
    html_url: String,
    updated_at: String,
}

/// The open pull requests that involve the user. A pull request in several lists keeps the
/// strongest reason: review, then assigned, then mine.
pub async fn inbox(token: &str, instance_id: i32, login: &str) -> AppResult<Vec<MergeRequestRow>> {
    let search = |qualifier: &'static str| {
        let path = format!(
            "search/issues?q=is:pr+is:open+{qualifier}:{login}&sort=updated&per_page=100"
        );
        async move { get::<SearchBody>(token, &path).await }
    };
    let (reviews, assigned, mine) = tokio::join!(
        search("review-requested"),
        search("assignee"),
        search("author")
    );
    let mut rows: Vec<MergeRequestRow> = Vec::new();
    for (list, reason) in [(reviews?, "review"), (assigned?, "assigned"), (mine?, "mine")] {
        for item in list.items {
            let full_name = item
                .repository_url
                .strip_prefix(&format!("{API}/repos/"))
                .unwrap_or(&item.repository_url)
                .to_owned();
            let project_id = stable_key(&full_name);
            if rows.iter().any(|row| row.project_id == project_id && row.iid == item.number) {
                continue;
            }
            rows.push(MergeRequestRow {
                instance_id,
                project_id,
                iid: item.number,
                title: item.title,
                project_path: full_name,
                author: Person {
                    id: item.user.id as i32,
                    name: item.user.login.clone(),
                    username: item.user.login,
                    avatar_url: item.user.avatar_url,
                },
                // The search does not return branches. They arrive with the pull request page.
                source_branch: String::new(),
                target_branch: String::new(),
                draft: item.draft,
                has_conflicts: false,
                comments: item.comments,
                web_url: item.html_url,
                updated_at: item.updated_at,
                reason: reason.to_owned(),
                reviewing: false,
                mentioned: false,
                head_sha: String::new(),
            });
        }
    }
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    Ok(rows)
}

/// Merged or closed pull requests that involve the user, newest first. One page of each list.
pub async fn past(
    token: &str,
    instance_id: i32,
    login: &str,
    state: &str,
) -> AppResult<Vec<MergeRequestRow>> {
    let filter = if state == "merged" { "is:merged" } else { "is:closed+is:unmerged" };
    let path =
        format!("search/issues?q=is:pr+{filter}+involves:{login}&sort=updated&per_page=50");
    let found: SearchBody = get(token, &path).await?;
    Ok(found
        .items
        .into_iter()
        .map(|item| {
            let full_name = item
                .repository_url
                .strip_prefix(&format!("{API}/repos/"))
                .unwrap_or(&item.repository_url)
                .to_owned();
            MergeRequestRow {
                instance_id,
                project_id: stable_key(&full_name),
                iid: item.number,
                title: item.title,
                project_path: full_name,
                author: Person {
                    id: item.user.id as i32,
                    name: item.user.login.clone(),
                    username: item.user.login,
                    avatar_url: item.user.avatar_url,
                },
                source_branch: String::new(),
                target_branch: String::new(),
                draft: item.draft,
                has_conflicts: false,
                comments: item.comments,
                web_url: item.html_url,
                updated_at: item.updated_at,
                reason: String::new(),
                reviewing: false,
                mentioned: false,
                head_sha: String::new(),
            }
        })
        .collect())
}

/// Every repository the user can reach, across their own account and every organisation. GitHub
/// gives 100 at a time, so this reads page after page. The answers carry ETags, so reading the list
/// again costs almost nothing when nothing changed.
pub async fn all_repos(token: &str) -> AppResult<Vec<RemoteRepo>> {
    const MAX_PAGES: u32 = 30;
    let mut found = Vec::new();
    for page in 1..=MAX_PAGES {
        let batch: Vec<RepoBody> = get(
            token,
            &format!(
                "user/repos?sort=pushed&per_page=100&page={page}&affiliation=owner,collaborator,organization_member"
            ),
        )
        .await?;
        let count = batch.len();
        found.extend(batch.into_iter().map(|repo| RemoteRepo {
            full_name: repo.full_name,
            description: repo.description.unwrap_or_default(),
            http_url: repo.clone_url,
            ssh_url: repo.ssh_url,
        }));
        if count < 100 {
            break;
        }
    }
    Ok(found)
}

#[derive(Deserialize)]
struct RepoBody {
    full_name: String,
    #[serde(default)]
    description: Option<String>,
    clone_url: String,
    #[serde(default)]
    ssh_url: String,
}

/// The repositories the user can reach, the most recently pushed first.
#[derive(serde::Deserialize)]
struct UserSearch {
    #[serde(default)]
    items: Vec<UserHit>,
}

#[derive(serde::Deserialize)]
struct UserHit {
    login: String,
    id: i64,
}

/// People on GitHub whose name or login matches. Their email is the private noreply address,
/// which GitHub accepts for a co-author line and links to the account.
pub async fn search_people(
    token: &str,
    query: &str,
) -> AppResult<Vec<crate::providers::remote::PersonHit>> {
    let found: UserSearch =
        get(token, &format!("search/users?per_page=8&q={}", query.trim().replace(' ', "+"))).await?;
    Ok(found
        .items
        .into_iter()
        .map(|user| crate::providers::remote::PersonHit {
            email: format!("{}+{}@users.noreply.github.com", user.id, user.login),
            name: user.login,
            host: "github.com".to_owned(),
        })
        .collect())
}


/// The repository, ref and path in the web address of a file, `/owner/repo/blob/ref/path`. A branch
/// name can hold slashes. Files Kensa stores are under `kensa/`, so those split there.
fn blob_parts(path: &str) -> Option<(String, &str, &str)> {
    let mut parts = path.trim_start_matches('/').splitn(4, '/');
    let (owner, repo, view, rest) = (parts.next()?, parts.next()?, parts.next()?, parts.next()?);
    if view != "blob" && view != "raw" {
        return None;
    }
    let at = rest.find("/kensa/").or_else(|| rest.find('/'))?;
    Some((format!("{owner}/{repo}"), &rest[..at], &rest[at + 1..]))
}

/// A file at a web address on github.com, with the token, for pictures and videos of a private
/// repository. The caller checks that the address is on github.com.
pub async fn web_file(token: &str, url: &str) -> Option<Vec<u8>> {
    let path = url.strip_prefix(BASE_URL)?.split(['?', '#']).next()?;
    // The page of a file wants a browser session. The API takes the token.
    if let Some((full_name, git_ref, file)) = blob_parts(path) {
        return crate::providers::github_pulls::file_bytes(token, &full_name, git_ref, file).await;
    }
    let response = client().ok()?.get(url).bearer_auth(token).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    response.bytes().await.ok().map(|bytes| bytes.to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_the_address_of_a_file() {
        assert_eq!(
            blob_parts("/acme/web/blob/main/docs/a.png"),
            Some(("acme/web".to_owned(), "main", "docs/a.png"))
        );
        assert_eq!(
            blob_parts("/acme/web/blob/kensa/uploads/kensa/2026/ab-a.png"),
            Some(("acme/web".to_owned(), "kensa/uploads", "kensa/2026/ab-a.png"))
        );
        assert_eq!(blob_parts("/user-attachments/assets/1234"), None);
    }
}
