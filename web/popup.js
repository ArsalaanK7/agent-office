import { $, button, el, setText, sync } from './dom.js';
import { statusOf, contextLines, contextUsed, isBusy, asks, plural, runs, usedText, waits } from './logic.js';
import { place } from './layout.js';
import { asIcon, flag, mark, paint } from './theme.js';
import { framed, prose } from './talk.js';
import { clean } from './review.js';

export function createPopup(app) {
  const box = $('popup'), { talk } = app;
  let agent = null, stopping = false;
  const scrolls = new Map(); // agent id -> how far its pop-up and last response were scrolled, and which response
  const keep = () => { if (agent && !box.hidden) scrolls.set(agent.id, { box: box.scrollTop, last: last.scrollTop, said: last.dataset.text }); };

  const face = el('span', { className: 'face' }, el('span', { className: 'sprite' })), name = talk.nameplate('popup-name'), chip = el('span', { className: 'chip' }), out = el('canvas');
  const icon = el('canvas'), via = el('span'), where = el('p', { className: 'where' }), last = el('div', { className: 'prose', tabIndex: 0 }), says = framed('Last response', last), mine = el('div', { className: 'prose', tabIndex: 0 }), wrote = framed('Last message', mine), body = el('div', { className: 'body' });
  const usage = el('b'), bar = el('meter', { min: 0, max: 100, low: 70, high: 90, optimum: 0, 'aria-hidden': 'true' }), facts = el('ul');
  const context = el('details', { className: 'context' }, el('summary', {}, usage, bar), facts, button('Change the auto-compact window', () => app.settings.open('defaults'), 'quiet'));
  const act = talk.view(body, { resized: () => position() }), review = el('div'), mode = talk.permission(), opener = talk.opener();
  const chat = button('Open chat', () => app.chat.open(agent.id), 'strong'), ask = button('Code review', () => app.reviews.open(agent.id));
  const git = button('', () => app.dev.open({ agent: agent.id, tab: 'git' }));
  const remove = el('button', { type: 'button', className: 'close trash', title: 'Remove', 'aria-label': 'Remove this agent', onclick: () => app.panel.remove(agent.id) }), stop = button('Stop', () => { stopping = true; update(); sure.lastChild.focus(); });
  const rest = button('Send to break room', () => { box.focus({ preventScroll: true }); talk.run(agent.id, '', () => talk.post(agent.id, 'rest'), 'Sent to the break room.'); }, 'quiet');
  // Pins where the agent is now: the desk or the break room.
  const room = (to) => (to === 'break' ? 'break room' : 'desk');
  const pin = button('', () => { box.focus({ preventScroll: true }); const next = agent.pinned ? '' : agent.place; talk.run(agent.id, '', () => talk.post(agent.id, 'pin', { to: next }), next ? `Pinned to the ${room(next)}.` : 'Unpinned.'); }, 'close pin');
  // What is needed now and then, so that the window itself shows only what the agent is doing.
  const more = el('details', { className: 'pin-menu' }, el('summary', { className: 'close dots', title: 'More', 'aria-label': 'More' }), el('div', {}, rest, mode.node));
  const ways = el('details', { className: 'pin-menu up' }, el('summary', {}, 'Open in'), el('div', {}, opener.node));
  for (const menu of [more, ways]) {
    menu.addEventListener('focusout', (e) => { if (!menu.contains(e.relatedTarget)) menu.open = false; });
    menu.addEventListener('click', (e) => { if (e.target.closest('button')) menu.open = false; });
  }
  const sure = el('div', { className: 'pair', role: 'group', 'aria-label': 'Stop this agent?' },
    button('Yes, stop it', () => { stopping = false; talk.run(agent.id, '', () => talk.post(agent.id, 'stop'), 'Stopped.'); }, 'bad'), button('Keep it going', () => { stopping = false; update(); stop.focus(); }));
  const acts = el('div', { className: 'pair' }, chat, ways, git, stop);
  box.append(
    el('header', {}, face, el('div', {}, name.node, el('div', { className: 'state' }, chip, out), el('p', { className: 'via' }, icon, via), where), pin, remove, more, el('button', { type: 'button', className: 'close', 'aria-label': 'Close', onclick: () => app.close() })),
    context, wrote, says, review, body,
    el('footer', {}, acts, ask, sure),
  );

  // What the user last wrote to it, read again when the agent has moved on. A helper is written to by its manager.
  let read = '';
  async function recall(a) {
    const key = `${a.id} ${a.updatedAt}`;
    if (a.parentId || key === read) return;
    read = key;
    try {
      const { text } = await app.api.call('GET', `/agents/${encodeURIComponent(a.id)}/asked`);
      if (read !== key || agent?.id !== a.id) return;
      if (mine.dataset.text !== text) prose(mine, text);
      wrote.hidden = !text;
    } catch { read = ''; } // the next change tries again
  }

  function update() {
    if (!agent) return;
    const a = agent = talk.current(agent), t = app.theme, kind = a.parentId ? 'helper' : 'boss', scale = Math.max(1, Math.round(88 / t.workers[kind].h));
    paint(face, t, { provider: a.provider, kind, look: app.look(a.id), status: a.status, world: app.world, scale, icon: asIcon(t, app.state.settings, a.provider), mcp: !!a.mcp });
    name.draw(a);
    mark(icon, t, a.provider);
    setText(via, runs(a));
    setText(where, [a.project, a.git && `on ${a.git.branch}`].filter(Boolean).join(', '));
    where.title = a.folder ?? '';
    const used = contextUsed(a.used);
    context.hidden = !a.used?.context && !a.used?.tokens;
    bar.hidden = used === null; bar.value = used ?? 0;
    setText(usage, used === null ? 'Usage' : `Context ${used}%`);
    sync(facts, [...contextLines(a.used), usedText({ ...a.used, context: 0 }) && `Used in all: ${usedText({ ...a.used, context: 0 })}`].filter(Boolean), (l) => l.replace(/[\d.,]+[KMB]?/g, ''), () => el('li'), setText);
    // Only a manager at its desk with nothing going on, its employees included.
    const free = (x) => !isBusy(x) && !asks(x);
    pin.hidden = !!a.parentId || a.gone || !['desk', 'break'].includes(a.place);
    pin.classList.toggle('on', !!a.pinned);
    pin.title = a.pinned ? `Pinned to the ${room(a.pinned)}` : `Pin to the ${room(a.place)}`;
    pin.setAttribute('aria-label', pin.title);
    rest.hidden = !!a.parentId || a.gone || !!a.pinned || a.place !== 'desk' || !free(a) || app.state.agents.some((k) => k.parentId === a.id && !free(k));
    setText(chip, a.gone ? 'Gone' : statusOf(a));
    chip.classList.toggle('hot', waits(a));
    flag(out, t, a.limit);
    says.hidden = !a.line;
    const said = clean(a.said || a.line);
    if (last.dataset.text !== said) { prose(last, said); last.scrollTop = 0; }
    recall(a);
    act.draw(a);
    app.reviews.card(review, a);
    chat.hidden = a.gone;
    git.hidden = !a.git?.changed || a.gone;
    setText(git, a.git?.changed ? plural(a.git.changed, 'change') : '');
    mode.draw(a);
    opener.draw(a);
    ways.hidden = opener.node.hidden;
    ask.hidden = stopping || !app.reviews.can(a);
    remove.hidden = !!a.parentId || a.gone;
    if (!a.can?.stop) stopping = false;
    stop.hidden = !a.can?.stop;
    more.hidden = mode.node.hidden && rest.hidden;
    sure.hidden = !stopping;
    acts.hidden = stopping || [...acts.children].every((n) => n.hidden);
    position();
  }

  // Beside its worker, inside the world if it fits, else over the side panel. On a phone it is a sheet below the worker.
  function position() {
    if (!agent) return;
    const bar = $('bar').getBoundingClientRect().bottom, w = innerWidth, h = innerHeight, world = $('world').getBoundingClientRect();
    const sheet = w <= 640, node = app.worldView.node(agent.id), r = node?.getBoundingClientRect();
    box.classList.toggle('sheet', sheet);
    const css = box.style;
    if (sheet) {
      css.left = css.top = css.width = '';
      css.maxHeight = Math.max(280, h - bar - (r?.height ?? 0) - 36) + 'px';
      return;
    }
    const m = 14, area = (x, right) => ({ x: x + m, y: bar + m, w: right - x - 2 * m, h: h - bar - 2 * m });
    const width = Math.min(540, world.width - 2 * m);
    css.width = width + 'px';
    css.maxHeight = h - bar - 2 * m + 'px';
    const at = place(r ? { x: r.x, y: r.y, w: r.width, h: r.height } : { x: world.x, y: bar, w: 0, h: 0 }, { w: width, h: box.offsetHeight }, [area(world.x, world.right), area(0, w)]);
    css.left = at.x + 'px';
    css.top = at.y + 'px';
  }
  new ResizeObserver(position).observe(box);

  return {
    open(id) {
      keep();
      agent = app.agent(id);
      if (!agent) return;
      stopping = false;
      read = ''; wrote.hidden = true;
      context.open = more.open = ways.open = false;
      box.hidden = false;
      document.body.classList.add('talking');
      act.draw(null);
      update();
      const node = app.worldView.node(id);
      node?.scrollIntoView({ block: innerWidth <= 640 ? 'start' : 'nearest' });
      position();
      if (!act.focus()) box.focus({ preventScroll: true });
      const was = scrolls.get(id);
      box.scrollTop = was?.box ?? 0;
      last.scrollTop = was?.said === last.dataset.text ? was.last : 0; // a new response starts at its top
    },
    close() { keep(); agent = null; act.draw(null); box.hidden = true; document.body.classList.remove('talking'); },
    update, rename: () => name.edit(), place: position,
  };
}
