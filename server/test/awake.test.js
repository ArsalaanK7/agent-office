// Keeping this Mac awake, with stand-ins for Amphetamine and osascript. The real Amphetamine is never asked.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { createAwake } from '../awake.js';
import { MINUTE, Problem } from '../lib.js';
import { amphetamine, SCRIPTS } from '../mac.js';
import { createSettings } from '../settings.js';
import { startOffice, tempDir, until } from '../pretend/helpers.js';

const dirs = [], temp = () => (dirs.push(tempDir()), dirs.at(-1));
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

// A Mac with an Amphetamine that behaves as its scripting dictionary says, and a clock that only the test moves.
function desk(mode = 'mac') {
  const t = { now: 1.8e12, mode, screen: false, session: null, up: 0, asked: [], caffeine: 0, installed: true, refuse: false, file: path.join(temp(), 'awake.json') };
  const mac = {
    caffeinate(screen) { t.lit = screen; t.caffeine++; const p = new EventEmitter(); p.kill = () => { t.caffeine--; p.emit('exit'); }; t.power = p; return p; },
    amphetamine: {
      missing: 'Not here.', installed: () => t.installed, since: async () => t.up,
      async ask(what, screen) {
        t.asked.push(what);
        if (t.refuse) throw new Problem('Not allowed.');
        t.up ||= t.now;
        if (!t.session) { if (what !== 'start') return 'none'; t.session = { by: 'us' }; t.sessionLit = screen; return 'started'; }
        if (t.session.timed) return 'other';
        if (what !== 'end') return 'ours';
        t.session = null;
        return 'ended';
      },
    },
  };
  t.open = () => { t.awake = createAwake({ file: t.file, mac, mode: () => t.mode, screen: () => t.screen, clock: () => t.now }); return t; };
  t.tick = async (minutes = 0) => { t.now += minutes * MINUTE; await t.awake.tick(); const { on, by, why } = t.awake.state(); return [on, by, why]; };
  return t.open();
}

test('macOS itself: for as long as it is on, with or without agents', async () => {
  const d = desk('off');
  assert.deepEqual([await d.tick(), d.caffeine], [[false, '', ''], 0]);
  d.mode = 'mac';
  assert.deepEqual([await d.tick(), d.caffeine], [[true, 'mac', ''], 1]);
  assert.deepEqual([await d.tick(30), d.caffeine], [[true, 'mac', ''], 1]);
  d.mode = 'off';
  assert.deepEqual([await d.tick(), d.caffeine], [[false, '', ''], 0]);
  d.mode = 'mac';
  await d.tick();
  d.caffeine--;
  d.power.emit('exit');
  await d.tick();
  assert.equal(d.caffeine, 1, 'started again when something ended it');
  await d.awake.close();
  assert.deepEqual([d.caffeine, d.asked], [0, []]);
});

test('Amphetamine: a session of ours, ended when another choice is made, and on quitting', async () => {
  const d = desk('amphetamine');
  for (const end of [() => { d.mode = 'off'; return d.tick(); }, () => d.awake.close()]) {
    Object.assign(d, { mode: 'amphetamine', now: d.now + MINUTE });
    assert.deepEqual(await d.tick(), [true, 'amphetamine', '']);
    assert.deepEqual([d.session, d.caffeine, fs.existsSync(d.file)], [{ by: 'us' }, 1, true]);
    await d.tick(5);
    await end();
    assert.deepEqual([d.session, fs.existsSync(d.file), d.awake.state().on], [null, false, false]);
  }
});

test('the screen: may turn off unless chosen, and a change applies at once', async () => {
  const d = desk('amphetamine');
  await d.tick();
  assert.deepEqual([d.sessionLit, d.lit], [false, false]);
  for (const screen of [true, false]) {
    d.screen = screen;
    await d.tick();
    assert.deepEqual([d.session, d.sessionLit, d.lit, d.caffeine], [{ by: 'us' }, screen, screen, 1]);
  }
});

test('a session of the user is never ended', async () => {
  // It is there first, and ends while this is still on.
  let d = desk('amphetamine');
  d.session = { by: 'user' };
  assert.deepEqual(await d.tick(), [true, 'amphetamine', '']);
  await d.awake.close();
  assert.deepEqual(d.session, { by: 'user' });
  d.open();
  await d.tick();
  d.session = null;
  await d.tick(1);
  assert.deepEqual(d.session, { by: 'us' }, 'then ours takes over');

  // It takes the place of ours.
  d.session = { by: 'user', timed: true };
  await d.tick(1);
  d.mode = 'off';
  await d.tick(1);
  assert.deepEqual([d.session, fs.existsSync(d.file)], [{ by: 'user', timed: true }, false]);

  // The user ends ours: it stays ended until this is turned off and on.
  d = desk('amphetamine');
  await d.tick();
  d.session = null;
  const [on, , why] = await d.tick(1);
  assert.deepEqual([on, d.session, d.caffeine], [false, null, 0]);
  assert.match(why, /ended in Amphetamine/);
  await d.tick(1);
  assert.equal(d.session, null);
  d.mode = 'off';
  await d.tick(1);
  d.mode = 'amphetamine';
  assert.deepEqual(await d.tick(), [true, 'amphetamine', '']);
  assert.deepEqual(d.session, { by: 'us' });
});

