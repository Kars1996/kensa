// A tiny language server for tests. It answers hover and definition from the text it was sent.
// Hover returns the word under the cursor. Definition returns the first line that has `function <word>`.
let buffer = Buffer.alloc(0);
const documents = new Map();

function send(message) {
  const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...message }));
  process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
  process.stdout.write(body);
}

function wordAt(text, line, character) {
  const row = (text.split('\n')[line] ?? '').replace(/\r$/, '');
  const units = Array.from(row);
  let start = character;
  let end = character;
  const isWord = (ch) => ch !== undefined && /[\w$]/.test(ch);
  while (start > 0 && isWord(row[start - 1])) start -= 1;
  while (isWord(row[end])) end += 1;
  return { word: row.slice(start, end), start, end, units };
}

function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    send({
      id,
      result: { capabilities: {}, serverInfo: { name: 'fake-ls', version: '9.9' } }
    });
  } else if (method === 'textDocument/didOpen') {
    documents.set(params.textDocument.uri, params.textDocument.text);
  } else if (method === 'textDocument/didChange') {
    documents.set(params.textDocument.uri, params.contentChanges[0].text);
  } else if (method === 'textDocument/hover') {
    const text = documents.get(params.textDocument.uri) ?? '';
    const { word, start, end } = wordAt(text, params.position.line, params.position.character);
    send({
      id,
      result: word
        ? {
            contents: { kind: 'markdown', value: '```ts\nfunction ' + word + '(): void\n```' },
            range: {
              start: { line: params.position.line, character: start },
              end: { line: params.position.line, character: end }
            }
          }
        : null
    });
  } else if (method === 'textDocument/definition') {
    const text = documents.get(params.textDocument.uri) ?? '';
    const { word } = wordAt(text, params.position.line, params.position.character);
    const lines = text.split('\n');
    const at = lines.findIndex((row) => row.includes('function ' + word));
    send({
      id,
      result:
        at < 0
          ? null
          : [
              {
                uri: params.textDocument.uri,
                range: {
                  start: { line: at, character: 9 },
                  end: { line: at, character: 9 + word.length }
                }
              }
            ]
    });
  } else if (method === 'shutdown') {
    send({ id, result: null });
  } else if (method === 'exit') {
    process.exit(0);
  } else if (id !== undefined) {
    send({ id, error: { code: -32601, message: 'method not found' } });
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const split = buffer.indexOf('\r\n\r\n');
    if (split < 0) return;
    const header = buffer.slice(0, split).toString();
    const length = Number(/Content-Length: (\d+)/i.exec(header)?.[1]);
    if (buffer.length < split + 4 + length) return;
    const body = buffer.slice(split + 4, split + 4 + length).toString();
    buffer = buffer.slice(split + 4 + length);
    handle(JSON.parse(body));
  }
});
