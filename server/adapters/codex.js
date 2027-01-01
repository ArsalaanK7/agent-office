import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { formAsk, permission, questions } from '../asks.js';
import { changePlan, planChange, planOf as itemsOf, stepOf, STEPS } from '../steps.js';
import { clip, home, head, isDir, lastTurn, lastWords, LEAVE, list, MINUTE, page, plain, Problem, readJson, rpc, run, stat, stays, tail, which } from '../lib.js';

const base = () => process.env.CODEX_HOME || home('.codex');

const ELSEWHERE = 'This chat is still open in another window. Close it there first.';
// Codex locks a file for as long as some program can write to a chat. The file can stay behind, so only the lock counts.
const held = async id => {
  const file = path.join(base(), 'thread-writer-locks', `${id}.lock`);
  // lockf ends with 75 when someone else has the lock.
  return !!stat(file) && run('/usr/bin/lockf', ['-skn', '-t', '0', file, '/usr/bin/true']).then(() => false, e => e.code === 75);
};

// The Codex app copies chats of other tools in and stamps every old message with the time of the copy.
let imports = { key: '', at: new Map() };
function importedAt(id) {
  const file = path.join(base(), 'external_agent_session_imports.json'), key = `${file}:${stat(file)?.mtimeMs}`;
  if (key !== imports.key) imports = { key, at: new Map((readJson(file)?.records || []).map(r => [r.imported_thread_id, r.imported_at * 1000])) };
  return imports.at.get(id) || 0;
}
// Run by a program (`codex exec`, the SDK, MCP, or this app's own errands and helpers), not typed at.
const programs = new Map();
function byProgram(t) {
  if (!programs.has(t.log)) {
    const by = head(t.log).match(/"originator":"([^"]*)"/)?.[1];
    if (by === undefined) return /^(exec|mcp)$/.test(t.source);
    programs.set(t.log, /^(exec|mcp)$/.test(t.source) || /^(codex_exec|codex_sdk|agent-office)/.test(by));
  }
  return programs.get(t.log);
}
function codexTurn({ type, payload: p }) {
  if (type === 'response_item') return p.type === 'message' && p.role !== 'assistant' ? null : 'work';
  if (type !== 'event_msg') return null;
  if (/^(task_complete|turn_aborted)$/.test(p.type)) return 'end';
  const text = p.type === 'user_message' ? p.message : p.type === 'item_completed' && p.item?.type === 'UserMessage' ? (p.item.content || []).map(c => c.text || '[picture]').join('') : null;
  if (typeof text !== 'string') return null;
  const said = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
  return !said || /^<(task-notification|subagent_notification|command-|local-command|environment_context)/.test(said) ? 'machine' : 'user';
}

