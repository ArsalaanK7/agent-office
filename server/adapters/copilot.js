import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { acpAdapter } from '../acp.js';
import { childEnv, clip, ends, field, head, home, lastTurn, lastWords, list, page, pause, plain, Problem, stat, tail, tally } from '../lib.js';

const root = () => path.join(process.env.COPILOT_HOME || home('.copilot'), 'session-state');
function about(rows) {
  const said = rows.filter(r => r.type === 'assistant.message').pop();
  return { line: plain(said?.data?.content), said: lastWords(said?.data?.content), model: rows.map(r => r.data?.chosenModel || r.data?.newModel || r.data?.model).filter(m => typeof m === 'string').pop() || '' };
}
export function copilotTurn({ type, data }) {
  if (type === 'user.message') return data?.parentAgentTaskId || !String(data?.content ?? '').trim() ? 'machine' : 'user';
  return type === 'assistant.turn_end' || type === 'abort' ? 'end' : /^(assistant|tool)\./.test(type) ? 'work' : null;
}
export function count(sum, r) {
  const u = r.type === 'session.usage_record' && r.data?.usage;
  if (u) {
    sum.context = (u.inputTokens || 0) + (u.outputTokens || 0); // input already holds what was cached
    sum.tokens = (sum.tokens || 0) + sum.context;
    sum.window = u.maxPromptTokens || sum.window;
  } else if (r.type === 'session.usage_checkpoint') sum.requests = r.data?.totalPremiumRequests;
}
const used = id => (/^[\w-]+$/.test(id) ? tally(path.join(root(), id, 'events.jsonl'), '"session.usage_', count) : null);
// Only the folder and events.jsonl are documented, so this reads the few fields it needs and shrugs off the rest.
function facts(file, s) {
  const [first] = ends(file), folder = field(first, 'cwd');
  if (!folder) return null;
  const yaml = head(path.join(path.dirname(file), 'workspace.yaml'), 4096).match(/^(?:name|summary):[ \t]*["']?([^\n"']+)/m)?.[1];
  const asked = first.split('\n').find(l => l.includes('"user.message"'));
  return { folder, name: clip(yaml || (asked && field(asked, 'content')) || '', 60), updatedAt: s.mtimeMs, startedAt: s.birthtimeMs };
}
async function chats(ctx, window = Infinity) {
  const out = [];
  let n = 0;
  for (const id of list(root())) {
    const file = path.join(root(), id, 'events.jsonl'), s = stat(file);
    if (!s || Date.now() - s.mtimeMs > window) continue;
    if (++n % 100 === 0) await pause();
    const x = ctx ? ctx.index.get(file, facts) : facts(file, s);
    if (x) out.push({ ...x, id, file });
  }
  return out;
}
export function events(rows) {
  return rows.flatMap(r => {
    const who = { 'user.message': 'you', 'assistant.message': 'agent', 'tool.execution_start': 'tool' }[r.type];
    const text = who === 'tool' ? `${r.data?.toolName || 'tool'}: ${r.data?.arguments?.command || r.data?.arguments?.path || ''}` : r.data?.content;
    return who && typeof text === 'string' && text.trim() ? [{ id: `${r._at}.0`, who, text: who === 'tool' ? clip(text, 300) : text.trim(), detail: who === 'tool' ? JSON.stringify(r.data?.arguments || {}).slice(0, 4000) : '', at: Date.parse(r.timestamp) || 0 }] : [];
  });
}

// Copilot's own server, spoken to the way its SDK does. It answers from the account, without a model call.
const quota = bin => new Promise(ok => {
  const p = spawn(bin, ['--headless', '--stdio', '--no-auto-update'], { env: childEnv(), stdio: ['pipe', 'pipe', 'ignore'] });
  let got = Buffer.alloc(0);
  const done = v => { ok(v); p.kill(); };
  setTimeout(done, 15_000, null).unref();
  p.stdin.on('error', () => {});
  p.on('error', () => ok(null)).on('close', () => ok(null));
  p.stdout.on('data', d => {
    got = Buffer.concat([got, d]);
    for (;;) {
      const at = got.indexOf('\r\n\r\n'), size = +(got.toString('latin1', 0, Math.max(0, at)).match(/content-length: *(\d+)/i)?.[1] ?? NaN);
      if (at < 0 || !(got.length >= at + 4 + size)) return;
      const m = JSON.parse(got.toString('utf8', at + 4, at + 4 + size));
      got = got.subarray(at + 4 + size);
      if (m.id === 1) return done(m.result?.quotaSnapshots);
    }
  });
  const ask = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'account.getQuota', params: {} });
  p.stdin.write(`Content-Length: ${Buffer.byteLength(ask)}\r\n\r\n${ask}`);
});
const QUOTAS = { chat: 'Chat this month', premium_interactions: 'Premium requests this month' };
export function planOf(q) {
  const limits = Object.entries(QUOTAS).filter(([k]) => q?.[k]?.hasQuota && !q[k].isUnlimitedEntitlement).map(([k, label]) => ({ label, used: 100 - q[k].remainingPercentage, resets: Date.parse(q[k].resetDate) || 0 }));
  return limits.length ? { plan: '', limits } : null;
}

export default acpAdapter({
  id: 'copilot', bin: 'copilot', args: ['--acp', '--stdio'], approvals: { id: 'allow_all', ask: 'off' }, cli: 'Copilot CLI',
  install: 'Copilot CLI is not installed. Get it from github.com/features/copilot/cli, then come back.',
  login: 'Copilot CLI is not signed in. Run copilot login in a terminal.',
  resume: id => [`--resume=${id}`],
  forget: async (bin, id, ctx) => {
    const dir = path.join(root(), id), real = stat(dir) && fs.realpathSync(dir);
    if (!real) throw new Problem('Its chat was already gone from Copilot CLI.', 410);
    if (real !== path.join(fs.realpathSync(root()), id)) throw new Problem('Its files are not where Copilot CLI keeps them, so nothing was deleted.', 409);
    await ctx.trash([dir]);
  },
  forgot: 'Its chat is in the Trash.',
  // GitHub's docs: a chat in the app and a chat in the command line are different things, with different ids.
  app: { scheme: 'ghapp', name: 'GitHub Copilot app', cannot: 'The GitHub Copilot app cannot open chats from Copilot CLI.' },
  used,
  renameCommand: name => `/rename ${name}`, // handled by Copilot itself: no model is asked and nothing is added to the chat
  plan: async bin => planOf(await quota(bin)),
  others: async window => (await chats(null, window)).map(({ id, file, ...x }) => ({ id: `copilot:${id}`, ...x, ...tail(file, about), used: used(id), status: Date.now() - x.updatedAt < 15_000 ? 'working' : 'idle', turn: lastTurn(file, copilotTurn) })),
  history: ctx => chats(ctx),
  parse: events,
  log: (id, before) => (/^[\w-]+$/.test(id) ? page(path.join(root(), id, 'events.jsonl'), before, events) : null),
});
