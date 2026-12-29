// The summary of a day or a week on GitHub, from a stand-in for gh that only knows made-up people and repositories.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { createDevRoom } from '../devroom.js';
import { branchesOf, daysOf, ownOf, summary } from '../summary.js';
import { tempDir } from '../pretend/helpers.js';

const dirs = [], temp = () => (dirs.push(tempDir()), dirs.at(-1));
after(() => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));

const NOW = new Date(2026, 2, 11, 15), ago = (days, hour = 10) => new Date(2026, 2, 11 - days, hour).toISOString(), NONE = '0'.repeat(40);
const push = (repo, branch, before, head, at) => ({ type: 'PushEvent', repo: { name: repo }, created_at: at, payload: { ref: `refs/heads/${branch}`, before, head } });
const made = (repo, branch, at) => ({ type: 'CreateEvent', repo: { name: repo }, created_at: at, payload: { ref_type: 'branch', ref: branch, master_branch: 'main' } });
const commit = (sha, title, parents = [], date = `2026-03-01T00:00:${sha.length}0Z`) => ({ sha, parents: parents.map(sha => ({ sha })), commit: { message: `${title}\n\nMore words`, author: { date } } });
const pull = (number, repo, more) => ({ number, title: `Pull ${number}`, url: `https://github.com/${repo}/pull/${number}`, createdAt: ago(40), mergedAt: null, closedAt: null, author: { login: 'me' }, headRefName: `b${number}`, headRepository: { nameWithOwner: repo }, repository: { nameWithOwner: repo }, reviews: { nodes: [] }, ...more });

