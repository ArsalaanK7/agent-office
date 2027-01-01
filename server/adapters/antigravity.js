import path from 'node:path';
import { acpAdapter } from '../acp.js';
import { clip, cwdOf, field, head, home, lastTurn, lastWords, list, page, pause, plain, Problem, programs, ps, run, stat, tail } from '../lib.js';

const root = () => home('.gemini/antigravity-cli/brain');
const log = id => path.join(root(), id, '.system_generated/logs/transcript.jsonl');
// A log with no conversation beside it is not a chat the user has: `agy` leaves these behind for runs of its own.
const kept = id => ['db', 'pb'].some(x => stat(path.join(root(), '../conversations', `${id}.${x}`)));

const asked = s => String(s ?? '').replace(/^\s*<USER_REQUEST>|<\/USER_REQUEST>[\s\S]*$/g, '').trim();
export function about(rows) {
  const last = rows.filter(r => r.source === 'MODEL' && r.content).pop();
  return { line: plain(last?.content), said: lastWords(last?.content), model: String(last?.model || '').replace(/-(low|medium|high|xhigh)$/, ''), used: last && { context: (last.input_tokens || 0) + (last.cache_read_tokens || 0) + (last.output_tokens || 0) } };
}
export function antigravityTurn(r) {
  if (r.type === 'USER_INPUT') return /SYSTEM|MODEL/.test(r.source || '') || !asked(r.content) ? 'machine' : 'user';
  return r.source === 'MODEL' ? 'work' : null;
}
export const messages = rows => rows.flatMap(r => {
  const who = r.type === 'USER_INPUT' ? 'you' : r.source === 'MODEL' ? 'agent' : '', text = who === 'you' ? asked(r.content) : String(r.content ?? '').trim();
  return who && text ? [{ id: `${r._at}.0`, who, text, detail: '', at: Date.parse(r.created_at) || 0 }] : [];
});
export function planOf(data) {
  const limits = (data?.groups || []).flatMap(g => (g.buckets || []).filter(b => Number.isFinite(b.remaining_fraction)).map(b => ({
    label: `${{ weekly: 'This week', daily: 'Today' }[b.window] || b.window}${data.groups.length > 1 ? `, ${g.name}` : ''}`, used: (1 - b.remaining_fraction) * 100, resets: Date.parse(b.reset_time) || 0,
  })));
  return limits.length ? { plan: '', limits } : null;
}

export default acpAdapter({
  plan: async bin => planOf(JSON.parse(await run(bin, ['usage', '--json'], { timeout: 30_000 })).command?.data),
  log: (id, before) => (/^[\w-]+$/.test(id) && stat(log(id)) ? page(log(id), before, messages) : null),
  parse: messages,
  id: 'antigravity', bin: 'agy', args: ['acp'], approvals: { id: 'mode', ask: 'default' }, cli: 'Antigravity CLI',
  install: 'Antigravity is not installed. Get its CLI from antigravity.google, then come back.',
  login: 'Antigravity is not signed in. Run agy in a terminal and sign in once.',
  resume: id => ['--conversation', id],
  forget: (bin, id) => run(bin, ['conversations', 'clean', '--yes', id]).catch(() => { throw new Problem('Antigravity did not delete the chat. It may be open in another window.', 502); }),
  app: { scheme: 'antigravity', name: 'Antigravity app', cannot: 'The Antigravity app cannot be told which chat to open.' },
  others: async window => {
    const chats = list(root()).flatMap(id => { const s = stat(log(id)); return s && Date.now() - s.mtimeMs < window && kept(id) ? [{ id, s }] : []; });
    if (!chats.length) return [];
    const open = (await ps()).find(p => programs(p.command).includes('agy'));
    return Promise.all(chats.map(async ({ id, s }) => {
      // shortcut: with no folder in the log, a chat gets the first agy window's folder, read it from the chat once the docs say where it is
      const folder = field(head(log(id)), 'cwd') || (open ? await cwdOf(open.pid) : '');
      return { id: `antigravity:${id}`, name: title(log(id)), folder, ...tail(log(id), about), status: Date.now() - s.mtimeMs < 15_000 ? 'working' : 'idle', startedAt: s.birthtimeMs, updatedAt: s.mtimeMs, turn: lastTurn(log(id), antigravityTurn) };
    }));
  },
  history: async ctx => {
    const out = [];
    let n = 0;
    for (const id of list(root())) {
      if (++n % 100 === 0) await pause();
      const x = ctx.index.get(log(id), (file, s) => ({ folder: field(head(file), 'cwd'), name: title(file), updatedAt: s.mtimeMs }));
      if (x) out.push({ id, file: log(id), ...x });
    }
    return out;
  },
});
// shortcut: the log's format is not documented, so the first "text" or "content" stands for the title
function title(file) {
  const start = head(file, 16 << 10);
  return clip(asked(field(start, 'text') || field(start, 'content')) || 'Antigravity chat', 60);
}
