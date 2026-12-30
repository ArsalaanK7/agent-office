// Tasks that start later: the clock, the file, and the whole server with pretend tools.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { createLater, nextAfter } from '../later.js';
import { Problem } from '../lib.js';
import { sleep, startOffice, tempDir, until } from '../pretend/helpers.js';

process.env.TZ = 'Europe/Berlin';
const dirs = [], temp = () => (dirs.push(tempDir()), dirs.at(-1));
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const time = text => new Date(text).getTime(), local = ms => new Date(ms).toString().slice(0, 21);

// One office after another on the same file, with a clock that only the test moves.
function desk(now, file = path.join(temp(), 'later.json')) {
  const t = { now: time(now), file, started: [], start: async x => { t.started.push(x.task); return { id: 'claude:1' }; } };
  t.open = () => { t.later = createLater({ file, clock: () => t.now, changed() {}, start: x => t.start(x), check: ({ task, folder, name = '', permission = 'auto' }) => {
    if (!task) throw new Problem('Type what the agent should do.');
    return { task, folder, given: name, permission, provider: 'anthropic', model: 'opus', option: { harness: 'claude', account: '' } };
  } }); return t; };
  t.at = async text => { t.now = time(text); await t.later.tick(); };
  return t.open();
}

test('one that was missed while everything was closed starts once, also when several repeats were missed', async () => {
  const d = desk('2026-03-02T08:00');
  d.later.add({ task: 'once', folder: null, at: time('2026-03-02T09:00') });
  d.later.add({ task: 'daily', folder: null, at: time('2026-03-02T09:00'), every: 'day' });
  assert.equal(fs.statSync(d.file).mode & 0o777, 0o600);
  await d.at('2026-03-02T08:59');
  assert.deepEqual(d.started, []);
  d.open();
  await d.at('2026-03-06T12:00');
  await d.later.tick();
  assert.deepEqual(d.started, ['once', 'daily']);
  assert.deepEqual(d.later.list().map(x => [x.task, local(x.at), x.error]), [['daily', 'Sat Mar 07 2026 09:00', '']]);
});

test('repeats: weekdays over a weekend, weeks, and the same clock time when the clocks change', () => {
  const next = (first, every, now) => local(nextAfter(time(first), every, time(now)));
  assert.equal(next('2026-03-05T09:00', 'weekdays', '2026-03-05T09:00'), 'Fri Mar 06 2026 09:00');
  assert.equal(next('2026-03-05T09:00', 'weekdays', '2026-03-06T09:00'), 'Mon Mar 09 2026 09:00');
  assert.equal(next('2026-03-05T09:00', 'week', '2026-03-19T10:00'), 'Thu Mar 26 2026 09:00');
  // Berlin goes to summer time on 29 March 2026 and back on 25 October.
  assert.equal(next('2026-03-28T09:00', 'day', '2026-03-28T09:00'), 'Sun Mar 29 2026 09:00');
  assert.equal(nextAfter(time('2026-03-28T09:00'), 'day', time('2026-03-28T09:00')) - time('2026-03-28T09:00'), 23 * 3600_000);
  assert.equal(next('2026-10-24T09:00', 'day', '2026-10-24T09:00'), 'Sun Oct 25 2026 09:00');
  // There is no 2:30 on the 29th. It starts at 3:30 then, and at 2:30 again the day after.
  assert.equal(next('2026-03-28T02:30', 'day', '2026-03-28T02:30'), 'Sun Mar 29 2026 03:30');
  assert.equal(next('2026-03-28T02:30', 'day', '2026-03-29T03:30'), 'Mon Mar 30 2026 02:30');
});

test('a crash between writing it down and starting it never starts it twice', async () => {
  const d = desk('2026-03-02T08:00');
  for (const every of ['', 'day']) d.later.add({ task: every || 'once', folder: null, at: time('2026-03-02T09:00'), every });
  const seen = [];
  d.start = x => { seen.push([x.task, JSON.parse(fs.readFileSync(d.file, 'utf8')).find(y => y.id === x.id).starting]); return new Promise(() => {}); };
  d.now = time('2026-03-02T09:00');
  d.later.tick();
  d.later.now(d.later.list().find(x => x.every).id);
  assert.deepEqual(seen, [['once', true], ['day', true]], 'on disk before it starts');
  assert.throws(() => d.later.now(d.later.list()[0].id), /right now/);
  d.start = async x => { d.started.push(x.task); return { id: 'claude:1' }; };
  d.open();
  await d.later.tick();
  assert.deepEqual(d.started, []);
  assert.deepEqual(d.later.list().map(x => [x.task, local(x.at), /closed while it was starting/.test(x.error)]), [['once', 'Mon Mar 02 2026 09:00', true], ['day', 'Tue Mar 03 2026 09:00', true]]);
  await d.at('2026-03-03T09:00');
  assert.deepEqual(d.started, ['day']);
});

