import { $, button, el, fill, modal, setText, sync } from './dom.js';
import { STATUS, statusOf, asks, isBusy, plural, roll, runs, titleOf, waits } from './logic.js';
import { asIcon, mark, paint } from './theme.js';
import { clean, roundsOf } from './review.js';

const TRASH = ['claude', 'copilot']; // their chats are files, so they can be put back; the other tools delete for good
// The legend of the status icons: each sample is the real sprite of the theme, so it always matches the art.
const LEGEND = [
  ['working', 'The mark with a ring running round it.'], ['thinking', 'A cloud.'], ['question', 'A question mark.'], ['input', 'A prompt.'],
  ['alert', 'An exclamation mark.'], ['done', 'A tick.'], ['idle', 'Zs: asleep at its desk.'], ['error', 'A cross.'],
];
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

// The Agents page: everyone by provider and folder, who needs the user on top, and the ways to give a task, rename and remove.
export function createAgents(app) {
  let picking = false, removing = [], opened = null;
  const picked = new Set();

  // ---- the list
  $('find').oninput = $('by-provider').onchange = $('by-harness').onchange = () => draw();
  $('pick-some').onclick = () => { picking = !picking; picked.clear(); draw(); };
  $('review-new').onclick = () => app.reviews.open();

  const face = () => el('span', { className: 'face' }, el('span', { className: 'sprite' }));
  function row(a, kind) {
    if (kind === 'review') return el('div', { className: 'line review' }, el('button', { type: 'button', className: 'row', onclick: () => app.reviews.show(a.id) }, el('span', { className: 'who' }, el('b'), el('span', {}, el('i'), el('span')))));
    const main = el('button', { type: 'button', className: 'row', onclick: () => (picking && kind === 'boss' ? toggle(a.id) : app.go(a.id)) },
      el('span', { className: 'box', 'aria-hidden': 'true' }), face(), el('span', { className: 'who' }, el('b'), el('span', {}, el('i'), el('span'))), el('canvas'));
    if (kind !== 'boss') return el('div', { className: 'line ' + kind }, main);
    return el('div', { className: 'line boss' }, main,
      el('button', { type: 'button', className: 'dots icon', onclick: () => { opened = opened === a.id ? null : a.id; draw(); } }),
      el('div', { className: 'acts' }, button('Give it a task', () => app.go(a.id)), button('Open chat', () => app.chat.open(a.id)), button('Rename', () => { app.go(a.id, true); app.popup.rename(); }), button('Remove', () => ask([a.id]))));
  }
  const toggle = (id) => { picked.has(id) ? picked.delete(id) : picked.add(id); draw(); };

  function patch(line, a, kind) {
    if (kind === 'review') {
      const [title, more] = line.firstChild.firstChild.children;
      setText(title, app.reviews.title(a)); setText(more.firstChild, roundsOf(a)); more.firstChild.className = a.status === 'paused' ? 'hot' : ''; setText(more.lastChild, app.reviews.say(a));
      return;
    }
    const main = line.firstChild, [, pic, who, icon] = main.children, [state, says] = who.lastChild.children, t = app.theme, boss = app.agent(a.parentId);
    const resting = a.place === 'break', pose = resting ? 'rest' : boss ? 'helper' : 'boss';
    paint(pic, t, { provider: a.provider, kind: pose, look: app.look(a.id), status: resting ? 'idle' : a.status, world: app.world, scale: 1, icon: asIcon(t, app.state.settings, a.provider), mcp: !!a.mcp });
    pic.style.width = Math.max(t.workers.boss.w, t.workers.rest.w) + 'px';
    setText(who.firstChild, titleOf(a));
    who.classList.toggle('unread', app.unread(a));
    who.classList.toggle('pinned', !!a.pinned);
    setText(state, statusOf(a));
    state.className = waits(a) ? 'hot' : '';
    setText(says, [kind === 'pin' && a.project, boss && a.provider !== boss.provider && a.label, a.ask?.text || clean(a.line)].filter(Boolean).join(', '));
    main.title = `${titleOf(a)}, ${runs(a)}`;
    mark(icon, t, a.provider, 2);
    const choosing = picking && kind === 'boss';
    if (choosing) { main.setAttribute('role', 'checkbox'); main.setAttribute('aria-checked', String(picked.has(a.id))); main.removeAttribute('aria-pressed'); }
    else { main.removeAttribute('role'); main.removeAttribute('aria-checked'); main.setAttribute('aria-pressed', String(app.selected === a.id)); }
    main.firstChild.hidden = !choosing;
    if (kind !== 'boss') return;
    const [, dots, acts] = line.children, [task, , rename] = acts.children, on = opened === a.id, free = !isBusy(a) && !asks(a);
    dots.hidden = picking;
    dots.title = 'More'; dots.setAttribute('aria-label', `More for ${titleOf(a)}`); dots.setAttribute('aria-expanded', String(on));
    acts.hidden = picking || (!on && !resting);
    for (const b of acts.children) b.hidden = b === task ? !free : !on || (b === rename && !a.can?.rename);
  }

  function drawLegend() {
    const list = $('legend-list');
    if (list.childElementCount || !app.theme) return;
    for (const [status, says] of LEGEND) {
      const face = el('span', { className: 'face' }, el('span', { className: 'sprite' }));
      paint(face, app.theme, { provider: 'other', kind: 'boss', status, scale: 2, icon: true });
      list.append(el('li', {}, face, el('span', {}, el('b', {}, STATUS[status]), ' ', says)));
    }
  }

  function draw() {
    drawLegend();
    const { agents, providers, harnesses } = app.state, { seats } = app;
    const known = (a) => (providers.some((p) => p.id === a.provider) ? a.provider : 'other');
    // Only what is in use gets a filter or a heading, and one of a kind gets neither.
    const filter = (id, all, key, from) => {
      const used = from.filter((x) => agents.some((a) => key(a) === x.id));
      fill($(id), [['', all], ...used.map((x) => [x.id, x.label])]);
      $(id).hidden = used.length < 2;
      return used.length < 2 ? '' : $(id).value;
    };
    const provider = filter('by-provider', 'Any provider', known, providers), harness = filter('by-harness', 'Any tool', (a) => a.harness, harnesses);
    const q = $('find').value.trim().toLowerCase();
    const match = (a) => (!provider || known(a) === provider) && (!harness || a.harness === harness) && (!q || [a.label, a.via, a.project, a.name, a.role, a.line, statusOf(a), a.modelLabel, a.git?.branch].some((t) => t?.toLowerCase().includes(q)));

    // Who needs you is pinned at the top and still in their own place below, so the list never reshuffles.
    const all = roll(seats).map(app.agent), pinned = picking ? [] : all.filter((a) => waits(a) && match(a));
    const kids = (a) => all.filter((k) => k.parentId === a.id && match(k)), bosses = all.filter((a) => !app.agent(a.parentId));
    const groups = pinned.length ? [{ id: ' need', label: 'Needs you', folders: [{ id: '', name: '', rows: pinned.map((a) => ({ a, kids: [] })) }] }] : [];
    const here = [...new Set([...app.order, 'other'])].filter((p) => bosses.some((a) => known(a) === p));
    for (const p of here) {
      const rows = bosses.filter((a) => known(a) === p).map((a) => ({ a, kids: kids(a) })).filter((r) => match(r.a) || r.kids.length), names = [...new Set(rows.map((r) => r.a.folder ?? ''))];
      if (rows.length) groups.push({ id: p, label: app.provider(p)?.label ?? 'Other', folders: names.map((f) => { const mine = rows.filter((r) => (r.a.folder ?? '') === f); return { id: f, name: mine[0].a.project, rows: mine }; }) });
    }
    for (const id of picked) if (!app.agent(id)) picked.delete(id);

    const shown = agents.filter(match).length;
    setText($('count'), !agents.length ? 'Nobody is here yet.' : !shown ? 'No agents match. Clear the search or the filters.' : picking ? 'Pick who to remove.' : shown === agents.length ? plural(shown, 'agent') : `${shown} of ${plural(agents.length, 'agent')}`);
    $('pick-some').hidden = !bosses.length;
    setText($('pick-some'), picking ? 'Cancel' : 'Select');
    $('review-new').hidden = picking || !app.reviews.any();
    $('pick-bar').hidden = !picking;
    setText($('pick-remove'), picked.size ? `Remove ${plural(picked.size, 'agent')}` : 'Remove');
    $('pick-remove').disabled = !picked.size;

    const reviews = picking || q ? [] : app.reviews.list();
    if (reviews.length) groups.splice(pinned.length ? 1 : 0, 0, { id: ' reviews', label: 'Reviews', folders: [{ id: '', name: '', rows: reviews.map((r) => ({ a: r, kids: [] })) }] });

    sync($('list'), groups, (g) => g.id, () => el('li', {}, el('h3'), el('ul')), (li, g) => {
      const kind = { ' need': 'pin', ' reviews': 'review' }[g.id] ?? 'boss';
      setText(li.firstChild, g.label);
      li.style.setProperty('--group', app.theme.provider[g.id]?.main ?? 'var(--accent)');
      sync(li.lastChild, g.folders, (f) => f.id, () => el('li', {}, el('h4'), el('ul')), (fi, f) => {
        setText(fi.firstChild, f.name); fi.firstChild.hidden = !f.name;
        sync(fi.lastChild, f.rows, (r) => r.a.id, (r) => el('li', {}, row(r.a, kind), el('ul', { className: 'crew' })), (n, r) => {
          patch(n.firstChild, r.a, kind);
          sync(n.lastChild, r.kids, (a) => a.id, (a) => el('li', {}, row(a, 'helper')), (k, a) => patch(k.firstChild, a, 'helper'));
        });
      });
    });
  }

  // ---- removing
  const box = modal('remove'), chat = $('remove-chat');
  $('pick-remove').onclick = () => ask([...picked]);
  function ask(ids) {
    removing = ids.map(app.agent).filter(Boolean);
    if (!removing.length) return;
    chat.checked = false;
    setText($('remove-title'), removing.length === 1 ? `Remove ${titleOf(removing[0])}?` : `Remove ${removing.length} agents?`);
    setText($('remove-names'), removing.length === 1 ? '' : list(removing.map(titleOf)) + '.');
    setText($('remove-status'), '');
    $('remove-no').textContent = 'Cancel';
    $('remove-yes').hidden = chat.parentNode.hidden = $('remove-what').hidden = false;
    explain();
    box.showModal();
    $('remove-no').focus();
  }
  function explain() {
    const one = removing.length === 1, it = one ? 'It' : 'They', label = (a) => app.harness(a.harness)?.label ?? a.label, names = (from) => list([...new Set(from.map(label))]);
    const kept = removing.filter((a) => TRASH.includes(a.harness)), lost = removing.filter((a) => !TRASH.includes(a.harness)), chats = one ? 'Its chat' : 'Chats';
    const stops = removing.filter((a) => a.owned && isBusy(a)).length, crew = app.state.agents.filter((a) => removing.some((m) => m.id === a.parentId)).length;
    setText($('remove-what'), [
      stops ? (one ? 'It is busy: it stops and leaves this app.' : `${plural(stops, 'busy one stops', 'busy ones stop')}, and they all leave this app.`) : `${it} ${one ? 'leaves' : 'leave'} this app.`,
      crew && `${plural(crew, 'employee leaves', 'employees leave')} too.`,
      ...(chat.checked ? [kept.length && `${chats} in ${names(kept)} ${one ? 'goes' : 'go'} to the Trash.`, lost.length && `${chats} in ${names(lost)} ${one ? 'is' : 'are'} deleted for good. This cannot be undone.`]
        : [`${one ? 'Its chat stays' : 'Their chats stay'} in ${names(removing)}, and you find ${one ? 'it' : 'them'} in History.`]),
    ].filter(Boolean).join(' '));
    setText($('remove-yes'), chat.checked ? `Remove and delete ${one ? 'chat' : 'chats'}` : 'Remove');
    $('remove-yes').className = chat.checked ? 'bad' : 'go';
  }
  chat.onchange = explain;
  $('remove-yes').onclick = async () => {
    if ($('remove-yes').getAttribute('aria-disabled') === 'true') return;
    $('remove-yes').setAttribute('aria-disabled', 'true');
    setText($('remove-status'), 'Removing');
    $('remove-status').className = 'hint';
    const order = roll(app.seats).filter((id) => !app.agent(app.agent(id).parentId)), failed = [], done = [], notes = [];
    for (const a of removing) {
      try { const r = await app.api.call('POST', `/agents/${encodeURIComponent(a.id)}/remove`, { deleteChat: chat.checked }); done.push(a.id); if (r?.note) notes.push(r.note); } catch (e) { failed.push(`${titleOf(a)}: ${e.message}`); }
    }
    $('remove-yes').removeAttribute('aria-disabled');
    if (done.includes(app.selected)) { app.chat.close(); app.close(); }
    for (const id of done) picked.delete(id);
    if (failed.length) { // say what stayed and why, and leave only a way out
      setText($('remove-status'), failed.join('\n'));
      $('remove-status').className = 'failed';
      $('remove-yes').hidden = chat.parentNode.hidden = $('remove-what').hidden = true;
      setText($('remove-no'), 'Close');
      $('remove-no').focus();
    } else box.close();
    if (!failed.length) picking = false;
    setText($('list-note'), [...new Set(notes)].join(' '));
    draw();
    // The next one in the list, else the one before it, else the search box.
    const at = order.indexOf(removing[0].id), next = [...order.slice(at + 1), ...order.slice(0, at).reverse()].find((id) => !done.includes(id));
    if (!failed.length) (next && [...$('list').querySelectorAll('.boss .row')].find((n) => n.closest('li').dataset.key === next) || $('find')).focus();
  };
  $('remove-no').onclick = () => box.close();

  return { draw, remove: (id) => ask([id]) };
}
