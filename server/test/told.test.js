import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as antigravity from '../adapters/antigravity.js';
import { summary } from '../adapters/claude.js';
import { rollout } from '../adapters/codex.js';
import * as copilot from '../adapters/copilot.js';
import { spentToday } from '../adapters/opencode.js';
import { limitOf, plain } from '../lib.js';
import { createMcp } from '../mcp.js';
import { makerOf, providerOf } from '../providers.js';
import { createSettings } from '../settings.js';
import { spellOut } from '../skills.js';

const temp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'office-told-')));

test('MCP servers: pasted as their makers show them, kept private, only names shown', () => {
  const dir = temp(), file = path.join(dir, 'mcp.json'), mcp = createMcp(file);
  mcp.add('{"mcpServers":{"docs":{"command":"/usr/bin/npx","args":["x"],"env":{"KEY":"secret"}},"web":{"url":"https://mcp.example.com/a?key=secret"}}}');
  assert.deepEqual(mcp.list(), [{ name: 'docs', what: 'npx' }, { name: 'web', what: 'mcp.example.com' }]);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(Object.keys(createMcp(file).all()), ['docs', 'web']);
  for (const bad of ['no', '{}', '[]', '{"a":{}}', '{"office":{"command":"x"}}', '{"a b":{"command":"x"}}', '{"a":{"command":"x","args":"y"}}', '{"a":{"url":"file:///etc/passwd"}}', '{"a":{"command":"x","env":{"A":1}}}']) assert.throws(() => mcp.add(bad), /./, bad);
  mcp.remove('docs');
  assert.deepEqual(mcp.list().map(s => s.name), ['web']);
  fs.rmSync(dir, { recursive: true });
});

test('a skill typed as /name starts the way the agent\'s own tool starts one', () => {
  const dir = temp(), at = path.join(dir, '.claude/skills/office-test-skill');
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'SKILL.md'), '---\nname: office-test-skill\ndescription: A test\n---\nDo the thing.');
  assert.equal(spellOut('/office-test-skill now', 'claude', dir), '/office-test-skill now');
  assert.equal(spellOut('/office-test-skill now', 'opencode', dir), 'Use your "office-test-skill" skill. now');
  assert.match(spellOut('/office-test-skill now', 'codex', dir), /^Work the way[\s\S]*Do the thing\.[\s\S]*now$/, 'a tool that lacks it gets its text');
  for (const same of ['/no-such-skill x', 'use /office-test-skill', '/usr/bin/x', 'plain']) assert.equal(spellOut(same, 'codex', dir), same);
  fs.rmSync(dir, { recursive: true });
});

test('whose model it is does not depend on the tool that runs it', () => {
  for (const [id, harness, label, want] of [['gemini-3-pro', 'copilot', '', 'google'], ['neon', 'copilot', '', 'google'], ['x1', 'copilot', 'Gemini 4 Neon', 'google'], ['github-copilot/neon', 'opencode', '', 'google'], ['gpt-6-neon', 'copilot', '', 'openai'], ['opencode/big-pickle', 'opencode', 'Big Pickle', 'open']]) assert.equal(providerOf(id, harness, label), want, id);
  assert.equal(makerOf('google', 'neon'), 'Gemini');
  assert.equal(makerOf('open', 'opencode/deepseek-v4'), 'DeepSeek');
});

test('settings saved with ticked providers become the one switch', () => {
  const dir = temp();
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ delegate: { local: false, cheaper: true, others: ['openai'] }, breakMinutes: 30 }));
  const { values } = createSettings(dir);
  assert.deepEqual(values.delegate, { local: false, cheaper: true, elsewhere: true });
  assert.equal(values.breakMinutes, 30);
  fs.rmSync(dir, { recursive: true });
});

test('running out is told apart: the plan, a full chat, or another error', () => {
  for (const [text, want] of [["You've hit your monthly spend limit", 'usage'], ['usage limit reached, resets 4am', 'usage'], ['Error 429: too many requests', 'usage'], ['You are out of credits', 'usage'], ['exceeded your current quota', 'usage'],
    ['Your input exceeds the context window of this model', 'context'], ['prompt is too long: 210000 tokens', 'context'], ['API Error: Unable to connect', null], ['It stopped unexpectedly.', null], ['', null]]) assert.equal(limitOf(text), want, text);
  const row = (type, content, more) => ({ type, message: { model: 'm', content, stop_reason: 'stop_sequence' }, ...more }), text = t => [{ type: 'text', text: t }];
  const out = row('assistant', text("You've hit your limit"), { isApiErrorMessage: true });
  assert.equal(summary([row('user', text('go')), out]).error, "You've hit your limit");
  assert.equal(summary([out, row('user', text('go on'))]).error, '', 'a new turn clears it');
  assert.equal(summary([row('assistant', [{ type: 'tool_use', id: '1', name: 'mcp__docs__search' }])]).mcp, 'docs');
  assert.equal(summary([row('assistant', [{ type: 'tool_use', id: '1', name: 'mcp__docs__search' }]), row('user', text('next'))]).mcp, '');
  const ev = (type, more) => ({ type: 'event_msg', payload: { type, ...more } });
  assert.equal(rollout([ev('task_started'), ev('error', { message: 'usage limit' }), ev('task_complete')]).error, 'usage limit');
  assert.equal(rollout([ev('error', { message: 'x' }), ev('task_started')]).error, '');
});

