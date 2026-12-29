// The look of the developer in the developer room.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { createSettings } from '../settings.js';
import { tempDir } from '../pretend/helpers.js';

const dirs = [], temp = () => (dirs.push(tempDir()), dirs.at(-1));
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

test('one part of the developer keeps the rest, and only known kinds and colours are taken', () => {
  const dir = temp(), s = createSettings(dir), usual = structuredClone(s.values.developer);
  assert.deepEqual([usual.hair.kind, usual.top.kind, usual.bottom.kind, usual.beard, usual.glasses.kind], ['waves', 'hoodie', 'jeans', 'none', 'none']);
  s.set({ developer: { glasses: { kind: 'round' } } });
  s.set({ developer: { beard: 'goatee', top: { color: '#ABCDEF' } } });
  const now = createSettings(dir).values.developer;
  assert.deepEqual(now, { ...usual, glasses: { ...usual.glasses, kind: 'round' }, beard: 'goatee', top: { ...usual.top, color: '#ABCDEF' } });
  for (const bad of [null, 'x', { hat: 'cap' }, { skin: 'red' }, { skin: '#12345' }, { beard: 'long' }, { hair: 'curls' }, { hair: { kind: 'mohawk' } }, { top: { kind: 'jeans' } }, { top: { size: 1 } }, { bottom: { pattern: 'zigzag' } }, { shoes: { color: '#000000' } }, { glasses: { toString: '#000000' } }]) {
    assert.throws(() => s.set({ developer: bad }), /look/, JSON.stringify(bad));
  }
  assert.deepEqual(s.values.developer, now);
});

test('a saved look with something missing or wrong takes the default for that part', () => {
  const dir = temp(), usual = createSettings(dir).values.developer;
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ developer: { skin: '#000000', hair: { kind: 'curls' }, top: { kind: 'kilt', color: '#111111', hat: 1 }, beard: 7 } }));
  assert.deepEqual(createSettings(dir).values.developer, { ...usual, skin: '#000000', hair: { ...usual.hair, kind: 'curls' }, top: { ...usual.top, color: '#111111' } });
});