test('one that failed says why: a single one waits for the user, a repeating one keeps its next time', async () => {
  const d = desk('2026-03-02T08:00'), works = d.start;
  const { id } = d.later.add({ task: 'once', folder: '/gone', at: time('2026-03-02T09:00') });
  d.later.add({ task: 'daily', folder: '/gone', at: time('2026-03-02T09:00'), every: 'day' });
  let tries = 0;
  d.start = async () => { tries++; throw new Problem('That folder does not exist.'); };
  await d.at('2026-03-02T09:00');
  d.open();
  await d.at('2026-03-02T10:00');
  assert.equal(tries, 2);
  assert.deepEqual(d.later.list().map(x => [x.task, local(x.at), x.error]), [['once', 'Mon Mar 02 2026 09:00', 'That folder does not exist.'], ['daily', 'Tue Mar 03 2026 09:00', 'That folder does not exist.']]);
  assert.deepEqual(await d.later.now(id), { id: '', error: 'That folder does not exist.' });
  d.start = works;
  assert.deepEqual(await d.later.now(id), { id: 'claude:1', error: '' });
  await d.at('2026-03-03T09:00');
  assert.deepEqual([d.started, d.later.list().map(x => [x.task, x.error])], [['once', 'daily'], [['daily', '']]]);
  d.later.remove(d.later.list()[0].id);
  assert.throws(() => d.later.remove(id), /not scheduled any more/);
  assert.deepEqual(d.later.list(), []);
});

test('what cannot be scheduled is refused at once', () => {
  const d = desk('2026-03-02T08:00'), ok = { task: 'x', folder: null, at: time('2026-03-02T09:00') };
  for (const [bad, why] of [[{ at: d.now }, /has passed/], [{ at: 0 }, /has passed/], [{ at: '2026-03-02T09:00' }, /has passed/], [{ at: undefined }, /has passed/], [{ at: Infinity }, /within a year/], [{ at: time('2027-03-05T09:00') }, /within a year/], [{ every: 'hour' }, /how often/], [{ task: '' }, /what the agent should do/]]) assert.throws(() => d.later.add({ ...ok, ...bad }), why, JSON.stringify(bad));
  assert.deepEqual(d.later.list(), []);
  for (let i = 0; i < 50; i++) d.later.add(ok);
  assert.throws(() => d.later.add(ok), /50 tasks/);
});

test('editing replaces a scheduled task, keeps its id, and refuses what scheduling would', async () => {
  const d = desk('2026-03-02T08:00'), ok = { task: 'old', folder: null, at: time('2026-03-02T09:00'), every: 'day' };
  const { id } = d.later.add(ok);
  await d.at('2026-03-02T09:00');
  const { at, first } = d.later.get(id);
  d.later.edit(id, { ...ok, task: 'x'.repeat(400), at });
  assert.deepEqual([d.later.get(id).task.length, d.later.get(id).first], [400, first]);
  assert.throws(() => d.later.edit(id, { ...ok, task: '', at }), /what the agent should do/);
  assert.throws(() => d.later.edit(id, ok), /has passed/);
  d.later.edit(id, { ...ok, task: 'new', at: time('2026-03-04T10:00'), every: '' });
  assert.deepEqual(d.open().later.list().map(x => [x.id, x.task, local(x.at), x.every]), [[id, 'new', 'Wed Mar 04 2026 10:00', '']]);
  d.start = () => new Promise(() => {});
  d.later.now(id);
  assert.throws(() => d.later.edit(id, ok), /right now/);
  assert.throws(() => d.later.edit('gone', ok), /not scheduled any more/);
});

