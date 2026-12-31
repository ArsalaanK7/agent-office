// Delegation end to end: the real `claude` with a stand-in model hands work, through the real MCP tool,
// to a stand-in opencode running a model "on this Mac".
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { which } from '../lib.js';
import { fakeModel, lastText } from '../pretend/fake-model.js';
import { startOffice, tempDir, until } from '../pretend/helpers.js';

const skip = !which('claude') && 'claude is not installed';
let model, office, dir, work, calls;
const seen = [];

before(async () => {
  if (skip) return;
  model = await fakeModel(body => {
    const t = lastText(body), tool = (body.tools || []).find(x => x.name === 'mcp__office__delegate');
    if (!(body.tools || []).some(x => x.name === 'Bash')) return [{ text: 'Test' }];
    seen.push({ t, tool, all: JSON.stringify(body) });
    if (/DELEGATE TASK/.test(t)) return [{ tool: tool?.name || 'Bash', input: { task: 'PERMIT', model: 'ollama/llama3' } }];
    return [{ text: `Got: ${t.slice(0, 200)}` }];
  });
  dir = tempDir();
  work = path.join(dir, 'work');
  calls = path.join(dir, 'calls');
  const config = path.join(dir, 'claude'), bin = path.join(dir, 'bin');
  for (const d of [work, config, bin]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, projects: { [work]: { hasTrustDialogAccepted: true } } }));
  const script = (name, text) => fs.writeFileSync(path.join(bin, name), text, { mode: 0o755 });
  script('opencode', `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' opencode "$@"\n`);
  script('shell', `#!/bin/sh\nprintf '<path>${bin}:${path.dirname(which('claude'))}:/usr/bin:/bin</path>'\n`);
  office = await startOffice({ HOME: dir, SHELL: path.join(bin, 'shell'), PATH: '/usr/bin:/bin', FAKE_MODELS: 'ollama/llama3', FAKE_CALLS: calls, CLAUDE_CONFIG_DIR: config, ANTHROPIC_BASE_URL: model.url, ANTHROPIC_AUTH_TOKEN: 'not-a-real-key', CODEX_HOME: path.join(dir, 'codex'), XDG_DATA_HOME: path.join(dir, 'data'), XDG_CONFIG_HOME: path.join(dir, 'config'), XDG_STATE_HOME: path.join(dir, 'state'), XDG_CACHE_HOME: path.join(dir, 'cache') });
});
after(async () => {
  await office?.stop();
  model?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

test('Claude hands a task to a local model, and the helper asks as usual', { skip }, async () => {
  const local = await until('the local model', async () => (await office.state()).providers.find(p => p.id === 'open')?.options.find(o => o.ready && o.account === 'ollama'), 40_000);
  assert.equal(local.models[0].local, true);
  await office.post('/settings', { delegate: { local: true } });
  const { id } = await office.post('/agents', { provider: 'anthropic', harness: 'claude', account: '', model: 'opus', folder: work, task: 'DELEGATE TASK' });
  const helper = await until('the helper to ask', async () => (await office.state()).agents.find(x => x.parentId === id && x.ask), 30_000);
  assert.deepEqual([helper.role, helper.provider, helper.harness, helper.place, helper.table], ['Helper', 'open', 'opencode', 'meeting', id]);
  assert.equal((await office.agent(id)).place, 'meeting');
  const programs = execFileSync('/bin/ps', ['-axo', 'command='], { encoding: 'utf8' }).split('\n').filter(l => l.includes(path.resolve(import.meta.dirname, '../delegate-mcp.js')));
  assert.deepEqual(programs, [], 'the engine serves the tool itself');
  await office.post(`/agents/${encodeURIComponent(helper.id)}/answer`, { askId: helper.ask.id, optionId: 'y' });
  await office.when(id, 'the answer to come back', x => /permission: y/.test(x.line) && x.can.send, 30_000);
  const first = seen.find(s => /DELEGATE TASK/.test(s.t));
  assert.match(first.all, /Helpers: do the work yourself/);
  assert.deepEqual(first.tool.input_schema.properties.model.enum, ['ollama/llama3']);
  // The helper got no tool of its own.
  const opened = fs.readFileSync(calls, 'utf8').split('\n');
  assert.ok(opened.includes('opencode new 0 []') && !opened.some(l => l.includes('new 1')));
});
