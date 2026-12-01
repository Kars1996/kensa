//! Files for comments and descriptions. GitLab and Azure DevOps keep an upload on the host. GitHub
//! has no API for that, so Kensa can commit the file to the repository when the user opts in.

use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use futures_util::stream;
use reqwest::{Body, Method};
use serde_json::json;
use tokio::io::AsyncReadExt;

use crate::error::{AppError, AppResult};
use crate::providers::azure_boards_model::attachment_markdown;
use crate::providers::azure_pulls::Target;
use crate::providers::gitlab::UploadedFile;

/// The setting that lets Kensa store uploads in a GitHub repository.
pub const REPO_STORE_SETTING: &str = "uploadsGithubRepo";
/// The setting for the branch that holds the files. It is made from the default branch.
pub const REPO_BRANCH_SETTING: &str = "uploadsGithubBranch";
pub const DEFAULT_BRANCH: &str = "kensa-uploads";
/// The largest file Kensa puts in a repository. The contents API takes the file as base64 in JSON.
pub const REPO_LIMIT: u64 = 25 * 1024 * 1024;
/// The attachment limit of Azure DevOps work items. Pull request attachments have no documented
/// limit, so the same number is a guard and the host has the last word.
pub const AZURE_LIMIT: u64 = 130 * 1024 * 1024;
/// How much of a file one read from disk takes.
const CHUNK: usize = 256 * 1024;

/// The data of a file to upload. A big file stays on disk and goes out in chunks.
pub enum Payload {
    Bytes(Vec<u8>),
    Disk { path: PathBuf, len: u64 },
}

impl Payload {
    /// A file on disk, with the name the host will show.
    pub async fn from_path(path: &str) -> AppResult<(String, Self)> {
        let path = PathBuf::from(path);
        let meta = tokio::fs::metadata(&path)
            .await
            .map_err(|_| AppError::InvalidInput("Kensa could not open that file.".to_owned()))?;
        if !meta.is_file() {
            return Err(AppError::InvalidInput("Pick a file, not a folder.".to_owned()));
        }
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .map_or_else(|| "file".to_owned(), clean_name);
        Ok((name, Self::Disk { path, len: meta.len() }))
    }

    pub fn len(&self) -> u64 {
        match self {
            Self::Bytes(bytes) => bytes.len() as u64,
            Self::Disk { len, .. } => *len,
        }
    }

    /// The whole file in memory, for calls that need it as text.
    pub async fn read_all(self) -> AppResult<Vec<u8>> {
        match self {
            Self::Bytes(bytes) => Ok(bytes),
            Self::Disk { path, .. } => tokio::fs::read(&path)
                .await
                .map_err(|_| AppError::Io("Kensa could not read that file.".to_owned())),
        }
    }

    /// A request body. A file on disk is read in chunks while it is sent.
    pub fn body(self) -> Body {
        match self {
            Self::Bytes(bytes) => Body::from(bytes),
            Self::Disk { path, .. } => {
                let state = (None::<tokio::fs::File>, Some(path));
                let chunks = stream::unfold(state, |(file, path)| async move {
                    let mut file = match (file, path) {
                        (Some(file), _) => file,
                        (None, Some(path)) => match tokio::fs::File::open(path).await {
                            Ok(file) => file,
                            Err(error) => return Some((Err(error), (None, None))),
                        },
                        (None, None) => return None,
                    };
                    let mut buffer = vec![0_u8; CHUNK];
                    match file.read(&mut buffer).await {
                        Ok(0) => None,
                        Ok(count) => {
                            buffer.truncate(count);
                            Some((Ok(buffer), (Some(file), None)))
                        }
                        Err(error) => Some((Err(error), (None, None))),
                    }
                });
                Body::wrap_stream(chunks)
            }
        }
    }
}

/// A file name that is safe in a path and in markdown: no folders, no control characters.
pub fn clean_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or(name);
    let cleaned: String = last.chars().filter(|c| !c.is_control()).collect();
    let cleaned = cleaned.trim().trim_start_matches('.').to_owned();
    if cleaned.is_empty() { "file".to_owned() } else { cleaned }
}

/// Markdown for a file: a picture shows in the text, any other file is a link.
pub fn file_markdown(name: &str, url: &str) -> String {
    attachment_markdown(name, url)
}

/// A 64-bit FNV-1a hash as 16 hex digits. It makes a file name in the repository unique per content.
pub fn content_hash(bytes: &[u8]) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// The year of a time given in seconds since 1970, in UTC.
pub fn year_of(epoch_secs: i64) -> i64 {
    // Days to civil date, from Howard Hinnant's algorithm.
    let z = epoch_secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    yoe + era * 400 + i64::from(month <= 2)
}

