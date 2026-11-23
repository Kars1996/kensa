//! Asking a model. The user brings the model: an API key for Anthropic or an OpenAI-compatible
//! endpoint, or a coding agent already on the machine (Claude Code or Codex). Kensa never sends a
//! host token, only the text of a review the user asked about, and it never posts what comes back.

use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::error::AppError;

type CommandResult<T> = Result<T, AppError>;

const SERVICE: &str = "kensa";
const KEY_NAME: &str = "ai-key";
const HTTP_TIMEOUT: Duration = Duration::from_secs(150);
const AGENT_TIMEOUT: Duration = Duration::from_secs(240);
/// What goes to the model is cut to this many characters, so a huge diff cannot cost a fortune.
const MAX_PROMPT_CHARS: usize = 120_000;

/// Which model to ask and how. Chosen in Settings and sent with every call.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AiConfig {
    /// `anthropic`, `openai`, `claude-code` or `codex`.
    pub provider: String,
    pub model: String,
    /// For `openai`: the address of the endpoint. Empty means OpenAI itself.
    pub base_url: String,
}

fn key_entry() -> CommandResult<keyring::Entry> {
    keyring::Entry::new(SERVICE, KEY_NAME).map_err(|error| AppError::Keychain(error.to_string()))
}

/// Whether a key is saved in the keychain.
#[tauri::command]
#[specta::specta]
pub fn ai_key_saved() -> bool {
    key_entry().and_then(|entry| entry.get_password().map_err(|e| AppError::Keychain(e.to_string()))).is_ok()
}

/// Save the key in the OS keychain. It never goes in the database, the logs or the webview again.
#[tauri::command]
#[specta::specta]
pub fn ai_set_key(key: String) -> CommandResult<()> {
    let key = key.trim();
    if key.is_empty() {
        return Err(AppError::InvalidInput("Paste a key first.".to_owned()));
    }
    key_entry()?.set_password(key).map_err(|error| AppError::Keychain(error.to_string()))
}

#[tauri::command]
#[specta::specta]
pub fn ai_clear_key() -> CommandResult<()> {
    match key_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(AppError::Keychain(error.to_string())),
    }
}

/// A coding agent found on this computer.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    pub id: String,
    pub installed: bool,
    pub version: Option<String>,
}

fn agent_command(program: &str) -> Command {
    // On Windows an agent is a .cmd script, which only a shell can start.
    #[cfg(windows)]
    {
        let mut command = Command::new("cmd");
        command.args(["/C", program]);
        command.creation_flags(0x0800_0000);
        command
    }
    #[cfg(not(windows))]
    {
        Command::new(program)
    }
}

/// Which coding agents are installed, so Settings can offer them.
#[tauri::command]
#[specta::specta]
pub async fn ai_agents() -> Vec<AgentInfo> {
    let mut found = Vec::new();
    for (id, program) in [("claude-code", "claude"), ("codex", "codex")] {
        let mut command = agent_command(program);
        command.arg("--version").stdin(Stdio::null());
        let version = tokio::time::timeout(Duration::from_secs(5), command.output())
            .await
            .ok()
            .and_then(Result::ok)
            .filter(|output| output.status.success())
            .and_then(|output| {
                String::from_utf8_lossy(&output.stdout).lines().next().map(|line| line.trim().to_owned())
            });
        found.push(AgentInfo { id: id.to_owned(), installed: version.is_some(), version });
    }
    found
}

/// A model name goes on a command line, so it may only hold the characters a name has.
fn safe_model(model: &str) -> CommandResult<&str> {
    let model = model.trim();
    if model.chars().all(|c| c.is_ascii_alphanumeric() || "-_.:/".contains(c)) {
        Ok(model)
    } else {
        Err(AppError::InvalidInput("That model name has characters a model name does not.".to_owned()))
    }
}

async fn run_agent(mut command: Command, input: String) -> CommandResult<String> {
    command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    // Run in an empty folder, so an agent has no project to wander into.
    command.current_dir(std::env::temp_dir());
    let mut child = command.spawn().map_err(|error| AppError::Io(format!("Could not start the agent: {error}")))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(input.as_bytes()).await.map_err(|error| AppError::Io(error.to_string()))?;
        drop(stdin);
    }
    let output = tokio::time::timeout(AGENT_TIMEOUT, child.wait_with_output())
        .await
        .map_err(|_| AppError::Network("The agent took too long to answer.".to_owned()))?
        .map_err(|error| AppError::Io(error.to_string()))?;
    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr);
        return Err(AppError::Network(format!(
            "The agent stopped with an error. {}",
            error.chars().take(300).collect::<String>()
        )));
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

