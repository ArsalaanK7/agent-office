import { $, el, setText, sync, tabs, when } from './dom.js';
import { STATUS, isBusy, plural, titleOf, usedText, waits } from './logic.js';
import { asIcon, badge, paint } from './theme.js';
import { prose } from './talk.js';
import { createChanges } from './changes.js';

// Puts a freshly read last page behind what was read before, without a gap or anything twice.
export function join(old, page) {
  const first = page.items[0]?.id, at = old ? old.items.findIndex((i) => i.id === first) : -1;
  return at < 0 ? { items: page.items, before: page.before } : { items: [...old.items.slice(0, at), ...page.items], before: old.before };
}
// Tool steps that follow each other become one line that opens. -> [{ id, who, at, items }]
export function turns(items) {
  const out = [];
  for (const i of items) {
    if (i.who === 'tool' && out.at(-1)?.who === 'tool') out.at(-1).items.push(i);
    else out.push({ id: i.id, who: i.who, at: i.at, items: [i] });
  }
  return out;
}

// The whole conversation of one agent, with everything one can do to it, over the scene.
export function createChat(app) {
  const page = $('chat'), log = $('log'), list = $('log-items'), top = $('log-top'), newer = $('newer'), { talk } = app;
  const kept = new Map(); // agent id -> { items, before, end: was at the end, y, error }: what was read, and where the user was
  let agent = null, tab = 'said', loading = false, stale = '', older = false;

  const face = el('span', { className: 'face' }, el('span', { className: 'sprite' })), name = talk.nameplate(), icon = el('canvas'), via = el('span'), where = el('span'), chip = el('span', { className: 'chip' });
  const mode = talk.permission(), opener = talk.opener(), review = $('chat-review');
  $('chat-head').append(el('button', { type: 'button', className: 'back', title: 'Back to the office (Escape)', onclick: () => close() }, 'Back'), face, el('div', {}, name.node, el('p', { className: 'via' }, icon, via, where)), chip);
  $('chat-tools').append(mode.node, opener.node);
  const act = talk.view($('chat-act'), { chat: true, resized: () => { if (kept.get(agent?.id)?.end) toEnd(); } });
  const changes = createChanges(app, $('changes'));
  const turn = (t) => { tab = t; showTab(t); update(); if (t === 'said') restore(); };
  const showTab = tabs(['said', 'changes'], turn);

  // ---- reading
  const state = () => kept.get(agent.id) ?? kept.set(agent.id, { items: null, before: null, end: true, y: 0, error: '' }).get(agent.id);
  const toEnd = () => { log.scrollTop = log.scrollHeight; };
  const restore = () => { const s = state(); if (s.end) toEnd(); else log.scrollTop = s.y; };
  log.addEventListener('scroll', () => {
    if (!agent || log.hidden || !log.clientHeight) return;
    const s = state();
    s.y = log.scrollTop;
    s.end = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    if (s.end) newer.hidden = true;
    if (log.scrollTop < 600) loadOlder();
  }, { passive: true });
  newer.onclick = () => { state().end = true; newer.hidden = true; toEnd(); };
  new ResizeObserver(() => { if (agent && log.clientHeight && state().end) toEnd(); }).observe(log);

  const read = (id, before) => app.api.call('GET', `/agents/${encodeURIComponent(id)}/log${before ? `?before=${encodeURIComponent(before)}` : ''}`);
  async function load() {
    if (loading) return;
    loading = true;
    const { id } = agent, seen = agent.updatedAt;
    try { const p = await read(id), old = kept.get(id); kept.set(id, { ...old, error: '', ...join(old?.items && old, p) }); } catch (e) { kept.get(id).error = e.message; }
    loading = false;
    if (agent?.id !== id) { if (agent) load(); return; }
    stale = `${id} ${seen}`;
    draw();
  }
  async function loadOlder() {
    const s = state(), { id } = agent;
    if (older || !s.before) return;
    older = true;
    setText(top, 'Loading what was said before');
    try {
      const p = await read(id, s.before), now = kept.get(id);
      now.items = [...p.items, ...now.items]; now.before = p.before;
    } catch (e) { setText(top, e.message); older = false; return; }
    older = false;
    if (agent?.id !== id) return;
    const from = log.scrollHeight - log.scrollTop;
    draw();
    log.scrollTop = log.scrollHeight - from; // what the user reads stays where it is
  }

  function step(n, i) {
    const [head, body] = n.children;
    setText(head, i.text);
    n.classList.toggle('plain', !i.detail);
    setText(body, i.detail ?? '');
  }
  const makeStep = () => el('details', { className: 'step', onclick: (e) => { if (e.currentTarget.classList.contains('plain')) e.preventDefault(); } }, el('summary'), el('pre', { tabIndex: 0 }));
  function make(t) {
    if (t.who !== 'tool') return el('article', { className: 'turn ' + t.who }, el('header', {}, el('b'), el('time')), el('div', { className: 'prose' }));
    return el('details', { className: 'turn tool' }, el('summary', {}, el('b'), el('span')), el('div'));
  }
  function patch(n, t, before) {
    if (t.who !== 'tool') {
      const [who, at] = n.firstChild.children;
      n.firstChild.hidden = before === t.who;
      setText(who, t.who === 'you' ? 'You' : titleOf(agent));
      setText(at, t.at ? when(t.at) : '');
      return prose(n.lastChild, t.items[0].text);
    }
    const [count, last] = n.firstChild.children;
    setText(count, plural(t.items.length, 'step'));
    setText(last, t.items.at(-1).text.split('\n')[0]);
    sync(n.lastChild, t.items, (i) => i.id, makeStep, step);
  }
  function draw() {
    if (!agent || tab !== 'said') return;
    const s = state(), had = list.childElementCount, height = log.scrollHeight;
    setText(top, s.error || (!s.items ? 'Loading' : !s.items.length ? 'Nothing has been said yet.' : s.before ? '' : 'This is where the chat begins.'));
    top.className = s.error ? 'failed' : 'hint';
    if (list.dataset.of !== agent.id) { list.replaceChildren(); list.dataset.of = agent.id; }
    let before = '';
    sync(list, turns(s.items ?? []), (t) => t.id, make, (n, t) => { patch(n, t, before); before = t.who === 'tool' ? before : t.who; });
    if (s.end) toEnd();
    else if (had && log.scrollHeight > height + 4) newer.hidden = false;
    if (s.before && log.scrollHeight <= log.clientHeight + 600) loadOlder();
  }

  // ---- the page
  function update() {
    if (!agent) return;
    const a = agent = talk.current(agent), t = app.theme, scale = Math.max(1, Math.round(60 / t.workers.boss.h));
    paint(face, t, { provider: a.provider, kind: a.parentId ? 'helper' : 'boss', look: app.look(a.id), status: a.status, world: app.world, scale, icon: asIcon(t, app.state.settings, a.provider) });
    name.draw(a);
    badge(icon, t, a.harness);
    setText(via, `${a.modelLabel || a.label}, via ${a.via}`);
    setText(where, [a.project, a.git && `on ${a.git.branch}`, usedText(a.used)].filter(Boolean).join(', '));
    where.title = a.folder ?? '';
    setText(chip, a.gone ? 'Gone' : STATUS[a.status] ?? a.status);
    chip.classList.toggle('hot', waits(a));
    mode.draw(a);
    opener.draw(a);
    $('tab-changes').hidden = !a.git;
    setText($('tab-changes'), a.git?.changed ? `Changes (${a.git.changed})` : 'Changes');
    if (tab === 'changes') return a.git ? changes.draw(a) : turn('said');
    act.draw(a);
    app.reviews.card(review, a);
    const busy = isBusy(a);
    $('log-busy').hidden = !busy;
    setText($('log-busy').lastChild, STATUS[a.status]);
    if (stale !== `${a.id} ${a.updatedAt}` && !a.gone) load();
  }
  function open(id, which = 'said') {
    const a = app.agent(id);
    if (!a) return;
    if (agent?.id !== id) { act.draw(null); newer.hidden = true; stale = ''; }
    const fresh = page.hidden;
    agent = a;
    page.hidden = false;
    $('world').inert = true;
    app.selected = id;
    app.popup.close();
    app.panel.stepAside();
    turn(which);
    draw();
    app.render();
    if (!(which === 'said' && act.focus()) && fresh) page.focus({ preventScroll: true });
  }
  function close() {
    if (!agent) return;
    const { id } = agent;
    agent = null;
    act.draw(null);
    page.hidden = true;
    $('world').inert = false;
    app.selected = null;
    app.render();
    app.worldView.node(id)?.focus({ preventScroll: true });
  }
  // The user has just said something: show it, at the end.
  function said(id) {
    if (agent?.id !== id) return;
    state().end = true;
    newer.hidden = true;
    stale = ''; // in case a page is being read right now
    load();
  }
  return { open, close, update, said, get isOpen() { return !!agent; }, get id() { return agent?.id; } };
}
