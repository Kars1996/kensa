//! Structured answers from a model: the pure part. It builds request bodies, normalises a JSON
//! Schema for strict mode, reads replies and agent envelopes, and spots a provider that does not
//! support a mode. No network and no process runs here, so every function has a unit test.

use serde_json::{json, Map, Value};

/// How an answer was asked for, best first. Shown in the dev toolbar log.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    /// Anthropic: a forced call of the `respond` tool.
    Tool,
    /// Anthropic: `output_config.format` with a JSON Schema.
    OutputSchema,
    /// OpenAI-compatible: `response_format` with `json_schema` and `strict`.
    JsonSchema,
    /// OpenAI-compatible: `response_format` with `json_object`.
    JsonObject,
    /// A plain request with the schema written in the prompt.
    Prompt,
    /// A coding agent that enforces the schema itself.
    AgentSchema,
}

impl Mode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Tool => "tool",
            Self::OutputSchema => "output_schema",
            Self::JsonSchema => "json_schema",
            Self::JsonObject => "json_object",
            Self::Prompt => "prompt",
            Self::AgentSchema => "agent-schema",
        }
    }
}

/// What a reply held.
#[derive(Debug, PartialEq, Eq)]
pub enum Reply {
    Text(String),
    /// The model ran out of output tokens, so the answer is cut.
    Truncated,
    Refused(String),
    Empty,
}

/// The name of the tool that carries the answer.
pub const TOOL_NAME: &str = "respond";

/// The most output tokens a retry asks for.
pub const TOKEN_CEILING: u32 = 32_000;

fn nullable(mut property: Value) -> Value {
    let Some(map) = property.as_object_mut() else { return property };
    if let Some(variants) = map.get_mut("enum").and_then(Value::as_array_mut) {
        if !variants.contains(&Value::Null) {
            variants.push(Value::Null);
        }
    }
    match map.get("type").cloned() {
        Some(Value::String(kind)) if kind != "null" => {
            map.insert("type".to_owned(), json!([kind, "null"]));
        }
        Some(Value::Array(mut kinds)) => {
            if !kinds.iter().any(|kind| kind == "null") {
                kinds.push(json!("null"));
            }
            map.insert("type".to_owned(), Value::Array(kinds));
        }
        Some(_) => {}
        None => return json!({ "anyOf": [property, { "type": "null" }] }),
    }
    property
}

/// Rewrite a JSON Schema for strict mode. Every object gets `additionalProperties: false` and lists
/// all its properties as required. A property that was optional becomes a nullable union.
pub fn strictify(schema: &Value) -> Value {
    let Value::Object(map) = schema else { return schema.clone() };
    let mut out = Map::new();
    for (key, value) in map {
        let next = match key.as_str() {
            "properties" => Value::Object(
                value
                    .as_object()
                    .map(|props| props.iter().map(|(name, prop)| (name.clone(), strictify(prop))).collect())
                    .unwrap_or_default(),
            ),
            "items" => strictify(value),
            "anyOf" | "allOf" => {
                Value::Array(value.as_array().map(|list| list.iter().map(strictify).collect()).unwrap_or_default())
            }
            "$defs" | "definitions" => Value::Object(
                value
                    .as_object()
                    .map(|defs| defs.iter().map(|(name, def)| (name.clone(), strictify(def))).collect())
                    .unwrap_or_default(),
            ),
            _ => value.clone(),
        };
        out.insert(key.clone(), next);
    }
    if let Some(Value::Object(props)) = out.get("properties").cloned() {
        let was_required: Vec<String> = map
            .get("required")
            .and_then(Value::as_array)
            .map(|list| list.iter().filter_map(|name| name.as_str().map(str::to_owned)).collect())
            .unwrap_or_default();
        let mut fixed = Map::new();
        let mut required = Vec::new();
        for (name, prop) in props {
            required.push(Value::String(name.clone()));
            fixed.insert(name.clone(), if was_required.contains(&name) { prop } else { nullable(prop) });
        }
        out.insert("properties".to_owned(), Value::Object(fixed));
        out.insert("required".to_owned(), Value::Array(required));
        out.insert("additionalProperties".to_owned(), Value::Bool(false));
    }
    Value::Object(out)
}

/// A name OpenAI accepts for a schema: letters, digits, `_` and `-`, at most 64 characters.
pub fn safe_schema_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
        .take(64)
        .collect();
    if clean.is_empty() { "answer".to_owned() } else { clean }
}

