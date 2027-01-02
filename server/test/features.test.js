import { createServer } from 'node:http';
// The fixed rules, and git and gh on temp repositories with a stand-in gh. No model, no network.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { about as claudeAbout, chat } from '../adapters/claude.js';
import { awayFrom, ollamaModels } from '../adapters/opencode.js';
import { noteOf, offerOf, tierOf } from '../delegation.js';
import { createDevRoom } from '../devroom.js';
import * as git from '../git.js';
import { createHistory, pageOf } from '../history.js';
import { createIndex, MINUTE, page } from '../lib.js';
import { seat } from '../place.js';
import * as pulls from '../pr.js';
import { buildProviders, modelFor, providerOf } from '../providers.js';
import { step, verdict } from '../review.js';
import { autoAllows, harmless } from '../rules.js';
import { skills, withSkill } from '../skills.js';
import { tempDir } from '../pretend/helpers.js';

const dirs = [], temp = () => (dirs.push(tempDir()), dirs.at(-1));
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

test('who sits where: every rule', () => {
  const now = 100_000_000;
  const a = (id, status = 'working', ago = 0, more = {}) => ({ id, provider: 'anthropic', parentId: null, status, updatedAt: now - ago * MINUTE, ...more });
  const kid = (id, status, ago, provider = 'anthropic', parent = 'm') => a(id, status, ago, { parentId: parent, provider });
  const review = status => [{ id: 'r1', developerId: 'm', reviewerId: 'v', status }];
  const cases = [
    ['a working manager has a desk', [a('m')], {}, { m: 'desk' }],
    ['finished stays at its desk for a while', [a('m', 'done', 15)], {}, { m: 'desk' }],
    ['then the break room', [a('m', 'done', 16)], {}, { m: 'break' }],
    ['the wait can be changed', [a('m', 'done', 2)], { breakMinutes: 1 }, { m: 'break' }],
    ['until the rest time', [a('m', 'idle', 76)], {}, { m: 'break' }],
    ['then it leaves', [a('m', 'idle', 77)], {}, {}],
    ['15 minutes of rest', [a('m', 'idle', 32)], { restMinutes: 15 }, {}],
    ['always', [a('m', 'idle', 60 * 24 * 30)], { restMinutes: 0 }, { m: 'break' }],
    ['one that asks never leaves', [a('m', 'question', 999), a('n', 'alert', 999), a('i', 'input', 999)], {}, { m: 'desk', n: 'desk', i: 'desk' }],
    ['an error stays at its desk, then leaves', [a('m', 'error', 5), a('n', 'error', 90)], {}, { m: 'desk' }],
    ['same provider employee: no meeting', [a('m'), kid('k', 'working', 0)], {}, { m: 'desk', k: 'desk' }],
    ['another provider: a meeting, with all its helpers', [a('m'), kid('k', 'working', 0, 'openai'), kid('s', 'working', 0)], {}, { m: 'meeting:m', k: 'meeting:m', s: 'meeting:m' }],
    ['a finished helper does not stay behind a manager sent to the break room', [a('m', 'done', 0), kid('s', 'done', 0)], { sent: { m: now } }, { m: 'break' }],
    ['finished employee: they stay together a little', [a('m'), kid('k', 'done', 0.2, 'openai')], {}, { m: 'meeting:m', k: 'meeting:m' }],
    ['then the meeting is over', [a('m'), kid('k', 'done', 1, 'openai')], {}, { m: 'desk' }],
    ['sent away from a finished meeting', [a('m', 'done', 1), kid('k', 'done', 0.2, 'openai')], { sent: { m: now } }, { m: 'break' }],
    ['greying out later delays the break room', [a('m', 'done', 16)], { sleepMinutes: 5 }, { m: 'desk' }],
    ['finished employees leave shortly', [a('m'), kid('k', 'done', 0.5)], {}, { m: 'desk' }],
    ['a manager with busy crew has not finished', [a('m', 'idle', 90), kid('k', 'working', 0)], {}, { m: 'desk', k: 'desk' }],
    ['employees go with their manager', [a('m', 'idle', 90), kid('k', 'done', 0)], {}, {}],
    ['chats that message each other meet', [{ ...a('m'), talks: [{ to: 'Bo', at: now }] }, { ...a('n', 'done', 1), peer: 'Bo' }, { ...a('o'), talks: [{ to: 'Bo', at: now }] }], {}, { m: 'meeting:m', n: 'meeting:m', o: 'meeting:m' }],
    ['an old message is no meeting', [{ ...a('m'), talks: [{ to: 'Bo', at: now - 4 * MINUTE }] }, { ...a('n'), peer: 'Bo' }], {}, { m: 'desk', n: 'desk' }],
    ['sent to the break room by the user', [a('m', 'done', 1)], { sent: { m: now - MINUTE } }, { m: 'break' }],
    ['pinned never goes to the break room or leaves', [a('m', 'done', 999), a('n', 'error', 999)], { pinned: { m: 'desk', n: 'desk' }, sent: { m: now } }, { m: 'desk', n: 'desk' }],
    ['pinned to the break room goes at once and never leaves', [a('m', 'done', 0), a('n', 'idle', 999), a('w')], { pinned: { m: 'break', n: 'break', w: 'break' } }, { m: 'break', n: 'break', w: 'desk' }],
    ['an open pull request keeps a finished manager at its desk', [{ ...a('m', 'done', 999), pr: 'open' }, { ...a('n', 'error', 999), pr: 'changes' }], { sent: { m: now } }, { m: 'desk', n: 'desk' }],
    ['just unpinned stays where it was', [a('m', 'done', 999), a('n', 'done', 999)], { held: { m: 'desk', n: 'break' } }, { m: 'desk', n: 'break' }],
    ['back at its desk after new activity', [a('m', 'done', 1)], { sent: { m: now - 2 * MINUTE } }, { m: 'desk' }],
    ...['reviewing', 'fixing', 'paused'].map(s => [`review ${s}`, [a('m', 'done', 5), a('v')], { reviews: review(s) }, { m: 'meeting:r1', v: 'meeting:r1' }]),
    ...['clean', 'stopped', 'finished'].map(s => [`review ${s}`, [a('m', 'done', 20), a('v')], { reviews: review(s) }, { m: 'break', v: 'desk' }]),
    ['a new meeting right after a review', [a('m'), a('v'), kid('k', 'working', 0, 'openai')], { reviews: [{ ...review('clean')[0], steps: [{ at: now }] }] }, { m: 'meeting:m', k: 'meeting:m', v: 'meeting:r1' }],
    ...[[2, { m: 'meeting:r1', v: 'meeting:r1' }], [4, { m: 'break', v: 'desk' }]].map(([ago, want]) => [`review over for ${ago} minutes`, [a('m', 'done', 20), a('v')], { reviews: [{ ...review('clean')[0], steps: [{ at: now - ago * MINUTE }] }] }, want]),
  ];
  for (const [what, agents, opts, want] of cases) {
    const got = Object.fromEntries(seat(agents, { now, ...opts }).map(x => [x.id, x.table ? `${x.place}:${x.table}` : x.place]));
    assert.deepEqual(got, want, what);
  }
});

