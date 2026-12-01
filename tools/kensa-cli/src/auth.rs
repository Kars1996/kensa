//! The GitHub account Kensa is connected to. The token comes from the same OS keychain entry the
//! desktop app saves it in, and the account is found in the app's own database, so there is no
//! second token to create, store or leak.

use std::path::PathBuf;

use sqlx::Row;
use sqlx::sqlite::SqliteConnectOptions;

const SERVICE: &str = "kensa";
const APP_ID: &str = "com.kensa.app";

pub struct Account {
    pub username: String,
    pub token: String,
}

/// The folder the desktop app keeps its database in. `KENSA_DATA_DIR` overrides it.
fn data_dir() -> Result<PathBuf, String> {
    if let Ok(path) = std::env::var("KENSA_DATA_DIR") {
        return Ok(PathBuf::from(path));
    }
    let home = |name: &str| std::env::var(name).map_err(|_| format!("{name} is not set."));
    if cfg!(windows) {
        Ok(PathBuf::from(home("APPDATA")?).join(APP_ID))
    } else if cfg!(target_os = "macos") {
        Ok(PathBuf::from(home("HOME")?).join("Library/Application Support").join(APP_ID))
    } else {
        let base = std::env::var("XDG_DATA_HOME")
            .map(PathBuf::from)
            .or_else(|_| home("HOME").map(|h| PathBuf::from(h).join(".local/share")))?;
        Ok(base.join(APP_ID))
    }
}

/// The GitHub account saved in Kensa, with its token.
pub async fn github_account() -> Result<Account, String> {
    let db = data_dir()?.join("kensa.db");
    if !db.exists() {
        return Err(format!(
            "Kensa's database is not at {}. Open Kensa once and connect GitHub, or set KENSA_DATA_DIR.",
            db.display()
        ));
    }
    let options = SqliteConnectOptions::new().filename(&db).create_if_missing(false);
    let pool = sqlx::SqlitePool::connect_with(options)
        .await
        .map_err(|error| format!("Could not read Kensa's database: {error}"))?;
    let rows = sqlx::query("SELECT id, username FROM instances WHERE kind = 'github' ORDER BY id")
        .fetch_all(&pool)
        .await
        .map_err(|error| format!("Could not read Kensa's connections: {error}"))?;
    pool.close().await;
    let row = rows
        .first()
        .ok_or("No GitHub account is connected in Kensa. Connect one under Settings, Connections.")?;
    let id: i32 = row.get("id");
    let username: String = row.get("username");
    let token = keyring::Entry::new(SERVICE, &format!("instance:{id}"))
        .and_then(|entry| entry.get_password())
        .map_err(|error| format!("Could not read the GitHub token from the keychain: {error}"))?;
    Ok(Account { username, token })
}