async fn ask_anthropic(config: &AiConfig, system: &str, prompt: &str) -> CommandResult<String> {
    let key = key_entry()?.get_password().map_err(|_| AppError::Unauthorized("No key is saved. Add one in Settings, AI.".to_owned()))?;
    let client = reqwest::Client::builder()
        .timeout(HTTP_TIMEOUT)
        .build()
        .map_err(|error| AppError::Network(error.to_string()))?;
    let response = client
        .post("https://api.anthropic.com/v1/messages")
        .header("x-api-key", key)
        .header("anthropic-version", "2023-06-01")
        .json(&serde_json::json!({
            "model": config.model,
            "max_tokens": 4096,
            "system": system,
            "messages": [{ "role": "user", "content": prompt }],
        }))
        .send()
        .await
        .map_err(|error| AppError::Network(error.to_string()))?;
    read_reply(response, |value| {
        value["content"].as_array().map(|parts| {
            parts.iter().filter_map(|part| part["text"].as_str()).collect::<Vec<_>>().join("")
        })
    })
    .await
}

async fn ask_openai(config: &AiConfig, system: &str, prompt: &str) -> CommandResult<String> {
    let base = if config.base_url.trim().is_empty() {
        "https://api.openai.com/v1".to_owned()
    } else {
        config.base_url.trim().trim_end_matches('/').to_owned()
    };
    // A local model needs no key, so a missing one is only an error when the host asks for it.
    let key = key_entry().ok().and_then(|entry| entry.get_password().ok());
    let client = reqwest::Client::builder()
        .timeout(HTTP_TIMEOUT)
        .build()
        .map_err(|error| AppError::Network(error.to_string()))?;
    let mut request = client.post(format!("{base}/chat/completions")).json(&serde_json::json!({
        "model": config.model,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": prompt },
        ],
    }));
    if let Some(key) = key {
        request = request.bearer_auth(key);
    }
    let response = request.send().await.map_err(|error| AppError::Network(error.to_string()))?;
    read_reply(response, |value| value["choices"][0]["message"]["content"].as_str().map(str::to_owned)).await
}

async fn read_reply(
    response: reqwest::Response,
    pick: impl Fn(&serde_json::Value) -> Option<String>,
) -> CommandResult<String> {
    let status = response.status();
    let body = response.text().await.map_err(|error| AppError::Network(error.to_string()))?;
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(AppError::Unauthorized("The model service refused the key.".to_owned()));
    }
    if !status.is_success() {
        let detail: String = body.chars().take(300).collect();
        return Err(AppError::Network(format!("The model service answered {status}. {detail}")));
    }
    let value: serde_json::Value =
        serde_json::from_str(&body).map_err(|error| AppError::Network(error.to_string()))?;
    pick(&value)
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty())
        .ok_or_else(|| AppError::Network("The model sent back nothing to read.".to_owned()))
}

/// Ask the chosen model one question and return its answer as text. Nothing is posted anywhere.
#[tauri::command]
#[specta::specta]
pub async fn ai_complete(config: AiConfig, system: String, prompt: String) -> CommandResult<String> {
    let prompt: String = prompt.chars().take(MAX_PROMPT_CHARS).collect();
    match config.provider.as_str() {
        "anthropic" => ask_anthropic(&config, &system, &prompt).await,
        "openai" => ask_openai(&config, &system, &prompt).await,
        "claude-code" => {
            let mut command = agent_command("claude");
            command.args(["-p", "--output-format", "text", "--permission-mode", "plan"]);
            if !config.model.trim().is_empty() {
                command.args(["--model", safe_model(&config.model)?]);
            }
            run_agent(command, format!("{system}\n\n{prompt}")).await
        }
        "codex" => {
            let out = std::env::temp_dir().join(format!("kensa-codex-{}.txt", std::process::id()));
            let mut command = agent_command("codex");
            command.args(["exec", "--skip-git-repo-check", "-s", "read-only"]);
            if !config.model.trim().is_empty() {
                command.args(["-m", safe_model(&config.model)?]);
            }
            command.arg("-o").arg(&out).arg("-");
            run_agent(command, format!("{system}\n\n{prompt}")).await?;
            let text = std::fs::read_to_string(&out).map_err(|error| AppError::Io(error.to_string()));
            let _ = std::fs::remove_file(&out);
            Ok(text?.trim().to_owned())
        }
        other => Err(AppError::InvalidInput(format!("Kensa does not know the provider {other}."))),
    }
}
