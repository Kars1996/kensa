//! Personal uploads to an S3-compatible bucket: Amazon S3, Cloudflare R2, Backblaze B2, MinIO.
//! Requests are signed with AWS Signature Version 4. The secret access key comes from the OS
//! keychain, it is never part of the config, and it never appears in a log or an error.

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use hmac::{Hmac, KeyInit, Mac};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use specta::Type;

use crate::error::{AppError, AppResult};
use crate::providers::gitlab::UploadedFile;
use crate::providers::uploads::{clean_name, content_hash, file_markdown};

type HmacSha256 = Hmac<Sha256>;

/// The largest file Kensa sends to a bucket. It is hashed and sent from memory.
pub const S3_LIMIT: u64 = 100 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(180);

/// Where the files go. This is saved in settings. It holds no secret.
#[derive(Debug, Clone, Default, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase", default)]
pub struct S3Config {
    /// The service address, such as `https://<account>.r2.cloudflarestorage.com`. Empty means Amazon S3.
    pub endpoint: String,
    pub bucket: String,
    pub region: String,
    /// A folder in the bucket, such as `kensa/`.
    pub prefix: String,
    /// The address readers use, such as a CDN or a custom domain. Empty means the bucket address.
    pub public_url: String,
    /// Put the bucket in the path (`host/bucket/key`) and not in the host name (`bucket.host/key`).
    pub path_style: bool,
    pub access_key_id: String,
}

impl S3Config {
    /// What is missing, in words for the user. `None` means the config can be used.
    pub fn problem(&self) -> Option<&'static str> {
        if self.bucket.trim().is_empty() {
            Some("Fill in the bucket name.")
        } else if self.access_key_id.trim().is_empty() {
            Some("Fill in the access key ID.")
        } else if self.region.trim().is_empty() && self.endpoint.trim().is_empty() {
            Some("Fill in the region.")
        } else {
            None
        }
    }

    fn region(&self) -> &str {
        let region = self.region.trim();
        if region.is_empty() { "auto" } else { region }
    }
}

/// The scheme and host (with a port) of the service address.
fn service_host(config: &S3Config) -> (String, String) {
    let text = config.endpoint.trim().trim_end_matches('/');
    if text.is_empty() {
        return ("https".to_owned(), format!("s3.{}.amazonaws.com", config.region.trim()));
    }
    let (scheme, rest) = match text.split_once("://") {
        Some((scheme, rest)) => (scheme.to_lowercase(), rest),
        None => ("https".to_owned(), text),
    };
    let host = rest.split('/').next().unwrap_or(rest).to_owned();
    (scheme, host)
}

/// Percent-encode a key for a URL path. Slashes stay. This is the form S3 signs.
pub fn encode_key(key: &str) -> String {
    key.split('/').map(crate::providers::gitlab::percent_encode).collect::<Vec<_>>().join("/")
}

/// The address of an object, the `Host` header value and the encoded path that is signed.
#[derive(Debug, PartialEq, Eq)]
pub struct ObjectUrl {
    pub url: String,
    pub host: String,
    pub path: String,
}

pub fn object_url(config: &S3Config, key: &str) -> ObjectUrl {
    let (scheme, host) = service_host(config);
    let bucket = config.bucket.trim();
    let (host, path) = if config.path_style {
        (host, format!("/{}/{}", crate::providers::gitlab::percent_encode(bucket), encode_key(key)))
    } else {
        (format!("{bucket}.{host}"), format!("/{}", encode_key(key)))
    };
    ObjectUrl { url: format!("{scheme}://{host}{path}"), host, path }
}

/// The address that goes in the markdown: the public prefix and the key, else the object address.
pub fn public_link(config: &S3Config, key: &str) -> String {
    let base = config.public_url.trim().trim_end_matches('/');
    if base.is_empty() { object_url(config, key).url } else { format!("{base}/{}", encode_key(key)) }
}

/// The key of a file: the folder from settings, a hash of the content, and the clean name. The
/// hash keeps two different files with the same name apart.
pub fn object_key(prefix: &str, name: &str, bytes: &[u8]) -> String {
    let name = clean_name(name).replace(' ', "-");
    let file = format!("{}-{name}", content_hash(bytes));
    let folder = prefix.trim().trim_matches('/');
    if folder.is_empty() { file } else { format!("{folder}/{file}") }
}

