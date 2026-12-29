import { $, button, el, fill, lastPart, setText, sync, tabs, when } from './dom.js';
import { plural, titleOf } from './logic.js';
import { createChanges } from './changes.js';

const TABS = ['git', 'terminal', 'tools'], IDS = TABS.map((t) => `dev-${t}`);
const STATE = { new: 'New', added: 'New', deleted: 'Deleted', conflict: 'Conflict' };

// The developer room: git, terminals and developer apps for one folder, over the scene.
export function createDev(app) {
  const page = $('dev');
  let folder = '', who = null, tab = 'git', info = null, error = '', asked = '', frame = null, back = null, said = 0; // who: an agent's id, '' for the folder itself, null: not chosen

  // ---- the frame of the room
  const folders = el('select', { id: 'dev-folder', onchange: () => { folder = folders.value; who = null; look(); } }), people = el('select', { id: 'dev-who', onchange: () => { who = people.value; look(); } });
  const pick = (label, node) => el('div', { className: 'dev-pick' }, el('label', { htmlFor: node.id }, label), node), whose = pick('Whose copy', people);
  const names = { git: 'Git', terminal: 'Terminal', tools: 'Tools' };
  const panel = (t) => el('div', { id: `dev-${t}`, role: 'tabpanel', 'aria-labelledby': `tab-dev-${t}`, tabIndex: -1 });
  const [git, terminals, tools] = TABS.map(panel);
  page.append(
    el('header', { id: 'dev-head' }, el('button', { type: 'button', className: 'back', title: 'Back to the office (Escape)', onclick: () => close() }, 'Back'), el('h2', {}, 'Developer room'), pick('Folder', folders), whose),
    el('div', { role: 'tablist', 'aria-label': 'Developer room' }, TABS.map((t) => el('button', { type: 'button', role: 'tab', id: `tab-dev-${t}`, 'aria-controls': `dev-${t}` }, names[t]))),
    git, terminals, tools);
  const showTab = tabs(IDS, (id) => turn(id.slice(4)));

  // ---- git: an agent's changes, or a folder's state to read
  const own = el('div', { id: 'changes' }), plain = el('div', { className: 'dev-page' }), changes = createChanges(app, own);
  const branch = el('p', { className: 'text', role: 'status' }), files = el('ul', { className: 'dev-list' }), rest = el('p', { className: 'hint' }), commits = el('ul', { className: 'dev-list' });
  const filesPart = el('section', {}, el('h3', {}, 'Changed since the last commit'), files, rest), commitsPart = el('section', {}, el('h3', {}, 'Last commits'), commits);
  plain.append(el('div', { className: 'area-head' }, branch, button('Look again', () => look(), 'quiet')), filesPart, commitsPart);
  git.append(plain, own);

  // ---- terminals
  const fresh = button('New terminal', () => terminal(), 'go'), note = el('p', { role: 'status', className: 'failed' });
  terminals.append(el('div', { className: 'dev-bar' }, fresh, note));

  // ---- tools
  const status = el('p', { role: 'status' }), withFolder = el('div', { className: 'pair' }), alone = el('div', { className: 'pair' }), missing = el('p', { className: 'hint' });
  const python = el('p', { className: 'text' }), activate = button('Open a terminal with it', () => terminal({ type: `${info.python.activate}\r` }));
  const alonePart = el('section', {}, el('h3', {}, 'Open an app'), alone), pythonPart = el('section', {}, el('h3', {}, 'Python'), python, activate);
  tools.className = 'dev-page';
  // The user's own buttons: an app that opens the folder, or a command typed into a terminal here.
  const own2 = el('ul', { id: 'dev-own', className: 'dev-list' }), kind = el('select', { id: 'own-kind' }, el('option', { value: 'command' }, 'Runs a command in the terminal'), el('option', { value: 'app' }, 'Opens the folder in an app')), label = el('input', { id: 'own-name', type: 'text', maxLength: 60, placeholder: 'Start the dev server' }), what = el('input', { id: 'own-what', type: 'text', maxLength: 500, autocomplete: 'off', spellcheck: false });
  const hintFor = () => { what.placeholder = kind.value === 'app' ? 'Sublime Text' : 'npm run dev'; };
  kind.onchange = hintFor; hintFor();
  const saveOwn = async (list, done) => { try { await app.save({ shortcuts: list }); done?.(); say(''); } catch (e) { say(e.message, true); } };
  const add = el('form', { className: 'dev-form', onsubmit: (e) => { e.preventDefault(); saveOwn([...(app.state.settings.shortcuts ?? []), { kind: kind.value, name: label.value.trim(), what: what.value.trim() }], () => { label.value = what.value = ''; }); } },
    el('label', { htmlFor: 'own-name' }, 'Name'), label, el('label', { htmlFor: 'own-kind' }, 'What it does'), kind, el('label', { htmlFor: 'own-what' }, 'Command or app name'), what, el('div', { className: 'main-row' }, el('button', { type: 'submit', className: 'go' }, 'Add button')));
  const ownPart = el('section', {}, el('h3', {}, 'Your own'), own2, el('details', {}, el('summary', {}, 'Add a button'), add));
  async function useOwn(x) {
    if (x.kind === 'command') return terminal({ type: `${x.what}\r`, title: x.name });
    say(`Opening ${x.name}`);
    try { await app.api.call('POST', '/dev/open', { shortcut: x.name, ...place() }); say(''); } catch (e) { say(e.message, true); }
  }
  tools.append(status, el('section', {}, el('h3', {}, 'Open this folder in'), withFolder), alonePart, ownPart, pythonPart, missing);
  async function openApp(a) {
    say(`Opening ${a.name}`);
    try { await app.api.call('POST', '/dev/open', { app: a.id, ...place() }); say(''); } catch (e) { say(e.message, true); }
  }
  const say = (words, bad = false) => { setText(status, words); status.className = bad ? 'failed' : 'hint'; };
  const apps = (box, list) => sync(box, list, (a) => a.id, (a) => button(a.name, () => openApp(a)), () => {});

  // ---- which folder, and whose copy of it: agents often work in a worktree of their own
  const team = () => (app.state?.agents ?? []).filter((a) => !a.parentId && a.folder && a.folder === folder);
  const place = () => (who ? { agent: who } : { folder });
  function settle() {
    const { agents, folders: known } = app.state, list = [...new Set([...agents.filter((a) => !a.parentId && a.folder).map((a) => a.folder), ...known])];
    if (!folder) folder = list[0] ?? '';
    if (folder && !list.includes(folder)) list.push(folder);
    const here = team();
    if (who === null || (who && !here.some((a) => a.id === who))) who = (here.find((a) => a.git) ?? here[0])?.id ?? '';
    const twice = (f) => list.filter((x) => lastPart(x) === lastPart(f)).length > 1;
    fill(folders, list.map((f) => [f, twice(f) ? `${lastPart(f)} (${f})` : lastPart(f)]));
    folders.value = folder; folders.title = folder;
    whose.hidden = !here.length;
    fill(people, [...here.map((a) => [a.id, `${titleOf(a)}${a.git ? `, on ${a.git.branch}` : ''}`]), ['', 'The folder itself']]);
    people.value = who;
  }
  async function look() {
    if (!app.state) return;
    settle();
    const key = asked = `${++said} ${who} ${folder}`;
    info = null; error = '';
    say('');
    update();
    if (!folder) return;
    try { const got = await app.api.call('GET', `/dev?${new URLSearchParams(place())}`); if (asked === key) info = got; } catch (e) { if (asked === key) error = e.message; }
    if (asked === key) update();
  }

  function update() {
    if (page.hidden || !app.state) return;
    const was = `${who} ${folder}`;
    settle();
    if (`${who} ${folder}` !== was) return look(); // the agent has left
    const a = who && app.agent(who);
    if (tab === 'git') {
      own.hidden = !a?.git; plain.hidden = !!a?.git;
      if (a?.git) changes.draw(a); else drawGit();
    }
    fresh.disabled = !folder;
    if (tab === 'tools') drawTools();
  }
  function drawGit() {
    const g = info?.git, bad = error || g?.error;
    branch.className = bad ? 'failed' : 'text';
    filesPart.hidden = !g?.files?.length; commitsPart.hidden = !g?.commits?.length;
    if (bad) return setText(branch, bad);
    if (!g) return setText(branch, !folder ? 'No folder to show yet. Start an agent in a folder first.' : info ? 'This folder is not a git repository.' : 'Looking');
    const far = [g.ahead && `${plural(g.ahead, 'commit')} to push`, g.behind && `${plural(g.behind, 'commit')} to pull`].filter(Boolean).join(', ');
    setText(branch, `${g.branch === '(detached)' ? 'Not on a branch' : `On ${g.branch}`}. ${g.changed ? `${plural(g.changed, 'file')} changed` : 'Nothing has changed since the last commit'}${far ? `, ${far}` : ''}.`);
    sync(files, g.files, (f) => f.path, () => el('li', {}, el('code'), el('span')), (n, f) => { setText(n.firstChild, f.path); setText(n.lastChild, STATE[f.status] ?? 'Changed'); });
    setText(rest, g.changed > g.files.length ? `And ${g.changed - g.files.length} more.` : '');
    sync(commits, g.commits, (c) => c.id, () => el('li', {}, el('b'), el('span')), (n, c) => { setText(n.firstChild, c.title); setText(n.lastChild, `${c.id}, ${c.who}, ${when(c.at)}`); });
  }
  function drawTools() {
    sync(own2, app.state.settings.shortcuts ?? [], (x) => `${x.kind} ${x.name} ${x.what}`, (x) => el('li', {}, button(x.name, () => useOwn(x)), el('code', {}, x.what), button('Remove', () => saveOwn(app.state.settings.shortcuts.filter((y) => y.name !== x.name)), 'quiet')), () => {});
    const list = info?.apps ?? [], here = list.filter((a) => a.installed), gone = list.filter((a) => !a.installed), p = info?.python;
    if (error) say(error, true); else if (!info && folder) say('Looking'); else if (status.textContent === 'Looking') say('');
    apps(withFolder, here.filter((a) => a.folder));
    apps(alone, here.filter((a) => !a.folder));
    alonePart.hidden = !alone.childElementCount;
    setText(missing, gone.length ? `Not on this Mac: ${gone.map((a) => a.name).join(', ')}.` : '');
    pythonPart.hidden = !info;
    setText(python, !p ? 'This folder does not say which Python it uses.' : `${p.version ? `Python ${p.version}` : 'Python'}${p.venv ? `, in the virtual environment ${p.venv}` : '. It has no virtual environment.'}`);
    activate.hidden = !p?.activate;
  }

  // ---- the terminals, in a page of their own that stays alive while this room is closed
  function front(id) {
    const src = `terminal.html#${id}`;
    if (frame) frame.contentWindow.location.replace(new URL(src, location.href)); // only the part after # changes
    else terminals.append(frame = el('iframe', { title: 'Terminal', src }));
    frame.focus();
  }
  // Shows a terminal that is there ({ id }), or opens one: a shell, or the program in `args`. `type` is typed into it. -> its id
  async function terminal({ id, agent, folder: f, args, title, type } = {}) {
    if (page.hidden || agent || f) enter({ agent, folder: f });
    if (tab !== 'terminal') swap('terminal');
    setText(note, '');
    try {
      if (!id) ({ id } = await app.api.call('POST', '/terminals', { ...(f ? { folder: f } : place()), args, title }));
      if (type) await app.api.call('POST', `/terminals/${id}/input`, { text: type });
      front(id);
      return id;
    } catch (e) { setText(note, e.message); }
  }
  // The last terminal of this folder, or a first one.
  async function anyTerminal() {
    setText(note, '');
    try {
      const at = (info ?? await app.api.call('GET', `/dev?${new URLSearchParams(place())}`)).folder, { items } = await app.api.call('GET', '/terminals');
      if (page.hidden || tab !== 'terminal') return;
      const mine = items.filter((t) => t.folder === at && !t.ended).at(-1);
      if (mine) front(mine.id); else await terminal();
    } catch (e) { setText(note, e.message); }
  }

  function swap(t) { tab = t; showTab(`dev-${t}`); update(); }
  function turn(t) {
    swap(t);
    if (t === 'terminal') { if (folder) anyTerminal(); } else look();
  }
  function enter({ agent, folder: f }) {
    const from = agent?.id ?? agent ?? (f ? null : app.chat.isOpen ? app.chat.id : app.selected), a = from && app.agent(from);
    if (page.hidden) back = document.activeElement;
    if (a?.folder) { folder = a.folder; who = a.id; } else if (f) { if (f !== folder) who = null; folder = f; }
    if (app.chat.isOpen) app.chat.close();
    app.popup.close();
    app.selected = null;
    app.panel.stepAside();
    page.hidden = false;
    $('world').inert = true;
    if (app.state) settle();
    app.render();
  }
  function open({ agent, folder: f, tab: t } = {}) {
    enter({ agent, folder: f });
    turn(TABS.includes(t) ? t : tab);
    page.focus({ preventScroll: true });
  }
  function close() {
    if (page.hidden) return;
    page.hidden = true;
    $('world').inert = false;
    (back?.isConnected && back.checkVisibility() ? back : $('dev-open')).focus({ preventScroll: true });
  }
  $('dev-open').onclick = () => open();
  return { open, close, update, terminal, get isOpen() { return !page.hidden; } };
}
