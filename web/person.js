// The person in the developer room: the parts of web/developer.json (made by art/developer.py) in the user's colours, the way
// each theme draws its own people. mac/App/Person.swift follows the same rules.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const luma = (c) => (3 * c[0] + 4 * c[1] + 2 * c[2]) / 9;
const gap = (a, b) => Math.sqrt((3 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 2 * (a[2] - b[2]) ** 2) / 9);
const times = (c, r, g = r, b = r) => [r, g, b].map((k, i) => Math.min(255, Math.round(c[i] * k))), pale = (c, t) => c.map((v) => Math.round(v + (255 - v) * t));
const near = (c, list) => { // the hue counts more than the light
  const far = (p) => { const up = (luma(p) - luma(c)) / 2; return gap(p, c.map((v) => v + up)); };
  return list.map(rgb).reduce((a, b) => (far(b) < far(a) ? b : a));
};

// What the letters of a layer are painted with, m, and what those of the cloth turn into where its pattern falls, other.
// o outline, k eye, s skin, t its shadow, u its light, a the colour of the part, b its shade or lines, c its light, d the second
// colour, e hair where it meets the skin. 'gear' and 'boots' are what a theme adds, in its own colours.
function colours(t, look, layer) {
  if (layer === 'gear' || layer === 'boots') return { m: Object.fromEntries(Object.entries(t.gear).map(([k, v]) => [k, rgb(v)])) };
  const ink = rgb(t.ink), ground = t.ground && rgb(t.ground), hairy = ['hairBack', 'hair', 'beard'].includes(layer); // a theme with a ground draws lines
  const tone = (c) => (ground ? (luma(c) < 50 ? ground : Math.min(...c) > 200 ? ink : hairy ? c : times(c, Math.max(1, 160 / luma(c)))) : luma(c) <= luma(ink) ? ink : t.palette ? near(c, t.palette) : c);
  const shade = (c) => (t.shade?.[hex(c)] ? rgb(t.shade[hex(c)]) : luma(c) < 60 ? pale(c, 0.2) : times(c, 0.7));
  const skin = t.skins ? near(rgb(look.skin), t.skins) : rgb(look.skin);
  const eye = ground ? (gap(ink, skin) >= gap(ground, skin) ? ink : ground) : gap(ink, skin) >= 50 ? ink : tone(pale(skin, 0.7));
  const role = (c) => {
    const a = tone(c), b = ground ? (`${a}` === `${ink}` ? ground : ink) : tone(shade(a));
    return ground ? { a, b } : { a, b: `${b}` !== `${a}` ? b : tone(times(a, 0.5)), c: tone(pale(a, 0.3)) };
  };
  const m = { o: ink, k: eye, s: skin, ...(!ground && { t: tone(t.shade ? shade(skin) : times(skin, 0.83, 0.76, 0.74)), u: tone(pale(skin, 0.3)) }) };
  if (layer === 'glasses') {
    const c = rgb(look.glasses.color), fits = (k) => gap(k, skin) >= 60;
    if (ground) return { m: { ...m, a: fits(c) ? c : eye } };
    const a = [c, shade(c), pale(c, 0.35), pale(c, 0.6), times(c, 0.5)].map(tone).find(fits) ?? eye;
    return { m: { ...m, a, c: tone(pale(a, 0.3)) } };
  }
  if (layer === 'top' || layer === 'bottom') {
    const apart = (c, other) => (t.palette && `${c.a}` === `${other}` ? role(c.b) : c); // few colours: two of the user's may come out as one
    const own = role(rgb(look[layer].color)), main = layer === 'bottom' ? apart(own, tone(rgb(look.top.color))) : own;
    const other = apart(role(rgb(look[layer].second)), main.a);
    return { m: { ...m, ...main, d: other.a }, other };
  }
  if (layer === 'shoes') return { m: { ...m, ...role(rgb(look.shoes)) } };
  const hair = { ...m, ...role(rgb(look.hair.color)) };
  if (!ground) hair.e = gap(hair.a, skin) >= 36 ? hair.a : hair.b;
  return { m: hair };
}

const PATTERN = { stripes: (x, y) => y % 2 === 0, checks: (x, y) => ((x >> 1) + (y >> 1)) % 2 === 0, dots: (x, y) => y % 2 === 0 && (x + y) % 4 === 0 };

// One frame: { w, h, data } in the pixels of the drawing, or { w, h, svg } for Line Art.
export function person(art, theme, look, frame = 0) {
  const id = art.themes[theme] ? theme : 'original', t = art.themes[id], { size: [w, h], parts } = art.sets[t.set], data = t.ground ? null : new Uint8ClampedArray(w * h * 4);
  let svg = '';
  for (const layer of art.order) {
    const kind = { hairBack: look.hair.kind, hair: look.hair.kind, beard: look.beard, glasses: look.glasses.kind, top: look.top.kind, bottom: look.bottom.kind, gear: id, boots: id }[layer] ?? 'all';
    const pattern = look[layer]?.pattern, part = parts[layer]?.[`${kind} ${pattern}`] ?? parts[layer]?.[kind], down = art.still.includes(layer) ? 0 : t.shift[frame];
    if (!part) continue;
    const { m, other } = colours(t, look, layer), falls = PATTERN[pattern];
    if (!data) { svg += `<g transform="translate(.5 ${down + 0.5})">${part[0].replace(/\{(.)\}/g, (_, c) => hex(m[c]))}</g>`; continue; }
    part.forEach((row, y) => { if (y + down < h) for (let x = 0; x < row.length; x++) if (row[x] !== '.') data.set([...((falls?.(x, y) && other[row[x]]) || m[row[x]]), 255], ((y + down) * w + x) * 4); });
  }
  return data ? { w, h, data } : { w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none" stroke="${t.ink}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>` };
}
