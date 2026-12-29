// Search everything: fixed rules on made-up chats and terminals, and a whole server with stand-in tools that shows no model is asked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { messages as antigravity } from '../adapters/antigravity.js';
import { chat as claude } from '../adapters/claude.js';
import { chat as codex } from '../adapters/codex.js';
import { events as copilot } from '../adapters/copilot.js';
import { sleep, startOffice, tempDir, until } from '../pretend/helpers.js';
import { search } from '../search.js';
import { wordsOf } from '../terminal.js';

const dir = tempDir();
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const you = content => ({ type: 'user', message: { content } }), it = (...content) => ({ type: 'assistant', message: { content } }), text = t => ({ type: 'text', text: t });
// One chat of Claude's, `ago` minutes old. A row that is a string is written as it is.
let n = 0;
const chat = (name, ago, rows, more) => {
  const file = path.join(dir, `${++n}.jsonl`);
  fs.writeFileSync(file, rows.map(r => `${typeof r === 'string' ? r : JSON.stringify(r)}\n`).join(''));
  return { file, parse: claude, item: { id: `claude:${name}`, name, project: 'garden', harness: 'claude', updatedAt: 1e12 - ago * 60_000 }, ...more };
};
const find = (q, chats, terminals = [], ...more) => search({ q }, { chats, terminals }, ...more);
const names = async (...a) => (await find(...a)).items.map(i => i.name);

test('finds what was said, in any case, all words in one message, and nothing else', async () => {
  const chats = [
    chat('old', 9, [you('Water the Tomato beds'), it(text('Done.'))]),
    chat('new', 1, [you('Hi'), it(text('The tomato needs more water.'))]),
    chat('apart', 2, [you('Only a tomato'), it(text('Only water'))]),
    chat('tool', 3, [it({ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'water tomato' } }), you([{ type: 'tool_result', tool_use_id: 'a', content: 'water tomato' }])]),
    chat('note', 4, [you('<system-reminder>water tomato</system-reminder>'), { ...you('water tomato'), isMeta: true }, 'water tomato, not a row']),
  ];
  assert.deepEqual(await names('WATER tomato', chats), ['new', 'old']);
  assert.deepEqual(await names('tomato', chats), ['new', 'apart', 'old']);
  const r = await find('tomato water', chats);
  assert.deepEqual([r.items[0].who, r.items[0].text, r.items[1].who, r.stopped], ['agent', 'The tomato needs more water.', 'you', '']);
  assert.deepEqual(await names('garden', chats), ['new', 'apart', 'tool', 'note', 'old'], 'by project');
  assert.deepEqual(await names('gard not', chats), ['note'], 'by name and project');
  for (const q of ['', ' ', 'w']) assert.deepEqual(await names(q, chats), [], 'from two letters on');
  await assert.rejects(find('x'.repeat(201), chats), /too long/);
});

test('letters that a chat file writes in another way are found', async () => {
  const chats = [
    chat('quote', 1, [you('Say "hello\\there" to C:\\beds')]), chat('accent', 2, [you('Une CAFÉ crème 🌱 naïve')]),
    chat('escaped', 3, ['{"type":"user","message":{"content":"caf\\u00E9 \\ud83c\\udf31 a\\u003cb"}}']), chat('sign', 4, [you('a.b (c) [d] $e')]),
  ];
  for (const [q, want] of [['"hello\\there"', ['quote']], ['c:\\beds', ['quote']], ['café', ['accent', 'escaped']], ['CRÈME', ['accent']], ['🌱', ['accent', 'escaped']], ['a<b', ['escaped']], ['a.b (c) [d] $e', ['sign']], ['axb', []]]) assert.deepEqual(await names(q, chats), want, q);
});

test('a snippet surrounds the hit, and a cut never splits a letter', async () => {
  const [long, plants] = (await find('needle', [chat('long', 1, [you(`${'before '.repeat(50)}needle${' after'.repeat(99)}`)]), chat('plants', 2, [you(`${'🌱'.repeat(99)}\nneedle ${'🌱'.repeat(300)}`)])])).items;
  assert.match(long.text, /^….*before needle after.*…$/);
  assert.ok(long.text.length < 230 && plants.text.includes(' needle ') && plants.text.isWellFormed());
});

