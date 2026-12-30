// The look of the developer in the developer room.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { createSettings } from '../settings.js';
import { tempDir } from '../pretend/helpers.js';
import { person } from '../../web/person.js';

const dirs = [], temp = () => (dirs.push(tempDir()), dirs.at(-1));
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

test('one part of the developer keeps the rest, and only known kinds and colours are taken', () => {
  const dir = temp(), s = createSettings(dir), usual = structuredClone(s.values.developer);
  assert.deepEqual([usual.hair.kind, usual.top.kind, usual.bottom.kind, usual.beard, usual.glasses.kind], ['waves', 'hoodie', 'jeans', 'none', 'none']);
  s.set({ developer: { glasses: { kind: 'round' } } });
  s.set({ developer: { beard: 'goatee', top: { color: '#ABCDEF' } } });
  const now = createSettings(dir).values.developer;
  assert.deepEqual(now, { ...usual, glasses: { ...usual.glasses, kind: 'round' }, beard: 'goatee', top: { ...usual.top, color: '#ABCDEF' } });
  for (const bad of [null, 'x', { hat: 'cap' }, { who: 'cat' }, { skin: 'red' }, { skin: '#12345' }, { beard: 'long' }, { hair: 'curls' }, { hair: { kind: 'mohawk' } }, { top: { kind: 'jeans' } }, { top: { size: 1 } }, { bottom: { pattern: 'zigzag' } }, { shoes: { color: '#000000' } }, { glasses: { toString: '#000000' } }]) {
    assert.throws(() => s.set({ developer: bad }), /look/, JSON.stringify(bad));
  }
  assert.deepEqual(s.values.developer, now);
});

test('a saved look with something missing or wrong takes the default for that part', () => {
  const dir = temp(), usual = createSettings(dir).values.developer;
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ developer: { skin: '#000000', hair: { kind: 'curls' }, top: { kind: 'kilt', color: '#111111', hat: 1 }, beard: 7 } }));
  assert.deepEqual(createSettings(dir).values.developer, { ...usual, skin: '#000000', hair: { ...usual.hair, kind: 'curls' }, top: { ...usual.top, color: '#111111' } });
});

// ---- the drawing
const read = file => JSON.parse(fs.readFileSync(new URL(`../../web/${file}`, import.meta.url)));
const art = read('developer.json'), themes = read('themes/index.json').map(t => t.id), usual = createSettings(temp()).values.developer;
const with_ = change => ({ ...usual, ...change }), drawn = (theme, look, frame) => { const p = person(art, theme, look, frame); return p.svg ?? Buffer.from(p.data).toString('hex'); };
const SKINS = ['#f7d7c4', '#f0c2a0', '#e0ac69', '#c68642', '#a86f3d', '#8d5524', '#6b3f1f', '#4a2c17'];

test('every theme draws the developer, at the size the room keeps and in step with its agents', () => {
  for (const id of themes) {
    const { workers } = read(`themes/${id}/theme.json`), { set, fine, shift } = art.themes[id], { size } = art.sets[set];
    assert.ok(size[0] / fine <= Math.ceil(workers.boss.h * 3 / 5) && size[1] / fine <= Math.ceil(workers.boss.h * 4 / 5), `${id}: larger than its place`);
    assert.equal(shift.length, workers.frames, id);
    for (const who of ['person', 'duck', 'robot']) assert.notEqual(drawn(id, with_({ who }), 0), drawn(id, with_({ who }), shift.length - 1), `${id}: the ${who} stands still`);
  }
});

test('every choice of a part looks like no other, in every theme', () => {
  const cloth = (part, kinds) => kinds.map(kind => with_({ [part]: { ...usual[part], kind } })), patterns = part => ['plain', 'stripes', 'checks', 'dots'].map(pattern => with_({ [part]: { ...usual[part], pattern } }));
  const choices = {
    who: ['person', 'duck', 'robot'].map(who => with_({ who })),
    hair: ['waves', 'curls', 'crop', 'buzz', 'bob', 'long', 'bun', 'none'].map(kind => with_({ hair: { ...usual.hair, kind } })), beard: ['none', 'goatee', 'full'].map(beard => with_({ beard })),
    glasses: ['none', 'round', 'square', 'browline'].map(kind => with_({ glasses: { ...usual.glasses, kind } })), top: cloth('top', ['hoodie', 'shirt', 'sweater']), bottom: cloth('bottom', ['jeans', 'slacks', 'skirt']), 'top pattern': patterns('top'), 'bottom pattern': patterns('bottom'),
  };
  for (const id of themes) for (const [name, looks] of Object.entries(choices)) assert.equal(new Set(looks.map(l => drawn(id, l))).size, looks.length, `${id}: ${name}`);
});

test('the skin tone changes the face, hands and bare legs in every theme, and eyes, glasses, hair and beard stay apart from it', () => {
  const far = (a, b) => Math.sqrt((3 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 2 * (a[2] - b[2]) ** 2) / 9), rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  for (const id of themes) {
    const { set, palette } = art.themes[id], { parts, size: [w] } = art.sets[set], looks = SKINS.map(skin => with_({ skin, bottom: { ...usual.bottom, kind: 'skirt' }, hair: { kind: 'crop', color: '#1b1626' } }));
    // Themes with few colours have fewer skins, but light, middle and dark differ in each.
    assert.ok(new Set(looks.map(l => drawn(id, l))).size >= (palette ? 3 : SKINS.length), `${id}: skins look the same`);
    if (set === 'line') { for (const part of ['head', 'top', 'bottom']) assert.match(Object.values(parts[part]).at(-1)[0], /\{s\}/, `${id}: no skin in the ${part}`); continue; }
    const cell = (l, part, letters) => { const rows = parts[part][{ head: 'all', beard: l.beard }[part] ?? l[part].kind], y = rows.findIndex(r => [...letters].some(c => r.includes(c))), x = [...rows[y]].findIndex(c => letters.includes(c)), { data } = person(art, id, l); return [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 3)]; };
    for (const l of looks) {
      const at = `${id}, ${l.skin}`, skin = cell({ ...l, hair: { ...l.hair, kind: 'none' } }, 'head', 's');
      assert.deepEqual(cell(l, 'bottom', 's'), skin, `${at}: legs`);
      assert.deepEqual(cell(l, 'top', 's'), skin, `${at}: hands`);
      assert.ok(far(cell(l, 'head', 'k'), skin) >= 45, `${at}: eyes`);
      for (const color of ['#1b1626', '#f6f2e4', '#a8463c', l.skin]) for (const kind of ['round', 'square', 'browline']) assert.ok(far(cell({ ...l, glasses: { kind, color } }, 'glasses', 'a'), skin) >= 45, `${at}: ${kind} glasses in ${color}`);
      if (far(rgb(l.skin), [27, 22, 38]) >= 90) assert.ok(cell({ ...l, glasses: { kind: 'square', color: '#18151a' } }, 'glasses', 'a').every(v => v < 75), `${at}: black glasses are not dark`);
      for (const beard of ['goatee', 'full']) assert.notDeepEqual(cell({ ...l, beard }, 'beard', 'o'), skin, `${at}: ${beard} beard`); // its outline, whatever colour the hair has
    }
  }
});
