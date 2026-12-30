// Pure geometry for both worlds, in art pixels. No DOM, so node can test it.
// crew = what makeSeating() in logic.js returns
// o = { w, h      visible area; w is never exceeded
//       head      height of a room's sign, tag of a one-line name, tag2 of a name with its folder under it, name of a manager's with what it does under it (office)
//       minRoom   narrowest space that still fits a readable name
//       box       { boss, helper, rest, meet, desk, plus } sizes { w, h }
//       size      { <prop>: [w, h] }
//       seats     the theme's places at a table: [[x from the table's left edge, faces left]]
//       all       true for a maximised room: no front desk or break room around it
//       last      the cuts of the picture on screen, so that small changes stay small
//       most      tower: how high it may get by scrolling
//       ...the theme's office or tower settings }
// Both return { w, h, ok: does it fit in what is allowed (the window, o.most), boxes, workers, tables, signs, props, cuts }.
const EDGE = 3, GAP = 3, PAD = 3, AIR = 4, STEP = [24, 14], LINES = 14; // LINES: cuts across a box; the whole floor gets a finer grid
const FLOOR = ['plant', 'shelf', 'beanbag', 'lamp', 'cactus'], WALL = ['window', 'art', 'board', 'clock'], ONE = ['sofa', 'fountain', 'coffee', 'game', 'clock', 'door', 'snackbar', 'cooler', 'vending', 'bench', 'aquarium', 'pingpong']; // ONE: a second one in a room looks odd

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const tallest = (list) => Math.max(0, ...list.map((x) => x.h));
const width = (row, gap) => sum(row, (r) => r.w) + gap * (row.length - 1);
const chunks = (list, per) => {
  const n = Math.ceil(list.length / per), out = [];
  for (let i = 0; i < n; i++) out.push(list.slice(Math.round((i * list.length) / n), Math.round(((i + 1) * list.length) / n)));
  return out;
};

function pack(items, full, gap) {
  const rows = [];
  for (const it of items) {
    if (rows.length && width(rows.at(-1), gap) + gap + it.w <= full) rows.at(-1).push(it);
    else rows.push([it]);
  }
  return rows;
}
// At most n rows, about equally full. Null when they do not fit in so few.
function evenPack(items, n, full, gap) {
  if (items.some((x) => x.w > full) || pack(items, full, gap).length > n) return null;
  let low = Math.max(...items.map((x) => x.w)), high = full;
  while (low < high) { const mid = (low + high) >> 1; if (pack(items, mid, gap).length <= n) high = mid; else low = mid + 1; }
  return pack(items, high, gap);
}
function stretch(row, extra) {
  row.forEach((r, i) => { const n = Math.floor(extra / (row.length - i)); r.w += n; extra -= n; });
}

// Lines up workers with as much furniture as fits, up to `most` pieces, evenly spaced over `w`.
// `look` picks the pieces and their side, so rooms differ from each other but not from visit to visit.
function furnish(blocks, names, o, look, w, high, most = 99, seen = new Set(), used = {}) {
  const extras = [];
  let free = w - sum(blocks, (b) => b.w + AIR) - AIR;
  const order = names.map((_, i) => names[(look + i) % names.length]).sort((a, b) => (used[a] ?? 0) - (used[b] ?? 0)); // the pieces the office has fewest of come first
  for (let i = 0; i < names.length * 3 && extras.length < most; i++) {
    // One of each. More of the same only where the floor would otherwise be bare.
    if (i >= names.length && free / (blocks.length + extras.length + 1) < o.box.boss.w * 0.6) break;
    const name = order[i % names.length], s = o.size[name];
    if (!s || s[1] > high || s[0] + AIR > free || name === extras.at(-1)?.name || seen.has(name)) continue;
    if (ONE.includes(name)) seen.add(name);
    extras.push({ name, w: s[0], h: s[1] });
    free -= s[0] + AIR;
  }
  const side = (n) => extras.filter((_, i) => (i + (look >> 3)) % 2 === n);
  const row = [...side(0), ...blocks, ...side(1)];
  let gap = w - sum(row, (b) => b.w), x = 0;
  row.forEach((b, i) => { const g = Math.floor(gap / (row.length + 1 - i)); gap -= g; x += g; b.x = x; x += b.w; });
  return row;
}
// Prop sizes from a theme. Windows come in one version per time of day, all the same size.
export function sizesOf(props) {
  const size = Object.fromEntries(Object.entries(props).map(([k, r]) => [k, r.slice(2)]));
  return { window: size['window.morning'], ...size };
}
const DIRT = 24; // the ground between the front desk's floor and the basement
const LOBBY_FLOOR = ['plant', 'shelf', 'lamp', 'cactus']; // no beanbags at the front desk
const DEV = ['rack', 'board', 'shelf', 'plant'], LOBBY = ['plant', 'shelf', 'cooler', 'coffee', 'vending', 'aquarium', 'lamp', 'cactus'];
// What a shared room always has, however small it is.
const MUST = { break: ['snackbar', 'plant'], dev: ['bench', 'developer', 'plant'], desk: ['plant'], meeting: ['plant'] };
const musts = (id, o) => (MUST[id] ?? ['plant']).map((name) => ({ name, w: o.size[name][0], h: o.size[name][1] }));
// The person in the developer room stands four fifths as tall as a worker with its desk, which holds every set of web/developer.json.
const withDeveloper = (o) => ({ ...o, size: { ...o.size, developer: [Math.ceil((o.box.boss.h * 3) / 5), Math.ceil((o.box.boss.h * 4) / 5)] } });
const seats = (ids, kind, box) => ids.map((id) => ({ id, kind, ...box }));

// Stands lines of workers and furniture in a room, spread over its height. A tall room gets extra lines of furniture.
// `top` is space kept above a line for the names of its people.
function lineUp(out, room, lines, names, o, look) {
  const seen = new Set(lines.flatMap((l) => l.blocks).map((b) => b.name).filter((k) => ONE.includes(k))), rows = [];
  const put = (blocks, high, most, top = 0) => { const used = {};
    for (const { name } of [...out.props, ...rows.flatMap((r) => r.row)]) if (name) used[name] = (used[name] ?? 0) + 1;
    const row = furnish(blocks, names, o, look + rows.length, room.w, high, most, seen, used); if (row.length) rows.push({ row, h: tallest(row) + top }); return tallest(row) + top; };
  let high = room.h - sum(lines, (l) => put(l.blocks, l.h, l.most, l.top));
  // Plants alone only make a line where nothing else fits.
  const more = (list) => {
    const h = Math.max(0, ...list.map((k) => o.size[k]?.[1] ?? 0).filter((n) => n + 0.15 * o.box.boss.h <= high));
    return h && put([], h);
  };
  for (let used; (used = more(names.filter((k) => k !== 'plant')) || (rows.length === lines.length && more(['plant'])));) high -= used;
  let y = room.y;
  rows.forEach(({ row, h }, i) => {
    const g = Math.floor(high / (rows.length + 1 - i));
    high -= g; y += g + h;
    for (const b of row) add(out, { ...b, x: room.x + b.x, y: y - b.h }, o);
  });
}
function add(out, b, o) {
  if (b.name) return out.props.push(b);
  if (b.kind === 'plus') return out.signs.push(b);
  if (b.kind !== 'rest') return out.workers.push(b);
  const { rest } = o.box;
  out.signs.push({ id: b.id, kind: 'seat', x: b.x, y: b.y, w: b.w, h: o.tag2 });
  out.workers.push({ ...b, x: b.x + Math.floor((b.w - rest.w) / 2), y: b.y + b.h - rest.h, ...rest });
}

