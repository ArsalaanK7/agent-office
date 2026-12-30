// Tasks that start later. The user schedules each one; when its time comes the engine starts it exactly as the form would have.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { clip, Problem, readJson, stat, writePrivate } from './lib.js';

const EVERY = ['', 'day', 'weekdays', 'week'], MOST = 50, YEAR = 366 * 86_400_000;
const CUT = 'Agent Office closed while it was starting this. See if the agent is here. If not, press Start now.';
const isTime = v => v > 1e12 && v < 1e13; // milliseconds, from 2001 to 2286
const fits = x => typeof x?.id === 'string' && typeof x.task === 'string' && isTime(x.first) && isTime(x.at) && EVERY.includes(x.every);

// The next time after `now`, counted from the very first one in calendar days, so that 9:00 stays 9:00 when the clocks change.
// shortcut: 9:00 in the time zone Agent Office was opened in, ask macOS for the zone each time if people travel with it open.
export function nextAfter(first, every, now) {
  const step = every === 'week' ? 7 : 1;
  for (let days = step; ; days += step) {
    const d = new Date(first);
    d.setDate(d.getDate() + days);
    if (d > now && !(every === 'weekdays' && [0, 6].includes(d.getDay()))) return d.getTime();
  }
}

// `check(body)` refuses what `start(body)` would refuse, without starting anything.
export function createLater({ file, check, start, changed, clock = Date.now }) {
  let list = readJson(file), going = false;
  if (!Array.isArray(list)) {
    if (stat(file)) fs.renameSync(file, `${file}.damaged`);
    list = [];
  }
  // Taken, but nobody knows how far it got: it says so and waits for the user.
  list = list.filter(fits).map(x => (x.starting ? { ...x, starting: false, error: CUT } : x));
  const save = () => { writePrivate(file, JSON.stringify(list)); changed(); };
  const due = x => x.at <= clock() && !x.starting && (x.every || !x.error);
  const one = id => {
    const x = list.find(y => y.id === id);
    if (!x) throw new Problem('That task is not scheduled any more.', 404);
    return x;
  };

  async function begin(x) {
    let id = '';
    Object.assign(x, { starting: true, error: '' }, x.every && x.at <= clock() && { at: nextAfter(x.first, x.every, clock()) });
    try {
      save(); // on disk before anything starts, so that a crash in between never starts it twice
      ({ id } = await start(x));
      if (!x.every) list = list.filter(y => y !== x);
    } catch (e) {
      if (!(e instanceof Problem)) console.error(e);
      x.error = e instanceof Problem ? e.message : 'It did not start. Press Start now to try again.';
    }
    x.starting = false;
    save();
    return { id, error: x.error };
  }

  // The record for what the form sent.
  function made({ at, every = '', ...body }) {
    if (typeof at !== 'number' || !(at > clock())) throw new Problem('That time has passed. Pick a later one.');
    if (at > clock() + YEAR) throw new Problem('Pick a time within a year from now.');
    if (!EVERY.includes(every)) throw new Problem('Pick how often it repeats from the list.');
    const { option, given, ...way } = check(body);
    return { ...way, harness: option.harness, account: option.account, name: given, first: at, at, every, error: '' };
  }
  const idle = id => {
    const x = one(id);
    if (x.starting) throw new Problem('It is starting right now.', 409);
    return x;
  };

  return {
    // All of one, for the form that edits it. `list` cuts the task short.
    get: id => ({ ...one(id) }),
    list: () => list.toSorted((a, b) => a.at - b.at).map(({ id, task, name, folder, provider, harness, model, permission, at, every, error, starting }) => (
      { id, task: clip(task, 300), name, folder, provider, harness, model, permission, at, every, error, starting: !!starting })),
    add(body) {
      if (list.length >= MOST) throw new Problem(`${MOST} tasks are scheduled already. Remove one first.`, 409);
      const id = randomBytes(6).toString('hex');
      list = [...list, { id, ...made(body) }];
      save();
      return { id };
    },
    edit(id, body) {
      const x = idle(id), y = { id, ...made(body) };
      if (y.at === x.at && y.every === x.every) y.first = x.first; // a repeating one stays counted from where it was
      list = list.map(z => (z === x ? y : z));
      save();
      return { id };
    },
    remove(id) {
      const x = one(id);
      list = list.filter(y => y !== x);
      save();
      return { ok: true };
    },
    // An extra start of a repeating one, which keeps its times. What went wrong is in `error`, and on the task itself.
    now(id) {
      return begin(idle(id));
    },
    // One after the other, so that each is told who else works in its folder.
    async tick() {
      if (going) return;
      going = true;
      try { for (const x of list.filter(due)) if (list.includes(x) && due(x)) await begin(x); } catch (e) { console.error(e); } finally { going = false; }
    },
  };
}