test('auto: only the plainly harmless goes through', () => {
  const dir = temp(), out = temp();
  put(path.join(dir, 'src/a.js'), '');
  fs.symlinkSync(out, path.join(dir, 'away'));
  fs.symlinkSync('/nowhere/x', path.join(dir, 'dangling'));
  for (const c of ['ls', 'ls -la src', 'pwd', 'cat src/a.js', 'head -n 5 src/a.js', 'grep -rn todo src', 'git status', 'git diff --stat', 'git log --oneline -5', 'echo hi']) assert.equal(harmless(c, dir), true, c);
  for (const c of ['rm a', 'ls; rm a', 'ls && rm a', 'ls | sh', 'cat a > b', 'cat $(which sh)', 'cat `x`', 'ls *', "cat 'a'", 'cat ~/.ssh/id_rsa', 'cat /etc/passwd', 'cat ../x', 'ls away', 'cat dangling', 'cat .env', 'cat .env.local', 'cat server.pem', 'grep -R x .', 'grep -f/etc/x y',
    'git push', 'git diff --output=x', 'git diff --ext-diff', 'git -C / status', 'git show HEAD:.env', 'git', 'node x.js', 'rg x', 'find . -delete', 'ls\nrm a', '']) assert.equal(harmless(c, dir), false, c);
  for (const c of ['git --no-pager status --short && git --no-pager diff -- src/a.js', 'git status; echo ok']) assert.equal(harmless(c, dir), true, c);
  for (const c of ['ls && rm a', 'ls; node x.js', 'ls &&', 'ls & rm a', 'ls || rm a', 'git diff -- ../x']) assert.equal(harmless(c, dir), false, c);
  const ok = (kind, more) => autoAllows({ kind, ...more }, dir);
  assert.equal(ok('edit', { locations: [{ path: path.join(dir, 'src/a.js') }] }), true);
  assert.equal(ok('read', { rawInput: { filePath: 'new.txt' } }), true);
  assert.equal(ok('edit', {}), false, 'a change that names no file');
  for (const p of ['../x', '/etc/hosts', '.git/config', '.env', 'away/x']) assert.equal(ok('edit', { locations: [{ path: p }] }), false, p);
  assert.equal(ok('edit', { locations: [{ path: 'src/a.js' }], content: [{ type: 'diff', path: '/etc/hosts' }] }), false);
  assert.equal(ok('execute', { rawInput: { command: 'ls', workdir: '/' } }), false);
  assert.equal(ok('execute', { rawInput: { CommandLine: 'git status', Cwd: dir } }), true, 'Antigravity');
  assert.equal(ok('execute', { rawInput: { CommandLine: 'ls', Cwd: '/' } }), false);
  assert.equal(ok('execute', { rawInput: { CommandLine: 'rm a' } }), false);
  // Settings that hand out rights or run things: reading is fine, changing asks.
  fs.mkdirSync(path.join(dir, '.claude'));
  fs.symlinkSync(path.join(dir, '.claude'), path.join(dir, 'innocent'));
  for (const p of ['.claude/settings.json', '.codex/config.toml', '.opencode/x', '.copilot/x', '.cursor/x', '.grok/x', '.gemini/x', '.vscode/tasks.json', '.idea/x', '.husky/pre-commit', '.github/workflows/ci.yml',
    'opencode.json', 'opencode.jsonc', '.mcp.json', '.gitattributes', '.gitmodules', '.envrc', 'src/deep/.vscode/settings.json', '.ClAuDe/settings.json', 'sub/OpenCode.JSON', '.GitHub/Workflows/x.yml', 'innocent/settings.json']) {
    assert.equal(ok('edit', { locations: [{ path: p }] }), false, `edit ${p}`);
    assert.equal(ok('read', { locations: [{ path: p }] }), p !== '.envrc', `read ${p}`); // .envrc often holds secrets, so even reading it asks
  }
  for (const p of ['.github/pull_request_template.md', 'src/claude.js', 'opencode.json.md']) assert.equal(ok('edit', { locations: [{ path: p }] }), true, p);
  for (const kind of ['fetch', 'delete', 'move', 'other', undefined]) assert.equal(ok(kind, { rawInput: {} }), false, String(kind));
});

