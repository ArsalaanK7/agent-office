// Reviewing pull requests through the user's own `gh`: reading them, sending a review with comments on lines, and putting
// a question to an agent. Reading changes nothing, and nothing is sent to GitHub before the user presses the button for it.
import { rollup } from './ci.js';
import { clip, Problem, which } from './lib.js';
import { gh, NO_GH, reach } from './pr.js';

const MOST = 60_000, ONE_FILE = 30_000;

// gh in words for the person using the app.
export async function ask(root, args, input) {
  try { return await gh(root, args, input); } catch (e) {
    let said = '';
    try { const j = JSON.parse(e.out); said = [j.message, ...(j.errors || []).map(x => (typeof x === 'string' ? x : x.message))].filter(Boolean).join('. '); } catch { /* no JSON in it */ }
    if (/auth login|not logged in|HTTP 401/i.test(`${e.err}`)) throw new Problem('gh is not signed in. Run gh auth login in a terminal.', 409);
    if (e.killed || /error connecting to|dial tcp|no such host|network is unreachable|i\/o timeout/i.test(e.err)) throw new Problem('GitHub cannot be reached. Check your internet connection, then try again.', 503);
    throw Object.assign(new Problem(`GitHub said no. ${clip(said || e.err || e.message, 400)}`, 502), { out: e.out });
  }
}
async function onGitHub(root) {
  const why = root ? await reach(root) : 'This folder is not a git repository.';
  if (why) throw new Problem(why, 409);
}
const number = n => { if (!/^\d{1,9}$/.test(String(n))) throw new Problem('Pick a pull request from the list.'); return Number(n); };

const person = p => p?.login || p?.name || '';
const about = p => ({
  number: p.number, title: p.title, author: person(p.author), branch: p.headRefName, base: p.baseRefName, draft: !!p.isDraft, state: p.state || 'OPEN', url: p.url, updatedAt: Date.parse(p.updatedAt) || 0,
  decision: { APPROVED: 'approved', CHANGES_REQUESTED: 'changes', REVIEW_REQUIRED: 'waiting' }[p.reviewDecision] || '', added: p.additions || 0, removed: p.deletions || 0, files: p.changedFiles || 0, checks: rollup(p.statusCheckRollup),
});

const FIELDS = 'number,title,author,headRefName,baseRefName,isDraft,state,url,updatedAt,reviewDecision,additions,deletions,changedFiles,statusCheckRollup';
let me = { at: 0, login: '' };
// The open ones, those that ask for the user's review first.
export async function prs(root) {
  await onGitHub(root);
  const [rows, login] = await Promise.all([
    ask(root, ['pr', 'list', '--state=open', '--limit=60', `--json=${FIELDS},reviewRequests`]).then(JSON.parse),
    Date.now() - me.at < 600_000 ? me.login : gh(root, ['api', 'user', '--jq', '.login']).then(s => { me = { at: Date.now(), login: s.trim() }; return me.login; }, () => ''),
  ]);
  const items = rows.map(p => ({ ...about(p), mine: !!login && person(p.author) === login, asked: !!login && (p.reviewRequests || []).some(r => person(r) === login) }));
  return { me: login, items: items.sort((a, b) => b.asked - a.asked || b.updatedAt - a.updatedAt) };
}

// Every open pull request, in any repository, that asks for the user's own review and not only for that of a team.
export async function waiting(folder) {
  if (!which('gh')) throw new Problem(NO_GH, 409);
  const r = JSON.parse(await ask(folder, ['api', '--method', 'GET', 'search/issues', '-f', 'q=is:open is:pr archived:false user-review-requested:@me', '-f', 'sort=updated', '-F', 'per_page=50']));
  return { count: r.total_count, items: r.items.map(p => ({ number: p.number, title: p.title, author: person(p.user), repo: p.repository_url.split('/').slice(-2).join('/'), url: p.html_url, draft: !!p.draft, updatedAt: Date.parse(p.updated_at) || 0 })) };
}