// ---- Tiles

// Fills w by h with boxes the way tiles do: cut in two along the grid, and each half again. The boxes keep their order, and
// the cheapest cuts win. cost(item, w, h) says how badly a size suits an item; `need` is about how much space it wants.
function tile(items, w, h, cost, last, most = LINES) {
  const nx = Math.max(1, Math.min(most, Math.round((w + GAP) / STEP[0]))), ny = Math.max(1, Math.min(most, Math.round((h + GAP) / STEP[1]))), memo = new Map();
  const line = (i, n, full) => Math.round((i * (full + GAP)) / n), size = (k, n, full) => Math.floor((k * (full + GAP)) / n) - GAP;
  const sums = [0], byId = new Map(items.map((it) => [it.id, it])), solid = items.filter((it) => !it.empty);
  for (const it of solid) sums.push(sums.at(-1) + it.need);
  const one = (it, a, b) => ({ id: it.id, cost: cost(it, size(a, nx, w), size(b, ny, h)) });
  const solve = (i, j, a, b) => {
    const key = ((i * 64 + j) * 512 + a) * 512 + b;
    let best = memo.get(key);
    if (best) return best;
    best = { cost: Infinity };
    if (j - i === 1) best = one(solid[i], a, b);
    else if (size(a, nx, w) * size(b, ny, h) > 0.5 * (sums[j] - sums[i])) {
      const all = sums[j] - sums[i], share = (k) => (sums[k] - sums[i]) / all;
      let ks = Array.from({ length: j - i - 1 }, (_, n) => i + 1 + n);
      if (ks.length > 6) ks = ks.sort((p, q) => Math.abs(share(p) - 0.5) - Math.abs(share(q) - 0.5)).slice(0, 5);
      for (const k of ks) for (const down of [false, true]) {
        const n = down ? b : a, mid = Math.round(n * share(k));
        for (const d of [0, 1, -1, 2, -2, 3, -3]) {
          const at = mid + d;
          if (at < 1 || at >= n) continue;
          const p = down ? solve(i, k, a, at) : solve(i, k, at, b);
          if (p.cost >= Math.min(best.cost, HUGE)) continue; // what does not fit is not worth a closer look
          const q = down ? solve(k, j, a, b - at) : solve(k, j, a - at, b);
          if (p.cost + q.cost < best.cost) best = { cost: p.cost + q.cost, down, at, n, p, q };
        }
      }
    }
    memo.set(key, best);
    return best;
  };
  // The cuts on screen stay while they are nearly as good as the best ones. One gives way a little where a box has outgrown its place.
  const again = (t, a, b) => {
    if (t.id !== undefined) return one(byId.get(t.id), a, b);
    const n = t.down ? b : a, was = Math.round((t.at * n) / t.n);
    let best = { cost: Infinity };
    for (const d of [0, 1, -1]) {
      const at = was + d;
      if (at < 1 || at >= n) continue;
      const p = t.down ? again(t.p, a, at) : again(t.p, at, b), q = p.cost >= HUGE ? p : t.down ? again(t.q, a, b - at) : again(t.q, a - at, b), cost = p.cost + q.cost;
      if (cost < best.cost) best = { cost, down: t.down, at, n, p, q };
      if (best.cost < HUGE) break;
    }
    return best;
  };
  // Those cuts with one more box in them, which takes the place of an empty one or part of the place of another, wherever that
  // costs least, so that the others stay where they are.
  const add = (t, it) => {
    const own = { id: it.id }, here = t ? leaves(t) : [], put = (id, what) => change(t, (l) => (l.id === id ? what(l) : l));
    let best = { cost: HUGE };
    const attempt = (next) => { const { cost } = again(next, nx, ny); if (cost < best.cost) best = { cost, next }; };
    for (const id of here) if (byId.get(id).empty) attempt(put(id, () => own));
    if (!best.next) for (const id of here) for (const down of [false, true]) for (const at of [2, 3, 1]) attempt(put(id, (l) => ({ down, at, n: 4, p: l, q: own })));
    return best;
  };
  // Those cuts with the boxes that are here now, or null. Who left gives its place to its neighbour. If one has outgrown its
  // place by far, that one moves.
  const follow = (t) => {
    t = change(t, (l) => (byId.has(l.id) ? l : null));
    for (const it of solid) if (!t || !leaves(t).includes(it.id)) { t = add(t, it).next; if (!t) return null; }
    if (again(t, nx, ny).cost < HUGE) return t;
    return solid.map((it) => add(change(t, (l) => (l.id === it.id ? null : l)), it)).reduce((x, y) => (y.cost < x.cost ? y : x)).next ?? null;
  };
  let tree = solve(0, solid.length, nx, ny), kept = false;
  const old = last && follow(last);
  if (old) { const now = again(old, nx, ny); if (now.cost < tree.cost + 0.6 * w * h) { tree = now; kept = true; } }
  if (tree.cost >= HUGE) return { cost: tree.cost };
  // The item with `corner` ends up bottom left: a cut that holds it swaps its halves if need be. Sizes, so costs, stay the same.
  const corner = items.find((it) => it.corner)?.id;
  const rects = new Map(), put = (t, a0, b0, a1, b1) => {
    if (t.id !== undefined) return rects.set(t.id, { x: line(a0, nx, w), y: line(b0, ny, h), w: line(a1, nx, w) - GAP - line(a0, nx, w), h: line(b1, ny, h) - GAP - line(b0, ny, h) });
    const first = leaves(t.p).includes(corner), swap = (first || leaves(t.q).includes(corner)) && first === t.down, from = t.down ? b0 : a0, to = t.down ? b1 : a1, mid = swap ? to - t.at : from + t.at;
    const [pa, pz] = swap ? [mid, to] : [from, mid], [qa, qz] = swap ? [from, mid] : [mid, to];
    if (t.down) { put(t.p, a0, pa, a1, pz); put(t.q, a0, qa, a1, qz); }
    else { put(t.p, pa, b0, pz, b1); put(t.q, qa, b0, qz, b1); }
  };
  put(tree, 0, 0, nx, ny);
  return { cost: tree.cost, tree, rects, kept };
}
// A tree of cuts: a box { id }, or { down, at, n, p, q }, cut after `at` of its n lines with p before the cut and q after it.
const leaves = (t) => (t.id !== undefined ? [t.id] : [...leaves(t.p), ...leaves(t.q)]);
// Every box of the tree turned into what f says, null to take it out.
function change(t, f) {
  if (t.id !== undefined) return f(t);
  const p = change(t.p, f), q = change(t.q, f);
  return p && q ? { ...t, p, q } : p ?? q;
}
const HUGE = 1e7;
// Bare floor and awkward shapes cost, and a box that is too small costs more than anything else.
const shape = (w, h, used, over, weight = 1) => {
  if (w < 1 || h < 1 || over > 0) return HUGE * (1 + Math.max(over, 0) + Math.max(0, 1 - w) + Math.max(0, 1 - h));
  const bare = Math.max(0, 1 - used / (w * h)), tall = Math.max(0, h / w - 0.85), flat = Math.max(0, 0.26 - h / w);
  return w * h * (weight * bare * bare + (0.6 + weight) * tall + 4 * Math.max(0, h / w - 1.35) + flat);
};

