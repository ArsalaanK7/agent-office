import path from 'node:path';
import { acpAdapter } from '../acp.js';
import { clip, cwdOf, field, head, home, list, pause, Problem, programs, ps, run, stat } from '../lib.js';

const root = () => home('.gemini/antigravity-cli/brain');
const log = id => path.join(root(), id, '.system_generated/logs/transcript.jsonl');

export default acpAdapter({
  id: 'antigravity', bin: 'agy', args: ['acp'], askMode: 'default', cli: 'Antigravity CLI',
  install: 'Antigravity is not installed. Get its CLI from antigravity.google, then come back.',
  login: 'Antigravity is not signed in. Run agy in a terminal and sign in once.',
  resume: id => ['--conversation', id],
  forget: (bin, id) => run(bin, ['conversations', 'clean', id, '--yes']).catch(() => { throw new Problem('Antigravity did not delete the chat. It may be open in another window.', 502); }),
  app: { scheme: 'antigravity', name: 'Antigravity app', cannot: 'The Antigravity app cannot be told which chat to open.' },
  others: async window => {
    const chats = list(root()).flatMap(id => { const s = stat(log(id)); return s && Date.now() - s.mtimeMs < window ? [{ id, s }] : []; });
    if (!chats.length) return [];
    const open = (await ps()).find(p => programs(p.command).includes('agy'));
    return Promise.all(chats.map(async ({ id, s }) => {
      // shortcut: with no folder in the log, a chat gets the first agy window's folder, read it from the chat once the docs say where it is
      const folder = field(head(log(id)), 'cwd') || (open ? await cwdOf(open.pid) : '');
      return { id: `antigravity:${id}`, name: title(log(id)), folder, status: Date.now() - s.mtimeMs < 15_000 ? 'working' : 'idle', startedAt: s.birthtimeMs, updatedAt: s.mtimeMs };
    }));
  },
  history: async ctx => {
    const out = [];
    let n = 0;
    for (const id of list(root())) {
      if (++n % 100 === 0) await pause();
      const x = ctx.index.get(log(id), (file, s) => ({ folder: field(head(file), 'cwd'), name: title(file), updatedAt: s.mtimeMs }));
      if (x) out.push({ id, ...x });
    }
    return out;
  },
});
// shortcut: the log's format is not documented, so the first "text" or "content" stands for the title
function title(file) {
  const start = head(file, 16 << 10);
  return clip(field(start, 'text') || field(start, 'content') || 'Antigravity chat', 60);
}