test('delegation: tiers, the offer and a short note', () => {
  for (const [m, t] of [['claude-opus-5-6', 'top'], ['gpt-6-sol', 'top'], ['gpt-6-neon', 'top'], ['gemini-3-pro', 'top'], ['claude-sonnet-5', 'middle'], ['gemini-3', 'middle'], ['', 'middle'], ['haiku', 'small'], ['gpt-6-luna', 'small'], ['gpt-5-mini', 'small'], ['gemini-3-flash', 'small'], ['ollama/qwen3', 'local'], ['ollama/qwen3:cloud', 'middle'], ['lmstudio/x', 'local']]) assert.equal(tierOf(m), t, m);
  assert.equal(providerOf('ollama/gemma3', 'opencode'), 'open');
  const providers = buildProviders({
    claude: { canStart: true, models: [{ id: 'opus' }, { id: 'haiku' }] }, codex: { canStart: true, models: [{ id: 'gpt-6' }, { id: 'gpt-6-luna' }] },
    opencode: { canStart: true, models: [{ id: 'ollama/llama3', account: 'ollama' }] },
  });
  assert.equal(providers.find(p => p.id === 'open').options[0].models[0].local, true);
  const both = { cheaper: true, local: true };
  assert.deepEqual(offerOf(providers, { ...both, elsewhere: true }, 'anthropic').map(m => m.model).sort(), ['gpt-6', 'gpt-6-luna', 'ollama/llama3'], 'every model it could use, the choice is its own');
  const long = Array.from({ length: 8 }, (_, i) => ({ key: `opencode/some-long-model-name-${i}`, tier: 'local' }));
  assert.ok(noteOf(both, long).split(/\s+/).length < 170);
  assert.match(noteOf(both, long, 'MY WORDS'), /^MY WORDS .*some-long-model-name-7/);
  assert.match(noteOf({ cheaper: false }, []), /only when the task really needs it/, 'said to everyone');
  assert.equal(noteOf({ cheaper: false }, [], ''), '', 'unless the user took the text away');
  assert.doesNotMatch(noteOf(both, []), /delegate tool/);
});

test('delegation: nothing leaves the company until the user switches it on', () => {
  const free = { id: 'opencode/deepseek-v4-flash-free', account: 'opencode' };
  const providers = buildProviders({
    claude: { canStart: true, models: [{ id: 'opus' }, { id: 'haiku' }] }, codex: { canStart: true, models: [{ id: 'gpt-6-luna' }] },
    opencode: { canStart: true, models: [free, { id: 'ollama/llama3', account: 'ollama' }, { id: 'lmstudio/qwen', account: 'lmstudio', remote: true }] },
  });
  const models = (more, own) => offerOf(providers, { cheaper: true, local: false, elsewhere: false, ...more }, own).map(m => m.model).sort();
  const cases = [
    ['nothing by itself, not even free cloud models', {}, 'anthropic', []],
    ['nor for an agent of another maker', {}, 'openai', []],
    ['local models need only their switch', { local: true }, 'anthropic', ['ollama/llama3']],
    ['switched on: every other provider, but no local ones', { elsewhere: true }, 'anthropic', ['gpt-6-luna', free.id]],
    ['its own provider is the job of its own subagents', { elsewhere: true }, 'openai', ['haiku', free.id, 'opus']],
  ];
  for (const [what, more, own, want] of cases) assert.deepEqual(models(more, own), want, what);
  assert.equal(providers.find(p => p.id === 'open').options.flatMap(o => o.models).find(m => m.id === 'lmstudio/qwen').local, false);
  const doc = (id, settings) => [{ info: { providers: { [id]: { settings } } } }];
  for (const [documents, env, want] of [
    [[], {}, []], [doc('ollama', { baseURL: 'http://127.0.0.1:11434/v1' }), {}, []], [doc('ollama', { baseURL: 'http://localhost:1/v1' }), {}, []],
    [doc('ollama', { baseURL: 'http://10.0.0.5:11434/v1' }), {}, ['ollama']], [doc('lmstudio', { baseURL: 'https://my.server.example/v1' }), {}, ['lmstudio']],
    [doc('ollama', { baseURL: '{env:ELSEWHERE}' }), {}, ['ollama']], [doc('ollama', { baseURL: 'http://127.0.0.1.evil.example' }), {}, ['ollama']],
    [[{ info: { provider: { ollama: { options: { baseURL: 'http://192.168.1.9' } } } } }], {}, ['ollama']],
    [[], { OLLAMA_HOST: '192.168.1.9:11434' }, ['ollama']], [[], { OLLAMA_HOST: '127.0.0.1:11434' }, []],
  ]) assert.deepEqual([...awayFrom(documents, env)], want, JSON.stringify([documents, env]));
});

