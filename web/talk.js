import { SEND_KEYS, button, choices, el, grow, remember, sendOnCommandEnter, sendOnEnter, setText } from './dom.js';
import { actions, asks, titleOf } from './logic.js';
import { blocks, inline } from './prose.js';
import { suggestSkills } from './skills.js';

export const connectNote = (h, on) => on
  ? `Adds Agent Office to ${h.label}'s own settings, so you can answer and message it from here. The settings file is backed up first.`
  : `Takes Agent Office out of ${h.label}'s settings again.`;

// ---- text of agents, as nodes
const KIND = { code: 'code', bold: 'strong', slanted: 'em', gone: 's' };
// A file opens in the editor chosen in Settings; without one it is shown as code.
let editor = false;
const line = (text) => inline(text).map((p) => (p.kind === 'file' ? (editor ? el('a', { href: '#', title: p.path, 'data-file': p.path, 'data-line': p.line }, el('code', {}, p.text)) : el('code', {}, p.text)) : p.kind === 'link' ? el('a', { href: p.href, target: '_blank', rel: 'noreferrer', title: p.href }, p.text) : KIND[p.kind] ? el(KIND[p.kind], {}, p.text) : p.text));
const MAKE = {
  text: (b) => el('p', {}, line(b.text)),
  quote: (b) => el('blockquote', {}, line(b.text)),
  head: (b) => el('p', { className: 'head' }, line(b.text)),
  code: (b) => el('pre', { tabIndex: 0, role: 'group', 'aria-label': 'Code' }, el('code', {}, b.text)),
  line: () => el('hr'),
  table: (b) => {
    const row = (tag, list) => el('tr', {}, b.head.map((_, i) => { const c = el(tag, {}, line(list[i] ?? '')); if (b.sides[i]) c.style.textAlign = b.sides[i]; return c; }));
    return el('div', { className: 'table', tabIndex: 0, role: 'group', 'aria-label': 'Table' }, el('table', {}, el('thead', {}, row('th', b.head)), el('tbody', {}, b.rows.map((r) => row('td', r)))));
  },
  list: (b) => el(b.ordered ? 'ol' : 'ul', b.ordered ? { start: b.start } : {}, b.items.map((i) => { const li = el('li', {}, line(i.text)); if (i.deep) li.style.marginLeft = Math.min(i.deep, 8) * 0.6 + 'em'; return li; })),
};
export function prose(node, text) {
  if (node.dataset.text === text && node.dataset.editor === String(editor)) return;
  Object.assign(node.dataset, { text, editor });
  node.replaceChildren(...blocks(text).map((b) => MAKE[b.kind](b)));
}
// A box with its label set into its border line.
export const framed = (label, ...kids) => el('fieldset', { className: 'framed' }, el('legend', {}, label), ...kids);

