//! Positions and addresses. The protocol counts columns in UTF-16 code units. Rust strings are
//! UTF-8, and the webview counts in UTF-16 too, so the columns from the diff pass through. These
//! helpers convert where Kensa has to read the text itself.

/// How many UTF-16 code units a string has.
pub fn utf16_len(text: &str) -> u32 {
    text.encode_utf16().count() as u32
}

/// The UTF-16 column of a byte offset in a line. An offset inside a character counts as the
/// start of that character.
pub fn byte_to_utf16(line: &str, byte: usize) -> u32 {
    let mut units = 0;
    for (index, ch) in line.char_indices() {
        if index + ch.len_utf8() > byte {
            break;
        }
        units += ch.len_utf16() as u32;
    }
    units
}

/// The byte offset of a UTF-16 column in a line. A column inside a surrogate pair rounds down to
/// the start of the character. A column past the end gives the length of the line.
pub fn utf16_to_byte(line: &str, column: u32) -> usize {
    let mut units = 0;
    for (index, ch) in line.char_indices() {
        let next = units + ch.len_utf16() as u32;
        if next > column {
            return index;
        }
        units = next;
    }
    line.len()
}

/// One line of a text by its zero-based number. It splits on `\n` and drops a trailing `\r`.
pub fn line_of(text: &str, line: u32) -> Option<&str> {
    text.split('\n').nth(line as usize).map(|line| line.strip_suffix('\r').unwrap_or(line))
}

fn is_word(ch: char) -> bool {
    ch.is_alphanumeric() || ch == '_' || ch == '$'
}

/// The UTF-16 range of the word at a column, for a server that sends no range with its hover.
/// A column just after a word still counts as that word, like the cursor in an editor.
pub fn word_range(line: &str, column: u32) -> Option<(u32, u32)> {
    let at = utf16_to_byte(line, column);
    let mut start = at;
    for (index, ch) in line[..at].char_indices().rev() {
        if !is_word(ch) {
            break;
        }
        start = index;
    }
    let mut end = at;
    for (index, ch) in line[at..].char_indices() {
        if !is_word(ch) {
            break;
        }
        end = at + index + ch.len_utf8();
    }
    (start < end).then(|| (byte_to_utf16(line, start), byte_to_utf16(line, end)))
}

const URI_SAFE: &[u8] = b"-._~/:";

/// A file address (`file:///...`) for an absolute path. Windows paths get `/` for `\` and a
/// leading slash before the drive letter.
pub fn path_to_uri(path: &str) -> String {
    let mut normal = path.replace('\\', "/");
    if !normal.starts_with('/') {
        normal.insert(0, '/');
    }
    let mut out = String::from("file://");
    for byte in normal.bytes() {
        if byte.is_ascii_alphanumeric() || URI_SAFE.contains(&byte) {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// The path of a file address, with the escapes decoded. `None` for any other scheme.
pub fn uri_to_path(uri: &str) -> Option<String> {
    let rest = uri.strip_prefix("file://")?;
    // The host part is empty, or `localhost`.
    let rest = rest.strip_prefix("localhost").unwrap_or(rest);
    let raw = rest.as_bytes();
    let mut bytes = Vec::with_capacity(raw.len());
    let mut index = 0;
    while index < raw.len() {
        if raw[index] == b'%' && index + 2 < raw.len() {
            let pair = std::str::from_utf8(&raw[index + 1..index + 3]).ok()?;
            bytes.push(u8::from_str_radix(pair, 16).ok()?);
            index += 3;
        } else {
            bytes.push(raw[index]);
            index += 1;
        }
    }
    let decoded = String::from_utf8(bytes).ok()?;
    // `/C:/dir` is a Windows path with a drive letter.
    let head: Vec<char> = decoded.chars().take(3).collect();
    if head.len() == 3 && head[0] == '/' && head[1].is_ascii_alphabetic() && head[2] == ':' {
        return Some(decoded[1..].to_owned());
    }
    Some(decoded)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ascii_columns_are_the_same_in_both_counts() {
        assert_eq!(utf16_to_byte("let value = 1;", 4), 4);
        assert_eq!(byte_to_utf16("let value = 1;", 4), 4);
    }

    #[test]
    fn two_byte_characters_count_one_unit() {
        // `é` is 2 bytes in UTF-8 and 1 unit in UTF-16.
        let line = "é = value";
        assert_eq!(utf16_to_byte(line, 1), 2);
        assert_eq!(byte_to_utf16(line, 2), 1);
        assert_eq!(utf16_len(line), 9);
    }

    #[test]
    fn characters_outside_the_bmp_count_two_units() {
        // The crab is 4 bytes in UTF-8 and 2 units in UTF-16.
        let line = "🦀x";
        assert_eq!(utf16_len(line), 3);
        assert_eq!(utf16_to_byte(line, 2), 4);
        assert_eq!(byte_to_utf16(line, 4), 2);
        // A column in the middle of the pair rounds down to its start.
        assert_eq!(utf16_to_byte(line, 1), 0);
        // A byte offset in the middle of a character also rounds down.
        assert_eq!(byte_to_utf16(line, 2), 0);
    }

    #[test]
    fn a_column_past_the_end_gives_the_line_length() {
        assert_eq!(utf16_to_byte("abc", 99), 3);
        assert_eq!(byte_to_utf16("abc", 99), 3);
    }

    #[test]
    fn lines_split_on_either_ending() {
        let text = "one\r\ntwo\nthree";
        assert_eq!(line_of(text, 0), Some("one"));
        assert_eq!(line_of(text, 1), Some("two"));
        assert_eq!(line_of(text, 2), Some("three"));
        assert_eq!(line_of(text, 3), None);
    }

    #[test]
    fn word_range_finds_the_identifier_in_utf16_units() {
        // The crab before the name moves the word by 3 units: 2 for the crab and 1 for the space.
        let line = "🦀 render_row(x)";
        assert_eq!(word_range(line, 5), Some((3, 13)));
        // The cursor just after the word still selects it.
        assert_eq!(word_range(line, 13), Some((3, 13)));
        assert_eq!(word_range("a + b", 2), None);
    }

    #[test]
    fn uri_round_trip_for_unix_and_windows_paths() {
        let unix = "/home/me/my project/src/a#b.ts";
        let uri = path_to_uri(unix);
        assert_eq!(uri, "file:///home/me/my%20project/src/a%23b.ts");
        assert_eq!(uri_to_path(&uri).as_deref(), Some(unix));

        let windows = r"C:\Users\me\code\é.rs";
        let uri = path_to_uri(windows);
        assert_eq!(uri, "file:///C:/Users/me/code/%C3%A9.rs");
        assert_eq!(uri_to_path(&uri).as_deref(), Some("C:/Users/me/code/é.rs"));
        // The server may send the drive letter in lower case with an escaped colon.
        assert_eq!(uri_to_path("file:///c%3A/x/y.rs").as_deref(), Some("c:/x/y.rs"));
        assert_eq!(uri_to_path("https://example.com/a"), None);
    }
}
