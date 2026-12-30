// Which chats started elsewhere come into the office: only those with a recent message the user typed. Made-up files only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { antigravityTurn } from '../adapters/antigravity.js';
import claude, { chat, claudeTurn } from '../adapters/claude.js';
import codex from '../adapters/codex.js';
import copilot, { copilotTurn } from '../adapters/copilot.js';
import { grokTurn } from '../adapters/grok.js';
import { opencodeTurn } from '../adapters/opencode.js';
import { createIndex, lastTurn, stays } from '../lib.js';
import { tempDir } from '../pretend/helpers.js';

const dir = tempDir(), MIN = 60_000, window = 75 * MIN;
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const at = ago => new Date(Date.now() - ago * MIN).toISOString();
const jsonl = (file, rows) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, rows.map(r => `${JSON.stringify(r)}\n`).join('')); return file; };

const you = (ago, content = 'Do it', more) => ({ type: 'user', cwd: dir, timestamp: at(ago), message: { content }, ...more });
const it = (ago, stop = 'end_turn') => ({ type: 'assistant', cwd: dir, timestamp: at(ago), message: { model: 'claude-haiku', stop_reason: stop, content: [{ type: 'text', text: 'Ok.' }] } });
const note = ago => you(ago, '<task-notification>x</task-notification>', { origin: { kind: 'task-notification' } });
const shows = (rows, more) => !!stays(lastTurn(jsonl(path.join(dir, 'turns', `${randomUUID()}.jsonl`), rows), claudeTurn), { window, ...more });

test('claude: only a message the user typed brings a chat in', () => {
  const human = { origin: { kind: 'human' } };
  assert.ok(shows([you(10), it(9)]));
  assert.ok(shows([you(10, 'Hi', human)]));
  assert.ok(shows([you(10, '<pasted_content>x</pasted_content>', human)]));
  assert.ok(shows([you(10, '<command-message>review</command-message>', human)]));
  assert.ok(shows([{ type: 'attachment', timestamp: at(5), attachment: { type: 'queued_command', commandMode: 'prompt', origin: { kind: 'human' }, prompt: 'And this' } }]));
  assert.ok(!shows([you(600), it(599)]), 'an old message, however new the file');
  assert.ok(!shows([it(1), { type: 'ai-title', aiTitle: 'x' }]), 'no message');
  for (const [what, row] of Object.entries({
    hook: you(1, 'x', { isMeta: true }), summary: you(1, 'This session is being continued', { isCompactSummary: true }),
    reminder: you(1, '<system-reminder>x</system-reminder>'), command: you(1, '<command-name>/cost</command-name>'), printed: you(1, '<local-command-stdout>x</local-command-stdout>'),
    result: you(1, [{ type: 'tool_result', tool_use_id: 'a' }]), agent: you(1, 'x', { origin: { kind: 'peer' } }), task: note(1),
    program: you(1, 'x', { entrypoint: 'sdk-cli' }), interrupt: you(1, [{ type: 'text', text: '[Request interrupted by user]' }]), helper: you(1, 'x', { isSidechain: true }),
  })) assert.ok(!shows([you(600), it(599), row, it(1)]), what);
});

test('claude: the time it may stay runs from the last work on the user’s message', () => {
  assert.ok(shows([you(600), it(10)]), 'a long turn that ended lately');
  assert.ok(!shows([you(600), it(599), note(2), it(1)]), 'a task reporting back afterwards');
  assert.ok(shows([you(600), it(599, 'tool_use'), note(300), it(1)]), 'the same in the middle of the turn');
  assert.ok(shows([you(600), it(599, 'tool_use')], { busy: true }), 'still at it');
  assert.ok(!shows([you(600), it(599), note(2)], { busy: true }), 'at something the user did not ask for');
  assert.ok(!shows([it(1)], { busy: true }));
  assert.ok(shows([you(600)], { kept: Date.now() - MIN }), 'brought back');
});

test('a message far from the end of a long transcript is found once, and new rows are read as they come', () => {
  const file = jsonl(path.join(dir, 'turns/long.jsonl'), [you(30), ...Array.from({ length: 60 }, () => ({ ...it(20, 'tool_use'), pad: 'x'.repeat(20_000) }))]);
  assert.ok(fs.statSync(file).size > 1 << 20);
  const t = lastTurn(file, claudeTurn), asked = t.asked;
  assert.ok(asked && t.end > asked);
  fs.appendFileSync(file, `${JSON.stringify(you(1))}\n{"type":"user","timestamp":`);
  assert.ok(lastTurn(file, claudeTurn).asked > asked);
});

