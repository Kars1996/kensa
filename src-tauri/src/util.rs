use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;

/// Keep a child process from opening a console window. Only Windows does that, so elsewhere it
/// changes nothing.
pub trait NoWindow {
    fn no_window(&mut self) -> &mut Self;
}

impl NoWindow for std::process::Command {
    fn no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            self.creation_flags(CREATE_NO_WINDOW);
        }
        self
    }
}

impl NoWindow for tokio::process::Command {
    fn no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        self.creation_flags(CREATE_NO_WINDOW);
        self
    }
}

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Escape every byte except the unreserved characters of RFC 3986, for one part of a URL.
pub fn percent_encode(value: &str) -> String {
    value
        .bytes()
        .map(|byte| match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (byte as char).to_string()
            }
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

/// Whether an address is on a host, so a token only goes where it belongs. The character after the
/// base decides: `https://git.example.com.evil.net` is not on `https://git.example.com`.
pub fn is_on_host(url: &str, base_url: &str) -> bool {
    let base = base_url.trim_end_matches('/');
    !base.is_empty()
        && url
            .strip_prefix(base)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#']))
}

/// The 32-bit FNV-1a hash of some bytes.
pub fn fnv1a(bytes: impl IntoIterator<Item = u8>) -> u32 {
    let mut hash: u32 = 0x811c_9dc5;
    for byte in bytes {
        hash ^= u32::from(byte);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    hash
}

/// A stable positive number for a text id. Rows and routes use numbers, and zero means none.
pub fn stable_key(text: &str) -> i32 {
    ((fnv1a(text.bytes()) & 0x7FFF_FFFF) as i32).max(1)
}

/// The unix seconds now.
pub fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_secs() as i64)
}

/// The unix milliseconds now.
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_millis() as i64)
}

/// A `data:` address that carries the bytes, so the page can show a file without a request.
pub fn data_url(mime: &str, bytes: &[u8]) -> String {
    format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn percent_encode_keeps_unreserved_and_escapes_the_rest() {
        assert_eq!(percent_encode("group/sub project"), "group%2Fsub%20project");
        assert_eq!(percent_encode("a-b_c.d~e"), "a-b_c.d~e");
        assert_eq!(percent_encode("é"), "%C3%A9");
    }

    #[test]
    fn a_longer_name_is_not_the_same_host() {
        let base = "https://git.example.com";
        assert!(is_on_host("https://git.example.com/a/b.png", base));
        assert!(is_on_host("https://git.example.com/a/b.png", "https://git.example.com/"));
        assert!(!is_on_host("https://git.example.com.evil.net/a.png", base));
        assert!(!is_on_host("https://git.example.com@evil.net/a.png", base));
        assert!(!is_on_host("https://git.example.com:8443/a.png", base));
        assert!(!is_on_host("https://evil.net", ""));
    }

    #[test]
    fn fnv1a_matches_the_reference_values() {
        assert_eq!(fnv1a([]), 0x811c_9dc5);
        assert_eq!(fnv1a(*b"a"), 0xe40c_292c);
        assert_eq!(fnv1a(*b"foobar"), 0xbf9c_f968);
    }

    #[test]
    fn stable_key_is_stable_and_positive() {
        assert_eq!(stable_key("kars/kobo-web"), stable_key("kars/kobo-web"));
        assert_ne!(stable_key("kars/kobo-web"), stable_key("kars/dotfiles"));
        assert!(stable_key("") > 0);
        assert!(stable_key("00000000-0000-0000-0000-000000000000") > 0);
    }

    #[test]
    fn data_url_encodes_base64() {
        assert_eq!(data_url("image/png", b"hi"), "data:image/png;base64,aGk=");
    }

    #[test]
    fn clock_helpers_agree() {
        let seconds = now_secs();
        let millis = now_ms();
        assert!(seconds > 1_600_000_000);
        assert!((millis / 1000 - seconds).abs() <= 1);
    }
}
