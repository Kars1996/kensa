//! Azure work items keep descriptions and comments as HTML. Kensa shows and edits Markdown, so this
//! file turns one into the other. Both converters are small on purpose: they cover what Azure's
//! editor produces (headings, paragraphs, lists, emphasis, links, code, images) and drop the rest.
//!
//! Writing back sends HTML, not Markdown. The work item fields are HTML fields in every process
//! template, so HTML works everywhere. Markdown fields need a per-field `multilineFieldsFormat`
//! opt-in that older organisations and some templates do not accept.

use std::sync::LazyLock;

use regex::Regex;

/// The text of an attribute in a tag, such as `href`. Quotes of either kind.
fn attribute(tag: &str, name: &str) -> Option<String> {
    let pattern = format!(r#"(?i)\b{name}\s*=\s*(?:"([^"]*)"|'([^']*)')"#);
    let found = Regex::new(&pattern).ok()?.captures(tag)?;
    let value = found.get(1).or_else(|| found.get(2))?.as_str();
    Some(decode_entities(value))
}

/// Turn the entities Azure writes back into characters.
fn decode_entities(text: &str) -> String {
    static ENTITY: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);").unwrap());
    ENTITY
        .replace_all(text, |found: &regex::Captures| {
            let name = &found[1];
            let decoded = match name {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some(' '),
                _ => name
                    .strip_prefix("#x")
                    .and_then(|hex| u32::from_str_radix(hex, 16).ok())
                    .or_else(|| name.strip_prefix('#').and_then(|number| number.parse().ok()))
                    .and_then(char::from_u32),
            };
            decoded.map_or_else(|| found[0].to_owned(), |character| character.to_string())
        })
        .into_owned()
}

struct ListState {
    ordered: bool,
    count: u32,
}

#[derive(Default)]
struct Converter {
    out: String,
    lists: Vec<ListState>,
    /// One entry per open `<a>`: the address, or none when the link had no `href`.
    links: Vec<Option<String>>,
    in_pre: bool,
    skipping: bool,
}

impl Converter {
    /// Start a new line unless one has just started.
    fn newline(&mut self) {
        if !self.out.is_empty() && !self.out.ends_with('\n') {
            self.out.push('\n');
        }
    }

    /// Leave an empty line, the way Markdown separates blocks.
    fn blank_line(&mut self) {
        if self.out.is_empty() {
            return;
        }
        self.newline();
        if !self.out.ends_with("\n\n") {
            self.out.push('\n');
        }
    }

    fn text(&mut self, raw: &str) {
        if self.skipping {
            return;
        }
        let decoded = decode_entities(raw);
        if self.in_pre {
            self.out.push_str(&decoded);
            return;
        }
        // HTML folds runs of spaces and line breaks into one space.
        for character in decoded.chars() {
            if character.is_whitespace() {
                if !self.out.is_empty() && !self.out.ends_with([' ', '\n']) {
                    self.out.push(' ');
                }
            } else {
                self.out.push(character);
            }
        }
    }

