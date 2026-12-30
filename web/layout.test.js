import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { office, tower, fit, place, sizesOf } from './layout.js';
import { makeSeating, actions, assignLooks, contextLines, contextUsed, markRead, modelEntries, only, phaseAt, readRoute, roll, teamsOf, unread } from './logic.js';
import { matching } from './skills.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const themes = read('themes/index.json').map(({ id }) => read(`themes/${id}/theme.json`));
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
// Messages are only built when something is wrong: there are millions of pairs.
const must = (ok, say) => { if (!ok) assert.fail(say()); };
const apart = (list, at, what) => { for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) must(!hit(list[i], list[k]), () => `${at}: ${what} ${JSON.stringify([list[i], list[k]])}`); };

const PROVIDERS = ['p0', 'p1', 'p2', 'p3', 'p4'];
// n agents in every mix of teams, folders, meetings and breaks. mix 0: managers only, all in one folder.
function people(n, mix, providers) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const r = (i * 7 + mix * 3) % 10, bosses = list.filter((a) => !a.parentId), boss = mix && r > 4 && bosses.length ? bosses[(i * mix) % bosses.length] : null;
    const provider = boss?.provider ?? PROVIDERS[(i * i + mix) % providers], folder = boss?.folder ?? 'dir' + (mix ? i % (mix + 2) : 0);
    list.push({ id: 'x' + i, provider, folder, project: folder, parentId: boss?.id ?? null, startedAt: i, status: i % 9 === 4 ? 'question' : i % 4 ? 'working' : 'done', place: !boss && mix && r < 2 ? 'break' : 'desk' });
  }
  if (mix === 2) for (const b of list.filter((a) => !a.parentId && a.place === 'desk').slice(0, 3)) for (const a of [b, list.find((k) => k.parentId === b.id)]) if (a) Object.assign(a, { place: 'meeting', table: b.id });
  return list;
}
const crew = (n, mix, providers, groupBy, split) => makeSeating()(people(n, mix, providers), PROVIDERS, groupBy, split);
// The same settings as world.js, for a window of px by py.
const setup = (t, isTower, px, py) => (s) => {
  const size = sizesOf(t.props), W = t.workers, dims = ({ w, h }) => ({ w, h });
  return {
    w: Math.floor(px / s), h: Math.floor(py / s), head: Math.ceil(38 / s), tag: Math.ceil(30 / s), tag2: Math.ceil(52 / s), name: Math.ceil(47 / s), minRoom: Math.ceil(188 / s), size, seats: t.meeting.seats,
    box: { boss: dims(W.boss), helper: dims(W.helper), rest: dims(W.rest), meet: dims(W.meet), desk: { w: Math.max(size.front[0], W.boss.w + 4), h: W.boss.h + 3 }, plus: { w: Math.ceil(48 / s), h: Math.ceil(38 / s) } },
    ...(isTower ? t.tower : t.office),
  };
};
const windows = [[390, 700], [644, 701], [1020, 833], [1440, 833], [2140, 1300]];

