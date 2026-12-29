// The real `opencode acp` running Claude Code behind it, a stand-in model on this computer, and temp folders only.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
import { which } from '../lib.js';
import { fakeModel, lastText } from '../pretend/fake-model.js';
import { cleanEnv, startOffice, tempDir, until } from '../pretend/helpers.js';

const skip = !(which('claude') && which('opencode')) && 'opencode or claude is not installed';
let model, office, dir, work, tools;
const heard = [], offered = [];

before(async () => {
  if (skip) return;
  model = await fakeModel(body => {
    const t = lastText(body), tool = n => (body.tools || []).find(x => x.name.endsWith(`__${n}`))?.name;
    if (!tool('shell')) return [{ text: 'Test' }];
    // opencode reaches added tools through its code tool.
    if (/HAND TASK/.test(t)) { offered.push(t); return [{ tool: tool('execute'), input: { code: 'return await tools.office.delegate({ task: "Say hello", model: "gpt-6-luna" })' } }]; }
    if (offered.length && !/Hello from codex/.test(t)) offered.push(t);
    if (/Hello from codex/.test(t)) return [{ text: 'It said: Hello from codex' }];
    const said = t.match(/[A-Z]+ (?:MSG|TASK)\b|"Red or Blue\?"="[^"]*/g) || [];
    heard.push(...said);
    if (/SLOW TASK/.test(t)) return [{ text: 'On it.' }, { tool: tool('shell'), input: { command: 'sleep 3 && touch a.txt', description: 'step' } }];
    if (/HELPER TASK/.test(t)) return [{ tool: tool('subagent'), input: { description: 'Look around', prompt: 'INNER TASK', agent: 'general' } }];
    if (/INNER TASK/.test(t)) return [{ text: 'Looking around.' }, { tool: tool('shell'), input: { command: 'sleep 2 && touch helper.txt', description: 'step' } }];
    if (/STEER MSG/.test(t)) return [{ tool: tool('question'), input: { questions: [{ question: 'Red or Blue?', header: 'Color', options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cold' }] }] } }];
    return [{ text: `Heard: ${said.join(', ') || 'nothing new'}` }];
  });
  dir = tempDir();
  work = path.join(dir, 'work');
  for (const d of ['work', 'claude', 'config/opencode']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config/opencode/opencode.json'), JSON.stringify({ providers: { 'claude-agent': { settings: { baseURL: model.url, authToken: 'not-a-real-key', configDir: path.join(dir, 'claude') } } } }));
  const env = { CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), CODEX_HOME: path.join(dir, 'codex'), XDG_DATA_HOME: path.join(dir, 'data'), XDG_CONFIG_HOME: path.join(dir, 'config'), XDG_STATE_HOME: path.join(dir, 'state'), XDG_CACHE_HOME: path.join(dir, 'cache') };
  execFileSync(which('opencode'), ['auth', 'login', '--standalone', 'claude-agent'], { env: cleanEnv(env), stdio: 'ignore' });
  tools = env;
  // A stand-in Codex to hand work to.
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  fs.mkdirSync(path.join(dir, 'codex'));
  fs.writeFileSync(path.join(dir, 'codex/models_cache.json'), '{"models":[{"slug":"gpt-6-luna","visibility":"list"}]}');
  fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' codex "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'shell'), `#!/bin/sh\ncase "$1" in\n-ilc) printf '<path>${bin}:${process.env.PATH}</path>';;\n*) exec /bin/zsh "$@";;\nesac\n`, { mode: 0o755 });
  office = await startOffice({ ...env, SHELL: path.join(bin, 'shell') });
});
after(async () => {
  await office?.stop();
  model?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

const ways = async () => (await office.state()).providers.find(p => p.id === 'anthropic').options.find(o => o.harness === 'opencode' && o.account === 'claude-agent');
const begin = task => office.post('/agents', { provider: 'anthropic', harness: 'opencode', account: 'claude-agent', model: 'claude-agent/haiku', folder: work, task }).then(r => r.id);

test('Claude through opencode is offered, with models from opencode itself', { skip }, async () => {
  const o = await until('the option', async () => { await office.post('/refresh'); const w = await ways(); return w.ready && w; }, 40_000);
  assert.equal(o.label, 'opencode, Claude Agent');
  assert.ok(o.models.some(m => m.id === 'claude-agent/haiku'));
});

test('permission, steer, question, queue, stop, resume', { skip }, async () => {
  const id = await begin('SLOW TASK');
  let a = await office.when(id, 'a permission ask', x => x.ask);
  assert.deepEqual([a.ask.kind, a.ask.detail, a.provider, a.harness, a.account, a.via], ['permission', 'sleep 3 && touch a.txt', 'anthropic', 'opencode', 'claude-agent', 'opencode, Claude Agent']);
  assert.ok(!a.ask.options.some(o => /always/i.test(o.id)));
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: a.ask.options[0].id });
  await office.when(id, 'it to go on', x => x.can.steer && !x.ask);
  assert.match((await office.post(`/agents/${id}/message`, { text: 'STEER MSG', when: 'now' })).note, /^Sent/);
  assert.match((await office.post(`/agents/${id}/message`, { text: 'QUEUED MSG', when: 'done' })).note, /^Queued/);
  a = await office.when(id, 'the question', x => x.ask?.kind === 'question');
  assert.equal(a.ask.text, 'Red or Blue?');
  assert.ok(a.ask.allowText && fs.existsSync(path.join(work, 'a.txt')));
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, text: 'Green' });
  await office.when(id, 'the queued message', x => /QUEUED MSG/.test(x.line) && x.can.send);
  assert.ok(heard.some(h => /Green/.test(h)), heard.join());

  await office.post(`/agents/${id}/message`, { text: 'SLOW TASK' });
  await office.when(id, 'another ask', x => x.ask);
  await office.post(`/agents/${id}/stop`);
  a = await office.when(id, 'it to stop', x => x.can.send && !x.ask);
  assert.notEqual(a.status, 'error');
  await office.post(`/agents/${id}/stop`);
  await office.when(id, 'its program to close', x => !x.can.stop);
  await office.post(`/agents/${id}/message`, { text: 'RESUMED MSG' });
  await office.when(id, 'the chat to come back', x => /RESUMED MSG/.test(x.line) && x.can.send);
});

test('a child session shows as an employee', { skip }, async () => {
  const id = await begin('HELPER TASK');
  const helper = await until('the employee', async () => (await office.state()).agents.find(x => x.parentId === id));
  assert.deepEqual([helper.name, helper.provider, helper.harness], ['Look around', 'anthropic', 'opencode']);
  const a = await office.when(id, 'the helper to ask', x => x.ask);
  assert.match(a.ask.detail, /helper\.txt/);
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: a.ask.options[0].id });
  await until('its work', () => fs.existsSync(path.join(work, 'helper.txt')));
  await office.when(helper.id, 'the employee to finish', x => x.status === 'done', 40_000);
});

