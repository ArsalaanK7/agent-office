// One client for every tool that speaks the Agent Client Protocol (agentclientprotocol.com) over stdio:
// opencode, Copilot CLI, Grok Build and Antigravity. Each adapter only says how its tool differs.
import { randomUUID } from 'node:crypto';
import { ALLOW, formAsk, showAll } from './asks.js';
import { clip, lastWords, GONE, MINUTE, pageList, plain, Problem, programs, ps, rpc, run, stays, which } from './lib.js';
import { autoAllows } from './rules.js';
import { planOf, STEPS } from './steps.js';

const HELLO = { protocolVersion: 1, clientInfo: { name: 'agent-office', version: '0.1.0' }, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } } };
const thinking = s => (s?.configOptions || []).find(o => o.category === 'thought_level');
const values = o => (o?.options || []).flatMap(x => x.options || [x]).map(x => x.value);
const text = c => (c?.type === 'text' ? c.text : '');
const modelPicker = s => (s?.configOptions || []).find(o => o.category === 'model' || o.id === 'model');
// Models a tool offers for a session, from either of the two places ACP puts them.
const modelsOf = s => (modelPicker(s)?.options || []).flatMap(o => o.options || [o]).map(o => ({ id: o.value, label: o.name }))
  .concat((modelPicker(s) ? [] : s?.models?.availableModels || []).map(m => ({ id: m.modelId, label: m.name })));