for (const [name, world] of Object.entries({ office, tower })) {
  const lay = (t, c, [px, py], more) => fit(world, c, t.scale, setup(t, name === 'tower', px, py), { step: 0.5, ...more });
  // A small crew scrolls at most a little: the tower keeps its scale and gets higher instead, the office floor grows by half.
  const little = (out, t, win, at) => {
    must(out.h * out.s <= win[1] * (name === 'tower' ? 3 : 1.5), () => `${at}: scrolls far, ${(out.h * out.s) / win[1]} windows`);
    if (name === 'tower') must(out.s >= Math.ceil(t.scale * 1.5) / 2, () => `${at}: too small`);
  };
  const sound = (out, c, at) => {
    const all = [...out.boxes, ...out.workers, ...out.tables, ...out.signs, ...out.props];
    must(out.w <= out.o.w, () => `${at}: wider than the window`);
    for (const b of all) {
      must([b.x, b.y, b.w, b.h].every(Number.isInteger), () => `${at}: whole pixels ${JSON.stringify(b)}`);
      must(b.x >= 0 && b.y >= 0 && b.x + b.w <= out.w && b.y + b.h <= out.h, () => `${at}: outside ${JSON.stringify(b)}`);
    }
    apart(out.boxes.filter((b) => b.kind !== 'folder' || name === 'tower'), at, 'rooms');
    const folders = out.boxes.filter((b) => b.kind === 'folder');
    apart(folders, at, 'folders');
    if (name === 'office') for (const f of folders) must(out.boxes.some((b) => b.kind === 'room' && b.id === f.room && inside(f, b)), () => `${at}: ${f.id} is outside its room`);
    apart([...out.workers, ...out.signs, ...out.props], at, 'workers, signs and props');
    apart([...out.tables, ...out.signs, ...out.props, ...out.workers.filter((w) => w.kind !== 'meet')], at, 'tables');
    for (const b of [...out.workers, ...out.tables]) must(out.boxes.some((r) => inside(b, r)), () => `${at}: ${b.id} is outside every room`);
    // No shared room is ever bare, and there is always something to eat.
    const has = (id, name) => out.boxes.some((b) => b.id === id && out.props.some((p) => p.name === name && inside(p, b)));
    for (const id of new Set(out.boxes.filter((b) => b.kind === 'shared').map((b) => b.id))) for (const name of { break: ['plant', 'snackbar'], dev: ['plant', 'bench', 'developer'] }[id] ?? ['plant']) must(has(id, name), () => `${at}: no ${name} in ${id}`);
    // Everyone is on screen or counted, and who needs the user is always on screen.
    const here = new Set(out.workers.map((w) => w.id)), hot = [...teamsOf(c), ...c.meetings].flatMap((x) => x.hot);
    must(here.size === out.workers.length, () => `${at}: someone is there twice`);
    for (const id of hot) must(here.has(id), () => `${at}: ${id} needs the user and is hidden`);
    if (roll(c).some((id) => !here.has(id))) must(out.signs.some((s) => s.more || s.kind === 'plus'), () => `${at}: people are missing without a word`);
  };

  test(`${name}: 1, 3, 10, 40 and 120 agents: nothing overlaps, nothing is wider than the window, nobody who calls is hidden`, () => {
    for (const t of themes) for (const win of windows) for (const n of [0, 1, 3, 10, 40, 120]) for (const mix of n ? [0, 1, 2] : [0]) {
      if (themes.indexOf(t) > (win[0] !== 1020 ? (n > 10 ? 0 : 1) : n > 10 ? (mix === 1 ? 3 : 1) : 9)) continue; // every theme in the usual window, one or two in the others
      const c = crew(n, mix, 5), out = lay(t, c, win), at = `${name}, ${t.id}, ${win.join('x')}, ${n} agents, mix ${mix}, scale ${out.s}`;
      sound(out, c, at);
      must(out.workers.some((w) => w.id === 'desk'), () => `${at}: no front desk`);
      for (const id of ['break', 'dev']) must(out.boxes.some((b) => b.id === id), () => `${at}: no ${id} room`);
      if (name === 'office') { const d = out.boxes.find((b) => b.id === 'desk'); must(out.boxes.every((b) => b.x >= d.x && b.y + b.h <= d.y + d.h), () => `${at}: the front desk is not bottom left`); }
      if (win[0] >= 1020 && n < 4) must(roll(c).length + 1 === out.workers.length, () => `${at}: hidden without need`);
      if (win[0] >= 1020 && n <= 10) little(out, t, win, at);
    }
  });

  test(`${name}: a room per folder, with a box per provider in it`, () => {
    for (const t of themes) for (const win of windows) for (const n of [1, 3, 10, 40]) for (const mix of [0, 1, 2]) {
      if (themes.indexOf(t) > (win[0] === 1020 && n < 40 ? 9 : 0)) continue;
      const c = crew(n, mix, 5, 'folder'), out = lay(t, c, win), at = `by folder: ${name}, ${t.id}, ${win.join('x')}, ${n} agents, mix ${mix}, scale ${out.s}`;
      sound(out, c, at);
      for (const b of out.boxes.filter((x) => x.kind === 'folder')) must(b.room.startsWith('folder:') && PROVIDERS.includes(b.provider), () => `${at}: ${JSON.stringify(b)}`);
      if (win[0] >= 1020 && n <= 10) little(out, t, win, at);
    }
  });

  test(`${name}: a room per folder with everybody together`, () => {
    for (const t of themes) for (const win of windows) for (const n of [1, 3, 10, 40]) for (const mix of [0, 1, 2]) {
      if (themes.indexOf(t) > (win[0] === 1020 && n < 40 ? 9 : 0)) continue;
      const c = crew(n, mix, 5, 'folder', false), out = lay(t, c, win), at = `together: ${name}, ${t.id}, ${win.join('x')}, ${n} agents, mix ${mix}, scale ${out.s}`;
      sound(out, c, at);
      must(c.rooms.every((r) => r.folders.length === 1), () => `${at}: more than one box in a room`);
      must(!out.signs.some((s) => s.kind === 'folder' && name === 'office'), () => `${at}: a sign for a box inside`);
      if (win[0] >= 1020 && n <= 10) little(out, t, win, at);
      for (const { id } of n === 10 ? c.rooms : []) { const one = only(c, id), big = lay(t, one, win, { all: true }); sound(big, one, `${at}, ${id} alone`); assert.deepEqual(big.workers.map((w) => w.id).sort(), roll(one).sort()); }
    }
  });

  test(`${name}: a maximised room shows everyone in it`, () => {
    for (const t of themes.slice(0, 2)) for (const n of [10, 120]) for (const groupBy of ['provider', 'folder']) {
      const c = crew(n, 2, 2, groupBy);
      for (const id of [...c.rooms.map((r) => r.id), 'break', 'meeting']) {
        const one = only(c, id), out = one && lay(t, one, [1020, 833], { all: true });
        if (!one) continue;
        sound(out, one, `${name}, ${t.id}, ${id} alone, ${n} agents`);
        assert.deepEqual(out.workers.map((w) => w.id).sort(), roll(one).sort());
      }
    }
  });

  test(`${name}: one more agent moves little, and the same picture comes back`, () => {
    let boxes = 0, moved = 0;
    for (const n of [4, 7, 10, 13]) for (const mix of [1, 2]) {
      const seat = makeSeating(), list = people(n, mix, 2), first = lay(themes[0], seat(list, PROVIDERS), [1020, 833]);
      assert.deepEqual(lay(themes[0], seat([...list].reverse(), PROVIDERS), [1020, 833], { last: first }).workers, first.workers);
      const boss = list.find((a) => !a.parentId && a.place === 'desk') ?? list.find((a) => !a.parentId), next = lay(themes[0], seat([...list, { ...boss, id: 'new', place: 'desk', parentId: boss.id, status: 'working', startedAt: 999 }], PROVIDERS), [1020, 833], { last: first });
      if (next.s !== first.s) continue; // everything is drawn at another size now
      for (const b of first.boxes) { const now = next.boxes.find((x) => x.id === b.id && x.kind === b.kind); boxes++; if (!now || Math.abs(now.x - b.x) + Math.abs(now.y - b.y) > 30) moved++; }
    }
    must(boxes > 20 && moved / boxes < 0.25, () => `${moved} of ${boxes} rooms moved`);
  });
}