    fn open(&mut self, name: &str, tag: &str) {
        match name {
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" => {
                let level = usize::from(name.as_bytes()[1] - b'0');
                self.blank_line();
                self.out.push_str(&"#".repeat(level));
                self.out.push(' ');
            }
            "p" | "div" | "blockquote" => {
                self.blank_line();
                if name == "blockquote" {
                    self.out.push_str("> ");
                }
            }
            // A break on an empty line, as in `<div><br></div>`, adds nothing to Markdown.
            "br" if !self.out.is_empty() && !self.out.ends_with('\n') => self.out.push_str("  \n"),
            "hr" => {
                self.blank_line();
                self.out.push_str("---\n\n");
            }
            "ul" | "ol" => {
                if self.lists.is_empty() {
                    self.blank_line();
                } else {
                    self.newline();
                }
                self.lists.push(ListState { ordered: name == "ol", count: 0 });
            }
            "li" => self.open_item(),
            "strong" | "b" => self.out.push_str("**"),
            "em" | "i" => self.out.push('_'),
            "del" | "s" | "strike" => self.out.push_str("~~"),
            "a" => {
                let href = attribute(tag, "href");
                if href.is_some() {
                    self.out.push('[');
                }
                self.links.push(href);
            }
            "code" if !self.in_pre => self.out.push('`'),
            "pre" => {
                self.blank_line();
                self.out.push_str("```\n");
                self.in_pre = true;
            }
            "img" => {
                let source = attribute(tag, "src").unwrap_or_default();
                if !source.is_empty() {
                    let alt = attribute(tag, "alt").unwrap_or_default();
                    self.out.push_str(&format!("![{alt}]({source})"));
                }
            }
            "script" | "style" => self.skipping = true,
            _ => {}
        }
    }

    fn open_item(&mut self) {
        self.newline();
        let depth = self.lists.len().saturating_sub(1);
        self.out.push_str(&"  ".repeat(depth));
        match self.lists.last_mut() {
            Some(list) if list.ordered => {
                list.count += 1;
                let marker = format!("{}. ", list.count);
                self.out.push_str(&marker);
            }
            _ => self.out.push_str("- "),
        }
    }

    fn close(&mut self, name: &str) {
        match name {
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "p" | "div" | "blockquote" => {
                self.blank_line();
            }
            "ul" | "ol" => {
                self.lists.pop();
                if self.lists.is_empty() {
                    self.blank_line();
                } else {
                    self.newline();
                }
            }
            "strong" | "b" => self.out.push_str("**"),
            "em" | "i" => self.out.push('_'),
            "del" | "s" | "strike" => self.out.push_str("~~"),
            "a" => {
                if let Some(Some(href)) = self.links.pop() {
                    self.out.push_str(&format!("]({href})"));
                }
            }
            "code" if !self.in_pre => self.out.push('`'),
            "pre" => {
                self.in_pre = false;
                self.newline();
                self.out.push_str("```");
                self.blank_line();
            }
            "script" | "style" => self.skipping = false,
            _ => {}
        }
    }

    fn finish(self) -> String {
        let mut text = self.out;
        while text.contains("\n\n\n") {
            text = text.replace("\n\n\n", "\n\n");
        }
        text.trim().to_owned()
    }
}

/// The Markdown for a piece of Azure HTML. Tags it does not know are dropped and their text stays.
pub fn html_to_markdown(html: &str) -> String {
    let mut converter = Converter::default();
    let mut rest = html;
    while !rest.is_empty() {
        let Some(start) = rest.find('<') else {
            converter.text(rest);
            break;
        };
        converter.text(&rest[..start]);
        rest = &rest[start..];
        if let Some(after) = rest.strip_prefix("<!--") {
            rest = after.split_once("-->").map_or("", |(_, tail)| tail);
            continue;
        }
        let looks_like_tag =
            rest[1..].starts_with(|c: char| c.is_ascii_alphabetic() || c == '/');
        let Some(end) = rest.find('>').filter(|_| looks_like_tag) else {
            // A lone `<` in the text, such as "a < b".
            converter.text("<");
            rest = &rest[1..];
            continue;
        };
        let tag = &rest[1..end];
        let closing = tag.starts_with('/');
        let name: String = tag
            .trim_start_matches('/')
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric())
            .collect::<String>()
            .to_lowercase();
        if closing {
            converter.close(&name);
        } else {
            converter.open(&name, tag);
            // `<br/>` style tags have no closing partner, so nothing else to do.
        }
        rest = &rest[end + 1..];
    }
    converter.finish()
}