/// A content type from the file name. Hosts show a picture only with the right one.
pub fn content_type(name: &str) -> &'static str {
    let ext = name.rsplit_once('.').map(|(_, ext)| ext.to_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "pdf" => "application/pdf",
        "txt" | "log" => "text/plain",
        "md" => "text/markdown",
        "csv" => "text/csv",
        "html" => "text/html",
        "json" => "application/json",
        "xml" => "application/xml",
        "zip" => "application/zip",
        "gz" => "application/gzip",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        _ => "application/octet-stream",
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    hex(&Sha256::digest(bytes))
}

fn hmac(key: &[u8], data: &str) -> Vec<u8> {
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC takes a key of any length");
    mac.update(data.as_bytes());
    mac.finalize().into_bytes().to_vec()
}

/// What goes into one signature.
pub struct SigningInput<'a> {
    pub method: &'a str,
    /// The encoded path, as sent.
    pub path: &'a str,
    /// The query as `a=1&b=2`, already encoded and sorted. Empty for none.
    pub query: &'a str,
    /// Every header to sign. Names are lower case. The order does not matter.
    pub headers: &'a [(&'a str, &'a str)],
    pub payload_hash: &'a str,
    pub region: &'a str,
    pub service: &'a str,
    /// The time as `YYYYMMDDTHHMMSSZ`.
    pub amz_date: &'a str,
}

/// The canonical request and the list of signed header names.
fn canonical_request(input: &SigningInput) -> (String, String) {
    let mut headers: Vec<(String, String)> = input
        .headers
        .iter()
        .map(|(name, value)| (name.to_lowercase(), value.split_whitespace().collect::<Vec<_>>().join(" ")))
        .collect();
    headers.sort();
    let canonical: String = headers.iter().map(|(name, value)| format!("{name}:{value}\n")).collect();
    let signed = headers.iter().map(|(name, _)| name.as_str()).collect::<Vec<_>>().join(";");
    let request = format!(
        "{}\n{}\n{}\n{canonical}\n{signed}\n{}",
        input.method, input.path, input.query, input.payload_hash
    );
    (request, signed)
}

/// The `Authorization` header value for a request, with AWS Signature Version 4.
pub fn authorization(input: &SigningInput, access_key_id: &str, secret: &str) -> String {
    let (request, signed) = canonical_request(input);
    let day = &input.amz_date[..8];
    let scope = format!("{day}/{}/{}/aws4_request", input.region, input.service);
    let to_sign = format!(
        "AWS4-HMAC-SHA256\n{}\n{scope}\n{}",
        input.amz_date,
        sha256_hex(request.as_bytes())
    );
    let date_key = hmac(format!("AWS4{secret}").as_bytes(), day);
    let region_key = hmac(&date_key, input.region);
    let service_key = hmac(&region_key, input.service);
    let signing_key = hmac(&service_key, "aws4_request");
    let signature = hex(&hmac(&signing_key, &to_sign));
    format!(
        "AWS4-HMAC-SHA256 Credential={access_key_id}/{scope}, SignedHeaders={signed}, Signature={signature}"
    )
}

/// `YYYYMMDDTHHMMSSZ` for a time given in seconds since 1970, in UTC.
pub fn amz_date(epoch_secs: i64) -> String {
    let days = epoch_secs.div_euclid(86_400);
    let secs = epoch_secs.rem_euclid(86_400);
    // Days to civil date, from Howard Hinnant's algorithm.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!(
        "{year:04}{month:02}{day:02}T{:02}{:02}{:02}Z",
        secs / 3600,
        secs % 3600 / 60,
        secs % 60
    )
}

fn now_secs() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_secs() as i64)
}

/// The words for a failed answer. S3 sends XML with a `Code` and a `Message`.
pub fn describe_failure(status: u16, body: &str) -> String {
    let tag = |name: &str| {
        let open = format!("<{name}>");
        let start = body.find(&open)? + open.len();
        let end = body[start..].find(&format!("</{name}>"))? + start;
        Some(body[start..end].trim().to_owned()).filter(|text| !text.is_empty())
    };
    match (tag("Code"), tag("Message")) {
        (Some(code), Some(message)) => format!("The bucket answered {status} {code}: {message}"),
        (Some(code), None) => format!("The bucket answered {status} {code}."),
        _ => {
            let snippet: String = body.chars().filter(|c| !c.is_control()).take(200).collect();
            if snippet.trim().is_empty() {
                format!("The bucket answered {status}.")
            } else {
                format!("The bucket answered {status}: {}", snippet.trim())
            }
        }
    }
}