// ---- Office

// One manager with its employees: beside it as far as they go, or all of them in lines below.
function team(t, o, full, beside) {
  const { boss, helper, plus } = o.box, people = seats(t.helpers, 'helper', helper), each = helper.w + AIR;
  const first = [...(t.boss ? seats([t.id], 'boss', boss) : []), ...(t.more ? [{ id: t.id, kind: 'plus', n: t.more, ...plus }] : [])];
  const fits = (w) => Math.max(0, Math.floor((w - AIR) / each)), near = beside || !first.length ? fits(full - sum(first, (b) => b.w + AIR)) : 0;
  const cols = Math.max(1, Math.min(fits(full), beside ? 99 : Math.max(2, Math.ceil(people.length / 2))));
  const lines = [[...first, ...people.slice(0, near)], ...chunks(people.slice(near), cols)].filter((l) => l.length).map((blocks, i) => ({ blocks, h: tallest(blocks), most: i ? 1 : 3, top: i ? 1 : o.name }));
  return { ...t, lines, w: Math.min(full, Math.max(o.minRoom, ...lines.map((l) => width(l.blocks, AIR) + 2 * AIR))), h: sum(lines, (l) => l.h + l.top) };
}
// Every way to put the desks of one folder in rows of width w.
function rowsOf(f, o, w) {
  const ways = [];
  for (const beside of f.teams.some((t) => t.helpers.length) ? [true, false] : [true]) {
    const teams = f.teams.map((t) => team(t, o, w, beside));
    for (let n = 1; n <= teams.length; n++) {
      const rows = evenPack(teams, n, w, AIR);
      if (rows?.length === n) ways.push({ rows, high: sum(rows, tallest) + 2 * (n - 1), wide: w / Math.max(...rows.map((r) => r.length)), like: teams[0].w / teams[0].h });
    }
  }
  return ways;
}
// Of the ways that fit in h, the one whose spaces are closest to the shape of a desk.
function desks(ways, h) {
  const fits = ways.filter((d) => d.high <= h), odd = (d) => Math.abs(Math.log(d.wide / (h / d.rows.length) / d.like));
  return fits.length ? fits.reduce((x, y) => (odd(y) < odd(x) ? y : x)) : { rows: null, over: Math.min(HUGE, ...ways.map((d) => d.high)) - h };
}
const deskArea = (f, o) => sum(f.teams, (t) => Math.max(o.minRoom, o.box.boss.w + AIR) * (o.box.boss.h + o.name) + (t.helpers.length - (t.boss ? 0 : 1)) * (o.box.helper.w + AIR) * (o.box.helper.h + 2));

// What each kind of box holds: need = about how much space it wants, cost(w, h), and put(out, box) to furnish it.
// A folder's own sign is left out when the provider has only one folder: then its name stands on the provider's sign.
function folderBox(f, o, alone) {
  const known = new Map(), wide = new Map(), { provider } = f, rows = (w) => wide.get(w) ?? wide.set(w, rowsOf(f, o, w)).get(w), head = alone ? 0 : o.tag, used = Math.max(1, deskArea(f, o)), inner = (w, h) => [w - 2 * PAD, h - head - PAD - (alone ? 0 : 1)];
  return {
    id: f.id, need: 1.15 * used + 2 * PAD * o.minRoom + head * o.minRoom,
    cost(w, h) {
      const key = w * 4096 + h, [a, b] = inner(w, h);
      if (!known.has(key)) known.set(key, shape(w, h, used + head * w, a < o.minRoom ? 50 + o.minRoom - a : b < o.box.helper.h ? 50 - b : desks(rows(a), b).over ?? 0));
      return known.get(key);
    },
    put(out, b, room) {
      const [w, h] = inner(b.w, b.h), { rows: lines, high } = desks(rows(w), h);
      out.boxes.push({ id: f.id, kind: 'folder', room, provider, alone, ...b });
      if (!alone) out.signs.push({ id: f.id, kind: 'folder', room, provider, text: f.name, x: b.x + 1, y: b.y + 1, w: b.w - 2, h: o.tag });
      if (!lines) return false;
      let y = b.y + head + (alone ? 0 : 1), spare = h - high;
      lines.map((row) => row.map((t) => ({ ...t }))).forEach((row, i) => {
        const more = Math.floor(spare / (lines.length - i)), rh = tallest(row) + more;
        spare -= more;
        stretch(row, w - width(row, AIR));
        let x = b.x + PAD;
        for (const t of row) {
          const from = out.workers.length, center = t.lines[0].blocks.length < 2;
          lineUp(out, { x, y, w: t.w, h: rh }, t.lines, FLOOR, o, t.look);
          // The name stands right above the manager and may run on over the employees beside it.
          const first = out.workers[from], left = center ? x : Math.max(x, Math.min(first.x, x + t.w - Math.max(o.minRoom, Math.floor(t.w * 0.7))));
          out.signs.push({ id: t.id, kind: 'name', center, x: left, y: first.y - o.name, w: x + t.w - left, h: o.name });
          x += t.w + AIR;
        }
        y += rh + 2;
      });
      return true;
    },
  };
}
function providerBox(r, o) {
  const alone = r.folders.length === 1, boxes = r.folders.map((f) => folderBox(f, o, alone)), memo = new Map();
  const last = o.last?.[r.id]?.tree, side = alone ? 1 : PAD;
  const fill = (w, h) => {
    const key = w * 4096 + h;
    if (!memo.has(key)) memo.set(key, w - 2 * side < o.minRoom || h < o.head + o.box.boss.h ? { cost: HUGE * (100 + Math.max(0, o.minRoom - w) + Math.max(0, o.box.boss.h - h)) } : tile(boxes, w - 2 * side, h - o.head - side, (b, a, c) => b.cost(a, c), last));
    return memo.get(key);
  };
  return {
    id: r.id, provider: r.provider, name: r.name, need: sum(boxes, (b) => b.need) + o.head * o.minRoom,
    cost: (w, h) => fill(w, h).cost + (h / w > 1.1 ? w * h * (h / w - 1.1) : 0),
    put(out, b) {
      const { rects, tree } = fill(b.w, b.h);
      out.boxes.push({ id: r.id, kind: 'room', provider: r.provider, ...b });
      out.signs.push({ id: r.id, kind: 'room', room: r.id, provider: r.provider, name: r.name, inner: alone ? r.folders[0].provider : null, more: r.more ?? 0, text: alone ? r.folders[0].name : '', x: b.x, y: b.y, w: b.w, h: o.head });
      if (!rects) return false;
      out.cuts[r.id] = { tree };
      return boxes.map((f) => { const at = rects.get(f.id); return f.put(out, { ...at, x: at.x + b.x + side, y: at.y + b.y + o.head }, r.id); }).every(Boolean);
    },
  };
}

