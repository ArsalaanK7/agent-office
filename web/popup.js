import { $, button, el, setText } from './dom.js';
import { STATUS, plural, usedText, waits } from './logic.js';
import { place } from './layout.js';
import { asIcon, badge, paint } from './theme.js';
import { framed, prose } from './talk.js';
import { clean } from './review.js';

export function createPopup(app) {
  const box = $('popup'), { talk } = app;
  let agent = null, stopping = false;

  const face = el('span', { className: 'face' }, el('span', { className: 'sprite' })), name = talk.nameplate('popup-name'), chip = el('span', { className: 'chip' });
  const icon = el('canvas'), via = el('span'), where = el('p', { className: 'where' }), spent = el('p', { className: 'where' }), last = el('div', { className: 'prose', tabIndex: 0 }), says = framed('Last response', last), body = el('div', { className: 'body' });
  const act = talk.view(body, { resized: () => position() }), review = el('div'), mode = talk.permission(), opener = talk.opener();
  const chat = button('Open chat', () => app.chat.open(agent.id), 'strong'), changes = button('', () => app.chat.open(agent.id, 'changes')), ask = button('Start a review', () => app.reviews.open(agent.id), 'quiet');
  const remove = button('Remove', () => app.panel.remove(agent.id), 'quiet'), stop = button('Stop', () => { stopping = true; update(); sure.lastChild.focus(); }, 'quiet');
  const sure = el('div', { className: 'pair', role: 'group', 'aria-label': 'Stop this agent?' },
    button('Yes, stop it', () => { stopping = false; talk.run(agent.id, '', () => talk.post(agent.id, 'stop'), 'Stopped.'); }, 'bad'), button('Keep it going', () => { stopping = false; update(); stop.focus(); }));
  box.append(
    el('header', {}, face, el('div', {}, name.node, chip, el('p', { className: 'via' }, icon, via), where, spent), el('button', { type: 'button', className: 'close', 'aria-label': 'Close', onclick: () => app.close() })),
    says, review, body,
    el('footer', {}, el('div', { className: 'pair' }, chat, changes), mode.node, opener.node, el('div', { className: 'quiet-row' }, ask, stop, remove), sure),
  );

  function update() {
    if (!agent) return;
    const a = agent = talk.current(agent), t = app.theme, kind = a.parentId ? 'helper' : 'boss', scale = Math.max(1, Math.round(88 / t.workers[kind].h));
    paint(face, t, { provider: a.provider, kind, look: app.look(a.id), status: a.status, world: app.world, scale, icon: asIcon(t, app.state.settings, a.provider) });
    name.draw(a);
    badge(icon, t, a.harness);
    setText(via, [a.modelLabel || a.label, a.role !== 'Manager' && !a.parentId && a.role, `via ${a.via}`].filter(Boolean).join(', '));
    setText(where, [a.project, a.git && `on ${a.git.branch}`].filter(Boolean).join(', '));
    where.title = a.folder ?? '';
    setText(spent, usedText(a.used));
    spent.hidden = !a.used?.tokens;
    setText(chip, a.gone ? 'Gone' : STATUS[a.status] ?? a.status);
    chip.classList.toggle('hot', waits(a));
    says.hidden = !a.line;
    const said = clean(a.line);
    if (last.dataset.text !== said) { prose(last, said); last.scrollTop = 0; }
    act.draw(a);
    app.reviews.card(review, a);
    chat.hidden = a.gone;
    changes.hidden = !a.git || a.gone;
    setText(changes, a.git?.changed ? `Changes, ${plural(a.git.changed, 'file')}` : 'Changes');
    mode.draw(a);
    opener.draw(a);
    ask.hidden = !app.reviews.can(a);
    remove.hidden = !!a.parentId || a.gone;
    if (!a.can?.stop) stopping = false;
    stop.hidden = !a.can?.stop || stopping;
    sure.hidden = !stopping;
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
      agent = app.agent(id);
      if (!agent) return;
      stopping = false;
      box.hidden = false;
      document.body.classList.add('talking');
      act.draw(null);
      update();
      box.scrollTop = 0;
      const node = app.worldView.node(id);
      node?.scrollIntoView({ block: innerWidth <= 640 ? 'start' : 'nearest' });
      position();
      if (!act.focus()) box.focus({ preventScroll: true });
    },
    close() { agent = null; act.draw(null); box.hidden = true; document.body.classList.remove('talking'); },
    update, rename: () => name.edit(), place: position,
  };
}