fn escape_html(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Inline Markdown to HTML: code, images, links, bold, italic and strikethrough.
fn inline_html(text: &str) -> String {
    static CODE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"`([^`]+)`").unwrap());
    static IMAGE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"!\[([^\]]*)\]\(([^)\s]+)\)").unwrap());
    static LINK: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\[([^\]]+)\]\(([^)\s]+)\)").unwrap());
    static BOLD: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\*\*(.+?)\*\*|__(.+?)__").unwrap());
    static STAR_ITALIC: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\*([^*\s](?:[^*]*[^*\s])?)\*").unwrap());
    static UNDERSCORE_ITALIC: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(^|\W)_([^_\s](?:[^_]*[^_\s])?)_(\W|$)").unwrap());
    static STRIKE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"~~(.+?)~~").unwrap());

    // Code spans are lifted out first so their content is not read as Markdown.
    let mut spans: Vec<String> = Vec::new();
    let without_code = CODE.replace_all(text, |found: &regex::Captures| {
        spans.push(format!("<code>{}</code>", escape_html(&found[1])));
        format!("\u{0}{}\u{0}", spans.len() - 1)
    });
    let escaped = escape_html(&without_code);
    let images = IMAGE.replace_all(&escaped, r#"<img src="$2" alt="$1">"#);
    let links = LINK.replace_all(&images, r#"<a href="$2">$1</a>"#);
    let bold = BOLD.replace_all(&links, |found: &regex::Captures| {
        let inner = found.get(1).or_else(|| found.get(2)).map_or("", |m| m.as_str());
        format!("<strong>{inner}</strong>")
    });
    let italic = STAR_ITALIC.replace_all(&bold, "<em>$1</em>");
    let italic = UNDERSCORE_ITALIC.replace_all(&italic, "$1<em>$2</em>$3");
    let mut result = STRIKE.replace_all(&italic, "<s>$1</s>").into_owned();
    for (index, span) in spans.iter().enumerate() {
        result = result.replace(&format!("\u{0}{index}\u{0}"), span);
    }
    result
}

/// If a line starts a list item, whether it is numbered and the item text.
fn list_item(line: &str) -> Option<(bool, &str)> {
    static ITEM: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\s*(?:([-*+])|(\d+[.)]))\s+(.*)$").unwrap());
    let found = ITEM.captures(line)?;
    let text = found.get(3)?.as_str();
    Some((found.get(2).is_some(), text))
}

fn heading(line: &str) -> Option<(usize, &str)> {
    let level = line.bytes().take_while(|byte| *byte == b'#').count();
    let text = line[level..].strip_prefix(' ')?;
    (1..=6).contains(&level).then_some((level, text.trim()))
}

fn is_rule(line: &str) -> bool {
    let line = line.trim();
    line.len() >= 3 && ["-", "*", "_"].iter().any(|mark| line.chars().all(|c| mark.starts_with(c)))
}

/// Simple Markdown to HTML for a work item field: headings, paragraphs, flat lists, quotes, fenced
/// code, rules and the inline marks above. A line break inside a paragraph stays a line break,
/// because that is how people type in Azure's editor.
pub fn markdown_to_html(markdown: &str) -> String {
    let lines: Vec<&str> = markdown.lines().collect();
    let mut html = String::new();
    let mut paragraph: Vec<&str> = Vec::new();
    let mut index = 0;
    while index < lines.len() {
        let line = lines[index];
        if line.trim().is_empty() {
            flush_paragraph(&mut html, &mut paragraph);
            index += 1;
        } else if line.trim_start().starts_with("```") {
            flush_paragraph(&mut html, &mut paragraph);
            let mut code = Vec::new();
            index += 1;
            while index < lines.len() && !lines[index].trim_start().starts_with("```") {
                code.push(lines[index]);
                index += 1;
            }
            index += 1;
            html.push_str(&format!("<pre><code>{}</code></pre>", escape_html(&code.join("\n"))));
        } else if let Some((level, text)) = heading(line) {
            flush_paragraph(&mut html, &mut paragraph);
            html.push_str(&format!("<h{level}>{}</h{level}>", inline_html(text)));
            index += 1;
        } else if is_rule(line) && paragraph.is_empty() {
            html.push_str("<hr>");
            index += 1;
        } else if let Some((ordered, _)) = list_item(line) {
            flush_paragraph(&mut html, &mut paragraph);
            let tag = if ordered { "ol" } else { "ul" };
            html.push_str(&format!("<{tag}>"));
            while let Some((_, text)) = lines.get(index).and_then(|next| list_item(next)) {
                html.push_str(&format!("<li>{}</li>", inline_html(text)));
                index += 1;
            }
            html.push_str(&format!("</{tag}>"));
        } else if line.trim_start().starts_with('>') {
            flush_paragraph(&mut html, &mut paragraph);
            let mut quoted = Vec::new();
            while let Some(next) = lines.get(index).filter(|n| n.trim_start().starts_with('>')) {
                quoted.push(inline_html(next.trim_start().trim_start_matches('>').trim()));
                index += 1;
            }
            html.push_str(&format!("<blockquote>{}</blockquote>", quoted.join("<br>")));
        } else {
            paragraph.push(line);
            index += 1;
        }
    }
    flush_paragraph(&mut html, &mut paragraph);
    html
}

