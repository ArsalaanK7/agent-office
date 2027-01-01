// Keeps this Mac, and if wanted its screen, awake for as long as that is on: with macOS's own caffeinate, or through the Amphetamine app.
import fs from 'node:fs';
import { MINUTE, Problem, readJson, writePrivate } from './lib.js';

const ENDED = 'The session was ended in Amphetamine, so this Mac may sleep. Turn it off and on again for a new one.';

export function createAwake({ file, mac, mode, screen = () => false, clock = Date.now }) {
  let power = null, was = false, lit = false, sure = false, left = false, next = 0, why = '', going = null, closed = false;
  // Our session in Amphetamine, { at, screen }: when it was started, and whether it keeps the screen on. On disk too, so that one a crash left on is known again.
  let held = readJson(file);
  if (!(held?.at > 0)) held = null;
  const hold = (at, lit) => { held = at ? { at, screen: lit } : null; if (at) writePrivate(file, JSON.stringify(held)); else fs.rmSync(file, { force: true }); };

  const want = () => !closed && mode() !== 'off';
  // Who does it, as told to the user: macOS until Amphetamine is known to.
  const by = () => (!want() ? '' : mode() === 'mac' || !sure ? 'mac' : left ? '' : 'amphetamine');
  function plug() {
    // Also beside Amphetamine: a session of the user's there may let the screen turn off.
    if (power && (!by() || lit !== screen())) { power.kill(); power = null; }
    if (!by() || power) return;
    const p = power = mac.caffeinate(lit = screen());
    for (const e of ['error', 'exit']) p.on(e, () => { if (power === p) power = null; }); // the next look starts it again
  }
  const trouble = e => { if (!(e instanceof Problem)) console.error(e); return e instanceof Problem ? e.message : 'Amphetamine could not be used. macOS itself keeps this Mac awake for now.'; };

  // Once a minute, and at once when that is no longer what is wanted. Amphetamine gives sessions no name, so ours is known by
  // when it began and by what it is like. Another Amphetamine than the one ours was started in cannot have it.
  // shortcut: a session of the user's that took the place of ours and is just like it is taken for ours, until Amphetamine can tell them apart.
  async function look() {
    const on = want() && mode() === 'amphetamine';
    if (on !== was || (held && !!held.screen !== screen())) { was = on; next = 0; }
    if (!on) left = sure = false;
    if (!(on || held) || clock() < next) return;
    next = clock() + MINUTE;
    try {
      if (held) {
        const up = await mac.amphetamine.since(), found = !up ? 'none' : up > held.at ? 'other' : await mac.amphetamine.ask(on && !!held.screen === screen() ? 'look' : 'end', !!held.screen);
        if (found !== 'ours') hold(0); // also one ended just now, to start it again with the other screen choice
        left = on && found === 'none'; // whoever ended it wants this Mac to sleep
      }
      if (on && !held && !left) {
        const lit = screen();
        hold(clock() + MINUTE, lit); // before it starts, in case of a crash. The app itself may open only now.
        let did;
        try { did = await mac.amphetamine.ask('start', lit); } finally { hold(did === 'started' && clock(), lit); }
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
    tick() {
      plug();
      return going ||= look().finally(() => { going = null; plug(); });
    },
    // macOS asks its question now, while the user is here to answer it, and not at night.
    async chosen() { try { await mac.amphetamine.ask('look', screen()); why = ''; } catch (e) { why = trouble(e); } next = 0; },
    async close() {
      closed = true;
      plug();
      await going;
      next = 0;
      await look();
    },
  };
}