/// The words added to the system prompt when the API cannot enforce the schema.
pub fn prompt_suffix(schema: &Value) -> String {
    format!("Reply with only one JSON object that matches this JSON Schema. No other text, no code fence.\n{schema}")
}

pub fn anthropic_text_body(model: &str, max_tokens: u32, system: &str, prompt: &str) -> Value {
    json!({
        "model": model,
        "max_tokens": max_tokens,
        "system": system,
        "messages": [{ "role": "user", "content": prompt }],
    })
}

/// A request that forces the `respond` tool, so the answer is the tool input.
pub fn anthropic_tool_body(model: &str, max_tokens: u32, system: &str, prompt: &str, schema: &Value) -> Value {
    let mut body = anthropic_text_body(model, max_tokens, system, prompt);
    body["tools"] = json!([{
        "name": TOOL_NAME,
        "description": "Give your complete answer by calling this tool once. The input is the answer.",
        "input_schema": schema,
    }]);
    body["tool_choice"] = json!({ "type": "tool", "name": TOOL_NAME });
    body
}

/// A request with `output_config.format`, for models that refuse a forced tool.
pub fn anthropic_output_body(model: &str, max_tokens: u32, system: &str, prompt: &str, schema: &Value) -> Value {
    let mut body = anthropic_text_body(model, max_tokens, system, prompt);
    body["output_config"] = json!({ "format": { "type": "json_schema", "schema": strictify(schema) } });
    body
}

/// A request with the schema only in the system prompt.
pub fn anthropic_prompt_body(model: &str, max_tokens: u32, system: &str, prompt: &str, schema: &Value) -> Value {
    anthropic_text_body(model, max_tokens, &format!("{system}\n\n{}", prompt_suffix(schema)), prompt)
}

/// Read a Messages API reply. With `tool` the answer is the input of the `respond` tool block.
pub fn parse_anthropic(value: &Value, tool: bool) -> Reply {
    match value["stop_reason"].as_str() {
        Some("max_tokens") => return Reply::Truncated,
        Some("refusal") => return Reply::Refused("The model declined to answer.".to_owned()),
        _ => {}
    }
    let parts = value["content"].as_array().cloned().unwrap_or_default();
    if tool {
        return parts
            .iter()
            .find(|part| part["type"] == "tool_use" && part["name"] == TOOL_NAME)
            .map_or(Reply::Empty, |part| Reply::Text(part["input"].to_string()));
    }
    let text = parts.iter().filter_map(|part| part["text"].as_str()).collect::<Vec<_>>().join("");
    if text.trim().is_empty() { Reply::Empty } else { Reply::Text(text.trim().to_owned()) }
}

/// The request body of an OpenAI-compatible call. `limit_param` is `max_tokens` or `max_completion_tokens`.
pub fn openai_body(
    model: &str,
    system: &str,
    prompt: &str,
    mode: Mode,
    name: &str,
    schema: &Value,
    limit: Option<(&str, u32)>,
) -> Value {
    let system = if matches!(mode, Mode::JsonObject | Mode::Prompt) {
        format!("{system}\n\n{}", prompt_suffix(schema))
    } else {
        system.to_owned()
    };
    let mut body = json!({
        "model": model,
        "messages": [
            { "role": "system", "content": system },
            { "role": "user", "content": prompt },
        ],
    });
    match mode {
        Mode::JsonSchema => {
            body["response_format"] = json!({
                "type": "json_schema",
                "json_schema": { "name": safe_schema_name(name), "schema": strictify(schema), "strict": true },
            });
        }
        Mode::JsonObject => body["response_format"] = json!({ "type": "json_object" }),
        _ => {}
    }
    if let Some((param, tokens)) = limit {
        body[param] = json!(tokens);
    }
    body
}

/// Read a chat completions reply.
pub fn parse_openai(value: &Value) -> Reply {
    let choice = &value["choices"][0];
    if let Some(refusal) = choice["message"]["refusal"].as_str().filter(|text| !text.is_empty()) {
        return Reply::Refused(refusal.to_owned());
    }
    if choice["finish_reason"] == "length" {
        return Reply::Truncated;
    }
    match choice["message"]["content"].as_str().map(str::trim) {
        Some(text) if !text.is_empty() => Reply::Text(text.to_owned()),
        _ => Reply::Empty,
    }
}