test('a damaged file stops nothing and is kept', async () => {
  const good = { id: 'a', task: 'good', folder: null, first: time('2026-03-02T09:00'), at: time('2026-03-02T09:00'), every: '', error: '' };
  for (const [text, kept] of [['{"half', []], ['null', []], ['{}', []], [JSON.stringify([null, 5, { id: 'x' }, { ...good, at: 'x' }, { ...good, first: 1e300, every: 'day' }, { ...good, every: 'hour' }, good]), ['good']]]) {
    const file = path.join(temp(), 'later.json');
    fs.writeFileSync(file, text);
    const d = desk('2026-03-02T08:00', file);
    assert.deepEqual(d.later.list().map(x => x.task), kept, text);
    if (!kept.length) assert.equal(fs.readFileSync(`${file}.damaged`, 'utf8'), text);
    await d.at('2026-03-02T09:00');
    assert.deepEqual(d.started, kept);
  }
});

test('the whole server: refused at once, missed while closed, started once, and only by the clock or the user', async () => {
  const home = temp(), bin = path.join(home, 'bin'), work = path.join(home, 'work'), calls = path.join(home, 'calls');
  fs.mkdirSync(bin);
  fs.mkdirSync(work);
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' claude "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'shell'), `#!/bin/sh\nprintf '<path>${bin}:/usr/bin:/bin</path>'\n`, { mode: 0o755 });
  const office = await startOffice({ HOME: home, SHELL: path.join(bin, 'shell'), PATH: '/usr/bin:/bin', FAKE_CALLS: calls });
  const asked = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '').split('\n').filter(l => / model/.test(l)).length;
  try {
    await until('the tools', async () => (await office.state()).harnesses.length === 6);
    const later = { provider: 'anthropic', harness: 'claude', account: '', model: 'opus', folder: work, task: 'Look at it', name: 'Night work', permission: 'ask', at: Date.now() + 3600_000 };
    for (const [bad, status, why] of [[{ at: 5 }, 400, /has passed/], [{ folder: '/nowhere' }, 400, /folder does not exist/], [{ model: 'nope' }, 400, /model is not available/], [{ provider: 'openai', harness: 'codex', model: '' }, 409, /./], [{ task: ' ' }, 400, /what the agent should do/], [{ permission: 'all' }, 400, /Ask me or Auto/]]) {
      const r = await office.call('POST', '/api/later', { ...later, ...bad });
      assert.equal(r.status, status, r.text);
      assert.match(r.json.error, why);
    }
    const { id } = await office.post('/later', later);
    assert.deepEqual((await office.state()).later, [{ id, task: 'Look at it', name: 'Night work', folder: work, provider: 'anthropic', harness: 'claude', model: 'opus', permission: 'ask', at: later.at, every: '', error: '', starting: false }]);
    await office.post(`/later/${id}/edit`, { ...later, name: 'Night work' });
    assert.equal((await office.call('GET', `/api/later/${id}`)).json.task, 'Look at it');
    const other = await office.post('/later', { ...later, every: 'day', name: 'Again' }), gone = await office.post('/later', later);
    await office.post(`/later/${gone.id}/remove`);
    await sleep(2500); // the clock looks every second
    assert.deepEqual([(await office.state()).later.length, asked()], [2, 0], 'scheduling, listing, removing and waiting call no model');
    const now = await office.post(`/later/${other.id}/now`);
    assert.equal((await office.when(now.id, 'its answer', x => /^Hello/.test(x.line))).name, 'Again');
    assert.deepEqual((await office.state()).later.map(x => x.at), [later.at, later.at], 'a repeating one keeps its time');
    await office.post(`/later/${other.id}/remove`);
    assert.equal((await office.call('POST', `/api/later/${other.id}/now`)).status, 404);
    assert.equal(asked(), 1);

    // Its time comes while Agent Office is closed. Tools are only known a moment after it opens.
    const file = path.join(office.home, 'later.json');
    office.proc.once('exit', () => fs.writeFileSync(file, JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8')).map(x => ({ ...x, first: Date.now() - 1000, at: Date.now() - 1000 })))));
    await office.restart();
    const a = await until('it to start', async () => { const s = await office.state(); return !s.later.length && s.agents.find(x => x.name === 'Night work'); });
    assert.deepEqual([a.permission, a.folder], ['ask', work]);
    await sleep(2500);
    assert.equal(asked(), 2);
  } finally { await office.stop(); }
});
