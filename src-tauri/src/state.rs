use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use notify_debouncer_mini::Debouncer;
use notify_debouncer_mini::notify::RecommendedWatcher;
use sqlx::SqlitePool;
use tokio::sync::OnceCell;

use crate::error::AppResult;
use crate::store;

/// Shared state that every command can read.
pub struct AppState {
    data_dir: PathBuf,
    db: OnceCell<SqlitePool>,
    /// One file watcher per repo the user has open.
    pub watchers: Mutex<HashMap<i32, Debouncer<RecommendedWatcher>>>,
}

impl AppState {
    pub fn new(data_dir: PathBuf) -> Self {
        Self {
            data_dir,
            db: OnceCell::new(),
            watchers: Mutex::new(HashMap::new()),
        }
    }

    /// The app data folder, where throwaway conflict worktrees live.
    pub fn data_dir(&self) -> &std::path::Path {
        &self.data_dir
    }

    /// The database. The first call opens it. Calls that run at the same time share one open.
    pub async fn db(&self) -> AppResult<&SqlitePool> {
        self.db
            .get_or_try_init(|| store::db::open(&self.data_dir))
            .await
    }
}
