import { links } from './prose.js';

export const $ = (id) => document.getElementById(id);

// Strings become text nodes, so agent text can never turn into HTML.
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.flat().filter((k) => k != null && k !== false));
  return n;
}

export const setText = (n, text) => { if (n.textContent !== text) n.textContent = text; };

// Matches the children of `box` to `items` by key, reusing nodes so focus, scroll and animation survive updates.
export function sync(box, items, key, make, update) {
  const keys = new Set(items.map((x) => String(key(x))));
  const old = new Map();
  for (const n of [...box.children]) keys.has(n.dataset.key) ? old.set(n.dataset.key, n) : n.remove();
  const focus = document.activeElement;
  let at = box.firstChild;
  for (const item of items) {
    const k = String(key(item));
    let n = old.get(k);
    if (!n) { n = make(item); n.dataset.key = k; }
    update(n, item);
    if (n === at) at = at.nextSibling;
    else box.insertBefore(n, at);
  }
  if (focus !== document.activeElement && focus.isConnected) focus.focus({ preventScroll: true });
}

// Enter sends, Shift+Enter starts a new line.
export const sendOnEnter = (field, send) => field.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
});

export const remember = (key, value) => {
  try { return value === undefined ? localStorage.getItem('office.' + key) : localStorage.setItem('office.' + key, value); } catch { return null; }
};

// Two or more tabs with arrow keys. `pick` is told which one the user chose.
export function tabs(names, pick) {
  names.forEach((t, i) => {
    $('tab-' + t).onclick = () => pick(t);
    $('tab-' + t).onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: names.length - 1, ArrowUp: names.length - 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const to = names[(i + step) % names.length];
      pick(to);
      $('tab-' + to).focus();
    };
  });
  return (name) => {
    for (const t of names) {
      $(t).hidden = t !== name;
      $('tab-' + t).setAttribute('aria-selected', String(t === name));
      $('tab-' + t).tabIndex = t === name ? 0 : -1;
    }
  };
}

// Replaces the options of a select only when they changed, and keeps the choice if it is still there.
export function fill(select, options) {
  const key = JSON.stringify(options), value = select.value;
  if (select.dataset.options === key) return;
  select.dataset.options = key;
  select.replaceChildren(...options.map(([v, text, off]) => el('option', { value: v, disabled: !!off }, text)));
  if (options.some(([v]) => v === value)) select.value = value;
}

export const lastPart = (path) => path.split('/').filter(Boolean).at(-1) ?? path;

// A text box that is as tall as its text, between its CSS min-height and max-height.
export function grow(field) {
  const fit = () => { field.style.height = 'auto'; field.style.height = field.scrollHeight + field.offsetHeight - field.clientHeight + 'px'; };
  field.addEventListener('input', fit);
  return fit;
}
// Command+Enter (or Control+Enter) runs the main action of a form with a big text box.
export const sendOnCommandEnter = (node, send) => node.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); send(); }
});
export const isMac = /Mac|iP/.test(navigator.platform);
export const SEND_KEYS = isMac ? 'Command+Enter' : 'Control+Enter';

// A row of buttons of which one is on. draw(value, options) with options [{ id, label, off: why it cannot be picked }].
export function choices(label, options, pick) {
  const node = el('div', { className: 'switch', role: 'group', 'aria-label': label });
  return {
    node,
    draw(value, now = options) {
      sync(node, now, (o) => o.id, (o) => el('button', { type: 'button', onclick: () => pick(o.id) }), (b, o) => { setText(b, o.label); b.setAttribute('aria-pressed', String(o.id === value)); b.disabled = !!o.off; b.title = o.off || ''; });
    },
  };
}
export const button = (text, onclick, className = '') => el('button', { type: 'button', className, onclick }, text);

// A dialog that also closes with a click on the area around it.
export function modal(id) {
  const box = $(id);
  box.addEventListener('mousedown', (e) => { if (e.target === box) box.close(); });
  return box;
}

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }), day = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }), full = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export function when(time, now = Date.now()) {
  const t = new Date(time), n = new Date(now), days = Math.round((new Date(n).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  if (now - t < 60_000) return 'Just now';
  if (!days) return clock.format(t);
  if (days === 1) return `Yesterday, ${clock.format(t)}`;
  return days < 200 ? day.format(t) : full.format(t);
}

// Every web address an agent or program wrote can be clicked, wherever it is shown. Not inside something that is clicked as a whole.
const KEEP = 'a, button, summary, label, select, textarea, [role=tab], .xterm, script, style, svg, title';
function link(node) {
  if (node.nodeType !== 3) return void [...node.childNodes].forEach(link);
  if (!node.parentElement || node.parentElement.closest(KEEP)) return;
  const parts = links(node.data);
  if (parts.some((p) => p.kind === 'link')) node.replaceWith(...parts.map((p) => (p.kind === 'link' ? el('a', { href: p.href, target: '_blank', rel: 'noreferrer' }, p.text) : p.text)));
}
if (globalThis.MutationObserver) new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach(link))).observe(document.body, { childList: true, subtree: true });
