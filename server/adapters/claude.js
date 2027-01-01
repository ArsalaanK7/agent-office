import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { claudeAsk, statusOf } from '../asks.js';
import { hooksBlocked, hooksCurrent, hooksOn, nudge, setHooks } from '../claude-hooks.js';
import { changePlan, planChange, stepOf, STEPS } from '../steps.js';
import { alive, childEnv, clip, ends, field, head, home, isDir, jsonLines, lastTurn, lastWords, LEAVE, list, MINUTE, page, pause, plain, Problem, ps, readJson, RECENT, run, stat, stays, tail, tally, which } from '../lib.js';

const base = () => process.env.CLAUDE_CONFIG_DIR || home('.claude');

// Asks Claude Code about itself. No message is sent, so this costs nothing.
function control(bin, cwd, request, { args = [], env, wait = 15_000 } = {}) {
  return new Promise(ok => {
    const p = spawn(bin, ['-p', '--safe-mode', '--no-session-persistence', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', ...args], { cwd, env: childEnv({ AGENT_OFFICE_AGENT: '1', ...env }), stdio: ['pipe', 'pipe', 'ignore'] });
    const done = answer => { ok(answer); p.kill(); };
    setTimeout(done, wait, null).unref();
    p.stdin.on('error', () => {});
    p.on('error', () => ok(null));
    p.on('close', () => ok(null));
    jsonLines(p.stdout, m => { if (m.type === 'control_response') done(m.response.response || null); });
    p.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'hello', request }) + '\n');
  });
}
const offers = async (bin, cwd) => ((await control(bin, cwd, { subtype: 'initialize' }))?.models || []).filter(x => x.value !== 'default').map(x => ({ id: x.value, label: named(x.displayName || x.value) }));

// What Claude Code's /usage shows, in the app's shape.
export function planOf(u) {
  if (!u?.rate_limits_available) return null;
  const limits = (u.rate_limits?.limits || []).filter(l => Number.isFinite(l.percent)).map(l => ({
    label: l.kind === 'session' ? '5 hours' : l.kind === 'weekly_all' ? 'This week' : `This week, ${l.scope?.model?.display_name || l.kind.replace(/_/g, ' ')}`,
    used: l.percent, resets: Date.parse(l.resets_at) || 0,
  }));
  return limits.length ? { plan: u.subscription_type || '', limits } : null;
}

// Every reply says what it cost. One reply fills several rows, so it is counted by its id.
export function count(sum, r) {
  const u = r.type === 'assistant' && r.message?.usage;
  if (!u) return;
  const context = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), all = context + (u.output_tokens || 0);
  if (!all) return;
  sum.seen ||= new Map();
  sum.tokens = (sum.tokens || 0) + all - (sum.seen.get(r.message.id) || 0);
  sum.seen.set(r.message.id, all);
  sum.context = context;
}
// Work a chat left running in the background and has not heard the end of: task id -> when it began.
export function background(sum, r) {
  const t = r.toolUseResult, open = sum.open ||= new Map();
  const id = t?.backgroundTaskId || (t?.status === 'async_launched' && t.agentId) || (t && 'persistent' in t && t.taskId);
  if (id) open.set(id, Date.parse(r.timestamp));
  if (t?.task_id) open.delete(t.task_id); // stopped by the agent itself
  // The news of its end. Only where Claude Code puts it: a command's output can quote one.
  const note = [r.content, r.attachment?.prompt, r.message?.content].find(c => typeof c === 'string' && c.startsWith('<task-notification>'));
  if (note?.includes('<status>')) open.delete(note.match(/<task-id>([^<]+)</)?.[1]);
}
// Whether the program running it, up since `from`, still waits for one. Whatever an earlier one started ended with it.
const waitsOn = (file, from) => !!file && [...tally(file, /ackgroundTaskId|async_launched|"persistent"|task_id|<task-notification>/, background)?.open?.values() || []].some(at => at >= from);
// What a chat began with. Going back in a chat, or branching off, leaves the old file behind and copies its rows into a new one.
const roots = new Map();
function rootOf(file) {
  if (!roots.has(file)) { const id = head(file, 256 << 10).match(/"uuid":"([\w-]+)"/)?.[1]; if (!id) return ''; roots.set(file, id); } // the start of a file never changes
  return roots.get(file);
}

// Who a row of a transcript speaks for. Claude Code marks what did not come from the user; SDK entrypoints (`claude -p`, programs) never do.
export function claudeTurn(r) {
  if (r.isSidechain) return null;
  if (r.type === 'assistant') return /end_turn|stop_sequence|max_tokens/.test(r.message?.stop_reason || '') ? 'end' : 'work';
  const queued = r.type === 'attachment' && r.attachment?.type === 'queued_command' && r.attachment; // typed while it was busy
  if (!queued && r.type !== 'user') return null;
  const c = queued ? queued.prompt : r.message?.content, blocks = Array.isArray(c) ? c : [{ type: 'text', text: String(c ?? '') }];
  if (blocks.some(b => b.type === 'tool_result')) return 'work';
  const from = (queued || r).origin?.kind, said = blocks.map(b => (b.type === 'text' ? b.text : '')).join('').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
  if ((from && from !== 'human') || r.entrypoint?.startsWith('sdk')) return 'machine';
  if (said.startsWith('[Request interrupted')) return 'end';
  if (r.isMeta || r.isCompactSummary || r.hostSaysNotTyped || (queued && queued.commandMode !== 'prompt')) return null;
  if (from === 'human') return said.startsWith('<task-notification') || !(said || blocks.some(b => b.type === 'image')) ? null : 'user';
  // Older versions do not say who: anything in angle brackets is one of their own notes.
  return said && !r.mayNotBeTyped && !/^(<|Caveat:)/.test(said) ? 'user' : null;
}
const usedIn = file => {
  const { seen, ...used } = (file && tally(file, '"usage"', count)) || {};
  return used.tokens ? used : null;
};
const named = s => (/claude/i.test(s) ? s : `Claude ${s}`);