test('office: a room that empties stays, so that the others do not move', () => {
  const t = themes[0], at = (list, last) => fit(office, makeSeating()(list, PROVIDERS), t.scale, setup(t, false, 1440, 833), { step: 0.5, last });
  const list = ['p0', 'p1', 'p0', 'p1'].map((provider, i) => ({ id: 'a' + i, provider, folder: 'f', project: 'f', status: 'working', place: 'desk', startedAt: i }));
  const rooms = (m) => m.boxes.filter((b) => b.kind !== 'folder').map(({ id, x, y, w, h }) => ({ id, x, y, w, h })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const first = at(list), one = at(list.filter((a) => a.provider === 'p0'), first);
  assert.deepEqual(rooms(one), rooms(first));
  assert.deepEqual(rooms(at(list, one)), rooms(first));
  const next = rooms(at([...list.filter((a) => a.provider === 'p0'), { ...list[0], id: 'n', provider: 'p2' }], one));
  assert.deepEqual(next.map((b) => (b.id === 'p2' ? { ...b, id: 'p1' } : b)).sort((a, b) => (a.id < b.id ? -1 : 1)), rooms(first), 'a new room takes the place of the empty one');
  // One that finds no empty place takes a part of another, and the agents' rooms stay.
  const met = rooms(at(list.map((a, i) => (i ? a : { ...a, place: 'meeting', table: 'a0' })), first)), theirs = (l) => l.filter((b) => b.id[0] === 'p');
  assert.ok(met.some((b) => b.id === 'meeting'));
  assert.deepEqual(theirs(met), theirs(rooms(first)));
});

test('office: boxes of many shapes that fill the floor, never a row of tall columns', () => {
  for (const t of themes) for (const win of t === themes[0] ? windows.slice(2) : [windows[2]]) for (const n of [1, 3, 6, 10, 16]) for (const mix of [0, 1, 2]) for (const providers of [1, 3, 5]) {
    const out = fit(office, crew(n, mix, providers), t.scale, setup(t, false, ...win), { step: 0.5 }), at = `${t.id}, ${win.join('x')}, ${n} agents, mix ${mix}, ${providers} providers, scale ${out.s}`;
    const rooms = out.boxes.filter((b) => b.kind !== 'folder'), narrow = rooms.filter((b) => b.h > 1.4 * b.w), tall = narrow.filter((b) => narrow.some((q) => q !== b && hit({ ...b, x: b.x - 4, w: b.w + 8 }, q)));
    must(!tall.length, () => `${at}: ${tall.map((b) => `${b.id} ${b.w}x${b.h}`)}`);
    const floor = (out.h - out.o.wall) * out.w;
    must(rooms.reduce((s, b) => s + b.w * b.h, 0) / floor > 0.82, () => `${at}: bare floor between the rooms`);
    for (const r of out.boxes.filter((b) => b.kind !== 'room')) {
      const mine = [...out.workers, ...out.props].filter((b) => inside(b, r)), used = Math.max(...mine.map((b) => b.y + b.h)) - Math.min(...mine.map((b) => b.y));
      must(mine.length && used / r.h > 0.3, () => `${at}: ${r.id} is ${r.w}x${r.h} with only ${used} in use`);
    }
  }
});

test('tower: manager at the left, employees in a line to the right, folders side by side', () => {
  for (const t of themes) for (const n of [1, 2, 3, 4]) {
    const list = [{ id: 'm', folder: 'a' }, ...Array.from({ length: n }, (_, i) => ({ id: 'h' + i, parentId: 'm', folder: 'a' })), { id: 'z', folder: 'b' }].map((a, i) => ({ provider: 'p0', project: a.folder, status: 'working', place: 'desk', startedAt: i, ...a }));
    const out = fit(tower, makeSeating()(list, PROVIDERS), t.scale, setup(t, true, 1440, 833), { step: 0.5 }), at = `${t.id}, ${n} employees`;
    const row = ['m', ...list.filter((a) => a.parentId).map((a) => a.id)].map((id) => out.workers.find((w) => w.id === id));
    row.forEach((w, i) => { if (i) must(w.x >= row[i - 1].x + row[i - 1].w && w.y + w.h === row[0].y + row[0].h, () => `${at}: not one line`); });
    const [a, b] = out.boxes.filter((x) => x.kind === 'folder');
    must(b && (b.y < a.y || b.x >= a.x + a.w), () => `${at}: folders`);
  }
});

test('scrolls before it shrinks or leaves anybody out, and stays as it is', () => {
  const t = themes[0], run = (world, n, last) => fit(world, crew(n, 1, 5), t.scale, setup(t, world === tower, 1440, 833), { step: 0.5, last });
  const high = run(tower, 20);
  assert.ok(high.s >= t.scale * 0.75 && high.h * high.s > 833 && high.h * high.s <= 3 * 833 && high.workers.length === 21, `${high.s}, ${high.h * high.s}`);
  assert.deepEqual(run(tower, 20, high).workers, high.workers);
  const n = [...Array(60).keys()].find((n) => { const m = run(office, n + 1); return m.h * m.s > 833; }) + 1, floor = run(office, n);
  assert.ok(floor.h * floor.s <= 1.5 * 833 && floor.o.wall > 0 && floor.workers.length === n + 1, `${n} agents: ${floor.h * floor.s}`);
  assert.equal(run(office, n, floor).h, floor.h);
});

test('tower: the break room has a full floor, and a single one where a smaller scale allows it', () => {
  for (const t of themes) for (const n of [0, 3, 7]) {
    const list = [{ id: 'm', provider: 'p0', folder: 'x', project: 'x', parentId: null, startedAt: 0, status: 'working', place: 'desk' }, ...Array.from({ length: n }, (_, i) => ({ id: 'r' + i, provider: 'p0', folder: 'x', project: 'x', parentId: null, startedAt: i, status: 'done', place: 'break' }))];
    const out = fit(tower, makeSeating()(list, PROVIDERS), t.scale, setup(t, true, 1440, 833), { step: 0.5 }), rooms = out.boxes.filter((b) => b.id === 'break');
    assert.equal(rooms.length, 1, `${t.id}, ${n} resting`);
    assert.ok(!out.boxes.some((b) => b.id !== 'break' && b.y === rooms[0].y), `${t.id}, ${n} resting: shares its floor`);
    assert.equal(out.workers.filter((w) => w.kind === 'rest').length, n);
  }
});

test('tower: gets smaller again before it leaves anybody out', () => {
  for (const t of themes.filter((t) => [4, 6].includes(t.scale))) for (const n of [40, 120]) {
    // `least` as fit() has it, and what fits there in three windows.
    const c = crew(n, 1, 5), at = setup(t, true, 1020, 833), desk = at(t.scale).box.boss.w, least = Math.min(t.scale, Math.ceil(160 / desk) / 2);
    const out = fit(tower, c, t.scale, at, { step: 0.5 }), o = at(least), small = tower(c, { ...o, most: 3 * o.h });
    if (small.ok) assert.equal(out.workers.length, n + 1, `${t.id}, ${n}`);
    else assert.ok(out.s === least && out.h <= 3 * o.h + o.size.roof[1], `${t.id}, ${n}: scale ${out.s}`);
    assert.deepEqual(fit(tower, c, t.scale, at, { step: 0.5, last: out }).workers, out.workers);
  }
});

test('too full: managers first, then the busiest, and the numbers add up', () => {
  const t = themes[0], c = crew(120, 0, 1), out = fit(office, c, t.scale, setup(t, false, 1020, 833), { step: 0.5 });
  const shown = out.workers.filter((w) => w.kind === 'boss').length, more = out.signs.find((s) => s.kind === 'room' && s.id === 'p0').more;
  assert.equal(shown + more, 120);
  const list = Array.from({ length: 40 }, (_, i) => ({ id: 'm' + i, provider: 'p0', folder: 'a', project: 'a', status: i < 30 ? 'done' : 'working', place: 'desk', startedAt: i }));
  const busy = fit(office, makeSeating()(list, PROVIDERS), t.scale, setup(t, false, 1020, 833), { step: 0.5 }).workers.map((w) => w.id);
  for (let i = 30; i < 40; i++) assert.ok(busy.includes('m' + i), `m${i} is busy and hidden`);
});

test('meeting: people sit at the table in the seats of the theme, facing each other', () => {
  for (const t of themes) for (const n of [2, 5, 9]) for (const world of [office, tower]) {
    const list = Array.from({ length: n }, (_, i) => ({ id: 'a' + i, provider: 'p' + (i % 2), parentId: i ? 'a0' : null, folder: 'f', project: 'f', status: 'working', place: 'meeting', table: 'a0', startedAt: i }));
    const out = fit(world, makeSeating()(list, PROVIDERS), t.scale, setup(t, world === tower, 1440, 833)), met = out.workers.filter((w) => w.kind === 'meet');
    assert.equal(met.length, n); assert.equal(out.tables.length, Math.ceil(n / 6));
    for (const w of met) { const table = out.tables.find((x) => w.x + w.w > x.x - 30 && w.x < x.x + x.w + 30 && w.y + w.h === x.y + x.h && (w.x + w.w / 2 > x.x + x.w / 2) === w.flip); assert.ok(table, `${t.id}: ${w.id} of ${n}`); }
  }
});

test('pop-up stays in the window and off its worker when there is room', () => {
  const area = { x: 8, y: 68, w: 1424, h: 824 }, size = { w: 496, h: 420 };
  for (let x = 0; x < 1300; x += 60) for (let y = 70; y < 800; y += 60) {
    const anchor = { x, y, w: 192, h: 184 }, p = { ...place(anchor, size, [area]), ...size };
    assert.ok(inside(p, area), `inside at ${x},${y}`);
    assert.ok(!hit(p, anchor), `clear of the worker at ${x},${y}`);
  }
});

test('seats: by provider and folder, nobody moves when the data is reordered, and places come from the server', () => {
  const a = (id, provider, folder, extra) => ({ id, provider, folder, project: folder ?? 'No folder', parentId: null, status: 'working', place: 'desk', startedAt: 1, ...extra });
  const list = [a('a', 'openai', 'x'), a('b', 'openai', 'y'), a('b/1', 'google', 'y', { parentId: 'b' }), a('b/2', 'openai', 'y', { parentId: 'b', status: 'alert' }), a('c', 'anthropic', 'x', { place: 'break' }), a('d', 'openai', 'x'), a('f', 'new-one', null),
    a('g', 'anthropic', 'x', { place: 'meeting', table: 'r1' }), a('g/1', 'open', 'x', { parentId: 'g', place: 'meeting', table: 'r1' }), a('g/2', 'anthropic', 'x', { parentId: 'g' })];
  const ids = ['anthropic', 'openai', 'google', 'other'], seat = makeSeating(), first = seat(list, ids), say = (s) => s.rooms.map((r) => [r.id, ...r.folders.map((f) => `${f.name}: ${f.teams.map((t) => [t.boss ? t.id : `(${t.id})`, ...t.helpers].join(' ')).join(', ')}`)]);
  assert.deepEqual(say(first), [['anthropic', 'x: (g) g/2'], ['openai', 'x: a, d', 'y: b b/1 b/2'], ['other', 'No folder: f']]);
  assert.deepEqual(first.meetings, [{ id: 'r1', people: ['g', 'g/1'], hot: [] }]);
  assert.deepEqual(first.rest.map((f) => [f.name, ...f.people]), [['x', 'c']]);
  assert.deepEqual(first.rooms[1].folders[1].teams[0].hot, ['b/2']);
  assert.deepEqual(seat([...list].reverse(), ids), first);
  // c wakes up: it goes to the end of its own folder, everyone else stays put.
  assert.deepEqual(say(seat(list.map((x) => (x.id === 'c' ? { ...x, place: 'desk' } : x)), ids))[0], ['anthropic', 'x: (g) g/2, c']);
});

test('seats by folder: every provider of a project in its room, no folder gets a room too', () => {
  const a = (id, provider, folder, extra) => ({ id, provider, folder, project: folder ?? '', parentId: null, status: 'working', place: 'desk', startedAt: 1, ...extra });
  const list = [a('a', 'openai', 'x'), a('b', 'anthropic', 'x'), a('b/1', 'google', 'x', { parentId: 'b' }), a('c', 'openai', 'y'), a('d', 'new-one', null)], seat = makeSeating(), first = seat(list, ['anthropic', 'openai', 'google'], 'folder');
  assert.deepEqual(first.rooms.map((r) => [r.id, r.provider, r.name, ...r.folders.map((f) => `${f.provider}: ${f.teams.map((t) => [t.id, ...t.helpers].join(' '))}`)]), [
    ['folder:x', null, 'x', 'anthropic: b b/1', 'openai: a'], ['folder:y', null, 'y', 'openai: c'], ['folder:', null, 'No folder', 'other: d']]);
  assert.deepEqual(seat([...list].reverse(), ['anthropic', 'openai', 'google'], 'folder'), first);
  // Not split: one box, which only has a provider when it is everybody's, whoever came last.
  const say = (l) => makeSeating()(l, ['anthropic', 'openai', 'google'], 'folder', false).rooms.map((r) => [r.id, ...r.folders.map((f) => `${f.provider}: ${f.teams.map((t) => [t.id, ...t.helpers].join(' ')).join(', ')}`)]);
  assert.deepEqual(say(list), [['folder:x', 'null: a, b b/1'], ['folder:y', 'openai: c'], ['folder:', 'other: d']]);
  assert.deepEqual(say([...list, a('e', 'openai', 'x')])[0], ['folder:x', 'null: a, b b/1, e']);
});

test('the pop-up only offers what can work', () => {
  const boss = { id: 'm', status: 'working', can: { steer: true, queue: true } };
  assert.deepEqual(actions(boss).buttons.map((b) => b.when), ['now', 'done']);
  assert.deepEqual(actions({ ...boss, can: { queue: true } }).buttons.map((b) => b.text), ['Send when done']);
  const who = (r) => r.buttons.map((b) => [b.text, b.to]);
  assert.deepEqual(who(actions({ id: 'm/1', status: 'working', can: {} }, boss)), [['Ask its manager', 'm'], ['Pass on to it', 'm']]);
  assert.deepEqual(who(actions({ id: 'm/1', status: 'working', can: { steer: true } }, boss)), [['Steer now', 'm/1'], ['Ask its manager', 'm']]);
  assert.deepEqual(actions({ id: 'x', status: 'alert', ask: { id: 1 }, can: {}, why: 'Connect it.' }), { kind: 'none', why: 'Connect it.' });
  for (const status of ['question', 'input', 'alert']) {
    const r = actions({ id: 'x', status, ask: { id: 1 }, can: { answer: true, steer: true } });
    assert.deepEqual([r.kind, r.buttons.length], ['answer', 1], 'a message is possible next to the answer');
  }
  // Stuck without a question to show: there is still a box to type in.
  assert.equal(actions({ id: 'x', status: 'alert', ask: null, can: { queue: true } }).kind, 'message');
  // Anyone with nothing to do gets a task box, even when a new agent has to do the work.
  for (const status of ['idle', 'done', 'error']) assert.deepEqual(actions({ id: 'x', status, can: { send: true } }), { kind: 'task', to: 'x', can: true, why: '' });
  assert.deepEqual(actions({ id: 'x', status: 'idle', can: {}, why: 'Connect it.' }), { kind: 'task', to: 'x', can: false, why: 'Connect it.' });
});

test('looks: no twins in a room or, while there are looks left, in a provider, and nobody ever changes', () => {
  const agents = Array.from({ length: 30 }, (_, i) => ({ id: 'a' + i, provider: i % 3 ? 'anthropic' : 'openai', parentId: i % 5 && i > 5 ? 'a' + (i - (i % 5)) : null, startedAt: i }));
  const saved = {}, n = 8;
  assignLooks(saved, agents.slice(0, 10), n);
  for (const p of ['anthropic', 'openai']) { const worn = agents.slice(0, 10).filter((a) => a.provider === p).map((a) => saved[a.id]); assert.equal(new Set(worn).size, worn.length); }
  const before = { ...saved };
  assert.ok(assignLooks(saved, [...agents].reverse(), n));
  for (const id in before) assert.equal(saved[id], before[id]);
  for (const boss of agents.filter((a) => !a.parentId)) {
    const room = agents.filter((a) => (a.parentId === boss.id || a === boss) && a.provider === 'anthropic').map((a) => saved[a.id]);
    assert.equal(new Set(room).size, room.length);
  }
  assert.equal(assignLooks(saved, agents, n), false);
  // Forty alone in their rooms: nobody looks like any of the seven before them.
  const many = Array.from({ length: 40 }, (_, i) => ({ id: 'z' + i * 7, provider: 'p', startedAt: i })), worn = {};
  assignLooks(worn, many, n);
  many.forEach((a, i) => assert.ok(!many.slice(Math.max(0, i - n + 1), i).some((b) => worn[b.id] === worn[a.id]), `twin of ${a.id}`));
});

test('time of day', () => {
  assert.deepEqual([0, 1, 4, 5, 7, 12, 17, 19, 21, 23].map(phaseAt), ['night', 'latenight', 'latenight', 'dawn', 'morning', 'afternoon', 'dusk', 'evening', 'night', 'night']);
});

test('the model picker lists what works here, and the same model once per way to run it', () => {
  const model = { id: 'm1', label: 'Model One' };
  const state = { providers: [
    { id: 'a', label: 'A', options: [{ harness: 'h', account: '', label: 'H', ready: true, models: [model] }, { harness: 'o', account: 'x', label: 'O, X', ready: true, models: [model] }, { harness: 'z', account: '', label: 'Z', ready: false, why: 'Install Z.', models: [model] }] },
    { id: 'b', label: 'B', options: [{ harness: 'b', account: '', label: 'Bee', ready: true, models: [] }] }] };
  assert.deepEqual(modelEntries(state, ['a', 'b']).map((e) => `${e.label} ${e.quiet}`), ['Model One via H', 'Model One via O, X', 'Bee auto via Bee']);
  const usual = { provider: 'a', harness: 'h', account: '', model: '' };
  assert.equal(modelEntries(state, ['a'], { using: [usual] })[0].label, 'H auto');
  assert.equal(readRoute(state, { provider: 'a', harness: 'z', account: '', model: 'm1' }).why, 'Install Z.');
  assert.equal(readRoute(state, usual).why, '');
});

test('a reply stays unread until its agent is looked at', () => {
  const read = {}, a = { id: 'a', status: 'done', line: 'Hi' }, old = { id: 'b', status: 'idle', line: 'Old' };
  markRead(read, [a, old], null);
  assert.deepEqual([unread(read, a), unread(read, old)], [true, false]);
  markRead(read, [a], 'a');
  assert.equal(unread(read, a), false);
  assert.equal(unread({}, { ...a, parentId: 'm' }), false, 'an employee needs no reading before it leaves');
  markRead(read, [{ ...a, status: 'working' }], null);
  assert.equal(unread(read, a), true); // the same words again are a new reply
});

test('usage: how full, how much is left and when it auto-compacts, and what a tool does not say is said', () => {
  assert.equal(contextUsed({ context: 90, window: 200 }), 45);
  assert.equal(contextUsed({ context: 90 }), null);
  assert.deepEqual(contextLines({ context: 50_000, window: 200_000, compact: 167_000 }), ['50K tokens in the chat now', '150K left of 200K', 'Auto-compacts at about 167K, 117K from now']);
  assert.match(contextLines({ context: 170_000, window: 200_000, compact: 167_000 })[2], /soon$/);
  assert.equal(contextLines({ context: 90 })[1], 'Its tool does not say how many fit.');
  assert.equal(contextLines(null).length, 1);
});
test('skills: "/pony" finds ponytail:ponytail first', () => {
  const items = ['design:ux-copy', 'ponytail:ponytail-review', 'ponytail:ponytail', 'happy-pony'].map((name) => ({ id: name, name }));
  assert.deepEqual(matching(items, 'ponytail').map((s) => s.name), ['ponytail:ponytail', 'ponytail:ponytail-review']);
  assert.deepEqual(matching(items, 'pony').map((s) => s.name), ['ponytail:ponytail', 'ponytail:ponytail-review', 'happy-pony']);
  assert.equal(matching(items, 'zzz').length, 0);
});

test('tower: nobody changes floors when others come and go', () => {
  const t = themes[0], a = (id, more) => ({ id, provider: PROVIDERS[0], folder: 'x', project: 'x', startedAt: id.length, place: 'desk', ...more });
  const seat = makeSeating(), run = (list, was) => fit(tower, seat(list, PROVIDERS), t.scale, setup(t, true, 1440, 833), { step: 0.5, was });
  const list = [a('boss'), ...Array.from({ length: 24 }, (_, i) => a(`boss/${i}`, { parentId: 'boss' }))];
  const floorOf = (out) => new Map(out.workers.filter((w) => w.id.startsWith('boss')).map((w) => [w.id, out.stays.get(`${PROVIDERS[0]} ${w.id}`)]));
  const first = run(list), was = floorOf(first);
  assert.ok(new Set(was.values()).size > 1, 'needs two floors');
  for (const next of [list.filter((x) => x.id !== 'boss/0'), [...list, a('other')]]) {
    const out = run(next, first.stays);
    for (const [id, n] of floorOf(out)) if (was.has(id)) assert.equal(n, was.get(id), id);
  }
});
