import { el, sync } from './dom.js';

const lists = new Map(); // folder -> { at, items: a promise }
function skillsIn(app, folder) {
  const old = lists.get(folder);
  if (old && Date.now() - old.at < 60_000) return old.items;
  const items = app.api.call('GET', `/skills?folder=${encodeURIComponent(folder)}`).then((r) => r.items, () => []);
  lists.set(folder, { at: Date.now(), items });
  return items;
}
// Skills for "/pony": names that start with it first, with or without the plugin's name in front.
export function matching(items, typed) {
  const t = typed.toLowerCase(), short = (s) => s.name.toLowerCase().split(':').pop(), rank = (s) => (short(s) === t ? 0 : short(s).startsWith(t) ? 1 : s.name.toLowerCase().startsWith(t) ? 2 : s.name.toLowerCase().includes(t) ? 3 : 9);
  return items.map((s) => [rank(s), s]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, 8).map(([, s]) => s);
}

// Suggests skills while a text box starts with "/", the way the tools' own command lines do. Returns the list to put under the box.
let boxes = 0;
export function suggestSkills(app, field, folder, resized = () => {}) {
  const id = `skills-${++boxes}`, box = el('ul', { id, className: 'skills', role: 'listbox', hidden: true, 'aria-label': 'Skills' });
  let shown = [], at = 0;
  field.setAttribute('role', 'combobox'); field.setAttribute('aria-autocomplete', 'list'); field.setAttribute('aria-controls', id); field.setAttribute('aria-expanded', 'false');
  function draw() {
    box.hidden = !shown.length;
    field.setAttribute('aria-expanded', String(shown.length > 0));
    if (shown.length) field.setAttribute('aria-activedescendant', `${id}-${at}`); else field.removeAttribute('aria-activedescendant');
    sync(box, shown.map((s, i) => ({ s, i })), ({ s }) => s.id, () => el('li', { role: 'option' }, el('b'), el('small')), (n, { s, i }) => {
      n.id = `${id}-${i}`;
      n.setAttribute('aria-selected', String(i === at));
      n.children[0].textContent = '/' + s.name; n.children[1].textContent = s.description;
      n.onmousedown = (e) => { e.preventDefault(); take(s); };
    });
    if (shown.length) box.children[at]?.scrollIntoView({ block: 'nearest' });
    resized();
  }
  const close = () => { if (shown.length) { shown = []; draw(); } };
  function take(s) {
    const rest = field.value.replace(/^\/[\w.:-]*\s?/, '');
    field.value = `/${s.name} ${rest}`;
    field.setSelectionRange(s.name.length + 2, s.name.length + 2);
    shown = [];
    field.dispatchEvent(new Event('input', { bubbles: true }));
    draw();
  }
  field.addEventListener('input', async () => {
    const typed = () => field.value.slice(0, field.selectionStart).match(/^\/([\w.:-]*)$/)?.[1];
    if (typed() === undefined) return close();
    const items = await skillsIn(app, folder() || ''), now = typed();
    shown = now === undefined ? [] : matching(items, now);
    at = 0;
    draw();
  });
  // Before the box's own keys: Enter picks a skill while the list is open, and sends only after that.
  field.addEventListener('keydown', (e) => {
    if (!shown.length || e.isComposing || e.metaKey || e.ctrlKey) return;
    const step = { ArrowDown: 1, ArrowUp: shown.length - 1 }[e.key];
    if (step) { at = (at + step) % shown.length; draw(); } else if (e.key === 'Enter' || e.key === 'Tab') take(shown[at]); else if (e.key === 'Escape') close(); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  field.addEventListener('blur', close);
  return box;
}