test('claude: what is running or was closed lately', async () => {
  process.env.CLAUDE_CONFIG_DIR = path.join(dir, 'claude');
  const chats = path.join(dir, 'claude/projects', dir.replace(/[^a-zA-Z0-9]/g, '-')), kept = new Map();
  const chat = rows => { const id = randomUUID(); jsonl(path.join(chats, `${id}.jsonl`), rows); return id; };
  const fresh = chat([you(5), it(4)]), old = chat([you(600), it(599)]), program = chat([you(5, 'x', { entrypoint: 'sdk-cli' }), it(4)]), running = chat([you(600), it(599)]), working = chat([you(600), it(599, 'tool_use')]);
  const windows = [[running, 'idle'], [working, 'busy']].map(([sessionId, status]) => {
    const p = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)', 'claude'], { stdio: 'ignore' });
    jsonl(path.join(dir, 'claude/sessions', `${p.pid}.json`), [{ pid: p.pid, sessionId, cwd: dir, status, startedAt: Date.now(), statusUpdatedAt: Date.now() }]);
    return p;
  });
  const owned = new Map();
  const make = () => claude({ owned, view: r => ({ id: `claude:${r.id}`, status: 'idle', updatedAt: r.updatedAt }), aside: path.join(dir, 'aside'), dir, window: () => window, kept: id => kept.get(id) || 0, index: createIndex(path.join(dir, 'index.json')), changed() {}, rested: () => 'idle' });
  let a = make();
  const ids = async () => (await a.list()).map(x => x.id.slice(7)).sort();
  try {
    assert.deepEqual(await ids(), [fresh, working].sort());
    for (const id of [old, program, running]) kept.set(`claude:${id}`, Date.now());
    assert.deepEqual(await ids(), [fresh, old, program, running, working].sort());
    // Going back in a chat leaves a copy behind that begins with the same rows: only the newest one shows.
    const first = you(30, 'Start', { uuid: randomUUID() }), before = chat([first, it(29), you(20), it(19)]), older = chat([first, it(29), you(25), it(24)]), after = chat([first, it(29), you(3), it(2)]);
    a = make(); // the list of files is read again only every few seconds
    assert.deepEqual(await ids(), [fresh, old, program, running, working, after].sort());
    kept.set(`claude:${before}`, Date.now());
    assert.deepEqual(await ids(), [fresh, old, program, running, working, after, before].sort(), 'unless the user brought that one back');
    assert.ok((await a.history()).map(x => x.id).includes(older), 'History has them all');
    // One of ours that was carried on as a copy does not show beside it.
    owned.set(`claude:${older}`, { id: older, harness: 'claude', folder: dir, pending: [], updatedAt: Date.now() - 24 * 60_000 });
    assert.ok(!(await ids()).includes(older));
    owned.get(`claude:${older}`).busy = true;
    assert.ok((await ids()).includes(older), 'but it does while it works');
  } finally { windows.forEach(p => p.kill()); }
});

test('codex: programs, copies of other tools’ chats and old messages stay out', async () => {
  const base = process.env.CODEX_HOME = path.join(dir, 'codex');
  fs.mkdirSync(base, { recursive: true });
  const db = new DatabaseSync(path.join(base, 'state_5.sqlite'));
  db.exec(`CREATE TABLE threads (id TEXT, rollout_path TEXT, cwd TEXT, name TEXT, title TEXT, model TEXT, agent_nickname TEXT, agent_role TEXT, source TEXT, archived INT, created_at_ms INT, updated_at_ms INT);
    CREATE TABLE thread_spawn_edges (parent_thread_id TEXT, child_thread_id TEXT)`);
  const said = (ago, message) => ({ type: 'event_msg', timestamp: at(ago), payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text: message }] } } });
  const done = ago => ({ type: 'event_msg', timestamp: at(ago), payload: { type: 'task_complete' } });
  const thread = (id, rows, { originator = 'Codex Desktop', source = 'vscode' } = {}) => {
    const log = jsonl(path.join(base, 'sessions', `${id}.jsonl`), [{ type: 'session_meta', timestamp: at(700), payload: { originator } }, ...rows]);
    db.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, 0, ?, ?)').run(id, log, dir, 'n', 't', 'gpt', source, Date.now(), Date.now());
  };
  thread('typed', [said(5, 'Do it'), done(4)]);
  thread('old', [said(600, 'Do it'), done(599)]);
  thread('empty', []);
  thread('notified', [said(600, 'Do it'), done(599), said(2, '<task-notification>x</task-notification>'), done(1)]);
  thread('exec', [said(5, 'Do it'), done(4)], { originator: 'codex_exec', source: 'exec' });
  thread('errand', [said(5, 'Do it'), done(4)], { originator: 'agent-office' });
  thread('copied', [said(5, 'Old words'), done(5)]);
  thread('went-on', [said(30, 'Old words'), done(30), said(2, 'New words'), done(1)]);
  db.close();
  const imported = (Date.now() - 5 * MIN) / 1000;
  fs.writeFileSync(path.join(base, 'external_agent_session_imports.json'), JSON.stringify({ records: [{ imported_thread_id: 'copied', imported_at: imported }, { imported_thread_id: 'went-on', imported_at: imported - 25 * 60 }] }));
  const a = codex({ owned: new Map(), aside: path.join(dir, 'aside'), window: () => window, kept: () => 0 });
  const got = await a.list();
  assert.deepEqual(got.map(x => x.id).sort(), ['codex:typed', 'codex:went-on']);
  assert.ok(Date.now() - got.find(x => x.id === 'codex:typed').updatedAt > 3 * MIN, 'counted from its work, not the file');
});

