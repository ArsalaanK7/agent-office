// The real `codex app-server`, a stand-in model on this computer, and a temp home. No sign-in, no cost.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import codex from '../adapters/codex.js';
import { createApp } from '../app.js';
import { which } from '../lib.js';
import { createOffice } from '../office.js';
import { fakeCodexModel, MODEL } from '../pretend/fake-codex-model.js';
import { pretendMac, tempDir, until, withChange } from '../pretend/helpers.js';

const skip = !which('codex') && 'codex is not installed';
let office, dir, work, model, ready;

before(async () => {
  if (skip) return;
  dir = tempDir();
  work = path.join(dir, 'work');
  fs.mkdirSync(work);
  model = await fakeCodexModel(path.join(dir, 'codex'));
  process.env.CODEX_HOME = path.join(dir, 'codex');
  ready = { installed: true, canStart: true, models: [{ id: MODEL, label: MODEL }] };
  office = createOffice({ dir: path.join(dir, 'office'), mac: pretendMac(dir), makers: [ctx => ({ ...codex(ctx), info: async () => ready })] });
  await office.run();
});
after(async () => {
  office?.close();
  model?.close();
  delete process.env.CODEX_HOME;
  await new Promise(ok => setTimeout(ok, 1000));
  if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
const agent = id => office.state().agents.find(a => a.id === id);
const when = async (id, what, check) => { try { return await until(what, () => { const a = agent(id); return a && check(a) && a; }); } catch (e) { e.message += `\n${JSON.stringify(agent(id))}\n${JSON.stringify(model.last?.tools?.map(t => t.name))}`; throw e; } };
// "stand-in" names no known maker, so the office files it under the harness's own.
const begin = async task => (await office.start({ provider: 'openai', harness: 'codex', model: MODEL, folder: work, task, permission: 'ask' })).id;

test('Codex: permission, steer, queue, stop', { skip }, async () => {
  const id = await begin('SLOW TASK');
  let a = await when(id, 'a permission ask', x => x.ask);
  assert.match(a.ask.detail, /sleep 2 && touch a\.txt/);
  assert.deepEqual([a.provider, a.via, a.status], ['openai', 'Codex', 'alert']);
  await office.answer(id, { askId: a.ask.id, optionId: 'allow' });
  await when(id, 'it to go on', x => x.can.steer && !x.ask);
  assert.match((await office.message(id, { text: 'STEER MSG', when: 'now' })).note, /^Sent/);
  assert.match((await office.message(id, { text: 'QUEUED MSG', when: 'done' })).note, /^Queued/);
  await when(id, 'the queued message', x => /QUEUED MSG/.test(x.line) && x.can.send);
  assert.ok(model.heard.includes('STEER MSG') && fs.existsSync(path.join(work, 'a.txt')));
  assert.ok((await office.log(id)).items.some(i => i.who === 'you' && /SLOW TASK/.test(i.text)));

  await office.message(id, { text: 'SLOW TASK' });
  await when(id, 'another ask', x => x.ask);
  await office.stop(id);
  a = await when(id, 'it to stop', x => x.can.send && !x.ask);
  assert.notEqual(a.status, 'error');
});

test('Codex: a chat has one writer; closed ones go on here, and Codex deletes them itself', { skip }, async () => {
  const id = await begin('FIRST MSG'), raw = id.slice(6);
  await when(id, 'it to finish', x => x.can.send);
  // A second office is just another window: it sees the chat is held, and says so.
  const two = createOffice({ dir: path.join(dir, 'two'), mac: pretendMac(dir), makers: [ctx => ({ ...codex(ctx), info: async () => ready })] });
  await two.run();
  const there = () => two.state().agents.find(a => a.id === id);
  try {
    assert.equal(there(), undefined, 'nobody typed in it there');
    await two.activate(id);
    await until('it to be brought back', there);
    assert.deepEqual([there().can.send, there().why], [false, 'This chat is still open in another window. Close it there first.']);
    await assert.rejects(two.remove(id, { deleteChat: true }), /still open in another window/);
    await office.remove(id, {}); // lets go
    await until('it to be free', () => there()?.can.send);
    await two.message(id, { text: 'SECOND MSG' });
    await until('its answer', () => there()?.owned && /SECOND MSG/.test(there().line) && there().can.send);
    const log = fs.readdirSync(path.join(dir, 'codex/sessions'), { recursive: true }).find(f => f.includes(raw));
    assert.ok(log);
    assert.equal((await two.remove(id, { deleteChat: true })).note, 'Removed. Codex deleted its chat for good.');
    assert.ok(!fs.existsSync(path.join(dir, 'codex/sessions', log)));
  } finally { two.close(); }
});

test('Codex: a question with choices', { skip }, async () => {
  const id = await begin('ASK TASK');
  const a = await when(id, 'the question', x => x.ask?.kind === 'question');
  assert.deepEqual([a.ask.text, a.ask.options.map(o => o.label)], ['Red or Blue?', ['Red', 'Blue']]);
  await office.answer(id, { askId: a.ask.id, optionId: '1' });
  await when(id, 'it to finish', x => x.can.send);
  assert.ok(model.heard.includes('Blue'));
});

test('Codex: a refused account is a clear error on the agent', { skip }, async () => {
  model.refuse = true;
  try {
    const id = await begin('SLOW TASK');
    const a = await when(id, 'the error', x => x.status === 'error');
    assert.match(a.line, /plan does not include this model/);
    assert.equal(a.can.send, true);
  } finally { model.refuse = false; }
});

test('Codex: takes the note and the delegate tool, and "auto" is accepted and switched', { skip }, async () => {
  ready.models.push({ id: 'ollama/llama3', label: 'llama3' });
  const app = createApp({ office: () => office, token: 'x', hookToken: 'x' });
  await new Promise(ok => app.server.listen(0, '127.0.0.1', ok));
  office.listening(`http://127.0.0.1:${app.server.address().port}/delegate`);
  office.changeSettings({ delegate: { local: true } });
  try {
    const { id } = await office.start({ provider: 'openai', harness: 'codex', model: MODEL, folder: work, task: 'FIRST MSG', permission: 'auto' });
    let a = await when(id, 'it to finish', x => x.can.send);
    assert.deepEqual([a.status === 'error', a.permission], [false, 'auto']);
    const sent = JSON.stringify(model.last);
    assert.match(sent, /Helpers: do the work yourself/);
    assert.match(sent, /delegate/);
    assert.ok((model.last.tools || []).some(t => /office/.test(JSON.stringify(t))), JSON.stringify(model.last.tools?.map(t => t.name || t.type)));
    await office.permission(id, { mode: 'ask' });
    await office.message(id, { text: 'SECOND MSG' });
    a = await when(id, 'the next answer', x => x.can.send && /SECOND MSG/.test(x.line));
    assert.deepEqual([a.status === 'error', a.permission], [false, 'ask']);
  } finally { ready.models.pop(); office.listening(''); app.server.closeAllConnections(); app.server.close(); }
});

test('Codex: a chat that reviews is in a read-only sandbox until the review is over', { skip }, async () => {
  withChange(work);
  const dev = await begin('FIRST MSG'), rev = await begin('FIRST MSG');
  for (const id of [dev, rev]) await when(id, 'it to finish', x => x.can.send);
  const sandbox = () => JSON.stringify(model.last.input).match(/sandbox_mode`? is `?([a-z-]+)/g)?.at(-1);
  const { id } = await office.review({ developerId: dev, reviewerId: rev });
  await until('the review', () => !['reviewing', 'paused'].includes(office.state().reviews.find(r => r.id === id).status));
  assert.match(sandbox(), /read-only/);
  await when(rev, 'it to be free again', x => x.can.permission);
  await office.message(rev, { text: 'SECOND MSG' });
  await when(rev, 'its answer', x => x.can.send && /SECOND MSG/.test(x.line));
  assert.match(sandbox(), /workspace-write/);
});
