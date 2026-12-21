//! Reading what a server answers. The shapes are loose in the protocol: a hover holds one of three
//! kinds of text, and a definition is a location, a list of them, or a list of links.

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use super::position::{line_of, uri_to_path, utf16_len, word_range};

/// A piece of code and the language to colour it as.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspCode {
    /// The fence tag the server gave, for example `rust` or `ts`. Empty when it gave none.
    pub language: String,
    pub code: String,
}

/// What the hover card shows, split the way an editor shows it: the signature, then the docs.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspHover {
    /// The declaration of the symbol, when the hover starts with a code block.
    pub signature: Option<LspCode>,
    /// The documentation as markdown. It can hold more code blocks.
    pub documentation: String,
    /// The symbol the card is about, as UTF-16 columns on the asked line.
    pub start: u32,
    pub end: u32,
}

/// A place in a file on disk.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspLocation {
    /// The absolute path, with `/` between folders.
    pub path: String,
    /// The path inside the clone, or `None` when the place is outside it, for example a library.
    pub relative: Option<String>,
    /// Zero-based line and UTF-16 column of the start.
    pub line: u32,
    pub character: u32,
    pub end_line: u32,
    pub end_character: u32,
    /// The text of the first line, trimmed, so a list of places reads at a glance.
    pub preview: String,
}

/// One piece of hover text as markdown.
fn markup_text(value: &Value) -> Option<String> {
    match value {
        Value::String(text) => Some(text.clone()),
        Value::Object(object) => {
            let text = object.get("value")?.as_str()?;
            match object.get("language").and_then(Value::as_str) {
                // A `MarkedString` with a language is code.
                Some(language) => Some(format!("```{language}\n{text}\n```")),
                None => {
                    // Plain text must not turn into markdown.
                    let plain = object.get("kind").and_then(Value::as_str) == Some("plaintext");
                    Some(if plain { escape_markdown(text) } else { text.to_owned() })
                }
            }
        }
        _ => None,
    }
}

fn escape_markdown(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        if matches!(ch, '\\' | '`' | '*' | '_' | '[' | ']' | '<' | '>' | '#') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

/// Take the leading fenced code block off a hover, which servers use for the signature. A rule
/// right after it only separates the two, so it goes too.
pub fn split_signature(markdown: &str) -> (Option<LspCode>, String) {
    let text = markdown.trim_start();
    let Some(after_fence) = text.strip_prefix("```") else {
        return (None, markdown.trim().to_owned());
    };
    let Some((language, body)) = after_fence.split_once('\n') else {
        return (None, markdown.trim().to_owned());
    };
    let (code, rest) = match body.find("\n```") {
        Some(end) => (&body[..end], &body[end + 4..]),
        // An unclosed fence runs to the end, as markdown reads it.
        None => (body.strip_suffix("```").unwrap_or(body), ""),
    };
    // The rest of the closing fence line.
    let rest = rest.split_once('\n').map_or("", |(_, rest)| rest).trim_start();
    let rest = ["---", "***", "___"]
        .iter()
        .find_map(|rule| rest.strip_prefix(rule).filter(|tail| tail.is_empty() || tail.starts_with('\n')))
        .unwrap_or(rest);
    let code = code.trim_end_matches(['\n', '\r']);
    if code.trim().is_empty() {
        return (None, rest.trim().to_owned());
    }
    (Some(LspCode { language: language.trim().to_owned(), code: code.to_owned() }), rest.trim().to_owned())
}

/// The hover result. `line_text` is the text of the asked line. It gives a range when the server
/// sends none, or when the server's range covers more than one line.
pub fn parse_hover(value: &Value, line: u32, character: u32, line_text: &str) -> Option<LspHover> {
    if value.is_null() {
        return None;
    }
    let contents = value.get("contents")?;
    let parts: Vec<String> = match contents {
        Value::Array(items) => items.iter().filter_map(markup_text).collect(),
        other => markup_text(other).into_iter().collect(),
    };
    let markdown = parts.into_iter().filter(|part| !part.trim().is_empty()).collect::<Vec<_>>().join("\n\n");
    if markdown.trim().is_empty() {
        return None;
    }
    let range = value.get("range").and_then(|range| {
        let start = range.get("start")?;
        let end = range.get("end")?;
        if start.get("line")?.as_u64()? as u32 != line || end.get("line")?.as_u64()? as u32 != line {
            return None;
        }
        Some((start.get("character")?.as_u64()? as u32, end.get("character")?.as_u64()? as u32))
    });
    let (start, end) = range
        .or_else(|| word_range(line_text, character))
        .unwrap_or((character, (character + 1).min(utf16_len(line_text).max(character + 1))));
    let (signature, documentation) = split_signature(&markdown);
    Some(LspHover { signature, documentation, start, end })
}

/// The call around a position, with the parameter at the cursor marked.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspSignatureHelp {
    /// The whole signature, for example `fn add(a: i32, b: i32) -> i32`.
    pub label: String,
    /// The active parameter as UTF-16 offsets into `label`, when the server says which.
    pub parameter: Option<(u32, u32)>,
    /// Markdown about the function.
    pub documentation: String,
    /// Markdown about the active parameter.
    pub parameter_documentation: String,
}

