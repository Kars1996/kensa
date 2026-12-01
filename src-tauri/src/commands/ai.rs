//! Asking a model. The user brings the model: an API key for Anthropic or an OpenAI-compatible
//! endpoint, or a coding agent already on the machine (Claude Code or Codex). Kensa never sends a
//! host token, only the text of a review the user asked about, and it never posts what comes back.

use std::collections::HashMap;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use specta::Type;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use super::ai_structured::{
    anthropic_output_body, anthropic_prompt_body, anthropic_text_body, anthropic_tool_body, help_lists,
    mentions_param, openai_body, parse_anthropic, parse_claude_envelope, parse_openai, prompt_suffix,
    rejects_forced_tool, rejects_output_config, rejects_response_format, schema_arg, strictify, Mode, Reply,
    TOKEN_CEILING,
};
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
    /// Settings, AI, Structured output: "Prompt only". Ask for JSON in words and skip API enforcement.
    #[serde(default)]
    pub prompt_only: bool,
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

/// The folders an agent may live in, joined as a PATH. A program started from the desktop gets the
/// PATH its launcher had, which can be old: a tool installed after sign-in is missing from it. So
/// the saved user and machine PATH are read again, and the usual install folders are added.
pub(crate) fn agent_path() -> String {
    let separator = if cfg!(windows) { ';' } else { ':' };
    let mut parts: Vec<String> = std::env::var("PATH")
        .unwrap_or_default()
        .split(separator)
        .map(str::to_owned)
        .collect();
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let expand = |text: &str| {
            let mut out = text.to_owned();
            for (name, value) in std::env::vars() {
                out = out.replace(&format!("%{name}%"), &value).replace(&format!("%{}%", name.to_uppercase()), &value);
            }
            out
        };
        for key in [
            r"HKCU\Environment",
            r"HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment",
        ] {
            let output = std::process::Command::new("reg")
                .args(["query", key, "/v", "Path"])
                .creation_flags(0x0800_0000)
                .output();
            if let Ok(output) = output {
                let text = String::from_utf8_lossy(&output.stdout);
                if let Some(line) = text.lines().find(|line| line.contains("REG_")) {
                    if let Some((_, value)) = line.split_once("REG_EXPAND_SZ").or_else(|| line.split_once("REG_SZ")) {
                        parts.extend(expand(value.trim()).split(';').map(str::to_owned));
                    }
                }
            }
        }
        let app_data = std::env::var("APPDATA").unwrap_or_default();
        parts.push(format!(r"{home}\.local\bin"));
        parts.push(format!(r"{home}\.claude\local"));
        parts.push(format!(r"{app_data}\npm"));
    }
    #[cfg(not(windows))]
    {
        for folder in [
            format!("{home}/.local/bin"),
            format!("{home}/.claude/local"),
            format!("{home}/.npm-global/bin"),
            "/opt/homebrew/bin".to_owned(),
            "/usr/local/bin".to_owned(),
        ] {
            parts.push(folder);
        }
    }
    let mut seen = std::collections::HashSet::new();
    parts.retain(|part| !part.is_empty() && seen.insert(part.to_lowercase()));
    parts.join(&separator.to_string())
}