const windowFor = size => size && { CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(size) };
const AGAIN = 'In Settings, under Tools, click Disconnect Claude Code and then Connect, so chats that were already open can take a task too.';

export default ctx => {
  const strangers = new Map(); // sessions started elsewhere that our hooks have spoken for: id -> { now, later, wake, pending }
  const sessionFile = pid => path.join(base(), 'sessions', `${pid}.json`);
  const mine = () => [...ctx.owned.values()].filter(r => r.harness === 'claude');
  const nudged = new Set(); // programs that were asked once to listen while they rest
  let info = null;

  // ---- agents this app starts: one long-running `claude -p` each, over its stream-json protocol ----

  // How large a chat of this model can get and when it is summed up. Claude Code says so itself, without a model call.
  const sizes = new Map();
  const measure = (model, size) => control(which('claude'), ctx.empty(), { subtype: 'get_context_usage', detail: 'summary' }, { args: model ? ['--model', model] : [], env: windowFor(size) });
  function room(model, size = 0) {
    const key = `${model} ${size}`, known = sizes.get(key), bin = which('claude');
    if (bin && model && Date.now() - (known?.at || 0) > (known?.window ? 360 : 10) * MINUTE) {
      sizes.set(key, { ...known, at: Date.now() });
      measure(model, size).then(r => {
        if (!(r?.maxTokens > 0)) return;
        sizes.set(key, { at: Date.now(), window: r.maxTokens, compact: r.isAutoCompactEnabled ? r.autoCompactThreshold : 0 });
        ctx.changed();
      });
    }
    return known?.window ? { window: known.window, compact: known.compact } : {};
  }

  // Plan mode, where Claude changes nothing, for as long as it reviews.
  const mode = rec => (rec.locked ? 'plan' : rec.permission === 'auto' ? 'auto' : 'manual');

  function launch(rec, extra) {
    rec.error = '';
    const tools = ctx.tools(rec), mcp = tools?.mcp, servers = { ...tools?.more, ...(mcp && { office: { ...mcp, alwaysLoad: true } }) };
    rec.compactWindow ??= ctx.compactWindow();
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--replay-user-messages',
      '--permission-prompt-tool', 'stdio', '--permission-mode', mode(rec), ...(rec.model ? ['--model', rec.model] : []), ...(rec.effort ? ['--effort', rec.effort] : []),
      ...(rec.readOnly ? ['--disallowedTools=Edit,Write,NotebookEdit'] : []),
      ...(tools?.note ? [`--append-system-prompt=${tools.note}`] : []),
      // The secret goes through a private file, because command lines can be read by other programs.
      ...(Object.keys(servers).length ? [`--mcp-config=${ctx.privateJson(rec.id, { mcpServers: servers })}`] : []), ...(mcp ? ['--allowedTools=mcp__office__delegate,mcp__office__agents'] : []), ...extra];
    // Claude gives up on a slow tool after a while; a helper may take long.
    const p = spawn(which('claude'), args, { cwd: rec.folder, env: childEnv({ AGENT_OFFICE_AGENT: '1', ...windowFor(rec.compactWindow), ...(mcp && { MCP_TOOL_TIMEOUT: String(35 * MINUTE) }) }), stdio: ['pipe', 'pipe', 'pipe'] });
    rec.waits = new Map();
    rec.unread = [];
    rec.procAt = Date.now();
    let errors = '';
    rec.proc = p;
    p.stdin.on('error', () => {});
    p.stderr.on('data', d => { errors = (errors + d).slice(-1000); });
    const gone = () => {
      if (rec.proc !== p) return;
      Object.assign(rec, { proc: null, pending: [], unread: [] });
      if (rec.busy) ctx.finish(rec, rec.stopping ? '' : clip(errors) || 'It stopped unexpectedly. Send a message to start it again.');
      rec.stopping = false;
      for (const done of rec.waits.values()) done({ subtype: 'error', error: 'Claude Code stopped.' });
      ctx.changed();
    };
    p.on('error', e => { errors = e.message; gone(); });
    p.on('close', gone);
    jsonLines(p.stdout, m => { event(rec, m); ctx.changed(); });
  }

  const write = (rec, m) => rec.proc.stdin.write(JSON.stringify(m) + '\n');
  function say(rec, text, priority) {
    if (!rec.proc) launch(rec, ['--resume', rec.id]);
    const uuid = randomUUID();
    if (rec.busy) rec.unread.push({ uuid, text }); else ctx.begin(rec);
    write(rec, { type: 'user', uuid, message: { role: 'user', content: text }, parent_tool_use_id: null, ...(priority && { priority }) });
  }

  // Changes something in a running chat, and waits to hear that it took.
  async function change(rec, request) {
    const request_id = randomUUID();
    const answer = await new Promise(ok => {
      rec.waits.set(request_id, ok);
      setTimeout(ok, 10_000, { subtype: 'error', error: 'It did not answer.' }).unref();
      write(rec, { type: 'control_request', request_id, request });
    });
    rec.waits.delete(request_id);
    if (answer.subtype !== 'success') throw new Problem(`Claude Code did not change it. ${clip(answer.error, 160)}`, 409);
  }

  function event(rec, m) {
    rec.updatedAt = Date.now();
    if (m.type === 'control_response') {
      rec.waits.get(m.response?.request_id)?.(m.response);
    } else if (m.type === 'control_request') {
      const { request_id, request: r } = m;
      const reply = response => write(rec, { type: 'control_response', response });
      if (r.subtype !== 'can_use_tool') return reply({ subtype: 'error', request_id, error: 'Agent Office cannot do this.' });
      // Plan mode asks before an edit rather than refusing it, so a reviewer's are refused here.
      if (rec.locked && /^(Write|Edit|MultiEdit|NotebookEdit|ExitPlanMode)$/.test(r.tool_name)) return reply({ subtype: 'success', request_id, response: { behavior: 'deny', message: 'You are reviewing, so change nothing. Reply with your review.' } });
      rec.pending.push(claudeAsk(request_id, r.tool_name, r.input, response => reply({ subtype: 'success', request_id, response })));
    } else if (m.type === 'control_cancel_request') {
      rec.pending = rec.pending.filter(p => !p.ask.id.startsWith(m.request_id));
    } else if (m.type === 'system' && (m.subtype === 'init' || m.subtype === 'status')) {
      // What Claude really runs in: a model without "auto" starts in "ask" instead.
      if (m.permissionMode && m.permissionMode !== 'plan' && !rec.locked) rec.permission = m.permissionMode === 'auto' ? 'auto' : 'ask';
      if (m.subtype === 'init' && !rec.busy) ctx.begin(rec); // a queued message, or a background helper reporting back
    } else if (m.type === 'assistant' && !m.parent_tool_use_id) {
      if (m.message.model !== '<synthetic>') rec.modelNow = m.message.model;
      for (const b of m.message.content) {
        rec.phase = b.type === 'thinking' ? 'thinking' : 'working';
        if (b.type === 'text' && b.text.trim()) { rec.line = plain(b.text); rec.answer = b.text; rec.answerAt = Date.now(); }
      }
    } else if (m.type === 'user' && !m.parent_tool_use_id) {
      if (m.isReplay) rec.unread = rec.unread.filter(x => x.uuid !== m.uuid); // said back to us at the moment Claude reads it
      rec.phase = 'thinking';
    } else if (m.type === 'result') {
      const bad = m.is_error || m.subtype !== 'success';
      ctx.finish(rec, bad ? clip(m.result || m.errors?.join(' ') || 'It stopped with an error. Send a message to try again.') : '');
    }
  }

  // ---- what Claude Code itself writes down ----

  function live(rows) {
    const byPid = new Map(rows.map(r => [r.pid, r]));
    return list(path.join(base(), 'sessions')).filter(f => f.endsWith('.json')).flatMap(f => {
      const s = readJson(path.join(base(), 'sessions', f));
      // The process id could belong to another program by now, so check its name too.
      return s?.sessionId && alive(s.pid) && /claude/i.test(byPid.get(s.pid)?.command ?? 'claude') ? [s] : [];
    });
  }

  const found = new Map();
  function transcript(id, cwd) {
    if (found.has(id)) return found.get(id);
    const root = path.join(base(), 'projects');
    const guess = cwd && path.join(root, cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`);
    const file = guess && stat(guess) ? guess : list(root).map(d => path.join(root, d, `${id}.jsonl`)).find(stat);
    if (file) found.set(id, file);
    return file;
  }

  // The plan of a chat at work. A long turn has it far above the end of the file, so it is looked for there once and followed from then on.
  const plans = new Map(); // file -> { plan, seen }
  function planIn(file) {
    // shortcut: more than 256 KB written between two looks can hide a change, read on from the last place when that shows
    const known = plans.get(file), p = known || { plan: [], seen: new Set() }, changes = (known ? tail(file, summary)?.changes : tail(file, planChanges, 4 << 20)) || [];
    plans.set(file, p);
    for (const c of changes) if (!p.seen.has(c.id)) { p.seen.add(c.id); p.plan = changePlan(p.plan, c); }
    return p.plan.map(({ text, status }) => ({ text, status }));
  }

  // Sessions whose program has closed but that were active lately. Looks at every file, so not on every poll.
  let ended = { at: 0, rows: [] };
  function recent() {
    if (Date.now() - ended.at > 3000) {
      const root = path.join(base(), 'projects');
      const rows = list(root).flatMap(d => list(path.join(root, d)).filter(f => f.endsWith('.jsonl')).flatMap(f => {
        const file = path.join(root, d, f), s = stat(file);
        return s && Date.now() - s.mtimeMs < ctx.window(`claude:${f.slice(0, -6)}`) ? [{ id: f.slice(0, -6), file, at: s.mtimeMs, startedAt: s.birthtimeMs }] : [];
      }));
      // shortcut: at most 50 rest in the office however long they may stay, raise it when someone has more at once
      ended = { at: Date.now(), rows: rows.sort((a, b) => b.at - a.at).slice(0, 50) };
    }
    return ended.rows.filter(r => Date.now() - r.at < ctx.window(`claude:${r.id}`));
  }

  function employees(id, file, running) {
    const dir = path.join(file.slice(0, -6), 'subagents');
    return list(dir).filter(f => /^agent-.*\.jsonl$/.test(f)).flatMap(f => {
      const log = path.join(dir, f), s = stat(log), quiet = Date.now() - s?.mtimeMs;
      if (!s || quiet > 15 * MINUTE) return []; // shortcut: a helper silent for 15 minutes is taken as gone, read its process when Claude exposes one
      const t = tail(log, summary), meta = readJson(log.replace(/\.jsonl$/, '.meta.json'), {});
      const done = meta.finished || t.done || !running;
      if (done && quiet > LEAVE) return [];
      return [{
        id: `claude:${id}/${f.slice(6, -6)}`, parentId: `claude:${id}`, harness: 'claude', model: t.model || meta.model || '',
        used: usedIn(log), name: clip(meta.description || 'Helper', 80), role: meta.agentType || 'Employee', folder: t.cwd,
        status: done ? 'done' : t.phase, line: t.error || t.line, said: t.said, mcp: t.mcp, steps: t.steps, startedAt: s.birthtimeMs, updatedAt: s.mtimeMs,
      }];
    });
  }

  // null for one that does not belong in the office (see `stays`).
  function stranger(s, connected, blocked) {
    const file = transcript(s.sessionId, s.cwd), t = (file && tail(file, summary)) || {}, x = strangers.get(s.sessionId);
    const busy = working(s, t), waiting = s.status === 'waiting', atWork = busy || waiting || !!x?.pending.length;
    if (x) {
      x.pid = s.pid;
      settle(x, waiting || !s.status); // older versions do not say whether they wait
      if (busy) x.sentAt = 0;
      if (!busy && x.wake && x.now.length + x.later.length) x.wake({ wake: told([...x.now.splice(0), ...x.later.splice(0)]) });
    }
    // One of ours that is open in another window now stays whatever was said.
    const since = ctx.owned.has(`claude:${s.sessionId}`) ? s.statusUpdatedAt || s.startedAt
      : stays(file && lastTurn(file, claudeTurn), { busy: atWork, window: ctx.window(`claude:${s.sessionId}`), kept: ctx.kept(`claude:${s.sessionId}`) });
    const waking = !busy && Date.now() - (x?.sentAt || 0) < 8000;
    if (!since) return null;
    // Opened a moment ago and not at work since, so no hook of its has run yet.
    if (connected && !atWork && !waking && !x?.wake && !nudged.has(s.pid) && Date.now() - s.startedAt > 3000 && hooksCurrent(base(), ctx.dir)) { nudged.add(s.pid); nudge(base()); }
    const ask = x?.pending[0]?.ask || (waiting && t.open ? readOnly(t.open) : null);
    // Claude names a chat after its folder until it has a title, and that is not a name.
    const given = s.name && (s.nameSource === 'user' || !s.name.startsWith(path.basename(s.cwd))) ? s.name : '';
    const name = (s.nameSource === 'user' && s.name) || t.title || (file && ctx.index.get(file, about)?.name) || given || 'New chat';
    return {
      id: `claude:${s.sessionId}`, harness: 'claude', name, folder: s.cwd, model: t.model || '',
      status: waiting || x?.pending.length ? (ask ? statusOf(ask) : 'alert') : busy ? t.phase || 'working' : waking ? 'thinking' : ctx.rested(since), line: t.line || '', said: t.said || '', ask, waiting: x ? [...x.now, ...x.later] : [],
      can: { steer: !!x && busy, queue: (!!x && busy) || waking || (connected && waiting), send: !!x?.wake && !busy && !waking, answer: !!x?.pending.length, stop: false, open: true, copy: !!file && !atWork && !waking },
      why: blocked || (!connected ? 'Connect Claude to send messages here.'
        : waiting && !x?.pending.length ? 'It asked before Agent Office was listening. Open the chat to answer.'
          : !x && busy ? 'You can send messages here after its next step.'
            : !busy && !x?.wake && !waking ? (hooksCurrent(base(), ctx.dir) ? 'Its window is not listening yet. Send it one message there, then you can give it tasks here.' : AGAIN) : ''),
      cli: cli(s.sessionId, true), startedAt: s.startedAt, updatedAt: atWork || waking ? Math.max(since, stat(file)?.mtimeMs || 0) : since,
    };
  }
  const working = (s, t) => (s.status ? s.status !== 'idle' : !t?.done); // older versions do not write a status
  const readOnly = ({ id, name, input }) => ({ ...claudeAsk(id, name, input, () => {}).ask, allowText: false });
  // Two programs in one chat can lose messages, so a chat that is still open elsewhere is opened as a copy.
  const cli = (id, copy) => { const args = ['claude', '--resume', id, ...(copy ? ['--fork-session'] : [])]; return { label: 'Claude Code CLI', command: args.join(' '), args }; };

  // ---- messages for sessions started elsewhere, carried by server/hook.js ----

  function speak(id) {
    if (!strangers.has(id)) strangers.set(id, { now: [], later: [], wake: null, pending: [] });
    return strangers.get(id);
  }
  // Someone answered in the chat itself: let the waiting hook go.
  function settle(x, waiting) {
    for (const p of waiting ? [] : x.pending.filter(p => Date.now() - p.since > 3000)) p.drop();
  }
  const told = texts => `${FROM}${texts.join('\n\n')}`;

  // Answers one hook call. `closed` fires when Claude no longer waits for it.
  function hook({ mode, session_id: id, agent_id, hook_event_name: event, tool_name, tool_input }, closed) {
    if (typeof id !== 'string') return null; // one of ours can call too, once it is open in another window: hook.js keeps quiet in the programs we run
    const x = speak(id);
    ctx.changed();
    if (event === 'PermissionRequest') {
      return new Promise(ok => {
        const askId = randomUUID();
        const drop = () => { x.pending = x.pending.filter(p => !p.ask.id.startsWith(askId)); ok(null); ctx.changed(); };
        const add = p => ({ ...p, since: Date.now(), drop, reply: (o, t) => { const next = p.reply(o, t); return next && add(next); } });
        x.pending.push(add(claudeAsk(askId, tool_name, tool_input, decision =>
          ok({ out: { hookSpecificOutput: { hookEventName: event, decision } } }))));
        closed.addEventListener('abort', drop);
      });
    }
    if (event === 'PostToolBatch' && !agent_id && x.now.length) {
      return { out: { hookSpecificOutput: { hookEventName: event, additionalContext: told(x.now.splice(0)) } } };
    }
    if (mode === 'wait') {
      x.wake?.(null); // only the newest waiter is needed
      return new Promise(ok => {
        const wake = v => { if (x.wake === wake) x.wake = null; ok(v); };
        x.wake = wake;
        closed.addEventListener('abort', () => wake(null));
      });
    }
    if (event === 'Stop' && (x.now.length || x.later.length)) {
      return { out: { decision: 'block', reason: told([...x.now.splice(0), ...x.later.splice(0)]) } };
    }
    return null;
  }

  return {
    id: 'claude',
    hook,

    async info(again) {
      const bin = which('claude');
      if (!bin) return { installed: false, why: 'Claude Code is not installed. Get it from claude.com/claude-code, then come back.' };
      const blocked = hooksBlocked(base()), connected = !blocked && hooksOn(base());
      const version = info?.bin === bin ? info.version : (await run(bin, ['--version'])).split(' ')[0].trim();
      // `auth status` exits with an error code when signed out, but still prints its answer.
      const auth = JSON.parse(await run(bin, ['auth', 'status']).catch(e => e.out || '{}'));
      const signedIn = auth.loggedIn !== false;
      const old = !again && info?.bin === bin && info.signedIn === signedIn && Date.now() - info.at < RECENT;
      info = old ? info : { bin, version, signedIn, at: Date.now(), models: signedIn ? await offers(bin, ctx.empty()) : [] };
      if (signedIn && !info.models.length) info.models = ['opus', 'sonnet', 'haiku'].map(id => ({ id, label: named(id[0].toUpperCase() + id.slice(1)) })); // an older version that does not say
      return {
        installed: true, version, connected, needsConnect: !blocked && !(connected && hooksCurrent(base(), ctx.dir)), canStart: info.signedIn, models: info.models,
        why: !info.signedIn ? 'Claude Code is not signed in. Run claude auth login in a terminal.' : blocked || (connected && !hooksCurrent(base(), ctx.dir) ? AGAIN : ''),
      };
    },

    plan: async () => planOf(await control(which('claude'), ctx.empty(), { subtype: 'get_usage' })),

    async list() {
      const sessions = live(await ps()), blocked = hooksBlocked(base()), connected = !blocked && hooksOn(base());
      const pids = new Set(mine().map(r => r.proc?.pid));
      const out = [], seen = new Set(), newest = new Map(); // what a chat began with -> when its newest copy was last at work
      const names = new Map(sessions.map(s => [`claude:${s.sessionId}`, s.name])); // what other chats address one by
      const ourIdle = new Map(); // our own chats that are doing nothing, by agent id -> what they began with
      const add = (agent, file, running, size) => { // `running`: when its program started, 0 when it has none
        seen.add(agent.id);
        const root = file && rootOf(file);
        if (root) newest.set(root, Math.max(newest.get(root) || 0, agent.updatedAt));
        const used = usedIn(file), t = (file && tail(file, summary)) || {}, stopped = t.error && ['done', 'idle'].includes(agent.status);
        const waiting = !!running && ['done', 'idle'].includes(agent.status) && !stopped && waitsOn(file, running);
        out.push({ ...agent, peer: names.get(agent.id), talks: t.talks, ...(waiting && { status: 'working' }), said: agent.said || t.said || '', mcp: agent.mcp || t.mcp, steps: t.steps, plan: file && !['done', 'idle', 'error'].includes(agent.status) ? planIn(file) : [], ...(stopped && { status: 'error', line: t.error }), used: used && { ...used, ...room(agent.model, size) } }, ...(file ? employees(agent.id.slice(7), file, running).map(e => ({ ...e, folder: e.folder || agent.folder })) : []));
      };
      for (const s of sessions) {
        if (pids.has(s.pid) || s.cwd?.startsWith(ctx.aside)) continue; // ours, or the Front Desk
        const a = stranger(s, connected, blocked);
        if (a) add(a, transcript(s.sessionId, s.cwd), s.startedAt || 1);
      }
      for (const rec of mine()) {
        rec.away = seen.has(`claude:${rec.id}`); // opened in a terminal or the app: that window has it now
        if (rec.away) continue;
        const file = transcript(rec.id, rec.folder), id = `claude:${rec.id}`;
        add({ ...ctx.view(rec, { steer: true, close: !!rec.proc }), model: rec.modelNow || rec.model, cli: cli(rec.id) }, file, rec.proc ? rec.procAt : 0, rec.compactWindow);
        rec.waiting = !!rec.proc && waitsOn(file, rec.procAt); // its program is not let go meanwhile
        if (file && !rec.busy && !rec.pending.length && !rec.waiting && !rec.parent && !ctx.kept(id)) ourIdle.set(id, rootOf(file));
      }
      const closed = [];
      for (const { id, file, startedAt } of recent()) {
        if (seen.has(`claude:${id}`)) continue;
        const t = tail(file, summary);
        const since = t?.cwd && !t.cwd.startsWith(ctx.aside) && stays(lastTurn(file, claudeTurn), { window: ctx.window(`claude:${id}`), kept: ctx.kept(`claude:${id}`) });
        if (since) closed.push({ id, file, startedAt, t, since });
      }
      const back = x => (ctx.kept(`claude:${x.id}`) ? 1 : 0); // brought back by the user: it hides no other copy, so it goes last
      for (const { id, file, startedAt, t, since } of closed.sort((a, b) => back(a) - back(b) || b.since - a.since)) {
        // An older copy of a chat that is here already, unless the user asked for this very one.
        if (newest.get(rootOf(file)) >= since && !ctx.kept(`claude:${id}`)) continue;
        add({
          id: `claude:${id}`, harness: 'claude', name: t.title || ctx.index.get(file, about)?.name || 'New chat', folder: t.cwd, model: t.model, status: 'idle', line: t.line, ask: null,
          closed: true, can: { open: true, send: true }, cli: cli(id), startedAt, updatedAt: since,
        }, file, false);
      }
      const open = new Set(sessions.map(s => s.sessionId));
      for (const id of strangers.keys()) if (!open.has(id) && !seen.has(`claude:${id}`)) { const x = strangers.get(id); x.wake?.(null); x.pending.forEach(p => p.drop()); strangers.delete(id); }
      // One of ours that was carried on as a copy elsewhere (the command line forks a chat that is open here) is the same agent.
      const hidden = new Set(out.filter(a => newest.get(ourIdle.get(a.id)) > a.updatedAt).map(a => a.id));
      return out.filter(a => !hidden.has(a.id) && !hidden.has(a.parentId));
    },

    efforts: () => ['low', 'medium', 'high', 'xhigh', 'max'],

    async start({ folder, task, model, name, extra }) {
      const rec = ctx.own({ id: randomUUID() }, { ...extra, harness: 'claude', model, folder, name });
      launch(rec, ['--session-id', rec.id, `--name=${rec.name}`]);
      say(rec, task);
      return rec;
    },

    // Claude takes what the hooks carry as an automatic note, not as the user's word, so it approves nothing. In a copy that
    // runs here the user speaks for themselves, and the chat that is open elsewhere stays as it is.
    copy(id, text, fields) {
      const rec = ctx.own({ id: randomUUID() }, { ...fields, harness: 'claude' });
      launch(rec, ['--resume', id, '--fork-session', '--session-id', rec.id, `--name=${rec.name}`]);
      say(rec, text);
      return rec;
    },

    // Claude Code's own /btw, asked of a copy of the chat that is not saved. Gives up before the app does.
    async aside(id, folder, model, question) {
      const got = await control(which('claude'), folder, { subtype: 'side_question', question }, { args: ['--resume', id, ...(model ? ['--model', model] : [])], env: windowFor(ctx.compactWindow()), wait: 80_000 });
      return got?.response || '';
    },

    message(id, rec, text, when) {
      if (rec) {
        const busy = rec.busy;
        say(rec, text, busy && when === 'done' ? 'later' : undefined);
        return busy ? (when === 'done' ? 'Queued. Sends when it finishes.' : 'Sent. It reads this after its current step.') : 'Sent.';
      }
      const x = speak(id);
      if (x.wake && readJson(sessionFile(x.pid))?.status === 'idle') { x.sentAt = Date.now(); x.wake({ wake: told([text]) }); return 'Sent.'; }
      (when === 'done' ? x.later : x.now).push(text);
      return when === 'done' ? 'Queued. Sends when it finishes.' : 'Sent. It reads this after its current step.';
    },

    // Claude takes a new mode in the middle of a chat. A resting one gets it when it starts again.
    async permission(rec) { if (rec.proc) await change(rec, { subtype: 'set_permission_mode', mode: mode(rec) }); },

    // Also in the middle of a turn. A resting one starts again with --effort.
    async effort(rec) { if (rec.proc) await change(rec, { subtype: 'apply_flag_settings', settings: { effortLevel: rec.effort } }); },

    async rename(id, name, rec) {
      if (!name) return;
      if (rec?.proc) return change(rec, { subtype: 'rename_session', title: name });
      // Only a chat no program is writing to gets the line Claude Code itself would add.
      const file = transcript(id);
      if (!file || live(await ps()).some(s => s.sessionId === id)) return;
      const { atime, mtime } = stat(file);
      fs.appendFileSync(file, `${JSON.stringify({ type: 'custom-title', customTitle: name, sessionId: id })}\n`);
      fs.utimesSync(file, atime, mtime); // a new name is not new work
    },

    async windowOf(model) { const known = sizes.get(`${model} 0`)?.window; return known || (await measure(model, 0))?.maxTokens || 0; },

    async history() {
      const root = path.join(base(), 'projects'), out = [];
      let n = 0;
      for (const d of list(root)) {
        for (const f of list(path.join(root, d))) {
          if (!f.endsWith('.jsonl')) continue;
          if (++n % 100 === 0) await pause(); // thousands of chats must not freeze the page
          const x = ctx.index.get(path.join(root, d, f), about);
          if (x && !x.folder.startsWith(ctx.aside)) out.push({ id: f.slice(0, -6), file: path.join(root, d, f), ...x });
        }
      }
      return out;
    },

    parse: chat,

    pending: (id, rec) => (rec || strangers.get(id))?.pending,

    stop(rec) { rec.stopping = true; rec.proc?.kill(); },

    // Two programs writing to one chat would lose messages, so ours lets go first.
    release(rec) {
      const p = rec.proc;
      rec.proc = null;
      if (!p) return;
      p.stdin.end();
      return new Promise(ok => { p.on('close', ok); setTimeout(() => p.kill(), 4000).unref(); });
    },

    async inUse(id) {
      const s = live(await ps()).find(x => x.sessionId === id && !mine().some(r => r.proc?.pid === x.pid));
      return s ? `This chat is still open in ${s.entrypoint === 'claude-desktop' ? 'the Claude app' : 'another window'}. Close it there first.` : '';
    },

    // The transcript and its employees' files, and nothing outside Claude's own chats folder.
    async forget(id) {
      if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new Problem('That chat cannot be deleted from here. Delete it in Claude Code.');
      found.delete(id);
      const log = transcript(id), root = stat(path.join(base(), 'projects')) && fs.realpathSync(path.join(base(), 'projects'));
      if (!log) throw new Problem('Its chat was already gone from Claude Code.', 410);
      const files = [log, log.slice(0, -6)].filter(f => fs.lstatSync(f, { throwIfNoEntry: false }));
      // Exactly <chats folder>/<project>/<this id>, and the real thing: a link could lead anywhere.
      const safe = files.every(f => fs.realpathSync(f) === path.join(root, path.basename(path.dirname(f)), path.basename(f)) && [`${id}.jsonl`, id].includes(path.basename(f)));
      if (!safe) throw new Problem('Its files are not where Claude Code keeps them, so nothing was deleted.', 409);
      await ctx.trash(files);
      found.delete(id);
    },
    forgot: 'Its chat is in the Trash.',

    app: {
      scheme: 'claude', name: 'Claude app', fresh: folder => `claude://code/new?folder=${encodeURIComponent(folder)}`,
      // Read from the app itself: `resume` takes over a closed command line chat, `code/<id>` shows one it already has.
      async link(id) {
        const s = live(await ps()).find(x => x.sessionId === id && !mine().some(r => r.proc?.pid === x.pid));
        if (!s) return `claude://resume?session=${id}`;
        if (/^local_[\w-]+$/.test(s.hostSessionId || '')) return `claude://code/continue?session=${s.hostSessionId}`;
        throw new Problem('This chat is still open in a terminal. Close it there first, or open it in the command line.', 409);
      },
      // The app takes the mode from the last 256 KB of a transcript and asks for everything when it finds none there. After a long turn
      // Claude Code writes it down again, with a note only the model sees. No model is called.
      async handOver(rec) {
        const file = transcript(rec.id, rec.folder);
        if (!file || mode(rec) !== 'auto' || tail(file, modeIn) === 'auto') return;
        const note = { type: 'user', message: { role: 'user', content: 'The user opened this chat in the Claude app.' }, parent_tool_use_id: null, shouldQuery: false, isSynthetic: true };
        await run(which('claude'), ['-p', '--safe-mode', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'auto', '--resume', rec.id],
          { input: JSON.stringify(note) + '\n', cwd: rec.folder, env: { AGENT_OFFICE_AGENT: '1' } }).catch(() => {}); // it opens all the same, and asks
      },
    },

    // Chats that rested while the office was closed do not listen any more: ask them to start again.
    opened() { if (hooksCurrent(base(), ctx.dir)) nudge(base()); },

    log(id, before) {
      const [session, helper] = id.split('/'), file = transcript(session);
      if (!file) return { items: [], before: null };
      return page(helper ? path.join(file.slice(0, -6), 'subagents', `agent-${path.basename(helper)}.jsonl`) : file, before, chat);
    },

    connect(on) {
      if (on && hooksBlocked(base())) throw new Problem(hooksBlocked(base()), 403);
      setHooks(base(), ctx.dir, on);
      if (on) setTimeout(() => nudge(base()), 3000).unref(); // open chats have read the new hooks by then
    },

    folders: () => {
      const root = path.join(base(), 'projects');
      return list(root).map(d => ({ d, at: stat(path.join(root, d))?.mtimeMs || 0 })).sort((a, b) => b.at - a.at).slice(0, 25).flatMap(({ d, at }) => {
        const f = list(path.join(root, d)).find(x => x.endsWith('.jsonl'));
        const m = f && head(path.join(root, d, f)).match(/"cwd":("(?:[^"\\]|\\.)*")/);
        return m && isDir(JSON.parse(m[1])) ? [{ path: JSON.parse(m[1]), at }] : [];
      });
    },
  };
};