/// Put one object in the bucket and give the address that readers use.
pub async fn put_object(
    config: &S3Config,
    secret: &str,
    key: &str,
    content_type: &str,
    bytes: Vec<u8>,
) -> AppResult<String> {
    if let Some(problem) = config.problem() {
        return Err(AppError::InvalidInput(problem.to_owned()));
    }
    let target = object_url(config, key);
    let date = amz_date(now_secs());
    let payload_hash = sha256_hex(&bytes);
    let headers = [
        ("host", target.host.as_str()),
        ("content-type", content_type),
        ("x-amz-content-sha256", payload_hash.as_str()),
        ("x-amz-date", date.as_str()),
    ];
    let authorization = authorization(
        &SigningInput {
            method: "PUT",
            path: &target.path,
            query: "",
            headers: &headers,
            payload_hash: &payload_hash,
            region: config.region(),
            service: "s3",
            amz_date: &date,
        },
        config.access_key_id.trim(),
        secret,
    );
    let client = Client::builder()
        .user_agent("Kensa")
        .timeout(TIMEOUT)
        .build()
        .map_err(|_| AppError::Network("Could not start the network client.".to_owned()))?;
    let response = client
        .put(&target.url)
        .header("Content-Type", content_type)
        .header("x-amz-content-sha256", &payload_hash)
        .header("x-amz-date", &date)
        .header("Authorization", authorization)
        .body(bytes)
        .send()
        .await
        .map_err(|error| {
            AppError::Network(format!(
                "Could not reach {}. {}",
                target.host,
                error.without_url()
            ))
        })?;
    let status = response.status();
    if status.is_success() {
        return Ok(public_link(config, key));
    }
    let body = response.text().await.unwrap_or_default();
    let message = describe_failure(status.as_u16(), &body);
    Err(if matches!(status.as_u16(), 401 | 403) {
        AppError::Unauthorized(message)
    } else {
        AppError::Network(message)
    })
}

