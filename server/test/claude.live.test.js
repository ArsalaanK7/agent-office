// The real `claude` program, a stand-in model on this computer, and temp folders only. Free, offline, skipped without `claude`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import claude from '../adapters/claude.js';
import { which } from '../lib.js';
import { fakeModel, lastText } from '../pretend/fake-model.js';
import { cleanEnv, sleep, startOffice, tempDir, until, withChange } from '../pretend/helpers.js';

const skip = !which('claude') && 'claude is not installed';
let model, office, dir, work, env;
const heard = [];
const ASK = { tool: 'AskUserQuestion', input: { questions: [{ question: 'Red or Blue?', header: 'Color', multiSelect: false, options: [{ label: 'Red', description: 'warm' }, { label: 'Blue', description: 'cold' }] }] } };
const bash = command => ({ tool: 'Bash', input: { command, description: 'Test step' } });

before(async () => {
  if (skip) return;
  model = await fakeModel(body => {
    const t = lastText(body), names = (body.tools || []).map(x => x.name);
    if (!names.includes('Bash')) return [{ text: '{"title":"Test"}' }];
    const said = t.match(/[A-Z]+ (?:MSG|TASK|HI)\b|Red or Blue\?"="[^"]*|said no[^\n]*|Use green instead/g) || [];
    heard.push(...said);
    if (/SAY HI/.test(t)) return [{ text: 'Hi there.' }];
    // A reviewer that tries to write anyway.
    if (/REVIEW: CLEAN/.test(t)) return [{ tool: 'Write', input: { file_path: path.join(work, 'locked.txt'), content: 'x' } }];
    if (/WRITE TASK/.test(t)) return [{ tool: 'Write', input: { file_path: path.join(work, 'after.txt'), content: 'x' } }];
    if (/HELPER TASK/.test(t)) return names.includes('Agent') ? [{ tool: 'Agent', input: { description: 'Look around', prompt: 'INNER TASK', subagent_type: 'general-purpose', model: 'haiku' } }] : [{ text: 'odd' }];
    if (/INNER TASK/.test(t)) return [{ text: 'Looking.' }, bash('sleep 4 && touch helper.txt')];
    if (/SLOW TASK/.test(t)) return [{ text: 'Working on it.' }, bash('sleep 3 && touch a.txt')];
    if (/LONG TASK/.test(t)) return [bash('sleep 60 && touch b.txt')];
    if (/STEER MSG/.test(t)) return [ASK];
    return [{ text: `Heard: ${said.join(', ') || 'nothing new'}` }];
  });
  dir = tempDir();
  work = path.join(dir, 'work');
  fs.mkdirSync(work);
  const config = path.join(dir, 'claude');
  fs.mkdirSync(config);
  fs.writeFileSync(path.join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, projects: { [work]: { hasTrustDialogAccepted: true } } }));
  env = { CLAUDE_CONFIG_DIR: config, ANTHROPIC_BASE_URL: model.url, ANTHROPIC_AUTH_TOKEN: 'not-a-real-key', CODEX_HOME: path.join(dir, 'codex'), XDG_DATA_HOME: path.join(dir, 'data'), XDG_CONFIG_HOME: path.join(dir, 'config'), XDG_STATE_HOME: path.join(dir, 'state'), XDG_CACHE_HOME: path.join(dir, 'cache') };
  office = await startOffice(env);
});
after(async () => {
  await office?.stop();
  model?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});
// What the user types into. Without the entry point Claude Code notes that a program runs it, and such chats stay out of the office.
// Asked for when it is needed: without the pretend settings this would be the user's own Claude.
const window = () => { assert.ok(env?.CLAUDE_CONFIG_DIR && env.ANTHROPIC_BASE_URL); return cleanEnv({ ...env, CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }); };
const begin = task => office.post('/agents', { provider: 'anthropic', harness: 'claude', account: '', model: 'haiku', folder: work, task, permission: 'ask' }).then(r => r.id);