/// Where a file goes in the repository: `kensa/<year>/<hash>-<name>`.
pub fn repo_path(year: i64, hash: &str, name: &str) -> String {
    format!("kensa/{year}/{hash}-{}", clean_name(name).replace(' ', "-"))
}

/// A link that renders in a comment. `?raw=true` makes GitHub send the file and not its page.
/// On a private repository the reader needs access to it.
pub fn repo_link(full_name: &str, branch: &str, path: &str) -> String {
    format!(
        "https://github.com/{full_name}/blob/{}/{}?raw=true",
        encode_path(branch),
        encode_path(path)
    )
}

/// A path with each part percent-encoded and the slashes kept.
fn encode_path(path: &str) -> String {
    let parts: Vec<String> = path.split('/').map(crate::providers::gitlab::percent_encode).collect();
    parts.join("/")
}

/// The branch name saved in settings, or the default when it is empty or not a plain branch name.
pub fn branch_or_default(saved: Option<&str>) -> String {
    let name = saved.map(|text| text.trim().trim_matches('"')).unwrap_or_default();
    let plain = !name.is_empty()
        && name.len() <= 100
        && !name.starts_with(['-', '/', '.'])
        && !name.contains("..")
        && name.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c));
    if plain { name.to_owned() } else { DEFAULT_BRANCH.to_owned() }
}

/// The address of a pull request attachment, relative to the organisation.
pub fn azure_attachment_path(target: &Target, number: i32, name: &str) -> String {
    format!(
        "{}/_apis/git/repositories/{}/pullRequests/{number}/attachments/{}?api-version={}",
        crate::providers::azure::segment(&target.project),
        crate::providers::azure::segment(&target.repo),
        crate::providers::azure::segment(name),
        crate::providers::azure::API_VERSION
    )
}

/// Attach a file to an Azure DevOps pull request and give the markdown that shows it.
pub async fn upload_azure_pull(
    target: &Target,
    number: i32,
    name: &str,
    payload: Payload,
) -> AppResult<UploadedFile> {
    if payload.len() > AZURE_LIMIT {
        return Err(too_big("Azure DevOps", AZURE_LIMIT));
    }
    let name = clean_name(name);
    let url = format!("{}/{}", target.org_url, azure_attachment_path(target, number, &name));
    let response = crate::providers::azure::client()?
        .post(&url)
        .basic_auth("", Some(&target.token))
        .header("Content-Type", "application/octet-stream")
        .header("Content-Length", payload.len().to_string())
        .body(payload.body())
        .send()
        .await
        .map_err(|_| AppError::Network("Could not reach Azure DevOps. Check your network.".to_owned()))?;
    let status = response.status();
    let answer: serde_json::Value = response.json().await.unwrap_or_default();
    if matches!(status.as_u16(), 401 | 403) {
        return Err(AppError::Unauthorized(
            "Azure DevOps rejected the token. It needs the Code (read and write) scope to attach files."
                .to_owned(),
        ));
    }
    let address = answer["url"].as_str().filter(|_| status.is_success()).ok_or_else(|| {
        AppError::Network(answer["message"].as_str().map_or_else(
            || format!("Azure DevOps answered with {}.", status.as_u16()),
            str::to_owned,
        ))
    })?;
    Ok(UploadedFile {
        alt: name.clone(),
        url: address.to_owned(),
        markdown: file_markdown(&name, address),
    })
}

fn too_big(host: &str, limit: u64) -> AppError {
    AppError::InvalidInput(format!(
        "That file is too big. {host} takes files up to {} MB.",
        limit / (1024 * 1024)
    ))
}

/// The body of the contents API call that adds one file. A new file has no `sha`.
pub fn contents_payload(name: &str, bytes: &[u8], branch: &str) -> serde_json::Value {
    json!({
        "message": format!("Add {name} from a Kensa comment"),
        "content": base64::engine::general_purpose::STANDARD.encode(bytes),
        "branch": branch,
    })
}