fn agent_command(program: &str) -> Command {
    // On Windows an agent is a .cmd script, which only a shell can start.
    #[cfg(windows)]
    {
        let mut command = Command::new("cmd");
        command.args(["/C", program]);
        command.creation_flags(0x0800_0000);
        command.env("PATH", agent_path());
        command
    }
    #[cfg(not(windows))]
    {
        let mut command = Command::new(program);
        command.env("PATH", agent_path());
        command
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

const DEFAULT_TOKENS: u32 = 4096;

/// What the memory below keeps: which mode of a provider worked last, by model or endpoint.
static MODE_MEMORY: LazyLock<Mutex<HashMap<String, usize>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
/// Whether the installed `claude` and `codex` take a schema flag. Asked once per run of the app.
static CLAUDE_SCHEMA: tokio::sync::OnceCell<bool> = tokio::sync::OnceCell::const_new();
static CODEX_SCHEMA: tokio::sync::OnceCell<bool> = tokio::sync::OnceCell::const_new();
static FILE_COUNTER: AtomicU32 = AtomicU32::new(0);

/// What happened on the way to an answer, for the dev toolbar.
#[derive(Default)]
struct Notes {
    retries: Vec<&'static str>,
}

fn http_client() -> CommandResult<reqwest::Client> {
    reqwest::Client::builder().timeout(HTTP_TIMEOUT).build().map_err(|error| AppError::Network(error.to_string()))
}

fn openai_base(config: &AiConfig) -> String {
    if config.base_url.trim().is_empty() {
        "https://api.openai.com/v1".to_owned()
    } else {
        config.base_url.trim().trim_end_matches('/').to_owned()
    }
}

/// The token limit parameter of a server. OpenAI itself wants `max_completion_tokens` on new
/// models. Other servers know `max_tokens`. A 400 that names the one in use flips it.
struct LimitParam(AtomicBool);

impl LimitParam {
    fn new(base: &str) -> Self {
        Self(AtomicBool::new(base.contains("api.openai.com")))
    }

    fn get(&self) -> &'static str {
        if self.0.load(Ordering::Relaxed) { "max_completion_tokens" } else { "max_tokens" }
    }

    fn flip(&self) {
        self.0.fetch_xor(true, Ordering::Relaxed);
    }
}

/// Send a request and return the status and body. A refused key is an error here.
async fn send(request: reqwest::RequestBuilder) -> CommandResult<(u16, String)> {
    let response = request.send().await.map_err(|error| AppError::Network(error.to_string()))?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(|error| AppError::Network(error.to_string()))?;
    if status == 401 || status == 403 {
        return Err(AppError::Unauthorized("The model service refused the key.".to_owned()));
    }
    Ok((status, body))
}

fn http_error(status: u16, body: &str) -> AppError {
    let detail: String = body.chars().take(300).collect();
    AppError::Network(format!("The model service answered {status}. {detail}"))
}

fn anthropic_key() -> CommandResult<String> {
    key_entry()?
        .get_password()
        .map_err(|_| AppError::Unauthorized("No key is saved. Add one in Settings, AI.".to_owned()))
}

async fn anthropic_post(client: &reqwest::Client, key: &str, body: &serde_json::Value) -> CommandResult<(u16, String)> {
    send(
        client
            .post("https://api.anthropic.com/v1/messages")
            .header("x-api-key", key)
            .header("anthropic-version", "2023-06-01")
            .json(body),
    )
    .await
}

/// Post to an OpenAI-compatible endpoint with a token limit. If the server names the limit
/// parameter in a 400, the call is sent again with the other parameter.
async fn openai_post(
    client: &reqwest::Client,
    base: &str,
    key: Option<&str>,
    mut body: serde_json::Value,
    limit: &LimitParam,
    tokens: u32,
) -> CommandResult<(u16, String)> {
    let mut swapped = false;
    loop {
        body[limit.get()] = serde_json::json!(tokens);
        let mut request = client.post(format!("{base}/chat/completions")).json(&body);
        if let Some(key) = key {
            request = request.bearer_auth(key);
        }
        let (status, text) = send(request).await?;
        let blocked = !swapped && !rejects_response_format(status, &text);
        if blocked && mentions_param(status, &text, limit.get()) {
            if let Some(object) = body.as_object_mut() {
                object.remove(limit.get());
            }
            limit.flip();
            swapped = true;
            continue;
        }
        return Ok((status, text));
    }
}

fn read_json(text: &str) -> CommandResult<serde_json::Value> {
    serde_json::from_str(text).map_err(|error| AppError::Network(error.to_string()))
}

async fn ask_anthropic(config: &AiConfig, system: &str, prompt: &str, max_tokens: u32) -> CommandResult<String> {
    let key = anthropic_key()?;
    let client = http_client()?;
    let body = anthropic_text_body(&config.model, max_tokens, system, prompt);
    let (status, text) = anthropic_post(&client, &key, &body).await?;
    if !(200..300).contains(&status) {
        return Err(http_error(status, &text));
    }
    // A reply cut at the limit is kept: a limit exists to stop runaway text.
    let value = read_json(&text)?;
    let parts = value["content"].as_array().cloned().unwrap_or_default();
    let answer = parts.iter().filter_map(|part| part["text"].as_str()).collect::<Vec<_>>().join("");
    non_empty(answer)
}

fn non_empty(text: String) -> CommandResult<String> {
    let text = text.trim().to_owned();
    if text.is_empty() {
        Err(AppError::Network("The model sent back nothing to read.".to_owned()))
    } else {
        Ok(text)
    }
}

async fn ask_openai(config: &AiConfig, system: &str, prompt: &str, max_tokens: u32) -> CommandResult<String> {
    let base = openai_base(config);
    // A local model needs no key, so a missing one is only an error when the host asks for it.
    let key = key_entry().ok().and_then(|entry| entry.get_password().ok());
    let client = http_client()?;
    let body = serde_json::json!({
        "model": config.model,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": prompt },
        ],
    });
    let limit = LimitParam::new(&base);
    let (status, text) = openai_post(&client, &base, key.as_deref(), body, &limit, max_tokens).await?;
    if !(200..300).contains(&status) {
        return Err(http_error(status, &text));
    }
    let value = read_json(&text)?;
    non_empty(value["choices"][0]["message"]["content"].as_str().unwrap_or("").to_owned())
}