fn flush_paragraph(html: &mut String, paragraph: &mut Vec<&str>) {
    if paragraph.is_empty() {
        return;
    }
    let body: Vec<String> = paragraph.iter().map(|line| inline_html(line.trim())).collect();
    html.push_str(&format!("<p>{}</p>", body.join("<br>")));
    paragraph.clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_azure_editor_html() {
        let html = r#"<div>Steps to <b>reproduce</b>:</div><div><br></div><ul><li>Open the <a href="https://x.test/a?b=1&amp;c=2">page</a></li><li>Click <i>Save</i></li></ul><div>Use <code>npm i</code> &amp; run.</div>"#;
        let markdown = html_to_markdown(html);
        assert_eq!(
            markdown,
            "Steps to **reproduce**:\n\n- Open the [page](https://x.test/a?b=1&c=2)\n- Click _Save_\n\nUse `npm i` & run."
        );
    }

    #[test]
    fn converts_headings_paragraphs_and_breaks() {
        let markdown = html_to_markdown("<h2>Title</h2><p>One<br>two</p><p>Three</p>");
        assert_eq!(markdown, "## Title\n\nOne  \ntwo\n\nThree");
    }

    #[test]
    fn converts_ordered_and_nested_lists() {
        let markdown =
            html_to_markdown("<ol><li>First<ul><li>Inner</li></ul></li><li>Second</li></ol>");
        assert_eq!(markdown, "1. First\n  - Inner\n2. Second");
    }

    #[test]
    fn keeps_pre_blocks_verbatim_and_images() {
        let markdown = html_to_markdown(
            "<pre><code>let a = 1 &lt; 2;\n  b();</code></pre><img src=\"https://x.test/i.png\" alt=\"shot\">",
        );
        assert_eq!(markdown, "```\nlet a = 1 < 2;\n  b();\n```\n\n![shot](https://x.test/i.png)");
    }

    #[test]
    fn drops_unknown_tags_scripts_and_decodes_entities() {
        let markdown = html_to_markdown(
            "<span style=\"x\">a&nbsp;b</span><script>alert(1)</script> &#169; &#x41; a < b<!-- hidden -->",
        );
        assert_eq!(markdown, "a b \u{a9} A a < b");
    }

    #[test]
    fn writes_blocks_as_html() {
        let html = markdown_to_html(
            "# Title\n\nSome **bold**, _italic_ and `a < b` with [link](https://x.test/?a=1&b=2).\nSecond line\n\n- one\n- two\n\n1. first\n\n> quoted\n\n```\nx < y\n```",
        );
        assert_eq!(
            html,
            "<h1>Title</h1><p>Some <strong>bold</strong>, <em>italic</em> and <code>a &lt; b</code> with <a href=\"https://x.test/?a=1&amp;b=2\">link</a>.<br>Second line</p><ul><li>one</li><li>two</li></ul><ol><li>first</li></ol><blockquote>quoted</blockquote><pre><code>x &lt; y</code></pre>"
        );
    }

    #[test]
    fn escapes_raw_html_in_markdown() {
        assert_eq!(markdown_to_html("<script>x</script>"), "<p>&lt;script&gt;x&lt;/script&gt;</p>");
    }

    #[test]
    fn round_trips_plain_text() {
        let original = "Hello **world**\n\n- a\n- b";
        assert_eq!(html_to_markdown(&markdown_to_html(original)), original);
    }
}