test('an agent started here: permission, steer, question, queue, send later, resume, stop', { skip }, async () => {
  const id = await begin('SLOW TASK');
  let a = await office.when(id, 'a permission ask', x => x.ask);
  assert.equal(a.status, 'alert');
  assert.equal(a.ask.kind, 'permission');
  assert.equal(a.ask.detail, 'sleep 3 && touch a.txt');
  assert.deepEqual([a.provider, a.harness, a.via, a.label, a.owned, a.project], ['anthropic', 'claude', 'Claude Code', 'Claude', true, 'work']);
  assert.ok(!fs.existsSync(path.join(work, 'a.txt')));
  await office.post(`/agents/${encodeURIComponent(id)}/answer`, { askId: a.ask.id, optionId: 'allow' });
  await office.when(id, 'the command to run', x => x.status === 'working');
  assert.match((await office.post(`/agents/${id}/message`, { text: 'STEER MSG', when: 'now' })).note, /^Sent/);
  assert.match((await office.post(`/agents/${id}/message`, { text: 'QUEUED MSG', when: 'done' })).note, /^Queued/);
  a = await office.when(id, 'the question', x => x.ask?.kind === 'question');
  assert.deepEqual(a.ask.options.map(o => o.label), ['Red', 'Blue']);
  assert.ok(fs.existsSync(path.join(work, 'a.txt')));
  assert.equal((await office.call('POST', `/api/agents/${id}/answer`, { askId: 'old', optionId: '0' })).status, 409);
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: '1' });
  a = await office.when(id, 'the queued message to be answered', x => /QUEUED MSG/.test(x.line));
  assert.ok(heard.includes('Red or Blue?"="Blue'));
  a = await office.when(id, 'it to finish', x => x.status === 'done' && x.can.send);
  assert.equal(a.can.steer, false);
  await office.post(`/agents/${id}/message`, { text: 'LATER MSG' });
  await office.when(id, 'the later message', x => /LATER MSG/.test(x.line) && x.can.send);
  const { items } = (await office.call('GET', `/api/agents/${id}/log`)).json;
  assert.ok(items.some(i => i.who === 'you' && i.text === 'SLOW TASK') && items.some(i => i.who === 'tool' && /sleep 3/.test(i.text)) && items.some(i => i.who === 'agent'));
  // Stopped while idle: its program closes, and the next message brings the same chat back.
  await office.post(`/agents/${id}/stop`);
  await office.when(id, 'its program to close', x => !x.can.stop);
  await office.post(`/agents/${id}/message`, { text: 'RESUMED MSG' });
  await office.when(id, 'the chat to come back', x => /RESUMED MSG/.test(x.line) && x.can.send);
  await office.post(`/agents/${id}/message`, { text: 'LONG TASK' });
  a = await office.when(id, 'the long task to ask', x => x.ask);
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, text: 'Use green instead' });
  await office.when(id, 'the note to arrive', x => /Use green instead/.test(x.line) && x.can.send);
  await office.post(`/agents/${id}/message`, { text: 'LONG TASK' });
  a = await office.when(id, 'the long task to ask again', x => x.ask);
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: 'allow' });
  await office.when(id, 'the long task to run', x => x.status === 'working');
  await office.post(`/agents/${id}/stop`);
  a = await office.when(id, 'the long task to stop', x => x.can.send && !x.can.stop);
  assert.notEqual(a.status, 'error');
});

test('an employee appears under its manager and is done afterwards', { skip }, async () => {
  const id = await begin('HELPER TASK');
  let a = await office.when(id, 'the helper to ask', x => x.ask);
  assert.match(a.ask.detail, /helper\.txt/);
  const helper = await until('the employee', async () => (await office.state()).agents.find(x => x.parentId === id));
  assert.deepEqual([helper.name, helper.role, helper.provider, helper.status === 'done'], ['Look around', 'general-purpose', 'anthropic', false]);
  assert.ok(helper.id.startsWith(`${id}/`));
  await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: 'allow' });
  await office.when(helper.id, 'the employee to finish', x => x.status === 'done', 30_000);
  await office.when(id, 'the manager to finish', x => x.can.send, 30_000);
  assert.ok((await office.call('GET', `/api/agents/${encodeURIComponent(helper.id)}/log`)).json.items.length);
});