/// Whether an error says the endpoint does not know the `response_format` it was sent.
pub fn rejects_response_format(status: u16, body: &str) -> bool {
    let body = body.to_lowercase();
    matches!(status, 400 | 422)
        && ["response_format", "json_schema", "json_object", "text.format"].iter().any(|word| body.contains(word))
}

/// Whether an error says the model refuses a forced tool call.
pub fn rejects_forced_tool(status: u16, body: &str) -> bool {
    let body = body.to_lowercase();
    status == 400 && ["tool_choice", "forced tool", "tool use"].iter().any(|word| body.contains(word))
}

/// Whether an error says the request has no `output_config`.
pub fn rejects_output_config(status: u16, body: &str) -> bool {
    let body = body.to_lowercase();
    status == 400 && ["output_config", "json_schema", "structured output"].iter().any(|word| body.contains(word))
}

/// Whether a 400 names a token limit parameter, so the call can use the other one.
pub fn mentions_param(status: u16, body: &str, param: &str) -> bool {
    status == 400 && body.to_lowercase().contains(param)
}

/// What a coding agent printed.
#[derive(Debug, PartialEq, Eq)]
pub struct AgentAnswer {
    pub text: String,
    /// The schema was enforced by the agent.
    pub structured: bool,
}

/// Read the output of `claude -p --output-format json`. The field that holds the answer differs by
/// version: `structured_output` when a schema ran, else `result`. A list of events also occurs.
pub fn parse_claude_envelope(stdout: &str) -> Result<AgentAnswer, String> {
    let Ok(value) = serde_json::from_str::<Value>(stdout.trim()) else {
        return Ok(AgentAnswer { text: stdout.trim().to_owned(), structured: false });
    };
    let envelope = match &value {
        Value::Array(events) => events
            .iter()
            .rev()
            .find(|event| event["type"] == "result")
            .cloned()
            .ok_or_else(|| "The agent sent no result.".to_owned())?,
        other => other.clone(),
    };
    let structured = &envelope["structured_output"];
    if !structured.is_null() {
        let text = structured.as_str().map_or_else(|| structured.to_string(), str::to_owned);
        return Ok(AgentAnswer { text, structured: true });
    }
    let failed = envelope["is_error"] == true
        || envelope["subtype"].as_str().is_some_and(|subtype| subtype.starts_with("error"));
    let result = envelope["result"].as_str().unwrap_or("").trim();
    if failed {
        let detail = if result.is_empty() { envelope["subtype"].as_str().unwrap_or("unknown error") } else { result };
        return Err(format!("The agent stopped with an error. {}", detail.chars().take(300).collect::<String>()));
    }
    if result.is_empty() {
        return Err("The agent sent back nothing to read.".to_owned());
    }
    Ok(AgentAnswer { text: result.to_owned(), structured: false })
}

/// Whether a `--help` text lists a flag.
pub fn help_lists(help: &str, flag: &str) -> bool {
    help.split(|c: char| !(c.is_ascii_alphanumeric() || c == '-')).any(|word| word == flag)
}

