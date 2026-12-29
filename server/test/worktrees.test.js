// The worktrees of a repository and taking one away: every refusal, what goes to the Trash, and what git remembers afterwards.
// Repositories in temp folders only, and a folder that stands in for the Trash.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { createDevRoom } from '../devroom.js';
import * as git from '../git.js';
import { tempDir } from '../pretend/helpers.js';

const dirs = [];
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const run = (folder, ...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'protocol.file.allow=always', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const commit = (folder, name) => { put(path.join(folder, name), name); run(folder, 'add', '.'); run(folder, 'commit', '-qm', name); };

// A repository on `main` with worktrees beside it, one for each name, on a branch of that name.
function office(...names) {
  const dir = fs.realpathSync(tempDir()), work = path.join(dir, 'work'), bin = path.join(dir, 'Trash'), at = name => path.join(dir, name);
  dirs.push(dir);
  fs.mkdirSync(work); fs.mkdirSync(bin);
  run(work, 'init', '-q', '-b', 'main');
  put(path.join(work, '.gitignore'), '.env\n');
  commit(work, 'a.txt');
  for (const n of names) run(work, 'worktree', 'add', '-q', at(n), '-b', n);
  const team = [], sent = [];
  const use = { people: () => team, trash: async files => { for (const f of files) { sent.push(f); fs.renameSync(f, path.join(bin, path.basename(f))); } } };
  const o = { work, bin, at, team, sent, use, list: async () => (await git.worktrees(work, use.people)).items, drop: (name, more) => git.dropWorktree(work, { path: at(name), ...more }, use) };
  o.row = async name => (await o.list()).find(w => w.path === at(name));
  o.kept = async (name, why, more) => {
    const before = run(work, 'worktree', 'list', '--porcelain'), there = fs.existsSync(at(name));
    await assert.rejects(o.drop(name, more), why);
    assert.deepEqual([fs.existsSync(at(name)), run(work, 'worktree', 'list', '--porcelain')], [there, before], `${name} is as it was`);
  };
  return o;
}
const someone = (id, where, more) => ({ id, name: id, parentId: null, where, busy: false, ...more });

test('the list: what differs, who is there, and what is finished', async () => {
  const o = office('done', 'ahead', 'dirty', 'manned');
  run(o.work, 'worktree', 'add', '-q', '--detach', o.at('loose'));
  commit(o.at('ahead'), 'b.txt');
  put(path.join(o.at('dirty'), 'new.txt'), 'x'); put(path.join(o.at('dirty'), 'a.txt'), 'y'); put(path.join(o.at('done'), '.env'), 'secret');
  o.team.push(someone('ann', path.join(o.at('manned'), 'deep')), someone('kid', o.at('manned'), { parentId: 'ann' }), someone('bob', o.work), someone('eve', '/elsewhere'));
  fs.mkdirSync(path.join(o.at('manned'), 'deep'));
  const { base, items } = await git.worktrees(o.at('done'), o.use.people), is = Object.fromEntries(items.map(w => [path.basename(w.path), w]));
  assert.deepEqual([base, items.length, items[0].main, items[0].branch], ['main', 6, true, 'main'], 'the same list from any copy, the main one first');
  assert.deepEqual(Object.entries(is).map(([n, w]) => [n, w.branch, w.changed, w.ahead, w.unpushed, w.finished, w.who.map(p => p.name).join()]).sort(), [
    ['ahead', 'ahead', 0, 1, null, false, ''], ['dirty', 'dirty', 2, 0, null, false, ''], ['done', 'done', 0, 0, null, true, ''], ['loose', '', 0, 0, null, true, ''], ['manned', 'manned', 0, 0, null, false, 'ann'], ['work', 'main', 0, 0, null, false, 'bob'],
  ]);
  assert.ok(Math.abs(is.done.at - Date.now()) < 60_000);
  assert.match(is.work.why, /always stays/);
  assert.deepEqual(['ahead', 'dirty', 'done', 'loose', 'manned'].map(n => is[n].why), ['', '', '', '', ''], 'someone who rests there does not stand in the way');
});

test('the list: the default branch of origin counts too, and what was pushed', async () => {
  const o = office('sent', 'local'), hub = path.join(path.dirname(o.work), 'hub.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', hub]);
  run(o.work, 'remote', 'add', 'origin', hub);
  commit(o.at('sent'), 'b.txt'); commit(o.at('local'), 'c.txt');
  run(o.at('sent'), 'push', '-q', 'origin', 'sent:main'); run(o.work, 'fetch', '-q', 'origin');
  const [sent, local] = [await o.row('sent'), await o.row('local')];
  assert.deepEqual([sent.ahead, sent.unpushed, sent.finished, local.ahead, local.unpushed, local.finished], [0, 0, true, 1, 1, false], 'merged on GitHub, though this Mac’s main is behind');
});

