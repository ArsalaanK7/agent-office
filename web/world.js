import { $, el, setText, sync } from './dom.js';
import { fit, office, sizesOf, tower } from './layout.js';
import { asks, describe, isBusy, only, plural, teamsOf, titleOf } from './logic.js';
import { asIcon, flag, inkOn, ledgeOf, mark, paint, phased, prop, stamp } from './theme.js';

const SHARED = { desk: 'Front desk', break: 'Break room', meeting: 'Meeting room', dev: 'Developer room' };

// Draws the scene on a canvas at art size, blown up by CSS, and puts the workers on top as buttons.
const shade = (c) => c.map((v) => Math.round(v * 0.76)), lit = (c) => c.map((v) => Math.round(v + (255 - v) * 0.22));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const PATTERN = { stripes: (x, y) => y % 4 === 0, checks: (x, y) => (Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0, dots: (x, y) => y % 3 === 0 && x % 4 === (y % 6 === 3 ? 2 : 0) };

// One frame of the developer, from web/developer.json and the user's look. The same rules as mac/App/Person.swift.
function person(canvas, art, look, frame) {
  const [w, h] = art.size, ctx = canvas.getContext('2d'), image = ctx.createImageData(w, h), skin = rgb(look.skin);
  canvas.width = w; canvas.height = h;
  for (const layer of art.order) {
    const part = layer === 'hairBack' ? look.hair : look[layer], kinds = art.parts[layer];
    const frames = kinds?.[['hair', 'hairBack', 'glasses', 'top', 'bottom'].includes(layer) ? part.kind : layer === 'beard' ? part : 'all']?.rows;
    if (!frames) continue;
    const rows = frames[Math.min(frame, frames.length - 1)], down = art.shift?.[layer]?.[frame] ?? 0, cloth = layer === 'top' || layer === 'bottom';
    const main = rgb(layer === 'hair' || layer === 'hairBack' || layer === 'beard' ? look.hair.color : layer === 'glasses' ? look.glasses.color : cloth ? look[layer].color : layer === 'shoes' ? look.shoes : look.skin);
    const second = cloth ? rgb(look[layer].second) : main, patterned = cloth ? PATTERN[look[layer].pattern] : null;
    const fixed = { o: [27, 22, 38], d: second, e: shade(second), s: skin, t: shade(skin), u: lit(skin), w: [255, 253, 244], k: [27, 22, 38], m: [163, 74, 62] };
    rows.forEach((row, y) => {
      if (y + down >= h) return;
      for (let x = 0; x < w; x++) {
        const ch = row[x];
        let c = fixed[ch];
        if (ch === 'a' || ch === 'b' || ch === 'c') { const base = patterned?.(x, y) ? second : main; c = ch === 'a' ? base : ch === 'b' ? shade(base) : lit(base); }
        if (c) image.data.set([...c, 255], ((y + down) * w + x) * 4);
      }
    });
  }
  ctx.putImageData(image, 0, 0);
}

export function createWorld(app) {
  const view = $('world'), scene = $('scene'), canvas = $('canvas'), before = $('before'), signs = $('signs'), workers = $('workers'), step = devicePixelRatio >= 2 ? 0.5 : 1;
  const flags = {}, flagged = (t, kind) => (flags[t.id + kind] ??= `url(${flag(document.createElement('canvas'), t, kind).toDataURL()})`);
  let drawn = '', last = null, phase = '', big = null, planned = '';

  // The developer in the developer room. Frame 0 alone with less motion.
  let art = null, tick = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const pose = () => { const c = workers.querySelector('.developer canvas'); if (c && art && app.state?.settings.developer) person(c, art, app.state.settings.developer, still.matches ? 0 : tick % art.frames); };
  fetch('developer.json').then((r) => (r.ok ? r.json() : null)).then((j) => { if (!j) return; art = j; pose(); setInterval(() => { if (!document.hidden && !still.matches) { tick++; pose(); } }, 1000 / j.fps); });

  // Laying out takes a moment, so it is only done when someone came, went, moved, or the window changed.
  function layout() {
    const { theme: t, seats } = app, isTower = app.world === 'tower', where = [t.id, app.world, view.clientWidth, view.clientHeight, big].join();
    if (big && !only(seats, big)) big = null;
    const crew = big ? only(seats, big) : seats, key = where + JSON.stringify(crew, (k, v) => (k === 'load' ? undefined : v));
    if (key === planned) return last;
    planned = key;
    const size = sizesOf(t.props), W = t.workers, dims = ({ w, h }) => ({ w, h });
    const m = fit(isTower ? tower : office, crew, t.scale, (s) => ({
      w: Math.floor(view.clientWidth / s), h: Math.floor(view.clientHeight / s),
      head: Math.ceil(38 / s), tag: Math.ceil(30 / s), tag2: Math.ceil(52 / s), minRoom: Math.ceil(188 / s), size, seats: t.meeting.seats,
      box: { boss: dims(W.boss), helper: dims(W.helper), rest: dims(W.rest), meet: dims(W.meet), desk: { w: Math.max(size.front[0], W.boss.w + 4), h: W.boss.h + 3 }, plus: { w: Math.ceil(48 / s), h: Math.ceil(38 / s) } },
      ...(isTower ? t.tower : t.office),
    }), { step, all: !!big, last: last?.where === where ? last : null });
    return { ...m, isTower, where };
  }

  const providerOf = (id) => (app.theme.provider[id] || SHARED[id] ? id : 'other');
  // b: a box or sign. A project's room and the shared rooms belong to no provider, so they are neutral.
  const colour = (b) => app.theme.provider[b.provider ? providerOf(b.provider) : b.id] ?? { main: app.theme.css['--muted'], dark: app.theme.css['--panel'] };
  const tileOf = (b) => (b.id === 'desk' ? 'break' : b.provider ? providerOf(b.provider) : SHARED[b.id] ? b.id : 'other');

  function draw(m) {
    const t = app.theme, ctx = canvas.getContext('2d'), { head, tag, wall, floor } = m.o, fine = t.fine ?? 1, thin = 1 / fine;
    canvas.width = m.w * fine; canvas.height = m.h * fine;
    canvas.style.imageRendering = fine > 1 ? 'auto' : '';
    ctx.imageSmoothingEnabled = false;
    ctx.scale(fine, fine);
    const put = (name, x, y) => { const r = t.props[name]; stamp(ctx, t, r, x, y, r[2], r[3]); };
    const tile = (name, x, y, w, h) => {
      const [, , tw, th] = t.props[name];
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      for (let j = y; j < y + h; j += th) for (let i = x; i < x + w; i += tw) put(name, i, j);
      ctx.restore();
    };
    const fill = (c, x, y, w, h) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    const frame = (c, b) => { fill(c, b.x, b.y, b.w, thin); fill(c, b.x, b.y + b.h - thin, b.w, thin); fill(c, b.x, b.y, thin, b.h); fill(c, b.x + b.w - thin, b.y, thin, b.h); };
    const windows = m.props.filter((p) => p.name === 'window');
    const things = () => { for (const p of m.props) if (p.name !== 'window' && p.name !== 'developer') put(p.name, p.x, p.y); }; // the developer is drawn with the workers
    // The light of the hour lies over rooms and furniture. The sky and the windows are painted for the hour already,
    // and signs and workers are drawn after it, so what the user reads never changes.
    const light = (x, y, w, h) => { const l = t.phases?.[phase]?.light; if (l) fill(`rgba(${l.join()})`, x, y, w, h); };

    if (m.isTower) {
      const [sx, sy, sw, sh] = t.props[phased(t, 'skyTile', phase)], gh = t.props.ground[3], { building: b } = m, ground = m.h - gh, k = Math.ceil(m.w / sw); // k: one sky, so that there is one moon
      stamp(ctx, t, [sx, sy, sw, 1], 0, 0, sw * k, ground); // the sky above the tile, from its top row
      ctx.imageSmoothingEnabled = fine > 1; // only the sky is ever enlarged
      stamp(ctx, t, [sx, sy, sw, sh], 0, ground - sh * k, sw * k, sh * k);
      ctx.imageSmoothingEnabled = false;
      // Whole pieces of roof in the middle; only the ledge runs on to the edges, so no water tank is cut in half.
      const [rx, ry, rw, rh] = t.props.roof, n = Math.floor(b.w / rw), start = b.x + Math.floor((b.w - n * rw) / 2), ledge = ledgeOf(t);
      if (!n) tile('roof', b.x, b.y - rh, b.w, rh);
      for (let i = 0; i < n; i++) put('roof', start + i * rw, b.y - rh);
      if (n) for (let i = b.x; i < b.x + b.w; i++) if (i < start || i >= start + n * rw) stamp(ctx, t, [rx + (i % rw), ry + rh - ledge, 1, ledge], i, b.y - ledge, 1, ledge);
      fill(t.css['--line'], b.x, b.y, b.w, b.h);
      for (const l of m.lifts) put('lift', l.x, l.y);
      for (const r of m.boxes) {
        const c = colour(r);
        fill(c.dark, r.x, r.floor - tag, r.w, r.y + r.h - r.floor + tag);
        tile('level.' + tileOf(r), r.x, r.y + r.h - floor, r.w, floor);
      }
      things();
      tile('ground', 0, ground, m.w, gh);
      light(b.x, b.y, b.w, b.h);
      light(0, ground, m.w, gh);
      for (const r of m.boxes) {
        const c = colour(r);
        fill(c.dark, r.x, r.y, r.w, head);
        fill(c.main, r.x, r.y, r.w, thin);
        if (!r.first) fill(t.css['--line'], r.x - 1, r.y, 1, r.h);
      }
    } else {
      tile('floorTile', 0, wall, m.w, m.h - wall);
      if (wall) tile('wallTile', 0, 0, m.w, wall);
      for (const b of m.boxes) {
        if (b.kind === 'room') fill(colour(b).dark, b.x, b.y, b.w, b.h);
        else tile('room.' + tileOf(b), b.x, b.y, b.w, b.h);
      }
      things();
      light(0, 0, m.w, m.h);
      for (const b of m.boxes) {
        const c = colour(b);
        if (b.kind === 'folder') { if (!b.alone) { fill(c.dark, b.x, b.y, b.w, tag + 1); frame(c.main, b); } continue; }
        fill(c.dark, b.x, b.y, b.w, head);
        frame(c.main, b);
      }
    }
    for (const p of windows) put(phased(t, 'window', phase), p.x, p.y);
  }

  const at = (n, b, s) => { n.style.left = b.x * s + 'px'; n.style.top = b.y * s + 'px'; n.style.width = b.w * s + 'px'; n.style.height = b.h * s + 'px'; };

  // ---- signs. What each says: [heading, text, second line or small print].
  const roomName = (id) => SHARED[id] ?? app.provider(id)?.label ?? 'Other';
  const roomOf = (a) => (a.place === 'desk' ? app.seats.rooms.find((r) => r.folders.some((f) => f.teams.some((t) => t.id === a.id || t.helpers.includes(a.id))))?.id : a.place);
  function words(g) {
    // In a project's room the boxes inside are providers.
    const text = g.text || (g.kind === 'folder' ? roomName(g.provider) : g.name && g.inner ? roomName(g.inner) : '');
    if (g.kind === 'folder') return ['', text, ''];
    if (g.kind === 'room') return [g.bare ? '' : g.name || roomName(g.id), (g.more || (g.name && g.inner)) && g.w * last.s < 300 && !g.bare ? '' : text, ''];
    const a = app.agent(g.id), review = app.review(g.id);
    if (g.kind === 'table') return review ? ['', titleOf(app.agent(review.developerId) ?? {}) || 'Review', `Round ${review.round} of ${review.rounds}, ${{ reviewing: 'reviewing', fixing: 'fixing', paused: 'waits for you' }[review.status] ?? review.status}`] : ['', a ? titleOf(a) : 'Meeting', 'Working together'];
    const team = teamsOf(app.seats).find((t) => t.id === g.id);
    return ['', titleOf(a), g.kind === 'seat' ? a.project : !team.boss && g.w * last.s > 340 ? { meeting: 'in the meeting room', break: 'in the break room' }[a.place] ?? '' : ''];
  }
  const makeSign = (g) => {
    if (g.kind === 'plus') return el('button', { type: 'button', className: 'plus' });
    if (g.kind === 'table') return el('button', { type: 'button', className: 'sign' }, el('canvas'), el('b'), el('span'), el('small'));
    const n = el('div', { className: 'sign' }, el('canvas'), el('b'), el('span'), el('small'));
    if (g.kind === 'room') n.append(el('button', { type: 'button', className: 'begin', onclick: () => app.reviews.open() }), el('button', { type: 'button', className: 'and' }), el('button', { type: 'button', className: 'grow' }));
    return n;
  };
  function sign(n, g, m) {
    at(n, g, m.s);
    const t = app.theme, room = g.room ?? g.id;
    if (g.kind === 'plus') {
      const a = app.agent(g.id), who = `${plural(g.n, 'more employee')} with ${titleOf(a)}`;
      setText(n, '+' + g.n);
      n.title = who; n.setAttribute('aria-label', `${who}. Show everyone`);
      n.onclick = () => maximise(roomOf(app.agent(g.id)));
      return;
    }
    const [icon, head, text, small] = n.children, say = words(g), a = app.agent(g.id), who = app.agent(app.review(g.id)?.developerId) ?? a;
    // Who ran out has it on the name plate, or the manager has it for an employee who is not on screen.
    const crew = g.kind === 'name' ? teamsOf(app.seats).find((x) => x.id === g.id)?.helpers.map(app.agent).filter((h) => !m.workers.some((w) => w.id === h?.id)) ?? [] : [];
    const out = (g.kind === 'name' || g.kind === 'seat') && [a?.place !== 'meeting' && a, ...crew].find((x) => x?.limit)?.limit;
    if (out) n.style.setProperty('--flag', flagged(t, out));
    // The envelope is part of the name plate, so it covers nobody. Someone in a meeting has it on the sign of the table.
    n.className = `sign ${g.kind}${g.center ? ' center' : ''}${out ? ' out' : who && app.unread(who) && (g.kind === 'table') === (who.place === 'meeting') ? ' unread' : ''}`;
    [head, text, small].forEach((k, i) => { setText(k, say[i]); k.hidden = !say[i]; });
    text.title = say[1];
    // A room of one provider already says whose model it is.
    const mixed = g.kind === 'table' || (g.kind === 'name' && app.seats.rooms.some((r) => !r.provider && (r.folders.length > 1 || !r.folders[0].provider) && r.folders.some((f) => f.teams.some((x) => x.id === g.id))));
    const maker = g.kind === 'folder' || g.kind === 'room' ? !g.text && (g.kind === 'folder' ? g.provider : g.name && g.inner) : mixed && who?.provider;
    if (maker) mark(icon, t, maker); else icon.hidden = true;
    n.style.color = g.kind === 'room' || g.kind === 'folder' ? inkOn(colour(g).dark, t) : '';
    if (g.kind === 'table') { n.onclick = () => (app.review(g.id) ? app.reviews.show(g.id) : app.toggle(g.id)); n.title = app.review(g.id) ? 'Show this review' : 'Show the manager'; }
    if (g.kind !== 'room') return;
    const [, , , , begin, and, grow] = n.children, crowd = room !== 'desk' && room !== 'dev' && g.button !== false && (big || app.seats.rooms.length || room !== 'break' || app.seats.rest.length);
    and.hidden = !g.more && !(big && crowd); setText(and, big ? 'Show everyone' : g.w * m.s < 400 ? `+${g.more}` : `and ${g.more} more`); and.title = big ? '' : `${g.more} more are not shown. Show this room alone`;
    grow.hidden = !crowd || (room === 'break' && !app.seats.rest.length);
    begin.hidden = room !== 'meeting' || g.button === false || g.w * m.s < 340 || !app.reviews.any();
    setText(begin, '+ Review'); begin.title = 'Start a review'; begin.setAttribute('aria-label', 'Start a review');
    const label = big ? 'Back to everyone' : `Show only ${g.name || roomName(room)}, with everyone in it`;
    grow.title = label; grow.setAttribute('aria-label', label); grow.classList.toggle('back', !!big);
    and.onclick = grow.onclick = () => maximise(room);
  }

  function worker(n, w, m) {
    const s = m.s, t = app.theme, desk = w.kind === 'desk';
    // On a sofa the name above belongs to the button too, so there is as much to click as at a desk.
    at(n, w.kind === 'rest' ? { ...w, y: w.y - m.o.tag2, h: w.h + m.o.tag2 } : w, s);
    let who, label;
    if (desk) {
      who = { provider: 'desk', kind: 'boss', status: 'working' };
      label = 'Front desk. Start a new agent';
    } else {
      const a = app.agent(w.id);
      who = { provider: a.provider, kind: w.kind, look: app.look(a.id), flip: w.flip, status: w.kind === 'rest' ? 'idle' : a.status, icon: asIcon(t, app.state.settings, a.provider), mcp: !!a.mcp };
      label = describe(a) + (a.mcp ? `, using ${a.mcp} (MCP)` : '') + (app.unread(a) ? ', new reply' : '');
      n.setAttribute('aria-pressed', String(app.selected === a.id));
      n.classList.toggle('calls', asks(a));
      // Employees and people at a table have no name plate of their own.
      const out = a.limit && (w.kind === 'helper' || w.kind === 'meet');
      n.classList.toggle('out', !!out);
      if (out) n.style.setProperty('--flag', flagged(t, a.limit));
      n.classList.toggle('still', !isBusy(a) && !asks(a));
    }
    if (n.title !== label) { n.title = label; n.setAttribute('aria-label', label); }
    paint(n.firstChild, t, { ...who, world: app.world, scale: s });
    // Seen from the other side of the table a character is mirrored, but what its bubble says must not be.
    const say = w.flip && !who.icon && t.props[`say.${who.status}`] && `say.${who.status}`;
    if (w.kind === 'meet') {
      const bubble = n.children[1] ?? n.appendChild(el('canvas', { className: 'say' })), { say: at, y } = t.workers.meet;
      bubble.hidden = !say;
      if (say) { prop(bubble, t, say, s); bubble.style.left = (w.w - at.x - at.w) * s + 'px'; bubble.style.top = (at.y - y) * s + 'px'; }
    } else if (!desk) n.children[1]?.remove();
    if (desk) { const win = n.firstChild.style; win.left = 4 * s + 'px'; win.bottom = 3 * s + 'px'; prop(n.lastChild, t, 'front', s); } // the receptionist sits behind the counter
  }

  // One room alone with everyone in it, and back again.
  function maximise(id) {
    big = big ? null : id;
    render();
    view.scrollTop = last.isTower ? scene.offsetHeight : 0;
    $('signs').querySelector('.grow:not([hidden])')?.focus({ preventScroll: true });
  }

  function render() {
    if (!app.theme || !app.state || !view.clientWidth) return;
    const m = layout(), t = app.theme;
    // In the tower new floors go on top, so hold the view by its distance from the ground.
    const keep = m.isTower && last?.isTower ? scene.offsetHeight - view.scrollTop : null;
    const key = JSON.stringify([t.id, app.phase, m.s, m.w, m.h, m.boxes, m.props]);
    if (key !== drawn) {
      // When only the hour changed, the old picture fades out over the new one.
      if (phase && phase !== app.phase && last && last.s === m.s && canvas.width) {
        before.width = canvas.width; before.height = canvas.height;
        before.getContext('2d').drawImage(canvas, 0, 0);
        before.style.width = canvas.style.width; before.style.height = canvas.style.height;
        before.classList.remove('gone');
        void before.offsetWidth;
        before.classList.add('gone');
      }
      phase = app.phase;
      drawn = key;
      draw(m);
      canvas.style.width = scene.style.width = m.w * m.s + 'px';
      canvas.style.height = scene.style.height = m.h * m.s + 'px';
      if (keep !== null) view.scrollTop = scene.offsetHeight - keep;
      else if (m.isTower) view.scrollTop = scene.offsetHeight;
      else if (last?.isTower) view.scrollTop = 0;
    }
    last = m;
    const twins = {}; // a room over several floors has a sign on each
    for (const g of m.signs) { const k = `${g.kind} ${g.id}`; twins[k] = (twins[k] ?? 0) + 1; g.key = `${k} ${twins[k]}`; }
    sync(signs, m.signs, (g) => g.key, makeSign, (n, g) => sign(n, g, m));
    // The tables come last: they stand in front of the people.
    sync(workers, [...m.boxes.filter((b) => b.id === 'dev').map((b) => ({ ...b, kind: 'dev' })), ...m.workers, ...m.props.filter((p) => p.name === 'developer').map((p) => ({ ...p, id: 'developer', kind: 'developer' })), ...m.tables.map((x) => ({ ...x, id: `table ${x.id}`, kind: 'table' }))], (w) => w.id, (w) => {
      if (w.kind === 'table') return el('canvas', { className: 'table' });
      if (w.kind === 'dev') return el('button', { type: 'button', className: 'worker dev', title: 'Developer room. Git, terminal and tools', ariaLabel: 'Developer room. Git, terminal and tools', onclick: () => app.dev?.open() });
      if (w.kind === 'developer') return el('button', { type: 'button', className: 'worker developer', title: 'Developer', ariaLabel: 'Developer', onclick: () => app.dev?.open() }, el('canvas'));
      const desk = w.id === 'desk';
      const n = el('button', { type: 'button', className: 'worker', onclick: () => (desk ? app.newAgent.open() : app.toggle(w.id)) }, el('span', { className: 'window' }, el('span', { className: 'sprite' })));
      if (desk) n.append(el('canvas', { className: 'front' }));
      return n;
    }, (n, w) => {
      if (w.kind === 'dev') return at(n, w, m.s);
      if (w.kind === 'developer') {
        // Whole screen pixels to a cell, so that it stays sharp: a little smaller than its box.
        const k = (w.h * m.s * devicePixelRatio) / 46, cell = (Math.floor(k) / k > 0.85 ? Math.floor(k) : k) / devicePixelRatio, c = n.firstChild.style;
        at(n, w, m.s);
        c.width = 28 * cell + 'px'; c.height = 46 * cell + 'px'; c.left = (w.w * m.s - 28 * cell) / 2 + 'px';
        return pose();
      }
      if (w.kind !== 'table') return worker(n, w, m); prop(n, t, 'table', m.s); at(n, w, m.s);
    });
  }

  const find = (box, key) => [...box.children].find((n) => n.dataset.key === key);
  // Someone who is not on screen because the room is too full is found at the manager's desk, or at the sign of the room.
  const node = (id) => {
    const a = app.agent(id);
    return find(workers, id) ?? (a && (find(workers, a.parentId) ?? find(signs, `room ${roomOf(a)} 1`)));
  };
  new ResizeObserver(() => { render(); app.popup?.place(); }).observe(view);
  view.addEventListener('scroll', () => app.popup?.place(), { passive: true });
  return { render, node, sign: (table) => find(signs, `table ${table} 1`), get big() { return big; }, back: () => maximise(null) };
}