// A table in the meeting room: people on both sides, facing each other, in the seats the theme gives. The table itself stands
// in front of them. Six at most share one; a larger group gets more tables in a row.
function meeting(m, o) {
  const { meet } = o.box, [tw, th] = o.size.table, groups = chunks(m.people, o.seats.length).map((ids) => {
    const people = ids.map((id, i) => ({ id, x: o.seats[i][0], flip: !!o.seats[i][1] })), left = Math.min(0, ...people.map((p) => p.x));
    return { people, left, w: Math.max(tw, ...people.map((p) => p.x + meet.w)) - left };
  });
  const own = width(groups, AIR);
  return { id: m.id, w: Math.max(o.minRoom, own), h: Math.max(meet.h, th) + o.tag2, put(out, x0, y0, wide) {
    const base = y0 + this.h;
    let x = x0 + Math.floor((wide - own) / 2);
    out.signs.push({ id: m.id, kind: 'table', x: x0, y: y0, w: wide, h: o.tag2 });
    for (const g of groups) {
      for (const p of g.people) out.workers.push({ id: p.id, kind: 'meet', flip: p.flip, x: x + p.x - g.left, y: base - meet.h, ...meet });
      out.tables.push({ id: `${m.id} ${out.tables.length}`, x: x - g.left, y: base - th, w: tw, h: th });
      x += g.w + AIR;
    }
  } };
}
function meetingBox(meetings, more = 0, o) {
  const [plant] = musts('meeting', o), tables = [...meetings.map((m) => meeting(m, o)), { ...plant, put: (out, x, y) => out.props.push({ ...plant, x, y }) }], used = sum(tables, (t) => t.w * t.h) + o.head * o.minRoom;
  const layout = (w, h) => { for (let n = 1; n <= tables.length; n++) { const rows = evenPack(tables, n, w - 2 * PAD, 2 * AIR); if (rows) { const high = sum(rows, tallest) + (rows.length - 1) * AIR; return { rows, high, over: high + o.head + PAD - h }; } } return { over: 50 + tallest(tables) }; };
  return {
    id: 'meeting', need: 1.2 * used, cost: (w, h) => shape(w, h, used, layout(w, h).over, 0.7),
    put(out, b) {
      const { rows, high, over } = layout(b.w, b.h);
      out.boxes.push({ id: 'meeting', kind: 'shared', ...b });
      out.signs.push({ id: 'meeting', kind: 'room', more, x: b.x, y: b.y, w: b.w, h: o.head });
      if (!rows || over > 0) return false;
      let y = b.y + o.head, spare = b.h - o.head - PAD - high;
      const before = out.props.length;
      lineUp(out, { x: b.x + PAD, y, w: b.w - 2 * PAD, h: spare }, [], ['board', 'shelf', 'plant', 'cactus', 'lamp'], o, 0); // furniture behind the tables, if there is a lot of floor
      if (out.props.length > before) { y += spare; spare = 0; }
      rows.forEach((row, i) => {
        const g = Math.floor(spare / (rows.length + 1 - i)), people = row.filter((t) => !t.name), wide = Math.floor((b.w - 2 * PAD - 2 * AIR * (row.length - 1) - sum(row, (t) => (t.name ? t.w : 0))) / people.length);
        spare -= g; y += g;
        const fits = people.every((t) => t.w <= wide);
        let x = b.x + PAD;
        for (const t of row) { const own = fits && !t.name ? wide : t.w; t.put(out, x, y + tallest(row) - t.h, own); x += own + 2 * AIR; }
        y += tallest(row) + AIR;
      });
      return true;
    },
  };
}
// Shared space. What it must have and the sofas stand in as many lines as they need, other furniture in what is left.
function sharedBox(id, blocks, names, more, o, weight) {
  const front = id === 'desk', must = musts(id, o), all = front ? blocks : [...must.slice(0, -1), ...blocks, must.at(-1)], room = ([w, h]) => [w - 2 * PAD, h - o.head - PAD], known = new Map();
  const lines = (w) => { const full = w - 2 * AIR; if (!known.has(w)) known.set(w, evenPack(all, pack(all, full, AIR).length, full, AIR)); return known.get(w); };
  const over = (...size) => {
    const [w, h] = room(size), rows = front || lines(w);
    if (!front) return rows ? sum(rows, tallest) - h : Math.max(...all.map((x) => x.w)) + 2 * AIR - w;
    const [desk] = blocks, [plant] = must; // the plant goes beside the desk or above it
    return Math.max(o.minRoom - w, desk.w - w, desk.h - h, Math.min(desk.w + plant.w + 3 * AIR - w, desk.h + plant.h - h));
  };
  const wish = Math.max(0, ...names.map((k) => o.size[k]?.[1] ?? 0)), high = blocks.length ? tallest(all) : Math.max(wish, tallest(all)); // as tall as the furniture it may get
  const used = Math.max((Math.max(o.minRoom, width(must, AIR) + 2 * AIR) + 2 * PAD) * (o.head + PAD + high), sum(all, (b) => (b.w + AIR) * b.h) + o.minRoom * o.head);
  return {
    id, corner: front, need: used * 1.1, cost: (w, h) => shape(w, h, used, Math.max(over(w, h), front ? 0 : o.minRoom - w + 2 * PAD), weight),
    put(out, b) {
      out.boxes.push({ id, kind: 'shared', ...b });
      out.signs.push({ id, kind: 'room', more, x: b.x, y: b.y, w: b.w, h: o.head });
      if (over(b.w, b.h) > 0) return false;
      const [w, h] = room([b.w, b.h]), r = { x: b.x + PAD, y: b.y + o.head, w, h };
      if (front) { // the desk stays in the corner; furniture stands above it and, from top to bottom, beside it
        const [desk] = blocks, [plant] = must, floor = r.y + h, aside = desk.w + AIR, beside = aside + plant.w + 2 * AIR <= w;
        add(out, { ...desk, x: r.x, y: floor - desk.h }, o);
        if (beside) lineUp(out, { ...r, x: r.x + aside, w: w - aside }, [{ blocks: must, h }], names, o, 1);
        lineUp(out, { ...r, w: beside ? aside : w, h: h - desk.h }, beside ? [] : [{ blocks: must, h: plant.h }], LOBBY_FLOOR, o, 0);
      } else {
        const rows = lines(w), spare = h - sum(rows, tallest);
        lineUp(out, r, rows.map((l, i) => ({ blocks: roomy(l, w, o), h: Math.max(tallest(l), i ? 0 : Math.min(wish, tallest(l) + spare)) })), names, o, 0);
      }
      return true;
    },
  };
}
// Sofas side by side get wider names when there is room for them.
const roomy = (line, w, o) => {
  const rest = line.filter((b) => b.kind === 'rest'), free = w - AIR - sum(line, (b) => (b.kind === 'rest' ? 0 : b.w + AIR)), own = Math.max(rest[0]?.w ?? 0, Math.min(o.minRoom, Math.floor(free / rest.length) - AIR));
  return line.map((b) => ({ ...b, w: b.kind === 'rest' ? own : b.w }));
};
const sofas = (rest, o) => seats(rest.flatMap((f) => f.people), 'rest', { w: Math.max(o.box.rest.w, Math.min(o.minRoom, o.box.rest.w + 14)), h: o.tag2 + o.box.rest.h });
const moreOf = (rest) => sum(rest, (f) => f.more ?? 0);