test('removing: the folder is in the Trash with all it held, git forgets it, the branch stays', async () => {
  const o = office('one', 'two');
  put(path.join(o.at('one'), '.env'), 'secret');
  assert.deepEqual(await o.drop('one'), { ok: true, note: '' });
  assert.deepEqual([o.sent, fs.readFileSync(path.join(o.bin, 'one/.env'), 'utf8'), fs.existsSync(o.at('one'))], [[o.at('one')], 'secret', false]);
  assert.deepEqual((await o.list()).map(w => path.basename(w.path)).sort(), ['two', 'work']);
  assert.equal(run(o.work, 'branch', '--list', 'one').trim(), 'one');
  run(o.work, 'worktree', 'add', '-q', o.at('one'), 'one'); // nothing of the old one is in the way
});

test('changed files need a second yes, asked for at that very moment', async () => {
  const o = office('dirty');
  assert.equal((await o.row('dirty')).finished, true);
  put(path.join(o.at('dirty'), 'new.txt'), 'x'); // after the window looked
  await assert.rejects(o.drop('dirty'), e => e.status === 412 && /1 file in it changed/.test(e.message));
  await o.kept('dirty', /1 file in it changed/, { sure: 'yes' });
  await o.drop('dirty', { sure: true });
  assert.equal(fs.readFileSync(path.join(o.bin, 'dirty/new.txt'), 'utf8'), 'x');
});

test('refused: the main copy, a locked one, one in use, one not on the list, commits that nothing holds', async () => {
  const o = office('locked', 'quiet', 'busy', 'kid');
  await o.kept('work', /always stays/, { sure: true });
  for (const [why, want] of [['on a disk', /It is locked: on a disk\. Unlock it first/], ['', /It is locked\. Unlock/]]) {
    run(o.work, 'worktree', 'lock', ...(why ? ['--reason', why] : []), o.at('locked'));
    await o.kept('locked', want, { sure: true });
    run(o.work, 'worktree', 'unlock', o.at('locked'));
  }
  o.team.push(someone('ann', o.at('busy'), { busy: true }), someone('boss', o.at('kid')), someone('kid', o.at('kid'), { parentId: 'boss', busy: true }));
  await o.kept('busy', /ann is at work here or waits for your answer/, { sure: true });
  await o.kept('kid', /kid is at work here/, { sure: true });
  assert.deepEqual([(await o.row('busy')).finished, (await o.row('busy')).why !== ''], [false, true]);
  for (const bad of ['nowhere', '../work', 'quiet/']) await o.kept(bad, e => e.status === 404 || /always stays/.test(e.message), { sure: true });
  await assert.rejects(git.dropWorktree(o.work, {}, o.use), e => e.status === 404);

  run(o.work, 'worktree', 'add', '-q', '--detach', o.at('loose'));
  commit(o.at('loose'), 'only-here.txt');
  await o.kept('loose', /not on a branch.*would be lost.*git branch new-name [0-9a-f]{10}$/, { sure: true });
  run(o.work, 'tag', 'keep', run(o.at('loose'), 'rev-parse', 'HEAD'));
  assert.equal((await o.row('loose')).finished, false, 'kept by a tag, but still not in main');
  await o.drop('loose');
  assert.deepEqual(o.sent, [o.at('loose')], 'and nothing else ever left');
});