test('after a crash ours is ended, unless it can be told that it is another one', async () => {
  for (const [what, change, stays] of [
    ['ours', () => {}, false],
    ['one with an end', d => { d.session = { by: 'user', timed: true }; }, true],
    ['one in an Amphetamine that was opened since', d => { d.session = { by: 'user' }; d.up = d.now + 1; }, true],
    ['none', d => { d.session = null; }, false],
    ['none, and Amphetamine closed', d => { d.session = null; d.up = 0; }, false],
  ]) {
    const d = desk('amphetamine');
    await d.tick();
    change(d);
    d.now += MINUTE;
    d.open(); // the old one is simply gone
    d.asked.length = 0;
    d.mode = 'off';
    await d.tick();
    assert.deepEqual([!!d.session, fs.existsSync(d.file)], [stays, false], what);
    if (!d.up) assert.deepEqual(d.asked, [], 'asking would open it');
  }
  // It crashed while it was starting one, which opened Amphetamine.
  const d = desk('amphetamine');
  fs.writeFileSync(d.file, JSON.stringify({ at: d.now + MINUTE }));
  Object.assign(d, { session: { by: 'us' }, up: d.now + 2000, now: d.now + 5 * MINUTE });
  d.mode = 'off';
  await d.open().tick();
  assert.equal(d.session, null);
  // A damaged file is no session of ours.
  fs.writeFileSync(d.file, '{"at":');
  d.session = { by: 'user' };
  await d.open().tick();
  assert.deepEqual(d.session, { by: 'user' });
});

test('refused or missing: it says so, and macOS itself does it meanwhile', async () => {
  const d = desk('amphetamine');
  d.refuse = true;
  assert.deepEqual([await d.tick(), d.caffeine, fs.existsSync(d.file)], [[true, 'mac', 'Not allowed.'], 1, false]);
  await d.tick(0.5);
  assert.equal(d.asked.length, 1, 'asks again only after a minute');
  d.refuse = false;
  assert.deepEqual([await d.tick(0.5), d.caffeine], [[true, 'amphetamine', ''], 1]);
  d.refuse = true;
  await d.awake.chosen();
  assert.equal(d.awake.state().why, 'Not allowed.', 'known as soon as it is chosen');
  d.installed = false;
  assert.equal(d.awake.state().why, 'Not here.');
  d.mode = 'mac';
  assert.equal(d.awake.state().why, '');
});

test('osascript: a fixed script, the wish as its argument, and plain words when macOS says no', async () => {
  const bin = path.join(temp(), 'osascript'), script = text => fs.writeFileSync(bin, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
  const here = { ...amphetamine, installed: () => true };
  script(`printf '%s\\n' "$@" > '${bin}.args'; echo started`);
  assert.equal(await here.ask('start', false, bin), 'started');
  assert.deepEqual(fs.readFileSync(`${bin}.args`, 'utf8').trimEnd().split('\n'), [...SCRIPTS.Amphetamine.flatMap(l => ['-e', l]), 'start', 'dark']);
  script('echo "execution error: Not authorized to send Apple events to Amphetamine. (-1743)" >&2; exit 1');
  await assert.rejects(here.ask('look', false, bin), /Privacy & Security, Automation/);
  script('exit 1');
  await assert.rejects(here.ask('look', false, bin), /did not answer/);
  await assert.rejects({ ...amphetamine, installed: () => false }.ask('look', false, bin), /not on this Mac/);
});

test('the setting, and that caffeinate cannot outlive the engine, not even a killed one', async () => {
  const dir = temp(), s = createSettings(dir);
  assert.equal(s.values.awake, 'off');
  s.set({ awake: 'mac' }, []);
  assert.equal(createSettings(dir).values.awake, 'mac');
  assert.throws(() => s.set({ awake: 'yes' }, []), /from the list/);

  const engine = spawn(process.execPath, ['--input-type=module', '-e', `import { caffeinate } from ${JSON.stringify(path.join(import.meta.dirname, '../mac.js'))}; console.log(caffeinate().pid); setInterval(() => {}, 1000);`]);
  const pid = await new Promise(ok => engine.stdout.once('data', d => ok(Number(d))));
  const command = () => { try { return execFileSync('/bin/ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).trim(); } catch { return ''; } };
  await until('caffeinate', () => command() === `/usr/bin/caffeinate -i -w ${engine.pid}`);
  engine.kill('SIGKILL');
  await until('caffeinate to end', () => !command());
});

test('the whole server: awake as soon as it is turned on, and says so', async () => {
  const home = temp(), bin = path.join(home, 'bin');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'opencode'), `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' opencode "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'shell'), `#!/bin/sh\nprintf '<path>${bin}:/usr/bin:/bin</path>'\n`, { mode: 0o755 });
  const office = await startOffice({ HOME: home, SHELL: path.join(bin, 'shell'), PATH: '/usr/bin:/bin', FAKE_MODELS: 'ollama/llama3' });
  const drinks = () => { try { return execFileSync('/usr/bin/pgrep', ['-f', `caffeinate -i -w ${office.proc.pid}$`], { encoding: 'utf8' }).trim(); } catch { return ''; } };
  try {
    await until('the tools', async () => (await office.state()).harnesses.length === 6);
    assert.deepEqual([(await office.state()).awake.on, drinks()], [false, '']);
    await office.post('/settings', { awake: 'mac' });
    await until('it to stay awake', async () => (await office.state()).awake.by === 'mac' && drinks());
    await office.post('/settings', { awake: 'off' });
    await until('it to let go', async () => !(await office.state()).awake.on && !drinks());
  } finally { await office.stop(); }
});