/// One step of a chain of modes: a reply, or a sign that the provider does not support the mode.
enum Step {
    Reply(Reply),
    Unsupported(String),
}

fn remembered(key: &str, chain: &[Mode]) -> usize {
    let index = MODE_MEMORY.lock().ok().and_then(|map| map.get(key).copied()).unwrap_or(0);
    index.min(chain.len() - 1)
}

fn remember(key: &str, index: usize) {
    if let Ok(mut map) = MODE_MEMORY.lock() {
        map.insert(key.to_owned(), index);
    }
}

/// Try the modes of a chain from the best one the provider is known to accept. An unsupported
/// mode moves to the next and is remembered. A cut-off answer is asked again with more tokens.
async fn run_chain<F, Fut>(
    chain: &[Mode],
    memory_key: &str,
    max_tokens: u32,
    notes: &mut Notes,
    attempt: F,
) -> CommandResult<(String, Mode)>
where
    F: Fn(Mode, u32) -> Fut,
    Fut: std::future::Future<Output = CommandResult<Step>>,
{
    let mut index = if chain.len() > 1 { remembered(memory_key, chain) } else { 0 };
    loop {
        let mode = chain[index];
        let mut tokens = max_tokens;
        let answer = loop {
            match attempt(mode, tokens).await? {
                Step::Reply(Reply::Text(text)) => break Some(text),
                Step::Reply(Reply::Truncated) => {
                    if tokens >= TOKEN_CEILING {
                        return Err(AppError::Network(format!(
                            "The answer was cut off at {tokens} tokens. Ask for a smaller answer, or pick a model that can write more."
                        )));
                    }
                    tokens = tokens.saturating_mul(2).min(TOKEN_CEILING);
                    notes.retries.push("max_tokens");
                }
                Step::Reply(Reply::Refused(message)) => return Err(AppError::Network(message)),
                Step::Reply(Reply::Empty) | Step::Unsupported(_) if index + 1 < chain.len() => break None,
                Step::Reply(Reply::Empty) => {
                    return Err(AppError::Network("The model sent back nothing to read.".to_owned()));
                }
                Step::Unsupported(detail) => {
                    let detail: String = detail.chars().take(300).collect();
                    return Err(AppError::Network(format!("The model service answered 400. {detail}")));
                }
            }
        };
        match answer {
            Some(text) => {
                if chain.len() > 1 {
                    remember(memory_key, index);
                }
                return Ok((text, mode));
            }
            None => {
                notes.retries.push("fallback");
                index += 1;
            }
        }
    }
}