/// Documentation is a string or a `MarkupContent`.
fn documentation_of(value: Option<&Value>) -> String {
    value.and_then(markup_text).unwrap_or_default().trim().to_owned()
}

/// A `SignatureHelp` answer: the active signature, or the first one.
pub fn parse_signature_help(value: &Value) -> Option<LspSignatureHelp> {
    let signatures = value.get("signatures")?.as_array()?;
    let index = value.get("activeSignature").and_then(Value::as_u64).unwrap_or(0) as usize;
    let signature = signatures.get(index).or_else(|| signatures.first())?;
    let label = signature.get("label")?.as_str()?.to_owned();
    let active = signature
        .get("activeParameter")
        .or_else(|| value.get("activeParameter"))
        .and_then(Value::as_u64)
        .unwrap_or(0) as usize;
    let parameter = signature.get("parameters").and_then(Value::as_array).and_then(|list| list.get(active));
    let range = parameter.and_then(|parameter| match parameter.get("label")? {
        // Offsets are already UTF-16.
        Value::Array(pair) => Some((pair.first()?.as_u64()? as u32, pair.get(1)?.as_u64()? as u32)),
        // A substring of the label: find it after the opening bracket, so a name like `a` is not
        // found inside the function name.
        Value::String(text) => {
            let from = label.find('(').unwrap_or(0);
            let at = label[from..].find(text.as_str())? + from;
            Some((utf16_len(&label[..at]), utf16_len(&label[..at + text.len()])))
        }
        _ => None,
    });
    Some(LspSignatureHelp {
        documentation: documentation_of(signature.get("documentation")),
        parameter_documentation: documentation_of(parameter.and_then(|parameter| parameter.get("documentation"))),
        parameter: range,
        label,
    })
}

fn position(value: &Value) -> Option<(u32, u32)> {
    Some((value.get("line")?.as_u64()? as u32, value.get("character")?.as_u64()? as u32))
}

type Point = (u32, u32);

/// A location, or a link, as `(uri, start, end)`.
fn one_location(value: &Value) -> Option<(String, Point, Point)> {
    // A link names a target range and, inside it, the symbol itself. The symbol is the better place.
    let (uri, range) = match value.get("targetUri") {
        Some(uri) => (
            uri.as_str()?,
            value.get("targetSelectionRange").or_else(|| value.get("targetRange"))?,
        ),
        None => (value.get("uri")?.as_str()?, value.get("range")?),
    };
    Some((uri.to_owned(), position(range.get("start")?)?, position(range.get("end")?)?))
}

/// The path of an address as the UI wants it: `/` between folders, and the path inside the clone
/// when it is in the clone. The comparison ignores case on Windows.
pub fn relative_to(root: &str, path: &str) -> Option<String> {
    let root = root.replace('\\', "/");
    let root = root.trim_end_matches('/');
    let path = path.replace('\\', "/");
    let inside = |a: &str, b: &str| if cfg!(windows) { a.eq_ignore_ascii_case(b) } else { a == b };
    if path.len() > root.len() + 1
        && inside(&path[..root.len()], root)
        && path.as_bytes()[root.len()] == b'/'
    {
        return Some(path[root.len() + 1..].to_owned());
    }
    None
}

