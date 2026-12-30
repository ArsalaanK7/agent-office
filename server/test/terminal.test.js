import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { editorsHere, openApp, openFile, pythonOf } from '../devtools.js';
import { createSettings } from '../settings.js';
import { sleep, startOffice, tempDir, until, withChange } from '../pretend/helpers.js';

let office, home, work;
before(async () => {
  home = tempDir();
  work = path.join(home, "it's work");
  fs.mkdirSync(work);
  office = await startOffice({ HOME: home, SHELL: '/bin/zsh' });
});
after(async () => { await office.stop(); fs.rmSync(home, { recursive: true, force: true }); });

const raw = (method, p, headers, body) => new Promise((ok, fail) => {
  const { hostname, port } = new URL(office.origin);
  const req = http.request({ hostname, port, path: p, method, headers }, res => { res.destroy(); ok(res.statusCode); });
  req.on('error', fail);
  req.end(body);
});
// Reads the events like the page does. `text(id)` is all that terminal has shown.
function listen() {
  const req = http.get(`${office.origin}/api/terminals/events`, { headers: { cookie: `agent_office=${office.token}` } }), shown = {}, w = { list: [], text: id => shown[id] || '', stop: () => req.destroy() };
  req.on('error', () => {}).on('response', res => {
    let rest = '';
    res.setEncoding('utf8').on('error', () => {}).on('data', d => {
      const parts = (rest + d).split('\n\n');
      rest = parts.pop();
      for (const p of parts) {
        const [, event, data] = p.match(/^event: (\w+)\ndata: (.*)$/), v = JSON.parse(data);
        if (event === 'list') w.list = v; else shown[v.id] = (event === 'seen' ? '' : shown[v.id] || '') + v.text;
      }
    });
  });
  return w;
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pidIn = async (w, id, word) => +(await until(word, () => w.text(id).match(new RegExp(`${word}=(\\d+)`))))[1];

test('no terminal route works without the cookie, from another site or under another name', async () => {
  const host = new URL(office.origin).host, good = { host, cookie: `agent_office=${office.token}`, origin: office.origin };
  const { id } = await office.post('/terminals', { folder: work });
  const routes = [['GET', '/api/terminals'], ['GET', '/api/terminals/events'], ['GET', `/api/dev?folder=${encodeURIComponent(work)}`], ['GET', '/terminal.html'],
    ['POST', '/api/terminals'], ['POST', `/api/terminals/${id}/input`], ['POST', `/api/terminals/${id}/size`], ['POST', `/api/terminals/${id}/close`], ['POST', '/api/dev/open']];
  for (const [method, p] of routes) {
    const { cookie, ...none } = good;
    assert.equal(await raw(method, p, none), 401, p);
    assert.equal(await raw(method, p, { ...good, cookie: 'agent_office=wrong' }), 401, p);
    assert.equal(await raw(method, p, { ...good, host: 'evil.example' }), 403, p);
    if (method === 'POST') for (const origin of ['http://evil.example', 'null', 'http://127.0.0.1:1']) assert.equal(await raw(method, p, { ...good, origin }, '{}'), 403, p);
  }
  assert.equal((await office.post('/terminals/' + id + '/close', { sure: true })).ok, true);
  assert.match(id, /^[0-9a-f]{32}$/);
});

test('the terminal page has a strict policy and nobody may frame it', async () => {
  const policy = async p => (await office.call('GET', p)).headers.get('content-security-policy');
  assert.match(await policy('/terminal.html'), /default-src 'none'; script-src 'self';.*frame-ancestors 'none'/);
  assert.match(await policy('/api/state'), /default-src 'none'; frame-ancestors 'none'/);
});

test('a shell in the folder: typing, size, order, a second look, and closing', async () => {
  const w = listen();
  const { id } = await office.post('/terminals', { folder: work });
  const type = text => office.post(`/terminals/${id}/input`, { text });
  await office.post(`/terminals/${id}/size`, { cols: 91, rows: 33 });
  await type('echo "size=$(stty size)" "in=$PWD" "term=$TERM" shell=$$\r');
  await until('the size and the folder', () => w.text(id).includes('size=33 91') && w.text(id).includes(`in=${work}`) && w.text(id).includes('term=xterm-256color'));
  for (const c of 'echo one-two-three | tr o 0\r') await type(c);
  await until('letters in order', () => w.text(id).includes('0ne-tw0-three'));
  const again = listen();
  await until('what was kept', () => again.text(id).includes('0ne-tw0-three'));
  const shell = await pidIn(w, id, 'shell');
  await type('echo run-$((1+1)); sleep 300\r');
  await until('the program to run', () => w.text(id).includes('run-2'));
  await sleep(1200); // the list of running programs is up to a second old
  assert.deepEqual(await office.post(`/terminals/${id}/close`), { busy: true });
  assert.equal((await office.post(`/terminals/${id}/close`, { sure: true })).ok, true);
  await until('the shell to be gone', () => !alive(shell));
  assert.equal(w.list.length, 0);
  w.stop(); again.stop();
});

test('a program instead of a shell, a flood of output, and a long line nobody reads', async () => {
  const w = listen(), { id } = await office.post('/terminals', { folder: work, args: ['/bin/echo', "a'b $HOME", '`id`'], title: 'Echo' });
  await until('its output', () => w.text(id).includes("a'b $HOME `id`"));
  await until('its end', () => w.list.find(t => t.id === id)?.ended);
  assert.equal(w.list.find(t => t.id === id).title, 'Echo');
  const flood = await office.post('/terminals', { folder: work, args: ['/usr/bin/seq', '300000'] });
  await until('the last line', () => w.text(flood.id).includes('\n300000\r\n'));
  assert.ok(w.text(flood.id).startsWith('1\r\n2\r\n'), 'nothing is lost on the way');
  const again = listen();
  await until('the kept part', () => again.text(flood.id).endsWith('300000\r\n'));
  assert.ok(again.text(flood.id).length <= 256 << 10);
  const deaf = await office.post('/terminals', { folder: work, args: ['/bin/sh', '-c', 'echo deaf=$$; exec sleep 300'] }), pid = await pidIn(w, deaf.id, 'deaf');
  await office.post(`/terminals/${deaf.id}/input`, { text: 'x'.repeat(200_000) });
  await office.post(`/terminals/${deaf.id}/close`, { sure: true });
  await until('it to be gone', () => !alive(pid));
  for (const t of w.list) await office.post(`/terminals/${t.id}/close`, { sure: true });
  w.stop(); again.stop();
});

test('bad requests are refused', async () => {
  const status = async (p, b) => (await office.call('POST', `/api/terminals${p}`, b)).status;
  assert.equal(await status('', { folder: '/no/such/folder' }), 400);
  assert.equal(await status('', { folder: 'relative' }), 400);
  assert.equal(await status('', { folder: work, args: 'ls' }), 400);
  assert.equal(await status('', { folder: work, args: [] }), 400);
  assert.equal(await status('/nope/input', { text: 'x' }), 404);
  const { id } = await office.post('/terminals', { folder: work });
  assert.equal(await status(`/${id}/size`, { cols: 0, rows: 5 }), 400);
  assert.equal(await status(`/${id}/size`, { cols: '9\n9', rows: 5 }), 400);
  await office.post(`/terminals/${id}/close`, { sure: true });
});

test('git of a folder without an agent is only read', async () => {
  const none = await office.call('GET', `/api/dev?folder=${encodeURIComponent(work)}`);
  assert.equal(none.json.git, null);
  withChange(work);
  const { git, apps } = (await office.call('GET', `/api/dev?folder=${encodeURIComponent(work)}`)).json;
  assert.deepEqual([git.branch, git.files, git.commits.length, git.commits[0].title], ['main', [{ path: 'changed.txt', status: 'new' }], 1, 'First']);
  assert.ok(apps.find(a => a.id === 'finder').installed);
});

test('Python is found by reading, apps are opened by a fixed name', async () => {
  const dir = path.join(home, 'py');
  fs.mkdirSync(path.join(dir, '.venv/bin'), { recursive: true });
  assert.equal(pythonOf(dir), null);
  execFileSync('/usr/bin/mkfifo', [path.join(dir, '.python-version')]); // would hang a careless reader
  fs.writeFileSync(path.join(dir, 'pyproject.toml'), '[project]\nrequires-python = ">=3.11"\n');
  assert.deepEqual(pythonOf(dir), { version: '>=3.11', venv: '', activate: '' });
  fs.writeFileSync(path.join(dir, '.venv/pyvenv.cfg'), 'home = /x\nversion = 3.12.4\n');
  fs.writeFileSync(path.join(dir, '.venv/bin/activate'), '');
  assert.deepEqual(pythonOf(dir, '/bin/zsh'), { version: '3.12.4', venv: '.venv', activate: 'source .venv/bin/activate' });
  assert.equal(pythonOf(dir, '/opt/homebrew/bin/fish').activate, '');
  const did = [], fake = { here: async () => new Set(['com.jetbrains.pycharm.ce', 'com.docker.docker']), start: async (...a) => { did.push(a); } };
  await openApp('pycharm', dir, fake);
  await openApp('docker', dir, fake);
  assert.deepEqual(did, [['/usr/bin/open', ['-b', 'com.jetbrains.pycharm.ce', dir]], ['/usr/bin/open', ['-b', 'com.docker.docker']]]);
  await assert.rejects(openApp('vscode', dir, fake), /not on this Mac/);
  await assert.rejects(openApp('pycharm', '/no/such', fake), /not there/);
  await assert.rejects(openApp('../x', dir, fake), /not on the list/);
});

test('a file opens in the chosen editor, at its line, and only from inside the folder', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(home, 'files-')));
  fs.mkdirSync(path.join(dir, 'src/deep'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/deep/a b.command'), 'x');
  fs.writeFileSync(path.join(home, 'outside.txt'), 'x');
  fs.symlinkSync(path.join(home, 'outside.txt'), path.join(dir, 'out.txt'));
  const file = path.join(dir, 'src/deep/a b.command');
  const did = [], fake = { here: async () => new Set(['com.microsoft.VSCode', 'com.jetbrains.pycharm.ce', 'dev.zed.Zed']), start: async (...a) => { did.push(a[1]); } };
  await openFile('vscode', dir, 'src/deep/a b.command', 12, fake);
  await openFile('pycharm', dir, 'deep/a b.command', 3, fake); // the one file that ends so
  await openFile('zed', dir, file, 3, fake);
  assert.deepEqual(did, [['-b', 'com.microsoft.VSCode', `vscode://file${file.replace(' ', '%20')}:12`], ['-n', '-b', 'com.jetbrains.pycharm.ce', '--args', '--line', '3', file], ['-b', 'dev.zed.Zed', file]]);
  for (const name of ['../outside.txt', path.join(home, 'outside.txt'), 'out.txt']) await assert.rejects(openFile('zed', dir, name, 0, fake), /not in this folder/, name);
  await assert.rejects(openFile('zed', dir, 'src', 0, fake), /no file/);
  await assert.rejects(openFile('zed', dir, 'gone.txt', 0, fake), /no file/);
  await assert.rejects(openFile('finder', dir, file, 0, fake), /Pick an editor/);
  await assert.rejects(openFile('', dir, file, 0, fake), /Pick an editor/);
  await assert.rejects(openFile('nova', dir, file, 0, fake), /not on this Mac/);
  assert.equal(did.length, 3);
  assert.deepEqual((await editorsHere(fake.here)).map(e => e.id), ['vscode', 'pycharm', 'zed']);
  const settings = createSettings(fs.mkdtempSync(path.join(home, 'set-')));
  settings.set({ filesIn: 'zed' }, []);
  assert.equal(settings.values.filesIn, 'zed');
  for (const v of ['finder', 'nope', 1]) assert.throws(() => settings.set({ filesIn: v }, []), /where files open/, String(v));
});

test('shells die with the server, also when it crashes and when they do not listen', async () => {
  const w = listen(), { id } = await office.post('/terminals', { folder: work }), stubborn = await office.post('/terminals', { folder: work, args: ['/bin/sh', '-c', 'trap "" HUP TERM; echo stub=$$; while :; do sleep 1; done'] });
  await office.post(`/terminals/${id}/input`, { text: 'echo shell=$$\r' });
  const pids = [await pidIn(w, id, 'shell'), await pidIn(w, stubborn.id, 'stub')];
  office.proc.kill('SIGKILL');
  await until('both to be gone', () => !pids.some(alive));
  w.stop();
  await until('the server to stop', () => office.proc.signalCode);
});
