// The whole app on made-up Macs: a temp home and a PATH that holds only the pretend tools named here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { sleep, startOffice, tempDir, until } from '../pretend/helpers.js';

const PLAN = 'claude-haiku-4.5,gpt-5-mini,gemini-3-flash'; // what this pretend Copilot plan offers

function mac(tools, extra = {}) {
  const home = tempDir(), bin = path.join(home, 'bin');
  fs.mkdirSync(path.join(home, 'work'));
  fs.mkdirSync(bin);
  const script = (name, text) => fs.writeFileSync(path.join(bin, name), text, { mode: 0o755 });
  for (const t of tools) script(t, `#!/bin/sh\nexec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' ${t} "$@"\n`);
  // The login shell is where the app must learn the PATH from.
  script('shell', `#!/bin/sh\nprintf 'noise from a profile\\n<path>${bin}:/usr/bin:/bin</path>'\n`);
  const env = { HOME: home, SHELL: path.join(bin, 'shell'), PATH: '/usr/bin:/bin', FAKE_MODELS: PLAN, AGENT_OFFICE_DEBUG: '1', ...Object.fromEntries(['CONFIG', 'DATA', 'STATE', 'CACHE'].map(x => [`XDG_${x}_HOME`, path.join(home, x)])), ...extra };
  return { env, home, work: path.join(home, 'work') };
}

const MACS = [
  { name: 'only Claude Code', tools: ['claude'], ready: { anthropic: ['Claude Code'] } },
  { name: 'Claude Code and Copilot', tools: ['claude', 'copilot'], ready: { anthropic: ['Claude Code', 'Copilot CLI'], openai: ['Copilot CLI'], google: ['Copilot CLI'] } },
  { name: 'only Copilot', tools: ['copilot'], ready: { anthropic: ['Copilot CLI'], openai: ['Copilot CLI'], google: ['Copilot CLI'] } },
  { name: 'only Codex', tools: ['codex'], ready: { openai: ['Codex'] } },
  { name: 'nothing installed', tools: [], ready: {} },
  { name: 'Claude and Copilot installed but signed out', tools: ['claude', 'copilot'], signedOut: 'claude,copilot', ready: {} },
];