test('a row longer than one read, and one at the end without a line break', async () => {
  const file = chat('huge', 1, [you(`${'x '.repeat(1_200_000)}needle`), you('y')]);
  fs.appendFileSync(file.file, JSON.stringify(you('last pebble')));
  assert.deepEqual([await names('pebble', [file]), await names('nothinglikeit', [file])], [['huge'], []]);
});

test('the same words give the same chats in the same order, whatever order they come in', async () => {
  const chats = Array.from({ length: 12 }, (_, i) => chat(`c${String(i).padStart(2, '0')}`, i % 3, [you('needle')])), one = await find('needle', chats);
  assert.deepEqual(await find('needle', chats), one);
  assert.deepEqual(await find('needle', chats.toReversed()), one);
});

test('it stops at 30, after its time, or when nobody waits any more, and says so', async () => {
  const chats = Array.from({ length: 34 }, (_, i) => chat(`c${i}`, i, [you('needle')]));
  const many = await find('needle', chats);
  assert.deepEqual([many.items.length, many.stopped], [30, 'hits']);
  assert.deepEqual([(await find('needle', chats.slice(0, 30))).stopped, (await find('garden', chats)).items.length], ['', 30]);
  const late = await find('needle', chats, [], undefined, -1);
  assert.deepEqual([late.stopped, late.back, late.items.length], ['time', chats[0].item.updatedAt, 0]);
  const gone = new AbortController(), asked = find('nothinglikeit', chats, [], gone.signal);
  gone.abort();
  assert.equal((await asked).back, chats[0].item.updatedAt, 'the first chat was the last one read');
});

test('every tool’s own way of writing a chat down, one that only this app holds, and one that cannot be read', async () => {
  const chats = [
    chat('codex', 1, [{ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'a needle' }] } }, { type: 'response_item', payload: { type: 'function_call', name: 'x', arguments: 'thread' } }], { parse: codex }),
    chat('copilot', 2, [{ type: 'assistant.message', data: { content: 'a needle' } }, { type: 'tool.execution_start', data: { toolName: 'thread' } }], { parse: copilot }),
    chat('antigravity', 3, [{ type: 'USER_INPUT', content: '<USER_REQUEST>a needle</USER_REQUEST>thread' }], { parse: antigravity }),
    chat('held', 4, [], { file: undefined, parse: undefined, log: [{ who: 'tool', text: 'thread' }, { who: 'agent', text: 'a needle' }] }),
    chat('closed', 5, [you('needle')], { parse: undefined }), chat('gone', 6, [], { file: path.join(dir, 'nowhere') }),
  ];
  chats[4].item.harness = 'opencode';
  assert.deepEqual([await names('needle', chats), await names('thread', chats), await names('closed', chats)], [['codex', 'copilot', 'antigravity', 'held'], [], ['closed']]);
  assert.deepEqual((await find('needle', chats)).byName, ['opencode']);
});

test('terminals: the newest line with every word, without the codes', async () => {
  const t = (id, seen) => ({ id, title: `${id} shell`, folder: '/a/garden', seen });
  const r = await find('valve stuck', [], [t('a', 'valve stuck: old\r\n\x1b[1;31mva\x1b[0mlve 3 \x1b]0;title stuck\x07is STUCK\r\n$ '), t('b', 'valve\r\nstuck\r\n')]);
  assert.deepEqual(r.terminals, [{ id: 'a', title: 'a shell', folder: '/a/garden', text: 'valve 3 is STUCK' }]);
  assert.deepEqual((await find('garden b', [], [t('a', ''), t('b', '')])).terminals.map(x => [x.id, x.text]), [['b', '']]);
  assert.equal(wordsOf('\x1b[?2004h$ lx\bs\x1b[K\r\r\n50%\r100%\x1b[5Cdone\x1b(B\x07\x1bPq\x1b\\é🌱'), '$ ls\n50%\n100% doneé🌱');
});