const modeIn = rows => rows.findLast(r => r.type === 'user' && !r.isSidechain && r.permissionMode)?.permissionMode || '';
// Rows that are no part of the talk: our note from `handOver`, and what Claude Code puts after a message nobody answered.
const filler = r => !!r.queueTranscriptOnly || (r.message?.model === '<synthetic>' && r.message.content?.[0]?.text === 'No response requested.');

// What the end of a transcript says about its session.
export function summary(rows) {
  const s = { line: '', said: '', error: '', mcp: '', model: '', title: '', cwd: '', phase: 'thinking', open: null, done: false, steps: [], changes: [], talks: [] };
  const open = new Map();
  for (const r of rows) {
    if (filler(r)) continue;
    if (r.cwd) s.cwd = r.cwd;
    if (r.type === 'custom-title') s.title = r.customTitle;
    else if (r.type === 'ai-title' && !s.title) s.title = r.aiTitle;
    else if (r.type === 'last-prompt' && !s.title && r.lastPrompt) s.prompt = clip(r.lastPrompt, 60);
    const blocks = Array.isArray(r.message?.content) ? r.message.content : [];
    if (r.type === 'assistant') {
      s.error = r.isApiErrorMessage ? clip(blocks[0]?.text) : '';
      if (r.message.model && r.message.model !== '<synthetic>') s.model = r.message.model;
      for (const b of blocks) {
        s.phase = b.type === 'thinking' ? 'thinking' : 'working';
        if (b.type === 'text' && b.text.trim()) { s.line = plain(b.text); s.said = lastWords(b.text); }
        if (b.type === 'tool_use') {
          open.set(b.id, b);
          if (b.name === 'SendMessage' && b.input?.to) s.talks.push({ to: String(b.input.to).replace(/ \[\w+\]$/, ''), at: Date.parse(r.timestamp) });
          s.steps = [...s.steps, stepOf(b.name, b.input)].slice(-STEPS);
          const change = planChange(b.name, b.input);
          if (change) s.changes.push({ id: b.id, ...change });
          s.mcp = b.name?.match(/^mcp__(?!office__)(.+?)__/)?.[1] || s.mcp;
        }
      }
      s.done = !open.size && /end_turn|stop_sequence|max_tokens/.test(r.message.stop_reason || '');
    } else if (r.type === 'user') {
      for (const b of blocks) {
        if (b.type !== 'tool_result') continue;
        const call = open.get(b.tool_use_id), task = call?.name === 'TaskCreate' && JSON.stringify(b.content ?? '').match(/#(\d+)/)?.[1];
        if (task) s.changes.push({ id: call.id, add: call.input?.subject, task });
        open.delete(b.tool_use_id);
      }
      if (!blocks.some(b => b.type === 'tool_result')) s.mcp = s.error = ''; // a new turn
      if (claudeTurn({ ...r, entrypoint: '' }) === 'user') { s.steps = []; s.changes.push({ id: r.uuid, turn: true }); }
      if (!open.size) s.phase = 'thinking';
      s.done = false;
    }
  }
  s.title ||= s.prompt || '';
  s.open = [...open.values()].pop() || null;
  return s;
}

const planChanges = rows => summary(rows).changes;

const noise = /^\s*<(command-|local-command|task-notification|bash-|user-memory|teammate)/;
// What heads a message the hooks carried into a chat started elsewhere.
const FROM = 'The user sent this from Agent Office:\n\n';
// Claude Code does not write a message sent in the middle of a turn as the user's own row.
function midTurn({ type, attachment: a, message }) {
  if (a?.type === 'hook_additional_context') return [a.content].flat().filter(t => t?.startsWith(FROM)).map(t => t.slice(FROM.length));
  if (a?.type === 'queued_command' && a.commandMode === 'prompt' && (a.origin?.kind || 'human') === 'human') return [a.prompt].flat().map(b => (typeof b === 'string' ? b : b.text || ''));
  // At the end of a turn, or to wake a resting chat: it arrives as the error of a Stop hook.
  const woke = type === 'user' && typeof message?.content === 'string' && message.content.match(/hook blocking error from command "[^"]*": The user sent this from Agent Office:\n\n([\s\S]*?)\n<\/system-reminder>/);
  return woke ? [woke[1]] : [];
}
export function chat(rows) {
  const items = [], results = new Map();
  for (const r of rows) {
    for (const b of Array.isArray(r.message?.content) ? r.message.content : []) {
      if (b.type === 'tool_result') results.set(b.tool_use_id, typeof b.content === 'string' ? b.content : (b.content || []).map(c => c.text || '').join('\n'));
    }
  }
  for (const [n, r] of rows.entries()) {
    if (filler(r)) continue;
    const at = Date.parse(r.timestamp) || 0, c = r.message?.content;
    let i = 0;
    const push = (who, text, detail = '') => {
      text = String(text).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
      if (text && !noise.test(text)) items.push({ id: `${r._at ?? n}.${i++}`, who, text: text.slice(0, 100_000), detail, at });
    };
    const sent = r.isSidechain ? [] : midTurn(r);
    if (sent.length) for (const text of sent) push('you', text);
    else if (r.type === 'user' && !r.isMeta) {
      for (const b of typeof c === 'string' ? [{ type: 'text', text: c }] : c || []) if (b.type === 'text') push('you', b.text);
    } else if (r.type === 'assistant') {
      for (const b of c || []) {
        if (b.type === 'text') push('agent', b.text);
        if (b.type !== 'tool_use') continue;
        const i = b.input || {}, out = results.get(b.id);
        push('tool', `${b.name}: ${clip(i.command || i.file_path || i.description || i.pattern || i.url || i.query || JSON.stringify(i), 300)}`,
          `${JSON.stringify(i, null, 2).slice(0, 4000)}${out ? `\n\n${out.slice(0, 4000)}` : ''}`);
      }
    }
  }
  return items;
}

// What the history list needs, from the two ends of a transcript only.
export function about(file, s) {
  const [first, last] = ends(file), both = first === last ? first : `${first}\n${last}`;
  const folder = field(first, 'cwd') || field(last, 'cwd');
  // A file longer than the two ends has replies in the middle even when neither end shows one.
  if (!folder || (s.size <= 128 << 10 && !/"type":"assistant"/.test(both))) return null;
  const asked = () => {
    for (const line of first.split('\n')) {
      if (!line.includes('"type":"user"')) continue;
      let r;
      try { r = JSON.parse(line); } catch { continue; }
      const c = r.message?.content, text = typeof c === 'string' ? c : c?.find(b => b.type === 'text')?.text;
      if (!r.isMeta && text && !noise.test(text)) return clip(text, 60);
    }
    return '';
  };
  const model = [...both.matchAll(/"model":"(claude-[\w.-]+)"/g)].pop()?.[1] || '';
  return { folder, name: field(both, 'customTitle', true) || field(both, 'aiTitle', true) || asked(), model, updatedAt: s.mtimeMs };
}