export default ctx => {
  const mine = () => [...ctx.owned.values()].filter(r => r.harness === 'codex');

  // Each agent gets a `codex app-server` of its own. Codex lets one program at a time write to a chat,
  // so this is what makes letting go of one chat possible without touching the others.
  async function connect(rec, folder) {
    const conn = rpc(which('codex'), ['app-server'], {
      cwd: folder,
      onNotify: (m, p) => { notice(rec, m, p || {}); ctx.changed(); },
      onRequest: (m, p, id) => ask(rec, m, p, id),
      onExit: () => {
        if (rec.conn !== conn) return;
        Object.assign(rec, { conn: null, pending: [], turn: null });
        if (rec.busy) ctx.finish(rec, 'Codex stopped unexpectedly. Send a message to start it again.');
        ctx.changed();
      },
    });
    try {
      await conn.request('initialize', { clientInfo: { name: 'agent-office', title: 'Agent Office', version: '0.2.0' }, capabilities: { experimentalApi: true } }, MINUTE);
    } catch (e) { conn.close(); throw e; }
    conn.notify('initialized');
    return conn;
  }

  function notice(rec, method, p) {
    // Employees report over the same line. Only the manager's own chat moves the manager.
    if (method !== 'serverRequest/resolved' && p.threadId !== rec.id) return;
    rec.updatedAt = Date.now();
    if (method === 'turn/started') { rec.turn = p.turn.id; rec.plan = null; if (!rec.busy) ctx.begin(rec); }
    else if (method === 'item/started') {
      rec.phase = p.item.type === 'reasoning' ? 'thinking' : 'working';
      if (p.item.type === 'fileChange') rec.changes = p.item.changes;
    } else if (method === 'item/completed') {
      rec.phase = 'thinking';
      if (p.item.type === 'agentMessage' && p.item.text?.trim()) { rec.answer = p.item.text; rec.answerAt = Date.now(); rec.line = plain(p.item.text); }
    } else if (method === 'turn/plan/updated') rec.plan = itemsOf(p.plan);
    else if (method === 'thread/name/updated' && p.threadName) rec.name = clip(p.threadName, 60);
    else if (method === 'serverRequest/resolved') rec.pending = rec.pending.filter(x => !x.ask.id.startsWith(`c${p.requestId}_`));
    else if (method === 'turn/completed') {
      const { status, error } = p.turn;
      rec.turn = null;
      ctx.finish(rec, status === 'failed' ? clip(error?.message || 'It stopped with an error. Send a message to try again.') : '');
      if (status === 'completed' && rec.queue.length) turn(rec, rec.queue.shift());
    }
  }

  function ask(rec, method, p, requestId) {
    const id = `c${requestId}_${randomUUID()}`; // never reused: the app remembers answered ids
    return new Promise((ok, fail) => {
      const add = x => { rec.pending.push(x); rec.updatedAt = Date.now(); ctx.changed(); };
      const decide = yes => ok({ decision: yes ? 'accept' : 'decline' });
      // Codex takes no reason with a "no", so the note goes in as steering right after it.
      const yesNo = (text, detail, done) => add(permission(id, text, detail, (yes, note) => { done(yes); if (!yes && note) say(rec, note, 'now').catch(() => {}); }));
      if (method === 'item/commandExecution/requestApproval') {
        yesNo('Can I run this command?', [p.command, p.networkApprovalContext && `Network: ${p.networkApprovalContext.host}`, p.reason && `Why: ${p.reason}`].filter(Boolean).join('\n\n'), decide);
      } else if (method === 'item/fileChange/requestApproval') {
        yesNo('Can I change these files?', (rec.changes || []).map(c => `${c.path}\n${c.diff}`).join('\n\n') || p.reason || 'Codex did not say which files.', decide);
      } else if (method === 'item/permissions/requestApproval') {
        yesNo('Can I have more access?', [p.reason, JSON.stringify(p.permissions, null, 2)].filter(Boolean).join('\n\n'), yes => ok({ permissions: yes ? p.permissions : {} }));
      } else if (method === 'item/tool/requestUserInput') {
        const open = p.questions.filter(q => !q.isSecret); // passwords and keys never pass through this app
        const done = got => ok({ answers: Object.fromEntries(got.map((a, i) => [open[i].id, { answers: [a.text || a.option.label] }])) });
        if (!open.length) return done([]);
        add(questions(id, open.map(q => ({
          text: q.question, detail: '', allowText: !q.options?.length || !!q.isOther,
          options: (q.options || []).map((o, i) => ({ id: String(i), label: o.label, description: o.description || '' })),
        })), done));
      } else if (method === 'mcpServer/elicitation/request' && p.serverName === 'office') {
        ok({ action: 'accept', content: {} }); // our own tools: `delegate`, which the user switched on, and `agents`, which only reads
      } else if (method === 'mcpServer/elicitation/request' && p.requestedSchema) {
        add(formAsk(id, p.message, p.requestedSchema, content => ok(content ? { action: 'accept', content } : { action: 'decline' })));
      } else fail(new Error('Agent Office cannot do this.'));
    });
  }

  async function turn(rec, text) {
    ctx.begin(rec);
    try {
      if (!rec.conn) {
        const conn = await connect(rec, rec.folder);
        try { await conn.request('thread/resume', { threadId: rec.id, excludeTurns: true, ...rights(rec), ...extras(rec) }, MINUTE); } catch (e) {
          conn.close();
          throw /active writer/.test(e.message) ? new Problem(ELSEWHERE) : e;
        }
        rec.conn = conn;
      }
      const { sandbox, ...approvals } = rights(rec);
      await rec.conn.request('turn/start', { threadId: rec.id, input: [{ type: 'text', text }], ...approvals, ...(rec.effort && { effort: rec.effort }) }, MINUTE);
    } catch (e) { ctx.finish(rec, clip(e.message)); }
    ctx.changed();
  }
  async function say(rec, text, when) {
    if (!rec.busy) { turn(rec, text); return 'Sent.'; }
    if (when === 'now' && rec.turn) {
      try {
        await rec.conn.request('turn/steer', { threadId: rec.id, expectedTurnId: rec.turn, input: [{ type: 'text', text }] }, MINUTE);
        return 'Sent. It reads this after its current step.';
      } catch { /* the turn just ended: send it next */ }
      if (!rec.busy) { turn(rec, text); return 'Sent.'; }
    }
    rec.queue.push(text);
    return 'Queued. Sends when it finishes.';
  }

  const models = () => readJson(path.join(base(), 'models_cache.json'))?.models || [];
  const most = model => { const m = models().find(m => m.slug === model); return m?.max_context_window || m?.context_window || 0; };

  // The note and the one extra tool for handing work on.
  function extras(rec) {
    const { note, mcp, more = {} } = ctx.tools(rec) || {}, size = rec.compactWindow ??= ctx.compactWindow();
    const shape = s => (s.url ? { url: s.url, http_headers: s.headers } : s);
    const servers = { ...Object.fromEntries(Object.entries(more).map(([name, s]) => [name, shape(s)])), ...(mcp && { office: { ...shape(mcp), tool_timeout_sec: 35 * 60, default_tools_approval_mode: 'approve' } }) };
    return {
      ...(note && { developerInstructions: note }),
      config: { features: { default_mode_request_user_input: true }, ...(rec.effort && { model_reasoning_effort: rec.effort }), // Never more than the model can hold, or the service would refuse the chat.
        ...(size && size <= most(rec.model) && { model_context_window: size, model_auto_compact_token_limit: Math.round(size * 0.9) }), ...(Object.keys(servers).length && { mcp_servers: servers }) },
    };
  }

  // ---- what Codex writes down, for chats started anywhere ----
  function query(sql) {
    const name = list(base()).filter(f => /^state_\d+\.sqlite$/.test(f)).sort((a, b) => parseInt(b.slice(6)) - parseInt(a.slice(6)))[0];
    if (!name) return { key: '', run: () => [] };
    const file = path.join(base(), name), wal = stat(`${file}-wal`);
    return {
      key: `${file}:${stat(file).mtimeMs}:${wal?.mtimeMs}:${wal?.size}`,
      run() {
        const url = pathToFileURL(file);
        // With no Codex running there is no -wal file, and SQLite then opens the file only when told it cannot change.
        url.search = wal ? '?mode=ro' : '?mode=ro&immutable=1';
        const db = new DatabaseSync(url, { readOnly: true });
        try { return db.prepare(sql).all(); } finally { db.close(); }
      },
    };
  }
  const SHOWN = `t.archived = 0 AND t.source NOT LIKE '%"other"%'`;
  const cached = sql => {
    let seen = { key: '', rows: [] };
    return () => {
      const q = query(sql);
      if (q.key !== seen.key) seen = { key: q.key, rows: q.run() };
      return seen.rows;
    };
  };
  const threads = cached(`SELECT t.id, t.rollout_path AS log, t.cwd, coalesce(nullif(t.name, ''), t.title) AS name, t.model, t.agent_nickname AS nick, t.agent_role AS role, t.source,
    t.created_at_ms AS startedAt, t.updated_at_ms AS updatedAt, e.parent_thread_id AS parent FROM threads t LEFT JOIN thread_spawn_edges e ON e.child_thread_id = t.id
    WHERE ${SHOWN} ORDER BY t.updated_at_ms DESC LIMIT 200`);
  const every = cached(`SELECT t.id, t.cwd AS folder, substr(coalesce(nullif(t.name, ''), t.title), 1, 200) AS name, t.model, t.updated_at_ms AS updatedAt, t.rollout_path AS log
    FROM threads t WHERE ${SHOWN} AND t.id NOT IN (SELECT child_thread_id FROM thread_spawn_edges)`);
  const cli = id => ({ label: 'Codex CLI', command: `codex resume ${id}`, args: ['codex', 'resume', id] });
  const agentOf = t => {
    const at = Math.max(t.updatedAt, stat(t.log)?.mtimeMs || 0);
    if (Date.now() - at > ctx.window(`codex:${t.id}`)) return null;
    const s = tail(t.log, rollout) || {}, busy = s.busy ?? Date.now() - at < MINUTE;
    const live = busy && Date.now() - at < 15 * MINUTE; // shortcut: a turn silent for 15 minutes is taken as dead, ask the running Codex when it can be reached safely
    return { harness: 'codex', name: clip(t.name || 'New chat', 80), folder: t.cwd, model: t.model || '', line: s.error || s.line || '', said: s.said || '', used: s.used, mcp: s.mcp, steps: s.steps, plan: s.plan, status: live ? s.phase || 'working' : s.error ? 'error' : 'idle', startedAt: t.startedAt, updatedAt: at };
  };

  return {
    id: 'codex',
    async plan() {
      const conn = await connect({}, ctx.empty());
      try { return planOf((await conn.request('account/rateLimits/read', undefined, 15_000)).rateLimits); } finally { conn.close(); }
    },
    async info() {
      const bin = which('codex');
      if (!bin) return { installed: false, why: 'Codex is not installed. Get it from openai.com/codex, then come back.' };
      const [version, signedIn] = await Promise.all([run(bin, ['--version']), run(bin, ['login', 'status']).then(() => true, () => false)]);
      const listed = models().filter(m => m.visibility === 'list').map(m => ({ id: m.slug, label: m.display_name || m.slug }));
      return { installed: true, version: version.match(/\d[\w.-]*/)?.[0] || '', canStart: signedIn, models: signedIn ? listed : [], why: signedIn ? '' : 'Codex is not signed in. Run codex login in a terminal.' };
    },
    async list() {
      const rows = threads(), byId = new Map(rows.map(t => [t.id, t]));
      const top = t => { let p = t; for (let i = 0; p.parent && byId.has(p.parent) && i < 9; i++) p = byId.get(p.parent); return p; };
      for (const rec of mine()) rec.away = !rec.conn && !rec.busy && await held(rec.id); // another window has it now
      const now = id => { const log = byId.get(id)?.log; return (log && tail(log, rollout)) || {}; }, used = id => now(id).used || null;
      const out = mine().filter(rec => !rec.away).map(rec => ({ ...ctx.view(rec, { steer: true, close: !!rec.conn }), used: used(rec.id), steps: now(rec.id).steps, plan: rec.plan || now(rec.id).plan, cli: cli(rec.id) }));
      const seenIds = new Set(out.map(a => a.id));
      for (const t of rows.filter(t => !t.parent)) {
        const a = !seenIds.has(`codex:${t.id}`) && !t.cwd.startsWith(ctx.aside) && agentOf(t);
        if (!a) continue;
        // One of ours that is open in another window now stays whatever was said.
        if (!ctx.owned.has(`codex:${t.id}`)) {
          const turn = !byProgram(t) && lastTurn(t.log, codexTurn), copied = importedAt(t.id);
          const since = stays(turn && turn.asked > copied + 5000 ? turn : null, { busy: !['idle', 'error'].includes(a.status), window: ctx.window(`codex:${t.id}`), kept: ctx.kept(`codex:${t.id}`) });
          if (!since) continue;
          if (['idle', 'error'].includes(a.status)) a.updatedAt = since;
        }
        seenIds.add(`codex:${t.id}`);
        const closed = !await held(t.id) && ['idle', 'error'].includes(a.status);
        out.push({ ...a, id: `codex:${t.id}`, closed, can: { open: true, send: closed }, why: closed ? '' : ELSEWHERE, cli: cli(t.id) });
      }
      for (const t of rows.filter(t => t.parent)) {
        const parentId = `codex:${top(t).id}`, a = seenIds.has(parentId) && agentOf(t);
        if (!a || (a.status === 'idle' && Date.now() - a.updatedAt > LEAVE)) continue;
        out.push({ ...a, id: `${parentId}/${t.id}`, parentId, name: clip(t.nick || a.name, 80), role: t.role || 'Employee', status: a.status === 'idle' ? 'done' : a.status });
      }
      return out;
    },
    efforts: model => (models().find(m => m.slug === model)?.supported_reasoning_levels || []).map(l => l.effort),
    async start({ folder, task, model, name, extra }) {
      const rec = { ...extra, folder, model }, conn = await connect(rec, folder);
      try {
        const { thread, model: used } = await conn.request('thread/start', { cwd: folder, ...(model && { model }), ...rights(rec), ...extras(rec) }, MINUTE);
        ctx.own(rec, { id: thread.id, conn, harness: 'codex', model: model || used, folder, name });
      } catch (e) { conn.close(); throw e; }
      turn(rec, task);
      return rec;
    },
    message: (id, rec, text, when) => say(rec, text, when),
    // Every turn says its own approval mode. The sandbox is set when a chat is taken up, so a resting one
    // lets go and takes it up again with the next message.
    permission(rec) { if (!rec.busy) return this.release(rec); },
    pending: (id, rec) => rec?.pending,
    async rename(id, name, rec) {
      const open = rec?.conn;
      if (!name || (!open && await held(id))) return; // another window is writing to it
      const conn = open || await connect({}, ctx.empty());
      try { await conn.request('thread/name/set', { threadId: id, name }, 15_000); } finally { if (!open) conn.close(); }
    },
    async stop(rec) {
      rec.queue = [];
      if (!rec.busy) return this.release(rec);
      if (rec.turn) await rec.conn.request('turn/interrupt', { threadId: rec.id, turnId: rec.turn }, MINUTE).catch(() => {});
    },
    release(rec) { const c = rec.conn; rec.conn = null; return c?.close(); },
    inUse: async id => (await held(id) && !ctx.owned.get(`codex:${id}`)?.conn ? ELSEWHERE : ''),
    // Codex has its own command for this, and it refuses while any program holds the chat.
    async forget(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Problem('That chat cannot be deleted from here. Delete it in Codex.');
      await run(which('codex'), ['delete', '--force', id]).catch(() => { throw new Problem('Codex did not delete the chat. It may be open in another window. Close it there and try again.', 409); });
    },
    forgot: 'Codex deleted its chat for good.',
    app: { scheme: 'codex', name: 'Codex app', link: id => `codex://threads/${id}`, arrived: held, fresh: folder => `codex://threads/new?path=${encodeURIComponent(folder)}` },
    windowOf: async model => most(model), // documented: developers.openai.com/codex/app/commands
    log(id, before) {
      const raw = id.split('/').pop(), t = threads().find(t => t.id === raw) || every().find(t => t.id === raw);
      return t ? page(t.log, before, chat) : { items: [], before: null };
    },
    parse: chat,
    history: async () => every().filter(t => !t.folder.startsWith(ctx.aside)).map(({ log, ...t }) => ({ ...t, file: log, name: clip(t.name || '', 80), model: t.model || '' })),
    folders: () => [...new Map(threads().map(t => [t.cwd, { path: t.cwd, at: t.updatedAt }]).reverse()).values()].filter(f => isDir(f.path)),
  };
};
// Works in the folder. "ask" asks before anything that is not plainly harmless; "auto" lets Codex's own reviewer decide.
const rights = rec => (rec.readOnly || rec.locked ? { approvalPolicy: 'untrusted', approvalsReviewer: 'user', sandbox: 'read-only' }
  : rec.permission === 'auto' ? { approvalPolicy: 'on-request', approvalsReviewer: 'auto_review', sandbox: 'workspace-write' }
    : { approvalPolicy: 'untrusted', approvalsReviewer: 'user', sandbox: 'workspace-write' });

