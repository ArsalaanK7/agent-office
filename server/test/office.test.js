// The whole server with stand-in tools: nothing but the user's own requests reaches a model, names, auto,
// history, reviews and the pull request text.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { after, before, test } from 'node:test';
import { sleep, startOffice, tempDir, until } from '../pretend/helpers.js';

let office, home, work, calls;
const modelCalls = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '').split('\n').filter(l => / model/.test(l));
const git = (...args) => execFileSync('git', ['-C', work, ...args]);
const get = async p => { const r = await office.call('GET', `/api${p}`); assert.equal(r.status, 200, `${p} ${r.text}`); return r.json; };
const OLD = 'claude:11111111-1111-4111-8111-111111111111';

before(async () => {
  home = tempDir();
  work = path.join(home, 'work');
  calls = path.join(home, 'calls');
  const bin = path.join(home, 'bin');
  fs.mkdirSync(work);
  fs.mkdirSync(bin);
  const script = (name, text) => fs.writeFileSync(path.join(bin, name), text, { mode: 0o755 });
  for (const t of ['claude', 'codex', 'copilot', 'opencode']) script(t, `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' ${t} "$@"\n`);
  script('shell', `#!/bin/sh\n[ "$1" = -c ] && exec /bin/sh "$@"\nprintf '<path>${bin}:/usr/bin:/bin</path>'\n`);
  git('init', '-qb', 'main');
  git('-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'First', '--allow-empty');
  fs.writeFileSync(path.join(work, 'a.txt'), 'a\n');
  const env = { HOME: home, SHELL: path.join(bin, 'shell'), PATH: '/usr/bin:/bin', FAKE_CALLS: calls, FAKE_MODELS: 'github-copilot/gpt-5,ollama/llama3,opencode/big-pickle-free', AGENT_OFFICE_HOME: path.join(home, 'office') };
  // A chat left behind by Claude Code, two hours old.
  const chats = path.join(home, '.claude/projects', work.replace(/[^a-zA-Z0-9]/g, '-')), old = new Date(Date.now() - 2 * 3600_000);
  fs.mkdirSync(chats, { recursive: true });
  const file = path.join(chats, `${OLD.slice(7)}.jsonl`);
  fs.writeFileSync(file, `{"type":"user","cwd":${JSON.stringify(work)},"message":{"content":"Old task from the terminal"}}\n{"type":"assistant","message":{"model":"claude-haiku-4","content":[{"type":"text","text":"Old answer"}]}}\n`);
  fs.utimesSync(file, old, old);
  office = await startOffice(env);
  await until('the tools', async () => (await office.state()).harnesses.length === 6);
});
after(async () => { await office.stop(); fs.rmSync(home, { recursive: true, force: true }); });

test('opening and using every screen calls no model', async () => {
  assert.ok(!(await get('/state')).agents.some(a => a.id === OLD), 'older than the rest time');
  const h = await get('/history');
  assert.deepEqual(h.items.map(i => [i.id, i.name, i.project, i.provider]), [[OLD, 'Old task from the terminal', 'work', 'anthropic']]);
  assert.equal((await get('/history?q=nothing')).items.length, 0);
  await office.post(`/history/${OLD}/activate`);
  const a = await office.when(OLD, 'it in the break room', x => x.place === 'break');
  assert.deepEqual([a.name, a.line, a.permission, a.folder], ['Old task from the terminal', 'Old answer', 'ask', work]);
  await office.post(`/agents/${OLD}/pin`, { to: 'desk' });
  await office.when(OLD, 'it pinned to its desk', x => x.pinned === 'desk' && x.place === 'desk');
  await office.post(`/agents/${OLD}/pin`, { to: '' });
  await office.when(OLD, 'unpinned, but still at its desk for a minute', x => !x.pinned && x.place === 'desk');
  await office.post(`/agents/${OLD}/name`, { name: 'Ada' });
  assert.deepEqual((({ name, named }) => [name, named])(await office.agent(OLD)), ['Ada', true]);
  await office.post(`/agents/${OLD}/name`, { name: '' });
  assert.equal((await office.agent(OLD)).name, 'Old task from the terminal');
  await office.post(`/agents/${OLD}/permission`, { mode: 'auto' });
  assert.equal((await get(`/agents/${OLD}/log`)).items.length, 2);
  assert.equal((await get(`/agents/${OLD}/asked`)).text, 'Old task from the terminal');
  await until('git', async () => (await office.agent(OLD)).git);
  assert.deepEqual((await get(`/agents/${OLD}/changes`)).files.map(f => f.path), ['a.txt']);
  assert.equal((await get(`/agents/${OLD}/pr`)).ready, false);
  await get(`/skills?folder=${encodeURIComponent(work)}`);
  for (const at of [`agent=${encodeURIComponent(OLD)}`, `folder=${encodeURIComponent(work)}`]) {
    assert.deepEqual((await get(`/dev/files?${at}`)).files, ['a.txt']);
    assert.equal((await get(`/dev/file?${at}&path=a.txt`)).text, 'a\n');
    assert.match((await get(`/dev/sides?${at}&path=a.txt`)).diff, /\+a/);
    assert.deepEqual((({ command, found, run, fill }) => [command, found, run, fill])(await get(`/dev/tests?${at}`)), ['', null, null, null]);
    assert.match((await get(`/dev/ci?${at}`)).actions.why, /no remote/);
    assert.equal((await get(`/dev/cluster?${at}`)).set, null);
    assert.equal((await office.call('GET', `/api/dev/prs?${at}`)).status, 409);
  }
  assert.ok(Array.isArray((await get('/dev/ports')).items));
  await office.post('/settings', { projects: { [work]: { test: 'cat a.txt' } } });
  await office.post('/dev/test', { agent: OLD });
  assert.equal((await until('the tests', async () => { const { run } = await get(`/dev/tests?folder=${encodeURIComponent(work)}`); return run.endedAt && run; })).output, 'a\n');
  await office.post('/settings', { restMinutes: 0, permission: { opencode: 'auto' }, delegate: { local: true } });
  await office.post('/refresh');
  const s = await office.state();
  assert.match(s.delegation.handoff, /^Helpers: do the work yourself/);
  assert.match(s.delegation.note, /ollama\/llama3/);
  assert.ok(s.harnesses.every(x => typeof x.auto.note === 'string'));
  await sleep(2000);
  assert.deepEqual(modelCalls(), []);
});

test('auto answers by fixed rules, and only the rest asks', async () => {
  const start = { provider: 'openai', harness: 'opencode', account: 'github-copilot', folder: work, task: 'AUTO', name: 'Rules', permission: 'auto' };
  const { id } = await office.post('/agents', start);
  const a = await office.when(id, 'the first ask that needs you', x => x.ask);
  assert.deepEqual([a.name, a.permission, a.status, a.place], ['Rules', 'auto', 'alert', 'desk']);
  assert.match(a.ask.detail, /rm -r x/);
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: 'n' });
  const b = await office.when(id, 'the edit outside', x => x.ask && x.ask.id !== a.ask.id);
  assert.match(b.ask.detail, /etc\/hosts/);
  await office.post(`/agents/${id}/answer`, { askId: b.ask.id, optionId: 'n' });
  await office.when(id, 'the answers', x => x.line === 'auto: y n y n');
  assert.equal(modelCalls().length, 1);
});

