import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('every cat frame is a whole picture in colours every coat has', () => {
  const c = JSON.parse(readFileSync(new URL('../../web/cat.json', import.meta.url)));
  for (const coat of Object.values(c.coats)) for (const f of c.frames) {
    assert.equal(f.length, 13);
    for (const row of f) { assert.equal(row.length, 16); for (const ch of row) assert.ok(ch === '.' || { ...c.colours, ...coat }[ch], ch); }
  }
  assert.ok(c.seq.every((i) => c.frames[i]));
});
