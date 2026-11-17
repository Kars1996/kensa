use keyring::Entry;

use crate::error::{AppError, AppResult};

const SERVICE: &str = "kensa";

/// The keychain entry name for an instance token.
pub fn entry_name(instance_id: i32) -> String {
    format!("instance:{instance_id}")
}

fn entry(instance_id: i32) -> AppResult<Entry> {
    Entry::new(SERVICE, &entry_name(instance_id)).map_err(|error| AppError::Keychain(error.to_string()))
}

/// Save a token in the OS keychain. A token never goes in SQLite, logs or the webview.
pub fn save_token(instance_id: i32, token: &str) -> AppResult<()> {
    entry(instance_id)?
        .set_password(token)
        .map_err(|error| AppError::Keychain(error.to_string()))
}

pub fn read_token(instance_id: i32) -> AppResult<String> {
    entry(instance_id)?
        .get_password()
        .map_err(|error| AppError::Keychain(error.to_string()))
}

/// Remove a token. A token that is already gone is not an error.
pub fn delete_token(instance_id: i32) -> AppResult<()> {
    match entry(instance_id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(AppError::Keychain(error.to_string())),
    }
}