test('/btw asks a Claude chat on the side, and nothing is sent to the agent', async () => {
  const { id } = await office.post('/agents', { provider: 'anthropic', harness: 'claude', account: '', model: 'opus', folder: work, task: 'Build it' });
  const before = await office.when(id, 'it to finish', x => x.can.send);
  await office.post(`/agents/${id}/message`, { text: '/btw why this way?' });
  const helper = (await office.state()).agents.find(x => x.parentId === id);
  assert.ok(helper);
  await office.when(helper.id, 'the answer', x => x.status === 'done' && x.said === 'Aside: why this way?');
  assert.equal((await get(`/agents/${encodeURIComponent(helper.id)}/log`)).items.at(-1).text, 'Aside: why this way?');
  assert.equal((await office.agent(id)).updatedAt, before.updatedAt);
  await assert.rejects(office.post(`/agents/${id}/message`, { text: '/btw' }), /question/);
});

test('a review goes round until it is clean, then a pull request text is asked for', async () => {
  const way = { provider: 'openai', harness: 'opencode', account: 'github-copilot' };
  const { id } = await office.post('/agents', { ...way, folder: work, task: 'Build it' });
  await office.when(id, 'the developer to finish', x => x.can.send);
  const before = modelCalls().length;
  const { id: review } = await office.post('/reviews', { developerId: id, new: way, rounds: 3 });
  const r = await until('the loop to end', async () => (await office.state()).reviews.find(x => x.id === review && !['reviewing', 'fixing', 'paused'].includes(x.status)), 30_000);
  assert.deepEqual([r.status, r.round, r.steps.map(s => s.kind)], ['clean', 2, ['review', 'fix', 'review']]);
  assert.equal(modelCalls().length - before, 3);
  const reviewer = await office.agent(r.reviewerId), dev = await office.agent(id);
  assert.deepEqual([reviewer.role, reviewer.name, reviewer.reviewOf, dev.review, dev.reviewOf], ['Reviewer', 'Review of Build it', review, review, null]);

  await office.post(`/agents/${id}/pr/fill`, {});
  const f = await until('the text', async () => { const x = (await get(`/agents/${id}/pr`)).fill; return x?.status !== 'waiting' && x; }, 30_000);
  assert.deepEqual(f, { status: 'done', title: 'Add a file', body: '## Summary\nIt adds a file.' });

  // One round: nothing is sent on by itself. Stop ends a loop.
  const one = await office.post('/reviews', { developerId: id, new: way, rounds: 1 });
  const done = await until('one round', async () => (await office.state()).reviews.find(x => x.id === one.id && x.status === 'finished'), 30_000);
  assert.equal(done.steps.length, 1);
  await office.post(`/agents/${id}/message`, { text: 'HANG' });
  await office.when(id, 'it to hang', x => x.ask);
  const two = await office.post('/reviews', { developerId: id, new: way, rounds: 2 });
  await office.post(`/reviews/${two.id}/stop`);
  assert.equal((await office.state()).reviews.find(x => x.id === two.id).why, 'You stopped it.');
  await office.post(`/agents/${id}/stop`);
});