/// Every place in a definition or references result. `text_of` gives the text of a file, so the
/// preview of each place can be filled in.
pub fn parse_locations(
    value: &Value,
    root: &str,
    text_of: &mut dyn FnMut(&str) -> Option<String>,
) -> Vec<LspLocation> {
    let items: Vec<&Value> = match value {
        Value::Array(items) => items.iter().collect(),
        Value::Null => vec![],
        other => vec![other],
    };
    items
        .into_iter()
        .filter_map(one_location)
        .filter_map(|(uri, start, end)| {
            let path = uri_to_path(&uri)?;
            let preview = text_of(&path)
                .and_then(|text| line_of(&text, start.0).map(|line| line.trim().chars().take(200).collect()))
                .unwrap_or_default();
            let relative = relative_to(root, &path);
            Some(LspLocation {
                path,
                relative,
                line: start.0,
                character: start.1,
                end_line: end.0,
                end_character: end.1,
                preview,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn hover_markup_content_keeps_the_signature_block() {
        let value = json!({
            "contents": { "kind": "markdown", "value": "```ts\nfunction add(a: number): number\n```\nAdds." },
            "range": { "start": { "line": 4, "character": 9 }, "end": { "line": 4, "character": 12 } }
        });
        let hover = parse_hover(&value, 4, 10, "export add(1)").unwrap();
        let signature = hover.signature.unwrap();
        assert_eq!(signature.language, "ts");
        assert_eq!(signature.code, "function add(a: number): number");
        assert_eq!(hover.documentation, "Adds.");
        assert_eq!((hover.start, hover.end), (9, 12));
    }

    #[test]
    fn the_signature_is_split_from_the_docs_and_the_rule_between_goes() {
        let (signature, docs) = split_signature("```rust\npub fn run()\n```\n\n---\n\nRuns it.\n\n```rust\nrun();\n```");
        assert_eq!(signature, Some(LspCode { language: "rust".into(), code: "pub fn run()".into() }));
        assert_eq!(docs, "Runs it.\n\n```rust\nrun();\n```");
        // No leading code block: everything is docs.
        assert_eq!(split_signature("Just *text*."), (None, "Just *text*.".to_owned()));
        // A fence with no tag and no end still gives the code.
        let (signature, docs) = split_signature("```\nlet x: u8\n");
        assert_eq!(signature.map(|code| (code.language, code.code)), Some((String::new(), "let x: u8".into())));
        assert_eq!(docs, "");
        // An empty block is not a signature.
        assert_eq!(split_signature("```ts\n\n```\nDoc").0, None);
    }

    #[test]
    fn signature_help_marks_the_active_parameter() {
        let value = json!({
            "activeSignature": 0,
            "activeParameter": 1,
            "signatures": [{
                "label": "add(a: i32, b: i32) -> i32",
                "documentation": { "kind": "markdown", "value": "Adds two numbers." },
                "parameters": [
                    { "label": "a: i32" },
                    { "label": "b: i32", "documentation": "The second one." }
                ]
            }]
        });
        let help = parse_signature_help(&value).unwrap();
        assert_eq!(help.parameter, Some((12, 18)));
        assert_eq!(&help.label[12..18], "b: i32");
        assert_eq!(help.documentation, "Adds two numbers.");
        assert_eq!(help.parameter_documentation, "The second one.");
    }

    #[test]
    fn signature_help_reads_offset_labels_and_names_inside_the_function_name() {
        let value = json!({ "signatures": [{
            "label": "a(a)",
            "parameters": [{ "label": "a" }]
        }]});
        assert_eq!(parse_signature_help(&value).unwrap().parameter, Some((2, 3)));
        let value = json!({ "signatures": [{ "label": "f(x)", "parameters": [{ "label": [2, 3] }] }] });
        assert_eq!(parse_signature_help(&value).unwrap().parameter, Some((2, 3)));
        assert!(parse_signature_help(&json!({ "signatures": [] })).is_none());
        assert!(parse_signature_help(&Value::Null).is_none());
    }

    #[test]
    fn hover_marked_strings_become_code_and_text() {
        let value = json!({ "contents": [
            { "language": "rust", "value": "fn run()" },
            "Runs the thing."
        ]});
        let hover = parse_hover(&value, 0, 4, "fn run() {}").unwrap();
        assert_eq!(hover.signature.map(|code| code.code), Some("fn run()".to_owned()));
        assert_eq!(hover.documentation, "Runs the thing.");
        // No range from the server: the word at the column is used.
        assert_eq!((hover.start, hover.end), (3, 6));
    }

    #[test]
    fn plain_text_hover_is_escaped_and_empty_hover_is_none() {
        let value = json!({ "contents": { "kind": "plaintext", "value": "a_b *c*" } });
        assert_eq!(parse_hover(&value, 0, 0, "x").unwrap().documentation, "a\\_b \\*c\\*");
        assert!(parse_hover(&Value::Null, 0, 0, "x").is_none());
        assert!(parse_hover(&json!({ "contents": "  " }), 0, 0, "x").is_none());
        assert!(parse_hover(&json!({ "contents": [] }), 0, 0, "x").is_none());
    }

    #[test]
    fn a_range_over_several_lines_falls_back_to_the_word() {
        let value = json!({
            "contents": "doc",
            "range": { "start": { "line": 1, "character": 0 }, "end": { "line": 3, "character": 1 } }
        });
        let hover = parse_hover(&value, 2, 5, "let total = 1;").unwrap();
        assert_eq!((hover.start, hover.end), (4, 9));
    }

    #[test]
    fn locations_read_all_three_shapes_and_fill_previews() {
        let one = json!({ "uri": "file:///repo/src/a.ts",
            "range": { "start": { "line": 1, "character": 2 }, "end": { "line": 1, "character": 5 } } });
        let link = json!({ "targetUri": "file:///repo/src/b.ts",
            "targetRange": { "start": { "line": 0, "character": 0 }, "end": { "line": 9, "character": 0 } },
            "targetSelectionRange": { "start": { "line": 3, "character": 7 }, "end": { "line": 3, "character": 10 } } });
        let library = json!({ "uri": "file:///elsewhere/lib.d.ts",
            "range": { "start": { "line": 0, "character": 0 }, "end": { "line": 0, "character": 1 } } });
        let mut text_of = |path: &str| match path {
            "/repo/src/a.ts" => Some("zero\n  export const a = 1;\n".to_owned()),
            _ => None,
        };

        let from_object = parse_locations(&one, "/repo", &mut text_of);
        assert_eq!(from_object.len(), 1);
        assert_eq!(from_object[0].relative.as_deref(), Some("src/a.ts"));
        assert_eq!(from_object[0].preview, "export const a = 1;");

        let from_list = parse_locations(&json!([link, library]), "/repo", &mut text_of);
        assert_eq!(from_list.len(), 2);
        // The link points at the symbol, not at the whole declaration.
        assert_eq!((from_list[0].line, from_list[0].character), (3, 7));
        assert_eq!(from_list[1].relative, None);

        assert!(parse_locations(&Value::Null, "/repo", &mut text_of).is_empty());
        assert!(parse_locations(&json!([]), "/repo", &mut text_of).is_empty());
    }

    #[test]
    fn relative_paths_only_match_whole_folders() {
        assert_eq!(relative_to("/repo", "/repo/a/b.rs").as_deref(), Some("a/b.rs"));
        assert_eq!(relative_to("/repo/", "/repo/a.rs").as_deref(), Some("a.rs"));
        assert_eq!(relative_to("/repo", "/repo-two/a.rs"), None);
        assert_eq!(relative_to("/repo", "/repo"), None);
        assert_eq!(relative_to(r"C:\code\repo", "C:/code/repo/src/x.rs").as_deref(), Some("src/x.rs"));
    }
}
