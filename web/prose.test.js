import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocks, diffs, inline } from './prose.js';
import { join, turns } from './chat.js';
import { mostTurns } from './review.js';

test('text: paragraphs, headings, lists, code and tables, and anything odd stays text', () => {
  const kinds = (t) => blocks(t).map((b) => b.kind);
  assert.deepEqual(kinds('Hello\nthere\n\n## Plan\n1. one\n   more\n2. two\n\n- a\n  - b\n\n```js\nconst a = "<b>";\n\n# no heading\n```\nend'), ['text', 'head', 'list', 'list', 'code', 'text']);
  assert.deepEqual(blocks('1. one\n   more\n2. two')[0].items.map((i) => i.text), ['one\nmore', 'two']);
  assert.equal(blocks('3) three')[0].start, 3);
  assert.equal(blocks('```\nnever closed')[0].text, 'never closed');
  assert.equal(blocks('| a | b |\n|---|---|\n| 1 | 2 |')[0].kind, 'table');
  assert.deepEqual(kinds('<script>alert(1)</script>'), ['text']);
  assert.deepEqual(blocks(''), []);
});

test('text: links only lead to web pages', () => {
  assert.deepEqual(inline('see `a*b` and **this**, [docs](https://x.dev/a) or https://y.dev/b.').map((p) => [p.kind, p.text]), [['text', 'see '], ['code', 'a*b'], ['text', ' and '], ['bold', 'this'], ['text', ', '], ['link', 'docs'], ['text', ' or '], ['link', 'https://y.dev/b'], ['text', '.']]);
  assert.deepEqual(inline('on `http://localhost:3000` now').map((p) => [p.kind, p.href]), [['text', undefined], ['link', 'http://localhost:3000'], ['text', undefined]]);
  assert.ok(inline('[x](javascript:alert(1)) [y](file:///etc)').every((p) => p.kind === 'text'));
});

test('diffs: split by file, with line numbers, also for new, deleted and oddly named files', () => {
  const d = diffs(['diff --git a/a.ts b/a.ts', '--- a/a.ts', '+++ b/a.ts', '@@ -1,3 +1,3 @@ top', ' one', '--- two', '+++ three', ' four', '\\ No newline at end of file',
    'diff --git a/new b/new', 'new file mode 100644', '--- /dev/null', '+++ b/new', '@@ -0,0 +1 @@', '+x', 'diff --git a/old b/old', '--- a/old', '+++ /dev/null', '@@ -1 +0,0 @@', '-y',
    'diff --git "a/caf\\303\\251" "b/caf\\303\\251"', '--- "a/caf\\303\\251"', '+++ "b/caf\\303\\251"', '@@ -1 +1 @@', '-a', '+b', 'diff --git a/p.png b/p.png', 'Binary files a/p.png and b/p.png differ', ''].join('\n'));
  assert.deepEqual([...d.keys()], ['a.ts', 'new', 'old', 'café']);
  assert.deepEqual(d.get('a.ts').map((l) => [l.kind, l.old, l.now, l.text]), [['gap', undefined, undefined, 'top'], ['same', 1, 1, 'one'], ['del', 2, undefined, '-- two'], ['add', undefined, 2, '++ three'], ['same', 3, 3, 'four']]);
});

test('chat: pages join without gaps or doubles, and tool steps fold together', () => {
  const items = (a, b) => Array.from({ length: b - a }, (_, i) => ({ id: String(a + i) }));
  assert.equal(join(null, { items: items(5, 8), before: '5' }).before, '5');
  const next = join({ items: items(0, 8), before: null }, { items: items(5, 10), before: '5' });
  assert.deepEqual(next.items.map((i) => i.id), items(0, 10).map((i) => i.id));
  assert.equal(next.before, null);
  assert.equal(join({ items: items(0, 3), before: null }, { items: items(60, 70), before: '60' }).before, '60'); // too much happened: start from the new page
  assert.deepEqual(turns([{ id: 1, who: 'you' }, { id: 2, who: 'tool' }, { id: 3, who: 'tool' }, { id: 4, who: 'agent' }, { id: 5, who: 'tool' }]).map((t) => t.items.length), [1, 2, 1, 1]);
});

test('reviews: what they can cost at most', () => assert.deepEqual([1, 2, 3, 5].map(mostTurns), [1, 3, 5, 9]));

test('text: a table is a table, with sides, short rows and escaped bars', () => {
  const [before, t, after] = blocks('All of it:\n| Model | Chats |\n|:---|---:|\n| `Haiku` | 5 |\n| a \\| b |\nDone');
  assert.deepEqual([before.kind, after.kind], ['text', 'text']);
  assert.deepEqual([t.head, t.sides, t.rows], [['Model', 'Chats'], ['', 'right'], [['`Haiku`', '5'], ['a | b']]]);
  assert.equal(blocks('a | b\nplain')[0].kind, 'text', 'a bar alone makes no table');
  assert.deepEqual(blocks('one\n\n---\n\ntwo').map((b) => b.kind), ['text', 'line', 'text']);
});
test('text: slanted and struck out words, and names with underscores stay as they are', () => {
  const kinds = (t) => inline(t).filter((p) => p.kind !== 'text').map((p) => [p.kind, p.text]);
  assert.deepEqual(kinds('*so* and _so_, ~~not~~, **very *much* so**'), [['slanted', 'so'], ['slanted', 'so'], ['gone', 'not'], ['bold', 'very *much* so']]);
  for (const t of ['my_file_name.js', '2 * 3 * 4', 'a*b*c', '* ']) assert.deepEqual(kinds(t), [], t);
});
