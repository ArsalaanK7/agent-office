// Everything the developer room can ask about one place: a folder, or where one agent works. Fixed code reads git, gh, lsof,
// kubectl and the rest. A model is only ever started by `ask` and `fill`, both on the user's click.
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import * as builds from './ci.js';
import * as clusters from './cluster.js';
import * as editor from './files.js';
import * as git from './git.js';
import { clip, home, isDir, Problem, readJson, writePrivate } from './lib.js';
import { listening, stopPort } from './ports.js';
import { about, create } from './pr.js';
import * as pulls from './prs.js';
import { summary } from './summary.js';
import { askFor, commandIn, createTests, detect } from './tests.js';

// `start(way, words, name)` starts an agent that may only read; `message(id, text)` asks one that is here already.
// `people()`: who is in the office and where; `trash(files)`: puts them in the Trash.
export function createDevRoom({ at, project, start, message, turnOver, shells, changed, file, people, trash }) {
  const tests = createTests({ changed }), fills = new Map(); // folder -> { id, status, command, since }
  // Questions about pull requests and what came back, kept so that an answer can be read after its agent has left.
  let answers = readJson(file, []);
  if (!Array.isArray(answers)) answers = [];
  const keep = () => { answers = answers.slice(-300); writePrivate(file, JSON.stringify(answers.map(({ goneAt, ...a }) => a))); changed(); };
  const place = async b => {
    const folder = at(b);
    if (!isDir(folder)) throw new Problem('That folder is not there. Pick another one.');
    const g = await git.where(folder);
    // Settings belong to the project, whichever copy of it is shown.
    return { root: g?.root || folder, main: g?.main || folder, git: !!g };
  };
  const branchOf = async p => (p.git ? (await git.status(p.root)).branch : '');
  const repo = p => (p.git ? p.root : '');
  async function put(p, { to, route }, text, name) {
    if (to) { await message(to, text); return { id: to }; }
    if (!route?.provider) throw new Problem('Pick who to ask first.');
    return start({ ...route, folder: p.root }, text, clip(name, 60));
  }

  // GitHub and Jenkins are asked every two minutes at most. What they said last is there at once, and `busy` until there is something.
  const slow = new Map(); // key -> { at, value, error, busy }
  const lazily = (key, ask) => {
    const s = slow.get(key) || { at: 0 };
    if (!s.busy && Date.now() - s.at > 120_000) {
      if (slow.size > 50) slow.clear();
      slow.set(key, s);
      s.busy = ask().then(value => { s.value = value; s.error = ''; }, e => { s.error = e instanceof Problem ? e.message : 'GitHub did not answer.'; }).finally(() => { s.at = Date.now(); s.busy = null; });
    }
    return { value: s.value, error: s.error || '', busy: !!s.busy && !s.value && !s.error };
  };
  // What the panels on the wall of the developer room show. Reading it runs no tests and starts no model.
  async function wall(b) {
    const p = (b.agent || b.folder) ? await place(b).catch(() => null) : null;
    const [g, ports] = await Promise.all([p?.git ? git.summary(p.root) : null, listening({ shells: shells() })]);
    const built = g ? lazily(`ci ${p.root} ${g.branch}`, () => get.ci(p)) : null, asked = lazily('reviews', () => pulls.waiting(home()));
    return {
      git: g && { changed: g.changed, ahead: g.ahead, behind: g.behind },
      checks: p && { ...builds.verdict(built?.value || { actions: { items: [] }, jenkins: { items: [] } }, tests.last(p.root)), busy: !!built?.busy },
      reviews: { count: asked.value?.count ?? 0, error: asked.error, busy: asked.busy },
      ports: [...new Set(ports.filter(x => x.yours).map(x => x.port))],
    };
  }

  const get = {
    wall: async (_, q) => wall(q),
    reviews: async () => pulls.waiting(home()),
    // The git page of a folder. An agent's own goes through the agent, which can fill in a pull request.
    changes: async p => git.changes(p.root),
    pull: async p => { const { commits, ...info } = await about(p.root); return info; },
    ports: async () => ({ items: await listening({ shells: shells() }) }),
    summary: async (p, q) => summary(q.days),
    worktrees: async p => git.worktrees(p.root, people),
    files: async (p) => editor.files(p.root),
    file: async (p, q) => editor.read(p.root, q.path),
    find: async (p, q) => ({ path: (await editor.find(at(q), q.path)).path }),
    sides: async (p, q) => editor.sides(p.root, q.path),
    prs: async p => pulls.prs(repo(p)),
    pr: async (p, q) => pulls.pr(repo(p), q.n),
    ci: async p => (p.git ? builds.ci(p.root, await branchOf(p), project(p.main).jenkins) : { branch: '', actions: { why: 'This folder is not a git repository.', items: [] }, jenkins: { url: '', why: '', items: [] } }),
    // `branch`: of the pull request that is looked at, when it is not the one in the folder.
    log: async (p, q) => builds.log(p.root, q.branch || await branchOf(p), project(p.main).jenkins, q),
    tests: async p => {
      const f = fills.get(p.root), found = detect(p.root);
      return { project: p.main, command: project(p.main).test || '', found, run: tests.last(p.root), fill: f ? { id: f.id, status: f.status, command: f.command } : null };
    },
    answers: async (p, q) => { const want = new Set(String(q.keys || '').split(',')); return { items: answers.filter(a => want.has(a.key)).map(({ key, status, text }) => ({ key, status, text })) }; },
    cluster: async p => ({ project: p.main, ...await clusters.cluster(project(p.main).cluster) }),
    choices: async (p, q) => clusters.choices(q),
    podlog: async (p, q) => clusters.logs(project(p.main).cluster, q),
  };
  const act = {
    commit: async (p, b) => { const r = await git.commit(p.root, b); changed(); return r; },
    pull: async (p, b) => { const r = await create(p.root, b); changed(); return r; },
    push: async p => {
      const branch = await branchOf(p);
      if (!branch || branch === '(detached)') throw new Problem('You are not on a branch, so there is nothing to push.', 409);
      await git.push(p.root, branch);
      changed();
      return { ok: true };
    },
    stopport: async (p, b) => stopPort(b, { shells: shells() }),
    dropworktree: async (p, b) => git.dropWorktree(p.root, b, { people, trash }),
    save: async (p, b) => editor.write(p.root, b),
    review: async (p, b) => pulls.review(repo(p), b.n, b),
    reply: async (p, b) => pulls.reply(repo(p), b.n, b),
    // A question about a pull request, all of it or some lines.
    ask: async (p, b) => {
      // Two at once could not be told apart: what it says last would be the answer to both.
      if (b.to && answers.some(a => a.agent === b.to && a.status === 'waiting')) throw new Problem('It is still answering another question of yours. Wait for that, or ask someone else.', 409);
      const since = Date.now(), { id } = await put(p, b, await pulls.question(repo(p), b.n, b), `#${b.n}: ${b.text}`), key = randomBytes(8).toString('hex');
      answers.push({ key, agent: id, since, status: 'waiting', text: '' });
      keep();
      return { id, key };
    },
    // Only ever the command the user saved for this project.
    test: async p => { const c = project(p.main).test; if (!c) throw new Problem('Save a test command for this project first.', 409); return tests.run(p.root, c); },
    stoptest: async p => tests.stop(p.root),
    fill: async (p, b) => {
      if (fills.get(p.root)?.status === 'waiting') throw new Problem('Someone is already looking for it.', 409);
      const since = Date.now(), { id } = await put(p, { route: b.route }, askFor, `Find the tests of ${path.basename(p.main)}`);
      fills.set(p.root, { id, status: 'waiting', command: '', since });
      return { id };
    },
  };
  // Without a place there is nothing to look at, except for the ports, which belong to the whole Mac, and the summary, which is about the user.
  const run = (table, what, b, second) => {
    if (!Object.hasOwn(table, what)) throw new Problem('There is nothing here.', 404);
    return ['ports', 'stopport', 'summary', 'wall', 'reviews'].includes(what) ? table[what](null, second) : place(b).then(p => table[what](p, second));
  };
  return {
    get: async (what, q) => run(get, what, q, q),
    act: async (what, b) => run(act, what, b, b),
    async tick() {
      for (const f of fills.values()) {
        if (f.status !== 'waiting') continue;
        const over = await turnOver(f.id, f.since);
        if (!over) continue;
        f.command = commandIn(over.text || '');
        if (f.command) f.status = 'done'; else if (over.gone || over.error || over.quiet > 3000) f.status = 'missing';
        if (f.status !== 'waiting') changed();
      }
      for (const a of answers) {
        if (a.status !== 'waiting') continue;
        const over = await turnOver(a.agent, a.since);
        if (!over) continue;
        // Right after a start not every tool has been read, so nobody is taken for gone at once.
        if (over.gone && Date.now() - (a.goneAt ||= Date.now()) < 60_000) continue;
        if (!over.text && !over.error && over.quiet < 10_000) continue;
        Object.assign(a, over.text ? { status: 'done', text: over.text } : { status: 'lost', text: over.error || 'It finished without saying anything.' });
        keep();
      }
    },
    close() { tests.closeAll(); },
  };
}
