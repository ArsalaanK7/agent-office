// Pull requests through the user's own `gh`. Title and description come from fixed rules, never from a model.
import fs from 'node:fs';
import path from 'node:path';
import * as git from './git.js';
import { clip, list, Problem, run, which } from './lib.js';

const NAME = /^pull_request_template\.(md|markdown|txt)$/i, DIR = /^pull_request_template$/i;

// Where GitHub looks: the root, docs/ and .github/, in any letter case, one file or a folder of them.
export function templates(root) {
  const real = fs.realpathSync(root), out = [];
  const add = rel => {
    try {
      const file = fs.realpathSync(path.join(root, rel));
      const s = fs.statSync(file);
      // A link out of the repository must not put another file into the description.
      if (file.startsWith(real + path.sep) && s.isFile() && s.size < 100_000) out.push({ name: rel, body: fs.readFileSync(file, 'utf8') });
    } catch { /* gone */ }
  };
  for (const d of ['', ...list(root).filter(f => /^(\.github|docs)$/i.test(f))]) {
    for (const f of list(path.join(root, d)).sort()) {
      if (NAME.test(f)) add(path.join(d, f));
      else if (DIR.test(f)) for (const t of list(path.join(root, d, f)).sort()) if (/\.(md|markdown|txt)$/i.test(t)) add(path.join(d, f, t));
    }
  }
  return out;
}

export const titleOf = (commits, branch) => (commits.length === 1 ? commits[0] : branch.split('/').pop().replace(/[-_]+/g, ' ').replace(/^./, c => c.toUpperCase()));
const plainBody = commits => `## Summary\n\n\n## Changes\n\n${commits.map(c => `- ${c}`).join('\n')}\n\n## Testing\n\n`;

