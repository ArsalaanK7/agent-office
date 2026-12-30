// Lays out many made-up crews with web/layout.js and prints them with what came out, for check.swift to do the same: see run.sh.
import fs from 'node:fs';
import { fit, office, sizesOf, tower } from '../../web/layout.js';
import { makeSeating, only, roll } from '../../web/logic.js';

const read = (path) => JSON.parse(fs.readFileSync(new URL(`../../web/themes/${path}`, import.meta.url)));
const themes = read('index.json').map(({ id }) => read(`${id}/theme.json`)), PROVIDERS = ['p0', 'p1', 'p2', 'p3', 'p4'];
let seed = 7;
const random = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const pick = (list) => list[random(list.length)];

// The crews of web/layout.test.js. mix 0: managers only, all in one folder.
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
// And ones without any pattern: unknown providers, no folder, employees of employees, managers at another table than their crew.
let born = 0;
function someone(list) {
  const i = born++, boss = list.length && random(10) < 5 ? pick(list) : null, folder = pick([null, 'a', 'b', 'c', 'a long name']), place = pick(['desk', 'desk', 'desk', 'desk', 'break', 'meeting']);
  return { id: `r${i}`, provider: pick([...PROVIDERS, 'unknown']), folder, project: folder ?? '', parentId: boss?.id ?? null, startedAt: random(4) ? 1000 + i : 1000, status: pick(['working', 'thinking', 'question', 'idle', 'done', 'error', 'input', 'alert', 'working', 'idle']), place, table: place === 'meeting' ? pick(['t1', 't2', 't3', 't4']) : null };
}
const crowd = (n) => { const list = []; while (list.length < n) list.push(someone(list)); return list; };
function later(list) {
  const out = list.filter(() => random(9)).map((a) => (random(5) ? a : { ...a, status: pick(['working', 'idle', 'question']), place: pick(['desk', 'break']) }));
  for (let n = random(3); n; n--) out.push(someone(out));
  return out;
}

const setup = (t, isTower, px, py) => (s) => {
  const size = sizesOf(t.props), W = t.workers, dims = ({ w, h }) => ({ w, h });
  return {
    w: Math.floor(px / s), h: Math.floor(py / s), head: Math.ceil(38 / s), tag: Math.ceil(30 / s), tag2: Math.ceil(52 / s), name: Math.ceil(47 / s), minRoom: Math.ceil(188 / s), size, seats: t.meeting.seats,
    box: { boss: dims(W.boss), helper: dims(W.helper), rest: dims(W.rest), meet: dims(W.meet), desk: { w: Math.max(size.front[0], W.boss.w + 4), h: W.boss.h + 3 }, plus: { w: Math.ceil(48 / s), h: Math.ceil(38 / s) } },
    ...(isTower ? t.tower : t.office),
  };
};
const box = (b) => [b.x, b.y, b.w, b.h];
const flat = (m) => ({
  s: m.s, w: m.w, h: m.h, ground: m.ground ?? 0, ok: m.ok, need: m.need, cost: m.cost ?? -1, kept: !!m.kept, wall: m.o.wall ?? 0, building: m.building ? box(m.building) : [],
  boxes: m.boxes.map((b) => [b.id, b.kind, b.room ?? '', b.provider ?? '', !!b.alone, b.floor ?? 0, !!b.first, ...box(b)]),
  workers: m.workers.map((w) => [w.id, w.kind, !!w.flip, ...box(w)]), tables: m.tables.map((t) => [t.id, ...box(t)]), props: m.props.map((p) => [p.name, ...box(p)]), lifts: (m.lifts ?? []).map(box),
  signs: m.signs.map((g) => [g.id, g.kind, g.room ?? '', g.provider ?? '', g.name ?? '', g.inner ?? '', g.text ?? '', g.more ?? 0, !!g.bare, g.button !== false, !!g.center, g.n ?? 0, ...box(g)]),
});

const cases = [];
let spent = 0;
function add(theme, world, [px, py], groupBy, split, steps, step = 0.5) {
  const t = themes[theme % themes.length], seating = makeSeating();
  let last = null, was = '', stays = null;
  const out = steps.map(({ agents, big = '' }) => {
    const seats = seating(agents, PROVIDERS, groupBy, split), crew = (big && only(seats, big)) || seats, all = !!big && crew !== seats, from = performance.now();
    last = fit({ office, tower }[world], crew, t.scale, setup(t, world === 'tower', px, py), { step, all, last: was === big ? last : null, was: all ? null : stays });
    if (!all && last.stays) stays = last.stays;
    was = big;
    const ms = performance.now() - from;
    spent += ms;
    return { ms, order: roll(seats), seats: { rooms: seats.rooms, meetings: seats.meetings, rest: seats.rest }, lay: flat(last) };
  });
  cases.push({ theme: t.id, world, px, py, groupBy, split, step, steps, out });
}
const windows = [[390, 700], [644, 701], [1020, 833], [1440, 833], [2140, 1300]], GROUPS = [['provider', true], ['folder', true], ['folder', false]];
for (const world of ['office', 'tower']) {
  for (const t of themes.keys()) for (const n of [0, 1, 3, 10, 20]) for (const mix of n ? [0, 1, 2] : [0]) add(t, world, windows[2 + ((t + n + mix) % 2)], ...GROUPS[(t + mix) % 3], [{ agents: people(n, mix, 5) }], (t + mix) % 3 ? 0.5 : 1);
  windows.forEach((w, i) => { for (const n of [2, 7, 14]) for (const g of GROUPS) add(i + n, world, w, ...g, [{ agents: crowd(n) }]); });
  windows.forEach((w, i) => { for (const mix of [1, 2]) add(i + mix, world, w, ...GROUPS[(i + mix) % 3], [{ agents: people(40, mix, 5) }]); }); // too full in the small ones
  for (let i = 0; i < 12; i++) { // people come and go, and the picture on screen should stay as it is
    const steps = [{ agents: crowd(4 + i) }];
    for (let k = 0; k < 5; k++) steps.push({ agents: later(steps.at(-1).agents) });
    add(i, world, windows[i % 5], ...GROUPS[i % 3], steps);
  }
  for (let n = 1; n <= 40; n++) add(n, world, windows[n % 5], ...GROUPS[n % 3], [{ agents: crowd(n) }], n % 4 ? 0.5 : 1); // every size of crew
  for (const [i, g] of GROUPS.entries()) { // one room alone, and back again
    const agents = people(24, 2, 3), seats = makeSeating()(agents, PROVIDERS, ...g);
    add(i, world, windows[2], ...g, [{ agents }, ...['break', 'meeting', ...seats.rooms.map((r) => r.id)].map((big) => ({ agents, big })), { agents }]);
  }
}
console.error(`${cases.length} cases, ${cases.reduce((n, c) => n + c.steps.length, 0)} layouts, ${Math.round(spent)} ms in JavaScript`);
fs.writeFileSync(process.argv[2], JSON.stringify({ providers: PROVIDERS, cases }));
