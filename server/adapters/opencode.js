import { acpAdapter } from '../acp.js';
import { clip, Problem, RECENT, run, stat, which } from '../lib.js';

// opencode allows everything unless told otherwise, so agents started here get their own rules: look freely, ask before acting.
const rules = list => ({ OPENCODE_CONFIG_CONTENT: JSON.stringify({ permissions: list.map(([action, effect, resource = '*']) => ({ action, resource, effect })) }) });
const LOOK = ['read', 'glob', 'grep', 'skill', 'question', 'subagent', 'todowrite', 'execute'];

let db = '', seen = { at: 0, key: '', rows: [] }, whole = { key: '', rows: [] };
// Read through opencode itself. `--standalone` keeps this from starting its background service.
const api = async (path) => JSON.parse(await run(which('opencode'), ['api', '--standalone', 'get', path]));
async function changed() {
  db ||= (await run(which('opencode'), ['debug', 'paths', 'db'])).trim();
  return [db, `${db}-wal`].map(f => stat(f)?.mtimeMs).join();
}
async function chats(window) {
  const key = await changed();
  if (key !== seen.key && Date.now() - seen.at > 5000 && stat(db)) {
    seen = { at: Date.now(), key, rows: seen.rows };
    seen.rows = (await api('/api/session?limit=50&archived=false')).data || [];
  }
  const out = sessions(seen.rows, Date.now(), window);
  for (const a of out) if (!a.parentId) a.turn = await turnOf(a.id.slice(9), a.updatedAt);
  return out;
}
// The user's last message and the last answer to it, asked of opencode again only when the chat changed.
const turns = new Map();
async function turnOf(id, updated) {
  const old = turns.get(id);
  if (old?.updated === updated) return old.turn;
  const rows = [];
  let turn = null;
  for (let cursor = '', n = 0; n < 10 && !turn?.asked; n++) { // shortcut: a message further back than 500 is not found, raise when a turn is that long
    const page = await api(`/api/session/${id}/message?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : '&order=desc'}`).catch(() => null);
    if (!page) return old?.turn || null;
    rows.push(...page.data || []);
    turn = opencodeTurn(rows);
    cursor = page.data?.length === 50 && page.cursor?.next;
    if (!cursor) break;
  }
  turns.set(id, { updated, turn });
  return turn;
}
// `rows` newest first.
export function opencodeTurn(rows) {
  const from = rows.findIndex(m => m.type === 'user' && (m.text?.trim() || m.files?.length));
  if (from < 0) return null;
  const asked = rows[from].time?.created || 0;
  let end = asked;
  for (const m of rows.slice(0, from).reverse()) {
    if (m.type === 'synthetic') break; // a turn something else started
    if (m.type === 'assistant') end = Math.max(end, m.time?.completed || m.time?.created || 0);
  }
  return { asked, end, mine: !rows.slice(0, from).some(m => m.type === 'synthetic') };
}
export const sessions = (rows, now = Date.now(), window = RECENT) => rows.filter(s => now - s.time.updated < window).map(s => {
  const busy = (s.time.busy || 0) > (s.time.idle || 0) && now - s.time.updated < 5 * 60_000;
  return {
    id: s.parentID ? `opencode:${s.parentID}/${s.id}` : `opencode:${s.id}`, parentId: s.parentID ? `opencode:${s.parentID}` : null,
    name: clip(s.title || 'New chat', 80), role: s.parentID ? s.agent || 'Employee' : 'Manager', folder: s.location?.directory,
    account: s.model?.providerID || '', model: s.model ? `${s.model.providerID}/${s.model.id}` : '',
    ...(s.tokens && { used: { tokens: [s.tokens.input, s.tokens.output, s.tokens.reasoning, s.tokens.cache?.read, s.tokens.cache?.write].reduce((a, n) => a + (n || 0), 0), cost: s.cost || undefined } }),
    status: busy ? 'working' : s.parentID ? 'done' : 'idle', startedAt: s.time.created, updatedAt: s.time.updated,
  };
});