async fn anthropic_json(
    config: &AiConfig,
    system: &str,
    prompt: &str,
    schema: &serde_json::Value,
    max_tokens: u32,
    notes: &mut Notes,
) -> CommandResult<(String, Mode)> {
    let key = anthropic_key()?;
    let client = http_client()?;
    let chain: &[Mode] =
        if config.prompt_only { &[Mode::Prompt] } else { &[Mode::Tool, Mode::OutputSchema, Mode::Prompt] };
    let model = config.model.as_str();
    run_chain(chain, &format!("anthropic|{model}"), max_tokens, notes, |mode, tokens| {
        let (client, key) = (&client, &key);
        async move {
            let body = match mode {
                Mode::Tool => anthropic_tool_body(model, tokens, system, prompt, schema),
                Mode::OutputSchema => anthropic_output_body(model, tokens, system, prompt, schema),
                _ => anthropic_prompt_body(model, tokens, system, prompt, schema),
            };
            let (status, text) = anthropic_post(client, key, &body).await?;
            if !(200..300).contains(&status) {
                let unsupported = match mode {
                    Mode::Tool => rejects_forced_tool(status, &text),
                    Mode::OutputSchema => rejects_output_config(status, &text),
                    _ => false,
                };
                return if unsupported { Ok(Step::Unsupported(text)) } else { Err(http_error(status, &text)) };
            }
            Ok(Step::Reply(parse_anthropic(&read_json(&text)?, mode == Mode::Tool)))
        }
    })
    .await
}

async fn openai_json(
    config: &AiConfig,
    system: &str,
    prompt: &str,
    name: &str,
    schema: &serde_json::Value,
    max_tokens: u32,
    notes: &mut Notes,
) -> CommandResult<(String, Mode)> {
    let base = openai_base(config);
    let key = key_entry().ok().and_then(|entry| entry.get_password().ok());
    let client = http_client()?;
    let chain: &[Mode] =
        if config.prompt_only { &[Mode::Prompt] } else { &[Mode::JsonSchema, Mode::JsonObject, Mode::Prompt] };
    let limit = LimitParam::new(&base);
    let model = config.model.as_str();
    run_chain(chain, &format!("openai|{base}"), max_tokens, notes, |mode, tokens| {
        let (client, base, key, limit) = (&client, &base, key.as_deref(), &limit);
        async move {
            let body = openai_body(model, system, prompt, mode, name, schema, None);
            let (status, text) = openai_post(client, base, key, body, limit, tokens).await?;
            if !(200..300).contains(&status) {
                let unsupported = matches!(mode, Mode::JsonSchema | Mode::JsonObject) && rejects_response_format(status, &text);
                return if unsupported { Ok(Step::Unsupported(text)) } else { Err(http_error(status, &text)) };
            }
            Ok(Step::Reply(parse_openai(&read_json(&text)?)))
        }
    })
    .await
}

/// Ask `--help` of an agent once and look for a flag.
async fn agent_has_flag(cell: &'static tokio::sync::OnceCell<bool>, program: &str, args: &[&str], flag: &str) -> bool {
    *cell
        .get_or_init(|| async {
            let mut command = agent_command(program);
            command.args(args).stdin(Stdio::null());
            tokio::time::timeout(Duration::from_secs(15), command.output())
                .await
                .ok()
                .and_then(Result::ok)
                .is_some_and(|output| {
                    help_lists(&String::from_utf8_lossy(&output.stdout), flag)
                        || help_lists(&String::from_utf8_lossy(&output.stderr), flag)
                })
        })
        .await
}

async fn run_claude(config: &AiConfig, input: String, json_schema: Option<&str>) -> CommandResult<String> {
    let mut command = agent_command("claude");
    command.args(["-p", "--output-format", if json_schema.is_some() { "json" } else { "text" }, "--permission-mode", "plan"]);
    if let Some(schema) = json_schema {
        command.args(["--json-schema", schema]);
    }
    if !config.model.trim().is_empty() {
        command.args(["--model", safe_model(&config.model)?]);
    }
    run_agent(command, input).await
}