// A room that emptied stays as bare floor, so that the others do not move. It goes when a new room takes its place, when there
// is no space for it any more, or when the picture is cut anew.
const held = (items, o) => [...items, ...(o.all ? [] : o.last?.top?.rooms ?? []).filter((r) => !items.some((i) => i.id === r.id)).map((r) => emptyBox(r, o))];
function emptyBox({ id, provider, name }, o) {
  const box = sharedBox(id, [], ['plant', 'shelf'], 0, o, 0.35);
  return { ...box, provider, name, empty: true, put(out, b) { const ok = box.put(out, b); Object.assign(out.boxes.at(-1), { provider }); Object.assign(out.signs.at(-1), { provider, name, button: false }); return ok; } };
}

export function office(crew, o) {
  let out = arrange(crew, o);
  if (!out.ok && out.empties) out = arrange(crew, { ...o, last: { ...o.last, top: { ...o.last.top, rooms: [] } } });
  return out.ok || !o.last ? out : arrange(crew, { ...o, last: null });
}
function arrange(crew, given) {
  const o = withDeveloper(given), own = [
    ...crew.rooms.map((r) => providerBox(r, o)),
    ...(crew.meetings.length ? [meetingBox(crew.meetings, crew.tables, o)] : []),
    ...(o.all ? [] : [sharedBox('dev', [], DEV, 0, o, 0.6), sharedBox('desk', seats(['desk'], 'desk', o.box.desk), LOBBY, 0, o, 0.8)]),
    ...(o.all && !crew.rest.length ? [] : [sharedBox('break', sofas(crew.rest, o), [...new Set([...o.breakProps, 'shelf'])], moreOf(crew.rest), o, 0.35)]),
  ];
  const items = held(own, o), w = o.w - 2 * EDGE, h = o.h - o.wall - 2 * EDGE, need = sum(own, (i) => i.need);
  const out = { w: o.w, h: o.h, ok: false, empties: items.length > own.length, need: need / (w * h), boxes: [], workers: [], tables: [], signs: [], props: o.wall ? wallProps(o) : [], cuts: {} };
  if (h < 1 || need > 1.05 * w * h) return out;
  const { cost, tree, rects, kept } = tile(items, w, h, (it, a, b) => it.cost(a, b), o.last?.top?.tree, 20);
  if (cost >= HUGE) return out;
  const here = items.filter((it) => rects.has(it.id)); // not an empty one that a new room took the place of
  out.cuts.top = { tree, rooms: here.map(({ id, provider, name }) => ({ id, provider, name })) };
  out.ok = here.map((it) => { const at = rects.get(it.id); return it.put(out, { ...at, x: at.x + EDGE, y: at.y + o.wall + EDGE }); }).every(Boolean);
  out.cost = cost / (w * h); out.kept = kept;
  return out;
}

// Wall props are drawn as tall as the wall.
function wallProps(o) {
  return furnish([], [...o.wallProps, 'window'], o, 0, o.w, o.wall).map((p) => ({ ...p, y: 0 }));
}

// ---- Tower

// A few things on the wall and the floor where nobody sits.
function decorate(cell, o) {
  const has = (list) => list.map((name) => ({ name, w: o.size[name]?.[0] ?? 0, h: o.size[name]?.[1] ?? 0 })).filter((p) => p.w && p.h <= o.floor);
  const pick = (list, n) => { const all = has(list); return all.length ? all[(cell.look + n) % all.length] : null; };
  // By threes, something on the wall, something on the floor and something on the wall, as often as the space asks for it.
  const sets = Math.max(1, Math.min(4, Math.floor(cell.free / (2 * o.box.boss.w)))) /* free space gets decor sets, denser than before */, some = (n) => [pick(WALL, 2 * n), (cell.look + n) % 3 ? pick(['plant'], 0) : pick(['shelf', 'plant'], cell.look >> 2), pick(WALL, 2 * n + 1)];
  const lounge = cell.must && cell.free > 3.5 * o.box.boss.w ? [...has(['sofa']), pick(['art', 'clock'], 0), ...has(['fountain'])] : []; // a wide front desk is a lobby
  const extras = [...(cell.must ? musts('desk', o) : []), ...lounge, ...Array.from({ length: sets }, (_, n) => some(n)).flat()].filter(Boolean), fits = [];
  for (const p of extras) if (sum([...fits, p], (q) => q.w + (cell.must ? 2 : 3) * AIR) <= cell.free && !fits.some((q) => q.name === p.name && (cell.must || ONE.includes(p.name)))) fits.push(p);
  if (sets === 1) fits.sort((p, q) => WALL.includes(q.name) - WALL.includes(p.name)); // what stands on the floor goes to the far end
  let space = cell.free - sum(fits, (p) => p.w), x = cell.w - cell.free;
  return fits.map((p, i) => { const g = Math.floor(space / (fits.length - i + 1)); space -= g; x += g; const at = { ...p, x }; x += p.w; return at; });
}