const SPANS = { 300: '5 hours', 10080: 'This week', 43200: 'This month' };
export function planOf(r) {
  const limits = [r?.primary, r?.secondary].filter(w => Number.isFinite(w?.usedPercent)).map(w => ({
    label: SPANS[w.windowDurationMins] || `${Math.round(w.windowDurationMins / 60)} hours`, used: w.usedPercent, resets: (w.resetsAt || 0) * 1000,
  }));
  return limits.length ? { plan: r.planType || '', limits } : null;
}

const words = c => (c || []).map(b => b.text || '').join('');
export function rollout(rows) {
  const s = { line: '', said: '', error: '', mcp: '', phase: 'thinking', steps: [], plan: [] };
  for (const { type, payload: p } of rows) {
    if (type === 'event_msg' && p?.type === 'task_started') { s.busy = true; s.error = s.mcp = ''; s.steps = []; s.plan = changePlan(s.plan, { turn: true }); }
    if (type === 'event_msg' && p?.type === 'error') s.error = clip(p.message);
    s.mcp = (p?.type === 'mcp_tool_call_begin' && p.invocation?.server) || p?.namespace?.match(/^mcp__(?!office)(\w+?)(__)?$/)?.[1] || s.mcp;
    if (type === 'event_msg' && /^(task_complete|turn_aborted)$/.test(p?.type)) s.busy = false;
    if (type === 'event_msg' && p?.type === 'token_count' && p.info?.total_token_usage) {
      s.used = { tokens: p.info.total_token_usage.total_tokens, context: p.info.last_token_usage?.total_tokens, window: p.info.model_context_window || undefined, compact: Math.round(p.info.model_context_window * 0.9) || undefined }; // Codex sums up at nine tenths unless told otherwise
    }
    if (type !== 'response_item') continue;
    if (p.type === 'message' && p.role === 'assistant') { s.line = plain(words(p.content)) || s.line; s.said = lastWords(words(p.content)) || s.said; s.phase = 'working'; }
    else if (/_call$/.test(p.type)) {
      const name = p.name || p.type.replace('_call', ''), input = p.arguments || p.input || p.action, change = planChange(name, input);
      s.phase = 'working';
      s.steps = [...s.steps, stepOf(name, input)].slice(-STEPS);
      if (change) s.plan = changePlan(s.plan, change);
    }
    else if (/reasoning|_call_output$/.test(p.type)) s.phase = 'thinking';
  }
  return s;
}
export function chat(rows) {
  const results = new Map(rows.flatMap(({ payload: p }) => (/_call_output$/.test(p?.type) ? [[p.call_id, typeof p.output === 'string' ? p.output : JSON.stringify(p.output)]] : [])));
  return rows.flatMap(({ type, timestamp, payload: p, _at }, n) => {
    const row = (who, text, detail = '') => (text?.trim() ? [{ id: `${_at ?? n}.0`, who, text: text.trim().slice(0, 100_000), detail, at: Date.parse(timestamp) || 0 }] : []);
    if (type !== 'response_item') return [];
    if (p.type === 'message' && p.role === 'assistant') return row('agent', words(p.content));
    if (p.type === 'message' && p.role === 'user' && !/^\s*(<|# AGENTS\.md)/.test(words(p.content))) return row('you', words(p.content));
    if (/_call$/.test(p.type)) {
      const input = p.arguments || p.input || p.action?.command?.join?.(' ') || '';
      return row('tool', clip(`${p.name || p.type.replace('_call', '')}: ${input}`, 300), `${String(input).slice(0, 4000)}${results.has(p.call_id) ? `\n\n${results.get(p.call_id).slice(0, 4000)}` : ''}`);
    }
    return [];
  });
}
