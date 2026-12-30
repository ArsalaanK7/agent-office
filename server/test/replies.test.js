import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createReplies } from '../replies.js';

const never = () => { throw new Error('nothing to look up'); };

test('the last response stays while the agent works, and changes when it is done', () => {
  const reply = createReplies(never, never), a = (status, said) => reply({ id: 'x', status, said });
  assert.equal(a('done', 'First answer'), 'First answer');
  for (const status of ['thinking', 'working', 'question', 'alert', 'input']) assert.equal(a(status, 'Let me look'), 'First answer', status);
  assert.equal(a('idle', 'Second answer'), 'Second answer');
});

test('an agent first seen at work shows the reply before its turn, over several pages, or nothing', async () => {
  const pages = { '': { items: [{ who: 'you', text: 'Next' }, { who: 'agent', text: 'Let me look' }], before: 'p' }, p: { items: [{ who: 'agent', text: 'On my way' }, { who: 'agent', text: 'Whole answer' }, { who: 'tool', text: 'ls' }], before: null } };
  const see = async log => { let told = 0; const reply = createReplies(log, () => told++), a = { id: 'x', status: 'working', said: 'Let me look' }; assert.equal(reply(a), ''); await new Promise(setImmediate); return [reply(a), told]; };
  assert.deepEqual(await see(async (_, at) => pages[at]), ['Whole answer', 1]);
  assert.deepEqual(await see(async () => ({ items: pages[''].items, before: null })), ['', 0]);
  assert.deepEqual(await see(async () => { throw new Error('gone'); }), ['', 0]);
});