// Floors from the bottom up, each a row of cells. The lowest is the basement, under the street: the developer room.
// A folder is one cell with its teams in a line: the manager at the left,
// its employees to its right. Folders of one provider share a floor as long as they fit.
export function tower(crew, given) {
  const o = withDeveloper(given);
  const { boss, helper, plus, desk, rest, meet } = o.box, side = o.lift + 3, full = o.w - 2 * EDGE - side, tall = Math.max(o.floor, boss.h, helper.h, rest.h + o.tag2 - o.tag, meet.h + o.tag2 - o.tag, desk.h); // names in two lines reach down into the room
  const pitch = tall + o.head + o.tag, under = o.all ? 0 : 1, low = under * (tallest(musts('dev', o)) + o.head), street = under ? 1 : o.size.ground[1], dirt = under * DIRT, roof = EDGE + o.size.roof[1]; // low: the least height of the basement; street: what shows below it
  const least = (id) => sum(musts(id, o), (p) => p.w + AIR) + AIR, rests = (floors) => floors.filter((f) => f[0].id === 'break').length;
  const breakNames = [...o.breakProps, 'window'], upstairs = breakNames.filter((k) => k !== 'snackbar'), [plant] = musts('meeting', o);

  const teamCells = (t, inner) => { // a team too long for a floor goes on upstairs
    const first = [...(t.boss ? seats([t.id], 'boss', boss) : []), ...(t.more ? [{ id: t.id, kind: 'plus', n: t.more, ...plus }] : [])], per = (w) => Math.max(0, Math.floor((w - AIR) / (helper.w + AIR)));
    const near = Math.max(first.length ? 0 : 1, per(inner - sum(first, (b) => b.w + AIR))), parts = [[...first, ...seats(t.helpers.slice(0, near), 'helper', helper)]];
    for (const ids of chunks(t.helpers.slice(near), Math.max(1, per(inner)))) parts.push(seats(ids, 'helper', helper));
    return parts.map((blocks) => part(t, blocks, inner));
  };
  const part = (t, blocks, inner) => ({ id: t.id, blocks, look: t.look, w: Math.min(inner, Math.max(o.minRoom, sum(blocks, (b) => b.w + AIR) + AIR)) });
  const folderCell = (r, f) => ({ id: f.id, kind: 'folder', room: r.id, name: r.name, provider: f.provider, text: f.name, w: 0, teams: [] });
  const keyOf = (room, b) => `${room} ${b.kind === 'plus' ? '+' : ''}${b.id}`;
  // Where there was a tower already, everybody stays on their floor. Newcomers, and whoever no longer fits theirs, take free space or a new floor.
  const restack = (inner) => {
    const people = crew.rooms.flatMap((r, i) => r.folders.flatMap((f) => f.teams.flatMap((t) => teamCells(t, Infinity).flatMap((c) => c.blocks).map((b) => ({ r, i, f, t, b, was: o.was.get(keyOf(r.id, b)) })))));
    const fits = (list) => list.length === 1 || new Set(list.map((p) => p.f)).size + sum([...new Set(list.map((p) => p.t))], (t) => part(t, list.filter((p) => p.t === t).map((p) => p.b), inner).w) <= inner;
    const old = new Map(), late = [];
    let moved = 0;
    for (const p of people) {
      if (p.was === undefined) { late.push(p); continue; }
      const floor = old.get(p.was) ?? old.set(p.was, []).get(p.was);
      if (!floor.length || fits([...floor, p])) floor.push(p); else { late.push(p); moved++; }
    }
    const floors = [...old].sort((a, b) => a[0] - b[0]).map(([, list]) => list);
    for (const p of late) {
      const near = (same) => floors.find((list) => list.some(same) && fits([...list, p]));
      let floor = near((q) => q.t === p.t) ?? near((q) => q.f === p.f) ?? near((q) => q.r === p.r);
      // A new project moves in next to the one before it. A provider has its floors to itself.
      if (!floor && !p.r.provider && !floors.some((list) => list.some((q) => q.r === p.r))) floor = near((q) => q.i < p.i && !q.r.provider);
      if (floor) floor.push(p);
      else floors.splice(floors.findLastIndex((list) => list.some((q) => q.i <= p.i)) + 1, 0, [p]);
    }
    const cells = floors.map((list) => crew.rooms.flatMap((r) => r.folders.flatMap((f) => {
      const teams = f.teams.flatMap((t) => { const mine = people.filter((p) => p.t === t && list.includes(p)); return mine.length ? [part(t, mine.map((p) => p.b), inner)] : []; });
      return teams.length ? [{ ...folderCell(r, f), teams, w: sum(teams, (c) => c.w), look: teams[0].look }] : [];
    })));
    return Object.assign(cells, { moved });
  };
  const build = (inner) => {
    const floors = [], couch = sofas(crew.rest, o), perSofa = (w) => Math.max(0, Math.floor((w - AIR) / ((couch[0]?.w ?? rest.w) + AIR)));
    // The front desk at street level and the break room over it, each a full floor. Sofas that do not fit go on upstairs.
    const [bar, green] = musts('break', o), here = perSofa(inner - least('break') + AIR);
    if (under) floors.push([{ id: 'dev', kind: 'shared', w: inner, blocks: musts('dev', o), names: DEV }], [{ id: 'desk', kind: 'shared', w: inner, blocks: seats(['desk'], 'desk', desk) }]);
    if (!o.all || couch.length) floors.push([{ id: 'break', kind: 'shared', w: inner, blocks: [bar, ...couch.slice(0, here), green], names: breakNames }]);
    for (const some of chunks(couch.slice(here), Math.max(1, perSofa(inner)))) floors.push([{ id: 'break', kind: 'shared', w: inner, blocks: some, names: upstairs }]);
    const meets = pack(crew.meetings.map((m) => { const t = meeting(m, o); return { ...t, id: 'meeting', table: m.id, kind: 'shared', meeting: t, w: Math.min(inner, Math.max(t.w + 2 * AIR, o.minRoom)) }; }), inner, 1);
    if (crew.meetings.length) { // its plant stands beside a table or, where no floor has room for it, on one of its own
      const green = plant.w + 2 * AIR, row = meets.find((r) => r.at(-1).meeting && width(r, 1) + green <= inner);
      if (row) { row.at(-1).w += green; row.at(-1).plant = true; } else meets.push([{ id: 'meeting', kind: 'shared', w: inner, blocks: [plant], names: ['plant', 'shelf'] }]);
    }
    floors.push(...meets);
    const shared = floors.length, stays = (all) => Object.assign(all, { stays: new Map(all.slice(shared).flatMap((cells, n) => cells.flatMap((c) => c.teams.flatMap((t) => t.blocks.map((b) => [keyOf(c.room, b), n]))))) });
    if (o.was) { const own = restack(inner); return stays(Object.assign([...floors, ...own], { moved: own.moved })); }
    let floor = null, left = 0;
    const open = () => { floors.push(floor = []); left = inner; };
    for (const r of crew.rooms) {
      // A provider has its floors to itself. There can be many projects, so a small one moves in next to the last.
      if (r.provider || left < sum(teamsIn(r).flatMap((t) => teamCells(t, inner)), (c) => c.w) + r.folders.length) floor = null;
      for (const f of r.folders) {
        const parts = f.teams.flatMap((t) => teamCells(t, inner));
        let cell = null;
        if (!floor || (left < width(parts, 0) + 1 && (width(parts, 0) <= inner || left < parts[0].w + 1))) open();
        for (const p of parts) {
          if (left < p.w + (cell ? 0 : 1) && left < inner) { open(); cell = null; }
          if (!cell) { floor.push(cell = { ...folderCell(r, f), look: p.look }); left -= 1; }
          cell.teams.push(p); cell.w += p.w; left -= p.w;
        }
      }
    }
    return stays(floors);
  };
  // Only as wide as the crew needs: some sky stays beside the tower. Wider only when that saves floors that do not fit.
  const slim = Math.min(full, Math.max(2 * o.minRoom + 1, Math.floor(full * (o.all ? 1 : 0.86))));
  const high = (n) => street + dirt + low + (n - under) * pitch;
  let inner = slim, floors = build(inner);
  // One that scrolls is always full width, so that it does not change back and forth.
  if (floors.moved || high(floors.length) + roof > o.h || rests(floors) > 1 || crew.rooms.some((r) => floors.filter((f) => f[0].room === r.id).length > 1)) { const more = build(full); if (more.length < floors.length || more.moved < floors.moved || o.most) { inner = full; floors = more; } }

  const fits = high(floors.length) <= o.h, ok = fits || high(floors.length) + roof <= (o.most ?? 0), cellar = under * Math.max(low, Math.min(o.floor + o.head, fits ? o.h - street - dirt - (floors.length - under) * pitch : Infinity)), h = Math.max(o.h, high(floors.length) + (fits ? 0 : cellar - low + roof)), w = inner + side, left = Math.floor((o.w - w) / 2), ground = h - street - cellar - dirt; // the basement is as high as a floor when there is height left, or the tower scrolls anyway
  const out = { w: o.w, h, ground, ok, need: high(floors.length) / o.h, stays: floors.stays, cost: !o.all && rests(floors) > 1 ? 1 : undefined, boxes: [], floors: {}, lifts: [], workers: [], tables: [], signs: [], props: [], cuts: {} };
  const named = new Map(); // room -> its lowest floor, which has the button to maximise it
  for (const row of floors) for (const id of new Set(row.map((c) => c.room ?? c.id))) out.floors[id] = (out.floors[id] ?? 0) + 1;
  floors.forEach((cells, n) => {
    const below = n < under, base = below ? ground + dirt + cellar : ground - (n - under) * pitch, top = below ? ground + dirt : base - pitch, y = below ? top + o.head : base - tall;
    if (!below) out.lifts.push({ x: left + 1, y: base - o.floor, w: o.lift, h: o.floor + (n === under ? ground + dirt + cellar - base : 0) }); // the front desk's shaft runs down through the dirt to the basement
    let extra = inner - width(cells, 1), x = left + side - 1;
    cells.forEach((c, i) => {
      const grow = Math.floor(extra / (cells.length - i));
      extra -= grow; c.w += grow;
      const { id, kind, provider } = c, room = c.room ?? id, next = cells[i + 1], last = !next || (next.room ?? next.id) !== room, start = cells[i - 1]?.room !== room; // start: its first box on this floor
      if (!named.has(room)) named.set(room, n);
      const first = last && named.get(room) === n;
      out.boxes.push({ id, kind, room: c.room, provider, x, y: top, w: c.w, h: base - top, floor: y, first: !i });
      out.signs.push({ id: kind === 'folder' && (start || first) ? room : id, kind: kind === 'folder' && !start && !first ? 'folder' : 'room', room: c.room, provider, name: c.name, inner: provider, text: c.text ?? '', bare: kind === 'folder' && !start, button: first, more: first ? crew.rooms.find((r) => r.id === room)?.more ?? (id === 'break' ? moreOf(crew.rest) : id === 'meeting' ? crew.tables ?? 0 : 0) : 0, x, y: top, w: c.w, h: o.head });
      if (c.meeting) {
        const green = c.plant ? plant.w + 2 * AIR : 0;
        c.meeting.put(out, x, base - c.meeting.h, c.w - green);
        if (green) out.props.push({ ...plant, x: x + c.w - green + AIR, y: base - plant.h });
      }
      else if (c.names) { for (const b of furnish(roomy(c.blocks, c.w, o), c.names, o, 0, c.w, below ? base - y : o.floor, 6, new Set(c.blocks.map((b) => b.name).filter((k) => ONE.includes(k))))) add(out, { ...b, x: x + b.x, y: !WALL.includes(b.name) ? base - b.h : below ? y : base - o.floor }, o); }
      else {
        let at = x;
        for (const t of c.teams ?? [{ blocks: c.blocks, w: Math.min(c.w, desk.w + 2 * AIR) }]) {
          let bx = at + AIR;
          for (const b of t.blocks) { add(out, { ...b, x: bx, y: base - b.h }, o); bx += b.w + AIR; }
          if (t.id) out.signs.push({ id: t.id, kind: 'name', x: at + 1, y: y - o.tag, w: t.w - 1 + (t === c.teams.at(-1) ? c.w - (at - x) - t.w : 0), h: o.tag });
          at += t.w;
        }
        const lastTeam = (c.teams ?? [{ blocks: c.blocks }]).at(-1), end = (c.teams ? at - lastTeam.w : x) + sum(lastTeam.blocks, (b) => b.w + AIR) + AIR;
        for (const p of decorate({ w: c.w, free: x + c.w - end, look: c.look ?? 1, must: id === 'desk' }, o)) out.props.push({ ...p, x: x + p.x, y: WALL.includes(p.name) ? base - o.floor : base - p.h });
      }
      x += c.w + 1;
    });
  });
  out.building = { x: left, y: ground - (floors.length - under) * pitch, w, h: (floors.length - under) * pitch + dirt + cellar };
  return out;
}

