// Plain git and nothing else. Looking is read-only and set up so that a folder's own settings can never
// make it run a program. Only `commit` and `push`, on the user's click, behave like git in a terminal.
import fs from 'node:fs';
import path from 'node:path';
import { Problem, run, which } from './lib.js';

const SAFE = ['--no-pager', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.pager=cat', '-c', 'diff.external=', '-c', 'core.quotePath=false', '-c', 'log.showSignature=false'];
const ENV = { GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', LC_ALL: 'C' };
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const BIG_FILE = 200_000, BIG_LINES = 3000;

const git = (folder, args, opts = {}) => run(which('git') || 'git', ['-C', folder, ...args], { timeout: 15_000, env: ENV, ...opts });

// A repository can name programs as "filters", which git runs while comparing files. Each one found is switched off.
export async function look(folder, args) {
  const names = await git(folder, [...SAFE, 'config', '--list', '--name-only', '-z']).catch(() => '');
  const off = [...new Set(names.split('\0').filter(n => /^filter\..*\.(clean|smudge|process|required)$/is.test(n)))]
    .flatMap(n => ['-c', /\.required$/i.test(n) ? `${n}=false` : `${n}=`]);
  return git(folder, [...SAFE, ...off, ...args]);
}

// { root: this worktree, main: the repository it belongs to }, or null outside git.
export async function where(folder) {
  const out = await look(folder, ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir']).catch(() => '');
  const [root, common] = out.split('\n');
  return root && common ? { root, main: path.basename(common) === '.git' ? path.dirname(common) : root } : null;
}

// Files that differ from the last commit, new ones included.
export async function status(folder) {
  const out = await look(folder, ['status', '--porcelain=v2', '--branch', '-z', '--ignore-submodules=all', '--untracked-files=all', '--no-renames']);
  const s = { branch: '', head: '', ahead: 0, behind: 0, files: [] };
  for (const row of out.split('\0')) {
    if (row.startsWith('# branch.head ')) s.branch = row.slice(14);
    else if (row.startsWith('# branch.oid ')) s.head = row.slice(13);
    else if (row.startsWith('# branch.ab ')) [s.ahead, s.behind] = row.slice(12).split(' ').map(n => Math.abs(+n));
    else if (row.startsWith('1 ')) s.files.push({ path: row.split(' ').slice(8).join(' '), status: row[2] === 'A' ? 'added' : row[2] === 'D' || row[3] === 'D' ? 'deleted' : 'changed' });
    else if (row.startsWith('u ')) s.files.push({ path: row.split(' ').slice(10).join(' '), status: 'conflict' });
    else if (row.startsWith('? ')) s.files.push({ path: row.slice(2), status: 'new' });
  }
  return s;
}

const cache = new Map(); // folder -> { at, value, busy }
// { root, main, branch, changed, ahead, behind } or null. Looked at again at most every few seconds.
export function summary(folder, age = 5000) {
  const old = cache.get(folder);
  if (old?.busy) return old.busy;
  if (old && Date.now() - old.at < age) return Promise.resolve(old.value);
  const busy = (async () => {
    let value = null;
    try {
      const at = await where(folder);
      if (at) { const s = await status(at.root); value = { ...at, branch: s.branch, changed: s.files.length, ahead: s.ahead, behind: s.behind }; }
    } catch { /* not readable: shown as no git */ }
    cache.set(folder, { at: Date.now(), value });
    return value;
  })();
  cache.set(folder, { ...old, busy });
  return busy;
}
export const known = folder => cache.get(folder)?.value || null;
export const forget = () => cache.clear();

export async function defaultBranch(folder) {
  const head = (await look(folder, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')).trim().replace(/^origin\//, '');
  if (head) return head;
  return (await look(folder, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/main', 'refs/heads/master'])).split('\n')[0] || null;
}

async function newBranch(root, from) {
  const slug = String(from).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'changes';
  const taken = new Set((await look(root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads'])).split('\n'));
  let name = slug;
  for (let n = 2; taken.has(name); n++) name = `${slug}-${n}`;
  return name;
}

// New file text shown as a diff, read by us so that no program is involved.
function added(root, name) {
  const file = path.join(root, name), s = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!s?.isFile()) return { note: s?.isSymbolicLink() ? 'link' : 'not a file' };
  if (s.size > BIG_FILE) return { note: 'large' };
  const data = fs.readFileSync(file);
  if (data.includes(0)) return { note: 'binary' };
  const lines = data.toString('utf8').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return { added: lines.length, diff: `diff --git a/${name} b/${name}\nnew file mode 100644\n--- /dev/null\n+++ b/${name}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(l => `+${l}\n`).join('')}` };
}

export async function changes(folder, wish = '') {
  const at = await where(folder);
  if (!at) throw new Problem('This folder is not a git repository, so there are no changes to show.', 409);
  const root = at.root, s = await status(root), fresh = s.head === '(initial)', base = fresh ? EMPTY_TREE : 'HEAD';
  const flags = ['--no-ext-diff', '--no-textconv', '--no-renames', '--ignore-submodules=all', '--no-color'];
  const counts = new Map((await look(root, ['diff', ...flags, '--numstat', '-z', base])).split('\0').filter(Boolean).map(r => {
    const [a, d, ...name] = r.split('\t');
    return [name.join('\t'), { a, d }];
  }));
  const files = [], shown = [];
  let extra = '';
  for (const f of s.files) {
    const n = counts.get(f.path), row = { path: f.path, status: f.status, added: 0, removed: 0 };
    files.push(row);
    if (!n) {
      const x = added(root, f.path);
      if (x.note) row.note = x.note;
      if (x.diff) { row.added = x.added; extra += x.diff; }
    } else if (n.a === '-') row.note = 'binary';
    else {
      Object.assign(row, { added: +n.a, removed: +n.d });
      if (row.added + row.removed > BIG_LINES) row.note = 'large';
      else shown.push(f.path);
    }
  }
  let diff = '';
  for (let i = 0; i < shown.length; i += 200) diff += await look(root, ['diff', ...flags, base, '--', ...shown.slice(i, i + 200)]);
  const main = await defaultBranch(root);
  return { branch: s.branch, base: fresh ? '' : s.head.slice(0, 8), files, diff: diff + extra, defaultBranch: main, newBranch: await newBranch(root, wish) };
}

// Everything a reviewer should see, as text: the branch's own commits since it left the default branch, plus
// what is not committed yet. Handed over in the message, so a reviewer needs no commands to find it.
const MOST = 60_000;
export async function toReview(folder) {
  const at = await where(folder);
  if (!at) throw new Problem('This folder is not a git repository, so there are no changes to review.', 409);
  const root = at.root, s = await status(root), main = await defaultBranch(root);
  let base = s.head === '(initial)' ? EMPTY_TREE : 'HEAD';
  if (base === 'HEAD' && main && s.branch !== main) {
    for (const from of [main, `origin/${main}`]) {
      const fork = (await look(root, ['merge-base', from, 'HEAD']).catch(() => '')).trim();
      if (fork) { base = fork; break; }
    }
  }
  const flags = ['--no-ext-diff', '--no-textconv', '--no-renames', '--ignore-submodules=all', '--no-color'];
  const fresh = s.files.filter(f => f.status === 'new').map(f => ({ path: f.path, ...added(root, f.path) }));
  const diff = await look(root, ['diff', ...flags, base]) + fresh.map(f => f.diff || `New file ${f.path} (${f.note})\n`).join('');
  if (!diff.trim()) throw new Problem('There are no changes to review yet.', 409);
  if (diff.length <= MOST) return `The changes:\n\n${diff}`;
  const names = (await look(root, ['diff', ...flags, '--name-only', '-z', base])).split('\0').filter(Boolean).concat(fresh.map(f => f.path));
  return `The changes are too long to show here. Read these files, compared with ${base === 'HEAD' ? 'the last commit' : `commit ${base.slice(0, 12)}`}:\n\n${names.join('\n')}`;
}

const failed = what => e => { throw new Problem(`${what}\n\n${`${e.out || ''}${e.err || e.message}`.slice(-4000)}`, 409); };
const HANDS = { timeout: 5 * 60_000, env: { GIT_TERMINAL_PROMPT: '0' } };

// A normal commit, so the user's own identity, signing and hooks apply.
export async function commit(folder, { files, message, branch }) {
  const at = await where(folder);
  if (!at) throw new Problem('This folder is not a git repository.', 409);
  if (typeof message !== 'string' || !message.trim()) throw new Problem('Write a commit message first.');
  const changed = new Set((await status(at.root)).files.map(f => f.path));
  if (!Array.isArray(files) || !files.length || !files.every(f => changed.has(f))) throw new Problem('Tick the files to commit. If they changed just now, open Changes again.');
  const plain = (args, more) => git(at.root, ['--literal-pathspecs', ...args], { ...HANDS, ...more });
  if (branch) {
    const bad = 'That is not a usable branch name. Try another.';
    if (typeof branch !== 'string' || branch.startsWith('-')) throw new Problem(bad);
    await look(at.root, ['check-ref-format', '--branch', branch]).catch(() => { throw new Problem(bad); });
    await plain(['switch', '-c', branch]).catch(failed('The new branch was not made.'));
  }
  const here = files.filter(f => fs.lstatSync(path.join(at.root, f), { throwIfNoEntry: false }));
  if (here.length) await plain(['add', '--', ...here]).catch(failed('Nothing was committed.'));
  await plain(['commit', '-F', '-', '--', ...files], { input: `${message.trim()}\n` }).catch(failed('The commit did not go through. Your message is kept.'));
  forget();
  return { ok: true };
}

export const push = (folder, branch) => git(folder, ['push', '--set-upstream', 'origin', `refs/heads/${branch}:refs/heads/${branch}`], HANDS)
  .catch(failed('The push did not go through.'));