// What the pop-up and the chat view share: answering, sending a message, giving a task, and what became of it.
// Drafts belong to the agent: text typed in one place is there in the other, and stays until it was sent, also after a restart.
export function createTalk(app) {
  const sent = new Map(); // agent id -> { text, note, kind: sending | sent | failed }
  const answered = new Set(); // ask ids already answered, until the agent moves on
  const views = new Set();
  let drafts = new Map();
  try { drafts = new Map(JSON.parse(remember('drafts')) ?? []); } catch { /* a fresh start */ }
  const redraw = () => { for (const v of views) v(); };
  // The pop-up or chat the link is in says whose copy it means.
  globalThis.document?.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[data-file]');
    if (!a) return;
    e.preventDefault();
    const agent = a.closest('[data-agent]')?.dataset.agent;
    if (!agent) return alert("Open this agent's pop-up or chat to open the file.");
    app.api.call('POST', '/dev/openfile', { agent, path: a.dataset.file, line: +a.dataset.line }).catch((x) => alert(x.message));
  });
  function draft(id, text) {
    if (text === undefined) return drafts.get(id) ?? '';
    if (text) drafts.set(id, text); else drafts.delete(id);
    remember('drafts', JSON.stringify([...drafts].slice(-50)));
  }
  const post = (id, what, body = {}) => app.api.call('POST', `/agents/${encodeURIComponent(id)}/${what}`, body);
  // Someone who left while the user was looking stays readable.
  const current = (a) => app.agent(a.id) ?? { ...a, gone: true, status: 'idle', ask: null, review: null, can: {}, why: 'This agent has left the office. You find its chat in History.' };

  // Runs one request for an agent and shows how it went. The text stays in the box until it has arrived.
  async function run(id, text, request, done = 'Sent.') {
    if (sent.get(id)?.kind === 'sending') return false;
    sent.set(id, { text, note: 'Sending', kind: 'sending' });
    redraw();
    let ok = true;
    try {
      const r = await request();
      sent.set(id, { text, note: r?.note || done, kind: 'sent' });
      if (text && draft(id).trim() === text) draft(id, '');
    } catch (e) { ok = false; sent.set(id, { text, note: e.message, kind: 'failed' }); }
    redraw();
    if (ok && text) app.chat.said(id);
    return ok;
  }

  // The part of a pop-up or a chat where the user acts. chat: Enter sends and the box starts small, as in any chat.
  function view(node, { chat = false, resized = () => {} } = {}) {
    const area = el('div', { className: 'talk' }), result = el('div', { className: 'sent', role: 'status' });
    node.append(area, result);
    let a = null, shape = '', askShown = '', askSince = 0, field = null, fit = () => {};
    const text = () => draft(a.id).trim();

    function message({ to, when, as }) {
      const t = text(), { id } = a, who = `your helper "${a.name || titleOf(a)}"`;
      const words = as === 'about' ? `About ${who}: ${t}` : as === 'pass' ? `Pass this on to ${who} and tell me what it answers: ${t}` : t;
      if (t) run(id, t, () => post(to, 'message', { text: words, when })); else field?.focus();
    }
    const others = (buttons, first = '') => buttons.map((b, i) => button(b.text, () => message(b), i ? '' : first));
    // Someone with nothing to do goes back to the desk the moment the task is sent, not when the server says so.
    async function giveTask() {
      const t = text(), { id } = a;
      if (!t) return field?.focus();
      if (sent.get(id)?.kind === 'sending') return;
      app.expect(id);
      if (!await run(id, t, () => post(id, 'message', { text: t, when: 'now' }), 'Started.')) app.expect(id, false);
    }
    const newInstead = () => {
      const { provider, harness, account, model, folder, id } = a;
      app.newAgent.open({ task: text(), folder, route: { provider, harness, account, model: model || '' } });
      draft(id, '');
      app.close();
    };
    async function answer(ask, option) {
      // A new question can appear just as the user clicks: ignore clicks that were meant for the old one.
      if (Date.now() - askSince < 600) return;
      const t = option ? option.label : text(), { id } = a;
      if (!t) return field?.focus();
      if (await run(id, t, () => post(id, 'answer', { askId: ask.id, ...(option ? { optionId: option.id } : { text: t }) }), 'Answer sent.')) { answered.add(ask.id); redraw(); }
    }

    function box(label, placeholder, send, big = false) {
      const { id } = a, name = `${chat ? 'chat' : 'popup'}-text`;
      field = el('textarea', { id: name, rows: 1, placeholder, value: draft(id), className: big && !chat ? 'big' : '' });
      const grows = grow(field), skills = suggestSkills(app, field, () => a.folder, resized);
      fit = () => { grows(); resized(); };
      field.addEventListener('input', () => { draft(id, field.value); resized(); });
      // In the big task box Enter starts a new line, as in any text. The one-line boxes send with it.
      if (chat || !big) sendOnEnter(field, send);
      sendOnCommandEnter(field, send);
      return [el('label', { htmlFor: name, className: chat || label === 'Message' ? 'sr' : big ? 'title' : '' }, label), field, skills];
    }
    function askPart(ask, can, buttons = []) {
      const out = [el('p', { className: 'text' }, ask.text)];
      if (ask.detail) out.push(el('pre', { tabIndex: 0, role: 'group', 'aria-label': ask.kind === 'permission' ? 'What it wants to do' : 'Details' }, ask.detail));
      const options = can ? ask.options ?? [] : [];
      if (options.length) out.push(el('div', { className: 'options' }, options.map((o) => el('button', { type: 'button', className: 'option', onclick: () => answer(ask, o) }, el('span', {}, o.label), o.description && el('small', {}, o.description)))));
      const typed = can && (ask.allowText || !options.length);
      if (typed || (can && buttons.length)) {
        const send = typed ? () => answer(ask) : () => message(buttons[0]);
        out.push(...box(!typed ? 'Or say something else' : options.length ? 'Or type your own' : 'Your answer', 'Type here', send), el('div', { className: 'pair' }, typed && button('Send answer', send, options.length ? '' : 'go'), others(buttons)));
      }
      return framed({ permission: 'Asks for permission', input: 'Waits for your input' }[ask.kind] ?? 'Has a question', ...out);
    }

    function build(act, ask) {
      const old = document.activeElement === field && field, caret = old && [old.selectionStart, old.selectionEnd], had = area.contains(document.activeElement), body = [];
      const h = app.harness(a.harness), connect = () => (h?.needsConnect && !h.connected ? [button(`Connect ${h.label}`, () => run(a.id, '', () => app.connect(h, true), `${h.label} is connected.`)), el('p', { className: 'hint' }, connectNote(h, true))] : []);
      field = null;
      if (ask) body.push(askPart(ask, act.kind === 'answer', act.buttons));
      if (act.kind === 'message') {
        if (act.why) body.push(el('p', { className: 'hint' }, act.why));
        body.push(...box(act.label, 'Type a message', () => message(act.buttons[0])), el('div', { className: 'pair' }, others(act.buttons, 'go')));
      }
      if (act.kind === 'task') {
        const send = act.can ? giveTask : newInstead;
        body.push(...box('Give it a task', 'What should it do next?', send, true));
        if (act.can) body.push(el('div', { className: 'main-row' }, button('Start task', send, 'go'), !chat && el('span', { className: 'hint' }, SEND_KEYS)));
        else body.push(el('p', { className: 'hint' }, act.why), button('Start a new agent with this task', send, 'go'), ...connect());
      }
      if (act.kind === 'none' && act.why) body.push(el('p', { className: 'hint' }, act.why), ...connect());
      area.replaceChildren(...body);
      if (field?.value) fit();
      if (caret && field) { field.focus({ preventScroll: true }); field.setSelectionRange(...caret); } else if (had && !area.contains(document.activeElement)) node.closest('[tabindex]')?.focus({ preventScroll: true });
    }

    function update() {
      if (!a) return;
      a = current(a);
      editor = !!app.state.settings.filesIn;
      const root = node.closest('#popup, #chat');
      if (root) root.dataset.agent = a.id;
      const ask = asks(a) && a.ask, is = ask && answered.has(ask.id), boss = app.agent(a.parentId), act = is ? { kind: 'none', why: '' } : actions(a, boss), h = app.harness(a.harness);
      const now = JSON.stringify([a.id, act, !is && ask, h?.connected]);
      if (now !== shape) {
        const askNow = JSON.stringify([a.id, ask]);
        if (askNow !== askShown) { if (askShown.startsWith(JSON.stringify([a.id]).slice(0, -1))) askSince = Date.now(); askShown = askNow; }
        shape = now;
        build(act, !is && ask);
      }
      if (field && field.value !== draft(a.id)) { field.value = draft(a.id); fit(); }
      const s = sent.get(a.id), key = JSON.stringify(s ?? 0);
      if (result.dataset.is !== key) {
        result.dataset.is = key;
        result.className = 'sent ' + (s?.kind ?? '');
        result.replaceChildren(...(s ? [s.text && !(chat && s.kind === 'sent') && el('p', {}, `You: ${s.text}`), el('p', { className: 'note' }, s.note)].filter(Boolean) : []));
      }
      for (const b of area.querySelectorAll('button')) b.setAttribute('aria-disabled', String(s?.kind === 'sending'));
    }
    views.add(update);
    return {
      draw(next) {
        if (next && next.id !== a?.id && sent.get(next.id)?.kind !== 'sending') sent.delete(next.id);
        if (!next || next.id !== a?.id) shape = askShown = '';
        a = next;
        update();
      },
      // Typing can start at once, but a question never puts a button under the Enter key.
      focus() { const ok = field && !(asks(a) && a.ask?.options?.length) && matchMedia('(pointer: fine)').matches; if (ok) field.focus({ preventScroll: true }); return !!ok; },
    };
  }

  // ---- the name, which turns into a text box with a click
  function nameplate(id) {
    const show = button('', edit, 'rename'), node = el('h2', id ? { id } : {}, show);
    let a = null, box = null;
    function edit() {
      if (!a.can?.rename) return;
      box = el('input', { type: 'text', value: a.name, maxLength: 80, 'aria-label': 'Name', placeholder: "Empty for the chat's own title", autocomplete: 'off', spellcheck: false });
      const from = a, done = (save) => {
        if (!box) return;
        const name = box.value.trim(), had = box.contains(document.activeElement);
        box = null;
        node.replaceChildren(show);
        if (had) show.focus();
        if (save && name !== from.name) { setText(show, name || from.name); run(from.id, '', () => post(from.id, 'name', { name }), name ? 'Renamed.' : "It has its chat's own title again."); }
      };
      box.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } };
      box.onblur = () => done(true);
      node.replaceChildren(box);
      box.focus(); box.select();
    }
    return {
      node, edit,
      draw(next) {
        if (box && next.id !== a.id) box.onblur();
        a = next;
        setText(show, titleOf(a));
        show.disabled = !a.can?.rename;
        show.title = a.can?.rename ? 'Rename' : '';
      },
    };
  }

  // ---- Ask me or Auto, for one running agent
  function permission() {
    let a = null;
    const row = choices('Permissions', [], (mode) => {
      if (mode === a.permission) return;
      run(a.id, '', () => post(a.id, 'permission', { mode }), mode === 'auto' ? `Auto is on. ${app.harness(a.harness)?.auto?.note ?? ''}` : 'It asks you again before it does something new.');
    });
    const node = el('div', { className: 'permission' }, el('span', { className: 'hint' }, 'Permissions'), row.node);
    return { node, draw(next) {
      a = next;
      node.hidden = !a.permission;
      const h = app.harness(a.harness), off = a.can?.permission ? '' : 'This cannot be changed while it runs.';
      row.draw(a.permission, permissionOptions(h, off));
    } };
  }

  // ---- the chat in its tool's app or command line, and a plain terminal in its folder
  // With `popup`, one way is a button of its own (`main`) and `node` holds the others.
  function opener({ popup = false } = {}) {
    const node = el('div', { className: 'opener', role: 'group', 'aria-label': 'Open in' });
    const main = popup ? button('') : null;
    let shape = '';
    return { node, main, draw(a) {
      const boss = app.agent(a.parentId), chat = a.can?.open ? a : boss?.can?.open ? boss : null; // an employee is reached through its manager
      // Settings can send a provider's agents to another tool.
      const chosen = app.harness(app.state.settings.openWith?.[a.provider]), h = chosen?.installed ? chosen : app.harness(a.harness), here = chat ?? (a.folder && !a.gone ? a : null);
      const ways = [(chat || h?.id !== a.harness) && [h?.app?.installed && ['app', h.app.label], ['cli', h?.cli ?? a.cli?.label]], here && [['shell', 'Terminal']]].filter(Boolean).flat().filter(Boolean);
      const now = JSON.stringify([a.id, here?.id, ways]);
      if (now === shape) return;
      shape = now;
      const first = popup ? ways.find(([where]) => where === 'cli') ?? ways[0] : null, others = ways.filter((w) => w !== first);
      node.hidden = !here || a.gone || !others.length;
      if (main) main.hidden = !here || a.gone;
      if (!here || a.gone) return;
      const go = (where, label) => run(a.id, '', async () => {
        const r = await post(here.id, 'open', { in: where });
        if (r.terminal) app.dev.terminal(r.terminal);
        return r;
      }, `Opening ${where === 'app' ? `the ${label}` : where === 'cli' ? label : 'a terminal'}.`);
      if (main) { setText(main, `Open in ${first[1]}`); main.onclick = () => go(...first); }
      node.replaceChildren(...(popup ? [] : [el('span', { className: 'hint' }, 'Open in')]), ...others.map(([where, label]) => button(popup ? `Open in ${label}` : label, () => go(where, label), popup ? 'quiet' : '')));
    } };
  }

  return { view, nameplate, permission, opener, run, post, current, draft };
}

export const permissionOptions = (h, off = '') => [{ id: 'ask', label: 'Ask me', off }, { id: 'auto', label: 'Auto', off: off || (h?.auto && !h.auto.available ? h.auto.note : '') }];