test('a chat started elsewhere: seen, then steered, queued, answered and woken through the hooks', { skip }, async () => {
  const file = path.join(env.CLAUDE_CONFIG_DIR, 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ permissions: { deny: ['Bash(rm *)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'true' }] }] } }));
  const before = fs.readFileSync(file, 'utf8');
  await office.post('/connect/claude', { on: true });
  assert.equal((await office.state()).harnesses.find(h => h.id === 'claude').connected, true);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).hooks.Stop.length, 3);

  // A program the office did not start, like another app or window would.
  const p = spawn(which('claude'), ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio', '--permission-mode', 'manual', '--model', 'haiku'], { cwd: work, env: window(), stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  p.stdout.on('data', d => { out += d; });
  const say = t => p.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: t }, parent_tool_use_id: null }) + '\n');
  try {
    say('SLOW TASK');
    let a = await until('the other chat', async () => (await office.state()).agents.find(x => !x.owned && !x.parentId && x.ask && x.can.answer));
    const id = a.id;
    assert.equal(a.ask.detail, 'sleep 3 && touch a.txt');
    assert.equal(a.can.stop, false);
    assert.equal((await office.call('POST', `/api/agents/${id}/stop`, {})).status, 403);
    await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: 'allow' });
    await office.when(id, 'it to go on', x => x.status === 'working' && x.can.steer);
    heard.length = 0;
    await office.post(`/agents/${id}/message`, { text: 'STEER MSG', when: 'now' });
    await office.post(`/agents/${id}/message`, { text: 'QUEUED MSG', when: 'done' });
    a = await office.when(id, 'its question', x => x.ask?.kind === 'question' && x.can.answer);
    assert.ok(heard.includes('STEER MSG') && !heard.includes('QUEUED MSG'));
    await office.post(`/agents/${id}/answer`, { askId: a.ask.id, text: 'Green' });
    await until('the queued message', () => heard.includes('QUEUED MSG'));
    assert.ok(heard.includes('Red or Blue?"="Green'));
    await office.when(id, 'it to rest', x => x.can.send);
    await office.post(`/agents/${id}/message`, { text: 'WAKE MSG' });
    await until('it to wake', () => heard.includes('WAKE MSG'));
    // Answered in its own window instead: the ask leaves the office.
    await office.when(id, 'it to rest again', x => x.can.send);
    out = '';
    say('LONG TASK');
    a = await office.when(id, 'another ask', x => x.can.answer);
    const request = await until('the ask in its own window', () => out.match(/"request_id":"([^"]+)"/)?.[1]);
    p.stdin.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: request, response: { behavior: 'deny', message: 'no' } } }) + '\n');
    await office.when(id, 'the ask to leave', x => !x.ask);
  } finally { p.stdin.end(); p.kill(); }

  await office.post('/connect/claude', { on: false });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(before));
  assert.ok(fs.readdirSync(env.CLAUDE_CONFIG_DIR).some(f => f.startsWith('settings.json.before-agent-office')));
});