test('the test command: looked for by one agent that may change nothing, and never used before the user takes it', async () => {
  const route = { provider: 'openai', harness: 'opencode', account: 'github-copilot', model: 'github-copilot/gpt-5' }, before = modelCalls().length;
  await assert.rejects(office.post('/dev/fill', { folder: work }), /Pick who to ask/);
  const { id } = await office.post('/dev/fill', { folder: work, route });
  const f = await until('the command', async () => { const { fill } = await get(`/dev/tests?folder=${encodeURIComponent(work)}`); return fill.status !== 'waiting' && fill; });
  assert.deepEqual(f, { id, status: 'done', command: 'make unit' });
  assert.equal((await get(`/dev/tests?folder=${encodeURIComponent(work)}`)).command, 'cat a.txt');
  assert.deepEqual([(await office.agent(id)).role, modelCalls().length - before], ['Helper', 1]);
});

test('a question about a pull request: asked once, by the model that was picked, and the answer is kept', async () => {
  const shop = path.join(home, 'shop'), route = { provider: 'openai', harness: 'opencode', account: 'github-copilot', model: 'github-copilot/gpt-5' }, at = `folder=${encodeURIComponent(shop)}`;
  execFileSync('git', ['init', '-qb', 'main', shop]);
  execFileSync('git', ['-C', shop, 'remote', 'add', 'origin', 'https://github.com/o/r.git']);
  const view = { number: 7, title: 'T', author: { login: 'ann' }, baseRefName: 'main', headRefName: 'x', body: '', headRefOid: 'a'.repeat(40), updatedAt: '2026-01-01T00:00:00Z' };
  fs.writeFileSync(path.join(home, 'bin/gh'), `#!/bin/sh\ncase "$*" in\n"pr view"*) echo '${JSON.stringify(view)}';;\n"pr diff"*) printf 'diff --git a/a b/a\\n--- a/a\\n+++ b/a\\n@@ -1 +1 @@\\n-1\\n+2\\n';;\nesac\n`, { mode: 0o755 });
  const before = modelCalls().length;
  assert.equal((await get(`/dev/pr?${at}&n=7`)).changed[0].path, 'a');
  assert.equal(modelCalls().length, before, 'looking asks nobody');
  const { id, key } = await office.post('/dev/ask', { folder: shop, n: 7, text: 'Is it safe?', path: 'a', lines: 'line 1', snippet: '+2', route });
  const heard = async () => (await get(`/dev/answers?${at}&keys=${key}`)).items[0];
  const got = await until('the answer', async () => { const a = await heard(); return a.status !== 'waiting' && a; });
  assert.equal(got.status, 'done');
  assert.match(got.text, /Is it safe\?/);
  assert.deepEqual([(await office.agent(id)).role, modelCalls().length - before], ['Helper', 1]);
  await office.post(`/agents/${id}/remove`, {});
  assert.deepEqual(await heard(), got, 'also after it has left');
  assert.deepEqual((await get(`/dev/answers?${at}`)).items, []);
});