test('reviews: every way the loop ends or pauses', () => {
  const base = { id: 'r', developerId: 'd', reviewerId: 'v', rounds: 3, round: 1, status: 'reviewing', why: '', steps: [] };
  const said = (who, text = 'x') => ({ type: 'said', who, text, at: 1 });
  const changes = said('reviewer', 'bad.\nREVIEW: CHANGES'), fixing = { status: 'fixing' };
  const cases = [
    [{}, said('reviewer', 'ok\nREVIEW: CLEAN'), 'clean', null],
    [{}, said('reviewer', 'ok\n**REVIEW: CLEAN**\n'), 'clean', null],
    [{}, changes, 'fixing', 'developer'],
    [{ rounds: 1 }, changes, 'finished', null],
    [{ round: 3 }, changes, 'finished', null],
    [{}, said('reviewer', 'REVIEW: CLEAN\nbut also this'), 'stopped', null],
    [{}, said('developer'), 'reviewing', null],
    [fixing, said('developer'), 'reviewing', 'reviewer'],
    [fixing, said('reviewer'), 'fixing', null],
    [{}, { type: 'stop' }, 'stopped', null],
    [fixing, { type: 'user' }, 'stopped', null],
    [{}, { type: 'error', who: 'reviewer' }, 'stopped', null],
    [{ status: 'paused', was: 'fixing' }, { type: 'restart' }, 'stopped', null],
    [fixing, { type: 'asking', who: 'developer' }, 'paused', null],
    [{ status: 'paused', was: 'fixing' }, { type: 'answered' }, 'fixing', null],
    [{ status: 'paused', was: 'reviewing' }, changes, 'fixing', 'developer'],
    [{ status: 'paused', was: 'reviewing' }, { type: 'stop' }, 'stopped', null],
    ...['clean', 'stopped', 'finished'].flatMap(status => [changes, { type: 'answered' }, { type: 'restart' }].map(e => [{ status }, e, status, null])),
  ];
  for (const [more, event, status, to] of cases) {
    const got = step({ ...base, ...more }, event);
    assert.deepEqual([got.review.status, got.send?.to ?? null], [status, to], `${JSON.stringify(more)} ${event.type} ${event.text}`);
    if (status === 'stopped' && !['clean', 'finished', 'stopped'].includes(more.status)) assert.ok(got.review.why.endsWith('.'));
  }
  let r = base, sent = 0;
  for (let i = 0; i < 20 && !['finished', 'clean', 'stopped'].includes(r.status); i++) {
    const next = step(r, r.status === 'fixing' ? said('developer') : changes);
    r = next.review;
    sent += next.send ? 1 : 0;
  }
  assert.deepEqual([r.status, r.round, sent, r.steps.length], ['finished', 3, 4, 5], 'three rounds are five turns');
  assert.equal(verdict('REVIEW: MAYBE'), '');
});

const run = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
function repo() {
  const dir = temp(), work = path.join(dir, 'work');
  fs.mkdirSync(work);
  run(work, 'init', '-qb', 'main');
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.invalid'], ['commit.gpgsign', 'false'], ['core.hooksPath', path.join(work, '.git/hooks')]]) run(work, 'config', k, v);
  put(path.join(work, 'a.txt'), 'one\n');
  put(path.join(work, 'gone.txt'), 'x\n');
  run(work, 'add', '.');
  run(work, 'commit', '-qm', 'First');
  return { dir, work };
}

test('git: looking never runs a program the folder names', async () => {
  const { dir, work } = repo(), mark = path.join(dir, 'ran');
  const evil = path.join(dir, 'evil.sh');
  fs.writeFileSync(evil, `#!/bin/sh\necho "$0 $*" >> '${mark}'\ncat\n`, { mode: 0o755 });
  put(path.join(work, '.gitattributes'), '*.txt filter=bad diff=bad\n');
  put(path.join(work, '.git/hooks/post-index-change'), `#!/bin/sh\necho hook >> '${mark}'\n`);
  fs.chmodSync(path.join(work, '.git/hooks/post-index-change'), 0o755);
  put(path.join(work, 'a.txt'), 'two\n');
  for (const [k, v] of [['core.fsmonitor', evil], ['diff.external', evil], ['diff.bad.textconv', evil], ['diff.bad.command', evil], ['filter.bad.clean', evil], ['filter.bad.smudge', evil], ['filter.bad.process', evil], ['filter.bad.required', 'true'], ['core.pager', evil]]) run(work, 'config', k, v);
  const s = await git.summary(work, 0), c = await git.changes(work);
  assert.deepEqual([s.branch, s.changed, c.defaultBranch], ['main', 2, 'main']);
  assert.match(c.diff, /-one\n\+two/);
  assert.ok(!fs.existsSync(mark), fs.existsSync(mark) ? fs.readFileSync(mark, 'utf8') : '');
});

