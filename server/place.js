// Who sits where (SPEC section 4), in one pure function. The page only draws what this says.
import { GONE, LEAVE, MINUTE } from './lib.js';

export const atWork = a => ['working', 'thinking', 'question', 'input', 'alert'].includes(a.status);
// Whether the program of an agent started here can be closed: a manager's goes when it goes to the break room, by itself or sent there.
export const letGo = (rec, sentAt, { sleepMinutes, breakMinutes }, now = Date.now()) => !rec.busy && !rec.pending.length && !rec.waiting
  && ((!rec.parent && sentAt >= rec.updatedAt) || now - rec.updatedAt > (rec.parent ? LEAVE : (sleepMinutes + breakMinutes) * MINUTE));
const finished = a => a.status === 'done' || a.status === 'idle';
// A manager that uses an MCP server is shown with a helper in the hard hat beside it, and keeps its own clothes. The helper
// is only a picture of that work: it takes no messages, has its manager's chat, and leaves with the turn.
const NOTHING = { steer: false, queue: false, send: false, answer: false, stop: false, open: false, permission: false, rename: false, readOnly: false };
export const withHats = agents => agents.flatMap(a => {
  if (a.parentId || !a.mcp) return [a];
  const own = { ...a, mcp: '' };
  if (!atWork(a)) return [own];
  return [own, { ...own, id: `${a.id}/mcp`, hat: true, parentId: a.id, mcp: a.mcp, role: a.mcp, name: a.mcp, status: ['working', 'thinking'].includes(a.status) ? 'working' : 'idle',
    line: '', said: '', ask: null, limit: null, owned: false, closed: false, permission: null, used: null, can: NOTHING, why: `This is ${a.mcp}, an MCP server its manager is using.` }];
});

// Who works in the very same copy of a repository at the same time: id -> the others. A reviewer changes nothing, so it does not count.
export function sharing(agents, rootOf, reviews = []) {
  const reading = new Set(reviews.filter(r => running(r)).map(r => r.reviewerId)), copies = new Map();
  for (const a of agents) {
    const root = !a.parentId && atWork(a) && a.role === 'Manager' && !reading.has(a.id) && rootOf(a.where);
    if (root) copies.set(root, [...(copies.get(root) || []), a.id]);
  }
  return new Map([...copies.values()].filter(ids => ids.length > 1).flatMap(ids => ids.map(id => [id, ids.filter(x => x !== id)])));
}

export const running = r => ['reviewing', 'fixing', 'paused'].includes(r.status);

// Returns the agents still in the scene, each with `place` and `table`. A finished manager falls asleep after `sleepMinutes`, sleeps at its desk for `breakMinutes`, then rests for `restMinutes` (0: never leaves).
export function seat(agents, { now = Date.now(), sleepMinutes = 1, breakMinutes = 15, restMinutes = 60, reviews = [], sent = {}, pinned = {}, held = {} } = {}) {
  const seats = new Map(); // id -> table, for the meeting room
  // Everybody stays a little after a meeting is over, so that the room does not come and go with every short errand.
  const recent = at => now - at <= LEAVE, sentAway = a => !pinned[a.id] && !a.pr && sent[a.id] >= a.updatedAt;
  const over = reviews.filter(r => !running(r) && recent(r.steps?.at(-1)?.at ?? 0));
  for (const r of [...over, ...reviews.filter(running)]) for (const id of [r.developerId, r.reviewerId]) seats.set(id, r.id);
  for (const a of agents) if (over.some(r => r.id === seats.get(a.id)) && sentAway(a)) seats.delete(a.id);
  // Chats that message each other sit at one table, for as long as any meeting lingers.
  const managers = agents.filter(a => !a.parentId);
  for (const m of managers) for (const { to, at } of m.talks || []) {
    const other = recent(at) && managers.find(a => a !== m && (a.peer || a.name) === to);
    if (!other || sentAway(m) || sentAway(other)) continue;
    const table = seats.get(m.id) || seats.get(other.id) || m.id, old = seats.get(other.id);
    for (const [id, t] of seats) if (t === old) seats.set(id, table);
    seats.set(m.id, table).set(other.id, table);
  }
  for (const m of managers) {
    const others = agents.filter(e => e.parentId === m.id && (atWork(e) || now - e.updatedAt <= (e.status === 'error' ? LEAVE : GONE) && !sentAway(m)) && e.provider !== m.provider);
    if (!others.length) continue;
    const table = over.some(r => r.id === seats.get(m.id)) ? m.id : seats.get(m.id) || m.id; // a new meeting is not the review that just ended
    for (const a of [m, ...others]) seats.set(a.id, table);
  }
  const busyCrew = new Set(agents.filter(a => a.parentId && atWork(a)).map(a => a.parentId));
  const tooOld = a => restMinutes > 0 && now - a.updatedAt > (sleepMinutes + breakMinutes + restMinutes) * MINUTE;
  const out = agents.flatMap(a => {
    const table = seats.get(a.id) || seats.get(a.parentId) || null, at = place => [{ ...a, place, table, pinned: pinned[a.id] || '' }];
    const left = a.parentId && (finished(a) || a.status === 'error') && now - a.updatedAt > (finished(a) ? GONE : LEAVE);
    if (table) return left && !seats.has(a.id) ? [] : at('meeting');
    if (a.parentId) return left ? [] : at('desk');
    if (busyCrew.has(a.id) || !(finished(a) || a.status === 'error')) return at('desk');
    // Pinned: it stays where the user put it, and never leaves. `held`: just unpinned, it stays there for a minute before the rules below apply again.
    // While at work it is at its desk whichever it is.
    if (pinned[a.id] || held[a.id]) return at(pinned[a.id] || held[a.id]);
    if (a.pr) return at('desk'); // its pull request is open: it waits at its desk until that is merged or closed
    if (tooOld(a)) return [];
    // `sent`: the user moved it there. New activity is newer than that, so it goes back to its desk.
    return at(sentAway(a) || finished(a) && now - a.updatedAt >= (sleepMinutes + breakMinutes) * MINUTE ? 'break' : 'desk');
  });
  const here = new Map(out.map(a => [a.id, a.place]));
  return out.filter(a => !a.parentId || here.has(a.parentId) && here.get(a.parentId) !== 'break'); // a finished helper does not stay behind
}
