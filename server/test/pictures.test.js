import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createPictures, picturesIn, withPictures } from '../pictures.js';

const paths = text => picturesIn(text, '/work').map(p => p.path), settle = () => new Promise(setImmediate);

test('pictures in a message: files on this Mac only, and none that is only code', () => {
  assert.deepEqual(picturesIn('Look:\n\n![New header](/tmp/a.png)', '/work'), [{ name: 'New header', path: '/tmp/a.png' }]);
  assert.deepEqual(paths('![a](shots/a.PNG) | ![](~/b.jpg) ![c](file:///tmp/my%20c.webp) ![d](</tmp/d (1).svg>) ![e](/tmp/e e.png "Title")'), ['/work/shots/a.PNG', path.join(os.homedir(), 'b.jpg'), '/tmp/my c.webp', '/tmp/d (1).svg', '/tmp/e e.png']);
  assert.deepEqual(paths('![a](https://x.dev/a.png?q=secret) ![b](//x.dev/b.png) ![c](data:image/png,a.png) ![d](/etc/passwd) [e](/tmp/e.png) `![f](/tmp/f.png)`\n```\n![g](/tmp/g.png)\n```\n![h](100%.png)'), ['/work/100%.png']);
  const items = [{ who: 'you', text: '![a](/a.png)' }, { who: 'agent', text: '![a](/a.png)' }, { who: 'agent', text: 'No' }];
  assert.deepEqual(withPictures(items, '').map(i => i.pictures?.length), [undefined, 1, undefined]);
});

test('what an agent has shown: news once per turn, also in a question or before the tool wrote it down', async () => {
  let items = [{ id: '1', who: 'you', text: 'Do it' }, { id: '2', who: 'agent', text: '![old](/old.png)' }], told = 0, now = 0;
  const of = createPictures(async () => ({ items, before: null }), () => told++);
  const see = async (status, said = '') => { const a = { id: 'x', where: '/work', status, said, updatedAt: ++now }; of(a); await settle(); return of(a); };
  const first = { id: 'x', where: '/work', status: 'done', said: '', updatedAt: 0 };
  assert.equal(of(first), null, 'not read yet');
  await settle();
  assert.equal(of(first).count, 1);
  const old = await see('working');
  assert.equal(old.count, 1, 'stays while it works');
  items = [...items, { id: '3', who: 'you', text: 'Again' }, { id: '4', who: 'agent', text: '![a](/a.png)' }, { id: '5', who: 'tool', text: 'ask' }];
  const asks = await see('question', '![old](/old.png)');
  assert.equal(asks.count, 1); assert.notEqual(asks.id, old.id);
  assert.equal((await see('done')).id, asks.id, 'nothing new since the question');
  const more = await see('done', '![b](/b.png)');
  assert.equal(more.count, 2);
  items = [...items, { id: '6', who: 'agent', text: '![b](/b.png)' }];
  assert.equal((await see('idle', '![b](/b.png)')).id, more.id, 'the same once it is written down');
  items = [...items, { id: '7', who: 'you', text: 'Thanks' }, { id: '8', who: 'agent', text: 'Fine' }];
  assert.deepEqual(await see('done', 'Fine'), { count: 0, id: '' });
  assert.equal(told, 4);
});

test('one first seen at work has news when it is done, over several pages and after a failed look', async () => {
  let fails = true;
  const pages = { '': { items: [{ id: '3', who: 'agent', text: 'Done' }], before: 'p' }, p: { items: [{ id: '1', who: 'you', text: 'Go' }, { id: '2', who: 'agent', text: '![a](a.png)' }], before: null } };
  const of = createPictures(async (_, at) => { if (fails) throw new Error('busy'); return pages[at]; }, () => {}), a = status => ({ id: 'x', where: '/work', status, said: 'Done', updatedAt: 1 });
  assert.deepEqual(of(a('working')), { count: 0, id: '' });
  of(a('done')); await settle();
  fails = false;
  of(a('done')); await settle();
  assert.deepEqual(of(a('done')), { count: 1, id: '1 /work/a.png' });
});