// `rest`: answers by path. What is not in there GitHub does not know. Everything asked is written down.
async function github({ rest = {}, mine = [], others = [], events = [], main = {}, fail = '' }, fn) {
  const bin = temp(), world = path.join(bin, 'world.json'), log = path.join(bin, 'log'), old = process.env.PATH;
  fs.writeFileSync(world, JSON.stringify({ rest: { user: { login: 'me', html_url: 'https://github.com/me' }, 'users/me/events?per_page=100&page=1': events, ...rest }, mine, others, main, fail }));
  fs.writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs'), args = process.argv.slice(2), w = JSON.parse(fs.readFileSync(${JSON.stringify(world)})), say = x => console.log(JSON.stringify(x)), [, at] = args;
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
const no = (err, out) => { if (out) say(out); console.error(err); process.exit(1); };
if (w.fail) no(w.fail);
const page = nodes => ({ data: { search: { issueCount: nodes.length, pageInfo: { hasNextPage: false, endCursor: '' }, nodes } } });
if (at === 'graphql') {
  const q = args.find(a => a.startsWith('q=')), query = args.find(a => a.startsWith('query='));
  if (q) { const got = /^q=is:pr author:@me /.test(q) ? w.mine : w.others; if (got.errors) no('gh: held back', { ...page([null, ...got.nodes]), errors: got.errors }); say(page(got)); }
  else say({ data: Object.fromEntries([...query.matchAll(/(r\\d+):repository\\(owner:"([^"]+)",name:"([^"]+)"/g)].map(([, r, o, n]) => [r, { defaultBranchRef: { name: w.main[o + '/' + n] || 'main' } }])) });
} else if (!Object.hasOwn(w.rest, at)) { if (/^users/.test(at)) say([]); else no('gh: Not Found (HTTP 404)', { message: 'Not Found' }); }
else if (w.rest[at].limit) no('gh: HTTP 403', { message: 'API rate limit exceeded' });
else say(w.rest[at]);
`, { mode: 0o755 });
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  try { return await fn(() => fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l))); } finally { process.env.PATH = old; }
}

test('days are the days of this Mac, and nothing else can be asked for', () => {
  const is = d => { const { from, to, name } = daysOf(d, NOW); return [from.getDate(), from.getHours(), to.getDate(), to.getHours(), name]; };
  assert.deepEqual([is('today'), is('yesterday'), is('week')], [[11, 0, 12, 0, 'Today, Wednesday 11 March'], [10, 0, 11, 0, 'Yesterday, Tuesday 10 March'], [5, 0, 12, 0, 'Last 7 days, 5 March to 11 March']]);
  for (const bad of ['', 'month', undefined]) assert.throws(() => daysOf(bad, NOW), /Pick Today, Yesterday or Last 7 days/);
});

test('pushes are put together by branch, from what GitHub still says about them', () => {
  const { from, to } = daysOf('today', NOW), read = events => branchesOf([...events].reverse(), from, to).map(b => [b.branch, b.made, b.steps, b.head]);
  assert.deepEqual(read([push('o/r', 'x', 'a', 'b', ago(1)), push('o/r', 'x', 'b', 'c', ago(0, 8)), push('o/r', 'x', 'c', 'd', ago(0, 9)), push('o/r', 'x', 'e', 'f', ago(0, 10))]), [['x', false, [['b', 'd'], ['e', 'f']], 'f']], 'one run, then one after somebody else pushed; not the one of yesterday');
  assert.deepEqual(read([made('o/r', 'n', ago(0, 8)), push('o/r', 'n', NONE, 'b', ago(0, 9))]), [['n', true, [], 'b']]);
  assert.deepEqual(read([push('o/r', 'x', 'a', NONE, ago(0)), { type: 'DeleteEvent', repo: { name: 'o/r' }, created_at: ago(0), payload: { ref_type: 'branch', ref: 'x' } }, { ...push('o/r', 'x', 'a', 'b', ago(0)), payload: { ref: 'refs/tags/v1', before: 'a', head: 'b' } }]), [], 'a deleted branch and a tag are no push');
  const late = branchesOf([push('o/r', 'n', 'b', 'c', ago(0)), made('o/r', 'n', ago(1))], ...Object.values(daysOf('yesterday', NOW)));
  assert.deepEqual([late.length, late[0].head], [1, 'b'], 'where a new branch stood is known from the next push');
});

test('what came along with a merge is not the branch’s own', () => {
  const c = (sha, title, ...parents) => ({ sha, title, parents }), all = title => [c('m1', 'Theirs', 'z'), c('a', 'Mine', 'z'), c('m', title, 'a', 'm1'), c('b', 'Mine too', 'm')];
  assert.deepEqual(ownOf(all("Merge branch 'main' into x"), 'main').map(x => x.sha), ['a', 'm', 'b']);
  assert.deepEqual(ownOf(all('Merge pull request #7 from o/y'), 'main').map(x => x.sha), ['a', 'm', 'b']);
  assert.deepEqual(ownOf(all("Merge branch 'side' into x"), 'main').length, 4);
});

const WEEK = {
  mine: [
    pull(1, 'o/beta', { createdAt: ago(3), mergedAt: ago(2), closedAt: ago(2) }), pull(2, 'o/beta', { createdAt: ago(1) }), pull(3, 'o/alpha', { closedAt: ago(0) }),
    pull(4, 'o/alpha', { closedAt: ago(20) }), pull(5, 'o/alpha', { mergedAt: ago(8), closedAt: ago(8) }), // changed this week, though all of it is older
  ],
  others: [
    pull(6, 'o/alpha', { author: { login: 'ann' }, reviews: { nodes: [{ state: 'CHANGES_REQUESTED', submittedAt: ago(12) }, { state: 'APPROVED', submittedAt: ago(1) }, { state: 'COMMENTED', submittedAt: ago(1) }] } }),
    pull(7, 'o/alpha', { author: null, reviews: { nodes: [{ state: 'COMMENTED', submittedAt: ago(1) }] } }), pull(8, 'o/alpha', { reviews: { nodes: [{ state: 'APPROVED', submittedAt: ago(9) }] } }),
  ],
  events: [push('o/beta', 'main', 'a0', 'ad', ago(0)), push('o/beta', 'fix', 'e1', 'd2', ago(1, 12)), push('o/beta', 'gone', 'c0', 'c1', ago(1)), push('o/alpha', 'new', 'n1', 'n2', ago(2)), push('o/beta', 'feature', 'a0', 'a2', ago(2)), made('o/alpha', 'new', ago(3)), push('o/alpha', 'old', 'k', 'l', ago(9))],
  rest: {
    'repos/o/beta/compare/a0...a2': { status: 'ahead', total_commits: 2, commits: [commit('a1', 'First', ['a0']), commit('a2', 'Second', ['a1'])] },
    'repos/o/beta/compare/a0...ad': { status: 'ahead', total_commits: 4, commits: [commit('a1', 'First', ['a0']), commit('a2', 'Second', ['a1']), commit('q', 'Straight to main', ['a0']), commit('ad', "Merge branch 'feature'", ['q', 'a2'])] },
    'repos/o/beta/compare/e1...d2': { status: 'diverged', total_commits: 9, commits: [commit('t', 'Somebody else’s, from a newer main', ['x0']), commit('d2', 'Fixed', ['t'])] },
    'repos/o/beta/compare/main...d2': { status: 'diverged', total_commits: 1, commits: [commit('d2', 'Fixed', ['t'])] },
    'repos/o/alpha/compare/main...n2': { status: 'ahead', total_commits: 1, commits: [commit('n2', 'Begun', ['n0'])] },
  },
};

test('a week in words: totals first, then each repository, each commit once', async () => {
  await github(WEEK, async asked => {
    const s = await summary('week', NOW);
    assert.equal(s.text, `**Last 7 days, 5 March to 11 March:** 2 pull requests opened, 1 merged, 1 closed without merging, 2 reviewed, 6 commits pushed to 5 branches.

## o/alpha

- Closed without merging [#3](https://github.com/o/alpha/pull/3) Pull 3
- Reviewed [#6](https://github.com/o/alpha/pull/6) Pull 6 (by ann, approved)
- Reviewed [#7](https://github.com/o/alpha/pull/7) Pull 7 (by someone who left, commented)
- Pushed 1 commit to \`new\`, a new branch
  - Begun

## o/beta

- Opened and merged [#1](https://github.com/o/beta/pull/1) Pull 1
- Opened [#2](https://github.com/o/beta/pull/2) Pull 2
- Pushed 1 commit to \`fix\`, and rewrote what was there
  - Fixed
- Pushed to \`gone\`. Its commits could not be read
- Pushed 2 commits to \`feature\`
  - First
  - Second
- Pushed 2 commits to \`main\`
  - Straight to main
  - Merge branch 'feature'
`);
    assert.deepEqual([s.login, s.host, s.notes.length], ['me', 'github.com', 1]);
    assert.match(s.notes[0], /with a delay/);
    assert.equal((await summary('week', NOW)).text, s.text, 'the same data, the same words');
    // It only ever reads: no method, no input, no mutation, and no other gh command.
    for (const args of asked()) assert.ok(args[0] === 'api' && !args.some(a => /^(-X|--method|-F|--input|-H)/.test(a) || /mutation/.test(a)) && (args[1] === 'graphql' || args.length === 2), args.join(' '));
  });
});

