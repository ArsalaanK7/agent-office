// The delegate tool as a program of its own, for agents whose tool cannot reach it at Agent Office's address (see app.js).
// It only passes the request on with that agent's own secret, so it can act as nobody else.
import http from 'node:http';
import readline from 'node:readline';
import { answered, BEAT, beat, line, reply } from './delegate-tool.js';

const { AGENT_OFFICE_URL: url, AGENT_OFFICE_SECRET: secret, AGENT_OFFICE_MODELS: models = '' } = process.env;
const out = m => process.stdout.write(line(m) + '\n');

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
readline.createInterface({ input: process.stdin }).on('line', async l => {
  let m;
  try { m = JSON.parse(l); } catch { return; }
  if (m.method === 'notifications/cancelled') return waiting.get(m.params?.requestId)?.abort();
  if (m.method === 'tools/call') {
    const stop = new AbortController(), token = m.params?._meta?.progressToken;
    waiting.set(m.id, stop);
    let n = 0;
    const timer = token !== undefined && setInterval(() => out(beat(token, ++n)), BEAT);
    const r = await ask(m.params.arguments || {}, stop.signal);
    clearInterval(timer);
    waiting.delete(m.id);
    return out(answered(m.id, r.text, !!r.isError));
  }
  const r = reply(m, models.split(', '));
  if (r) out(r);
}).on('close', () => process.exit());
