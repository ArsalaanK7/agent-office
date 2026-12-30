// A tiny MCP server with one tool, `delegate`, added to one agent's session. It only passes the request to
// Agent Office with that agent's own secret, so it can act as nobody else.
import http from 'node:http';
import readline from 'node:readline';

const { AGENT_OFFICE_URL: url, AGENT_OFFICE_SECRET: secret, AGENT_OFFICE_MODELS: models = '' } = process.env;
const out = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const TOOL = {
  name: 'delegate',
  description: `Hand one self-contained task to a helper in this folder and wait for its answer. It costs extra, so only for work that really needs it. Models: ${models}.`,
  inputSchema: { type: 'object', properties: { task: { type: 'string', description: 'Everything the helper needs to know' }, model: { type: 'string', enum: models.split(', ') } }, required: ['task', 'model'] },
};

// node:http, because fetch gives up on an answer after five minutes.
const ask = (body, signal) => new Promise(ok => {
  const lost = () => ok({ text: 'Agent Office is not reachable. Do this part yourself.', isError: true });
  const req = http.request(url, { method: 'POST', signal, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' } }, async res => {
    let text = '';
    for await (const d of res) text += d;
    try {
      const { answer, error } = JSON.parse(text);
      ok(error ? { text: error, isError: true } : { text: answer });
    } catch { ok({ text: 'Agent Office gave no answer. Do this part yourself.', isError: true }); }
  });
  req.on('error', lost);
  req.end(JSON.stringify(body));
});

const waiting = new Map();
readline.createInterface({ input: process.stdin }).on('line', async line => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  const answer = result => out({ id: m.id, result });
  if (m.method === 'initialize') return answer({ protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'office', version: '1' } });
  if (m.method === 'tools/list') return answer({ tools: [TOOL] });
  if (m.method === 'notifications/cancelled') return waiting.get(m.params?.requestId)?.abort();
  if (m.method === 'tools/call') {
    const stop = new AbortController(), token = m.params?._meta?.progressToken;
    waiting.set(m.id, stop);
    // Progress keeps a client from giving up on a long wait.
    let n = 0;
    const beat = token !== undefined && setInterval(() => out({ method: 'notifications/progress', params: { progressToken: token, progress: ++n, message: 'The helper is still working.' } }), 15_000);
    const r = await ask(m.params.arguments || {}, stop.signal);
    clearInterval(beat);
    waiting.delete(m.id);
    return answer({ content: [{ type: 'text', text: r.text }], isError: !!r.isError });
  }
  if (m.id !== undefined && m.method) return m.method === 'ping' ? answer({}) : out({ id: m.id, error: { code: -32601, message: 'Not supported.' } });
}).on('close', () => process.exit());
