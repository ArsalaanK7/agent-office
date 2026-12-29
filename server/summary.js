// What the user did on GitHub in a day or a week, through their own `gh`: pull requests, reviews, and pushes with their commits.
// It only reads, and fixed rules put it into words.
import { clip, MINUTE, Problem, which } from './lib.js';
import { NO_GH } from './pr.js';
import { ask } from './prs.js';

const PAGES = 3, LOOKUPS = 60, TITLES = 20;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const words = (d, how) => d.toLocaleDateString('en-GB', how);

// The days as this Mac counts them. `to` is the first moment after them.
export function daysOf(days, now = new Date()) {
  const start = back => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back), long = { weekday: 'long', day: 'numeric', month: 'long' }, short = { day: 'numeric', month: 'long' };
  if (days === 'today') return { from: start(0), to: start(-1), name: `Today, ${words(now, long)}` };
  if (days === 'yesterday') return { from: start(1), to: start(0), name: `Yesterday, ${words(start(1), long)}` };
  if (days === 'week') return { from: start(6), to: start(-1), name: `Last 7 days, ${words(start(6), short)} to ${words(now, short)}` };
  throw new Problem('Pick Today, Yesterday or Last 7 days.');
}

// Each branch that was pushed to in that time, newest first. `events`: GitHub's own list, newest first. `steps`: from which commit to
// which, one for each run of pushes that nobody else pushed in between of. A new branch is an event of its own that names no commit:
// where it stood is only known once it is pushed to again.
export function branchesOf(events, from, to) {
  const found = new Map(), some = sha => (/[1-9a-f]/.test(sha || '') ? sha : '');
  for (const e of [...events].reverse()) {
    const p = e.payload || {}, made = e.type === 'CreateEvent' && p.ref_type === 'branch', at = Date.parse(e.created_at);
    if (!made && !(e.type === 'PushEvent' && /^refs\/heads\//.test(p.ref) && some(p.head))) continue;
    const branch = p.ref.replace(/^refs\/heads\//, ''), key = `${e.repo.name} ${branch}`;
    let b = found.get(key);
    if (at >= to && b) b.head ||= some(p.before);
    if (at < from || at >= to) continue;
    if (made || !b) found.set(key, b = { repo: e.repo.name, branch, main: p.master_branch || '', made: made || !some(p.before), steps: [], head: '' });
    b.at = at;
    if (made) continue;
    const last = b.steps.at(-1);
    if (last?.[1] === p.before) last[1] = p.head; else if (some(p.before)) b.steps.push([p.before, p.head]);
    b.head = p.head;
  }
  return [...found.values()].sort((a, b) => b.at - a.at);
}

// Commits that only came along with a merge of the default branch, or of a pull request on GitHub, are not this branch's own.
export function ownOf(commits, main) {
  const all = new Map(commits.map(c => [c.sha, c])), own = new Set(), next = [commits.at(-1)?.sha];
  const along = title => /^Merge pull request #\d/.test(title) || (main && [`Merge branch '${main}'`, `Merge remote-tracking branch 'origin/${main}'`, `Merge remote-tracking branch 'upstream/${main}'`].some(s => title.startsWith(s)));
  while (next.length) {
    const c = all.get(next.pop());
    if (!c || own.has(c.sha)) continue;
    own.add(c.sha);
    next.push(...(along(c.title) ? c.parents.slice(0, 1) : c.parents));
  }
  return commits.filter(c => own.has(c.sha));
}

const FOUND = `query($q:String!,$login:String!,$after:String){search(type:ISSUE,query:$q,first:100,after:$after){issueCount pageInfo{hasNextPage endCursor}
 nodes{... on PullRequest{number title url createdAt mergedAt closedAt author{login} headRefName headRepository{nameWithOwner} repository{nameWithOwner} reviews(author:$login,last:50){nodes{state submittedAt}}}}}}`;

export async function summary(days, now = new Date()) {
  const { from, to, name } = daysOf(days, now), notes = new Set(), inside = at => { const t = Date.parse(at || ''); return t >= from && t < to; };
  if (!which('gh')) throw new Problem(NO_GH, 409);
  const api = async (path, ...more) => JSON.parse(await ask(undefined, ['api', path, ...more]));
  // Some organisations hold their part back from gh until it is let in. The rest is still worth having.
  const graph = async (query, vars, field) => {
    try { return (await api('graphql', '-f', `query=${query}`, ...Object.entries(vars).flatMap(([k, v]) => ['-f', `${k}=${v}`]))).data; } catch (e) {
      let data = null;
      try { data = JSON.parse(e.out).data; } catch { /* no answer at all */ }
      if (!data || (field && !data[field])) throw e;
      if (field) notes.add(`GitHub held something back. ${e.message.replace('GitHub said no. ', '')}`);
      return data;
    }
  };
  const user = await api('user'), login = user.login, since = `updated:>=${from.toISOString().slice(0, 19)}Z sort:updated-desc`;

  async function pulls(which) {
    const out = [];
    for (let page = 1, after; ; page++) {
      const { search } = await graph(FOUND, { q: `is:pr ${which} ${since}`, login, ...(after && { after }) }, 'search');
      out.push(...search.nodes.filter(p => p?.number));
      if (!search.pageInfo.hasNextPage) return out;
      if (page === PAGES) { notes.add(`Only the ${PAGES * 100} pull requests that changed last were looked at.`); return out; }
      after = search.pageInfo.endCursor;
    }
  }
  async function events() {
    const out = [];
    // GitHub gives no more than three pages of a hundred, and fewer to a page now and then.
    for (let page = 1; page <= PAGES; page++) {
      const got = await api(`users/${encodeURIComponent(login)}/events?per_page=100&page=${page}`);
      out.push(...got);
      if (!got.length || Date.parse(got.at(-1).created_at) < from) return out;
    }
    notes.add(`GitHub only lists the last ${PAGES * 100} things you did, back to ${new Date(out.at(-1).created_at).toLocaleString('en-GB', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}. Pushes before that are missing.`);
    return out;
  }
  const [mine, others, list] = await Promise.all([pulls('author:@me'), pulls('reviewed-by:@me -author:@me'), events()]);

  // ---- pushes: which commits came onto each branch
  const branches = branchesOf(list, from, to), repos = [...new Set(branches.map(b => b.repo))];
  if (repos.length) {
    const got = await graph(`query{${repos.map((r, i) => { const [owner, repo] = r.split('/'); return `r${i}:repository(owner:${JSON.stringify(owner)},name:${JSON.stringify(repo)}){defaultBranchRef{name}}`; }).join(' ')}}`, {});
    for (const b of branches) b.main = got[`r${repos.indexOf(b.repo)}`]?.defaultBranchRef?.name || b.main;
  }
  let asked = 0;
  // Oldest first. null: GitHub does not have them any more, or will not say.
  async function commits(b, path) {
    if (asked >= LOOKUPS) { b.skipped = true; return null; }
    asked++;
    let got;
    try { got = await api(`repos/${b.repo}/${path}`); } catch (e) { if (e.status !== 502 || /rate limit/i.test(e.message)) throw e; return null; }
    const rows = path.startsWith('commits?') ? got.reverse() : got.commits || got;
    return { status: got.status, cut: rows.length < got.total_commits || (!got.commits && rows.length === 100) ? rows.length : 0, own: ownOf(rows.map(c => ({ sha: c.sha, parents: c.parents.map(p => p.sha), made: Date.parse(c.commit.author?.date), title: c.commit.message.split('\n')[0] })), b.main) };
  }
  const between = (a, b) => `compare/${encodeURIComponent(a)}...${encodeURIComponent(b)}`;
  async function read(b) {
    const got = b.made ? [] : await Promise.all(b.steps.map(([x, y]) => commits(b, between(x, y)))), first = b.branch === b.main;
    b.commits = got.flatMap(g => g?.own || []);
    b.cut = got.find(g => g?.cut)?.cut;
    b.lost = b.made || got.includes(null);
    b.rewritten = got.some(g => ['diverged', 'behind'].includes(g?.status));
    if (!b.lost && (first || !got.some(g => g?.status === 'diverged'))) return;
    // A new branch, one whose old commits are gone, or one that was rewritten, maybe on top of a newer default branch: what it has
    // beyond the default branch. Once it is merged that is nothing, and the branch itself may be gone, but its pull request still knows.
    const pr = mine.find(p => p.headRefName === b.branch && p.headRepository?.nameWithOwner === b.repo);
    for (const path of first ? [b.made && `commits?per_page=100&sha=${encodeURIComponent(b.head || b.branch)}`] : [b.head && b.main && between(b.main, b.head), pr && `pulls/${pr.number}/commits?per_page=100`, !b.head && !pr && b.main && between(b.main, b.branch)]) {
      if (!path) continue;
      const more = await commits(b, path);
      if (more && (more.own.length || !b.commits.length)) { b.commits = more.own; b.cut = more.cut; b.lost = false; }
      if (more?.own.length) return;
    }
  }
  for (let i = 0; i < branches.length; i += 6) await Promise.all(branches.slice(i, i + 6).map(read));
  for (const b of branches) if (b.cut) notes.add(`Only ${b.cut} commits on ${b.branch} in ${b.repo} were read.`);
  if (branches.some(b => b.skipped)) notes.add(`That was more than Agent Office looks up at once, so ${plural(branches.filter(b => b.skipped).length, 'branch', 'branches')} may be without some or all commits.`);
  if (now - to < 6 * 60 * MINUTE) notes.add('GitHub lists pushes with a delay, now and then of hours, so the newest ones can be missing.');

  // ---- in words. Default branches come last, so that a commit is listed on the branch it was made on.
  const parts = new Map(), add = (repo, line) => parts.set(repo, [...(parts.get(repo) || []), line]), n = { opened: 0, merged: 0, closed: 0, reviewed: 0, commits: 0, branches: branches.length };
  const link = p => `[#${p.number}](${p.url}) ${clip(p.title, 200)}`;
  const byNumber = (a, b) => a.number - b.number;
  for (const p of mine.sort(byNumber)) {
    const did = [inside(p.createdAt) && 'opened', inside(p.mergedAt) && 'merged', !p.mergedAt && inside(p.closedAt) && 'closed'].filter(Boolean);
    for (const d of did) n[d]++;
    if (did.length) add(p.repository.nameWithOwner, `- ${did.join(' and ').replace('closed', 'closed without merging').replace(/^./, c => c.toUpperCase())} ${link(p)}`);
  }
  for (const p of others.sort(byNumber)) {
    const said = p.reviews.nodes.filter(r => inside(r.submittedAt)).map(r => r.state);
    if (!said.length) continue;
    n.reviewed++;
    add(p.repository.nameWithOwner, `- Reviewed ${link(p)} (by ${p.author?.login || 'someone who left'}, ${{ APPROVED: 'approved', CHANGES_REQUESTED: 'asked for changes' }[said.findLast(s => s !== 'COMMENTED')] || 'commented'})`);
  }
  const counted = new Set();
  for (const b of branches.sort((x, y) => (x.branch === x.main) - (y.branch === y.main))) {
    // The same commit again after a rebase has another id, but keeps its title and the time it was made.
    const fresh = b.commits.filter(c => { const key = `${c.made} ${c.title}`; return !counted.has(key) && counted.add(key); });
    n.commits += fresh.length;
    const but = b.skipped ? '' : b.lost ? `. ${fresh.length ? 'Some of its' : 'Its'} commits could not be read` : fresh.length ? '' : b.commits.length ? '. Its commits are listed on another branch' : '. No new commits came with it';
    add(b.repo, [`- Pushed ${fresh.length ? `${plural(fresh.length, 'commit')} ` : ''}to \`${b.branch}\`${b.made ? ', a new branch' : b.rewritten ? ', and rewrote what was there' : ''}${but}`,
      ...fresh.slice(-TITLES).map(c => `  - ${clip(c.title, 200)}`), ...(fresh.length > TITLES ? [`  - And ${fresh.length - TITLES} earlier ones`] : [])].join('\n'));
  }
  const totals = [n.opened && `${plural(n.opened, 'pull request')} opened`, n.merged && `${n.merged} merged`, n.closed && `${n.closed} closed without merging`, n.reviewed && `${n.reviewed} reviewed`, n.branches && `${n.commits ? `${plural(n.commits, 'commit')} pushed` : 'pushes'} to ${plural(n.branches, 'branch', 'branches')}`].filter(Boolean);
  if (totals.length && !n.opened) totals[0] = totals[0].replace(/^(\d+) (?=merged|closed|reviewed)/, (_, c) => `${plural(+c, 'pull request')} `);
  const text = [`**${name}:** ${totals.join(', ') || 'a quiet time on GitHub. No pull request opened, merged, closed or reviewed, and no push'}.`,
    ...[...parts].sort(([a], [b]) => a.localeCompare(b)).map(([repo, lines]) => `## ${repo}\n\n${lines.join('\n')}`)].join('\n\n');
  return { login, host: new URL(user.html_url).host, text: `${text}\n`, notes: [...notes] };
}
