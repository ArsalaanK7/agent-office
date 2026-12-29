import { $, choices, el, fill, isMac, modal, setText, sync, tabs } from './dom.js';
import { PHASES, count, isReady, modelEntries, optionId, plural } from './logic.js';
import { asIcon, badge, dress, loadFonts, loadTheme, paint, themeList } from './theme.js';
import { createFolderPicker, createModelPicker } from './picker.js';
import { connectNote, permissionOptions } from './talk.js';

const routeOf = ({ provider, harness, account, model }) => ({ provider, harness, account: account ?? '', model: model ?? '' });

// The question the setup and the Defaults page share: what new agents use.
function defaultField(app, box, changed) {
  const picker = createModelPicker(app, { name: 'New agents use', extra: [{ id: 'ask', label: 'Ask me each time' }], recent: true, pick: (e) => changed(e.id === 'ask' ? null : routeOf(e)) });
  const warn = el('p', { className: 'warn' }), note = el('p', { role: 'status' });
  box.append(el('div', { className: 'field' }, el('h3', {}, 'New agents use'), el('p', { className: 'hint' }, 'Filled in when you start one. You can pick another model each time.'), picker.node, warn, note));
  return { note, draw(now) { const no = picker.draw(now, 'Ask me each time'); setText(warn, no && `Not ready any more. ${no}`); } };
}

// Theme cards, each dressed in its own colours. Used by the Theme menu and the Look page.
export async function themeCards(app, box) {
  if (box.childElementCount) return;
  const list = await themeList();
  box.replaceChildren(...list.map((x) => {
    const text = el('span'), b = el('button', { type: 'button', className: 'theme', onclick: () => app.setTheme(x.id), 'aria-pressed': String(app.theme?.id === x.id) }, el('span', { className: 'face' }, el('span', { className: 'sprite' })), el('span', { className: 'who' }, el('b', {}, x.name), text));
    b.dataset.theme = x.id;
    loadTheme(x.id).then((t) => {
      const pose = t.workers.boss, scale = Math.max(1, Math.round(80 / pose.h)), face = b.firstChild;
      loadFonts(t);
      dress(b, t);
      paint(face, t, { provider: app.seats?.rooms[0]?.id ?? app.order[0], kind: 'boss', status: 'working', scale });
    }, () => { b.disabled = true; setText(text, 'This theme could not be loaded.'); });
    return b;
  }));
}