/// Put a file in a GitHub repository, on the upload branch, and give the markdown that shows it.
/// The branch is made from the default branch when it does not exist yet.
pub async fn upload_github_repo(
    token: &str,
    full_name: &str,
    branch: &str,
    name: &str,
    payload: Payload,
) -> AppResult<UploadedFile> {
    use crate::providers::github::get;
    if payload.len() > REPO_LIMIT {
        return Err(too_big("Storing in the repository", REPO_LIMIT));
    }
    let name = clean_name(name);
    let bytes = payload.read_all().await?;
    ensure_branch(token, full_name, branch).await?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_secs() as i64);
    let path = repo_path(year_of(now), &content_hash(&bytes), &name);
    let endpoint = format!("repos/{full_name}/contents/{}", encode_path(&path));
    // The same content on the same name is already there. Reuse it.
    let existing: AppResult<serde_json::Value> = get(token, &format!("{endpoint}?ref={branch}")).await;
    if existing.is_err() {
        crate::providers::github_pulls::send_json(
            Method::PUT,
            token,
            &endpoint,
            &contents_payload(&name, &bytes, branch),
        )
        .await?;
    }
    let url = repo_link(full_name, branch, &path);
    Ok(UploadedFile { alt: name.clone(), markdown: file_markdown(&name, &url), url })
}

async fn ensure_branch(token: &str, full_name: &str, branch: &str) -> AppResult<()> {
    use crate::providers::github::get;
    let found: AppResult<serde_json::Value> =
        get(token, &format!("repos/{full_name}/branches/{}", crate::providers::gitlab::percent_encode(branch))).await;
    if found.is_ok() {
        return Ok(());
    }
    let repo: serde_json::Value = get(token, &format!("repos/{full_name}")).await?;
    let default = repo["default_branch"].as_str().unwrap_or("main").to_owned();
    let head: serde_json::Value = get(
        token,
        &format!("repos/{full_name}/git/ref/heads/{}", crate::providers::gitlab::percent_encode(&default)),
    )
    .await?;
    let sha = head["object"]["sha"]
        .as_str()
        .ok_or_else(|| AppError::Network("GitHub did not name the default branch.".to_owned()))?;
    crate::providers::github_pulls::send_json(
        Method::POST,
        token,
        &format!("repos/{full_name}/git/refs"),
        &json!({ "ref": format!("refs/heads/{branch}"), "sha": sha }),
    )
    .await
    .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target() -> Target {
        Target {
            org_url: "https://dev.azure.com/acme".to_owned(),
            token: String::new(),
            user_id: String::new(),
            project: "My Project".to_owned(),
            repo: "web app".to_owned(),
        }
    }

    #[test]
    fn builds_the_azure_attachment_path() {
        let path = azure_attachment_path(&target(), 42, "shot 1.png");
        assert_eq!(
            path,
            "My%20Project/_apis/git/repositories/web%20app/pullRequests/42/attachments/shot%201.png?api-version=7.1"
        );
    }

    #[test]
    fn builds_the_repository_path_and_link() {
        let path = repo_path(2026, "00ff00ff00ff00ff", "my shot.png");
        assert_eq!(path, "kensa/2026/00ff00ff00ff00ff-my-shot.png");
        assert_eq!(
            repo_link("acme/web", "kensa-uploads", &path),
            "https://github.com/acme/web/blob/kensa-uploads/kensa/2026/00ff00ff00ff00ff-my-shot.png?raw=true"
        );
    }

    #[test]
    fn hashes_by_content() {
        assert_eq!(content_hash(b"a"), content_hash(b"a"));
        assert_ne!(content_hash(b"a"), content_hash(b"b"));
        assert_eq!(content_hash(b"").len(), 16);
    }

    #[test]
    fn finds_the_year() {
        assert_eq!(year_of(0), 1970);
        assert_eq!(year_of(1_767_225_600), 2026);
        assert_eq!(year_of(1_767_225_599), 2025);
    }

    #[test]
    fn cleans_names() {
        assert_eq!(clean_name("C:\\Users\\me\\a b.png"), "a b.png");
        assert_eq!(clean_name("../../etc/passwd"), "passwd");
        assert_eq!(clean_name("  "), "file");
        assert_eq!(clean_name(".hidden"), "hidden");
    }

    #[test]
    fn picks_a_safe_branch() {
        assert_eq!(branch_or_default(None), "kensa-uploads");
        assert_eq!(branch_or_default(Some("\"uploads/main\"")), "uploads/main");
        assert_eq!(branch_or_default(Some("bad branch")), "kensa-uploads");
        assert_eq!(branch_or_default(Some("../x")), "kensa-uploads");
    }

    #[test]
    fn writes_markdown_by_kind() {
        assert_eq!(file_markdown("a.png", "https://x/a.png"), "![a.png](https://x/a.png)");
        assert_eq!(file_markdown("a.mp4", "https://x/a.mp4"), "[a.mp4](https://x/a.mp4)");
       
    }

    #[test]
    fn builds_the_contents_payload() {
        let payload = contents_payload("a.txt", b"hi", "kensa-uploads");
        assert_eq!(payload["content"], "aGk=");
        assert_eq!(payload["branch"], "kensa-uploads");
        assert!(payload.get("sha").is_none());
    }
}
