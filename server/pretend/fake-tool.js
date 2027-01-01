// Pretends to be `claude`, `codex`, `copilot`, `opencode`, `grok` or `agy`, depending on the name it was started under.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const name = path.basename(process.argv[2] || ''), args = process.argv.slice(3);
const out = m => process.stdout.write(JSON.stringify(m) + '\n');
const lines = fn => readline.createInterface({ input: process.stdin }).on('line', l => fn(JSON.parse(l))).on('close', () => process.exit());
// Writes down what reached the pretend model, so a test can show when nothing did.
const note = text => process.env.FAKE_CALLS && fs.appendFileSync(process.env.FAKE_CALLS, `${name} ${text}\n`);
const signedOut = (process.env.FAKE_SIGNED_OUT || '').split(',').includes(name);

if (args[0] === '--version') console.log(`${name} 1.2.3`);
else if (name === 'claude') {
  if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: !signedOut })); process.exitCode = signedOut ? 1 : 0; }
  else { let held = null; lines(m => {
    if (m.request?.subtype === 'set_permission_mode') note(`mode ${m.request.mode}`);
    if (m.request?.subtype === 'rename_session') note(`title ${m.request.title}`);
    if (m.request?.subtype === 'apply_flag_settings') note(`effort ${m.request.settings.effortLevel}`);
    if (m.request?.subtype === 'side_question') { note('model'); return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { response: `Aside: ${m.request.question}` } } }); }
    if (m.type === 'control_request') return out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { models: [{ value: 'default', displayName: 'Default' }, { value: 'haiku', displayName: 'Haiku 5.5' }, { value: 'opus', displayName: 'Opus 5.6' }] } } });
    if (m.type !== 'user') return;
    if (held) return held.push(m); // sent while it was busy: read, and said back, only when the step is over
    const read = x => { note('model'); out({ ...x, isReplay: true }); out({ type: 'assistant', message: { model: 'claude-haiku', content: [{ type: 'text', text: 'Hello from claude' }] } }); };
    const end = () => out({ type: 'result', subtype: 'success', result: 'ok' });
    read(m);
    if (!/SLOW STEP/.test(m.message.content)) return end();
    held = [];
    setTimeout(() => { held.forEach(read); held = null; end(); }, 1500);
  }); }
} else if (name === 'codex') {
  if (args[0] === 'login') process.exitCode = signedOut ? 1 : 0;
  else lines(m => {
    if (m.method === 'thread/start') return out({ id: m.id, result: { thread: { id: 'thread-1' }, model: 'gpt-test' } });
    if (m.id) out({ id: m.id, result: {} });
    if (m.method === 'turn/start' || m.method === 'turn/steer') note('model');
    if (m.method === 'turn/start' && m.params.effort) note(`effort ${m.params.effort}`);
    if (m.method === 'thread/name/set') note(`title ${m.params.name}`);
    if (m.method === 'turn/start') {
      const say = (method, p) => out({ method, params: { threadId: 'thread-1', ...p } });
      say('turn/started', { turn: { id: 't1' } });
      say('item/completed', { item: { type: 'agentMessage', text: 'Hello from codex' } });
      say('turn/completed', { turn: { id: 't1', status: 'completed' } });
    }
  });
} else acp();

