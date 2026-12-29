import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { rollout } from '../adapters/codex.js';
import { chat, summary } from '../adapters/claude.js';
import { sessions } from '../adapters/opencode.js';
import { answer, claudeAsk, showAll } from '../asks.js';
import { hooksBlocked, hooksCurrent, hooksOn, nudge, setHooks } from '../claude-hooks.js';
import { clip, plain, programs, tail } from '../lib.js';
import { buildProviders, providerOf } from '../providers.js';
import { tempDir } from '../pretend/helpers.js';

test('providerOf: the model decides, then the harness', () => {
  const cases = [
    ['claude-opus-5-6', 'claude', 'anthropic'], ['opus', 'claude', 'anthropic'], ['claude-agent/haiku', 'opencode', 'anthropic'], ['claude-agent/opus#high', 'opencode', 'anthropic'],
    ['github-copilot/gemini-3-pro', 'opencode', 'google'], ['github-copilot/claude-sonnet-5.5', 'opencode', 'anthropic'], ['github-copilot/gpt-6', 'opencode', 'openai'],
    ['gpt-6-luna', 'codex', 'openai'], ['o4-mini', 'copilot', 'openai'], ['openai/gpt-6', 'opencode', 'openai'], ['gemini-3-flash', 'copilot', 'google'], ['grok-4.6', 'grok', 'xai'], ['composer-2', 'grok', 'xai'],
    ['openrouter/x-ai/grok-4', 'opencode', 'xai'], ['openrouter/deepseek/deepseek-v4', 'opencode', 'open'], ['openrouter/qwen/qwen4-coder', 'opencode', 'open'], ['openrouter/moonshotai/kimi-k3', 'opencode', 'open'],
    ['openrouter/z-ai/glm-5', 'opencode', 'open'], ['groq/llama-5-70b', 'opencode', 'open'], ['opencode/big-pickle', 'opencode', 'open'], ['mistral/devstral-3', 'opencode', 'open'],
    ['', 'claude', 'anthropic'], ['', 'codex', 'openai'], ['', 'antigravity', 'google'], ['', 'grok', 'xai'], ['', 'copilot', 'other'], [undefined, 'other', 'other'], ['auto', 'copilot', 'other'], ['claude-sonnet-5', 'antigravity', 'anthropic'],
  ];
  for (const [model, harness, want] of cases) assert.equal(providerOf(model, harness), want, `${model} in ${harness}`);
});

test('routes: the only ready way is used, several mean the user picks, a chosen one never moves', () => {
  const claude = { installed: true, canStart: true, models: [{ id: 'haiku' }] }, off = { installed: false, canStart: false, why: 'Not here.', models: [] };
  const copilot = { installed: true, canStart: true, models: [{ id: 'claude-haiku-4.5' }] };
  const route = (infos, routes) => buildProviders(infos, routes).find(p => p.id === 'anthropic').route;
  assert.equal(route({ claude, copilot: off }).harness, 'claude');
  assert.equal(route({ claude: off, copilot }).harness, 'copilot');
  assert.equal(route({ claude, copilot }).harness, '');
  assert.equal(route({ claude: off, copilot: off }).harness, '');
  assert.deepEqual(route({ claude: off, copilot }, { anthropic: { harness: 'claude', account: '', model: 'haiku' } }), { harness: 'claude', account: '', model: 'haiku' });
  const gone = buildProviders({ claude }, { google: { harness: 'opencode', account: 'some-login', model: '' } }).find(p => p.id === 'google');
  assert.ok(gone.options.some(o => o.account === 'some-login' && !o.ready && o.why));
});