test('refused: a worktree with another one inside, with submodules, or that git cannot read', async () => {
  const o = office('outer', 'broken'), sub = path.join(path.dirname(o.work), 'sub');
  run(o.work, 'worktree', 'add', '-q', path.join(o.at('outer'), 'inner'), '-b', 'inner');
  o.team.push(someone('ann', path.join(o.at('outer'), 'inner')));
  assert.deepEqual([(await o.row('outer')).who, (await o.row('outer/inner')).who.length], [[], 1], 'whoever is in the inner one is not in the outer one');
  await o.kept('outer', /Another worktree is inside/, { sure: true });
  await o.drop('outer/inner');
  assert.deepEqual((await o.row('outer')).who, [], 'nor once the inner one is gone');
  fs.rmSync(path.join(o.at('broken'), '.git'));
  await o.kept('broken', /could not read this folder/, { sure: true });
  assert.equal((await o.row('broken')).changed, null);
  fs.mkdirSync(sub); run(sub, 'init', '-q', '-b', 'main'); commit(sub, 's.txt');
  run(o.work, 'submodule', 'add', '-q', sub, 'sub'); run(o.work, 'commit', '-qm', 'sub'); run(o.work, 'worktree', 'add', '-q', o.at('mods'), '-b', 'mods');
  assert.equal((await o.row('mods')).why, '', 'submodules that were never fetched there hold nothing');
  run(o.at('mods'), 'submodule', 'update', '--init', '-q');
  await o.kept('mods', /submodules/, { sure: true });
  assert.deepEqual(o.sent, [path.join(o.at('outer'), 'inner')]);
});

test('the branch goes only when asked and when all of it is in the default branch', async () => {
  const o = office('done', 'ahead', 'kept');
  commit(o.at('ahead'), 'b.txt');
  assert.deepEqual(await o.drop('done', { branch: true }), { ok: true, note: '' });
  assert.match((await o.drop('ahead', { branch: true })).note, /The branch ahead stayed: it has commits that are not in main\./);
  // In main, but not in what the main copy has checked out: git itself says no, and is not overruled.
  run(o.work, 'switch', '-q', '-c', 'side'); commit(o.at('kept'), 'c.txt'); run(o.work, 'branch', '-f', 'main', 'kept');
  assert.match((await o.drop('kept', { branch: true })).note, /The branch kept stayed\. Git said: .*not fully merged/);
  assert.deepEqual(run(o.work, 'branch', '--format=%(refname:short)').split('\n'), ['ahead', 'kept', 'main', 'side']);
});

test('a folder that is gone: git forgets that one only, and nothing goes to the Trash', async () => {
  const o = office('gone', 'unplugged', 'here');
  fs.rmSync(o.at('gone'), { recursive: true }); fs.renameSync(o.at('unplugged'), o.at('elsewhere'));
  assert.deepEqual([(await o.row('gone')).gone, (await o.row('gone')).changed, (await o.row('gone')).finished], [true, null, false]);
  await o.kept('here', /folder is there again/, { forget: true });
  await o.kept('unplugged', /folder is gone/); // it went after the window looked
  assert.deepEqual(await o.drop('gone', { forget: true }), { ok: true, note: '' });
  assert.deepEqual([o.sent, (await o.list()).map(w => path.basename(w.path)).sort()], [[], ['here', 'unplugged', 'work']], 'one on a disk that is not plugged in is still known');
  assert.equal(run(o.work, 'branch', '--list', 'gone').trim(), 'gone');
});

test('nothing is forgotten when the Trash fails', async () => {
  const o = office('one');
  o.use.trash = async () => { throw new Error('no Trash here'); };
  await o.kept('one', /no Trash here/);
});

test('through the room: any copy or folder of the project will do, and what is no repository is said', async () => {
  const o = office('one'), room = createDevRoom({ ...o.use, at: b => b.folder, project: () => ({}), changed: () => {}, file: path.join(path.dirname(o.work), 'answers.json'), shells: () => [] });
  assert.equal((await room.get('worktrees', { folder: o.at('one') })).items.length, 2);
  assert.deepEqual(await room.act('dropworktree', { folder: o.work, path: o.at('one'), branch: true }), { ok: true, note: '' });
  assert.equal(run(o.work, 'branch'), '* main');
  await assert.rejects(room.get('worktrees', { folder: o.bin }), /not a git repository/);
  room.close();
});
