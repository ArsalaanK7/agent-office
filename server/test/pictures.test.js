import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { picturesIn, withPictures } from '../pictures.js';

const paths = text => picturesIn(text, '/work').map(p => p.path);

test('pictures in a message: files on this Mac only, and none that is only code', () => {
  assert.deepEqual(picturesIn('Look:\n\n![New header](/tmp/a.png)', '/work'), [{ name: 'New header', path: '/tmp/a.png' }]);
  assert.deepEqual(paths('![a](shots/a.PNG) | ![](~/b.jpg) ![c](file:///tmp/my%20c.webp) ![d](</tmp/d (1).svg>) ![e](/tmp/e e.png "Title")'), ['/work/shots/a.PNG', path.join(os.homedir(), 'b.jpg'), '/tmp/my c.webp', '/tmp/d (1).svg', '/tmp/e e.png']);
  assert.deepEqual(paths('![a](https://x.dev/a.png?q=secret) ![b](//x.dev/b.png) ![c](data:image/png,a.png) ![d](/etc/passwd) [e](/tmp/e.png) `![f](/tmp/f.png)`\n```\n![g](/tmp/g.png)\n```\n![h](100%.png)'), ['/work/100%.png']);
  const items = [{ who: 'you', text: '![a](/a.png)' }, { who: 'agent', text: '![a](/a.png)' }, { who: 'agent', text: 'No' }];
  assert.deepEqual(withPictures(items, '').map(i => i.pictures?.length), [undefined, 1, undefined]);
});
