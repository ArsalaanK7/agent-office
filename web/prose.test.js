import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocks, diffs, inline, links } from './prose.js';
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
  assert.ok(inline('[x](javascript:alert(1)) [y](data:text/html,a/b.c) [z](mailto:a@b.co) [w](#top)').every((p) => p.kind === 'text'));
});

test('text: web addresses without a scheme, also in text that is shown as it is', () => {
  const hrefs = (t) => links(t).filter((p) => p.kind === 'link').map((p) => p.href);
  assert.deepEqual(hrefs('on localhost:3000/x, 127.0.0.1:5173. and www.example.com/a_b!'), ['http://localhost:3000/x', 'http://127.0.0.1:5173', 'https://www.example.com/a_b']);
  assert.deepEqual(hrefs('at localhost, redis://localhost:6379, a@127.0.0.1:27017, javascript:alert(1), file:///etc'), []);
  assert.equal(links('a **b** `c`')[0].text, 'a **b** `c`');
  assert.deepEqual(inline('`localhost:5173` [app](localhost:3000)').filter((p) => p.kind === 'link').map((p) => p.href), ['http://localhost:5173', 'http://localhost:3000']);
});

test('text: files, with and without a line', () => {
  const files = (t) => inline(t).filter((p) => p.kind === 'file').map((p) => [p.text, p.path, p.line]);
  assert.deepEqual(files('[foo.ts:12](src/foo.ts#L12) [`foo.ts`](src/foo.ts:12:3) [x](/abs/path/foo.ts) [y](file:///abs/my%20file.ts#L2-L9) [z](app/(group)/page.tsx) [r](README.md)'),
    [['foo.ts:12', 'src/foo.ts', 12], ['foo.ts', 'src/foo.ts', 12], ['x', '/abs/path/foo.ts', 0], ['y', '/abs/my file.ts', 2], ['z', 'app/(group)/page.tsx', 0], ['r', 'README.md', 0]]);
  assert.deepEqual(files('`src/foo.ts:12` `src/a%20b.js`'), [['src/foo.ts:12', 'src/foo.ts', 12], ['src/a%20b.js', 'src/a%20b.js', 0]]);
  assert.deepEqual(files('`a/b` `npm run x/y.js` `@types/node` `foo.ts` `v1.2/3.5` `s3://b/c.txt`'), []);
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