test('an agent can only add helpers of its own, three at once, and they delegate no further', async () => {
  await office.post('/settings', { delegate: { local: true, cheaper: false } });
  const way = { provider: 'openai', harness: 'opencode', account: 'github-copilot', folder: work };
  const { id } = await office.post('/agents', { ...way, task: 'Lead' });
  await office.when(id, 'it to finish', x => x.can.send);
  const opened = () => fs.readFileSync(calls, 'utf8').split('\n').filter(l => l.startsWith('opencode new '));
  const env = Object.fromEntries(JSON.parse(opened().findLast(l => l.startsWith('opencode new 1 ')).slice(15)).map(e => [e.name, e.value]));
  assert.equal(env.AGENT_OFFICE_MODELS, 'ollama/llama3');
  const delegate = (task, model = 'ollama/llama3', secret = env.AGENT_OFFICE_SECRET) => fetch(env.AGENT_OFFICE_URL, { method: 'POST', headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify({ task, model }) }).then(async r => ({ status: r.status, ...await r.json() }));
  assert.equal((await delegate('x', 'ollama/llama3', 'nope')).status, 403);
  assert.match((await delegate('x', 'opencode/big-pickle-free')).error, /Do this part yourself/, 'free cloud models stay shut');
  await office.post('/settings', { delegate: { elsewhere: true } });
  assert.match((await delegate('Say hi', 'opencode/big-pickle-free')).answer, /Hello from/);
  await office.post('/settings', { delegate: { elsewhere: false, local: false } });
  for (const m of ['opencode/big-pickle-free', 'ollama/llama3']) assert.equal((await delegate('x', m)).status, 403, `${m} after switching it off`);
  await office.post('/settings', { delegate: { local: true } });
  assert.match((await delegate('Say hi')).answer, /Hello from opencode on ollama\/llama3: [\s\S]*Say hi/);
  assert.equal(opened().at(-1), 'opencode new 0 []');
  // The same tool the way most agents reach it: at the engine's own address, with no program in between.
  const mcp = (m, secret = env.AGENT_OFFICE_SECRET, method = 'POST') => fetch(new URL('/mcp', env.AGENT_OFFICE_URL), { method, headers: { authorization: `Bearer ${secret}` }, ...(m && { body: JSON.stringify({ jsonrpc: '2.0', ...m }) }) });
  const call = (rpc, params) => mcp({ id: rpc, method: 'tools/call', params }).then(async r => JSON.parse((await r.text()).match(/^data: (.*)$/m)[1]));
  assert.equal((await mcp({ id: 1, method: 'tools/list' }, 'nope')).status, 403);
  assert.equal((await mcp(null, undefined, 'GET')).status, 405);
  assert.equal((await mcp({ method: 'notifications/initialized' })).status, 202);
  assert.equal((await (await mcp({ id: 1, method: 'initialize', params: {} })).json()).result.serverInfo.name, 'office');
  assert.deepEqual((await (await mcp({ id: 2, method: 'tools/list' })).json()).result.tools[0].inputSchema.properties.model.enum, ['ollama/llama3']);
  assert.match((await call(3, { name: 'delegate', arguments: { task: 'Say hi', model: 'ollama/llama3' } })).result.content[0].text, /Hello from opencode on ollama/);
  assert.equal((await call(4, { name: 'delegate', arguments: { task: 'x', model: 'nope' } })).result.isError, true);
  const hung = call(5, { name: 'delegate', arguments: { task: 'HANG', model: 'ollama/llama3' } });
  await until('the helper to hang', async () => (await office.state()).agents.some(a => a.parentId === id && a.ask));
  await mcp({ method: 'notifications/cancelled', params: { requestId: 5 } });
  assert.match((await hung).result.content[0].text, /cancelled/);
  await until('it to stop', async () => !(await office.state()).agents.some(a => a.parentId === id && a.ask));
  const three = [1, 2, 3].map(() => delegate('HANG'));
  await until('three helpers', async () => (await office.state()).agents.filter(a => a.parentId === id && a.ask).length === 3);
  assert.equal((await delegate('one more')).status, 429);
  await office.post(`/agents/${id}/stop`);
  for (const r of await Promise.all(three)) assert.ok(r.answer || r.error);
});