// ---- Too full

const NOBODY = { crews: [], teams: [], tables: [], sofas: [] };
const teamsIn = (r) => r.folders.flatMap((f) => f.teams), quiet = (x) => !x.hot.length;
// The crew without some of its people. gone = { crews: rooms that show managers only, teams, tables, sofas: who is left out }.
// `more` says how many are missing in each room, on a manager's desk or on the room's sign.
function without(crew, gone) {
  const rooms = crew.rooms.map((r) => {
    let more = 0;
    const folders = r.folders.map((f) => ({ ...f, teams: f.teams.flatMap((t) => {
      if (gone.teams.includes(t.id)) { more++; return []; }
      const helpers = gone.crews.includes(r.id) ? t.helpers.filter((id) => t.hot.includes(id)) : t.helpers, less = t.helpers.length - helpers.length;
      if (t.boss || helpers.length) return [{ ...t, helpers, more: t.boss ? less : 0 }];
      more += less; // employees whose manager sits in another room have no desk to put a "+1" on
      return [];
    }) })).filter((f) => f.teams.length);
    return { ...r, more, folders };
  }).filter((r) => r.folders.length);
  const rest = crew.rest.map((f) => { const people = f.people.filter((id) => !gone.sofas.includes(id)); return { ...f, people, more: f.people.length - people.length }; });
  return { rooms, meetings: crew.meetings.filter((m) => !gone.tables.includes(m.id)), tables: gone.tables.length, rest };
}
// Leaves a few more out, by fixed rules: the room that wants the most space shows managers only, and if it did already, a few
// managers fewer. Who needs the user always stays, then who has the most people at work. Null when nobody else can go.
// `floors`: how many floors each room takes in the tower, where a room on a single floor gives nothing back.
function squeeze(crew, gone, o, floors) {
  const now = without(crew, gone), size = (id, need) => (floors ? floors[id] ?? 0 : need), gives = (id) => !floors || floors[id] > 1;
  const sofas = now.rest.flatMap((f) => f.people), some = (list, part) => list.slice(0, Math.max(1, Math.ceil(list.length * part)));
  const ways = now.rooms.filter((r) => gives(r.id)).map((r) => {
    const teams = teamsIn(r), crews = teams.some((t) => t.helpers.some((id) => !t.hot.includes(id))) && teams.some((t) => t.boss || t.hot.length), idle = teams.filter(quiet).sort((a, b) => a.load - b.load || teams.indexOf(b) - teams.indexOf(a));
    return { need: size(r.id, sum(r.folders, (f) => deskArea(f, o))), gone: crews ? { crews: [r.id] } : teams.length > 1 && idle.length && { teams: some(idle, 0.15).map((t) => t.id) } };
  });
  if (sofas.length > 1 && gives('break')) ways.push({ need: size('break', 2.5 * sofas.length * (o.box.rest.w + AIR) * (o.box.rest.h + o.tag2)), gone: { sofas: some(sofas, 0.2) } }); // 2.5: who works matters more than who rests
  const spare = now.meetings.filter(quiet).reverse();
  if (now.meetings.length > 1 && spare.length && gives('meeting')) ways.push({ need: size('meeting', sum(now.meetings, (m) => { const t = meeting(m, o); return t.w * t.h; })), gone: { tables: some(spare, 0.2).map((m) => m.id) } });
  const most = ways.filter((x) => x.gone).sort((a, b) => b.need - a.need)[0];
  return most ? Object.fromEntries(Object.entries(gone).map(([k, ids]) => [k, [...ids, ...(most.gone[k] ?? [])]])) : null;
}