async function history(ctx) {
  const key = await changed();
  if (key !== whole.key && stat(db)) {
    const rows = [];
    for (let cursor = '', n = 0; n < 50; n++) { // shortcut: the newest 10,000 chats, more pages when someone has them
      const page = await api(`/api/session?limit=200&archived=false&parentID=null${cursor ? `&cursor=${encodeURIComponent(cursor)}` : '&order=desc'}`);
      rows.push(...page.data || []);
      cursor = page.data?.length === 200 && page.cursor?.next;
      if (!cursor) break;
    }
    whole = { key, rows };
  }
  return whole.rows.filter(s => !s.parentID && !s.location?.directory?.startsWith(ctx.aside)).map(s => ({
    id: s.id, folder: s.location?.directory || '', name: s.title || '', updatedAt: s.time.updated,
    account: s.model?.providerID || '', model: s.model ? `${s.model.providerID}/${s.model.id}` : '',
  }));
}

export function messages(rows) {
  return rows.flatMap(m => {
    const at = m.time?.created || 0, row = (who, text, i = 0, detail = '') => (text?.trim() ? [{ id: `${m.id}.${i}`, who, text: text.trim(), detail, at }] : []);
    if (m.type === 'user') return row('you', m.text);
    if (m.type === 'shell') return row('tool', clip(`shell: ${m.command}`, 300), 0, clip(m.output?.output || '', 4000));
    if (m.type !== 'assistant') return [];
    return (m.content || []).flatMap((c, i) => (c.type === 'text' ? row('agent', c.text, i)
      : c.type === 'tool' ? row('tool', clip(`${c.name}: ${c.state?.input?.command || c.state?.input?.filePath || c.state?.input?.description || ''}`, 300), i, JSON.stringify(c.state?.input || {}, null, 2).slice(0, 4000)) : []));
  });
}
async function log(session, before) {
  if (!/^[\w-]+$/.test(session)) return null;
  const page = await api(`/api/session/${session}/message?limit=50${before ? `&cursor=${encodeURIComponent(before)}` : '&order=desc'}`).catch(() => null);
  return page && { items: messages([...page.data || []].reverse()), before: (page.data?.length === 50 && page.cursor?.next) || null };
}

