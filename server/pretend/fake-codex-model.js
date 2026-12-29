// The same idea for Codex: a stand-in for its model service, and a temp Codex home that uses it.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export const MODEL = 'stand-in';

export async function fakeCodexModel(home) {
  const it = { heard: [], refuse: false, last: null };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const d of req) raw += d;
    if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
    if (it.refuse) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"Your plan does not include this model."}}'); }
    const body = it.last = JSON.parse(raw), input = body.input || [];
    const fresh = JSON.stringify(input.slice(input.findLastIndex(i => i.type === 'message' && i.role === 'assistant') + 1));
    const said = fresh.match(/[A-Z]+ (?:MSG|TASK)\b|Blue|FRONT DESK/g) || [];
    it.heard.push(...said);
    const item = /_output$/.test(input.at(-1)?.type) || !/TASK/.test(fresh) || /_output"/.test(fresh)
      ? { type: 'message', role: 'assistant', id: `m${Date.now()}`, content: [{ type: 'output_text', text: `Heard: ${[...new Set(said)].join(', ')}` }] }
      : { type: 'function_call', id: `f${Date.now()}`, call_id: `call_${Date.now()}`, ...(/ASK TASK/.test(fresh)
        ? { name: 'request_user_input', arguments: JSON.stringify({ questions: [{ id: 'color', header: 'Color', question: 'Red or Blue?', options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cold' }] }] }) }
        : { name: 'exec_command', arguments: JSON.stringify({ cmd: 'sleep 2 && touch a.txt', yield_time_ms: 10000 }) }) };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const e of [{ type: 'response.created', response: { id: 'r1' } }, { type: 'response.output_item.done', output_index: 0, item }, { type: 'response.completed', response: { id: 'r1', usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } } }]) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    res.end();
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'config.toml'), `model = "${MODEL}"\nmodel_provider = "local"\n[model_providers.local]\nname = "local"\nbase_url = "http://127.0.0.1:${server.address().port}/v1"\nwire_api = "responses"\nrequest_max_retries = 0\nstream_max_retries = 0\n`);
  it.close = () => { server.closeAllConnections(); server.close(); };
  return it;
}