async fn run_codex(config: &AiConfig, input: String, schema_file: Option<&std::path::Path>) -> CommandResult<String> {
    let out = std::env::temp_dir().join(format!(
        "kensa-codex-{}-{}.txt",
        std::process::id(),
        FILE_COUNTER.fetch_add(1, Ordering::Relaxed)
    ));
    let mut command = agent_command("codex");
    command.args(["exec", "--skip-git-repo-check", "-s", "read-only"]);
    if !config.model.trim().is_empty() {
        command.args(["-m", safe_model(&config.model)?]);
    }
    if let Some(file) = schema_file {
        command.arg("--output-schema").arg(file);
    }
    command.arg("-o").arg(&out).arg("-");
    let ran = run_agent(command, input).await;
    let text = std::fs::read_to_string(&out).map_err(|error| AppError::Io(error.to_string()));
    let _ = std::fs::remove_file(&out);
    ran?;
    Ok(text?.trim().to_owned())
}

async fn agent_json(
    config: &AiConfig,
    system: &str,
    prompt: &str,
    schema: &serde_json::Value,
) -> CommandResult<(String, Mode)> {
    let plain = format!("{system}\n\n{}\n\n{prompt}", prompt_suffix(schema));
    let enforced = format!("{system}\n\n{prompt}");
    if config.provider == "claude-code" {
        let arg = schema_arg(schema);
        if let (false, Some(arg), true) = (
            config.prompt_only,
            &arg,
            agent_has_flag(&CLAUDE_SCHEMA, "claude", &["--help"], "--json-schema").await,
        ) {
            let out = run_claude(config, enforced, Some(arg)).await?;
            let answer = parse_claude_envelope(&out).map_err(AppError::Network)?;
            return Ok((answer.text, if answer.structured { Mode::AgentSchema } else { Mode::Prompt }));
        }
        return Ok((run_claude(config, plain, None).await?, Mode::Prompt));
    }
    if !config.prompt_only && agent_has_flag(&CODEX_SCHEMA, "codex", &["exec", "--help"], "--output-schema").await {
        // Codex wants a schema in strict form, in a file.
        let file = std::env::temp_dir().join(format!(
            "kensa-schema-{}-{}.json",
            std::process::id(),
            FILE_COUNTER.fetch_add(1, Ordering::Relaxed)
        ));
        std::fs::write(&file, strictify(schema).to_string()).map_err(|error| AppError::Io(error.to_string()))?;
        let ran = run_codex(config, enforced, Some(&file)).await;
        let _ = std::fs::remove_file(&file);
        return Ok((ran?, Mode::AgentSchema));
    }
    Ok((run_codex(config, plain, None).await?, Mode::Prompt))
}

/// Add one AI call to the dev toolbar log: an API request in the network log, an agent run in the logs.
fn log_call(config: &AiConfig, prompt_len: usize, started_at: f64, elapsed: f64, size: usize, error: Option<&str>, tags: &[(&str, String)]) {
    match config.provider.as_str() {
        "anthropic" | "openai" => {
            let url = if config.provider == "anthropic" {
                "https://api.anthropic.com/v1/messages".to_owned()
            } else {
                format!("{}/chat/completions", openai_base(config))
            };
            let (host, path) = url
                .split_once("://")
                .and_then(|(_, rest)| rest.split_once('/'))
                .map_or((url.as_str(), ""), |(host, path)| (host, path));
            crate::devtools::record_http(
                "POST",
                host,
                &url,
                &format!("/{path}"),
                if error.is_some() { 0 } else { 200 },
                started_at,
                elapsed,
                size,
                tags.iter().map(|(name, value)| ((*name).to_owned(), value.clone())).collect(),
                error,
            );
        }
        other => {
            let extra: String = tags.iter().map(|(name, value)| format!(" · {name} {value}")).collect();
            crate::devtools::record("ai", format!("{other} · {} · {prompt_len} chars in{extra}", config.model), started_at, elapsed, error);
        }
    }
}