test('a branch that is merged and gone is read from its pull request', async () => {
  await github({ mine: [pull(5, 'o/r', { mergedAt: ago(0), closedAt: ago(0) })], events: [made('o/r', 'b5', ago(0, 9))], rest: { 'repos/o/r/pulls/5/commits?per_page=100': [commit('p1', 'One', ['z']), commit('p2', 'Two', ['p1'])] } }, async () => {
    const s = await summary('today', NOW);
    assert.match(s.text, /^\*\*Today, Wednesday 11 March:\*\* 1 pull request merged, 2 commits pushed to 1 branch\.$/m);
    assert.match(s.text, /Pushed 2 commits to `b5`, a new branch\n {2}- One\n {2}- Two\n$/);
  });
});

test('a quiet day says so', async () => {
  await github({ events: [push('o/r', 'x', 'a', 'b', ago(3))] }, async () => {
    assert.deepEqual(await summary('yesterday', NOW), { login: 'me', host: 'github.com', text: '**Yesterday, Tuesday 10 March:** a quiet time on GitHub. No pull request opened, merged, closed or reviewed, and no push.\n', notes: [] });
  });
});

test('what is missing is said: too much to look up, too far back, held back, cut short', async () => {
  const many = Array.from({ length: 300 }, (_, i) => push('o/r', `b${i % 70}`, `s${i}`, `t${i}`, ago(0, 12))), pages = Object.fromEntries([1, 2, 3].map(p => [`users/me/events?per_page=100&page=${p}`, many.slice((p - 1) * 100, p * 100)]));
  await github({ rest: pages, mine: { errors: [{ message: 'An organisation says no' }], nodes: [pull(1, 'o/r', { createdAt: ago(1) })] } }, async asked => {
    const { text, notes } = await summary('week', NOW);
    assert.match(text, /Opened \[#1\]/);
    assert.deepEqual([/GitHub held something back\. An organisation says no/, /only lists the last 300 things you did/, /more than Agent Office looks up at once/].map(n => notes.some(x => n.test(x))), [true, true, true]);
    assert.ok(asked().filter(a => /^repos/.test(a[1])).length <= 60);
  });
  const long = Array.from({ length: 30 }, (_, i) => commit(`c${i}`, `Title ${i}`, [i ? `c${i - 1}` : 'e0'], ago(0, i % 24)));
  await github({ events: [push('o/r', 'x', 'e0', 'c29', ago(0, 12))], rest: { 'repos/o/r/compare/e0...c29': { status: 'ahead', total_commits: 400, commits: long } } }, async () => {
    const { text, notes } = await summary('today', NOW);
    assert.match(text, /Pushed 30 commits to `x`\n {2}- Title 10\n[^]* {2}- Title 29\n {2}- And 10 earlier ones\n$/);
    assert.ok(notes.includes('Only 30 commits on x in o/r were read.'));
  });
});

test('gh is missing, not signed in or offline, and GitHub’s own limit: said with what to do', async () => {
  for (const [fail, want] of [['To get started with GitHub CLI, please run:  gh auth login', /not signed in\. Run gh auth login/], ['error connecting to api.github.com\ncheck your internet connection', /cannot be reached\. Check your internet/]]) await github({ fail }, () => assert.rejects(summary('today', NOW), want));
  await github({ events: [push('o/r', 'x', 'a', 'b', ago(0))], rest: { 'repos/o/r/compare/a...b': { limit: true } } }, () => assert.rejects(summary('today', NOW), /rate limit exceeded/));
  const old = process.env.PATH;
  process.env.PATH = '/nowhere';
  try { await assert.rejects(summary('today', NOW), /gh, is not installed\. Get it from cli\.github\.com/); } finally { process.env.PATH = old; }
});

test('through the room: no folder is needed, and nobody is asked to write it', async () => {
  const never = () => assert.fail('a model was asked'), room = createDevRoom({ at: never, start: never, message: never, project: never, changed: () => {}, file: path.join(temp(), 'answers.json'), shells: () => [] });
  await github({}, async () => assert.match((await room.get('summary', { days: 'today' })).text, /a quiet time on GitHub/));
  await assert.rejects(room.get('summary', {}), /Pick Today/);
  room.close();
});