// The commit titles go under a template's "Changes" heading. Nothing already there is touched.
export function fillIn(body, commits) {
  if (!commits.length) return body;
  return body.replace(/^(#{1,6}[ \t]*(?:list of )?(?:changes|what (?:has )?changed)\b[^\n]*\n)/im, (_, heading) => `${heading}\n${commits.map(c => `- ${c}`).join('\n')}\n`);
}

export const gh = (folder, args, input) => run(which('gh'), args, { cwd: folder, input, timeout: 60_000, env: { GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } });

export const NO_GH = 'The GitHub command line, gh, is not installed. Get it from cli.github.com, then come back.';
// What stands between this repository and GitHub, or ''.
export async function reach(root) {
  const remote = (await git.look(root, ['remote', 'get-url', 'origin']).catch(() => '')).trim();
  if (!remote) return 'This repository has no remote called origin. Add one with git remote add, then try again.';
  if (!which('gh')) return NO_GH;
  return /(^|@|\/\/)[^/:]*github[^/:]*[:/]/i.test(remote) ? '' : 'The origin remote is not on GitHub, and this only works with GitHub.';
}

// The pull request of each agent's branch, asked of GitHub every two minutes: open (and whether changes are asked for) or
// when it was merged. A branch is remembered after the agent left it, and an open pull request also after a restart (`store`).
// shortcut: only branches an agent was seen on; a pull request it only named by number is not watched.
export function watchPulls(changed, store = { read: () => ({}), write: () => {} }) {
  const branches = new Map(), seen = new Map(), met = new Set(), began = new Map(), busy = new Set(), key = on => `${on.root}\0${on.branch}`;
  for (const [id, { root, branch, open, changes }] of Object.entries(store.read())) {
    met.add(id);
    branches.set(id, { root, branch });
    seen.set(key({ root, branch }), { at: 0, merged: 0, open, changes });
  }
  const save = () => store.write(Object.fromEntries([...branches].flatMap(([id, on]) => {
    const k = seen.get(key(on));
    return k?.open ? [[id, { ...on, open: true, changes: k.changes }]] : [];
  })));
  const ask = async ({ root, branch }, k) => {
    if (await reach(root)) return;
    const p = JSON.parse(await gh(root, ['pr', 'view', branch, '--json', 'state,mergedAt,reviewDecision,latestReviews']));
    // reviewDecision is empty where the repository asks for no review: then the reviews themselves say.
    const open = p.state === 'OPEN', got = { merged: Date.parse(p.mergedAt) || 0, open,
      changes: open && (p.reviewDecision ? p.reviewDecision === 'CHANGES_REQUESTED' : !!p.latestReviews?.some(r => r.state === 'CHANGES_REQUESTED')) };
    if (Object.keys(got).every(x => k[x] === got[x])) return;
    Object.assign(k, got);
    save();
    changed();
  };
  const of = id => (branches.has(id) && seen.get(key(branches.get(id)))) || null;
  return {
    // An agent takes a branch when first seen and while at work, so that a later switch of the same copy does not hand it to everyone resting there.
    see(id, root, branch, working) {
      if (branch && (working || !met.has(id))) {
        met.add(id);
        if (!['main', 'master', '(detached)'].includes(branch)) branches.set(id, { root, branch });
      }
      if (working ? !busy.has(id) : !began.has(id)) began.set(id, Date.now());
      const on = branches.get(id), stopped = !working && busy.has(id);
      if (working) busy.add(id); else busy.delete(id);
      if (!on) return;
      const k = seen.get(key(on)) || { at: 0, merged: 0, open: false, changes: false };
      seen.set(key(on), k);
      if (!stopped && Date.now() - k.at < 120_000) return; // it may have merged just now, and it is soon asleep
      k.at = Date.now();
      ask(on, k).catch(() => {}); // no pull request, or GitHub is out of reach
    },
    // Only a merge since its latest work began: new work ends the smile.
    merged: id => (of(id)?.merged >= began.get(id) ? of(id).merged : 0),
    state: id => (of(id)?.open ? (of(id).changes ? 'changes' : 'open') : ''),
    open: () => [...branches.keys()].filter(id => of(id)?.open),
  };
}

export async function about(folder) {
  const none = why => ({ ready: false, why, base: '', bases: [], title: '', body: '', templates: [], existing: null });
  const at = await git.where(folder);
  if (!at) return none('This folder is not a git repository.');
  const { branch } = await git.status(at.root);
  const base = await git.defaultBranch(at.root) || 'main';
  const bases = (await git.look(at.root, ['for-each-ref', '--format=%(refname:lstrip=3)', 'refs/remotes/origin'])).split('\n').filter(b => b && b !== 'HEAD');
  const count = range => git.look(at.root, ['log', '--format=%s', '-n', '100', range, '--']).then(t => t.split('\n').filter(Boolean).reverse()).catch(() => []);
  const commits = await count(bases.includes(base) ? `refs/remotes/origin/${base}..HEAD` : `refs/heads/${base}..HEAD`);
  const found = templates(at.root).map(t => ({ name: t.name, body: fillIn(t.body, commits) }));
  const info = { ...none(''), base, bases: bases.length ? bases : [base], branch, title: titleOf(commits, branch), body: found[0]?.body ?? plainBody(commits), templates: found, commits };
  const stop = why => ({ ...info, why });
  const no = await reach(at.root);
  if (no) return stop(no);
  if (branch === '(detached)') return stop('You are not on a branch. Make one by committing first.');
  if (branch === base) return stop(`You are on ${base}. Commit to a new branch first.`);
  try { await gh(at.root, ['auth', 'status']); } catch { return stop('gh is not signed in. Run gh auth login in a terminal.'); }
  let repo;
  try { repo = JSON.parse(await gh(at.root, ['repo', 'view', '--json', 'viewerPermission'])); } catch (e) { return stop(`gh could not open this repository. ${clip(e.err || e.message, 200)}`); }
  if (repo.viewerPermission === 'NONE') return stop('Your GitHub account has no rights to this repository. Ask its owner.');
  // Fails when there is none.
  const old = JSON.parse(await gh(at.root, ['pr', 'view', branch, '--json', 'number,title,url,state']).catch(() => 'null'));
  if (old?.state !== 'OPEN') return { ...info, ready: true };
  return { ...info, ready: true, existing: { number: old.number, title: old.title, url: old.url } };
}

export async function create(folder, { base, title, body, draft }) {
  if (typeof title !== 'string' || !title.trim()) throw new Problem('Give the pull request a title.');
  const info = await about(folder);
  if (!info.ready) throw new Problem(info.why, 409);
  if (!info.existing) {
    if (!info.bases.includes(base)) throw new Problem('Pick the base branch from the list.');
    if (typeof body !== 'string') throw new Problem('The description is missing. Write one first.');
  }
  const { root } = await git.where(folder);
  await git.push(root, info.branch);
  if (info.existing) return { url: info.existing.url };
  const out = await gh(root, ['pr', 'create', `--base=${base}`, `--head=${info.branch}`, `--title=${title.trim()}`, '--body-file=-', ...(draft ? ['--draft'] : [])], body)
    .catch(e => { throw new Problem(`Your branch was pushed, but gh did not open the pull request.\n\n${clip(e.err || e.message, 1000)}`, 409); });
  return { url: out.match(/https:\/\/\S+/)?.[0] || '' };
}

const START = '<<<PULL REQUEST>>>', END = '<<<END PULL REQUEST>>>';
export const fillMessage = (template, commits) => `Fill in the title and description for a pull request of the work on this branch. Do not change any file, and do not commit, push or create anything.

Keep every heading and line of the template; fill it in, and drop nothing.

Commits:
${commits.map(c => `- ${c}`).join('\n')}

Template:
${template}

Reply with the finished text between these two marker lines, the title on the first line between them and the description after it.
${START}
${END}`;
// What stands between the last pair of marker lines, or null.
export function filled(text) {
  const lines = String(text).split('\n').map(l => l.trimEnd()), from = lines.findLastIndex(l => l.trim() === START), to = lines.findIndex((l, i) => i > from && l.trim() === END);
  if (from < 0 || to < 0) return null;
  const [title, ...body] = lines.slice(from + 1, to).join('\n').trim().split('\n');
  return title ? { title: title.replace(/^#+\s*|^Title:\s*/i, ''), body: body.join('\n').trim() } : null;
}