/// Upload a file and give the markdown that shows it.
pub async fn upload(
    config: &S3Config,
    secret: &str,
    name: &str,
    bytes: Vec<u8>,
) -> AppResult<UploadedFile> {
    if bytes.len() as u64 > S3_LIMIT {
        return Err(AppError::InvalidInput(format!(
            "That file is too big. Uploads to a bucket take files up to {} MB.",
            S3_LIMIT / (1024 * 1024)
        )));
    }
    let name = clean_name(name);
    let key = object_key(&config.prefix, &name, &bytes);
    let url = put_object(config, secret, &key, content_type(&name), bytes).await?;
    Ok(UploadedFile { alt: name.clone(), markdown: file_markdown(&name, &url), url })
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY_ID: &str = "AKIAIOSFODNN7EXAMPLE";
    const SECRET: &str = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
    const EMPTY_HASH: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    /// "Example: GET Object" from the AWS Signature Version 4 documentation for S3.
    #[test]
    fn signs_the_aws_get_object_example() {
        let headers = [
            ("host", "examplebucket.s3.amazonaws.com"),
            ("range", "bytes=0-9"),
            ("x-amz-content-sha256", EMPTY_HASH),
            ("x-amz-date", "20130524T000000Z"),
        ];
        let header = authorization(
            &SigningInput {
                method: "GET",
                path: "/test.txt",
                query: "",
                headers: &headers,
                payload_hash: EMPTY_HASH,
                region: "us-east-1",
                service: "s3",
                amz_date: "20130524T000000Z",
            },
            KEY_ID,
            SECRET,
        );
        assert_eq!(
            header,
            "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, \
             SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, \
             Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
        );
    }

    /// "Example: PUT Object" from the same page. The key has a `$`, which is encoded in the path.
    #[test]
    fn signs_the_aws_put_object_example() {
        let body_hash = sha256_hex(b"Welcome to Amazon S3.");
        assert_eq!(body_hash, "44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072");
        let headers = [
            ("date", "Fri, 24 May 2013 00:00:00 GMT"),
            ("host", "examplebucket.s3.amazonaws.com"),
            ("x-amz-content-sha256", body_hash.as_str()),
            ("x-amz-date", "20130524T000000Z"),
            ("x-amz-storage-class", "REDUCED_REDUNDANCY"),
        ];
        let header = authorization(
            &SigningInput {
                method: "PUT",
                path: &format!("/{}", encode_key("test$file.text")),
                query: "",
                headers: &headers,
                payload_hash: &body_hash,
                region: "us-east-1",
                service: "s3",
                amz_date: "20130524T000000Z",
            },
            KEY_ID,
            SECRET,
        );
        assert_eq!(
            header,
            "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, \
             SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class, \
             Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd"
        );
    }

    #[test]
    fn formats_the_signing_date() {
        assert_eq!(amz_date(0), "19700101T000000Z");
        assert_eq!(amz_date(1_369_353_600), "20130524T000000Z");
        assert_eq!(amz_date(1_709_210_096), "20240229T123456Z");
    }

    fn config(path_style: bool) -> S3Config {
        S3Config {
            endpoint: "https://acme.r2.cloudflarestorage.com/".to_owned(),
            bucket: "shots".to_owned(),
            region: "auto".to_owned(),
            prefix: "/kensa/".to_owned(),
            public_url: String::new(),
            path_style,
            access_key_id: KEY_ID.to_owned(),
        }
    }

    #[test]
    fn builds_a_path_style_url() {
        let target = object_url(&config(true), "kensa/a b.png");
        assert_eq!(target.url, "https://acme.r2.cloudflarestorage.com/shots/kensa/a%20b.png");
        assert_eq!(target.host, "acme.r2.cloudflarestorage.com");
        assert_eq!(target.path, "/shots/kensa/a%20b.png");
    }

    #[test]
    fn builds_a_virtual_hosted_url() {
        let target = object_url(&config(false), "kensa/a.png");
        assert_eq!(target.url, "https://shots.acme.r2.cloudflarestorage.com/kensa/a.png");
        assert_eq!(target.host, "shots.acme.r2.cloudflarestorage.com");
        assert_eq!(target.path, "/kensa/a.png");
    }

    #[test]
    fn an_empty_endpoint_means_amazon_s3() {
        let config = S3Config {
            bucket: "b".to_owned(),
            region: "eu-west-1".to_owned(),
            ..S3Config::default()
        };
        assert_eq!(object_url(&config, "k.png").url, "https://b.s3.eu-west-1.amazonaws.com/k.png");
        let local = S3Config {
            endpoint: "http://localhost:9000".to_owned(),
            bucket: "b".to_owned(),
            path_style: true,
            ..S3Config::default()
        };
        let target = object_url(&local, "k.png");
        assert_eq!((target.url.as_str(), target.host.as_str()), ("http://localhost:9000/b/k.png", "localhost:9000"));
    }

    #[test]
    fn the_public_link_prefers_the_public_prefix() {
        let mut config = config(true);
        assert_eq!(
            public_link(&config, "kensa/x y.png"),
            "https://acme.r2.cloudflarestorage.com/shots/kensa/x%20y.png"
        );
        config.public_url = "https://cdn.example.com/".to_owned();
        assert_eq!(public_link(&config, "kensa/x y.png"), "https://cdn.example.com/kensa/x%20y.png");
    }

    #[test]
    fn builds_the_object_key() {
        let key = object_key("/kensa/", "my shot.png", b"abc");
        assert_eq!(key, format!("kensa/{}-my-shot.png", content_hash(b"abc")));
        assert!(object_key("", "a.png", b"abc").starts_with(&content_hash(b"abc")));
    }

    #[test]
    fn picks_a_content_type() {
        assert_eq!(content_type("a.PNG"), "image/png");
        assert_eq!(content_type("a.pdf"), "application/pdf");
        assert_eq!(content_type("a"), "application/octet-stream");
    }

    #[test]
    fn describes_a_failed_answer() {
        let xml = "<Error><Code>SignatureDoesNotMatch</Code><Message>The request signature we calculated does not match.</Message></Error>";
        assert_eq!(
            describe_failure(403, xml),
            "The bucket answered 403 SignatureDoesNotMatch: The request signature we calculated does not match."
        );
        assert_eq!(describe_failure(500, ""), "The bucket answered 500.");
    }

    #[test]
    fn the_config_says_what_is_missing() {
        assert!(S3Config::default().problem().is_some());
        assert!(config(true).problem().is_none());
    }
}
