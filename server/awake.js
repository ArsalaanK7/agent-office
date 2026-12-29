// Keeps this Mac from going to sleep while an agent is at work: with macOS's own caffeinate, or through the Amphetamine app.
import fs from 'node:fs';
import { MINUTE, Problem, readJson, writePrivate } from './lib.js';

const ENDED = 'The session was ended in Amphetamine, so this Mac may sleep. The next time agents start to work, Agent Office starts a new one.';

export function createAwake({ file, mac, mode, clock = Date.now }) {
  let last = -Infinity, power = null, was = false, sure = false, left = false, next = 0, why = '', going = null, closed = false;
  // Our session in Amphetamine, { at }: when it was started. On disk too, so that one a crash left on is known again.
  let held = readJson(file);
  if (!(held?.at > 0)) held = null;
  const hold = at => { held = at ? { at } : null; if (at) writePrivate(file, JSON.stringify(held)); else fs.rmSync(file, { force: true }); };

  const want = () => !closed && mode() !== 'off' && clock() - last < MINUTE;
  // caffeinate does it until Amphetamine is known to.
  const by = () => (!want() ? '' : mode() === 'mac' || !sure ? 'mac' : left ? '' : 'amphetamine');
  function plug() {
    if ((by() === 'mac') === !!power) return;
    if (power) { power.kill(); power = null; return; }
    const p = power = mac.caffeinate();
    for (const e of ['error', 'exit']) p.on(e, () => { if (power === p) power = null; }); // the next look starts it again
  }
  const trouble = e => { if (!(e instanceof Problem)) console.error(e); return e instanceof Problem ? e.message : 'Amphetamine could not be used. macOS itself keeps this Mac awake for now.'; };

  // Once a minute, and at once when that is no longer what is wanted. Amphetamine gives sessions no name, so ours is known by
  // when it began and by what it is like. Another Amphetamine than the one ours was started in cannot have it.
  // shortcut: a session of the user's that took the place of ours and is just like it is taken for ours, until Amphetamine can tell them apart.
  async function look() {
    const on = want() && mode() === 'amphetamine';
    if (on !== was) { was = on; next = 0; }
    if (!on) left = sure = false;
    if (!(on || held) || clock() < next) return;
    next = clock() + MINUTE;
    try {
      if (held) {
        const up = await mac.amphetamine.since(), found = !up ? 'none' : up > held.at ? 'other' : await mac.amphetamine.ask(on ? 'look' : 'end');
        if (found !== 'ours') hold(0);
        left = on && found === 'none'; // whoever ended it wants this Mac to sleep
      }
      if (on && !held && !left) {
        hold(clock() + MINUTE); // before it starts, in case of a crash. The app itself may open only now.
        let did;
        try { did = await mac.amphetamine.ask('start'); } finally { hold(did === 'started' && clock()); }
      }
      sure = on;
      why = '';
    } catch (e) { sure = false; why = trouble(e); }
  }
  return {
    state() {
      const amphetamine = mac.amphetamine.installed();
      return { on: !!by(), by: by(), why: mode() !== 'amphetamine' ? '' : !amphetamine ? mac.amphetamine.missing : why || (left ? ENDED : ''), amphetamine };
    },
    tick(atWork) {
      if (atWork) last = clock();
      plug();
      return going ||= look().finally(() => { going = null; plug(); });
    },
    // macOS asks its question now, while the user is here to answer it, and not at night.
    async chosen() { try { await mac.amphetamine.ask('look'); why = ''; } catch (e) { why = trouble(e); } next = 0; },
    async close() {
      closed = true;
      plug();
      await going;
      next = 0;
      await look();
    },
  };
}