/// Ask the chosen model one question and return its answer as text. Nothing is posted anywhere.
/// `max_tokens` caps the length of the answer. The call shows in the dev toolbar.
#[tauri::command]
#[specta::specta]
pub async fn ai_complete(config: AiConfig, system: String, prompt: String, max_tokens: Option<u32>) -> CommandResult<String> {
    let started_at = crate::devtools::now_ms();
    let timer = std::time::Instant::now();
    let result = complete(&config, &system, &prompt, max_tokens.unwrap_or(DEFAULT_TOKENS)).await;
    let error = result.as_ref().err().map(ToString::to_string);
    log_call(
        &config,
        prompt.len(),
        started_at,
        timer.elapsed().as_secs_f64() * 1000.0,
        result.as_ref().map_or(0, String::len),
        error.as_deref(),
        &[("x-kensa-mode", "text".to_owned())],
    );
    result
}

fn clip_prompt(prompt: &str) -> String {
    prompt.chars().take(MAX_PROMPT_CHARS).collect()
}

async fn complete(config: &AiConfig, system: &str, prompt: &str, max_tokens: u32) -> CommandResult<String> {
    let prompt = clip_prompt(prompt);
    // An agent has no token limit flag, so a runaway answer is cut by length.
    let cut = |text: String| text.chars().take(max_tokens as usize * 4).collect::<String>();
    match config.provider.as_str() {
        "anthropic" => ask_anthropic(config, system, &prompt, max_tokens).await,
        "openai" => ask_openai(config, system, &prompt, max_tokens).await,
        "claude-code" => run_claude(config, format!("{system}\n\n{prompt}"), None).await.map(cut),
        "codex" => run_codex(config, format!("{system}\n\n{prompt}"), None).await.map(cut),
        other => Err(AppError::InvalidInput(format!("Kensa does not know the provider {other}."))),
    }
}

/// An answer that should be JSON, and how it was asked for.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct JsonReply {
    /// The model's JSON as text. The webview checks it against the schema.
    pub text: String,
    /// `tool`, `output_schema`, `json_schema`, `json_object`, `prompt` or `agent-schema`.
    pub mode: String,
    /// A step was asked again: more tokens, another mode, or a corrected answer.
    pub retried: bool,
}

/// Ask the chosen model for a JSON answer that matches a JSON Schema, using the strongest way the
/// provider offers. `schema` is JSON text. `attempt` is 2 when the webview asks again after a wrong
/// answer, so the dev toolbar can show it. Nothing is posted anywhere.
#[tauri::command]
#[specta::specta]
pub async fn ai_complete_json(
    config: AiConfig,
    system: String,
    prompt: String,
    schema_name: String,
    json_schema: String,
    max_tokens: Option<u32>,
    attempt: u32,
) -> CommandResult<JsonReply> {
    let schema: serde_json::Value = serde_json::from_str(&json_schema)
        .map_err(|error| AppError::InvalidInput(format!("The schema is not JSON. {error}")))?;
    let started_at = crate::devtools::now_ms();
    let timer = std::time::Instant::now();
    let prompt = clip_prompt(&prompt);
    let tokens = max_tokens.unwrap_or(DEFAULT_TOKENS);
    let mut notes = Notes::default();
    let result = match config.provider.as_str() {
        "anthropic" => anthropic_json(&config, &system, &prompt, &schema, tokens, &mut notes).await,
        "openai" => openai_json(&config, &system, &prompt, &schema_name, &schema, tokens, &mut notes).await,
        "claude-code" | "codex" => agent_json(&config, &system, &prompt, &schema).await,
        other => Err(AppError::InvalidInput(format!("Kensa does not know the provider {other}."))),
    };
    if attempt > 1 {
        notes.retries.push("validation");
    }
    let error = result.as_ref().err().map(ToString::to_string);
    let mode = result.as_ref().map_or("none", |(_, mode)| mode.as_str());
    log_call(
        &config,
        prompt.len(),
        started_at,
        timer.elapsed().as_secs_f64() * 1000.0,
        result.as_ref().map_or(0, |(text, _)| text.len()),
        error.as_deref(),
        &[("x-kensa-mode", mode.to_owned()), ("x-kensa-retry", notes.retries.join(", "))],
    );
    result.map(|(text, mode)| JsonReply { text, mode: mode.as_str().to_owned(), retried: !notes.retries.is_empty() })
}
