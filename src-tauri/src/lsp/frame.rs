//! The wire format of the Language Server Protocol: a header block with `Content-Length`, a blank
//! line, then that many bytes of JSON. This is the same framing a debug adapter uses.

use std::io;

use tokio::io::{AsyncBufRead, AsyncBufReadExt, AsyncReadExt};

/// A server that sends more than this in one message is broken or hostile. Stop reading it.
const MAX_BODY: usize = 64 * 1024 * 1024;

/// Wrap a JSON body in its header.
pub fn encode(body: &[u8]) -> Vec<u8> {
    let mut out = format!("Content-Length: {}\r\n\r\n", body.len()).into_bytes();
    out.extend_from_slice(body);
    out
}

/// Read one message body. `None` means the stream ended cleanly between two messages.
pub async fn read_message<R: AsyncBufRead + Unpin>(reader: &mut R) -> io::Result<Option<Vec<u8>>> {
    let mut length: Option<usize> = None;
    let mut seen_header = false;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).await? == 0 {
            return if seen_header {
                Err(io::Error::new(io::ErrorKind::UnexpectedEof, "the stream ended inside a header"))
            } else {
                Ok(None)
            };
        }
        seen_header = true;
        let line = line.trim_end_matches(['\r', '\n']);
        if line.is_empty() {
            break;
        }
        // Header names are not case sensitive. Other headers, such as `Content-Type`, do not matter.
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                length = Some(value.trim().parse().map_err(|_| {
                    io::Error::new(io::ErrorKind::InvalidData, "the Content-Length is not a number")
                })?);
            }
        }
    }
    let length =
        length.ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "a message has no Content-Length"))?;
    if length > MAX_BODY {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "a message is too large"));
    }
    let mut body = vec![0u8; length];
    reader.read_exact(&mut body).await?;
    Ok(Some(body))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::BufReader;

    #[test]
    fn encode_counts_bytes_not_characters() {
        let body = "{\"a\":\"é\"}".as_bytes();
        let framed = encode(body);
        let text = String::from_utf8(framed).unwrap();
        assert!(text.starts_with(&format!("Content-Length: {}\r\n\r\n", body.len())));
        assert!(text.ends_with("{\"a\":\"é\"}"));
    }

    #[tokio::test]
    async fn reads_two_messages_in_a_row_and_then_ends() {
        let mut data = encode(b"{\"id\":1}");
        data.extend(encode(b"{\"id\":2}"));
        let mut reader = BufReader::new(&data[..]);
        assert_eq!(read_message(&mut reader).await.unwrap().unwrap(), b"{\"id\":1}");
        assert_eq!(read_message(&mut reader).await.unwrap().unwrap(), b"{\"id\":2}");
        assert!(read_message(&mut reader).await.unwrap().is_none());
    }

    #[tokio::test]
    async fn ignores_other_headers_and_header_case() {
        let data = b"content-type: application/vscode-jsonrpc; charset=utf-8\r\nCONTENT-LENGTH: 2\r\n\r\n{}";
        let mut reader = BufReader::new(&data[..]);
        assert_eq!(read_message(&mut reader).await.unwrap().unwrap(), b"{}");
    }

    #[tokio::test]
    async fn reads_a_body_that_arrives_in_pieces() {
        let (mut tx, rx) = tokio::io::duplex(8);
        let data = encode(b"{\"method\":\"window/logMessage\"}");
        let writer = tokio::spawn(async move {
            use tokio::io::AsyncWriteExt;
            for chunk in data.chunks(3) {
                tx.write_all(chunk).await.unwrap();
            }
        });
        let mut reader = BufReader::new(rx);
        let body = read_message(&mut reader).await.unwrap().unwrap();
        assert_eq!(body, b"{\"method\":\"window/logMessage\"}");
        writer.await.unwrap();
    }

    #[tokio::test]
    async fn rejects_a_missing_length_and_a_cut_off_body() {
        let mut reader = BufReader::new(&b"X-Other: 1\r\n\r\n{}"[..]);
        assert!(read_message(&mut reader).await.is_err());
        let mut reader = BufReader::new(&b"Content-Length: 10\r\n\r\n{}"[..]);
        assert!(read_message(&mut reader).await.is_err());
        let mut reader = BufReader::new(&b"Content-Length: 10\r\n"[..]);
        assert!(read_message(&mut reader).await.is_err());
    }
}