describe('made-up Macs', { concurrency: true }, () => {
for (const m of MACS) {
  test(`a Mac with ${m.name}`, async () => {
    const { env, home, work } = mac(m.tools, m.signedOut && { FAKE_SIGNED_OUT: m.signedOut });
    const office = await startOffice(env);
    try {
      let s = await until('every tool to be looked at', async () => { const x = await office.state(); return x.harnesses.length === 6 && x; });
      const ready = Object.fromEntries(s.providers.map(p => [p.id, p.options.filter(o => o.ready).map(o => o.label)]).filter(([, o]) => o.length));
      assert.deepEqual(ready, m.ready);
      assert.deepEqual(s.providers.slice(0, Object.keys(ready).length).map(p => p.id).sort(), Object.keys(ready).sort(), 'ready providers come first');
      for (const p of s.providers) for (const o of p.options) assert.ok(o.ready ? !o.why : /^[A-Z].{15,}\.$/.test(o.why) || o.why.endsWith('come back.'), `${o.label}: ${o.why}`);
      assert.equal(s.settings.provider, '');
      if (ready.anthropic?.includes('Claude Code')) assert.deepEqual(s.providers.find(p => p.id === 'anthropic').options.find(o => o.harness === 'claude').models[0], { id: 'haiku', label: 'Claude Haiku 5.5', tier: 'small', local: false });

      const start = async (provider, more = {}) => office.call('POST', '/api/agents', { provider, folder: work, task: 'hi', ...more });
      for (const p of s.providers) {
        const usable = p.options.filter(o => o.ready), r = await start(p.id);
        if (usable.length === 1) {
          assert.equal(r.status, 200, r.text);
          const a = await office.when(r.json.id, 'its answer', x => /^Hello from/.test(x.line) && x.can.send);
          assert.deepEqual([a.provider, a.label, a.via], [p.id, p.label, usable[0].label]);
        } else if (usable.length) {
          assert.deepEqual([r.status, r.json.error, p.route.harness], [409, `Choose what runs ${p.label} in Settings.`, '']);
          for (const o of usable) assert.equal((await start(p.id, { harness: o.harness, account: o.account })).status, 200);
          await office.post(`/routes/${p.id}`, { harness: 'copilot', account: '', model: 'claude-haiku-4.5' });
          const { json } = await start(p.id);
          assert.equal((await office.agent(json.id)).harness, 'copilot');
        } else {
          assert.equal(r.status, 409);
          assert.match(r.json.error, new RegExp(`^${p.label} is not set up on this Mac yet\\. `));
        }
      }
      if (m.signedOut) assert.match(s.harnesses.find(h => h.id === 'copilot').why, /copilot login/);
      assert.equal(office.output().replace(/Agent Office is open.*\n/, ''), '');
    } finally { await office.stop(); fs.rmSync(home, { recursive: true, force: true }); }
  });
}

test('an agent over ACP: permission, form, child, cancel, crash, come back, queue', async () => {
  const { env, home, work } = mac(['opencode'], { FAKE_MODELS: 'github-copilot/gemini-3-flash,openai/gpt-5-mini', FAKE_LOGINS: '[{"id":"github-copilot"},{"id":"openai"}]' });
  const office = await startOffice(env);
  try {
    const start = { provider: 'google', harness: 'opencode', account: 'github-copilot', folder: work };
    await until('opencode', async () => (await office.state()).providers.find(p => p.id === 'google')?.options.some(o => o.ready));
    const { id } = await office.post('/agents', { ...start, task: 'PERMIT' });
    let a = await office.when(id, 'the ask', x => x.ask);
    assert.deepEqual([a.provider, a.label, a.via, a.model], ['google', 'Gemini', 'opencode, GitHub Copilot', 'github-copilot/gemini-3-flash']);
    assert.equal(a.ask.detail, '/x/a.txt\n- one\n+ two');
    assert.deepEqual(a.ask.options.map(o => o.id), ['y', 'n']);
    assert.equal(a.can.steer, false);
    assert.equal((await office.post(`/agents/${id}/message`, { text: 'after', when: 'now' })).note, 'Queued. Sends when it finishes.');
    await office.post(`/agents/${id}/answer`, { askId: a.ask.id, text: 'use tabs' }); // a note alone means no
    await office.when(id, 'the note, then the queued message', x => / after$/.test(x.line) && x.can.send);
    const said = (await office.call('GET', `/api/agents/${id}/log`)).json.items.map(i => i.text);
    assert.ok(said.includes('permission: n') && said.indexOf('use tabs') < said.indexOf('after'), said.join('|'));

    await office.post(`/agents/${id}/message`, { text: 'ASK' });
    a = await office.when(id, 'the first question', x => x.ask);
    assert.deepEqual([a.ask.kind, a.ask.text, a.ask.allowText], ['question', 'Which color?', true]);
    await office.post(`/agents/${id}/answer`, { askId: a.ask.id, optionId: '1' });
    a = await office.when(id, 'the second question', x => x.ask?.text === 'How many days?');
    assert.deepEqual([a.ask.kind, a.status], ['input', 'input']);
    await office.post(`/agents/${id}/answer`, { askId: a.ask.id, text: '3' });
    await office.when(id, 'both answers', x => x.line.includes('{"action":"accept","content":{"color":"b","days":3}}'));

    await office.post(`/agents/${id}/message`, { text: 'CHILD' });
    const kid = await until('the employee', async () => (await office.state()).agents.find(x => x.parentId === id && x.line));
    assert.deepEqual([kid.name, kid.role, kid.line, kid.status], ['Read the docs', 'Employee', 'kid is reading', 'working']);
    await office.when(kid.id, 'the employee to finish', x => x.status === 'done');

    await office.when(id, 'it to rest', x => x.can.send);
    await office.post(`/agents/${id}/message`, { text: 'HANG' });
    await office.when(id, 'it to hang', x => x.ask);
    await office.post(`/agents/${id}/stop`);
    a = await office.when(id, 'it to stop', x => x.can.send && !x.ask);
    assert.notEqual(a.status, 'error');

    await office.post(`/agents/${id}/message`, { text: 'CRASH' });
    a = await office.when(id, 'the crash to show', x => x.status === 'error');
    assert.equal(a.line, 'opencode stopped unexpectedly. Send a message to start it again.');
    await office.post(`/agents/${id}/message`, { text: 'back' });
    await office.when(id, 'it to come back', x => /: back$/.test(x.line) && x.can.send);
  } finally { await office.stop(); fs.rmSync(home, { recursive: true, force: true }); }
});

test('a restart keeps the link, the settings and the agents; a damaged file is set aside', async () => {
  const { env, home, work } = mac(['claude']), office = path.join(home, 'office');
  let o = await startOffice({ ...env, AGENT_OFFICE_HOME: office });
  const { token } = o;
  await until('claude', async () => (await o.state()).providers.some(p => p.options.some(x => x.ready)));
  await o.post('/settings', { provider: 'anthropic', folder: work, world: 'tower', setupDone: true, restMinutes: 240 });
  await o.post('/routes/anthropic', { harness: 'claude', account: '', model: 'haiku' });
  const { id } = await o.post('/agents', { folder: work, task: 'hi' }); // the default provider fills in
  await o.when(id, 'its answer', x => x.can.send);
  assert.equal(fs.statSync(office).mode & 0o777, 0o700);
  for (const f of ['token', 'live.json', 'settings.json', 'owned.json']) assert.equal(fs.statSync(path.join(office, f)).mode & 0o777, 0o600, f);
  await o.stop();
  assert.ok(!fs.existsSync(path.join(office, 'live.json')));

  o = await startOffice({ ...env, AGENT_OFFICE_HOME: office });
  assert.equal(o.token, token);
  const s = await o.state();
  assert.deepEqual([s.settings.world, s.settings.restMinutes, s.providers[0].route.model], ['tower', 240, 'haiku']);
  assert.equal(s.agents.find(a => a.id === id)?.owned, true);
  await o.stop();

  fs.writeFileSync(path.join(office, 'settings.json'), '{"provider": "anthr');
  o = await startOffice({ ...env, AGENT_OFFICE_HOME: office });
  const t = await o.state();
  assert.equal(t.settings.provider, '');
  assert.match(t.notice, /settings file was damaged/);
  assert.ok(fs.readdirSync(office).some(f => f.startsWith('settings.json.damaged-')));
  await o.stop();
  await sleep(0);
  fs.rmSync(home, { recursive: true, force: true });
});
});