const HERE = /^(localhost|[\w-]+\.localhost|127(\.\d+){3}|\[::1\]|0\.0\.0\.0)$/i;
const onThisMac = address => { try { return HERE.test(new URL(address.includes('://') ? address : `http://${address}`).hostname); } catch { return false; } };
const addresses = (value, key = '') => (value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => addresses(v, k))
  : typeof value === 'string' && (/^https?:\/\//i.test(value) || /^(base_?url|url|host|endpoint)$/i.test(key)) ? [value] : []);

// Which of the "local" providers really run on another machine, going by opencode's settings and OLLAMA_HOST.
// Any address elsewhere counts, whichever settings file wins: better to call a local one remote than the reverse.
export function awayFrom(documents, env = {}) {
  const away = new Set();
  for (const d of documents) {
    for (const [id, settings] of Object.entries({ ...d.info?.provider, ...d.info?.providers })) {
      if (/^(ollama|lmstudio)$/i.test(id) && !addresses(settings).every(onThisMac)) away.add(id.toLowerCase());
    }
  }
  if (env.OLLAMA_HOST && !onThisMac(env.OLLAMA_HOST)) away.add('ollama');
  return away;
}
// opencode's own instructions and tools come to about 10k tokens before the task.
const ROOM = 16_000;
// What Ollama on this Mac has to chat with: how big each is, and `unfit` for one that cannot work as a helper,
// having no tools or too little room. Empty when it is not running.
export async function ollamaModels(env = process.env) {
  const host = env.OLLAMA_HOST || '127.0.0.1:11434';
  if (!onThisMac(host)) return new Map();
  try {
    const url = new URL(host.includes('://') ? host : `http://${host}`);
    if (!url.port && !host.includes('://')) url.port = '11434';
    const ask = async (where, body) => (await fetch(new URL(where, url), { signal: AbortSignal.timeout(2000), ...(body && { method: 'POST', body: JSON.stringify(body) }) })).json();
    // shortcut: a model without its own num_ctx is taken to get OLLAMA_CONTEXT_LENGTH or 4096, although Ollama
    // gives more on a Mac with much memory, or as set in its app. Ask Ollama for that default once it can tell.
    const room = async model => Number((await ask('/api/show', { model }).catch(() => ({}))).parameters?.match(/^num_ctx\s+(\d+)/m)?.[1] || env.OLLAMA_CONTEXT_LENGTH || 4096);
    const { models } = await ask('/api/tags');
    const chat = models.filter(m => m.capabilities?.includes('completion') ?? true);
    return new Map(await Promise.all(chat.map(async m => {
      const fits = (m.capabilities?.includes('tools') ?? true) && await room(m.name) >= ROOM;
      return [`ollama/${m.name}`, { size: m.size, ...(!fits && { unfit: true }) }];
    })));
  } catch { return new Map(); }
}
async function remote(folder) {
  try { return awayFrom(JSON.parse(await run(which('opencode'), ['debug', 'config', '--standalone'], { cwd: folder })), process.env); }
  // Settings that cannot be read prove nothing, so nothing counts as on this Mac.
  catch { return new Set(['ollama', 'lmstudio']); }
}

// shortcut: a chat from yesterday that goes on today counts whole, ask for tokens per message if that misleads
export function spentToday(rows, now = Date.now()) {
  const since = new Date(now).setHours(0, 0, 0, 0);
  return sessions(rows.filter(s => s.model?.providerID === 'opencode' && s.time.updated >= since), now, Infinity).reduce((n, s) => n + (s.used?.tokens || 0), 0);
}

export default acpAdapter({
  plan: async () => ({ plan: 'free models', limits: [], spent: spentToday((await api('/api/session?limit=200&archived=false&order=desc')).data || []) }),
  remote,
  local: ollamaModels,
  id: 'opencode', bin: 'opencode', args: ['acp'], cli: 'opencode',
  // A reviewer may not edit at all.
  env: rec => rules([['*', 'ask'], ...LOOK.map(a => [a, 'allow']), ['read', 'ask', '*.env'], ['office_delegate', 'allow'], ['office_agents', 'allow'], ...(rec.readOnly ? [['edit', 'deny']] : [])]),
  install: 'opencode is not installed. Get it from opencode.ai, then come back.',
  login: 'opencode has no account yet. Run opencode auth login in a terminal.',
  resume: id => ['--session', id],
  logins: async bin => JSON.parse(await run(bin, ['auth', 'list', '--standalone', '--format', 'json'], { timeout: 60_000 }).catch(() => '[]')).map(l => l.id),
  // "github-copilot/gemini-3-pro", named "GitHub Copilot / Gemini 3 Pro": the first part is the login.
  model: ({ id, label }) => ({ id, account: id.split('/')[0], label: label.split(' / ').pop() }),
  rename: async (bin, id, name) => { await run(bin, ['api', '--standalone', 'patch', `/api/session/${id}`, '--data', JSON.stringify({ title: name })]); seen.key = ''; },
  others: chats,
  history,
  log,
  goesOn: true,
  forget: async (bin, id) => { await run(bin, ['session', 'delete', '--standalone', id]).catch(e => { throw new Problem(`opencode did not delete the chat: ${clip(e.err || e.message, 160)}`, 502); }); seen.key = ''; },
  app: { scheme: 'opencode', name: 'opencode app', cannot: 'The opencode app cannot be told which chat to open.' },
});
