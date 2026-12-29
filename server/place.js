// Who sits where (SPEC section 4), in one pure function. The page only draws what this says.
import { LEAVE, MINUTE } from './lib.js';

const atWork = a => ['working', 'thinking', 'question', 'input', 'alert'].includes(a.status);
const finished = a => a.status === 'done' || a.status === 'idle';
export const running = r => ['reviewing', 'fixing', 'paused'].includes(r.status);

// Returns the agents still in the scene, each with `place` and `table`. A finished manager stays at its desk for `breakMinutes`, then rests for `restMinutes` (0: never leaves).
export function seat(agents, { now = Date.now(), breakMinutes = 15, restMinutes = 60, reviews = [], sent = {} } = {}) {
  const seats = new Map(); // id -> table, for the meeting room
  for (const r of reviews.filter(running)) for (const id of [r.developerId, r.reviewerId]) seats.set(id, r.id);
  for (const m of agents.filter(a => !a.parentId)) {
    const others = agents.filter(e => e.parentId === m.id && atWork(e) && e.provider !== m.provider);
    if (!others.length) continue;
    const table = seats.get(m.id) || m.id;
    for (const a of [m, ...others]) seats.set(a.id, table);
  }
  const busyCrew = new Set(agents.filter(a => a.parentId && atWork(a)).map(a => a.parentId));
  const tooOld = a => restMinutes > 0 && now - a.updatedAt > (breakMinutes + restMinutes) * MINUTE;
  const out = agents.flatMap(a => {
    const table = seats.get(a.id) || null, at = place => [{ ...a, place, table }];
    if (table) return at('meeting');
    if (a.parentId) return (finished(a) || a.status === 'error') && now - a.updatedAt > LEAVE ? [] : at('desk');
    if (busyCrew.has(a.id) || !(finished(a) || a.status === 'error')) return at('desk');
    if (tooOld(a)) return [];
    // `sent`: the user moved it there. New activity is newer than that, so it goes back to its desk.
    return at(sent[a.id] >= a.updatedAt || finished(a) && now - a.updatedAt >= breakMinutes * MINUTE ? 'break' : 'desk');
  });
  const here = new Set(out.map(a => a.id));
  return out.filter(a => !a.parentId || here.has(a.parentId));
}