test('an agent finds another one by name and reads its chat, also with nothing to hand work to', async () => {
  await office.post('/settings', { delegate: { local: false, elsewhere: false } });
  const far = path.join(home, 'far'), way = { provider: 'openai', harness: 'opencode', account: 'github-copilot' };
  fs.mkdirSync(far);
  const b = await office.post('/agents', { ...way, folder: far, task: 'Paint the fence', name: 'Bee' }), a = await office.post('/agents', { ...way, folder: work, task: 'Lead', name: 'Ay' });
  for (const x of [a, b]) await office.when(x.id, 'it to finish', s => s.can.send);
  const env = Object.fromEntries(JSON.parse(fs.readFileSync(calls, 'utf8').split('\n').findLast(l => l.startsWith('opencode new 1 ')).slice(15)).map(e => [e.name, e.value]));
  assert.equal(env.AGENT_OFFICE_MODELS, '');
  // Through the real MCP server, as the agent's own tool would.
  const rpc = (id, method, params) => JSON.stringify({ jsonrpc: '2.0', id, method, params }), use = (id, args) => rpc(id, 'tools/call', { name: 'agents', arguments: args });
  const child = spawn(process.execPath, [path.join(import.meta.dirname, '../delegate-mcp.js')], { env }), got = new Map();
  try {
    readline.createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); got.set(m.id, m.result); });
    child.stdin.write([rpc(1, 'tools/list'), use(2, {}), use(3, { agent: 'bee' }), use(4, { agent: b.id }), use(5, { agent: 'Nobody' })].join('\n') + '\n');
    await until('five answers', async () => got.size === 5);
  } finally { child.kill(); }
  const said = n => got.get(n).content[0].text;
  assert.deepEqual(got.get(1).tools.map(t => t.name), ['agents']);
  assert.ok(said(2).includes(`Bee (id ${b.id})`) && said(2).includes(far) && !said(2).includes(a.id), said(2));
  for (const n of [3, 4]) assert.match(said(n), /\[user\] Paint the fence[\s\S]*\[agent\] /);
  assert.ok(got.get(5).isError && said(5).includes('Bee'), 'a wrong name gets the list');
});