// Lays a world out as large as everyone fits, or a step smaller when that gives clearly better shaped rooms. If even the
// smallest scale is too large, the scene scrolls a little: a tower up to three windows high, an office floor up to one and a
// half. Then first the wall goes, then people are left out by the rules above, and only then the scene grows further.
// The tower stays at three quarters of the usual scale or more, unless that would leave somebody out. A maximised room shrinks further and scrolls only at the end.
// setup(scale) gives `o`. The scale and height in use are kept until a larger scale or a lower floor fits with room to spare.
export function fit(world, crew, base, setup, { step = 1, all = false, last = null, was = null } = {}) {
  const { lift, box: { boss: { w: desk } } } = setup(base), high = Math.min(Math.round(base * 1.5), Math.floor(240 / desk)), least = Math.min(base, Math.ceil((lift ? 80 : 90) / desk / step) * step); // a manager's desk is 90 to 240 pixels wide, or 80 in the tower, where floors on floors need the height
  const lay = (s, who, more) => { const o = { ...setup(s), all, was, last: last?.s === s ? last.cuts : null, ...more }; return { s, o, crew: who, ...world(who, o) }; };
  const wide = (o) => o.w >= 4 * (EDGE + PAD) + (o.lift ?? 0) + Math.max(o.minRoom, crew.meetings.length && o.size.table[0], o.lift && !all ? sum(musts('dev', withDeveloper(o)), (p) => p.w + AIR) : 0, ...Object.values(o.box).map((b) => b.w)); // the basement is one room
  const tower = lift && !all;
  let low = tower ? Math.max(least, Math.min(high, Math.ceil((base * 0.75) / step) * step)) : least;
  while (low > least && !wide(setup(low))) low -= step;
  const scrolled = !all && last && last.h > setup(last.s).h, spare = (s, h) => lay(s, crew, { h: Math.floor(h * 0.9) }).ok;
  let best = null, score = Infinity;
  for (let s = high; s >= low && (!best || s >= best.top * 0.6); s -= step) {
    const o = setup(s);
    if (!wide(o) || (last && (s > last.s || scrolled) && !spare(s, o.h))) continue;
    const now = lay(s, crew);
    if (!now.ok) continue;
    const top = best?.top ?? s, points = (now.cost ?? 0) + 1 - s / top - (now.kept ? 0.5 : 0);
    if (points < score) { best = now; score = points; }
    best.top = top;
    if (now.cost === undefined) break; // a tower looks the same at every scale, unless a smaller one gets the break room onto one floor
  }
  if (best && (all || tower || best.cost <= 0.4)) return best;
  // Before anybody is left out, or sits in a badly shaped room, the scene gets higher than the window, and the tower also smaller again, down to `least`.
  const end = tower ? least : low, { h } = setup(end), room = all ? {} : tower ? { most: 3 * h } : { h: Math.floor(h * 1.5) }, ways = [];
  if (tower) for (let s = low; s >= least; s -= step) ways.push([s, { most: 3 * setup(s).h }]);
  else if (!all) ways.push([low, { h: Math.floor(h * 1.25) }], [low, room]);
  for (const [s, more] of ways) {
    if (tower ? last && s > last.s && !lay(s, crew, { most: Math.floor(more.most * 0.9) }).ok : last?.s === s && last.h > more.h && !spare(s, more.h)) continue;
    const now = lay(s, crew, more), points = (now.cost ?? 0) - (now.kept ? 0.5 : 0);
    if (!now.ok) continue;
    if (!best || points < score - 0.2) { best = now; score = points; }
    if (score <= 0.35) break; // else a little higher may give much better shaped rooms
  }
  if (best) return best;
  if (tower && was?.size) return fit(world, crew, base, setup, { step, all, last }); // better that people change floors than that anybody is left out
  const bare = (gone) => ({ gone, ...lay(end, without(crew, gone), { ...room, wall: 0 }) });
  let out = bare(NOBODY);
  if (!all) {
    const less = (from) => { const gone = squeeze(crew, from.gone, from.o, from.floors); return gone && bare(gone); };
    for (let now = out; now && !out.ok; now = less(now)) out = now;
    // A few people fewer when that turns a row of narrow rooms into better ones.
    for (let n = 0, now = out; n < 4 && now?.ok && now.cost > 0.5; n++) if ((now = less(now))?.cost < out.cost - 0.2) out = now;
    // Whoever fits in what is left comes back, the busiest first.
    const load = new Map(crew.rooms.flatMap(teamsIn).map((t) => [t.id, t.load]));
    const back = [...[...out.gone.teams].reverse().sort((a, b) => load.get(b) - load.get(a)).map((id) => ['teams', id]), ...[...out.gone.tables].reverse().map((id) => ['tables', id]), ...out.gone.crews.map((id) => ['crews', id]), ...[...out.gone.sofas].reverse().map((id) => ['sofas', id])];
    for (let n = 0, misses = 0; out.ok && n < back.length && misses < 5; n++) {
      const [kind, id] = back[n], now = bare({ ...out.gone, [kind]: out.gone[kind].filter((x) => x !== id) });
      if (now.ok && (now.cost ?? 0) <= Math.max(0.35, out.cost ?? 0)) out = now; else misses++;
    }
  }
  for (let h = out.o.most ?? out.o.h; !out.ok; h = Math.ceil(h * 1.12)) out = lay(end, out.crew, tower ? { most: h } : { h });
  return out;
}

// Puts a box beside its anchor: right, left, below, above. Tries each area in turn, so the first
// one can be the world and the second the whole window. Falls back to the roomier side.
export function place(anchor, size, areas, gap = 12) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  for (const a of areas) {
    const y = clamp(anchor.y, a.y, a.y + a.h - size.h), x = clamp(anchor.x, a.x, a.x + a.w - size.w);
    if (size.h <= a.h) {
      if (anchor.x + anchor.w + gap + size.w <= a.x + a.w) return { x: Math.max(a.x, anchor.x + anchor.w + gap), y };
      if (anchor.x - gap - size.w >= a.x) return { x: Math.min(anchor.x - gap, a.x + a.w) - size.w, y };
    }
    if (size.w <= a.w) {
      if (anchor.y + anchor.h + gap + size.h <= a.y + a.h) return { x, y: Math.max(a.y, anchor.y + anchor.h + gap) };
      if (anchor.y - gap - size.h >= a.y) return { x, y: Math.min(anchor.y - gap, a.y + a.h) - size.h };
    }
  }
  const a = areas.at(-1), onLeft = anchor.x + anchor.w / 2 > a.x + a.w / 2;
  return { x: onLeft ? a.x : Math.max(a.x, a.x + a.w - size.w), y: clamp(anchor.y, a.y, Math.max(a.y, a.y + a.h - size.h)) };
}
