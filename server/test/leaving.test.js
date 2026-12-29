// Removing, deleting, hiding, restoring and opening chats, with made-up chat files and a pretend Mac.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createOffice } from '../office.js';
import { pretendMac, tempDir, until } from '../pretend/helpers.js';

let dir, work, chats, mac, office;
const id = raw => `claude:${raw}`;
const row = (text, more) => JSON.stringify({ type: 'assistant', cwd: work, timestamp: new Date().toISOString(), message: { model: 'claude-haiku-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text }] }, ...more });
const asked = () => JSON.stringify({ type: 'user', cwd: work, timestamp: new Date().toISOString(), message: { content: 'Do it' } });
// A finished chat like Claude Code leaves behind, with one employee's file.
function chat(text = 'All done.') {
  const raw = randomUUID(), file = path.join(chats, `${raw}.jsonl`);
  fs.writeFileSync(file, `${asked()}\n${row(text)}\n`);
  fs.mkdirSync(path.join(chats, raw, 'subagents'), { recursive: true });
  fs.writeFileSync(path.join(chats, raw, 'subagents/agent-a1.jsonl'), `${row('Helped.')}\n`);
  return { raw, file, id: id(raw) };
}
// The same chat, open in some window: a live program and its entry in Claude Code's own list.
function openElsewhere(raw, extra = {}) {
  const p = spawn(path.join(dir, 'bin/claude'), ['window'], { stdio: ['pipe', 'ignore', 'ignore'] });
  const entry = path.join(process.env.CLAUDE_CONFIG_DIR, 'sessions', `${p.pid}.json`);
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  fs.writeFileSync(entry, JSON.stringify({ pid: p.pid, sessionId: raw, cwd: work, startedAt: Date.now(), statusUpdatedAt: Date.now(), status: 'idle', name: 'Open one', nameSource: 'user', entrypoint: 'cli', ...extra }));
  return () => { p.kill(); fs.rmSync(entry); };
}
const make = () => createOffice({ dir: path.join(dir, 'office'), mac });
const find = x => office.state().agents.find(a => a.id === x);
const shown = x => until(`${x} to show`, () => find(x));
const refused = (p, status, text) => assert.rejects(p, e => { assert.deepEqual([e.status, text.test(e.message)], [status, true], e.message); return true; });

before(async () => {
  dir = tempDir();
  work = path.join(dir, 'work');
  mac = pretendMac(dir);
  fs.mkdirSync(work);
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'bin/claude'), `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' claude "$@"\n`, { mode: 0o755 });
  Object.assign(process.env, { HOME: dir, PATH: `${path.join(dir, 'bin')}:/usr/bin:/bin`, CLAUDE_CONFIG_DIR: path.join(dir, 'claude') });
  for (const k of ['CLAUDECODE', 'CODEX_HOME', 'COPILOT_HOME']) delete process.env[k];
  chats = path.join(dir, 'claude/projects', work.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(chats, { recursive: true });
  office = make();
  await office.run();
});
after(async () => { office.close(); await new Promise(ok => setTimeout(ok, 300)); fs.rmSync(dir, { recursive: true, force: true }); });

test('remove hides it and its employees, keeps the chat, and restore brings it back, also after a restart', async () => {
  const c = chat();
  await shown(`${c.id}/a1`);
  const { note } = await office.remove(c.id, {});
  assert.equal(note, 'Removed. Its chat is still in Claude Code.');
  assert.ok(!find(c.id) && !find(`${c.id}/a1`) && fs.existsSync(c.file));
  // Three hours later it is too old to be found by itself, so restore brings it back as one of ours.
  const old = new Date(Date.now() - 3 * 3600_000);
  fs.utimesSync(c.file, old, old);
  office.close();
  office = make();
  await office.run();
  assert.ok(!find(c.id));
  const removed = async () => (await office.history()).items.filter(h => h.removed);
  assert.deepEqual((await removed()).map(h => [h.id, h.via, h.provider, h.project]), [[c.id, 'Claude Code', 'anthropic', 'work']]);
  await office.activate(c.id);
  assert.deepEqual([find(c.id).owned, find(c.id).can.send, find(c.id).place, (await removed()).length], [true, true, 'break', 0]);
  await refused(office.activate('claude:nope'), 404, /not there any more/);
  await office.remove(c.id, {});
});

test('delete moves exactly that chat to the Trash', async () => {
  const c = chat(), other = chat();
  await shown(c.id);
  await refused(office.remove(c.id, { deleteChat: 'yes' }), 400, /Say whether/);
  const { note } = await office.remove(c.id, { deleteChat: true });
  assert.equal(note, 'Removed. Its chat is in the Trash.');
  assert.deepEqual(fs.readdirSync(mac.bin).sort(), [c.raw, `${c.raw}.jsonl`].sort());
  assert.ok(!fs.existsSync(c.file) && fs.existsSync(other.file) && fs.existsSync(path.join(chats, other.raw)));
  assert.ok(!(await office.history()).items.some(h => h.id === c.id), 'a deleted chat is not offered back');
});

test('delete is refused while the chat is open or busy elsewhere, and nothing moves', async () => {
  for (const [extra, text] of [[{}, /still open in another window/], [{ status: 'busy' }, /still open in another window/], [{ entrypoint: 'claude-desktop' }, /still open in the Claude app/]]) {
    const c = chat(), close = openElsewhere(c.raw, extra);
    try {
      await until('it to show as open', () => find(c.id)?.name === 'Open one');
      await refused(office.remove(c.id, { deleteChat: true }), 409, text);
      assert.ok(fs.existsSync(c.file) && find(c.id));
    } finally { close(); }
  }
});

test('delete never follows a link out of the chats folder', async () => {
  const c = chat(), outside = path.join(dir, 'precious.jsonl');
  fs.writeFileSync(outside, `${asked()}\n${row('Precious.')}\n`);
  fs.rmSync(c.file);
  fs.symlinkSync(outside, c.file);
  await shown(c.id);
  await refused(office.remove(c.id, { deleteChat: true }), 409, /nothing was deleted/);
  assert.ok(fs.existsSync(outside) && fs.existsSync(c.file) && fs.existsSync(path.join(chats, c.raw)));
  fs.rmSync(c.file);
});

test('no folder: a private one, shown as "No folder", and trashed with its chat', async () => {
  const before = fs.readdirSync(path.join(dir, 'office')).includes('folders');
  assert.equal(before, false);
  const a = await office.start({ provider: 'anthropic', harness: 'claude', account: '', model: 'haiku', folder: null, task: 'hi' });
  const b = await office.start({ provider: 'anthropic', harness: 'claude', account: '', model: 'opus', folder: null, task: 'hi' });
  const x = await until('its answer', () => find(a.id)?.can.send && find(a.id));
  assert.deepEqual([x.folder, x.project, x.model], [null, 'No folder', 'claude-haiku']);
  assert.ok(!JSON.stringify(office.state()).includes(path.join(dir, 'office/folders')));
  const own = fs.readdirSync(path.join(dir, 'office/folders'));
  assert.equal(own.length, 2);
  assert.deepEqual(office.state().recentModels.map(m => m.model), ['opus', 'haiku']);
  // The pretend program writes no chat file, so there is nothing to delete, and it says so.
  await until('the second answer', () => find(b.id)?.can.send);
  await refused(office.remove(b.id, { deleteChat: true }), 410, /already gone/);
  fs.writeFileSync(path.join(chats, `${a.id.slice(7)}.jsonl`), `${row('Hi.')}\n`);
  await office.remove(a.id, { deleteChat: true });
  assert.equal(fs.readdirSync(path.join(dir, 'office/folders')).length, 1);
  assert.ok(fs.readdirSync(mac.bin).some(f => own.includes(f)));
});

test('open: command line or app, by setting or by choice, with the exact link', async () => {
  const c = chat();
  await shown(c.id);
  const last = () => mac.did.at(-1);
  await office.open(c.id);
  assert.deepEqual(last(), ['cli', work, `claude --resume ${c.raw}`]);
  await office.open(c.id, { in: 'app' });
  assert.deepEqual(last(), ['app', `claude://resume?session=${c.raw}`]);
  await office.open(c.id, { in: 'shell' });
  assert.deepEqual(last(), ['cli', work, ''], 'a plain terminal in its folder');
  // Agents of one maker can be sent to another tool, which starts fresh in the same folder.
  fs.writeFileSync(path.join(dir, 'bin/codex'), '#!/bin/sh\necho codex-cli 1.0\n', { mode: 0o755 });
  await office.refresh();
  office.changeSettings({ openWith: { anthropic: 'codex' } });
  assert.match((await office.open(c.id, { in: 'cli' })).note, /belongs to Claude Code/);
  assert.deepEqual(last(), ['cli', work, 'codex']);
  await office.open(c.id, { in: 'app' });
  assert.deepEqual(last(), ['app', `codex://threads/new?path=${encodeURIComponent(work)}`]);
  office.changeSettings({ openWith: { anthropic: '' }, terminal: 'here' });
  assert.deepEqual((await office.open(c.id, { in: 'cli' })).terminal, { folder: work, args: ['claude', '--resume', c.raw], title: find(c.id).name });
  office.changeSettings({ terminal: 'cli' });
  await refused(office.open(c.id, { in: 'web' }), 400, /app, the command line or a terminal/);
  const count = mac.did.length;
  let close = openElsewhere(c.raw);
  await until('it to be open elsewhere', () => find(c.id)?.name === 'Open one');
  await refused(office.open(c.id, { in: 'app' }), 409, /open in a terminal/);
  assert.equal(mac.did.length, count);
  assert.match((await office.open(c.id, { in: 'cli' })).note, /this is a copy/);
  assert.match(last()[2], /--fork-session$/);
  close();
  close = openElsewhere(c.raw, { entrypoint: 'claude-desktop', hostSessionId: 'local_ab-12' });
  await until('it to be open in the app', () => find(c.id)?.name === 'Open one');
  await office.open(c.id, { in: 'app' });
  assert.deepEqual(last(), ['app', 'claude://code/continue?session=local_ab-12']);
  close();
  const apps = Object.fromEntries(office.state().harnesses.map(h => [h.id, h.app]));
  assert.deepEqual([apps.claude, apps.codex], [{ installed: true, label: 'Claude app', why: '' }, { installed: true, label: 'ChatGPT app', why: '' }]);
  for (const h of ['copilot', 'opencode', 'antigravity', 'grok']) assert.ok((apps[h].why || apps[h].note).endsWith('.'), h);
});

test('the folder window: a folder, or null when cancelled', async () => {
  assert.deepEqual(await office.pickFolder(), { folder: null });
  mac.folder = work;
  assert.deepEqual(await office.pickFolder(), { folder: work });
});

test('settings: time of day, no folder, where chats open', () => {
  office.changeSettings({ time: 'latenight', folder: 'none', openWith: { openai: 'codex' } });
  const { time, folder, openWith } = office.state().settings;
  assert.deepEqual([time, folder, openWith], ['latenight', 'none', { anthropic: '', openai: 'codex' }]);
  assert.throws(() => office.changeSettings({ time: 'noon' }), /time of day/);
});

test('a finished chat whose program closed takes a task, and is at work before the reply arrives', async () => {
  const c = chat('Finished earlier.');
  const a = await shown(c.id);
  assert.deepEqual([a.owned, a.can.send, a.why, a.status], [false, true, '', 'idle']);
  assert.equal((await office.message(c.id, { text: 'one more thing' })).note, 'Sent.');
  const b = find(c.id);
  assert.ok(b.owned && (/thinking|working/.test(b.status) || b.line === 'Hello from claude'), b.status);
  await until('its answer', () => find(c.id).line === 'Hello from claude' && find(c.id).can.send);
  // Opened in a terminal afterwards: that window has it, and we do not write to it.
  await office.stop(c.id);
  const close = openElsewhere(c.raw);
  try {
    const x = await until('the other window to have it', () => find(c.id)?.name === 'Open one' && find(c.id));
    assert.deepEqual([x.owned, x.can.send], [false, false]);
    assert.match(x.why, /Connect Claude/);
    await refused(office.message(c.id, { text: 'hey' }), 409, /Connect Claude/);
  } finally { close(); }
  await until('it to be ours again', () => find(c.id)?.owned && find(c.id).can.send);
});