export function createSettings(app) {
  const dialog = modal('settings'), setup = $('setup');
  const notes = new Map(); // row id -> { text, bad } shown under that row
  const picks = new Map(); // row id -> the route the user just chose, until the server's state has it
  let page = 'defaults';
  const turn = (t) => { page = t; show(t); update(); if (t === 'look') themeCards(app, $('look').querySelector('.cards')); };
  const show = tabs(['defaults', 'providers', 'tools', 'staff', 'look'], turn);

  // Runs a change and says under its row how it went.
  async function change(id, request, busy = 'Saving', done = 'Saved') {
    notes.set(id, { text: busy });
    update();
    let ok = true;
    try { await request(); notes.set(id, { text: done }); } catch (e) { ok = false; notes.set(id, { text: e.message, bad: true }); }
    update();
    return ok;
  }
  const note = (n, id) => { const x = notes.get(id); setText(n, x?.text ?? ''); n.className = 'note' + (x?.bad ? ' failed' : ''); };
  // Shows what the user picked at once, and goes back when it could not be saved.
  async function choose(id, route, request) {
    picks.set(id, route);
    const ok = await change(id, request);
    if (picks.get(id) === route) { picks.delete(id); if (!ok) update(); }
  }
  const saveRoute = ({ provider, harness, account, model }) => app.api.call('POST', `/routes/${encodeURIComponent(provider)}`, { harness, account, model });
  // Picking a model for new agents sets both the provider to start with and how that provider runs.
  const saveAgents = async (route) => { if (route) await saveRoute(route); await app.save({ provider: route?.provider ?? '' }); };
  const agentsNow = () => { const p = app.provider(app.state.settings.provider); return p ? routeOf({ provider: p.id, ...p.route }) : null; };

  // ---- defaults
  const agents = defaultField(app, $('defaults').querySelector('.fields'), (route) => choose('agents', route, () => saveAgents(route)));
  const folder = createFolderPicker(app, { last: true, changed: (v) => change('folder', () => app.save({ folder: v === null ? 'none' : v })) });
  $('d-folder').append(folder.node);
  $('setup-again').onclick = () => { dialog.close(); openSetup(); };
  let folderSet;
  function drawDefaults() {
    const { settings } = app.state;
    agents.draw(picks.has('agents') ? picks.get('agents') : agentsNow());
    if (folderSet !== settings.folder) { folderSet = settings.folder; folder.value = settings.folder === 'none' ? null : settings.folder; }
    folder.draw();
    note(agents.note, 'agents'); note($('d-folder-note'), 'folder');
  }

  // ---- agents: how long they rest, what they may do, who helps them
  const BREAK = { 1: '1 minute', 5: '5 minutes', 15: '15 minutes', 30: '30 minutes', 60: '1 hour' };
  $('break').onchange = () => change('break', () => app.save({ breakMinutes: +$('break').value }));
  const REST = { 15: '15 minutes', 60: '1 hour', 240: '4 hours', 1440: '1 day', 0: 'Always' };
  $('rest').onchange = () => change('rest', () => app.save({ restMinutes: +$('rest').value }));
  const saveHelp = (part) => change('help', () => app.save({ delegate: { ...app.state.settings.delegate, ...part } }));
  for (const [id, key] of [['help-cheaper', 'cheaper'], ['help-local', 'local'], ['help-elsewhere', 'elsewhere']]) $(id).onchange = () => saveHelp({ [key]: $(id).checked });
  function drawStaff() {
    const { settings, harnesses, providers, delegation } = app.state, local = providers.some((p) => p.options.some((o) => o.ready && o.models.some((m) => m.local)));
    fill($('break'), Object.entries(BREAK));
    if (document.activeElement !== $('break')) $('break').value = String(settings.breakMinutes ?? 15);
    note($('break-note'), 'break');
    fill($('rest'), Object.entries(REST).map(([k, v]) => [k, v]).sort((a, b) => (+a[0] || 1e9) - (+b[0] || 1e9)));
    if (document.activeElement !== $('rest')) $('rest').value = String(settings.restMinutes ?? 60);
    note($('rest-note'), 'rest');
    const able = harnesses.filter((h) => h.installed && h.canStart);
    setText($('modes-none'), able.length ? '' : 'No tool on this Mac can start agents yet.');
    sync($('modes'), able, (h) => h.id, (h) => {
      const row = choices(`Permissions for ${h.label}`, [], (mode) => change('mode ' + h.id, () => app.save({ permission: { ...app.state.settings.permission, [h.id]: mode } })));
      const n = el('li', {}, el('canvas'), el('div', { className: 'who' }, el('b'), el('span')), row.node, el('p', { role: 'status' }));
      n.draw = row.draw;
      return n;
    }, (n, h) => {
      badge(n.firstChild, app.theme, h.id, 2);
      setText(n.children[1].firstChild, h.label); setText(n.children[1].lastChild, h.auto?.note ?? '');
      n.draw(settings.permission?.[h.id] ?? 'auto', permissionOptions(h));
      note(n.lastChild, 'mode ' + h.id);
    });
    $('help-cheaper').checked = !!settings.delegate?.cheaper;
    $('help-local').checked = !!settings.delegate?.local && local; $('help-local').disabled = !local;
    setText($('help-local-why'), local ? 'They cost nothing, and nothing leaves this Mac.' : 'No model found on this Mac. Install Ollama from ollama.com and download a model with it. It shows up here by itself.');
    $('help-elsewhere').checked = !!settings.delegate?.elsewhere;
    setText($('help-elsewhere-why'), delegation?.offer?.length ? `They choose by themselves among: ${delegation.offer.map((p) => `${p.label} (${p.models.length})`).join(', ')}. Whoever they pick sees the task and your code. Untick single models under Providers.` : 'They choose by themselves. Whoever they pick sees the task and your code.');
    note($('help-note'), 'help');
    fill($('compact'), [0, 100_000, 200_000, 400_000, 600_000, 800_000].map((n) => [String(n), n ? `${count(n)} tokens` : 'Let the tool decide']));
    if (document.activeElement !== $('compact')) $('compact').value = String(settings.compactAt ?? 0);
    note($('compact-note'), 'compact');
    for (const key of ['told', 'handoff']) {
      const box = $(key), now = settings[key] ?? delegation?.[key] ?? '';
      // What is being typed stays, whatever arrives from the server.
      if (box.dataset.now !== now && (box.value === (box.dataset.now ?? '') || document.activeElement !== box)) { box.value = now; box.dataset.now = now; }
      $(key + '-save').disabled = box.value === now;
      $(key + '-reset').hidden = settings[key] == null;
      note($(key + '-note'), key);
    }
    setText($('help-text').querySelector('p.text'), delegation?.note ?? '');
    $('help-text').hidden = !delegation?.note;
  }
  $('compact').onchange = () => change('compact', () => app.save({ compactAt: +$('compact').value }), 'Saving', 'Saved. It counts from when an agent starts or wakes up.');
  for (const key of ['told', 'handoff']) {
    $(key).oninput = () => { $(key + '-save').disabled = $(key).value === $(key).dataset.now; };
    $(key + '-save').onclick = () => change(key, () => app.save({ [key]: $(key).value }), 'Saving', 'Saved. New agents are told this.');
    $(key + '-reset').onclick = () => { $(key).blur(); $(key).value = $(key).dataset.now; change(key, () => app.save({ [key]: null }), 'Saving', 'Back to the original text.'); };
  }

  // ---- first run
  let choice = null, touched = false;
  const first = defaultField(app, setup.querySelector('.fields'), (route) => { choice = route; touched = true; drawSetup(); });
  function openSetup() {
    choice = agentsNow();
    touched = false;
    setText($('setup-note'), '');
    drawSetup();
    setup.showModal();
  }
  function drawSetup() {
    const { state } = app, ready = state.providers.filter(isReady), ways = ready.flatMap((p) => p.options.filter((o) => o.ready).map((o) => routeOf({ provider: p.id, ...o, model: '' })));
    // With one way to go it is filled in, but still shown before anything is saved.
    if (!touched && ways.length === 1) choice ??= ways[0];
    const lines = [
      ...ready.map((p) => ({ id: p.id, name: p.label, text: 'Ready in ' + p.options.filter((o) => o.ready).map((o) => o.label).join(', '), p })),
      ...state.harnesses.filter((h) => h.installed && !ready.some((p) => p.options.some((o) => o.ready && o.harness === h.id))).map((h) => ({ id: 'h' + h.id, name: h.label, text: h.why || 'Installed, but it has no model it can use yet.' })),
    ];
    if (!lines.length) lines.push({ id: 'none', name: 'Nothing yet', text: 'Install a tool such as Claude Code, Codex, Copilot CLI or opencode and sign in. It shows up here by itself.' });
    sync($('found'), lines, (l) => l.id, () => el('li', {}, el('span', { className: 'face' }, el('span', { className: 'sprite' })), el('span', { className: 'who' }, el('b'), el('span'))), (n, l) => {
      const face = n.firstChild, t = app.theme, box = t.workers.boss, scale = Math.max(1, Math.round(66 / box.h));
      face.hidden = !l.p;
      if (l.p) paint(face, t, { provider: l.p.id, kind: 'boss', status: 'working', scale });
      setText(n.lastChild.firstChild, l.name); setText(n.lastChild.lastChild, l.text);
    });
    first.draw(choice);
  }
  async function finish(save) {
    setText($('setup-note'), 'Saving');
    try {
      if (save) await saveAgents(choice);
      await app.save({ setupDone: true });
      setup.close();
    } catch (e) { setText($('setup-note'), e.message); }
  }
  $('setup-done').onclick = () => finish(true);
  $('setup-skip').onclick = () => finish(false);

  // ---- providers
  const rows = new Map(); // provider id -> its model picker
  // The ticks as the user left them. A redraw while saving must not put the old ones back.
  let ticks = null;
  const offNow = () => ticks ?? app.state.settings.modelsOff ?? [];
  async function tick(id, next) {
    ticks = next;
    if (!await change(id, () => app.save({ modelsOff: next })) && ticks === next) { ticks = null; update(); }
  }
  function drawProviders() {
    if (ticks && JSON.stringify(ticks) === JSON.stringify(app.state.settings.modelsOff)) ticks = null;
    const t = app.theme, { providers, settings } = app.state;
    sync($('providers').querySelector('.rows'), providers.filter(isReady), (p) => p.id, (p) => {
      const picker = createModelPicker(app, { name: `Model for ${p.label}`, others: false,
        entries: () => { const now = app.provider(p.id); return modelEntries(app.state, app.order, { only: p.id, using: now.options.map((o) => ({ provider: p.id, harness: o.harness, account: o.account, model: '' })) }); },
        pick: (e) => choose(p.id, routeOf(e), () => saveRoute(routeOf(e))) });
      rows.set(p.id, picker);
      return el('section', {}, el('span', { className: 'face' }, el('span', { className: 'sprite' })), el('div', { className: 'main' }, el('h3'), picker.node, el('p', { className: 'warn' }), el('p', { role: 'status' }), el('ul', { className: 'more' }), el('details', {}, el('summary'), el('p', { className: 'hint' }, 'Only ticked models can be picked for new agents and helpers.'), el('ul'))));
    }, (n, p) => {
      const face = n.firstChild, [title, , warn, status, more, models] = n.lastChild.children, box = t.workers.boss, scale = Math.max(1, Math.round(90 / box.h));
      paint(face, t, { provider: p.id, kind: 'boss', status: 'working', scale });
      setText(title, p.label + (settings.provider === p.id ? ', your default' : ''));
      const why = rows.get(p.id).draw(picks.get(p.id) ?? { provider: p.id, ...p.route }, 'Choose a model');
      setText(warn, why && `What you chose is not ready any more. ${why}`);
      note(status, p.id);
      sync(more, p.options.filter((o) => !o.ready), optionId, () => el('li', {}, el('canvas'), el('span', {}, el('b'), el('span'))), (k, o) => {
        badge(k.firstChild, t, o.harness, 2);
        setText(k.lastChild.firstChild, `${o.label} is not ready. `);
        setText(k.lastChild.lastChild, o.why);
      });
      // One tick for each model. With several tools, each has its own list to open.
      const ways = p.options.filter((o) => o.ready && o.models.length), off = offNow(), nested = ways.length > 1;
      const count = (list) => { const ids = new Set(list.map((m) => m.id)); return `${[...ids].filter((id) => !off.includes(id)).length} of ${ids.size}`; };
      models.hidden = !ways.length;
      setText(models.firstChild, `Models for new agents: ${count(ways.flatMap((o) => o.models))}`);
      sync(models.lastChild, ways, (o) => `${nested} ${optionId(o)}`, () => el('li', {}, nested ? el('details', {}, el('summary'), el('ul')) : el('ul')), (li, o) => {
        if (nested) setText(li.firstChild.firstChild, `${o.label}: ${count(o.models)}`);
        sync(nested ? li.firstChild.lastChild : li.firstChild, o.models, (m) => m.id, (m) => {
          const box = el('input', { type: 'checkbox', onchange: () => tick(p.id, box.checked ? offNow().filter((x) => x !== m.id) : [...new Set([...offNow(), m.id])]) });
          return el('li', {}, el('label', { className: 'check' }, box, el('span')));
        }, (row, m) => {
          const [box, text] = row.firstChild.children;
          box.checked = !off.includes(m.id);
          setText(text, m.label);
        });
      });
    });
    const rest = providers.filter((p) => !isReady(p));
    $('not-ready').hidden = !rest.length;
    sync($('not-ready').lastElementChild, rest, (p) => p.id, () => el('li', {}, el('b'), el('span')), (n, p) => {
      setText(n.firstChild, p.label);
      setText(n.lastChild, p.options.find((o) => o.why)?.why ?? 'No tool on this Mac runs these yet.');
    });
  }

  // ---- tools
  function drawTools() {
    drawMcp();
    const logins = (h) => [...new Set(app.state.providers.flatMap((p) => p.options).filter((o) => o.harness === h.id && o.ready && o.account).map((o) => o.label.replace(`${h.label}, `, '')))];
    sync($('tools').querySelector('.rows'), [...app.state.harnesses].sort((a, b) => b.installed - a.installed), (h) => h.id, () => el('section', {},
      el('canvas'),
      el('div', { className: 'main' }, el('h3'), el('p'), el('p', { className: 'warn' }),
        el('div', { className: 'opens' }, el('span', {}, 'Open chats in'), el('div', { className: 'switch', role: 'group', 'aria-label': 'Open chats in' }, el('button', { type: 'button' }, 'Terminal here'), el('button', { type: 'button' }, 'Terminal app'), el('button', { type: 'button' })), el('p', { className: 'hint' })),
        el('button', { type: 'button' }), el('p', { className: 'hint' }), el('p', { role: 'status' }))),
    (n, h) => {
      badge(n.firstChild, app.theme, h.id, 3);
      const [name, facts, why, opens, button, effect, status] = n.lastChild.children, can = h.installed && h.needsConnect, accounts = logins(h);
      setText(name, h.label);
      setText(facts, !h.installed ? (h.why ? '' : 'Not installed') : [`Installed${h.version ? ' ' + h.version : ''}`, can && (h.connected ? 'connected' : 'not connected'), accounts.length && `signed in to ${accounts.join(' and ')}`].filter(Boolean).join(', '));
      setText(why, h.why ?? '');
      why.className = h.installed ? 'warn' : 'hint';
      opens.hidden = !h.installed;
      setText(opens.firstChild, 'Offer first for its chats');
      if (h.installed) {
        const wanted = app.state.settings.openIn?.[h.id], [here, cli, own] = opens.children[1].children;
        own.hidden = !h.app?.installed;
        setText(own, h.app?.label ?? '');
        for (const [b, where] of [[here, 'here'], [cli, 'cli'], [own, 'app']]) {
          b.setAttribute('aria-pressed', String(wanted === where));
          b.onclick = () => change(h.id, () => app.save({ openIn: { ...app.state.settings.openIn, [h.id]: where } }));
        }
        setText(opens.lastChild, h.app?.note ?? '');
      }
      button.hidden = !can;
      setText(button, `${h.connected ? 'Disconnect' : 'Connect'} ${h.label}`);
      button.className = h.connected ? '' : 'go';
      button.onclick = () => { if (notes.get(h.id)?.text !== 'Working on it') change(h.id, () => app.connect(h, !h.connected), 'Working on it', h.connected ? 'Disconnected' : 'Connected'); };
      setText(effect, can ? connectNote(h, !h.connected) : h.installed && !h.why ? 'Works without connecting.' : '');
      note(status, h.id);
    });
  }

  // ---- MCP servers, given to every agent started here
  $('mcp-add').onclick = async () => { if (await change('mcp', () => app.api.call('POST', '/mcp', { add: $('mcp-text').value }), 'Saving', 'Added. New agents can use it.')) $('mcp-text').value = ''; };
  function drawMcp() {
    sync($('mcp-list'), app.state.mcp ?? [], (s) => s.name, (s) => el('li', {}, el('b'), el('span', { className: 'hint' }), el('button', { type: 'button', className: 'quiet', 'aria-label': `Remove ${s.name}`, onclick: () => change('mcp', () => app.api.call('POST', '/mcp', { remove: s.name }), 'Saving', 'Removed.') }, 'Remove')), (n, s) => { setText(n.children[0], s.name); setText(n.children[1], s.what); });
    note($('mcp-note'), 'mcp');
  }

  // ---- look
  const groups = choices('Rooms', [{ id: 'provider', label: 'By provider' }, { id: 'folder', label: 'By project' }], (groupBy) => change('group', () => app.save({ groupBy })));
  $('group').append(groups.node);
  fill($('time'), [['auto', "Follow this Mac's clock"], ...Object.entries(PHASES)]);
  $('time').onchange = () => app.setTime($('time').value);
  // A character or an icon, for each provider in the theme that is on.
  const pickAll = choices('Everyone', [{ id: 'person', label: 'Character' }, { id: 'icon', label: 'Icon' }], (as) => cast(app.state.providers.map((p) => p.id), as));
  $('cast-all').append(pickAll.node);
  const cast = (ids, as) => { const now = app.state.settings.characters ?? {}, { id } = app.theme; change('cast', () => app.save({ characters: { ...now, [id]: { ...now[id], ...Object.fromEntries(ids.map((p) => [p, as])) } } })); };
  function drawCast() {
    const t = app.theme, { settings, providers } = app.state, as = (p) => (settings.characters?.[t.id]?.[p.id] === 'icon' ? 'icon' : 'person');
    setText($('cast-for'), `This is for the ${t.name} theme. An icon turns into a question mark, an exclamation mark or a tick when that is what matters.`);
    pickAll.draw(providers.every((p) => as(p) === as(providers[0])) ? as(providers[0]) : '');
    sync($('cast'), providers, (p) => p.id, (p) => {
      const row = choices(p.label, [{ id: 'person', label: 'Character' }, { id: 'icon', label: 'Icon' }], (v) => cast([p.id], v)), n = el('li', {}, el('span', { className: 'face' }, el('span', { className: 'sprite' })), el('b'), row.node);
      n.draw = row.draw;
      return n;
    }, (n, p) => {
      paint(n.firstChild, t, { provider: p.id, kind: 'boss', status: 'working', scale: Math.max(1, Math.round(60 / t.workers.boss.h)), icon: asIcon(t, settings, p.id) });
      setText(n.children[1], p.label);
      n.draw(as(p));
    });
    note($('cast-note'), 'cast');
  }
  function drawLook() {
    groups.draw(app.state.settings.groupBy ?? 'provider');
    note($('group-note'), 'group');
    drawCast();
    if (document.activeElement !== $('time')) $('time').value = app.time;
    note($('look-note'), 'look');
  }

  function update() {
    if (!app.state || !app.theme) return;
    if (setup.open) drawSetup();
    if (dialog.open) ({ defaults: drawDefaults, providers: drawProviders, tools: drawTools, staff: drawStaff, look: drawLook })[page]();
  }

  function open(which = page) {
    if (!app.state || setup.open) return;
    notes.clear();
    folderSet = undefined;
    if (!dialog.open) dialog.showModal();
    turn(which);
    $('settings-pages').scrollTop = 0;
  }
  $('gear').onclick = () => open();
  $('gear').title = `Settings (${isMac ? 'Command' : 'Control'}+comma)`;
  addEventListener('keydown', (e) => {
    if (e.key !== ',' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (dialog.open) dialog.close(); else open();
  }, true);

  return { update, open, openSetup, saved: (id, request) => change(id, request) };
}
