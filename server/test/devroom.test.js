// The developer room's own parts: ports, tests, pull request reviews, build results, files and clusters. Stand-ins for gh and
// kubectl, a small web server for Jenkins, temp folders for the rest. No model, nothing outside this Mac.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, test } from 'node:test';
import { ci, isJob, log, rollup, verdict } from '../ci.js';
import { choices, cluster, isCluster, logs, podOf } from '../cluster.js';
import { cheapest } from '../delegation.js';
import { files, read, sides, write } from '../files.js';
import { sharing, withHats } from '../place.js';
import { listening, nameOf, readDocker, readLsof, stopPort, systemOf } from '../ports.js';
import { filesOf, pr, prs, question, reply, review, waiting } from '../prs.js';
import { createSettings } from '../settings.js';
import { askFor, commandIn, createTests, detect } from '../tests.js';
import { tempDir, until } from '../pretend/helpers.js';

const dirs = [], temp = () => (dirs.push(tempDir()), dirs.at(-1));
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const put = (file, text, mode) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); if (mode) fs.chmodSync(file, mode); };
const git = (folder, ...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' });
function repo() {
  const work = path.join(temp(), 'work');
  fs.mkdirSync(work);
  git(work, 'init', '-q', '-b', 'main');
  put(path.join(work, 'a.txt'), 'one\ntwo\nthree\n');
  git(work, 'add', '.'); git(work, 'commit', '-qm', 'First');
  return work;
}
async function withPath(bin, fn) { const old = process.env.PATH; process.env.PATH = `${bin}:/usr/bin:/bin`; try { return await fn(); } finally { process.env.PATH = old; } }

test('an MCP server in use is a helper in the hard hat, never its manager', () => {
  const a = { id: 'claude:1', parentId: null, status: 'working', mcp: 'docs', name: 'Boss', owned: true, can: { send: true }, folder: '/w' };
  const [boss, hat, ...rest] = withHats([a]);
  assert.deepEqual([boss.id, boss.mcp, boss.can.send, rest.length], ['claude:1', '', true, 0]);
  assert.deepEqual([hat.id, hat.parentId, hat.mcp, hat.role, hat.status, hat.owned, hat.can.send], ['claude:1/mcp', 'claude:1', 'docs', 'docs', 'working', false, false]);
  assert.deepEqual(withHats([{ ...a, status: 'done' }]).map(x => [x.id, x.mcp]), [['claude:1', '']], 'it leaves with the turn');
  const kid = { ...a, id: 'claude:1/x', parentId: 'claude:1' };
  assert.deepEqual(withHats([kid]), [kid], 'an employee wears it itself');
});

test('who shares one copy of a repository: two managers at work, no reviewer, no worktree of its own', () => {
  const a = (id, where, more) => ({ id, where, status: 'working', parentId: null, role: 'Manager', ...more }), root = w => ({ '/r': '/r', '/r/sub': '/r', '/tree': '/tree' })[w] || '';
  const all = [a('1', '/r'), a('2', '/r/sub'), a('3', '/tree'), a('4', '/r', { status: 'done' }), a('5', '/r', { parentId: '1' }), a('6', '/r', { role: 'Reviewer' }), a('7', '/x'), a('8', '/x'), a('9', '/r')];
  assert.deepEqual([...sharing(all, root, [{ status: 'reviewing', reviewerId: '9' }])], [['1', ['2']], ['2', ['1']]]);
});

test('ports: lsof and docker are read, and a program is only stopped while it is still the same one', async () => {
  assert.deepEqual(readLsof('p5\ncnode\nLme\nf1\nn127.0.0.1:3000\nf2\nn[::1]:3000\np6\ncredis\nn*:6379\n'), [{ pid: 5, port: 3000, name: 'node', open: false }, { pid: 6, port: 6379, name: 'redis', open: true }]);
  assert.deepEqual(readDocker('{"Names":"db","Image":"postgres:17","Ports":"0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp","Labels":"a=b,com.docker.compose.project.working_dir=/w/app,c=d"}\nnoise'), [{ port: 5432, name: 'db', image: 'postgres:17', folder: '/w/app' }]);
  assert.deepEqual(['node /w/node_modules/.bin/vite --port 1', 'next-server (v15)', 'python manage.py runserver', 'node index.js'].map(systemOf), ['Vite', 'Next.js', 'Django', '']);
  assert.deepEqual([['node', '/A B/bin/node --flag /w/server.js x'], ['node', 'node'], ['node', '/Applications/Agent Office.app/Contents/MacOS/node s.js'], ['EReader', '/x/EReader']].map(x => nameOf(...x)), ['node server.js', 'node', 'Agent Office', 'EReader']);
  const work = repo(), child = spawn(process.execPath, ['-e', 'const s = require("http").createServer().listen(0, "127.0.0.1", () => console.log(s.address().port))'], { cwd: work, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise(ok => child.stdout.once('data', d => ok(+d))), row = (await listening()).find(r => r.port === port);
    assert.deepEqual([row.pid, row.folder, row.project, row.yours, row.open, row.stop], [child.pid, work, 'work', true, false, 'yes']);
    await assert.rejects(stopPort({ ...row, startedAt: 1 }), /not running any more/);
    assert.equal(child.exitCode ?? child.signalCode, null);
    assert.deepEqual(await stopPort(row), { ok: true });
  } finally { child.kill('SIGKILL'); }
});

test('tests: the command is found in the project\'s own files', () => {
  const cases = [
    [{ Makefile: 'TEST := x\nbuild:\n\ttrue\ntest: build\n\ttrue\n', 'package.json': '{"scripts":{"test":"x"}}' }, 'make test'], [{ Makefile: 'test := 1\n' }, null],
    [{ 'package.json': '{"scripts":{"test":"vitest"}}', 'pnpm-lock.yaml': '' }, 'pnpm test'], [{ 'package.json': '{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}' }, null], [{ 'package.json': '{' }, null],
    [{ 'pyproject.toml': '[tool.pytest.ini_options]', 'uv.lock': '' }, 'uv run pytest'], [{ 'go.mod': '' }, 'go test ./...'], [{ 'readme.md': 'make test' }, null],
  ];
  for (const [all, want] of cases) { const dir = temp(); for (const [n, t] of Object.entries(all)) put(path.join(dir, n), t); assert.equal(detect(dir)?.command ?? null, want, JSON.stringify(all)); }
  const said = c => askFor.replace('\n<<<END', `\n${c}\n<<<END`);
  assert.deepEqual(['`make unit`', '$ npm test', 'a\nb', ''].map(c => commandIn(said(c))), ['make unit', 'npm test', '', '']);
  assert.equal(commandIn('make test'), '');
});

test('tests: run, pass, fail and stop, with everything they started', async () => {
  const dir = temp(), t = createTests(), over = () => until('the tests', () => t.last(dir).endedAt && t.last(dir));
  t.run(dir, 'printf "\\033[32mfine\\033[0m\\n"');
  assert.deepEqual(await over().then(r => [r.status, r.code, r.output]), ['passed', 0, 'fine\n']);
  t.run(dir, 'echo bad >&2; exit 3');
  assert.deepEqual(await over().then(r => [r.status, r.code, r.output]), ['failed', 3, 'bad\n']);
  t.run(dir, 'sleep 60 & echo $!; wait');
  const kid = +await until('the child', () => t.last(dir).output.trim());
  assert.throws(() => t.run(dir, 'true'), /already running/);
  t.stop(dir);
  assert.equal((await over()).status, 'stopped');
  await until('the child to end', () => { try { process.kill(kid, 0); return false; } catch { return true; } });
});

test('small jobs go to the cheapest small model that is ready', () => {
  const p = (id, harness, ...models) => ({ id, options: [{ harness, account: '', ready: true, models: models.map(m => ({ id: m })) }] });
  assert.equal(cheapest([p('anthropic', 'claude', 'opus', 'haiku'), p('openai', 'codex', 'gpt-6', 'gpt-6-luna')]).model, 'gpt-6-luna');
  assert.equal(cheapest([p('anthropic', 'claude', 'opus', 'haiku')]).model, 'haiku');
  assert.equal(cheapest([p('anthropic', 'claude', 'opus'), { id: 'openai', options: [{ harness: 'codex', account: '', ready: false, models: [{ id: 'gpt-6-luna' }] }] }]), null);
});

test('settings of a project: merged, checked, and gone when empty', () => {
  const dir = temp(), s = createSettings(dir);
  s.set({ projects: { '/w': { test: 'make test' } } }, []);
  s.set({ projects: { '/w': { jenkins: 'https://ci.example.com/job/app/' }, '/v': { cluster: { kind: 'kubernetes', context: 'dev', namespace: 'app' } } } }, []);
  assert.deepEqual(createSettings(dir).values.projects, { '/w': { test: 'make test', jenkins: 'https://ci.example.com/job/app/' }, '/v': { cluster: { kind: 'kubernetes', context: 'dev', namespace: 'app' } } });
  s.set({ projects: { '/w': { test: '', jenkins: '' } } }, []);
  assert.deepEqual(Object.keys(s.values.projects), ['/v']);
  for (const bad of [{ '/w': { test: 'a\nb' } }, { w: { test: 'a' } }, { '/w': { other: 'a' } }, { '/w': { jenkins: 'https://me:secret@ci.example.com/job/a' } }]) assert.throws(() => s.set({ projects: bad }, []), /Check what you typed/, JSON.stringify(bad));
  assert.deepEqual(['https://ci/job/a', 'file:///job/a', 'https://ci/', 'x'].map(isJob), [true, false, false, false]);
  assert.deepEqual([{ kind: 'kubernetes', context: 'a', namespace: '--x' }, { kind: 'azure', environment: 'e', group: 'g', subscription: '--x' }, { kind: 'azure', environment: 'e', group: 'g' }, null].map(isCluster), [false, false, true, false]);
});

const DIFF = `diff --git a/a.txt b/a.txt
index 1..2 100644
--- a/a.txt
+++ b/a.txt
@@ -1,2 +1,2 @@
 one
-two
+--- two
diff --git a/old name.txt b/new name.txt
similarity index 100%
rename from old name.txt
rename to new name.txt
diff --git "a/caf\\303\\251.txt" "b/caf\\303\\251.txt"
new file mode 100644
--- /dev/null
+++ "b/caf\\303\\251.txt"
@@ -0,0 +1 @@
+x
diff --git a/pic.png b/pic.png
Binary files a/pic.png and b/pic.png differ
`;
const HEAD = 'a'.repeat(40);
function hub() {
  const work = repo(), bin = path.join(temp(), 'bin'), sent = path.join(bin, 'sent');
  git(work, 'remote', 'add', 'origin', 'https://github.com/o/r.git');
  const row = { number: 7, title: 'Add x', author: { login: 'ann' }, headRefName: 'x', baseRefName: 'main', updatedAt: '2026-01-02T00:00:00Z', url: 'https://github.com/o/r/pull/7', reviewRequests: [{ login: 'me' }], statusCheckRollup: [{ name: 'build', workflowName: 'CI', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: 'https://github.com/o/r/actions/runs/12/job/34' }] };
  put(path.join(bin, 'list'), JSON.stringify([{ ...row, number: 9, updatedAt: '2026-02-02T00:00:00Z', author: { login: 'me' }, reviewRequests: [] }, row]));
  put(path.join(bin, 'view'), JSON.stringify({ ...row, body: 'Why', headRefOid: HEAD, comments: [{ author: { login: 'bob' }, body: 'Hi', createdAt: '2026-01-02T00:00:00Z' }], reviews: [{ author: { login: 'eve' }, body: '', state: 'APPROVED', submittedAt: '2026-01-01T00:00:00Z' }, { author: { login: 'eve' }, body: '', state: 'COMMENTED' }] }));
  put(path.join(bin, 'diff'), DIFF);
  put(path.join(bin, 'threads'), `${JSON.stringify({ isResolved: false, path: 'a.txt', line: 2, startLine: null, diffSide: 'RIGHT', comments: { nodes: [{ databaseId: 5, author: { login: 'bob' }, body: 'Why?', createdAt: '2026-01-02T00:00:00Z' }] } })}\n`);
  put(path.join(bin, 'log'), 'build\tTest\t2026-01-01T00:00:00.123Z starts\nbuild\tTest\t2026-01-01T00:00:01.123Z \x1b[31mboom\x1b[0m\nbuild\tTest\t2026-01-01T00:00:02.123Z ##[error]exit 1\nbuild\tAfter\t2026-01-01T00:00:03.123Z Cleaning up\n');
  put(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" >> '${sent}.args'\ncase "$*" in\n"pr list"*) cat '${bin}/list';;\n"pr view"*) cat '${bin}/view';;\n"pr diff"*) cat '${bin}/diff';;\n"api user"*) echo me;;\n"api graphql"*) cat '${bin}/threads';;\n"api --method POST"*) cat > '${sent}';;\n"run list"*) echo '[{"databaseId":12,"workflowName":"CI","displayTitle":"x","status":"completed","conclusion":"success","headSha":"${HEAD}","createdAt":"2026-01-01T00:00:00Z","updatedAt":"2026-01-01T00:01:00Z","url":"u"}]';;\n"run view"*) cat '${bin}/log';;\nesac\n`, 0o755);
  return { work, bin, last: () => JSON.parse(fs.readFileSync(sent, 'utf8')), args: () => fs.readFileSync(`${sent}.args`, 'utf8') };
}

test('a diff is cut into its files, whatever they are called', () => {
  assert.deepEqual(filesOf(DIFF).map(f => [f.path, f.status, f.added, f.removed, f.note]), [['a.txt', 'changed', 1, 1, undefined], ['new name.txt', 'renamed', 0, 0, undefined], ['café.txt', 'added', 1, 0, undefined], ['pic.png', 'changed', 0, 0, 'binary']]);
});

test('pull requests: the list, one of them, and a review sent as one message only when asked', async () => {
  const h = hub();
  await withPath(h.bin, async () => {
    const all = await prs(h.work);
    assert.deepEqual(all.items.map(p => [p.number, p.asked, p.mine]), [[7, true, false], [9, false, true]], 'the ones that wait for the user come first');
    assert.deepEqual(all.items[0].checks[0], { name: 'CI, build', state: 'failed', url: 'https://github.com/o/r/actions/runs/12/job/34', kind: 'actions', id: '12', job: '34', at: 0 });
    const p = await pr(h.work, '7');
    assert.deepEqual([p.head, p.changed.length, p.threads[0].comments[0].id, p.threads[0].side, p.talk.map(t => [t.who, t.verdict])], [HEAD, 4, 5, 'new', [['eve', 'approved'], ['bob', undefined]]]);
    await assert.rejects(pr(h.work, '--web'), /from the list/);
    assert.doesNotMatch(h.args(), /POST/, 'looking sends nothing');
    await assert.rejects(review(h.work, 7, { head: HEAD }), /Write a comment/);
    await assert.rejects(review(h.work, 7, { head: HEAD, verdict: 'changes', comments: [{ path: 'a.txt', line: 2, text: 'x' }] }), /what should change/);
    await review(h.work, 7, { head: HEAD, verdict: 'changes', body: 'See $(x)', comments: [{ path: 'a.txt', line: 2, side: 'new', text: ' Why? ' }, { path: 'a.txt', line: 2, start: 1, side: 'old', text: 'Two lines' }] });
    assert.deepEqual(h.last(), { commit_id: HEAD, event: 'REQUEST_CHANGES', body: 'See $(x)', comments: [{ path: 'a.txt', line: 2, side: 'RIGHT', body: 'Why?' }, { path: 'a.txt', line: 2, side: 'LEFT', start_line: 1, start_side: 'LEFT', body: 'Two lines' }] });
    await reply(h.work, 7, { to: 5, text: 'Because' });
    assert.deepEqual(h.last(), { body: 'Because' });
    assert.match(h.args(), /pulls\/7\/comments\/5\/replies/);
    const some = await question(h.work, 7, { text: 'Is this safe?', path: 'a.txt', lines: 'line 2', snippet: '+--- two' }), whole = await question(h.work, 7, { text: 'What is it?' });
    assert.match(some, /Is this safe\?[\s\S]*this part of a\.txt, line 2:\n\n\+--- two[\s\S]*All changes in that file/);
    assert.doesNotMatch(some, /new name/);
    assert.match(whole, /Its description:\nWhy[\s\S]*rename to new name/);
  });
});

test('build results: GitHub Actions and Jenkins, plain and with branches', async () => {
  assert.deepEqual(rollup([{ context: 'ci/jenkins/pr', state: 'PENDING', targetUrl: 'https://ci/job/app/view/3/' }, { name: 'b', status: 'COMPLETED', conclusion: 'FAILURE', completedAt: '2026-01-01' }, { name: 'b', status: 'COMPLETED', conclusion: 'SUCCESS', completedAt: '2026-01-02' }, { name: 'c', status: 'COMPLETED', conclusion: 'SKIPPED', detailsUrl: 'javascript:x' }]).map(c => [c.name, c.state, c.kind, c.url]),
    [['ci/jenkins/pr', 'running', 'jenkins', 'https://ci/job/app/view/3/'], ['b', 'passed', 'other', ''], ['c', 'skipped', 'other', '']]);
  const h = hub(), builds = [{ number: 3, result: null, building: true, timestamp: 5 }, { number: 2, result: 'FAILURE', building: false, timestamp: 4, duration: 9 }], seen = [];
  const server = http.createServer((q, r) => {
    seen.push(q.url);
    const u = q.url.split('?')[0], say = (code, v) => { r.statusCode = code; r.end(typeof v === 'string' ? v : JSON.stringify(v)); };
    if (u === '/job/plain/api/json') return say(200, { name: 'plain', builds });
    if (u === '/job/many/api/json') return say(200, { jobs: [{ name: 'main' }, { name: 'feature%2Fx' }] });
    if (u === '/job/many/job/feature%252Fx/api/json') return say(200, { builds });
    if (u.endsWith('/2/consoleText')) return say(200, 'boom\n');
    return say(u.includes('closed') ? 403 : 404, 'no');
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${server.address().port}`;
  try {
    await withPath(h.bin, async () => {
      const got = await ci(h.work, 'main', `${at}/job/plain/`);
      assert.deepEqual(got.actions.items.map(r => [r.id, r.state, r.took]), [['12', 'passed', 60000]]);
      assert.deepEqual(got.jenkins.items.map(b => [b.id, b.state, b.url]), [['3', 'running', `${at}/job/plain/3/`], ['2', 'failed', `${at}/job/plain/2/`]]);
      assert.equal((await ci(h.work, 'feature/x', `${at}/job/many`)).jenkins.items.length, 2);
      assert.match((await ci(h.work, 'other', `${at}/job/many`)).jenkins.why, /no builds of other/);
      assert.match((await ci(h.work, 'main', `${at}/job/closed`)).jenkins.why, /\.netrc.*machine 127\.0\.0\.1/);
      assert.match((await ci(h.work, 'main', `${at}/job/none`)).jenkins.why, /does not know this job/);
      assert.equal((await log(h.work, 'main', `${at}/job/plain`, { kind: 'jenkins', id: '2' })).text, 'boom');
      assert.equal((await log(h.work, 'main', '', { kind: 'actions', id: '12' })).text, '== build, Test\nstarts\nboom\n##[error]exit 1');
      await assert.rejects(log(h.work, 'main', '', { kind: 'actions', id: '--web' }), /from the list/);
    });
  } finally { server.close(); server.closeAllConnections(); }
});

test('files: listed, read, saved only over what was opened, and never outside the folder', async () => {
  const work = repo(), out = path.join(temp(), 'secret.txt');
  put(out, 'secret'); put(path.join(work, '.gitignore'), 'skip\n'); put(path.join(work, 'skip/x'), ''); put(path.join(work, 'new.txt'), 'n\n'); put(path.join(work, 'run.sh'), '#!/bin/sh\r\n', 0o755); put(path.join(work, 'bin.dat'), Buffer.from([1, 0, 2])); put(path.join(work, 'latin.txt'), Buffer.from([0xe9]));
  fs.symlinkSync(out, path.join(work, 'link.txt'));
  const all = await files(work);
  assert.deepEqual(all.files, ['.gitignore', 'a.txt', 'bin.dat', 'latin.txt', 'link.txt', 'new.txt', 'run.sh']);
  assert.equal(all.changed['new.txt'], 'new');
  for (const bad of ['../x', '/etc/passwd', 'link.txt', '.git/config', '.GIT/config', '', 'a\0b']) assert.throws(() => read(work, bad), /folder|from the list/, bad);
  assert.throws(() => write(work, { path: 'link.txt', text: 'x', version: 'x' }), /not in this folder/);
  assert.deepEqual([read(work, 'bin.dat').note, read(work, 'latin.txt').note], ['binary', 'binary'], 'what cannot be written back as it was is not opened');
  const one = read(work, 'run.sh');
  assert.equal(one.text, '#!/bin/sh\r\n');
  const two = write(work, { path: 'run.sh', text: 'echo\r\n', version: one.version });
  assert.equal(fs.statSync(path.join(work, 'run.sh')).mode & 0o777, 0o755);
  put(path.join(work, 'run.sh'), 'an agent was here');
  assert.throws(() => write(work, { path: 'run.sh', text: 'mine', version: two.version }), e => e.status === 412);
  assert.equal(fs.readFileSync(path.join(work, 'run.sh'), 'utf8'), 'an agent was here');
  write(work, { path: 'run.sh', text: 'mine', version: two.version, force: true });
  assert.equal(fs.readFileSync(path.join(work, 'run.sh'), 'utf8'), 'mine');
  assert.throws(() => write(work, { path: 'a.txt', text: '', version: '' }), /already/);
  write(work, { path: 'deep/er/b.txt', text: 'b', version: '' });
  assert.equal(fs.readFileSync(path.join(work, 'deep/er/b.txt'), 'utf8'), 'b');
  assert.deepEqual(fs.readdirSync(work).filter(f => f.endsWith('.tmp')), []);
  put(path.join(work, 'a.txt'), 'one\n2\nthree\n');
  assert.match((await sides(work, 'a.txt')).diff, /@@ -1,3 \+1,3 @@\n one\n-two\n\+2\n three\n/);
  assert.match((await sides(work, 'new.txt')).diff, /@@ -0,0 \+1,1 @@\n\+n\n/);
  git(work, 'add', 'new.txt');
  assert.match((await sides(work, 'new.txt')).diff, /\n\+n\n/);
});

test('clusters: pods in words, and no secret of theirs passed on', async () => {
  const pod = (name, status, more = {}) => ({ kind: 'Pod', metadata: { name, creationTimestamp: '2026-01-01T00:00:00Z', ...more }, spec: { containers: [{ name: 'app', env: [{ name: 'KEY', value: 'hunter2' }] }] }, status });
  assert.deepEqual([
    podOf(pod('a', { phase: 'Running', containerStatuses: [{ ready: true, restartCount: 2 }] })), podOf(pod('b', { phase: 'Running', containerStatuses: [{ ready: false, restartCount: 9, state: { waiting: { reason: 'CrashLoopBackOff' } } }] })),
    podOf(pod('c', { phase: 'Pending', containerStatuses: [{ ready: false, state: { waiting: { reason: 'ContainerCreating' } } }] })), podOf(pod('d', { phase: 'Running' }, { deletionTimestamp: 'x' })),
  ].map(p => [p.name, p.status, p.state, `${p.ready}/${p.wanted}`, p.restarts]), [['a', 'Running', 'good', '1/1', 2], ['b', 'CrashLoopBackOff', 'bad', '0/1', 9], ['c', 'Pending', 'waiting', '0/1', 0], ['d', 'Stopping', 'waiting', '0/1', 0]]);
  const bin = path.join(temp(), 'bin'), all = { items: [{ kind: 'Deployment', metadata: { name: 'web' }, spec: { replicas: 2, template: { spec: { containers: [{ image: 'web:1' }] } } }, status: { readyReplicas: 1 } }, pod('web-1', { phase: 'Running', containerStatuses: [{ ready: true }] })] };
  put(path.join(bin, 'all'), JSON.stringify(all));
  put(path.join(bin, 'kubectl'), `#!/bin/sh\necho "$*" >> '${bin}/args'\ncase "$*" in\n*get-contexts*) printf 'dev\\nprod\\n';;\n*"get namespaces"*) echo '{"items":[{"metadata":{"name":"app"}}]}';;\n*"get deployments"*) cat '${bin}/all';;\n*logs*) echo hello;;\nesac\n`, 0o755);
  put(path.join(bin, 'az'), `#!/bin/sh\necho "az $*" >> '${bin}/args'\ncase "$*" in\n*"env list"*) echo '[{"name":"cae-dev","resourceGroup":"rg","id":"/subscriptions/s-1/x"}]';;\n*"containerapp list"*) echo '[{"name":"api","properties":{"runningStatus":"Running","configuration":{"ingress":{"fqdn":"api.example.com"}},"template":{"containers":[{"image":"api:2","env":[{"value":"hunter2"}]}],"scale":{"minReplicas":1,"maxReplicas":3}}}}]';;\n*logs*) echo hi;;\nesac\n`, 0o755);
  const kube = { kind: 'kubernetes', context: 'dev', namespace: 'app' }, cae = { kind: 'azure', environment: 'cae-dev', group: 'rg', subscription: 's-1' };
  await withPath(bin, async () => {
    assert.deepEqual([await choices({ kind: 'kubernetes' }), await choices({ kind: 'kubernetes', context: 'dev' })], [{ contexts: ['dev', 'prod'] }, { namespaces: ['app'] }]);
    const c = await cluster(kube);
    assert.deepEqual([c.workloads[0].state, c.workloads[0].image, c.pods.length], ['waiting', 'web:1', 1]);
    assert.doesNotMatch(JSON.stringify([c, await cluster(cae)]), /hunter2/);
    assert.equal((await logs(kube, { name: 'web-1', before: '1' })).text, 'hello\n');
    await assert.rejects(logs(kube, { name: '--all' }), /from the list/);
    assert.deepEqual(await choices({ kind: 'azure' }), { environments: [{ environment: 'cae-dev', group: 'rg', subscription: 's-1' }] });
    assert.deepEqual((await cluster(cae)).workloads.map(a => [a.name, a.state, a.url, a.least, a.most]), [['api', 'good', 'https://api.example.com', 1, 3]]);
    assert.equal((await logs(cae, { name: 'api' })).text, 'hi\n');
    assert.match(fs.readFileSync(path.join(bin, 'args'), 'utf8'), /--context=dev --namespace=app .*logs web-1 --all-containers=true --tail=600 --previous=true/);
  });
  await withPath('/nowhere', () => assert.rejects(cluster(cae), /az, is not installed/));
  assert.deepEqual(await cluster(undefined), { set: null });
});

test('the wall: one word for all checks, and only reviews asked of the user', async () => {
  const b = (name, state, commit) => ({ name, state, commit }), none = { items: [] };
  assert.deepEqual(verdict({ actions: { items: [b('CI', 'passed', 'b'), b('CI', 'failed', 'b'), b('Lint', 'running', 'b'), b('Old', 'failed', 'a')] }, jenkins: none }, { status: 'failed' }), { failed: 1, running: 1, passed: 1 }, 'the newest build of each name, of the last commit');
  assert.deepEqual(verdict({ actions: none, jenkins: none }, null), { failed: 0, running: 0, passed: 0 });
  const bin = temp();
  put(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" > '${bin}/args'\necho '{"total_count":51,"items":[{"number":7,"title":"Add x","user":{"login":"ann"},"repository_url":"https://api.github.com/repos/o/r","html_url":"https://github.com/o/r/pull/7","updated_at":"2026-01-02T00:00:00Z"}]}'\n`, 0o755);
  await withPath(bin, async () => {
    const r = await waiting(bin);
    assert.deepEqual([r.count, r.items[0].repo, r.items[0].author, r.items[0].number], [51, 'o/r', 'ann', 7]);
  });
  assert.match(fs.readFileSync(path.join(bin, 'args'), 'utf8'), /--method GET .*is:pr .*[^-]user-review-requested:@me/);
});
