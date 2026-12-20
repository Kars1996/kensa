use std::path::Path;

use sqlx::SqlitePool;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};

use crate::error::AppResult;

/// Open the database in the app data folder and run pending migrations.
pub async fn open(data_dir: &Path) -> AppResult<SqlitePool> {
    std::fs::create_dir_all(data_dir)?;
    let options = SqliteConnectOptions::new()
        .filename(data_dir.join("kensa.db"))
        .create_if_missing(true)
        .foreign_keys(true)
        // WAL lets reads run while a write is in progress. NORMAL is safe with WAL.
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .pragma("temp_store", "memory")
        .pragma("mmap_size", "134217728");
    let pool = SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(options)
        .await?;
    let migrator = sqlx::migrate!("./migrations");
    accept_edited_migrations(&pool, &migrator).await;
    migrator.run(&pool).await?;
    Ok(pool)
}

/// Store the checksum of each applied migration again. Git line-ending conversion changes the
/// bytes of a file, so a build from another checkout sees "migration was modified".
async fn accept_edited_migrations(pool: &SqlitePool, migrator: &sqlx::migrate::Migrator) {
    for migration in migrator.iter() {
        // The table does not exist on a new database. Then there is nothing to update.
        let _ = sqlx::query("UPDATE _sqlx_migrations SET checksum = ? WHERE version = ?")
            .bind(migration.checksum.as_ref())
            .bind(migration.version)
            .execute(pool)
            .await;
    }
}
