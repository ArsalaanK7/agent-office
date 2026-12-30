// Plain git and nothing else. Looking is read-only and set up so that a folder's own settings can never
// make it run a program. Only `commit` and `push`, on the user's click, behave like git in a terminal, and only
// `dropWorktree`, on the user's click too, takes something away.
import fs from 'node:fs';
import path from 'node:path';
import { clip, isDir, Problem, run, which } from './lib.js';
import { secretFiles, secretsInDiff, secretsInText } from './secrets.js';

const SAFE = ['--no-pager', '--no-optional-locks', '--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.pager=cat', '-c', 'diff.external=', '-c', 'core.quotePath=false', '-c', 'log.showSignature=false'];
const ENV = { GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', LC_ALL: 'C' };
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const BIG_FILE = 200_000, BIG_LINES = 3000;

const git = (folder, args, opts = {}) => run(which('git') || 'git', ['-C', folder, ...args], { timeout: 15_000, env: ENV, ...opts });

// A repository can name programs as "filters", which git runs while comparing files. Each one found is switched off.
export async function look(folder, args, opts) {
  const names = await git(folder, [...SAFE, 'config', '--list', '--name-only', '-z']).catch(() => '');
  const off = [...new Set(names.split('\0').filter(n => /^filter\..*\.(clean|smudge|process|required)$/is.test(n)))]
    .flatMap(n => ['-c', /\.required$/i.test(n) ? `${n}=false` : `${n}=`]);
  return git(folder, [...SAFE, ...off, ...args], opts);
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
      // Its worktree was taken away: who rests there still belongs to the project.
      else if (old?.value && !isDir(folder)) value = { ...old.value, changed: 0, ahead: 0, behind: 0 };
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

// How many commits `push` would send, or null where there is nowhere to push to.
async function unpushed(root, s) {
  if (s.branch === '(detached)' || s.head === '(initial)' || !await look(root, ['remote', 'get-url', 'origin']).catch(() => '')) return null;
  const there = `refs/remotes/origin/${s.branch}`, known = (await look(root, ['for-each-ref', '--format=%(refname)', there])).split('\n').includes(there);
  return +await look(root, ['rev-list', '--count', 'HEAD', '--not', known ? there : '--remotes=origin']);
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
  return { branch: s.branch, base: fresh ? '' : s.head.slice(0, 8), files, diff: diff + extra, defaultBranch: main, newBranch: await newBranch(root, wish), behind: s.behind, unpushed: await unpushed(root, s) };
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

// ---- secrets: what is about to leave is read first, and a find stops it
// shortcut: files git takes for binary, files over 10 MB and the merging itself in merge commits are not read, look there too when one ever slips through.
const LINES = ['-U0', '--no-ext-diff', '--no-textconv', '--no-renames', '--ignore-submodules=all', '--no-color', '--src-prefix=a/', '--dst-prefix=b/'], LONG = { timeout: 60_000 };
function stop(what, found, how) {
  if (!found.length) return;
  const most = 10, all = [...new Set(found)];
  throw new Problem(`${what} This looks like a secret:\n\n${all.slice(0, most).join('\n')}${all.length > most ? `\nand ${all.length - most} more` : ''}\n\n${how}`, 409);
}
const unread = (what, how) => () => { throw new Problem(`${what} It could not be checked for secrets, which can happen when it is very large. ${how}`, 409); };
async function checkFiles(root, s, files) {
  const what = 'Nothing was committed.', how = 'If it belongs in the repository all the same, commit in a terminal.', picked = s.files.filter(f => files.includes(f.path));
  const fresh = picked.filter(f => f.status === 'new'), old = picked.filter(f => f.status !== 'new' && f.status !== 'deleted').map(f => f.path);
  const found = secretFiles(picked.filter(f => f.status === 'new' || f.status === 'added').map(f => f.path));
  for (const f of fresh) {
    const file = path.join(root, f.path), at = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!at?.isFile() || at.size > 10 << 20) continue;
    const data = fs.readFileSync(file);
    if (!data.includes(0)) found.push(...secretsInText(f.path, data.toString('utf8')));
  }
  const base = s.head === '(initial)' ? EMPTY_TREE : 'HEAD';
  for (let i = 0; i < old.length; i += 200) found.push(...secretsInDiff(await look(root, ['diff', ...LINES, base, '--', ...old.slice(i, i + 200)], LONG).catch(unread(what, how))));
  stop(what, found, `Take it out, or untick the file. ${how}`);
}
// Every commit that origin does not have yet: one that was undone later would still be sent.
async function checkCommits(folder, branch) {
  const what = 'Nothing was pushed.', how = 'If it may be sent all the same, push in a terminal.', which = [`refs/heads/${branch}`, '--not', '--remotes=origin', '--'];
  const log = (...args) => look(folder, ['-c', 'log.showRoot=true', 'log', ...args, ...which], LONG).catch(unread(what, how));
  const names = (await log('--format=', '--name-only', '--no-renames', '--diff-filter=A', '-z')).split('\0').map(n => n.trim()).filter(Boolean);
  const found = [...secretFiles(names), ...secretsInDiff(await log('-p', '--format=commit %h', ...LINES))];
  stop(what, found, `A new commit that takes it out is not enough, because the old one is sent too. Take it out of the commit itself, for example with git rebase. ${how}`);
}

const failed = what => e => { throw new Problem(`${what}\n\n${`${e.out || ''}${e.err || e.message}`.slice(-4000)}`, 409); };
const HANDS = { timeout: 5 * 60_000, env: { GIT_TERMINAL_PROMPT: '0' } };

// A normal commit, so the user's own identity, signing and hooks apply.
export async function commit(folder, { files, message, branch }) {
  const at = await where(folder);
  if (!at) throw new Problem('This folder is not a git repository.', 409);
  if (typeof message !== 'string' || !message.trim()) throw new Problem('Write a commit message first.');
  const now = await status(at.root), changed = new Set(now.files.map(f => f.path));
  if (!Array.isArray(files) || !files.length || !files.every(f => changed.has(f))) throw new Problem('Tick the files to commit. If they changed just now, press Look again.');
  await checkFiles(at.root, now, files);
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

export async function push(folder, branch) {
  await checkCommits(folder, branch);
  await git(folder, ['push', '--set-upstream', 'origin', `refs/heads/${branch}:refs/heads/${branch}`], HANDS).catch(failed('The push did not go through.'));
  forget();
}

// ---- worktrees: the copies of a repository, and taking one away
const inside = (file, folder) => file === folder || file.startsWith(folder + path.sep);
// The true path, in the letter case it has on disk. A folder that is gone keeps the one it was given.
const real = folder => { try { return fs.realpathSync.native(folder); } catch { return folder; } };

// Why a copy cannot be taken away, or ''. The window shows it, and it is asked again right before.
function whyKept(w) {
  if (w.main) return 'This is the repository’s own copy, so it always stays.';
  if (w.locked) return `It is locked${w.lock ? `: ${w.lock}` : ''}. Unlock it first, with git worktree unlock.`;
  const busy = w.who.find(p => p.busy);
  if (busy) return `${busy.name} is at work here or waits for your answer. Let it finish or stop it first.`;
  if (w.holds) return 'Another worktree is inside this folder. Remove that one first.';
  if (!w.gone && w.changed === null) return 'Git could not read this folder, so it is left alone. Run git status there in a terminal to see why.';
  if (w.modules) return 'It has submodules, and git would erase their commits together with the worktree. Push those first, then run git worktree remove --force in a terminal.';
  // Nothing would point to these commits any more, and git deletes such commits after a while.
  if (w.lost) return `It is not on a branch, and some of its commits are on no branch, tag or remote, so they would be lost. Make a branch for them first: git branch new-name ${w.head.slice(0, 10)}`;
  return '';
}

// `people()`: everyone in the office, [{ id, parentId, name, where, busy }]. Asked last, so that it is true at that moment.
async function copies(folder, people) {
  const at = await where(folder);
  if (!at) throw new Problem('This folder is not a git repository.', 409);
  const all = (await look(at.root, ['worktree', 'list', '--porcelain', '-z'])).split('\0\0').filter(Boolean).map((text, i) => {
    const row = Object.fromEntries(text.split('\0').map(l => [l.split(' ')[0], l.slice(l.indexOf(' ') + 1 || l.length)]));
    return { path: row.worktree, head: row.HEAD || '', branch: (row.branch || '').replace(/^refs\/heads\//, ''), main: !i, locked: row.locked !== undefined, lock: row.locked || '' };
  });
  // From the main copy: it is there also after the others have gone.
  const root = all[0].path, base = await defaultBranch(root) || '';
  const refs = async (...names) => (await look(root, ['for-each-ref', '--count=2', '--format=%(refname)', ...names])).split('\n').filter(Boolean);
  const tops = base ? await refs(`refs/heads/${base}`, `refs/remotes/origin/${base}`) : [], remote = (await refs('refs/remotes')).length > 0;
  async function about(w) {
    const gone = !isDir(w.path), born = /[1-9a-f]/.test(w.head), s = gone ? null : await status(w.path).catch(() => null);
    // How many of its commits none of these hold. null: git cannot tell.
    const beyond = (...held) => (born ? look(root, ['rev-list', '--count', w.head, '--not', ...held]).then(Number, () => null) : 0);
    const [ahead, unpushed, lost, time, own] = await Promise.all([
      tops.length ? beyond(...tops) : null, remote ? beyond('--remotes') : null, w.branch ? 0 : beyond('--branches', '--tags', '--remotes'),
      born ? look(root, ['log', '-1', '--format=%ct', w.head]).catch(() => 0) : 0,
      gone ? '' : look(w.path, ['rev-parse', '--absolute-git-dir']).catch(() => ''),
    ]);
    // Whoever rests in a folder that is gone is not in the copy around it.
    const here = people().filter(p => inside(real(p.where), w.path) && (p.busy || gone || isDir(p.where))), nearer = all.filter(x => x !== w && inside(x.path, w.path));
    const x = {
      ...w, gone, ahead, unpushed, lost: lost !== 0, at: time * 1000,
      // A folder that has lost its own link to git answers for the repository around it.
      changed: s && s.branch === (w.branch || '(detached)') ? s.files.length : null,
      holds: !gone && nearer.some(n => isDir(n.path)), modules: !!own && isDir(path.join(own.trimEnd(), 'modules')),
      who: here.filter(p => !nearer.some(n => inside(real(p.where), n.path)) && (p.busy || !here.some(m => m.id === p.parentId))).map(({ id, name, busy }) => ({ id, name, busy })),
    };
    x.why = whyKept(x);
    x.finished = !x.why && !gone && x.changed === 0 && ahead === 0 && !x.who.length;
    return x;
  }
  return { root, base, all, about };
}

export async function worktrees(folder, people) {
  const { base, all, about } = await copies(folder, people), rows = [];
  for (let i = 0; i < all.length; i += 6) rows.push(...await Promise.all(all.slice(i, i + 6).map(about)));
  return { base, items: rows.map(({ lost, holds, modules, head, ...w }) => ({ ...w, head: head.slice(0, 10) })).sort((a, b) => b.main - a.main || b.at - a.at) };
}

// The folder goes to the Trash with everything in it, then git forgets the copy. `forget`: the folder is gone already.
// `sure`: the user has said yes to losing changes. `branch`: take its branch away too.
export async function dropWorktree(folder, { path: target, forget: only, sure, branch }, { people, trash }) {
  const { root, base, all, about } = await copies(folder, people), w = all.find(x => x.path === target);
  if (!w) throw new Problem('That worktree is not on the list any more. Look again.', 404);
  const x = await about(w);
  if (x.why) throw new Problem(x.why, 409);
  if (x.gone !== (only === true)) throw new Problem(`Its folder is ${x.gone ? 'gone' : 'there again'}, so nothing was done. Look again.`, 409);
  if (x.changed && sure !== true) throw new Problem(`${x.changed === 1 ? '1 file' : `${x.changed} files`} in it changed and ${x.changed === 1 ? 'is' : 'are'} not committed. The Trash will have the only copy of those changes.`, 412);
  if (!x.gone) await trash([x.path]);
  const change = args => git(root, [...SAFE, ...args]), first = e => clip(String(e.err || e.message).split('\n')[0].replace(/^(error|fatal): /, ''), 300);
  await change(['worktree', 'remove', x.path]).catch(e => { throw new Problem(`${x.gone ? '' : 'The folder is in the Trash, but '}git did not take it off its list: ${first(e)} Look again.`, 409); });
  let note = '';
  if (branch === true && x.branch) {
    if (x.branch === base || x.ahead !== 0) note = `The branch ${x.branch} stayed: ${x.branch === base ? 'it is the default branch' : `it has commits that are not in ${base || 'the default branch'}`}.`;
    // -d, never -D: git looks once more whether anything would be lost.
    else await change(['branch', '-d', '--', x.branch]).catch(e => { note = `The branch ${x.branch} stayed. Git said: ${first(e)}`; });
  }
  return { ok: true, note };
}
