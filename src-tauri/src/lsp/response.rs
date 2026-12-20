//! Reading what a server answers. The shapes are loose in the protocol: a hover holds one of three
//! kinds of text, and a definition is a location, a list of them, or a list of links.

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use super::position::{line_of, uri_to_path, utf16_len, word_range};

/// What the hover card shows.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LspHover {
    /// Markdown. The type signature is in a fenced code block.
    pub markdown: String,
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
    Some(LspHover { markdown, start, end })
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
        assert!(hover.markdown.starts_with("```ts\nfunction add"));
        assert_eq!((hover.start, hover.end), (9, 12));
    }

    #[test]
    fn hover_marked_strings_become_code_and_text() {
        let value = json!({ "contents": [
            { "language": "rust", "value": "fn run()" },
            "Runs the thing."
        ]});
        let hover = parse_hover(&value, 0, 4, "fn run() {}").unwrap();
        assert_eq!(hover.markdown, "```rust\nfn run()\n```\n\nRuns the thing.");
        // No range from the server: the word at the column is used.
        assert_eq!((hover.start, hover.end), (3, 6));
    }

    #[test]
    fn plain_text_hover_is_escaped_and_empty_hover_is_none() {
        let value = json!({ "contents": { "kind": "plaintext", "value": "a_b *c*" } });
        assert_eq!(parse_hover(&value, 0, 0, "x").unwrap().markdown, "a\\_b \\*c\\*");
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
