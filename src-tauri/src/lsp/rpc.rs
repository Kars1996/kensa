//! JSON-RPC 2.0 over a pair of byte streams. One task reads, one task writes. A request waits for
//! the response with its id. The server may also ask the client things; those get a fixed answer.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{Value, json};
use tokio::io::{AsyncRead, AsyncWrite, AsyncWriteExt, BufReader};
use tokio::sync::{mpsc, oneshot};

use super::frame;

/// Why a request got no result.
#[derive(Debug, Clone, PartialEq)]
pub enum RpcError {
    /// The server answered with an error object.
    Server { code: i64, message: String },
    /// The server did not answer in time.
    Timeout,
    /// The server stopped before it answered.
    Closed,
}

impl std::fmt::Display for RpcError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Server { message, .. } => write!(f, "{message}"),
            Self::Timeout => write!(f, "the language server did not answer in time"),
            Self::Closed => write!(f, "the language server stopped"),
        }
    }
}

type Pending = Arc<Mutex<HashMap<i64, oneshot::Sender<Result<Value, RpcError>>>>>;

/// What one incoming message is.
#[derive(Debug, PartialEq)]
pub enum Incoming {
    Response { id: i64, result: Result<Value, RpcError> },
    Request { id: Value, method: String, params: Value },
    Notification { method: String },
    Unknown,
}

/// Sort an incoming message by its fields. A message with an `id` and a `method` is a request
/// from the server. An `id` alone is a response.
pub fn classify(message: &Value) -> Incoming {
    let method = message.get("method").and_then(Value::as_str);
    let id = message.get("id").filter(|id| !id.is_null());
    match (id, method) {
        (Some(id), Some(method)) => Incoming::Request {
            id: id.clone(),
            method: method.to_owned(),
            params: message.get("params").cloned().unwrap_or(Value::Null),
        },
        (None, Some(method)) => Incoming::Notification { method: method.to_owned() },
        (Some(id), None) => match id.as_i64() {
            Some(id) => {
                let result = match message.get("error") {
                    Some(error) => Err(RpcError::Server {
                        code: error.get("code").and_then(Value::as_i64).unwrap_or(0),
                        message: error
                            .get("message")
                            .and_then(Value::as_str)
                            .unwrap_or("the language server returned an error")
                            .to_owned(),
                    }),
                    None => Ok(message.get("result").cloned().unwrap_or(Value::Null)),
                };
                Incoming::Response { id, result }
            }
            None => Incoming::Unknown,
        },
        (None, None) => Incoming::Unknown,
    }
}

/// The answer to a request from the server. Kensa has no settings to give, so a settings request
/// gets one empty value per item. Every other request gets `null`, which servers accept.
pub fn answer_server_request(method: &str, params: &Value) -> Value {
    if method == "workspace/configuration" {
        let count = params.get("items").and_then(Value::as_array).map_or(0, Vec::len);
        return Value::Array(vec![Value::Null; count]);
    }
    Value::Null
}

/// A connection to one server.
pub struct Rpc {
    sender: mpsc::UnboundedSender<Vec<u8>>,
    pending: Pending,
    next_id: AtomicI64,
    alive: Arc<AtomicBool>,
}

impl Rpc {
    /// Start the reader and writer tasks on a pair of streams.
    pub fn start<R, W>(reader: R, mut writer: W) -> Self
    where
        R: AsyncRead + Unpin + Send + 'static,
        W: AsyncWrite + Unpin + Send + 'static,
    {
        let (sender, mut outbox) = mpsc::unbounded_channel::<Vec<u8>>();
        let pending: Pending = Arc::default();
        let alive = Arc::new(AtomicBool::new(true));

        let write_alive = alive.clone();
        tokio::spawn(async move {
            while let Some(bytes) = outbox.recv().await {
                if writer.write_all(&bytes).await.is_err() || writer.flush().await.is_err() {
                    write_alive.store(false, Ordering::SeqCst);
                    break;
                }
            }
        });

        let read_pending = pending.clone();
        let read_alive = alive.clone();
        let reply = sender.clone();
        tokio::spawn(async move {
            let mut reader = BufReader::new(reader);
            while let Ok(Some(body)) = frame::read_message(&mut reader).await {
                let Ok(message) = serde_json::from_slice::<Value>(&body) else {
                    continue;
                };
                match classify(&message) {
                    Incoming::Response { id, result } => {
                        let waiting = read_pending.lock().ok().and_then(|mut map| map.remove(&id));
                        if let Some(waiting) = waiting {
                            let _ = waiting.send(result);
                        }
                    }
                    Incoming::Request { id, method, params } => {
                        let answer = json!({
                            "jsonrpc": "2.0",
                            "id": id,
                            "result": answer_server_request(&method, &params)
                        });
                        let _ = reply.send(frame::encode(answer.to_string().as_bytes()));
                    }
                    Incoming::Notification { .. } | Incoming::Unknown => {}
                }
            }
            // The stream ended. Wake every request that still waits.
            read_alive.store(false, Ordering::SeqCst);
            let waiting: Vec<_> = read_pending
                .lock()
                .map(|mut map| map.drain().map(|(_, sender)| sender).collect())
                .unwrap_or_default();
            for sender in waiting {
                let _ = sender.send(Err(RpcError::Closed));
            }
        });

        Self { sender, pending, next_id: AtomicI64::new(1), alive }
    }

