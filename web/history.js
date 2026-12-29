import { $, button, el, fill, lastPart, setText, sync, when } from './dom.js';
import { badge } from './theme.js';

// Every chat on this Mac, from every tool, newest first. The server reads them from the tools' own files.
export function createHistory(app) {
  const list = $('past'), find = $('past-find'), provider = $('past-provider'), folder = $('past-folder'), note = $('past-note'), more = $('past-more');
  const folders = new Map();
  let items = null, before = null, asked = 0, typing = null, error = '', told = '';

  async function load(next = false) {
    told = '';
    const mine = ++asked, q = new URLSearchParams();
    for (const [k, v] of [['q', find.value.trim()], ['provider', provider.value], ['folder', folder.value], ['before', next && before]]) if (v) q.set(k, v);
    if (!items) setText(note, 'Reading your chats');
    try {
      const page = await app.api.call('GET', `/history?${q}`);
      if (mine !== asked) return; // the user typed on
      items = next ? [...items, ...page.items] : page.items;
      before = page.before; error = '';
    } catch (e) { if (mine !== asked) return; error = e.message; }
    for (const x of items ?? []) if (x.folder) folders.set(x.folder, x.project || lastPart(x.folder));
    draw();
  }
  find.oninput = () => { clearTimeout(typing); typing = setTimeout(load, 200); };
  provider.onchange = folder.onchange = () => load();
  more.onclick = () => load(true);
  list.parentNode.addEventListener('scroll', (e) => { const n = e.currentTarget; if (before && !more.hidden && n.scrollHeight - n.scrollTop - n.clientHeight < 300) { more.hidden = true; load(true); } }, { passive: true });

  async function bring(x, task) {
    told = '';
    setText(note, `Bringing back ${x.name}`);
    try {
      await app.api.call('POST', `/history/${encodeURIComponent(x.id)}/activate`, {});
      items = items.filter((i) => i !== x);
      error = '';
      draw();
      if (task) return app.goWhenHere(x.id);
      told = `${x.name} is in the break room, ready for a task.`;
      draw();
      (list.querySelector('button') ?? find).focus();
    } catch (e) { error = e.message; draw(); }
  }

  function draw() {
    const { providers } = app.state;
    fill(provider, [['', 'Any provider'], ...providers.map((p) => [p.id, p.label])]);
    fill(folder, [['', 'Any folder'], ...[...folders].sort((a, b) => a[1].localeCompare(b[1])).map(([path, name]) => [path, name])]);
    const known = (items ?? []).filter((x) => !app.agent(x.id));
    setText(note, error || told || (!items ? 'Reading your chats' : known.length ? '' : find.value || provider.value || folder.value ? 'No chats match. Clear the search or the filters.' : 'No chats yet. Everything you do with an agent shows up here.'));
    note.className = error ? 'failed' : 'hint';
    more.hidden = !before;
    sync(list, known, (x) => x.id, () => el('li', {}, el('div', { className: 'who' }, el('b'), el('span')), el('canvas'), el('div', { className: 'acts' }, button('', null), button('Give it a task', null, 'quiet'))), (n, x) => {
      const [who, icon, acts] = n.children, [back, task] = acts.children;
      setText(who.firstChild, x.name || 'Chat without a title'); who.firstChild.title = x.name;
      setText(who.lastChild, [x.removed && 'Removed', x.project, x.label, when(x.updatedAt)].filter(Boolean).join(', '));
      n.classList.toggle('removed', !!x.removed);
      if (app.theme) badge(icon, app.theme, x.harness); icon.title = `via ${x.via}`;
      setText(back, 'Bring back'); back.setAttribute('aria-label', `Bring back ${x.name}`); task.setAttribute('aria-label', `Give ${x.name} a task`);
      back.onclick = () => bring(x); task.onclick = () => bring(x, true);
    });
  }
  return { load: () => { items ??= null; load(); }, draw: () => { if (items || error) draw(); } };
}