test('a chat that was already resting before Connect takes a task, also after the office restarts', { skip }, async () => {
  const file = path.join(env.CLAUDE_CONFIG_DIR, 'settings.json');
  fs.writeFileSync(file, '{"theme":"dark"}');
  const p = spawn(which('claude'), ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio', '--model', 'haiku'], { cwd: work, env: window(), stdio: ['pipe', 'ignore', 'ignore'] });
  try {
    p.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: 'FIRST MSG' }, parent_tool_use_id: null }) + '\n');
    const a = await until('the other chat to rest', async () => (await office.state()).agents.find(x => !x.owned && x.line === 'Heard: FIRST MSG' && x.can.open && /done|idle/.test(x.status) && x.why));
    assert.deepEqual([a.can.send, a.why], [false, 'Connect Claude to send messages here.']);
    await office.post('/connect/claude', { on: true });
    let b = await office.when(a.id, 'it to listen', x => x.can.send);
    assert.equal(b.why, '');
    heard.length = 0;
    await office.post(`/agents/${a.id}/message`, { text: 'WAKE MSG' });
    b = await office.agent(a.id);
    assert.ok(/thinking|working/.test(b.status) || b.line === 'Heard: WAKE MSG', `at work at once, not ${b.status}`);
    await until('it to wake', () => heard.includes('WAKE MSG'));
    await office.restart();
    await office.when(a.id, 'it to listen again', x => x.can.send);
    await office.post(`/agents/${a.id}/message`, { text: 'AGAIN MSG' });
    await until('it to wake again', () => heard.includes('AGAIN MSG'));
    // In a copy the same words are the user's own, and the first chat is left alone.
    await office.when(a.id, 'it to rest', x => x.can.copy && /AGAIN MSG/.test(x.line));
    const logOf = async id => (await office.call('GET', `/api/agents/${id}/log`)).json.items, was = await logOf(a.id);
    const { id } = await office.post(`/agents/${a.id}/message`, { text: 'COPY MSG', copy: true });
    assert.notEqual(id, a.id);
    const c = await office.when(id, 'the copy to answer', x => /COPY MSG/.test(x.line) && x.can.send);
    assert.deepEqual([c.owned, c.permission, c.can.copy], [true, 'ask', false]);
    const projects = path.join(env.CLAUDE_CONFIG_DIR, 'projects'), log = fs.readdirSync(projects).map(d => path.join(projects, d, `${id.slice(7)}.jsonl`)).find(f => fs.existsSync(f));
    const rows = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    assert.ok(rows.some(r => r.type === 'user' && [r.message.content].flat().some(b => (b.text ?? b) === 'COPY MSG')), 'not wrapped in a note');
    assert.ok((await logOf(id)).some(i => i.text === 'FIRST MSG'), 'it knows what was said');
    assert.deepEqual(await logOf(a.id), was);
    // Work in the first chat does not hide the copy.
    await office.post(`/agents/${a.id}/message`, { text: 'WAKE MSG' });
    await office.when(a.id, 'the first chat to answer', x => /WAKE MSG/.test(x.line) && x.can.send);
    assert.ok(await office.agent(id));
    assert.equal((await office.call('POST', `/api/agents/${id}/message`, { text: 'NO MSG', copy: true })).status, 409);
  } finally { p.stdin.end(); p.kill(); await office.post('/connect/claude', { on: false }); }
});