test('an agent that is here reviews read-only, and gets its mode back however the review ends', async () => {
  const way = { provider: 'openai', harness: 'opencode', account: 'github-copilot' };
  const dev = await office.post('/agents', { ...way, folder: work, task: 'Build' }), rev = await office.post('/agents', { ...way, folder: work, task: 'Wait', permission: 'auto' });
  for (const x of [dev, rev]) await office.when(x.id, 'it to finish', a => a.can.send);
  assert.equal((await office.agent(rev.id)).can.readOnly, true);
  const { id } = await office.post('/reviews', { developerId: dev.id, reviewerId: rev.id });
  const r = await until('the review', async () => (await office.state()).reviews.find(x => x.id === id && x.status === 'finished'), 30_000);
  assert.equal(r.readOnly, true);
  await office.when(rev.id, 'its mode back', a => a.can.permission && a.permission === 'auto');

  // A Claude reviewer is switched to plan mode, and back after Stop.
  const claude = { provider: 'anthropic', harness: 'claude', account: '', model: 'opus' };
  const c = await office.post('/agents', { ...claude, folder: work, task: 'Wait' });
  await office.when(c.id, 'it to finish', a => a.can.send);
  const modes = () => fs.readFileSync(calls, 'utf8').split('\n').filter(l => l.startsWith('claude mode ')).map(l => l.slice(12));
  const two = await office.post('/reviews', { developerId: dev.id, reviewerId: c.id });
  await office.post(`/reviews/${two.id}/stop`);
  await until('the mode to come back', () => modes().join() === 'plan,auto');
  assert.equal((await office.agent(c.id)).permission, 'auto');
});

test("auto switches on a tool's own reviewed mode, and asking or reviewing switches it off", async () => {
  const way = { provider: 'openai', harness: 'copilot', account: '' };
  const modes = () => fs.readFileSync(calls, 'utf8').split('\n').filter(l => l.startsWith('copilot allow_all ')).map(l => l.slice(18)).join();
  const { id } = await office.post('/agents', { ...way, folder: work, task: 'Build', permission: 'auto' });
  await office.when(id, 'it to finish', a => a.can.send);
  assert.equal(modes(), 'auto');
  await office.post(`/agents/${id}/permission`, { mode: 'ask' });
  await office.post(`/agents/${id}/permission`, { mode: 'auto' });
  assert.equal(modes(), 'auto,off,auto');
  const dev = await office.post('/agents', { provider: 'openai', harness: 'opencode', account: 'github-copilot', folder: work, task: 'Build' });
  await office.when(dev.id, 'it to finish', a => a.can.send);
  const review = await office.post('/reviews', { developerId: dev.id, reviewerId: id });
  await office.post(`/reviews/${review.id}/stop`);
  await until('the mode to come back', () => modes() === 'auto,off,auto,off,auto');
});

test('a message shows as waiting until the agent reads it', async () => {
  const c = await office.post('/agents', { provider: 'anthropic', harness: 'claude', account: '', model: 'opus', folder: work, task: 'SLOW STEP' });
  await office.post(`/agents/${c.id}/message`, { text: 'Use blue' });
  assert.deepEqual((await office.agent(c.id)).waiting, ['Use blue']);
  await office.when(c.id, 'it to read this', a => a.can.send && !a.waiting.length);
  const o = await office.post('/agents', { provider: 'openai', harness: 'opencode', account: 'github-copilot', folder: work, task: 'HANG' });
  await office.when(o.id, 'it to ask', a => a.status === 'alert');
  await office.post(`/agents/${o.id}/message`, { text: 'Then green' });
  assert.deepEqual((await office.agent(o.id)).waiting, ['Then green']);
  await office.post(`/agents/${o.id}/stop`);
  await office.when(o.id, 'it to stop', a => !a.waiting.length);
});

