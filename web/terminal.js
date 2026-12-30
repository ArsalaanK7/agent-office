// What the Mac app's web view shows: every open terminal as a tab, on one line to the server. The address (#id) says which
// terminal is in front, and the app puts its colours on the page.
import { Terminal } from './vendor/xterm.js';

const $ = (id) => document.getElementById(id);

// Strings become text nodes, so agent text can never turn into HTML.
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.flat().filter((k) => k != null && k !== false));
  return n;
}

const setText = (n, text) => { if (n.textContent !== text) n.textContent = text; };

// Matches the children of `box` to `items` by key, reusing nodes so focus, scroll and animation survive updates.
function sync(box, items, key, make, update) {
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

const remember = (key, value) => {
  try { return value === undefined ? localStorage.getItem('office.' + key) : localStorage.setItem('office.' + key, value); } catch { return null; }
};

async function call(method, path, body) {
  let r;
  try {
    r = await fetch('/api' + path, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch {
    throw new Error('Agent Office is not answering. Check that it is still running, then try again.');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `That did not work (error ${r.status}). Try again.`), { status: r.status });
  return data;
}

// A web address: with http(s), or plainly one without it.
const REST = '[^\\s<>()"\'`]*[^\\s<>()"\'`.,;:!?]';
const ADDRESS = `https?:\\/\\/${REST}|(?<![\\w.@/:-])(?:(?:localhost|127\\.0\\.0\\.1|\\[::1\\]):\\d{1,5}(?!\\w)|www\\.[\\w-]+(?:\\.[\\w-]+)+(?::\\d+)?)(?:[/?#](?:${REST})?)?`;
const href = (a) => (/^https?:/.test(a) ? a : `${a.startsWith('www.') ? 'https' : 'http'}://${a}`);
function links(text) {
  const out = [];
  let from = 0;
  for (const m of String(text).matchAll(new RegExp(ADDRESS, 'g'))) {
    if (m.index > from) out.push({ kind: 'text', text: text.slice(from, m.index) });
    out.push({ kind: 'link', text: m[0], href: href(m[0]) });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ kind: 'text', text: text.slice(from) });
  return out;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const all = new Map(); // id -> { id, title, ended, term, box, text: typed and not sent yet, size, sent, sending, replaying }
let now = null, theme = {}, sure = '', reads = remember('terminal-reader') === 'on';

const dressed = document.documentElement;
function dress() {
  const css = getComputedStyle(dressed), c = (name) => css.getPropertyValue(name).trim();
  theme = { background: c('--bg'), foreground: c('--ink'), cursor: c('--accent'), cursorAccent: c('--bg'), selectionBackground: c('--accent'), selectionForeground: c('--accentInk') };
  for (const t of all.values()) t.term.options.theme = theme;
}
dress();
new MutationObserver(dress).observe(dressed, { attributes: true, attributeFilter: ['style'] });

const say = (words = '') => setText($('note'), words);

// One request at a time per terminal, so that nothing typed arrives out of order.
async function pump(t) {
  if (t.sending) return;
  t.sending = true;
  while (t.text || t.size !== t.sent) {
    const { text, size } = t;
    try {
      if (size !== t.sent) { t.sent = size; const [cols, rows] = size.split(' ').map(Number); await call('POST', `/terminals/${t.id}/size`, { cols, rows }); }
      if (text) { t.text = t.text.slice(text.length); await call('POST', `/terminals/${t.id}/input`, { text }); }
    } catch (e) { say(e.message); }
  }
  t.sending = false;
}

function make({ id }) {
  const term = new Terminal({ theme, fontFamily: 'Menlo, monospace', fontSize: 14, scrollback: 5000, minimumContrastRatio: 4.5, cursorBlink: !calm, screenReaderMode: reads });
  const t = { id, term, box: el('div', { hidden: true }), text: '', size: '', sent: '' };
  term.onData((text) => {
    if (t.ended) { if (text === '\r') close(t); return; }
    if (t.replaying) return; // answers to questions a program asked long ago
    t.text += text;
    pump(t);
  });
  term.attachCustomKeyEventHandler((e) => {
    if (e.key !== 'Escape' || !e.shiftKey) return true;
    if (e.type === 'keydown') { e.preventDefault(); $('tabs').querySelector('[aria-selected=true]')?.focus(); }
    return false;
  });
  // Addresses that a program printed. A long one can run on over several lines.
  term.registerLinkProvider({ provideLinks(y, done) {
    const b = term.buffer.active, cols = term.cols;
    let top = y - 1, text = '';
    while (top > 0 && b.getLine(top)?.isWrapped) top--;
    for (let i = top; i === top || b.getLine(i)?.isWrapped; i++) text += (b.getLine(i)?.translateToString() ?? '').padEnd(cols); // shortcut: wide characters before an address shift it, count cells when that bothers someone
    const at = (i) => ({ x: (i % cols) + 1, y: top + 1 + Math.floor(i / cols) });
    let from = 0;
    done(links(text).flatMap((p) => {
      const i = from;
      from += p.text.length;
      return p.kind === 'link' ? [{ text: p.text, range: { start: at(i), end: at(from - 1) }, activate: () => { const w = window.open(); if (w) { try { w.opener = null; } catch { /* the app's own window has none */ } w.location.href = p.href; } } }] : [];
    }));
  } });
  $('screens').append(t.box);
  return t;
}

function fit() {
  const cell = now?.term.dimensions?.css.cell, { clientWidth: w, clientHeight: h } = now?.box ?? {};
  if (!cell?.width || !w || !h) return; // out of sight
  const cols = Math.max(2, Math.floor((w - 10 - 14) / cell.width)), rows = Math.max(1, Math.floor((h - 6) / cell.height)); // the padding and the scroll bar
  now.term.resize(cols, rows);
  now.size = `${cols} ${rows}`;
  if (!now.ended) pump(now);
}
new ResizeObserver(fit).observe($('screens'));

function show(t, focus = true) {
  now = t;
  sure = '';
  say();
  history.replaceState(null, '', `#${t.id}`);
  draw();
  if (!t.term.element) t.term.open(t.box);
  t.term.textarea.setAttribute('aria-label', `Terminal ${t.title}`);
  fit();
  if (focus) t.term.focus();
}
function draw() {
  for (const t of all.values()) t.box.hidden = t !== now;
  sync($('tabs'), [...all.values()], (t) => t.id, (t) => el('button', { type: 'button', role: 'tab', onclick: () => show(t), onkeydown: walk }), (n, t) => {
    setText(n, t.ended ? `${t.title} (ended)` : t.title);
    n.setAttribute('aria-selected', String(t === now));
    n.tabIndex = t === now ? 0 : -1;
  });
  $('close').hidden = $('reader').hidden = $('leave').hidden = !now;
  $('reader').setAttribute('aria-pressed', String(reads));
}
function walk(e) {
  const list = [...all.values()], step = { ArrowRight: 1, ArrowLeft: list.length - 1 }[e.key];
  if (!step) return;
  show(list[(list.indexOf(now) + step) % list.length], false);
  $('tabs').querySelector('[aria-selected=true]').focus();
}
async function close(t) {
  try {
    const { busy } = await call('POST', `/terminals/${t.id}/close`, { sure: sure === t.id });
    if (busy) { sure = t.id; say('Something is still running in it. Press "Close terminal" again to stop it.'); }
  } catch (e) { say(e.message); }
}
$('close').onclick = () => close(now);
$('reader').onclick = () => {
  reads = !reads;
  remember('terminal-reader', reads ? 'on' : 'off');
  for (const t of all.values()) t.term.options.screenReaderMode = reads;
  draw();
};

// What the server says is open, and which one the address asks for.
function list(items) {
  const here = new Set(items.map((i) => i.id)), had = now;
  for (const t of [...all.values()]) if (!here.has(t.id)) { t.term.dispose(); t.box.remove(); all.delete(t.id); if (now === t) now = null; }
  for (const i of items) {
    const t = all.get(i.id) ?? make(i), over = i.ended && !t.ended;
    all.set(i.id, Object.assign(t, i));
    if (over) t.term.write('\r\n\r\nIt has ended. Press Return to close this tab.\r\n');
  }
  const want = all.get(location.hash.slice(1));
  if (want && want !== now) show(want);
  else if (!now && all.size) show([...all.values()].at(-1), !!had);
  else draw();
  if (!all.size) say('No terminal is open here.');
}
function listen() {
  const es = new EventSource('/api/terminals/events'), on = (event, fn) => es.addEventListener(event, (e) => fn(JSON.parse(e.data)));
  es.onopen = () => say();
  on('list', list);
  on('out', ({ id, text }) => all.get(id)?.term.write(text));
  on('seen', ({ id, text }) => {
    const t = all.get(id);
    if (!t) return;
    t.replaying = true;
    t.term.reset();
    t.term.write(text, () => { t.replaying = false; });
    if (t.ended) t.term.write('\r\n\r\nIt has ended. Press Return to close this tab.\r\n');
  });
  es.onerror = () => {
    say('Lost the connection to Agent Office. Trying again.');
    if (es.readyState === EventSource.CLOSED) setTimeout(listen, 3000);
  };
}
// For the Mac app: what is selected in front, or else the last lines that say something.
window.officeWords = () => {
  if (!now) return '';
  const picked = now.term.getSelection(), b = now.term.buffer.active, out = [];
  if (picked.trim()) return picked;
  for (let i = 0; i < b.length; i++) { const l = b.getLine(i), text = l?.translateToString(true) ?? ''; if (l?.isWrapped && out.length) out[out.length - 1] += text; else out.push(text); }
  return out.join('\n').trimEnd().split('\n').slice(-60).join('\n').trim();
};
addEventListener('hashchange', () => { const t = all.get(location.hash.slice(1)); if (t) show(t); });
addEventListener('focus', () => { if (document.activeElement === document.body) now?.term.focus(); });
// Escape in the terminal belongs to its program. Next to it, it means what it means everywhere in the office.
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.shiftKey || e.target.closest?.('#screens')) return;
  e.preventDefault();
  window.webkit?.messageHandlers.office?.postMessage('back');
});
draw();
listen();
