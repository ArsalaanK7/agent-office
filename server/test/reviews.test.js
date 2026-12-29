// What a reviewer is sent: the user's own words or ours, and the parts the loop needs whatever those say.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { AGAIN, BUILT_IN, ENDING } from '../review.js';
import { createReviews } from '../reviews.js';
import { createSettings } from '../settings.js';
import { tempDir } from '../pretend/helpers.js';

const dir = tempDir(), work = path.join(dir, 'work');
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('the review text: ours, the user\'s own, a skill instead, never blank', async () => {
  fs.mkdirSync(path.join(work, '.claude/skills/my-review'), { recursive: true });
  execFileSync('git', ['-C', work, 'init', '-q', '-b', 'main']);
  fs.writeFileSync(path.join(work, 'a.txt'), 'one\n');
  fs.writeFileSync(path.join(work, '.claude/skills/my-review/SKILL.md'), '---\nname: my-review\ndescription: Mine\n---\nLook for bloat.\n');
  const settings = createSettings(dir);
  async function sent(skill) {
    let words = '';
    const reviews = createReviews({
      file: path.join(dir, 'reviews.json'), prompt: () => settings.values.reviewer ?? BUILT_IN, agent: () => ({ name: 'Dev', where: work, can: {} }),
      start: async (way, task) => { words = task('codex'); return { id: 'codex:1' }; }, canLock: () => true, remember() {}, changed() {},
    });
    const { id } = await reviews.create({ developerId: 'claude:1', new: { provider: 'openai' }, skill });
    await reviews.stop(id);
    return words;
  }
  assert.ok((await sent()).startsWith(`${BUILT_IN} Change nothing. ${ENDING}\n\nThe changes:`));
  settings.set({ reviewer: 'Only look for security holes.' }, []);
  assert.ok((await sent()).startsWith(`Only look for security holes. Change nothing. ${ENDING}\n\nThe changes:`));
  const { skills } = await import('../skills.js'), skill = skills(work).find(s => s.name === 'my-review').id, words = await sent(skill);
  assert.ok(words.includes(ENDING) && !words.includes('security holes'));
  for (const bad of ['', '  ', 'x'.repeat(4001)]) assert.throws(() => settings.set({ reviewer: bad }, []), /Say how to review/);
  assert.equal(createSettings(dir).values.reviewer, 'Only look for security holes.');
  settings.set({ reviewer: null }, []);
  assert.ok((await sent()).startsWith(BUILT_IN));
});

test('later rounds: ours or the user\'s own words, with what the loop needs', async () => {
  const settings = createSettings(dir);
  async function second() {
    const got = [];
    const reviews = createReviews({
      file: path.join(dir, 'again.json'), again: () => settings.values.reviewAgain ?? AGAIN, agent: () => ({ name: 'Dev', where: work, can: { send: true } }), find: () => ({ status: 'done' }),
      start: async () => ({ id: 'codex:1' }), send: async (id, words) => { got.push([id, words]); }, turnOver: async () => ({ text: 'Found it.\nREVIEW: CHANGES' }), canLock: () => true, remember() {}, changed() {},
    });
    const { id } = await reviews.create({ developerId: 'claude:1', new: { provider: 'openai' }, rounds: 2 });
    await reviews.tick(); await reviews.tick(); // the review goes to the developer, the fixes back to the reviewer
    await reviews.stop(id);
    assert.deepEqual(got.map(g => g[0]), ['claude:1', 'codex:1']);
    return got[1][1];
  }
  assert.ok((await second()).startsWith(`${AGAIN} Change nothing. ${ENDING}\n\nThe changes:`));
  settings.set({ reviewAgain: 'Only check that the fixes hold.' }, []);
  assert.ok((await second()).startsWith(`Only check that the fixes hold. Change nothing. ${ENDING}\n\nThe changes:`));
  assert.throws(() => settings.set({ reviewAgain: ' ' }, []), /review again/);
});
