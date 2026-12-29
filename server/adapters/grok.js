import path from 'node:path';
import { acpAdapter } from '../acp.js';
import { clip, home, lastTurn, list, plain, Problem, readJson, run, stat } from '../lib.js';

const root = () => path.join(process.env.GROK_HOME || home('.grok'), 'sessions');

// updates.jsonl holds ACP session updates, as Grok Build sends them.
export function grokTurn(r) {
  const u = r.params?.update || r.update || r;
  return u.sessionUpdate === 'user_message_chunk' ? 'user' : /^(agent_|tool_call)/.test(u.sessionUpdate || '') ? 'work' : null;
}
// One chat folder: summary.json, updates.jsonl, subagents/ (docs: xai-org/grok-build user guide, 17-sessions.md).
function session(dir, window, parentId = null, meta = {}) {
  const sum = readJson(path.join(dir, 'summary.json')), at = Math.max(...['updates.jsonl', 'summary.json'].map(f => stat(path.join(dir, f))?.mtimeMs || 0));
  if (!sum || Date.now() - at > window) return [];
  const id = path.basename(dir), busy = Date.now() - at < 15_000;
  const me = {
    id: parentId ? `${parentId}/${id}` : `grok:${id}`, parentId, name: clip(sum.generated_title || sum.session_summary || meta.description || 'New chat', 80),
    role: parentId ? meta.agent_type || meta.subagent_type || 'Employee' : 'Manager', folder: sum.info?.cwd || '', model: sum.current_model_id || '',
    line: plain(sum.last_turn_summary), status: busy ? 'working' : parentId ? 'done' : 'idle', startedAt: Date.parse(sum.created_at) || at, updatedAt: at,
    ...(!parentId && { turn: lastTurn(path.join(dir, 'updates.jsonl'), grokTurn) }),
  };
  const helpers = parentId ? [] : list(path.join(dir, 'subagents')).flatMap(f => {
    const m = readJson(path.join(dir, 'subagents', f, 'meta.json')) || readJson(path.join(dir, 'subagents', f)) || {};
    const child = m.child_session_id || m.session_id || path.basename(f, '.json');
    return session(path.join(path.dirname(dir), path.basename(child)), window, me.id, m);
  });
  return [me, ...helpers];
}

export default acpAdapter({
  id: 'grok', bin: 'grok', args: ['--no-auto-update', 'agent', 'stdio'], cli: 'Grok Build',
  install: 'Grok Build is not installed. Get it from x.ai/build, then come back.',
  login: 'Grok Build is not signed in. Run grok login in a terminal.',
  resume: id => ['--resume', id],
  forget: (bin, id) => run(bin, ['sessions', 'delete', id]).catch(() => { throw new Problem('Grok Build did not delete the chat. Delete it there with grok sessions delete.', 502); }),
  others: window => all(window),
  history: () => all(Infinity).filter(a => !a.parentId).map(a => ({ id: a.id.slice(5), folder: a.folder, name: a.name, updatedAt: a.updatedAt, model: a.model })),
});

function all(window) {
  const found = list(root()).flatMap(d => list(path.join(root(), d)).flatMap(id => session(path.join(root(), d, id), window)));
  const helpers = new Set(found.filter(a => a.parentId).map(a => a.id.split('/')[1]));
  return found.filter(a => a.parentId || !helpers.has(a.id.slice(5))); // a helper's chat sits beside its manager's
}
