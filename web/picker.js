import { el, lastPart, setText } from './dom.js';
import { modelEntries, readRoute, routeId } from './logic.js';

let count = 0;

// One button that opens a small panel: a search box over a grouped list, worked by mouse or keyboard alone.
// items() -> [{ id, label, quiet, group }], pick(item), foot() -> a node for the bottom line, or null
export function createPicker({ name, search, items, pick, foot }) {
  const id = 'pick' + ++count;
  const main = el('span', { className: 'pick-name' }), quiet = el('span', { className: 'pick-quiet' });
  const button = el('button', { type: 'button', className: 'pick', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' }, el('span', { className: 'pick-text' }, main, quiet), el('span', { className: 'down', 'aria-hidden': 'true' }));
  const input = el('input', { type: 'text', placeholder: search, 'aria-label': search, autocomplete: 'off', spellcheck: false, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': id, 'aria-autocomplete': 'list' });
  const list = el('ul', { id, role: 'listbox', 'aria-label': name }), bottom = el('div', { className: 'pick-foot' });
  const panel = el('div', { className: 'pick-panel', popover: 'auto' }, input, list, bottom);
  const node = el('div', { className: 'picker' }, button, panel);
  let shown = [], at = 0, current = '';

  function draw() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    // The account id too, so "ollama" finds local models whose text only says how much RAM they need.
    shown = items().filter((x) => words.every((w) => `${x.label} ${x.quiet} ${x.group} ${x.account ?? ''}`.toLowerCase().includes(w)));
    list.replaceChildren();
    let group = null;
    shown.forEach((x, i) => {
      if (x.group !== group) { group = x.group; if (group) list.append(el('li', { role: 'presentation', className: 'pick-group' }, group)); }
      // The mouse must not take the focus out of the search box.
      list.append(el('li', { role: 'option', id: `${id}-${i}`, onmousedown: (e) => e.preventDefault(), onclick: () => choose(i), onmousemove: () => { if (at !== i) mark(i, false); } },
        el('span', {}, x.label), el('small', {}, x.quiet)));
    });
    if (!shown.length) list.append(el('li', { role: 'presentation', className: 'pick-none' }, 'Nothing matches.'));
    const here = shown.findIndex((x) => x.id === current);
    mark(words.length || here < 0 ? 0 : here);
  }
  function mark(i, follow = true) {
    at = Math.max(0, Math.min(i, shown.length - 1));
    for (const li of list.querySelectorAll('[role=option]')) {
      const on = li.id === `${id}-${at}`;
      li.classList.toggle('at', on);
      li.setAttribute('aria-selected', String(shown[+li.id.slice(id.length + 1)].id === current));
      if (on && follow) li.scrollIntoView({ block: 'nearest' });
    }
    input.setAttribute('aria-activedescendant', shown.length ? `${id}-${at}` : '');
  }
  function choose(i) {
    const item = shown[i];
    if (!item) return;
    panel.hidePopover();
    button.focus();
    pick(item);
  }
  function place() {
    const b = button.getBoundingClientRect(), w = Math.min(Math.max(b.width, 440), innerWidth - 24), below = innerHeight - b.bottom - 16, above = b.top - 16;
    const up = below < 400 && above > below, h = Math.min(480, up ? above : below);
    Object.assign(panel.style, { width: w + 'px', maxHeight: h + 'px', left: Math.max(12, Math.min(b.left, innerWidth - w - 12)) + 'px', top: up ? 'auto' : b.bottom + 6 + 'px', bottom: up ? innerHeight - b.top + 6 + 'px' : 'auto' });
  }
  const open = () => {
    input.value = '';
    const last = foot?.();
    bottom.replaceChildren(...(last ? [last] : []));
    bottom.hidden = !last;
    place();
    panel.showPopover();
    draw();
    input.focus();
  };
  // A click on the button while the panel is open closes it by itself before the click arrives.
  let closedAt = 0;
  panel.addEventListener('toggle', (e) => {
    button.setAttribute('aria-expanded', String(e.newState === 'open'));
    if (e.newState === 'closed') closedAt = Date.now();
  });
  button.onclick = () => { if (Date.now() - closedAt > 250) open(); };
  button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); } });
  input.addEventListener('input', draw);
  panel.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (e.isComposing) return;
    if (step) { e.preventDefault(); mark(Math.abs(step) === 1 ? (at + step + shown.length) % (shown.length || 1) : at + step); }
    else if (e.key === 'Enter' && e.target === input) { e.preventDefault(); e.stopPropagation(); choose(at); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); panel.hidePopover(); button.focus(); }
  });
  addEventListener('resize', () => { if (panel.matches(':popover-open')) place(); });

  return {
    node, button, open, close: () => { if (panel.matches(':popover-open')) panel.hidePopover(); },
    show(item, empty) {
      current = item?.id ?? '';
      setText(main, item?.label ?? empty);
      setText(quiet, item?.quiet ?? '');
      button.classList.toggle('empty', !item);
      button.setAttribute('aria-label', `${name}: ${item ? [item.label, item.quiet].filter(Boolean).join(', ') : empty}`);
    },
  };
}