/// A schema as one line of text, for a command line. `None` when a Windows shell would misread it.
pub fn schema_arg(schema: &Value) -> Option<String> {
    let text = schema.to_string();
    if cfg!(windows) && text.chars().any(|c| "%^&|<>\r\n".contains(c)) {
        return None;
    }
    Some(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn guide_schema() -> Value {
        json!({
            "type": "object",
            "properties": {
                "steps": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "title": { "type": "string" },
                            "caveat": { "type": ["string", "null"] },
                            "kind": { "type": "string", "enum": ["a", "b"] },
                            "note": { "type": "string" }
                        },
                        "required": ["title", "caveat", "kind"]
                    }
                }
            },
            "required": ["steps"]
        })
    }

    #[test]
    fn strict_schema_requires_everything_and_closes_objects() {
        let strict = strictify(&guide_schema());
        assert_eq!(strict["additionalProperties"], false);
        let item = &strict["properties"]["steps"]["items"];
        assert_eq!(item["additionalProperties"], false);
        assert_eq!(item["required"], json!(["caveat", "kind", "note", "title"]));
        assert_eq!(item["properties"]["note"]["type"], json!(["string", "null"]));
        // A property that was required keeps its type.
        assert_eq!(item["properties"]["kind"]["type"], "string");
        assert_eq!(item["properties"]["caveat"]["type"], json!(["string", "null"]));
    }

    #[test]
    fn strict_schema_adds_null_to_an_optional_enum() {
        let schema = json!({ "type": "object", "properties": { "level": { "type": "string", "enum": ["x", "y"] } } });
        let level = &strictify(&schema)["properties"]["level"];
        assert_eq!(level["type"], json!(["string", "null"]));
        assert_eq!(level["enum"], json!(["x", "y", null]));
    }

    #[test]
    fn schema_names_are_cleaned() {
        assert_eq!(safe_schema_name("pr draft!"), "pr_draft_");
        assert_eq!(safe_schema_name(""), "answer");
    }

    #[test]
    fn tool_request_forces_the_respond_tool() {
        let body = anthropic_tool_body("m", 8000, "sys", "hi", &guide_schema());
        assert_eq!(body["tool_choice"], json!({ "type": "tool", "name": "respond" }));
        assert_eq!(body["tools"][0]["name"], "respond");
        assert_eq!(body["tools"][0]["input_schema"]["required"], json!(["steps"]));
        assert_eq!(body["max_tokens"], 8000);
        assert_eq!(body["system"], "sys");
    }

    #[test]
    fn output_request_uses_a_strict_schema() {
        let body = anthropic_output_body("m", 100, "s", "p", &guide_schema());
        assert_eq!(body["output_config"]["format"]["type"], "json_schema");
        assert_eq!(body["output_config"]["format"]["schema"]["additionalProperties"], false);
        assert!(body.get("tools").is_none());
    }

    #[test]
    fn prompt_request_writes_the_schema_in_the_system_text() {
        let body = anthropic_prompt_body("m", 100, "rules", "p", &guide_schema());
        let system = body["system"].as_str().unwrap_or_default();
        assert!(system.starts_with("rules"));
        assert!(system.contains("JSON Schema") && system.contains("\"steps\""));
    }

    #[test]
    fn anthropic_tool_reply_gives_the_tool_input() {
        let reply = json!({
            "stop_reason": "tool_use",
            "content": [
                { "type": "text", "text": "ok" },
                { "type": "tool_use", "id": "t1", "name": "respond", "input": { "steps": [] } }
            ]
        });
        assert_eq!(parse_anthropic(&reply, true), Reply::Text("{\"steps\":[]}".to_owned()));
    }

    #[test]
    fn anthropic_truncated_tool_reply_is_reported() {
        let reply = json!({ "stop_reason": "max_tokens", "content": [
            { "type": "tool_use", "id": "t1", "name": "respond", "input": { "steps": [ { "title": "a" } ] } }
        ] });
        assert_eq!(parse_anthropic(&reply, true), Reply::Truncated);
    }

    #[test]
    fn anthropic_text_reply_joins_blocks_and_flags_refusal() {
        let reply = json!({ "stop_reason": "end_turn", "content": [{ "type": "text", "text": "{\"a\":" }, { "type": "text", "text": "1}" }] });
        assert_eq!(parse_anthropic(&reply, false), Reply::Text("{\"a\":1}".to_owned()));
        assert!(matches!(parse_anthropic(&json!({ "stop_reason": "refusal", "content": [] }), false), Reply::Refused(_)));
        assert_eq!(parse_anthropic(&json!({ "stop_reason": "end_turn", "content": [] }), true), Reply::Empty);
    }

    #[test]
    fn openai_request_has_a_strict_json_schema_format() {
        let body = openai_body("gpt", "sys", "hi", Mode::JsonSchema, "guide", &guide_schema(), Some(("max_completion_tokens", 900)));
        let format = &body["response_format"];
        assert_eq!(format["type"], "json_schema");
        assert_eq!(format["json_schema"]["name"], "guide");
        assert_eq!(format["json_schema"]["strict"], true);
        assert_eq!(format["json_schema"]["schema"]["additionalProperties"], false);
        assert_eq!(body["max_completion_tokens"], 900);
        assert_eq!(body["messages"][0]["content"], "sys");
    }

    #[test]
    fn openai_fallback_requests_carry_the_schema_in_words() {
        let object = openai_body("m", "sys", "hi", Mode::JsonObject, "g", &guide_schema(), None);
        assert_eq!(object["response_format"], json!({ "type": "json_object" }));
        assert!(object["messages"][0]["content"].as_str().unwrap_or_default().contains("JSON Schema"));
        let plain = openai_body("m", "sys", "hi", Mode::Prompt, "g", &guide_schema(), Some(("max_tokens", 5)));
        assert!(plain.get("response_format").is_none());
        assert!(plain["messages"][0]["content"].as_str().unwrap_or_default().contains("JSON Schema"));
        assert_eq!(plain["max_tokens"], 5);
    }

    #[test]
    fn openai_replies_are_read() {
        let ok = json!({ "choices": [{ "finish_reason": "stop", "message": { "content": " {\"a\":1} " } }] });
        assert_eq!(parse_openai(&ok), Reply::Text("{\"a\":1}".to_owned()));
        let cut = json!({ "choices": [{ "finish_reason": "length", "message": { "content": "{\"a\"" } }] });
        assert_eq!(parse_openai(&cut), Reply::Truncated);
        let refused = json!({ "choices": [{ "finish_reason": "stop", "message": { "content": null, "refusal": "No." } }] });
        assert_eq!(parse_openai(&refused), Reply::Refused("No.".to_owned()));
        assert_eq!(parse_openai(&json!({ "choices": [] })), Reply::Empty);
    }

    #[test]
    fn unsupported_modes_are_detected() {
        let body = r#"{"error":{"message":"Invalid parameter: 'response_format' of type 'json_schema' is not supported with this model."}}"#;
        assert!(rejects_response_format(400, body));
        assert!(!rejects_response_format(500, body));
        assert!(!rejects_response_format(400, "context length exceeded"));
        assert!(rejects_forced_tool(400, "Forced tool use not supported for this model: tool_choice"));
        assert!(!rejects_forced_tool(429, "tool_choice"));
        assert!(rejects_output_config(400, "output_config.format is not allowed"));
        assert!(mentions_param(400, "Unsupported parameter: 'max_tokens' is not supported. Use 'max_completion_tokens'", "max_tokens"));
        assert!(!mentions_param(400, "Use 'max_completion_tokens'", "max_tokens"));
        assert!(!mentions_param(401, "max_tokens", "max_tokens"));
    }

    #[test]
    fn claude_envelope_with_structured_output() {
        let out = r#"{"type":"result","subtype":"success","is_error":false,"result":"Done.","structured_output":{"title":"t","description":"d"},"session_id":"s"}"#;
        let answer = parse_claude_envelope(out).unwrap();
        assert!(answer.structured);
        assert_eq!(serde_json::from_str::<Value>(&answer.text).unwrap()["title"], "t");
    }

    #[test]
    fn claude_envelope_with_only_a_result() {
        let out = r#"{"type":"result","subtype":"success","is_error":false,"result":"{\"title\":\"t\"}"}"#;
        let answer = parse_claude_envelope(out).unwrap();
        assert!(!answer.structured);
        assert_eq!(answer.text, "{\"title\":\"t\"}");
    }

    #[test]
    fn claude_envelope_as_an_event_list_and_as_plain_text() {
        let list = r#"[{"type":"system","subtype":"init"},{"type":"result","subtype":"success","is_error":false,"result":"x","structured_output":{"a":1}}]"#;
        assert_eq!(parse_claude_envelope(list).unwrap(), AgentAnswer { text: "{\"a\":1}".to_owned(), structured: true });
        let plain = parse_claude_envelope("not json at all").unwrap();
        assert_eq!(plain, AgentAnswer { text: "not json at all".to_owned(), structured: false });
    }

    #[test]
    fn claude_envelope_errors() {
        let failed = r#"{"type":"result","subtype":"error_max_structured_output_retries","is_error":true}"#;
        assert!(parse_claude_envelope(failed).unwrap_err().contains("error_max_structured_output_retries"));
        let login = r#"{"type":"result","subtype":"success","is_error":true,"result":"Not logged in"}"#;
        assert!(parse_claude_envelope(login).unwrap_err().contains("Not logged in"));
        assert!(parse_claude_envelope(r#"{"type":"result","subtype":"success","is_error":false,"result":""}"#).is_err());
        assert!(parse_claude_envelope(r#"[{"type":"system"}]"#).is_err());
    }

    #[test]
    fn help_text_is_probed_for_a_flag() {
        let help = "Options:\n  --json-schema <schema>  JSON Schema for structured output\n  --output-format <format>";
        assert!(help_lists(help, "--json-schema"));
        assert!(!help_lists(help, "--output-schema"));
        assert!(!help_lists("--json-schemas", "--json-schema"));
    }

    #[test]
    fn schema_arg_is_one_line() {
        let text = schema_arg(&guide_schema()).unwrap();
        assert!(!text.contains('\n'));
    }
}