test('a search over the whole office starts nothing that could ask a model', async () => {
  const home = path.join(dir, 'home'), work = path.join(home, 'work'), bin = path.join(home, 'bin'), calls = path.join(home, 'calls'), starts = path.join(home, 'starts'), db = path.join(home, 'opencode.db');
  for (const d of [work, bin]) fs.mkdirSync(d, { recursive: true });
  for (const f of [calls, starts, db]) fs.writeFileSync(f, '');
  // Each stand-in writes down that it was started, and with what.
  const script = (name, rest) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho ${name} "$@" >> '${starts}'\n${rest}exec '${process.execPath}' '${path.join(import.meta.dirname, '../pretend/fake-tool.js')}' ${name} "$@"\n`, { mode: 0o755 });
  for (const t of ['claude', 'codex', 'copilot', 'grok']) script(t, '');
  const shed = JSON.stringify({ data: [{ id: 'shed', title: 'Paint the shed', time: { created: 1, updated: 1 }, location: { directory: work } }], cursor: {} });
  script('opencode', `[ "$1" = debug ] && [ "$2" = paths ] && exec echo '${db}'\n[ "$1" = api ] && exec echo '${shed}'\n`);
  fs.writeFileSync(path.join(home, '.zprofile'), `export PATH='${bin}:/usr/bin:/bin'\n`);
  const file = path.join(home, '.claude/projects/work/11111111-1111-4111-8111-111111111111.jsonl'), old = new Date(Date.now() - 3 * 3600_000);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ ...you('Fix the timer'), cwd: work })}\n${JSON.stringify(it(text('The valve was stuck.')))}\n`);
  fs.utimesSync(file, old, old);
  const office = await startOffice({ HOME: home, SHELL: '/bin/zsh', PATH: '/usr/bin:/bin', FAKE_CALLS: calls, AGENT_OFFICE_HOME: path.join(home, 'office') });
  try {
    const ask = async q => { const r = await office.call('GET', `/api/search?q=${encodeURIComponent(q)}`); assert.equal(r.status, 200, r.text); return r.json; };
    await until('the tools', async () => (await office.state()).harnesses.length === 6);
    const { id } = await office.post('/terminals', { folder: work, title: 'Log', args: ['/bin/sh', '-c', 'printf "the \\033[1mvalve\\033[0m opened\\n"; sleep 60'] });
    await until('the terminal', async () => (await ask('valve opened')).terminals.length);
    // What is not opencode's list of its chats. The app looks at each tool once when it opens; wait until that is over.
    const others = () => fs.readFileSync(starts, 'utf8').split('\n').filter(l => l && !/^opencode (debug paths db|api --standalone get \/api\/session\?)/.test(l));
    await until('the tools to be quiet', async () => { const before = others().length; await sleep(2000); return before && others().length === before; });
    const seen = async () => [others(), fs.readFileSync(calls, 'utf8'), (await office.state()).agents], before = await seen();
    const valve = await ask('VALVE'), project = path.basename(work);
    assert.deepEqual(valve.terminals, [{ id, title: 'Log', folder: work, text: 'the valve opened' }]);
    assert.deepEqual(valve.items.map(i => [i.id, i.name, i.project, i.who, i.text]), [['claude:11111111-1111-4111-8111-111111111111', 'Fix the timer', project, 'agent', 'The valve was stuck.']]);
    assert.deepEqual([valve.byName, valve.stopped, await ask('valve')], [['opencode'], '', valve]);
    assert.deepEqual((await ask('shed')).items.map(i => i.id), ['opencode:shed']);
    assert.deepEqual((await ask('nothing like it')).items, []);
    assert.equal((await office.call('GET', `/api/search?q=${'x'.repeat(201)}`)).status, 400);
    assert.deepEqual(await seen(), before);
    assert.doesNotMatch(before[1], / model/);
  } finally { await office.stop(); }
});
