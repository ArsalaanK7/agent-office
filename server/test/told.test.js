import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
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