// git writes unusual names as "caf\303\251.txt"
const unquote = s => (/^".*"$/.test(s) ? Buffer.from(s.slice(1, -1).replace(/\\([0-7]{3})|\\(.)/g, (_, o, c) => (o ? String.fromCharCode(parseInt(o, 8)) : { n: '\n', t: '\t' }[c] ?? c)), 'latin1').toString('utf8') : s);
// A diff cut into its files, in its own order. No line of a file can start with "diff --git": each has a sign in front.
export function filesOf(diff) {
  return diff.split(/^(?=diff --git )/m).filter(s => s.startsWith('diff --git ')).map(text => {
    const cut = text.search(/^@@ /m), top = cut < 0 ? text : text.slice(0, cut), body = cut < 0 ? '' : text.slice(cut);
    const name = re => { const m = top.match(re); return m ? unquote(m[1].replace(/\t$/, '')).replace(/^[ab]\//, '') : ''; };
    const now = name(/^\+\+\+ (.*)$/m), old = name(/^--- (.*)$/m), header = top.match(/^diff --git a\/(.*) b\/\1$/m)?.[1] || '';
    const path = (now && now !== '/dev/null' ? now : old && old !== '/dev/null' ? old : '') || name(/^rename to (.*)$/m) || header;
    const count = sign => body.split('\n').filter(l => l[0] === sign).length;
    return { path, status: /^new file/m.test(top) ? 'added' : /^deleted file/m.test(top) ? 'deleted' : /^rename /m.test(top) ? 'renamed' : 'changed', added: count('+'), removed: count('-'), ...(/^(Binary files|GIT binary)/m.test(text) && { note: 'binary' }), text };
  }).filter(f => f.path);
}

const THREADS = `query($owner:String!,$name:String!,$n:Int!,$endCursor:String){repository(owner:$owner,name:$name){pullRequest(number:$n){reviewThreads(first:100,after:$endCursor){pageInfo{hasNextPage endCursor}
 nodes{isResolved isOutdated path line startLine diffSide comments(first:100){nodes{databaseId author{login} body createdAt}}}}}}}`;
const said = c => ({ id: c.databaseId || 0, who: person(c.author), text: c.body || '', at: Date.parse(c.createdAt || c.submittedAt) || 0 });

const kept = new Map(); // `${root} ${n}` -> { title, base, body, files }, what an agent is told about when it is asked
export async function pr(root, n) {
  n = number(n);
  await onGitHub(root);
  let short = '';
  const [p, diff, threads] = await Promise.all([
    ask(root, ['pr', 'view', String(n), `--json=${FIELDS},body,headRefOid,comments,reviews`]).then(JSON.parse),
    // GitHub refuses very long ones.
    ask(root, ['pr', 'diff', String(n), '--color=never']).catch(e => { short = `The changes cannot be shown here. ${e.message}`; return ''; }),
    ask(root, ['api', 'graphql', '--paginate', '-F', 'owner={owner}', '-F', 'name={repo}', '-F', `n=${n}`, '-f', `query=${THREADS}`, '--jq', '.data.repository.pullRequest.reviewThreads.nodes[]'])
      .then(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l))),
  ]);
  const files = filesOf(diff);
  if (kept.size > 20) kept.clear();
  kept.set(`${root} ${n}`, { title: p.title, base: p.baseRefName, author: person(p.author), body: p.body || '', files });
  return {
    ...about(p), body: p.body || '', head: p.headRefOid, diff, note: short, changed: files.map(({ text, ...f }) => f),
    threads: threads.map(t => ({ path: t.path, line: t.line || 0, start: t.startLine || t.line || 0, side: t.diffSide === 'LEFT' ? 'old' : 'new', resolved: !!t.isResolved, outdated: !!t.isOutdated, comments: t.comments.nodes.map(said) })),
    talk: [...(p.comments || []).map(said), ...(p.reviews || []).filter(r => r.body || ['APPROVED', 'CHANGES_REQUESTED'].includes(r.state)).map(r => ({ ...said(r), id: 0, verdict: { APPROVED: 'approved', CHANGES_REQUESTED: 'changes' }[r.state] || '' }))].sort((a, b) => a.at - b.at),
  };
}

