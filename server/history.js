// Every chat on this Mac, from what the tools keep themselves.
import { pause } from './lib.js';

export function createHistory(adapters, index) {
  let rows = [], at = 0, busy = null;
  async function read() {
    const all = [];
    for (const a of Object.values(adapters)) {
      // One broken tool never hides the others.
      try { for (const x of await a.history?.() || []) all.push({ ...x, harness: a.id, id: `${a.id}:${x.id}` }); } catch (e) { if (process.env.AGENT_OFFICE_DEBUG) console.error(a.id, e); }
      await pause();
    }
    index.save();
    rows = all;
    at = Date.now();
  }
  return async () => {
    if (Date.now() - at > 5000) await (busy ||= read().finally(() => { busy = null; }));
    return rows;
  };
}

export const after = (a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
// Newest first, 50 at a time. `before` is where the last page ended.
export function pageOf(rows, before, size = 50) {
  const sorted = [...rows].sort(after);
  const [updatedAt, ...id] = String(before || '').split(' ');
  const from = before ? sorted.findIndex(r => after(r, { updatedAt: +updatedAt, id: id.join(' ') }) > 0) : 0;
  const items = from < 0 ? [] : sorted.slice(from, from + size), last = items.at(-1);
  return { items, before: last && from + size < sorted.length ? `${last.updatedAt} ${last.id}` : null };
}
