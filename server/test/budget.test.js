import assert from 'node:assert/strict';
import { test } from 'node:test';
import { todayOf, track, warningsOf } from '../budget.js';
import { createSettings } from '../settings.js';
import { tempDir } from '../pretend/helpers.js';

const noon = new Date(2030, 0, 1, 12).getTime(), week = used => ({ label: 'This week', used, resets: noon + 864e5 });

test('today is added up between readings, over a reset, and starts again at midnight', () => {
  let r = track(undefined, [{ label: '5 hours', used: 10 }, week(40)], noon);
  assert.equal(todayOf(r, noon), 0);
  r = track(r, [{ label: '5 hours', used: 90 }, week(45)], noon);
  assert.equal(todayOf(r, noon), 5); // the 5 hours do not count beside a week
  r = track(r, [week(3)], noon);
  assert.equal(todayOf(r, noon), 8);
  assert.equal(todayOf(r, noon + 864e5), 0);
  assert.equal(todayOf(track(r, [week(9)], noon + 864e5), noon + 864e5), 0);
});

test('warnings and stops, per day and per cycle', () => {
  const plan = { id: 'claude', label: 'Claude Code', limits: [week(85)] }, levels = (...a) => warningsOf(...a).map(w => w.level);
  assert.deepEqual(levels(plan, undefined, 50, noon), []);
  assert.deepEqual(levels(plan, { day: 10, cycle: 80, cycleStop: 95 }, 12, noon), ['warn', 'warn']);
  assert.deepEqual(levels(plan, { dayStop: 10, cycle: 80, cycleStop: 85 }, 12, noon), ['stop', 'stop']);
  assert.deepEqual(levels(plan, { cycle: 80 }, 0, noon + 2 * 864e5), []); // read before it reset
  assert.deepEqual(levels({ id: 'opencode', label: 'opencode', limits: [], spent: 2000 }, { day: 1000, cycle: 1 }, 0, noon), ['warn']);
});

test('one limit is set without losing the others', () => {
  const s = createSettings(tempDir());
  s.set({ usage: { claude: { day: 10 } } }, []);
  s.set({ usage: { claude: { cycle: 80 }, codex: { day: 5 } } }, []);
  assert.deepEqual(s.values.usage, { claude: { day: 10, cycle: 80 }, codex: { day: 5 } });
  assert.throws(() => s.set({ usage: { claude: { day: -1 } } }, []));
  assert.throws(() => s.set({ usage: { nobody: {} } }, []));
});