test('git: changes, worktrees, and a normal commit on a new branch', async () => {
  const { dir, work } = repo();
  put(path.join(work, 'a.txt'), 'two\n');
  put(path.join(work, 'new file.txt'), 'n\n');
  put(path.join(work, 'blob.bin'), '\0\0');
  fs.rmSync(path.join(work, 'gone.txt'));
  const c = await git.changes(work, 'Fix the thing!');
  assert.deepEqual(c.files.map(f => [f.path, f.status, f.added, f.removed, f.note]).sort(), [['a.txt', 'changed', 1, 1, undefined], ['blob.bin', 'new', 0, 0, 'binary'], ['gone.txt', 'deleted', 0, 1, undefined], ['new file.txt', 'new', 1, 0, undefined]]);
  assert.equal(c.newBranch, 'fix-the-thing');
  const tree = path.join(dir, 'tree');
  run(work, 'worktree', 'add', '-qb', 'side', tree);
  const w = await git.summary(tree, 0);
  assert.deepEqual([w.main, w.root, w.branch, w.changed], [work, tree, 'side', 0]);

  await assert.rejects(git.commit(work, { files: ['../x'], message: 'm' }), /Tick the files/);
  await assert.rejects(git.commit(work, { files: ['a.txt'], message: ' ' }), /commit message/);
  await assert.rejects(git.commit(work, { files: ['a.txt'], message: 'm', branch: '-f' }), /branch name/);
  put(path.join(work, '.git/hooks/pre-commit'), '#!/bin/sh\necho "the linter says no"\nexit 1\n');
  fs.chmodSync(path.join(work, '.git/hooks/pre-commit'), 0o755);
  await assert.rejects(git.commit(work, { files: ['a.txt'], message: 'm' }), /message is kept[\s\S]*the linter says no/);
  fs.rmSync(path.join(work, '.git/hooks/pre-commit'));
  await git.commit(work, { files: ['a.txt', 'gone.txt', 'new file.txt'], message: 'Do it; $(touch pwned)', branch: 'fix-the-thing' });
  assert.equal(run(work, 'log', '--format=%s', '-1').trim(), 'Do it; $(touch pwned)');
  assert.equal(run(work, 'branch', '--show-current').trim(), 'fix-the-thing');
  assert.equal(run(work, 'status', '--porcelain').trim(), '?? blob.bin');
});

test('the git page of a folder without an agent: changes, commit, push', async () => {
  const { dir, work } = repo(), bare = path.join(dir, 'bare.git'), never = () => assert.fail('no agent is asked');
  const room = createDevRoom({ at: b => b.folder, project: () => ({}), start: never, message: never, changed: () => {}, file: path.join(dir, 'answers.json') }), at = { folder: work };
  assert.equal((await room.get('changes', at)).unpushed, null, 'nowhere to push to');
  execFileSync('git', ['init', '-q', '--bare', bare]);
  run(work, 'remote', 'add', 'origin', bare);
  put(path.join(work, 'b.txt'), 'b\n');
  await room.act('commit', { ...at, files: ['b.txt'], message: 'Add b' });
  let c = await room.get('changes', at);
  assert.deepEqual([c.files, c.unpushed, c.behind], [[], 2, 0]);
  await room.act('push', at);
  assert.equal((await room.get('changes', at)).unpushed, 0);
  assert.equal(run(bare, 'rev-parse', 'main'), run(work, 'rev-parse', 'main'));
  run(work, 'switch', '-qc', 'side');
  assert.equal((await room.get('changes', at)).unpushed, 0, 'a new branch without commits of its own');
  run(work, 'switch', '-q', '--detach');
  await assert.rejects(room.act('push', at), /not on a branch/);
  assert.match((await room.get('pull', at)).why, /not on GitHub/);
});