const say = (text, more) => ({ type: 'assistant', cwd: '/w', message: { model: 'claude-haiku', stop_reason: 'end_turn', content: [{ type: 'text', text }], ...more } });
const use = (id, name, input) => ({ type: 'assistant', message: { model: 'claude-haiku', stop_reason: 'tool_use', content: [{ type: 'tool_use', id, name, input }] } });
const result = id => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
test('a Claude transcript: status, line, open question, title', () => {
  assert.deepEqual(['done', 'line', 'model', 'cwd'].map(k => summary([say('**All** `done`.')])[k]), [true, 'All done.', 'claude-haiku', '/w']);
  assert.deepEqual([summary([say('x'), use('1', 'Bash', {})]).phase, summary([use('1', 'Bash', {})]).open.name], ['working', 'Bash']);
  assert.deepEqual([summary([use('1', 'Bash', {}), result('1')]).phase, summary([use('1', 'Bash', {}), result('1')]).open], ['thinking', null]);
  assert.equal(summary([say('x'), { type: 'user', message: { content: 'more' } }]).done, false);
  assert.equal(summary([{ type: 'custom-title', customTitle: 'Mine' }, { type: 'last-prompt', lastPrompt: 'p' }]).title, 'Mine');
  assert.equal(summary([]).line, '');
  assert.deepEqual(chat([{ type: 'user', message: { content: 'hi <system-reminder>secret</system-reminder>' } }, { type: 'user', isMeta: true, message: { content: 'x' } }, { type: 'user', message: { content: '<command-name>/x</command-name>' } }, say('yo'), use('1', 'Bash', { command: 'ls' })]).map(i => [i.who, i.text]), [['you', 'hi'], ['agent', 'yo'], ['tool', 'Bash: ls']]);
});

test('a Codex log and an opencode list', () => {
  const ev = type => ({ type: 'event_msg', payload: { type } }), item = p => ({ type: 'response_item', payload: p });
  assert.deepEqual(rollout([ev('task_started'), item({ type: 'reasoning' })]), { line: '', said: '', error: '', mcp: '', phase: 'thinking', busy: true });
  assert.deepEqual(rollout([ev('task_started'), item({ type: 'message', role: 'assistant', content: [{ text: 'Hi' }] }), ev('task_complete')]), { line: 'Hi', said: 'Hi', error: '', mcp: '', phase: 'working', busy: false });
  assert.equal(rollout([ev('task_started'), ev('turn_aborted')]).busy, false);
  const now = 10_000_000, row = (id, time, more) => ({ id, time: { created: 1, updated: now, ...time }, title: id, location: { directory: '/w' }, model: { id: 'gemini-3', providerID: 'github-copilot' }, ...more });
  const got = sessions([row('a', { busy: 5, idle: 4 }), row('b', { busy: 4, idle: 5 }, { parentID: 'a', agent: 'general' }), row('old', { updated: 1 })], now);
  assert.deepEqual(got.map(a => [a.id, a.status, a.model, a.account, a.role]), [['opencode:a', 'working', 'github-copilot/gemini-3', 'github-copilot', 'Manager'], ['opencode:a/b', 'done', 'github-copilot/gemini-3', 'github-copilot', 'general']]);
});

test('asks: exact detail, several questions in turn, no double answers', () => {
  let got;
  const p = [claudeAsk('p', 'Edit', { file_path: '/a', old_string: 'x\ny', new_string: 'z' }, d => { got = d; })];
  assert.equal(p[0].ask.detail, '/a\n- x\n- y\n+ z');
  assert.throws(() => answer(p, { askId: 'p' }), /Pick a choice/);
  assert.throws(() => answer(p, { askId: 'p', optionId: 'maybe' }), /no longer there/);
  assert.throws(() => answer(p, { askId: 'q', optionId: 'allow' }), /already answered/);
  answer(p, { askId: 'p', optionId: 'deny', text: 'use tabs' });
  assert.deepEqual([got, p.length], [{ behavior: 'deny', message: 'use tabs' }, 0]);
  const input = { questions: [{ question: 'A?', options: [{ label: 'One' }] }, { question: 'B?', multiSelect: true, options: [{ label: 'Two' }] }] };
  const q = [claudeAsk('q', 'AskUserQuestion', input, d => { got = d; })];
  answer(q, { askId: 'q:0', optionId: '0' });
  assert.equal(q[0].ask.text, 'B?');
  assert.throws(() => answer(q, { askId: 'q:0', optionId: '0' }), /already answered/);
  answer(q, { askId: 'q:1', text: 'Two, Three' });
  assert.deepEqual(got.updatedInput.answers, { 'A?': 'One', 'B?': 'Two, Three' });
  assert.match(showAll('x'.repeat(20_010)), /10 more characters are not shown/);
});