const EVENTS = { comment: 'COMMENT', approve: 'APPROVE', changes: 'REQUEST_CHANGES' };
const words = (v, what) => { if (typeof v !== 'string' || !v.trim()) throw new Problem(what); if (v.length > 60_000) throw new Problem('That is too long for GitHub. Make it shorter.'); return v.trim(); };
// One review with everything in it, so that the author gets one message. `head`: the commit the user was looking at.
export async function review(root, n, { verdict = 'comment', body = '', comments = [], head }) {
  n = number(n);
  if (!Object.hasOwn(EVENTS, verdict)) throw new Problem('Pick Comment, Approve or Ask for changes.');
  if (!/^[0-9a-f]{40,64}$/.test(head || '')) throw new Problem('Open the pull request again first.');
  if (!Array.isArray(comments) || comments.length > 200) throw new Problem('That is too many comments for one review. Send some of them first.');
  const side = s => (s === 'old' ? 'LEFT' : 'RIGHT');
  const lines = comments.map(c => {
    if (typeof c?.path !== 'string' || !c.path || !Number.isInteger(c.line) || c.line < 1) throw new Problem('One of the comments has lost its place. Remove it and write it again.');
    const start = Number.isInteger(c.start) && c.start > 0 && c.start < c.line ? { start_line: c.start, start_side: side(c.side) } : {};
    return { path: c.path, line: c.line, side: side(c.side), ...start, body: words(c.text, 'One of the comments is empty.') };
  });
  const text = typeof body === 'string' ? body.trim() : '';
  if (!text && verdict === 'changes') throw new Problem('Say what should change first.');
  if (!text && verdict === 'comment' && !lines.length) throw new Problem('Write a comment first.');
  await onGitHub(root);
  await ask(root, ['api', '--method', 'POST', `repos/{owner}/{repo}/pulls/${n}/reviews`, '--input', '-'], JSON.stringify({ commit_id: head, event: EVENTS[verdict], ...(text && { body: words(text) }), comments: lines }));
  return { ok: true };
}
export async function reply(root, n, { to, text }) {
  if (!Number.isInteger(to) || to < 1) throw new Problem('That comment is gone. Open the pull request again.');
  text = words(text, 'Write a reply first.');
  await onGitHub(root);
  await ask(root, ['api', '--method', 'POST', `repos/{owner}/{repo}/pulls/${number(n)}/comments/${to}/replies`, '--input', '-'], JSON.stringify({ body: text }));
  return { ok: true };
}

// What an agent is sent with a question: the whole pull request, or the lines that were selected and their file.
export async function question(root, n, { text, path = '', lines = '', snippet = '' }) {
  text = words(text, 'Type your question first.');
  const key = `${root} ${number(n)}`;
  if (!kept.has(key)) await pr(root, n);
  const p = kept.get(key), file = path && p.files.find(f => f.path === path);
  const head = `A question about pull request #${n}, "${p.title}", by ${p.author}, into ${p.base}. Answer it; change nothing, and post nothing on GitHub. The folder you are in may be on another branch, so go by the changes shown here.\n\nThe question:\n${text}`;
  if (path) {
    const all = file?.text || '';
    return [head, snippet && `It is about this part of ${path}${lines ? `, ${lines}` : ''}:\n\n${snippet.slice(0, ONE_FILE)}`, all && (all.length <= ONE_FILE ? `All changes in that file:\n\n${all}` : `The changes in that file are too long to show here. "gh pr diff ${n}" prints them.`)].filter(Boolean).join('\n\n');
  }
  const all = p.files.map(f => f.text).join('');
  return [head, p.body.trim() && `Its description:\n${p.body.trim().slice(0, 8000)}`, all.length <= MOST ? `The changes:\n\n${all}` : `The changes are too long to show here. "gh pr diff ${n}" prints them. These files changed:\n\n${p.files.map(f => `${f.path} (+${f.added} -${f.removed})`).join('\n')}`].filter(Boolean).join('\n\n');
}