// tool: { id, bin, args, env(rec)?, cli, install, login, resume(id), approvals?: { id, ask }, logins?(bin), model?(m), local?(), remote?(folder), rename?(bin, id, name), renameCommand?(name), others?(window), history?(ctx), log?(session, before), parse?(rows), goesOn?, forget?(bin, id, ctx), forgot?, app? }
export const acpAdapter = tool => ctx => {
  const mine = () => [...ctx.owned.values()].filter(r => r.harness === tool.id);
  const cli = id => ({ label: tool.cli, command: [tool.bin, ...tool.resume(id)].join(' '), args: [tool.bin, ...tool.resume(id)] });
  const login = e => (e.code === -32000 || /auth|log ?in|sign ?in/i.test(e.message) ? new Problem(tool.login, 409) : e);

  async function connect(rec) {
    const conn = rpc(which(tool.bin), tool.args, {
      cwd: rec.folder, env: tool.env?.(rec),
      onNotify: (method, p) => { if (method === 'session/update' && !rec.loading) { update(rec, p); ctx.changed(); } },
      onRequest: (method, p, id) => ask(rec, method, p, id),
      onExit: () => { if (rec.conn === conn) Object.assign(rec, { conn: null, pending: [] }); ctx.changed(); },
    });
    rec.conn = conn;
    try {
      const hello = await conn.request('initialize', HELLO, MINUTE);
      rec.caps = hello.agentCapabilities || {};
      rec.steers = !!hello._meta?.steering?.supported; // ACP has no steering yet; opencode and Copilot add their own and say so here
    } catch (e) { conn.close(); throw login(e); }
    return conn;
  }

  // A tool call names its server first: "docs_search", "docs-search" or "mcp__docs__search".
  const serverOf = (rec, title = '') => title.match(/^mcp__(?!office__)(.+?)__/)?.[1] || Object.keys(ctx.tools(rec)?.more || {}).find(n => title.startsWith(n) && /^[ _.:-]/.test(title.slice(n.length))) || '';

  // Handing work on, and the user's own MCP servers. In ACP's shape.
  const servers = rec => {
    const { mcp, program, more = {} } = ctx.tools(rec) || {}, http = rec.caps?.mcpCapabilities?.http, pairs = o => Object.entries(o).map(([name, value]) => ({ name, value }));
    return Object.entries({ ...more, ...(mcp && { office: http ? mcp : program }) }).filter(([, s]) => !s.url || http)
      .map(([name, s]) => (s.url ? { type: 'http', name, url: s.url, headers: pairs(s.headers) } : { name, command: s.command, args: s.args, env: pairs(s.env) }));
  };

  async function settings(rec, session) {
    const picker = modelPicker(session);
    let now = session; // what is on offer changes with the model
    if (rec.model) {
      if (picker) now = await rec.conn.request('session/set_config_option', { sessionId: rec.id, configId: picker.id, value: rec.model }, MINUTE);
      else await rec.conn.request('session/set_model', { sessionId: rec.id, modelId: rec.model }, MINUTE);
    } else rec.model = picker?.currentValue || session?.models?.currentModelId || '';
    rec.think = thinking(now?.configOptions ? now : session);
    rec.retune = true;
    await retune(rec);
    rec.switches = !!tool.approvals && (session?.configOptions || []).some(o => o.id === tool.approvals.id);
    await approvals(rec);
  }

  async function retune(rec) {
    if (!rec.retune) return;
    rec.retune = false;
    if (rec.effort && values(rec.think).includes(rec.effort)) await rec.conn.request('session/set_config_option', { sessionId: rec.id, configId: rec.think.id, value: rec.effort }, MINUTE);
  }

  // Gives the chat the name waiting for it, by the tool's own command or call. Never during a turn for a command.
  async function entitle(rec) {
    const name = rec.title;
    rec.title = '';
    if (tool.rename) return tool.rename(which(tool.bin), rec.id, name);
    if (!rec.conn) await wake(rec);
    rec.loading = true; // what it says back is no part of the chat
    try { await rec.conn.request('session/prompt', { sessionId: rec.id, prompt: [{ type: 'text', text: tool.renameCommand(name) }] }, MINUTE); } finally { rec.loading = false; }
  }
  const named = rec => (rec.entitling = entitle(rec).catch(() => {}));

  // The tool's own switch between asking and its reviewed "auto". Always set, so a mode that works without asking is never inherited.
  async function approvals(rec) {
    if (!rec.switches) return;
    const set = value => rec.conn.request('session/set_config_option', { sessionId: rec.id, configId: tool.approvals.id, value }, MINUTE);
    if (rec.permission === 'auto' && !rec.readOnly && !rec.locked) {
      try { return await set('auto'); } catch { /* an older tool, or one whose company forbids it: it asks, and the fixed rules answer */ }
    }
    await set(tool.approvals.ask);
  }

  async function wake(rec) {
    const conn = await connect(rec);
    rec.loading = true; // loading a chat replays its old messages
    try {
      const session = await conn.request(rec.caps.sessionCapabilities?.resume ? 'session/resume' : 'session/load', { sessionId: rec.id, cwd: rec.folder, mcpServers: servers(rec) }, MINUTE);
      await settings(rec, session);
    } catch (e) { conn.close(); throw login(e); } finally { rec.loading = false; }
  }

  // `lead` goes to the agent before the words and is not part of the chat the user sees.
  async function prompt(rec, words, lead = '') {
    ctx.begin(rec);
    rec.said = rec.mcp = '';
    rec.plan = [];
    note(rec, 'you', words);
    let error = '';
    try {
      await rec.entitling;
      if (!rec.conn) await wake(rec); else await retune(rec);
      const { stopReason } = await rec.conn.request('session/prompt', { sessionId: rec.id, prompt: [{ type: 'text', text: lead ? `${lead}\n\n---\n\n${words}` : words }] });
      if (stopReason === 'refusal') error = 'The model refused this request. Try asking in another way.';
    } catch (e) { error = rec.stopping ? '' : clip(login(e).message); }
    for (const c of rec.children.values()) c.status = 'done';
    ctx.finish(rec, error);
    rec.stopping = false;
    if (!error && rec.queue.length) prompt(rec, rec.queue.shift());
    else if (rec.title) named(rec);
    ctx.changed();
  }

  function childOf(rec, meta) {
    const child = meta?.['opencode/child-session'];
    if (!child) return null;
    const c = rec.children.get(child.id) || { model: rec.model, line: '', startedAt: Date.now() };
    Object.assign(c, { name: child.title || c.name || 'Helper', status: 'working', updatedAt: Date.now() });
    rec.children.set(child.id, c);
    return c;
  }
  // `to` is an agent or one of its employees.
  const note = (to, who, words) => {
    (to.log ||= []).push({ id: `n${to.seq = (to.seq || 0) + 1}`, who, text: words, detail: '', at: Date.now() });
    if (to.log.length > 2000) to.log.shift(); // shortcut: a longer chat loses its oldest lines here, read the tool's own store then
  };
  // The tools it used since the user last spoke.
  const stepsOf = ({ log = [] }) => log.slice(log.findLastIndex(l => l.who === 'you') + 1).filter(l => l.who === 'tool').slice(-STEPS).map(l => clip(l.text, 120));
  function update(rec, { update: u, _meta }) {
    // Comes at any moment, also between two pieces of one text.
    if (u.sessionUpdate === 'usage_update') { if (!childOf(rec, u._meta || _meta)) rec.room = { context: u.used, window: u.size || undefined }; return; }
    let to = rec;
    rec.updatedAt = Date.now();
    const child = childOf(rec, u._meta || _meta);
    if (child) to = child;
    const busy = phase => { if (child) to.status = phase; else rec.phase = phase; };
    // Text comes in pieces that belong together until a new message, a tool or a new turn begins.
    const said = u.messageId === to.messageId ? to.said || '' : '';
    to.said = '';
    if (u.sessionUpdate === 'agent_message_chunk') {
      to.said = said + text(u.content);
      to.messageId = u.messageId;
      if (to.said.trim()) { to.line = plain(to.said); to.answer = to.said; to.answerAt = Date.now(); }
      if (said) to.log.pop();
      note(to, 'agent', to.said);
      busy('working');
    } else if (u.sessionUpdate === 'agent_thought_chunk') busy('thinking');
    else if (u.sessionUpdate === 'tool_call') { rec.calls?.set(u.toolCallId, u); to.mcp = serverOf(rec, u.title) || to.mcp; note(to, 'tool', clip(u.title || u.kind, 300)); to.log.at(-1).call = u.toolCallId; busy('working'); }
    else if (u.sessionUpdate === 'tool_call_update') { // the full title often comes only now
      rec.calls?.set(u.toolCallId, { ...rec.calls.get(u.toolCallId), ...Object.fromEntries(Object.entries(u).filter(([, v]) => v != null)) });
      const row = to.log?.find(l => l.call === u.toolCallId);
      if (row && u.title) row.text = clip(u.title, 300);
      busy(/completed|failed/.test(u.status) ? 'thinking' : 'working');
    }
    else if (u.sessionUpdate === 'plan') { to.plan = planOf(u.entries); to.said = said; }
    else if (u.sessionUpdate === 'session_info_update' && u.title && !child) rec.name = clip(u.title, 60);
    else if (u.sessionUpdate === 'config_option_update') { rec.offer = u; rec.model = modelPicker(u)?.currentValue || rec.model; }
    else to.said = said;
  }

  function ask(rec, method, p, requestId) {
    const id = `r${randomUUID()}_`; // the app remembers answered ids, and request numbers start over in every chat
    rec.updatedAt = Date.now();
    childOf(rec, p._meta || p.toolCall?._meta); // a helper can ask after its manager's turn is over
    return new Promise((ok, fail) => {
      const add = pending => { rec.pending.push(pending); ctx.changed(); };
      if (method === 'elicitation/create' && p.mode !== 'url') {
        add({ ...formAsk(id, p.message, p.requestedSchema, content => ok(content ? { action: 'accept', content } : { action: 'decline' })), cancel: () => ok({ action: 'cancel' }) });
      } else if (method === 'session/request_permission') {
        // "Always" choices would change the tool's own saved rules, so they are left to its own window.
        const choices = p.options.filter(o => !/always/.test(o.kind));
        const no = choices.find(o => /reject/.test(o.kind));
        const picked = o => ok({ outcome: o ? { outcome: 'selected', optionId: o.optionId } : { outcome: 'cancelled' } });
        const call = { ...rec.calls?.get(p.toolCall?.toolCallId), ...p.toolCall }, once = choices.find(o => o.kind === 'allow_once');
        // A reviewer changes nothing. Otherwise: our own tools go through (`delegate` is what the user switched on, `agents` only reads), and "auto" follows the fixed rules.
        const reading = rec.readOnly || rec.locked;
        if (reading && ['edit', 'delete', 'move'].includes(call.kind)) return picked(no || null);
        if (once && ((call.kind !== 'execute' && /^(mcp__)?office[_.]+(delegate|agents)$/i.test(call.title || '')) || (rec.permission === 'auto' && !reading && autoAllows(call, rec.folder)))) return picked(once);
        add({
          ask: {
            id, kind: 'permission', text: 'Can I do this?', detail: showAll(detail(call)), allowText: !!no,
            options: choices.map(o => ({ id: o.optionId, label: /reject/.test(o.kind) ? ALLOW[1].label : o.name, description: /reject/.test(o.kind) ? ALLOW[1].description : ALLOW[0].description })),
          },
          reply(option, words) {
            const choice = choices.find(o => o.optionId === option?.id) || no;
            if (choice === no && words) rec.queue.unshift(words); // ACP has no room for a reason, so it follows as a message
            picked(choice);
          },
          cancel: () => picked(null),
        });
      } else fail(new Error('Agent Office cannot do this.'));
    });
  }

  // A session nobody sees, to learn which models there are. Removed again when the tool allows it.
  async function aside(rec, use) {
    Object.assign(rec, { folder: ctx.empty(), children: new Map(), log: [] });
    const conn = await connect(rec);
    try {
      const s = await conn.request('session/new', { cwd: rec.folder, mcpServers: [] }, MINUTE);
      rec.id = s.sessionId;
      const out = await use(s, conn);
      if (rec.caps.sessionCapabilities?.delete) await conn.request('session/delete', { sessionId: rec.id }, 5000).catch(() => {});
      return out;
    } catch (e) { throw login(e); } finally { conn.close(); }
  }

  // What the user can run here, in the tool's own words. Some lists come a moment after the session, once a login has been checked.
  async function offers(bin, local) {
    const rec = {}, logins = await tool.logins?.(bin) || [];
    const models = await aside(rec, async session => {
      let got = modelsOf(session);
      for (let i = 0; i < 40 && (logins.some(l => !got.some(m => m.id.startsWith(`${l}/`))) || [...local.keys()].some(id => !got.some(m => m.id === id))); i++) {
        await new Promise(ok => setTimeout(ok, 250));
        if (rec.offer) got = modelsOf(rec.offer);
      }
      return got;
    });
    const away = await tool.remote?.(rec.folder || ctx.empty());
    return (tool.model ? models.map(tool.model) : models).map(m => (away?.has(m.id.split('/')[0].toLowerCase()) ? { ...m, remote: true } : local.has(m.id) ? { ...m, ...local.get(m.id) } : m));
  }

  // The efforts a model takes, asked once in a session nobody sees. None where the tool has no such setting.
  const asked = new Map();
  function efforts(model) {
    if (!which(tool.bin)) return [];
    if (!asked.has(model)) asked.set(model, aside({}, async (session, conn) => {
      const picker = modelPicker(session);
      const now = model && picker ? await conn.request('session/set_config_option', { sessionId: session.sessionId, configId: picker.id, value: model }, MINUTE) : session;
      return values(thinking(now?.configOptions ? now : session)).filter(v => v !== 'default');
    }).catch(() => { asked.delete(model); return []; }));
    return asked.get(model);
  }

  // These tools do not say which window holds which chat, so any window of theirs counts.
  // shortcut: this can refuse although another chat is open there, ask the tool itself once it can tell
  const inUse = async () => ((await ps()).some(p => !p.tty.startsWith('?') && programs(p.command).includes(tool.bin)) ? `${tool.cli} is open in a terminal, maybe with this chat. Close it there first.` : '');

  let known = { at: 0, models: [], why: '' };
  return {
    id: tool.id,
    remote: tool.remote,
    async info(again) {
      const bin = which(tool.bin);
      if (!bin) { known.at = 0; return { installed: false, why: tool.install }; }
      // Models on this Mac come and go without the tool saying so, so they are looked at every time.
      const local = await tool.local?.() || new Map(), here = [...local.keys()].join();
      const short = !known.models.length || [...local.keys()].some(id => !known.models.some(m => m.id === id));
      // Asking a tool what it offers starts it for a moment, so ask rarely once it is ready.
      if (again || here !== known.here || Date.now() - known.at > (short ? 2 : 30) * MINUTE) {
        const version = known.version || (await run(bin, ['--version']).catch(() => '')).match(/\d+(\.\d+)+(-[\w.]+)?/)?.[0] || '';
        try {
          const models = await offers(bin, local);
          known = { at: Date.now(), here, version, models, why: models.length ? '' : tool.login };
        } catch (e) { known = { at: Date.now(), here, version, models: [], why: e instanceof Problem ? e.message : tool.login }; }
      }
      return { installed: true, version: known.version, canStart: known.models.length > 0, models: known.models, why: known.why };
    },
    async list() {
      const others = which(tool.bin) ? await tool.others?.(ctx.window(`${tool.id}:`)) || [] : [];
      const out = mine().flatMap(rec => {
        const id = `${tool.id}:${rec.id}`;
        const helpers = new Map([...rec.children].map(([k, c]) => [`${id}/${k}`, { ...c, parentId: id, account: rec.account, folder: rec.folder }]));
        // The tool's own list, where there is one, knows each helper's model and whether it still works after its manager's turn ended.
        for (const o of others.filter(o => o.parentId === id)) helpers.set(o.id, { ...helpers.get(o.id), ...o, ...(rec.busy && helpers.has(o.id) && { status: helpers.get(o.id).status }) });
        const stored = others.find(o => o.id === id);
        return [{ ...ctx.view(rec, { steer: rec.steers, close: !!rec.conn }), ...(rec.model === 'auto' && stored?.model && { model: stored.model }), used: rec.room ? { ...(others.find(o => o.id === id)?.used || tool.used?.(rec.id)), ...rec.room } : others.find(o => o.id === id)?.used || tool.used?.(rec.id), steps: stepsOf(rec), plan: rec.plan, cli: cli(rec.id) },
          ...[...helpers].map(([hid, c]) => ({ role: 'Employee', ...c, id: hid, harness: tool.id, name: clip(c.name, 80), line: c.line || '', said: lastWords(c.answer), steps: stepsOf(c) }))];
      });
      const seen = new Set(out.map(a => a.id)), elsewhere = others.length && tool.goesOn ? await inUse() : '';
      for (const { turn, ...a } of others) {
        if (seen.has(a.id) || a.folder?.startsWith(ctx.aside)) continue;
        // Helpers come with their manager. One of ours stays whatever was said.
        if (!a.parentId && !ctx.owned.has(a.id)) {
          const busy = a.status !== 'idle', since = stays(turn, { busy, window: ctx.window(a.id), kept: ctx.kept(a.id) });
          if (!since) continue;
          if (!busy) a.updatedAt = since;
        }
        const closed = !!tool.goesOn && !a.parentId && a.status === 'idle' && !elsewhere;
        out.push({ harness: tool.id, closed, can: { open: !a.parentId, send: closed }, why: a.parentId || closed ? '' : elsewhere || 'It was started in another window. Open the chat to reply.', cli: a.parentId ? null : cli(a.id.slice(tool.id.length + 1)), ...a });
      }
      return out.filter(a => !(a.parentId && a.status === 'done' && Date.now() - a.updatedAt > GONE));
    },
    plan: tool.plan && (() => tool.plan(which(tool.bin), ctx)),
    history: async () => (which(tool.bin) && await tool.history?.(ctx)) || [],
    parse: tool.parse,
    efforts,
    async start({ folder, task, model, account, name, extra }) {
      const draft = { ...extra, folder, model, children: new Map(), calls: new Map(), whole: true };
      const conn = await connect(draft);
      try {
        const session = await conn.request('session/new', { cwd: folder, mcpServers: servers(draft) }, MINUTE);
        // Same object throughout, so what the connection reports lands on the listed agent.
        Object.assign(draft, { id: session.sessionId });
        await settings(draft, session);
      } catch (e) { conn.close(); throw login(e); }
      const rec = ctx.own(draft, { harness: tool.id, account, name });
      prompt(rec, task, ctx.tools(rec)?.note);
      return rec;
    },
    async message(id, rec, words, when) {
      if (rec.busy && when === 'now') {
        const got = await rec.conn.request('_session/steering', { sessionId: rec.id, prompt: [{ type: 'text', text: words }] }, MINUTE).catch(() => null);
        if (got?.outcome === 'injected') { note(rec, 'you', words); return 'Sent. It reads this after its current step.'; }
      }
      if (rec.busy) { rec.queue.push(words); return 'Queued. Sends when it finishes.'; }
      rec.calls ||= new Map();
      prompt(rec, words);
      return 'Sent.';
    },
    pending: (id, rec) => rec?.pending,
    // A resting chat gets its mode when it is taken up again.
    permission: async rec => { if (rec.conn && !rec.loading) await approvals(rec); },
    // A resting chat gets it when it is taken up again.
    effort: async rec => { rec.retune = true; if (rec.conn && !rec.busy && !rec.loading) await retune(rec); },
    async rename(id, name, rec) {
      if (rec) rec.title = '';
      if (!name || !(tool.rename || tool.renameCommand)) return;
      // A title the tool makes up during the first turn could replace this one, so it is said again when the turn ends.
      if (rec?.busy) rec.title = name;
      if (tool.rename) return tool.rename(which(tool.bin), id, name);
      if (rec && !rec.busy) { rec.title = name; await named(rec); }
    },
    stop(rec) {
      rec.queue = [];
      if (!rec.busy) return this.release(rec);
      rec.stopping = true;
      rec.conn?.notify('session/cancel', { sessionId: rec.id });
      for (const p of rec.pending.splice(0)) p.cancel?.();
      const conn = rec.conn;
      setTimeout(() => { if (rec.busy && rec.stopping && rec.conn === conn) conn?.close(); }, 5000).unref();
    },
    release(rec) { const c = rec.conn; rec.conn = null; return c?.close(); },
    inUse,
    forget: tool.forget && (id => {
      if (!/^[\w-]{8,80}$/.test(id)) throw new Problem(`That chat cannot be deleted from here. Delete it in ${tool.cli}.`);
      return tool.forget(which(tool.bin), id, ctx);
    }),
    forgot: tool.forgot || `${tool.cli} deleted its chat for good.`,
    app: tool.app,
    log: async (id, before) => {
      const [session, child] = id.split('/'), rec = ctx.owned.get(`${tool.id}:${session}`);
      const held = (child ? rec?.children.get(child) : rec)?.log || [];
      // What we saw ourselves is whole only for chats started in this run; otherwise the tool's own store knows more.
      if (!(held.length && rec?.whole && !child)) {
        const stored = await tool.log?.(child || session, before);
        if (stored?.items.length) return stored;
      }
      return pageList(held, before);
    },
  };
};

function detail(call = {}) {
  const input = call.rawInput || {};
  const command = input.command || input.cmd;
  const changes = (call.content || []).filter(c => c.type === 'diff').map(c =>
    `${c.path}\n${c.oldText ? c.oldText.replace(/^/gm, '- ') + '\n' : ''}${String(c.newText ?? '').replace(/^/gm, '+ ')}`);
  if (command) return Array.isArray(command) ? command.join(' ') : command;
  return changes.join('\n\n') || [call.title, ...(call.content || []).map(c => text(c.content)).filter(Boolean), Object.keys(input).length ? JSON.stringify(input, null, 2) : ''].filter(Boolean).join('\n');
}