test('a closed opencode chat goes on here, and opencode deletes it itself', { skip }, async () => {
  await promisify(execFile)(which('opencode'), ['run', '--standalone', '--model', 'claude-agent/haiku', '--title', 'From a terminal', 'FIRST MSG'], { cwd: work, env: cleanEnv(tools), timeout: 20_000 });
  const { id } = await until('the chat to show', async () => (await office.state()).agents.find(x => x.name === 'From a terminal' && x.can.send));
  assert.equal((await office.agent(id)).owned, false);
  await office.post(`/agents/${id}/message`, { text: 'SECOND MSG' });
  await office.when(id, 'its answer', x => x.owned && /SECOND MSG/.test(x.line) && x.can.send);
  assert.equal((await office.post(`/agents/${id}/remove`, { deleteChat: true })).note, 'Removed. opencode deleted its chat for good.');
  const left = execFileSync(which('opencode'), ['api', '--standalone', 'get', '/api/session?limit=50'], { env: cleanEnv(tools), encoding: 'utf8' });
  assert.ok(!left.includes(id.slice(9)));
});

test('opencode is given the delegate tool, and its helper answers', { skip }, async () => {
  await office.post('/settings', { delegate: { others: ['openai'] } });
  const id = await office.post('/agents', { provider: 'anthropic', harness: 'opencode', account: 'claude-agent', model: 'claude-agent/opus', folder: work, task: 'HAND TASK' }).then(r => r.id);
  const helper = await until('the helper', async () => (await office.state()).agents.find(x => x.parentId === id), 30_000).catch(e => { e.message += `\n${JSON.stringify(offered)}`; throw e; });
  assert.deepEqual([helper.role, helper.provider, helper.harness], ['Helper', 'openai', 'codex']);
  await office.when(id, 'the answer to come back, without asking to delegate', x => /Hello from codex/.test(x.line) && x.can.send, 30_000);
});