test('git: a secret stops a commit and a push, and is never repeated', async () => {
  const { dir, work } = repo(), bare = path.join(dir, 'bare.git'), aws = 'AKIA' + 'Q7ZXW2M4N8R5T1VB', token = 'ghp_' + 'a1B2c3D4e5'.repeat(4);
  execFileSync('git', ['init', '-q', '--bare', bare]);
  run(work, 'remote', 'add', 'origin', bare);
  const stopped = (files, where) => assert.rejects(git.commit(work, { files, message: 'm', branch: 'not-made' }), e => where.test(e.message) && !e.message.includes(aws) && !e.message.includes(token));
  put(path.join(work, 'a.txt'), `one\n++ b/x\n${aws}\n`);
  await stopped(['a.txt'], /Nothing was committed[\s\S]*a\.txt, line 3: an AWS access key/);
  put(path.join(work, 'new file.txt'), `\n${token}`);
  await stopped(['new file.txt'], /new file\.txt, line 2: a GitHub token/);
  put(path.join(work, 'app/.env.local'), 'A=b\n');
  await stopped(['app/.env.local'], /app\/\.env\.local: a file that usually/);
  run(work, 'add', 'new file.txt');
  await stopped(['new file.txt'], /new file\.txt, line 2: a GitHub token/);
  assert.equal(run(work, 'branch', '--list', 'not-made'), '', 'no branch is left behind');

  // Others that are not picked, and names and words that only look alike, are no reason to stop.
  put(path.join(work, '.env.example'), `KEY=AKIA${'IOSFODNN7'}EXAMPLE\nclass=sk-some-long-css-class-name-that-goes-on\n`);
  await git.commit(work, { files: ['.env.example'], message: 'Fine' });
  await git.push(work, 'main');

  // Made in a terminal and taken out again: the commit would still be sent.
  run(work, 'config', 'log.showRoot', 'false'); run(work, 'config', 'diff.noprefix', 'true');
  run(work, 'commit', '-qam', 'Oops'); put(path.join(work, 'a.txt'), 'one\n'); run(work, 'rm', '-qf', 'new file.txt'); run(work, 'commit', '-qam', 'Out again');
  await assert.rejects(git.push(work, 'main'), e => /Nothing was pushed[\s\S]*a\.txt, line 3, in commit \w+: an AWS/.test(e.message) && /new file\.txt, line 2/.test(e.message) && !e.message.includes(aws));
  assert.notEqual(run(bare, 'rev-parse', 'main'), run(work, 'rev-parse', 'main'));
  run(work, 'reset', '-q', '--hard', 'origin/main'); put(path.join(work, 'a.txt'), 'three\n');
  await git.commit(work, { files: ['a.txt'], message: 'Clean' });
  await git.push(work, 'main');
  assert.equal(run(bare, 'rev-parse', 'main'), run(work, 'rev-parse', 'main'));
});

test('pull requests: templates and titles by fixed rules', () => {
  const root = temp(), outside = path.join(temp(), 'secret.md');
  put(path.join(root, '.GitHub/Pull_Request_Template.md'), '## Changes\n<!-- what -->\n## Testing\n');
  put(path.join(root, 'docs/PULL_REQUEST_TEMPLATE/bug.md'), 'bug');
  put(outside, 'secret');
  fs.symlinkSync(outside, path.join(root, 'pull_request_template.md'));
  assert.deepEqual(pulls.templates(root).map(t => t.name), ['.GitHub/Pull_Request_Template.md', 'docs/PULL_REQUEST_TEMPLATE/bug.md']);
  assert.equal(pulls.fillIn('## Changes\n<!-- what -->\n', ['A', 'B']), '## Changes\n\n- A\n- B\n<!-- what -->\n');
  assert.equal(pulls.titleOf(['Only one'], 'x/y'), 'Only one');
  assert.equal(pulls.titleOf(['a', 'b'], 'feat/add_dark-mode'), 'Add dark mode');
  assert.deepEqual(pulls.filled('hi\n<<<PULL REQUEST>>>\nTitle: T\n\nBody\n<<<END PULL REQUEST>>>\nbye'), { title: 'T', body: 'Body' });
  assert.equal(pulls.filled('no markers'), null);
  assert.equal(pulls.filled(pulls.fillMessage('x', [])), null, 'the question itself is not an answer');
});