    /// Whether the server can still be talked to.
    pub fn is_alive(&self) -> bool {
        self.alive.load(Ordering::SeqCst)
    }

    fn send(&self, message: &Value) -> bool {
        self.sender.send(frame::encode(message.to_string().as_bytes())).is_ok()
    }

    /// Send a request and wait for its response. On a timeout the request is cancelled.
    pub async fn request(&self, method: &str, params: Value, timeout: Duration) -> Result<Value, RpcError> {
        if !self.is_alive() {
            return Err(RpcError::Closed);
        }
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let (done, wait) = oneshot::channel();
        match self.pending.lock() {
            Ok(mut map) => map.insert(id, done),
            Err(_) => return Err(RpcError::Closed),
        };
        let sent = self.send(&json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }));
        if !sent {
            self.forget(id);
            return Err(RpcError::Closed);
        }
        match tokio::time::timeout(timeout, wait).await {
            Ok(Ok(result)) => result,
            Ok(Err(_)) => Err(RpcError::Closed),
            Err(_) => {
                self.forget(id);
                self.notify("$/cancelRequest", json!({ "id": id }));
                Err(RpcError::Timeout)
            }
        }
    }

    /// Send a message that has no response.
    pub fn notify(&self, method: &str, params: Value) {
        self.send(&json!({ "jsonrpc": "2.0", "method": method, "params": params }));
    }

    fn forget(&self, id: i64) {
        if let Ok(mut map) = self.pending.lock() {
            map.remove(&id);
        }
    }

    /// How many requests wait for an answer. Tests use it.
    #[cfg(test)]
    fn waiting(&self) -> usize {
        self.pending.lock().map_or(0, |map| map.len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{DuplexStream, ReadHalf, WriteHalf, duplex, split};

    /// The server end of a connection. A test plays the server through it.
    struct Peer {
        reader: BufReader<ReadHalf<DuplexStream>>,
        writer: WriteHalf<DuplexStream>,
    }

    impl Peer {
        async fn read(&mut self) -> Value {
            let body = frame::read_message(&mut self.reader).await.unwrap().unwrap();
            serde_json::from_slice(&body).unwrap()
        }

        async fn write(&mut self, value: Value) {
            self.writer.write_all(&frame::encode(value.to_string().as_bytes())).await.unwrap();
        }
    }

    fn pair() -> (Rpc, Peer) {
        let (client_side, server_side) = duplex(64 * 1024);
        let (client_read, client_write) = split(client_side);
        let (server_read, server_write) = split(server_side);
        (
            Rpc::start(client_read, client_write),
            Peer { reader: BufReader::new(server_read), writer: server_write },
        )
    }

    #[test]
    fn classify_sorts_messages() {
        assert_eq!(
            classify(&json!({"jsonrpc":"2.0","id":3,"result":{"a":1}})),
            Incoming::Response { id: 3, result: Ok(json!({"a":1})) }
        );
        assert_eq!(
            classify(&json!({"id":4,"error":{"code":-32601,"message":"nope"}})),
            Incoming::Response {
                id: 4,
                result: Err(RpcError::Server { code: -32601, message: "nope".into() })
            }
        );
        // A response with a null result is still a response.
        assert_eq!(
            classify(&json!({"id":5,"result":null})),
            Incoming::Response { id: 5, result: Ok(Value::Null) }
        );
        assert!(matches!(
            classify(&json!({"id":"a","method":"client/registerCapability","params":{}})),
            Incoming::Request { .. }
        ));
        assert_eq!(
            classify(&json!({"method":"window/logMessage","params":{}})),
            Incoming::Notification { method: "window/logMessage".into() }
        );
        assert_eq!(classify(&json!({"nonsense":true})), Incoming::Unknown);
    }

    #[test]
    fn configuration_requests_get_one_value_per_item() {
        let params = json!({"items":[{"section":"a"},{"section":"b"}]});
        assert_eq!(answer_server_request("workspace/configuration", &params), json!([null, null]));
        assert_eq!(answer_server_request("window/workDoneProgress/create", &json!({})), Value::Null);
    }

    #[tokio::test]
    async fn responses_match_their_requests_even_out_of_order() {
        let (rpc, mut server) = pair();
        let rpc = Arc::new(rpc);
        let first = {
            let rpc = rpc.clone();
            tokio::spawn(async move {
                rpc.request("textDocument/hover", json!({"n":1}), Duration::from_secs(5)).await
            })
        };
        let first_request = server.read().await;
        let second = {
            let rpc = rpc.clone();
            tokio::spawn(async move {
                rpc.request("textDocument/definition", json!({"n":2}), Duration::from_secs(5)).await
            })
        };
        let second_request = server.read().await;
        assert_eq!(first_request["method"], "textDocument/hover");
        assert_eq!(second_request["method"], "textDocument/definition");
        assert_ne!(first_request["id"], second_request["id"]);
        // Answer the second one first.
        server.write(json!({"jsonrpc":"2.0","id":second_request["id"],"result":"definition"})).await;
        server.write(json!({"jsonrpc":"2.0","id":first_request["id"],"result":"hover"})).await;
        assert_eq!(first.await.unwrap().unwrap(), json!("hover"));
        assert_eq!(second.await.unwrap().unwrap(), json!("definition"));
        assert_eq!(rpc.waiting(), 0);
    }

    #[tokio::test]
    async fn an_error_response_reaches_the_caller() {
        let (rpc, mut server) = pair();
        let call = tokio::spawn(async move { rpc.request("x", Value::Null, Duration::from_secs(5)).await });
        let request = server.read().await;
        server
            .write(json!({"id":request["id"],"error":{"code":-32803,"message":"request failed"}}))
            .await;
        assert_eq!(
            call.await.unwrap().unwrap_err(),
            RpcError::Server { code: -32803, message: "request failed".into() }
        );
    }

    #[tokio::test]
    async fn a_silent_server_times_out_and_the_request_is_cancelled() {
        let (rpc, mut server) = pair();
        let result = rpc.request("slow", Value::Null, Duration::from_millis(50)).await;
        assert_eq!(result.unwrap_err(), RpcError::Timeout);
        assert_eq!(rpc.waiting(), 0);
        let request = server.read().await;
        assert_eq!(request["method"], "slow");
        let cancel = server.read().await;
        assert_eq!(cancel["method"], "$/cancelRequest");
        assert_eq!(cancel["params"]["id"], request["id"]);
    }

    #[tokio::test]
    async fn a_server_that_stops_wakes_waiting_requests() {
        let (rpc, mut server) = pair();
        let rpc = Arc::new(rpc);
        let call = {
            let rpc = rpc.clone();
            tokio::spawn(async move { rpc.request("x", Value::Null, Duration::from_secs(5)).await })
        };
        let _ = server.read().await;
        drop(server);
        assert_eq!(call.await.unwrap().unwrap_err(), RpcError::Closed);
        // Give the reader task a moment to mark the connection dead.
        tokio::time::sleep(Duration::from_millis(20)).await;
        assert!(!rpc.is_alive());
        assert_eq!(
            rpc.request("y", Value::Null, Duration::from_secs(1)).await.unwrap_err(),
            RpcError::Closed
        );
    }

    #[tokio::test]
    async fn a_request_from_the_server_gets_an_answer() {
        let (_rpc, mut server) = pair();
        server
            .write(json!({"jsonrpc":"2.0","id":99,"method":"workspace/configuration","params":{"items":[{},{},{}]}}))
            .await;
        let answer = server.read().await;
        assert_eq!(answer["id"], 99);
        assert_eq!(answer["result"], json!([null, null, null]));
    }
}
