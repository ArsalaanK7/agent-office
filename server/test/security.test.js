import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { shellLine } from '../mac.js';
import { startOffice, tempDir } from '../pretend/helpers.js';

let office, home;
before(async () => {
  home = tempDir();
  fs.writeFileSync(path.join(home, 'shell'), '#!/bin/sh\nprintf "<path>/usr/bin:/bin</path>"\n', { mode: 0o755 });
  office = await startOffice({ HOME: home, SHELL: path.join(home, 'shell'), PATH: '/usr/bin:/bin' });
});
after(async () => { await office.stop(); fs.rmSync(home, { recursive: true, force: true }); });

// fetch() does not let a test lie about Host, plain http does.
const raw = (method, p, headers, body) => new Promise((ok, fail) => {
  const { hostname, port } = new URL(office.origin);
  const req = http.request({ hostname, port, path: p, method, headers }, res => { res.resume(); res.on('end', () => ok(res)); });
  req.on('error', fail);
  req.end(body);
});
const cookie = () => `agent_office=${office.token}`;
const host = () => new URL(office.origin).host;

test('only this computer, only our own names, only with the token', async () => {
  const good = { host: host(), cookie: cookie() };
  assert.equal((await raw('GET', '/api/state', good)).statusCode, 200);
  assert.equal((await raw('GET', '/api/state', { ...good, host: 'evil.example' })).statusCode, 403);
  assert.equal((await raw('GET', '/api/state', { ...good, host: `evil.example:${new URL(office.origin).port}` })).statusCode, 403);
  for (const c of [undefined, 'agent_office=', 'agent_office=wrong', `other=${office.token}`]) {
    for (const p of ['/api/state', '/api/events', '/', '/app.js']) assert.equal((await raw('GET', p, { host: host(), ...(c && { cookie: c }) })).statusCode, 401, `${c} ${p}`);
  }
  assert.equal((await raw('GET', '/?token=wrong', { host: host() })).statusCode, 401);
  const listening = execFileSync('/usr/sbin/lsof', ['-nP', '-a', '-p', String(office.proc.pid), '-iTCP', '-sTCP:LISTEN'], { encoding: 'utf8' });
  assert.match(listening, /127\.0\.0\.1:/);
  assert.doesNotMatch(listening, /\*:|\[::/);
});

test('the link trades its token for a strict cookie', async () => {
  const r = await raw('GET', `/?token=${office.token}`, { host: host() });
  assert.deepEqual([r.statusCode, r.headers.location], [302, '/']);
  assert.match(r.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
});

test('changes need our own Origin', async () => {
  const good = { host: host(), cookie: cookie(), origin: `http://${host()}` }, body = '{"world":"tower"}';
  for (const origin of ['http://evil.example', 'null', undefined, 'http://127.0.0.1:1']) {
    const { origin: _, ...rest } = good;
    assert.equal((await raw('POST', '/api/settings', { ...rest, ...(origin && { origin }) }, body)).statusCode, 403, String(origin));
  }
  assert.equal((await raw('POST', '/api/settings', good, body)).statusCode, 200);
  assert.equal((await raw('PUT', '/api/settings', good, body)).statusCode, 403);
});

test('the hook door takes only the hook token, and never a browser', async () => {
  const { token } = JSON.parse(fs.readFileSync(path.join(office.home, 'live.json'), 'utf8'));
  const good = { host: host(), authorization: `Bearer ${token}` };
  assert.equal((await raw('POST', '/hook', good, '{}')).statusCode, 200);
  assert.equal((await raw('POST', '/hook', { ...good, origin: `http://${host()}` }, '{}')).statusCode, 403);
  assert.equal((await raw('POST', '/hook', { host: host(), authorization: `Bearer ${office.token}` }, '{}')).statusCode, 403);
  assert.equal((await raw('POST', '/hook', { host: host(), cookie: cookie() }, '{}')).statusCode, 403);
});

test('the page is served from web/ only, with a strict policy', async () => {
  const page = await office.call('GET', '/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'; script-src 'self';/);
  assert.doesNotMatch(page.headers.get('content-security-policy'), /unsafe/);
  for (const p of ['/../server/index.js', '/..%2fserver%2findex.js', '/%2e%2e/package.json', '/%00', '/..%2f..%2f..%2fetc%2fpasswd', '/themes']) {
    const r = await raw('GET', p, { host: host(), cookie: cookie() });
    assert.ok([400, 404].includes(r.statusCode), `${p} ${r.statusCode}`);
  }
});

test('bad input gets a plain sentence, never a crash', async () => {
  const bad = [
    ['/agents', {}], ['/agents', { provider: 'nope', folder: '/tmp', task: 'x' }], ['/agents', { provider: 'google', folder: 'relative', task: 'x' }],
    ['/agents', { provider: 'google', folder: '/does/not/exist', task: 'x' }], ['/agents', { provider: 'google', folder: '/tmp', task: '' }], ['/agents/claude%3Anope/message', { text: 'x' }],
    ['/routes/anthropic', { harness: 'codex' }], ['/routes/__proto__', { harness: 'claude' }], ['/routes/anthropic', {}], ['/settings', { colour: 'red' }], ['/settings', { __proto__x: 1 }], ['/settings', { folder: '/does/not/exist' }],
    ['/settings', { theme: '../../etc' }], ['/settings', { desk: null }], ['/settings', { restMinutes: 301 }], ['/settings', { breakMinutes: 0 }], ['/settings', { permission: { claude: 'all' } }], ['/settings', { delegate: { local: true } }], ['/settings', { characters: { nope: {} } }], ['/reviews', {}], ['/reviews/nope/stop', {}], ['/agents/claude%3Anope/permission', { mode: 'auto' }], ['/history/claude%3Anope/activate', {}], ['/agents/claude%3Anope/commit', {}], ['/agents/claude%3Anope/pr', {}], ['/settings', { setupDone: 'yes' }], ['/connect/other', { on: true }], ['/dev/nope', { folder: '/tmp' }], ['/dev/__proto__', { folder: '/tmp' }], ['/dev/test', {}], ['/dev/test', { folder: '/tmp' }], ['/dev/save', { folder: '/tmp', path: '../etc/x', text: 'x', version: '' }], ['/dev/review', { folder: '/tmp', n: 1 }], ['/dev/ask', { folder: '/tmp', n: '--web', text: 'x' }], ['/dev/stopport', { pid: 1, port: 1 }], ['/settings', { projects: { '/tmp': { cluster: { kind: 'kubernetes', context: 'a', namespace: '--all' } } } }], ['/settings', { time: 'noon' }], ['/settings', { openIn: { claude: 'web' } }], ['/settings', { openIn: { nope: 'app' } }], ['/settings', { openIn: [1] }], ['/agents/claude%3Anope/remove', { deleteChat: true }], ['/nothing', {}],
  ];
  for (const [p, b] of bad) {
    const r = await office.call('POST', `/api${p}`, b);
    assert.ok(r.status >= 400 && r.status < 500, `${p} ${JSON.stringify(b)} ${r.status}`);
    assert.match(r.json.error, /^[A-Z].*[.?]$/s, `${p}: ${r.json.error}`);
  }
  assert.equal((await raw('POST', '/api/settings', { host: host(), cookie: cookie(), origin: `http://${host()}` }, 'not json')).statusCode, 400);
  assert.equal((await office.call('GET', '/api/state')).status, 200);
});

test('secrets of this app never reach the page', async () => {
  const s = await office.call('GET', '/api/state');
  assert.ok(!s.text.includes(office.token));
  for (const headers of [{}, { authorization: 'Bearer wrong' }, { authorization: `Bearer ${office.token}` }, { authorization: 'Bearer wrong', origin: `http://${host()}` }]) {
    assert.equal((await raw('POST', '/delegate', { host: host(), ...headers }, '{"task":"x","model":"y"}')).statusCode, 403);
  }
});

test('nothing in a folder name can run as a command', () => {
  const dir = tempDir(), nasty = path.join(dir, `it's $(touch pwned) \`touch pwned\` "; touch pwned; '`);
  fs.mkdirSync(nasty);
  const out = execFileSync('/bin/zsh', ['-fc', shellLine(nasty, ['/bin/pwd', '-P'])], { encoding: 'utf8', cwd: dir }).trim();
  assert.equal(out, nasty);
  assert.deepEqual(fs.readdirSync(dir).length + fs.readdirSync(nasty).length, 1);
  // AppleScript gets the line as an argument, so quotes and backslashes arrive unchanged.
  const line = shellLine(nasty, ['x\\y"z']);
  assert.equal(execFileSync('/usr/bin/osascript', ['-e', 'on run argv', '-e', 'return item 1 of argv', '-e', 'end run', line], { encoding: 'utf8' }).trimEnd(), line);
  fs.rmSync(dir, { recursive: true, force: true });
});