test('the effort of a resting agent can be changed, and it goes on with it', async () => {
  const { id } = await office.post('/agents', { provider: 'anthropic', harness: 'claude', account: '', model: 'opus', folder: work, task: 'Build' });
  await office.when(id, 'it to finish', a => a.can.send);
  await assert.rejects(office.post(`/agents/${id}/effort`, { effort: 'silly' }));
  await office.post(`/agents/${id}/effort`, { effort: 'high' });
  assert.equal((await office.agent(id)).effort, 'high');
  await office.post(`/agents/${id}/message`, { text: 'Build more' });
  await office.when(id, 'it to finish again', a => a.can.send);
  assert.equal((await office.agent(id)).effort, 'high');
});

test('a name given here becomes the name of the chat in its tool too', async () => {
  const titles = name => fs.readFileSync(calls, 'utf8').split('\n').filter(l => l === `${name}`).length;
  const start = (harness, provider, account, name) => office.post('/agents', { provider, harness, account, folder: work, task: 'Build', name, ...(harness === 'claude' && { model: 'opus' }) });
  for (const [tool, provider, account] of [['claude', 'anthropic', ''], ['codex', 'openai', ''], ['copilot', 'openai', ''], ['opencode', 'openai', 'github-copilot']]) {
    const { id } = await start(tool, provider, account, `Ada ${tool}`);
    await until(`${tool} to be told the name`, () => titles(`${tool} title Ada ${tool}`));
    await office.when(id, 'it to finish', a => a.can.send);
    await office.post(`/agents/${id}/name`, { name: 'Bea' });
    await until(`${tool} to be told the new name`, () => titles(`${tool} title Bea`));
    await office.post(`/agents/${id}/name`, { name: '' });
    assert.equal((await get(`/agents/${id}/log`)).items.filter(i => /renamed|\/rename/.test(i.text)).length, 0);
  }
  assert.ok(!/ title $/m.test(fs.readFileSync(calls, 'utf8')), 'an emptied name is not written');
  await office.post(`/agents/${OLD}/name`, { name: 'Cleo' }); // a chat no program has open
  const file = path.join(home, '.claude/projects', work.replace(/[^a-zA-Z0-9]/g, '-'), `${OLD.slice(7)}.jsonl`);
  await until('the title in its file', () => fs.readFileSync(file, 'utf8').includes('"customTitle":"Cleo"'));
});

test('effort can be changed while an agent works, without stopping it', async () => {
  const a = await office.post('/agents', { provider: 'anthropic', harness: 'claude', account: '', model: 'opus', folder: work, task: 'SLOW STEP' });
  await office.post(`/agents/${a.id}/effort`, { effort: 'max' });
  const now = await office.agent(a.id);
  assert.deepEqual([now.effort, now.can.send && now.status === 'done'], ['max', false]);
  assert.ok(fs.readFileSync(calls, 'utf8').includes('claude effort max'));
  const o = await office.post('/agents', { provider: 'openai', harness: 'opencode', account: 'github-copilot', folder: work, task: 'HANG' });
  await office.when(o.id, 'it to ask', x => x.status === 'alert');
  await office.post(`/agents/${o.id}/effort`, { effort: 'high' });
  assert.deepEqual((({ effort, status }) => [effort, status])(await office.agent(o.id)), ['high', 'alert']);
  await office.post(`/agents/${o.id}/message`, { text: 'Then this' });
  await office.post(`/agents/${o.id}/stop`);
  await office.when(o.id, 'it to stop', x => x.can.send);
  await office.post(`/agents/${o.id}/message`, { text: 'Go on' });
  await until('the new effort', () => fs.readFileSync(calls, 'utf8').includes('opencode effort high'));
  const c = await office.post('/agents', { provider: 'openai', harness: 'codex', account: '', folder: work, task: 'Build' });
  await office.when(c.id, 'it to finish', x => x.can.send);
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  fs.writeFileSync(path.join(home, '.codex/models_cache.json'), JSON.stringify({ models: [{ slug: 'gpt-test', supported_reasoning_levels: [{ effort: 'high' }] }] }));
  await office.post(`/agents/${c.id}/effort`, { effort: 'high' });
  await office.post(`/agents/${c.id}/message`, { text: 'More' });
  await until('the next turn to carry it', () => fs.readFileSync(calls, 'utf8').includes('codex effort high'));
});
