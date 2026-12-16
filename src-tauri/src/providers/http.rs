use std::sync::OnceLock;

use reqwest::Client;

use crate::error::{AppError, AppResult};

/// The client for GitHub and Azure DevOps, which use no custom certificate. One client keeps its
/// connections open between calls. GitLab builds its own per instance, since an instance can bring
/// a CA bundle and a proxy.
pub(crate) fn client() -> AppResult<Client> {
    static CLIENT: OnceLock<Option<Client>> = OnceLock::new();
    CLIENT
        .get_or_init(|| Client::builder().user_agent("Kensa").build().ok())
        .clone()
        .ok_or_else(|| AppError::Network("Could not start the network client.".to_owned()))
}
