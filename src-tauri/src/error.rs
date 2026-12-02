use serde::Serialize;
use specta::Type;

/// Error sent to the UI as `{ code, message }`.
#[derive(Debug, thiserror::Error, Serialize, Type)]
#[serde(tag = "code", content = "message", rename_all = "camelCase")]
pub enum AppError {
    #[error("database error: {0}")]
    Db(String),
    #[error("git error: {0}")]
    Git(String),
    #[error("not a git repository: {0}")]
    NotARepo(String),
    #[error("not found: {0}")]
    NotFound(String),
    #[error("{0}")]
    InvalidInput(String),
    #[error("{0}")]
    Network(String),
    #[error("{0}")]
    Unauthorized(String),
    #[error("keychain error: {0}")]
    Keychain(String),
    #[error("io error: {0}")]
    Io(String),
}

impl AppError {
    /// The answer for a reply that Kensa could not read. It names the host, the call and what was
    /// wrong, so the page can show the real reason and not a fixed sentence. `path` has no query.
    pub fn unreadable(host: &str, path: &str, error: &serde_json::Error) -> Self {
        let detail: String = error.to_string().chars().take(220).collect();
        let path = path.split('?').next().unwrap_or(path);
        Self::Network(format!("{host} sent an answer for {path} that Kensa could not read: {detail}"))
    }
}

impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        Self::Db(error.to_string())
    }
}

impl From<sqlx::migrate::MigrateError> for AppError {
    fn from(error: sqlx::migrate::MigrateError) -> Self {
        Self::Db(error.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.to_string())
    }
}

pub type AppResult<T> = Result<T, AppError>;