test('one of ours that is opened in the Claude app keeps its mode there, and still takes messages here', { skip }, async () => {
  const file = path.join(env.CLAUDE_CONFIG_DIR, 'settings.json');
  fs.writeFileSync(file, '{}');
  await office.post('/connect/claude', { on: true });
  const { id } = await office.post('/agents', { provider: 'anthropic', harness: 'claude', account: '', model: 'haiku', folder: work, task: 'FIRST MSG', permission: 'auto' });
  await office.when(id, 'it to finish', x => /FIRST MSG/.test(x.line) && x.can.send);
  const raw = id.slice('claude:'.length), projects = path.join(env.CLAUDE_CONFIG_DIR, 'projects');
  const log = fs.readdirSync(projects).map(d => path.join(projects, d, `${raw}.jsonl`)).find(f => fs.existsSync(f));
  // A long turn: more than the app reads lies behind the user's message.
  fs.appendFileSync(log, `${JSON.stringify({ type: 'last-prompt', lastPrompt: 'x'.repeat(1000), sessionId: raw })}\n`.repeat(300));
  const calls = heard.length;
  // Not through /open: that would open this Mac's own Claude app.
  await office.post(`/agents/${id}/stop`);
  await office.when(id, 'its program to close', x => !x.can.stop);
  process.env.CLAUDE_CONFIG_DIR = env.CLAUDE_CONFIG_DIR;
  const { app } = claude({ owned: new Map() }), rec = { id: raw, folder: work, permission: 'auto' };
  await app.handOver(rec);
  await app.handOver(rec); // it is there already: nothing is added
  const end = () => fs.readFileSync(log).subarray(-(256 << 10)).toString().split('\n').slice(1).filter(Boolean).map(l => JSON.parse(l));
  assert.deepEqual(end().filter(r => r.type === 'user').map(r => [r.permissionMode, r.isMeta]), [['auto', true]]);
  assert.equal(heard.length, calls, 'no model was asked');

  // What the app then does: the same chat, in a program that is not ours.
  const p = spawn(which('claude'), ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio', '--model', 'haiku', '--resume', raw], { cwd: work, env: window(), stdio: ['pipe', 'ignore', 'ignore'] });
  try {
    p.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'hello', request: { subtype: 'initialize' } }) + '\n');
    await office.when(id, 'it to listen in the other window', x => !x.owned && x.can.send);
    await office.post(`/agents/${id}/message`, { text: 'WAKE MSG' });
    await until('it to wake', () => heard.includes('WAKE MSG'));
    await office.when(id, 'it to rest again', x => /WAKE MSG/.test(x.line) && x.can.send);
    const { items } = (await office.call('GET', `/api/agents/${id}/log`)).json;
    assert.ok(!items.some(i => /opened this chat|No response requested/.test(i.text)));
  } finally { p.stdin.end(); p.kill(); await office.post('/connect/claude', { on: false }); }
});

test('hooks stay silent and quick when the office is closed', { skip }, async () => {
  await office.post('/connect/claude', { on: true });
  const { hooks } = JSON.parse(fs.readFileSync(path.join(env.CLAUDE_CONFIG_DIR, 'settings.json'), 'utf8'));
  const commands = Object.values(hooks).flat().flatMap(g => g.hooks).map(h => h.command).filter(c => c !== 'true');
  const live = path.join(office.home, 'live.json'), saved = fs.readFileSync(live, 'utf8');
  const runHook = command => new Promise(ok => {
    const at = Date.now(), p = spawn('/bin/sh', ['-c', command], { env: cleanEnv() });
    let text = '';
    p.stdout.on('data', d => { text += d; });
    p.stderr.on('data', d => { text += d; });
    p.on('close', code => ok({ code, text, ms: Date.now() - at }));
    p.stdin.end(JSON.stringify({ session_id: 'x', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } }));
  });
  try {
    for (const state of [null, 'broken', JSON.stringify({ port: 1, token: 'x', pid: process.pid }), JSON.stringify({ port: 1, token: 'x', pid: 999_999 })]) {
      if (state === null) fs.rmSync(live); else fs.writeFileSync(live, state);
      for (const c of commands) { const r = await runHook(c); assert.deepEqual([r.code, r.text], [0, ''], c); assert.ok(r.ms < 2000); }
    }
  } finally { fs.writeFileSync(live, saved); }
  await sleep(0);
});

test('a chat that reviews is in plan mode, changes nothing, and asks as before afterwards', { skip }, async () => {
  withChange(work);
  const dev = await begin('SAY HI'), rev = await begin('SAY HI');
  for (const id of [dev, rev]) await office.when(id, 'it to finish', x => x.can.send);
  const { id } = await office.post('/reviews', { developerId: dev, reviewerId: rev });
  await office.when(rev, 'it to be free again', x => x.can.send && x.can.permission, 30_000);
  assert.ok(!['reviewing', 'paused'].includes((await office.state()).reviews.find(r => r.id === id).status));
  assert.ok(!fs.existsSync(path.join(work, 'locked.txt')));
  await office.post(`/agents/${rev}/message`, { text: 'WRITE TASK' });
  const a = await office.when(rev, 'it to ask as before', x => x.ask);
  assert.equal(a.permission, 'ask');
  await office.post(`/agents/${rev}/answer`, { askId: a.ask.id, optionId: 'allow' });
  await until('the file', () => fs.existsSync(path.join(work, 'after.txt')));
});