test('copilot: a chat only opened stays out', async () => {
  process.env.COPILOT_HOME = path.join(dir, 'copilot');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'bin/copilot'), '#!/bin/sh\n', { mode: 0o755 });
  process.env.PATH = `${path.join(dir, 'bin')}:/usr/bin:/bin`;
  const chat = (id, rows) => jsonl(path.join(dir, 'copilot/session-state', id, 'events.jsonl'), [{ type: 'session.start', timestamp: at(1), data: { context: { cwd: dir }, cwd: dir } }, ...rows]);
  chat('typed', [{ type: 'user.message', timestamp: at(5), data: { content: 'Do it' } }, { type: 'assistant.turn_end', timestamp: at(4), data: {} }]);
  chat('opened', [{ type: 'hook.start', timestamp: at(1), data: {} }]);
  const a = copilot({ owned: new Map(), aside: path.join(dir, 'aside'), window: () => window, kept: () => 0 });
  assert.deepEqual((await a.list()).map(x => x.id), ['copilot:typed']);
});

test('who speaks in the other tools', () => {
  assert.equal(copilotTurn({ type: 'user.message', data: { content: 'x', parentAgentTaskId: 'a' } }), 'machine');
  assert.equal(antigravityTurn({ type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>x</USER_REQUEST>' }), 'user');
  assert.equal(antigravityTurn({ type: 'USER_INPUT', source: 'SYSTEM', content: 'x' }), 'machine');
  assert.equal(grokTurn({ params: { update: { sessionUpdate: 'user_message_chunk' } } }), 'user');
  const m = (type, created, more) => ({ type, time: { created }, ...more });
  assert.deepEqual(opencodeTurn([m('assistant', 30), m('user', 20, { text: 'x' }), m('user', 5, { text: 'y' })]), { asked: 20, end: 30, mine: true });
  assert.deepEqual(opencodeTurn([m('assistant', 50), m('synthetic', 40), m('assistant', 30), m('user', 20, { text: 'x' })]), { asked: 20, end: 30, mine: false });
  assert.equal(opencodeTurn([m('compaction', 9)]), null);
});

test('claude: a message sent in the middle of a turn is in the chat', () => {
  const from = 'The user sent this from Agent Office:\n\n';
  const attached = attachment => ({ type: 'attachment', attachment });
  const rows = [
    attached({ type: 'queued_command', commandMode: 'prompt', prompt: 'Steered' }),
    attached({ type: 'queued_command', commandMode: 'prompt', origin: { kind: 'peer' }, prompt: 'Another agent' }),
    attached({ type: 'hook_additional_context', content: [`${from}By hook`] }),
    attached({ type: 'hook_additional_context', content: ['Some other hook'] }),
    you(1, `<task-notification>\n<summary>Stop hook feedback</summary>\n</task-notification>\n<system-reminder>\nStop hook blocking error from command "Stop": ${from}At the end\n</system-reminder>`),
  ];
  assert.deepEqual(chat(rows).map(i => [i.who, i.text]), [['you', 'Steered'], ['you', 'By hook'], ['you', 'At the end']]);
});