test('connecting Claude keeps everything else, backs up, follows links and undoes itself', () => {
  const dir = tempDir(), real = path.join(dir, 'dotfiles.json'), file = path.join(dir, 'claude/settings.json'), mine = { model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'mine' }] }], Notification: [] } };
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(real, JSON.stringify(mine), { mode: 0o640 });
  fs.symlinkSync(real, file);
  const base = path.dirname(file), read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  setHooks(base, `${dir}/o'ffice`, true);
  setHooks(base, `${dir}/o'ffice`, true); // twice changes nothing
  assert.ok(hooksOn(base) && fs.lstatSync(file).isSymbolicLink());
  assert.deepEqual([read().model, read().hooks.Stop.length, read().hooks.PermissionRequest.length, fs.statSync(real).mode & 0o777], ['opus', 3, 1, 0o640]);
  assert.ok(fs.readdirSync(dir).some(f => f.includes('.before-agent-office-')));
  assert.ok(hooksCurrent(base, `${dir}/o'ffice`) && !hooksCurrent(base, `${dir}/elsewhere`));
  const text = fs.readFileSync(file, 'utf8'), at = fs.statSync(real).mtimeMs;
  nudge(base); // only the date moves
  assert.ok(fs.readFileSync(file, 'utf8') === text && fs.statSync(real).mtimeMs >= Math.floor(at));
  const old = read(); // the hooks of the first version still count as connected, but need one more click
  delete old.hooks.ConfigChange;
  fs.writeFileSync(real, JSON.stringify(old));
  assert.deepEqual([hooksOn(base), hooksCurrent(base, `${dir}/o'ffice`)], [true, false]);
  setHooks(base, dir, false);
  assert.ok(!hooksOn(base));
  assert.deepEqual(read(), { model: 'opus', hooks: { Stop: mine.hooks.Stop } });
  fs.writeFileSync(real, '{ broken');
  assert.throws(() => setHooks(base, dir, true), /has a mistake in it, so nothing was changed/);
  assert.equal(fs.readFileSync(real, 'utf8'), '{ broken');
  const managed = path.join(dir, 'managed');
  fs.mkdirSync(path.join(managed, 'managed-settings.d'), { recursive: true });
  assert.equal(hooksBlocked(base, managed), '');
  fs.writeFileSync(path.join(managed, 'managed-settings.d/a.json'), '{"allowManagedHooksOnly":true}');
  assert.match(hooksBlocked(base, managed), /^Your company manages Claude Code/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('small helpers', () => {
  assert.equal(clip('a  b\nc', 4), 'a b…');
  assert.equal(plain('# Title\n- see [the docs](http://x) and `code`'), 'Title see the docs and code');
  assert.ok(programs('/opt/bin/node /usr/local/bin/amp.js --x').includes('amp') && !programs('vim aider-notes.txt').includes('aider'));
  const dir = tempDir(), file = path.join(dir, 'a.jsonl'), ids = rows => rows.map(r => r.n);
  fs.writeFileSync(file, `${JSON.stringify({ n: 1, pad: 'x'.repeat(500) })}\n{"n":2}\nhalf a li`);
  assert.deepEqual(tail(file, ids, 100), [2]);
  fs.appendFileSync(file, '\n{"n":3}\n');
  assert.deepEqual(tail(file, ids, 100), [2, 3]);
  assert.equal(tail(path.join(dir, 'none'), ids), null);
  fs.rmSync(dir, { recursive: true, force: true });
});