function acp() {
  if (args[0] === 'auth') return console.log(process.env.FAKE_LOGINS || '[]');
  if (args[0] === 'debug') return console.log(args[1] === 'config' ? process.env.FAKE_CONFIG || '[]' : '/nowhere/opencode.db');
  if (args[0] === 'api') {
    if (args[2] === 'patch') note(`title ${JSON.parse(args.at(-1)).title}`);
    return console.log('{"data":[],"cursor":{}}');
  }
  const models = (process.env.FAKE_MODELS || '').split(',').filter(Boolean);
  const waiting = new Map();
  let next = 100, sessions = 0, cancelled = null, model = models[0], reviews = 0;
  const ask = (method, params) => new Promise(ok => { waiting.set(next, ok); out({ jsonrpc: '2.0', id: next++, method, params }); });
  const picker = () => ({ configOptions: [{ id: 'model', category: 'model', type: 'select', currentValue: model, options: models.map(m => ({ value: m, name: m })) },
    { id: 'effort', category: 'thought_level', type: 'select', currentValue: 'low', options: ['low', 'high'].map(v => ({ value: v, name: v })) },
    ...({ agy: [{ id: 'mode', currentValue: 'default' }], copilot: [{ id: 'allow_all', currentValue: 'off' }] }[name] || [])] });
  lines(async m => {
    if (!m.method) return waiting.get(m.id)?.(m.result);
    const answer = result => out({ jsonrpc: '2.0', id: m.id, result }), sessionId = m.params?.sessionId;
    const update = (u, _meta) => out({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: { ...u, ...(_meta && { _meta }) } } });
    const say = (text, meta) => update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } }, meta);
    if (m.method === 'initialize') return answer({ protocolVersion: 1, agentCapabilities: { loadSession: true } });
    if (m.method === 'session/new') note(`new ${m.params.mcpServers.length} ${JSON.stringify(m.params.mcpServers[0]?.env || [])}`);
    if (m.method === 'session/prompt' && m.params.prompt[0].text.startsWith('/rename ')) { note(`title ${m.params.prompt[0].text.slice(8)}`); say('Session renamed'); return answer({ stopReason: 'end_turn' }); }
    if (m.method === 'session/prompt' || m.method === '_session/steering') note('model');
    if (m.method === 'session/new') return signedOut ? out({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'Authentication required' } }) : answer({ sessionId: `${name}-${process.pid}-${++sessions}`, ...picker() });
    if (m.method === 'session/load') { say('an old message'); return answer(picker()); }
    if (m.method === 'session/set_config_option' && m.params.configId !== 'model') { note(`${m.params.configId} ${m.params.value}`); return answer(picker()); }
    if (m.method === 'session/set_config_option') { model = m.params.value; return answer(picker()); }
    if (m.method === 'session/cancel') return cancelled?.();
    if (m.method !== 'session/prompt') return answer({});
    const text = m.params.prompt[0].text;
    if (/REVIEW: CLEAN/.test(text)) say(reviews++ ? 'All fixed.\nREVIEW: CLEAN' : 'a.txt:1 is wrong.\nREVIEW: CHANGES');
    else if (/<<<TEST COMMAND>>>/.test(text)) say('<<<TEST COMMAND>>>\nmake unit\n<<<END TEST COMMAND>>>');
    else if (/<<<PULL REQUEST>>>/.test(text)) say('Done.\n<<<PULL REQUEST>>>\nAdd a file\n## Summary\nIt adds a file.\n<<<END PULL REQUEST>>>');
    else if (/AUTO/.test(text)) {
      const answers = [];
      for (const [kind, rawInput, locations] of [['execute', { command: 'ls -la' }], ['execute', { command: 'rm -r x' }], ['edit', {}, [{ path: 'a.txt' }]], ['edit', {}, [{ path: '/etc/hosts' }]]]) {
        const r = await ask('session/request_permission', { sessionId, toolCall: { toolCallId: `a${answers.length}`, title: JSON.stringify(rawInput.command || locations), kind, rawInput, locations }, options: [{ optionId: 'y', name: 'Allow', kind: 'allow_once' }, { optionId: 'n', name: 'Reject', kind: 'reject_once' }] });
        answers.push(r.outcome.optionId);
      }
      say(`auto: ${answers.join(' ')}`);
    } else if (/PERMIT/.test(text)) {
      const r = await ask('session/request_permission', { sessionId, toolCall: { toolCallId: 'c1', title: 'Write', content: [{ type: 'diff', path: '/x/a.txt', oldText: 'one', newText: 'two' }] }, options: [{ optionId: 'y', name: 'Allow', kind: 'allow_once' }, { optionId: 'always', name: 'Always', kind: 'allow_always' }, { optionId: 'n', name: 'Reject', kind: 'reject_once' }] });
      say(`permission: ${r.outcome.optionId || r.outcome.outcome}`);
    } else if (/ASK/.test(text)) {
      const r = await ask('elicitation/create', { sessionId, mode: 'form', message: 'Two things', requestedSchema: { type: 'object', properties: {
        color: { type: 'string', description: 'Which color?', oneOf: [{ const: 'r', title: 'Red' }, { const: 'b', title: 'Blue' }] }, color_custom: { type: 'string' }, days: { type: 'integer', description: 'How many days?' } } } });
      say(`form: ${JSON.stringify(r)}`);
    } else if (/CHILD/.test(text)) {
      const meta = { 'opencode/child-session': { id: 'kid', parentID: sessionId, depth: 1, title: 'Read the docs' } };
      update({ sessionUpdate: 'tool_call', toolCallId: 'kid:1', title: 'Read' }, meta);
      say('kid is reading', meta);
      await new Promise(ok => setTimeout(ok, 1500));
      say('child done');
    } else if (/HANG/.test(text)) {
      ask('session/request_permission', { sessionId, toolCall: { title: 'Wait' }, options: [{ optionId: 'y', name: 'Allow', kind: 'allow_once' }] });
      await new Promise(ok => { cancelled = ok; });
      return answer({ stopReason: 'cancelled' });
    } else if (/CRASH/.test(text)) process.exit(3);
    else say(`Hello from ${name} on ${model}: ${text}`);
    answer({ stopReason: 'end_turn' });
  });
}