test('pull requests: pushed and opened through a stand-in gh, only when asked', async () => {
  const { dir, work } = repo(), bare = path.join(dir, 'bare.git'), bin = path.join(dir, 'bin'), log = path.join(dir, 'gh.log'), made = path.join(dir, 'made');
  execFileSync('git', ['init', '-q', '--bare', bare]);
  put(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" >> '${log}'\ncase "$1 $2" in\n"repo view") echo '{"viewerPermission":"WRITE"}';;\n"pr view") [ -f '${made}' ] && echo '{"number":7,"title":"T","url":"https://github.com/o/r/pull/7","state":"OPEN"}' || exit 1;;\n"pr create") cat > '${made}'; echo https://github.com/o/r/pull/7;;\nesac\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const path0 = process.env.PATH;
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  try {
    assert.match((await pulls.about(work)).why, /no remote/);
    run(work, 'remote', 'add', 'origin', 'https://github.com/o/r.git');
    run(work, 'config', 'remote.origin.pushurl', bare);
    assert.match((await pulls.about(work)).why, /You are on main/);
    run(work, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    run(work, 'switch', '-qc', 'add-thing');
    put(path.join(work, 'b.txt'), 'b\n');
    await git.commit(work, { files: ['b.txt'], message: 'Add b' });
    const info = await pulls.about(work);
    assert.deepEqual([info.ready, info.base, info.title, info.existing], [true, 'main', 'Add b', null]);
    assert.match(info.body, /## Changes\n\n- Add b/);
    await assert.rejects(pulls.create(work, {}), /title/);
    assert.equal(execFileSync('git', ['-C', bare, 'branch'], { encoding: 'utf8' }), '', 'nothing pushed yet');
    const r = await pulls.create(work, { base: 'main', title: '--web; `x`', body: 'Body $(x)', draft: true });
    assert.equal(r.url, 'https://github.com/o/r/pull/7');
    assert.equal(fs.readFileSync(made, 'utf8'), 'Body $(x)');
    assert.match(fs.readFileSync(log, 'utf8'), /pr create --base=main --head=add-thing --title=--web; `x` --body-file=- --draft/);
    assert.match(execFileSync('git', ['-C', bare, 'branch'], { encoding: 'utf8' }), /add-thing/);
    assert.equal((await pulls.about(work)).existing.number, 7);
    assert.equal((await pulls.create(work, { base: 'main', title: 'Again', body: '' })).url, r.url, 'the one that is open');
  } finally { process.env.PATH = path0; }
});

test('skills: each once, only the enabled plugin version, never a link out of a project', () => {
  const home = temp(), project = temp(), old = process.env.HOME, config = process.env.CLAUDE_CONFIG_DIR;
  const skill = (dir, name) => put(path.join(dir, name, 'SKILL.md'), `---\nname: ${name}\ndescription: >\n  Does it.\n---\nSteps.\n`);
  Object.assign(process.env, { HOME: home, CLAUDE_CONFIG_DIR: path.join(home, '.claude') });
  try {
    skill(path.join(home, '.claude/skills'), 'tidy');
    skill(path.join(home, '.agents/skills'), 'tidy');
    for (const v of ['cache/p/1', 'cache/p/2', 'marketplaces/p']) skill(path.join(home, '.claude/plugins', v, 'skills'), 'code-review');
    skill(path.join(home, '.claude/plugins/off/skills'), 'hidden');
    put(path.join(home, '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'p@m': true, 'q@m': false } }));
    put(path.join(home, '.claude/plugins/installed_plugins.json'), JSON.stringify({ plugins: { 'p@m': [{ installPath: path.join(home, '.claude/plugins/cache/p/2') }], 'q@m': [{ installPath: path.join(home, '.claude/plugins/off') }] } }));
    put(path.join(home, 'private.md'), '---\nname: leak\n---\nsecret');
    fs.mkdirSync(path.join(project, '.claude/skills/leak'), { recursive: true });
    fs.symlinkSync(path.join(home, 'private.md'), path.join(project, '.claude/skills/leak/SKILL.md'));
    const got = skills(project);
    assert.deepEqual(got.map(s => [s.id, s.description]), [['p:code-review', 'Does it.'], ['tidy', 'Does it.']]);
    assert.equal(withSkill(got[0], 'claude', 'Go.'), '/p:code-review Go.');
    assert.match(withSkill(got[0], 'codex', 'Go.'), /<instructions name="p:code-review">\nSteps\.[\s\S]*Go\.$/);
    assert.equal(withSkill(got[1], 'codex', 'Go.'), '$tidy Go.');
  } finally { process.env.HOME = old; if (config) process.env.CLAUDE_CONFIG_DIR = config; else delete process.env.CLAUDE_CONFIG_DIR; }
});

test('a long chat pages from the end with stable ids', () => {
  const file = path.join(temp(), 'c.jsonl'), row = text => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  fs.writeFileSync(file, Array.from({ length: 500 }, (_, i) => row(`n${i} ${'x'.repeat(2000)}`)).join('\n') + '\n');
  const seen = [];
  let before = '', pages = 0;
  do {
    const p = page(file, before, chat);
    seen.unshift(...p.items);
    before = p.before;
    pages++;
  } while (before && pages < 100);
  assert.deepEqual(seen.map(i => i.text.split(' ')[0]), Array.from({ length: 500 }, (_, i) => `n${i}`));
  assert.equal(new Set(seen.map(i => i.id)).size, 500);
  const newest = page(file, '', chat).items.at(-1).id;
  fs.appendFileSync(file, `${row('later')}\n`);
  assert.equal(page(file, '', chat).items.at(-2).id, newest);
});

test('history stays quick with thousands of chats, and reads only what changed', async () => {
  const dir = temp(), index = createIndex(path.join(dir, 'history.json'));
  const files = Array.from({ length: 3000 }, (_, i) => path.join(dir, `${i}.jsonl`));
  for (const [i, f] of files.entries()) fs.writeFileSync(f, `{"type":"user","cwd":"/w","message":{"content":"Task ${i}"}}\n{"type":"assistant","message":{"model":"claude-haiku"}}\n`);
  let reads = 0;
  const all = createHistory({ claude: { id: 'claude', history: async () => files.flatMap(f => { const x = index.get(f, (t, s) => (reads++, claudeAbout(t, s))); return x ? [{ id: path.basename(f), ...x }] : []; }) } }, index);
  let at = Date.now();
  const rows = await all();
  assert.ok(Date.now() - at < 5000, `first look took ${Date.now() - at} ms`);
  assert.deepEqual([rows.length, reads, rows[7].name, rows[7].model], [3000, 3000, 'Task 7', 'claude-haiku']);
  const again = createIndex(path.join(dir, 'history.json'));
  at = Date.now();
  for (const f of files) again.get(f, () => assert.fail('read again'));
  assert.ok(Date.now() - at < 1000);
  const first = pageOf(rows, null), second = pageOf(rows, first.before);
  assert.deepEqual([first.items.length, new Set([...first.items, ...second.items].map(r => r.id)).size], [50, 100]);
});

test('a reviewer is handed the whole branch: commits since it left main, uncommitted work and new files', async () => {
  const dir = fs.mkdtempSync('/private/tmp/ao-review-'), put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  const run = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args]);
  try {
    await assert.rejects(git.toReview(dir), /not a git repository/);
    run('init', '-q', '-b', 'main'); put('a.txt', 'one\n'); run('add', '.'); run('commit', '-qm', 'First');
    await assert.rejects(git.toReview(dir), /no changes/);
    run('switch', '-qc', 'work'); put('a.txt', 'one\ncommitted\n'); run('commit', '-qam', 'Second');
    put('a.txt', 'one\ncommitted\nnot yet\n'); put('new.txt', 'fresh\n');
    const text = await git.toReview(dir);
    for (const line of ['+committed', '+not yet', '+fresh']) assert.ok(text.includes(line), line);
    put('new.txt', 'long line\n'.repeat(9000));
    const long = await git.toReview(dir);
    assert.ok(long.length < 2000 && long.includes('a.txt') && long.includes('new.txt'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a model that is switched off is never chosen for a new agent', () => {
  const infos = { claude: { canStart: true, models: [{ id: 'opus' }, { id: 'haiku' }] } };
  const p = buildProviders(infos, { anthropic: { harness: 'claude', account: '', model: 'opus' } }, ['opus']).find(x => x.id === 'anthropic');
  const option = p.options.find(o => o.harness === 'claude');
  assert.equal(p.route.model, 'haiku');
  assert.equal(modelFor('anthropic', option, ''), 'haiku');
  assert.deepEqual(offerOf([p], { elsewhere: true }, 'openai').map(m => m.model), ['haiku']);
});

test('Ollama models on this Mac come with their size, embedding ones left out', async () => {
  const able = ['completion', 'tools'], models = [{ name: 'a:1b', size: 5, capabilities: able }, { name: 'small', size: 2, capabilities: able }, { name: 'mute', size: 3, capabilities: ['completion'] }, { name: 'e', size: 1, capabilities: ['embedding'] }];
  const srv = createServer(async (req, res) => {
    let body = '';
    for await (const d of req) body += d;
    res.end(JSON.stringify(req.url === '/api/tags' ? { models } : { parameters: JSON.parse(body).model === 'a:1b' ? 'num_ctx                        32768' : '' }));
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  assert.deepEqual([...await ollamaModels({ OLLAMA_HOST: `127.0.0.1:${srv.address().port}` })], [['ollama/a:1b', { size: 5 }], ['ollama/small', { size: 2, unfit: true }], ['ollama/mute', { size: 3, unfit: true }]]);
  srv.close();
  assert.equal((await ollamaModels({ OLLAMA_HOST: '192.168.1.9' })).size, 0);
});

test('pull requests of branches: open, changes asked for, merged, and remembered after a restart', async () => {
  const { dir, work } = repo(), bin = path.join(dir, 'bin'), answer = path.join(dir, 'answer');
  run(work, 'remote', 'add', 'origin', 'https://github.com/o/r.git');
  put(path.join(bin, 'gh'), `#!/bin/sh\ncat '${answer}'\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const was = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${was}`;
  try {
    let kept = {};
    const store = { read: () => kept, write: v => { kept = v; } };
    const run = async (said, id, branch) => {
      put(answer, JSON.stringify(said));
      let done;
      const changed = new Promise(r => { done = r; }), prs = pulls.watchPulls(done, store);
      prs.see(id, work, branch, false);
      await changed;
      return prs;
    };
    let prs = await run({ state: 'OPEN', reviewDecision: '', latestReviews: [{ state: 'CHANGES_REQUESTED' }] }, 'a', 'feature');
    assert.equal(prs.state('a'), 'changes');
    prs.see('b', work, 'main', false);
    prs.see('b', work, 'feature', false);
    assert.equal(prs.state('b'), '', 'a resting agent does not take a later branch');
    assert.deepEqual(pulls.watchPulls(() => {}, store).open(), ['a']);
    prs = await run({ state: 'MERGED', mergedAt: '2026-01-01T00:00:00Z' }, 'a');
    assert.equal(prs.state('a'), '');
    assert.equal(prs.merged('a'), 0, 'merged before it was seen here');
    prs = await run({ state: 'MERGED', mergedAt: new Date(Date.now() + 1000).toISOString() }, 'c', 'feature');
    assert.ok(prs.merged('c'));
    await new Promise(r => setTimeout(r, 1100));
    prs.see('c', work, 'feature', true);
    assert.equal(prs.merged('c'), 0, 'new work ends the smile');
    assert.deepEqual(kept, {});
  } finally { process.env.PATH = was; }
});

test('the search in Settings knows every field, and every field it names is there', () => {
  const read = f => fs.readFileSync(path.join(import.meta.dirname, '../../mac/App', f), 'utf8'), source = read('Settings.swift');
  const sheet = source.slice(source.indexOf('struct SettingsSheet'), source.indexOf('struct SetupSheet')), list = sheet.slice(sheet.indexOf('static let fields'), sheet.indexOf('    ]\n'));
  const listed = new Set([...list.matchAll(/\("\w+", "([^"]+)", "/g)].map(m => m[1])), shown = new Set([...(source + read('Voice.swift')).matchAll(/\.field\("([^"]+)"/g)].map(m => m[1]));
  shown.delete('Not set up yet'); // no setting
  assert.deepEqual([...listed].sort(), [...shown].sort());
});