// The model picker. entries() lists what can be picked here; extra puts choices such as "Ask me each time" on top.
export function createModelPicker(app, { name = 'Model', entries, extra = [], recent = false, others = true, pick }) {
  const known = entries ?? (() => modelEntries(app.state, app.order, { using: Object.values(app.routes()) }));
  const items = () => {
    const all = known(), top = recent ? (app.state.recentModels ?? []).map((r) => all.find((e) => e.id === routeId(r))).filter(Boolean) : [];
    return [...extra.map((x) => ({ quiet: '', group: '', ...x })), ...top.map((e) => ({ ...e, group: 'Recent' })), ...all];
  };
  const foot = () => {
    const missing = app.state.providers.filter((p) => !p.options.some((o) => o.ready)).map((p) => p.label);
    return missing.length ? el('button', { type: 'button', className: 'quiet', onclick: () => app.settings.open('providers') }, `Not set up yet: ${missing.join(', ')}`) : null;
  };
  const picker = createPicker({ name, search: 'Search models', items, foot: others ? foot : null, pick });
  return {
    ...picker,
    // Shows a saved route, also when it does not work any more. Returns why it does not.
    draw(route, empty) {
      const r = readRoute(app.state, route);
      picker.show(r && { ...r, id: routeId(route) }, empty);
      return r?.why ?? '';
    },
  };
}

// No folder, a recent one, or one picked in Finder. The value is a path, null for none, "" for the last used one, or undefined.
export function createFolderPicker(app, { last = false, changed }) {
  let value, note = '', asking = false;
  const NONE = { id: ' none', label: 'No folder', quiet: 'It works in an empty folder of its own', group: '' }, LAST = { id: ' last', label: 'Last used', quiet: 'The folder the newest agent works in', group: '' };
  const home = (path) => path.slice(0, path.lastIndexOf('/')).replace(/^\/Users\/[^/]+/, '~') || '/';
  const entry = (path) => ({ id: path, label: lastPart(path), quiet: home(path), group: 'Recent' });
  const picker = createPicker({
    name: 'Folder', search: 'Search folders', items: () => [...(last ? [LAST] : []), NONE, ...app.state.folders.map(entry)],
    pick: (x) => set(x === LAST ? '' : x.id === NONE.id ? null : x.id),
    foot: () => el('button', { type: 'button', onclick: ask }, 'Choose in Finder'),
  });
  const line = el('p', { className: 'hint', role: 'status' }), node = el('div', { className: 'folder' }, picker.node, line);

  async function ask() {
    if (asking) return;
    asking = true; note = 'Pick a folder in the Finder window.';
    picker.close();
    draw();
    try {
      const { folder } = await app.api.call('POST', '/pick-folder', {});
      note = '';
      if (folder) { asking = false; return set(folder); }
    } catch (e) { note = e.message; }
    asking = false;
    draw();
  }
  function set(v) { value = v; note = ''; draw(); changed?.(v); }
  function draw() {
    picker.show(value === null ? NONE : value === '' ? LAST : value ? entry(value) : null, 'Choose a folder');
    setText(line, note);
  }
  return { node, draw, get value() { return value; }, set value(v) { value = v; note = ''; draw(); } };
}