test('plan usage from Antigravity, Copilot and opencode', () => {
  assert.deepEqual(antigravity.planOf({ groups: [{ name: 'Gemini Models', buckets: [{ window: 'weekly', remaining_fraction: 0.75, reset_time: '2027-01-05T00:00:00Z' }] }] }).limits, [{ label: 'This week', used: 25, resets: Date.parse('2027-01-05T00:00:00Z') }]);
  assert.equal(antigravity.planOf({}), null);
  const q = { hasQuota: true, remainingPercentage: 40, resetDate: '2027-01-01T00:00:00Z' };
  assert.deepEqual(copilot.planOf({ chat: q, premium_interactions: { ...q, hasQuota: false } }).limits.map(l => [l.label, l.used]), [['Chat this month', 60]]);
  assert.equal(copilot.planOf(null), null);
  const now = new Date(2026, 5, 5, 12).getTime(), s = (updated, providerID) => ({ id: 'x', time: { created: 1, updated }, model: { id: 'm', providerID }, tokens: { input: 5, output: 2 } });
  assert.equal(spentToday([s(now, 'opencode'), s(now - 864e5, 'opencode'), s(now, 'ollama')], now), 7);
});

test('an Antigravity chat: the words without their wrapping, and deleting names the chat last', async () => {
  const rows = [{ _at: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>\nHello\n</USER_REQUEST>\n<META>x</META>', created_at: '2026-01-01T00:00:00Z' }, { _at: 9, type: 'PLANNER_RESPONSE', source: 'MODEL', model: 'gemini-helium-high', content: '**Hi**', input_tokens: 5, output_tokens: 1 }];
  assert.deepEqual(antigravity.messages(rows).map(m => [m.who, m.text]), [['you', 'Hello'], ['agent', '**Hi**']]);
  assert.deepEqual([antigravity.about(rows).model, antigravity.about(rows).said, antigravity.about(rows).used.context], ['gemini-helium', '**Hi**', 6]);
  const dir = temp(), before = process.env.PATH;
  fs.writeFileSync(path.join(dir, 'agy'), `#!/bin/sh\necho "$@" > "${dir}/args"\n`, { mode: 0o755 });
  process.env.PATH = `${dir}:${before}`;
  try { await antigravity.default({ owned: new Map() }).forget('12345678-abcd'); } finally { process.env.PATH = before; }
  assert.equal(fs.readFileSync(path.join(dir, 'args'), 'utf8').trim(), 'conversations clean --yes 12345678-abcd');
  fs.rmSync(dir, { recursive: true });
});

test('minutes are typed, buttons of one\'s own are checked', () => {
  const dir = temp(), s = createSettings(dir);
  s.set({ breakMinutes: 7, restMinutes: 300, shortcuts: [{ kind: 'command', name: 'Dev', what: 'npm run dev' }], compactWindow: 400_000 }, []);
  assert.deepEqual([s.values.breakMinutes, s.values.restMinutes], [7, 300]);
  for (const bad of [{ breakMinutes: 0 }, { breakMinutes: 301 }, { breakMinutes: 1.5 }, { restMinutes: '5' }, { compactWindow: 5 }, { shortcuts: [{ kind: 'command', name: 'a', what: 'x\ny' }] }, { shortcuts: [{ kind: 'x', name: 'a', what: 'b' }] }, { shortcuts: [{ kind: 'app', name: 'a', what: 'b' }, { kind: 'app', name: 'a', what: 'c' }] }]) assert.throws(() => s.set(bad, []), /\w/, JSON.stringify(bad));
  fs.rmSync(dir, { recursive: true });
});

test('openIn defaults to CLI and merges checked harness choices', () => {
  const dir = temp(), s = createSettings(dir);
  assert.deepEqual(s.values.openIn, {});
  s.set({ openIn: { claude: 'app' } }, []);
  s.set({ openIn: { codex: 'cli' } }, []);
  assert.deepEqual(createSettings(dir).values.openIn, { claude: 'app', codex: 'cli' });
  assert.throws(() => s.set({ openIn: { nope: 'app' } }, []), /Pick the command line or the app\./);
  assert.throws(() => s.set({ openIn: { claude: 'web' } }, []), /Pick the command line or the app\./);
});

test('a table in a preview line reads as words', () => {
  assert.equal(plain('Done:\n| File | Lines |\n|---|---:|\n| `a.py` | 1 |'), 'Done: File, Lines. a.py, 1.');
  assert.equal(plain('a - b\n- one'), 'a - b one');
});
