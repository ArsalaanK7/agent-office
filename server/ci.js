// What the build servers say: GitHub Actions through the user's own `gh`, Jenkins through its own address. Only reading.
import { clip, Problem, run } from './lib.js';
import { gh, reach } from './pr.js';

const LOG = 40_000;
const STATES = { success: 'passed', failure: 'failed', error: 'failed', timed_out: 'failed', startup_failure: 'failed', action_required: 'failed', cancelled: 'stopped', aborted: 'stopped', skipped: 'skipped', neutral: 'skipped', not_built: 'skipped', stale: 'skipped', unstable: 'failed' };
const stateOf = (result, busy = false) => (busy || !result ? 'running' : STATES[String(result).toLowerCase()] || 'running');

// Everything that reported on a commit, as GitHub lists it. Jenkins reports there too.
export const rollup = list => {
  const out = new Map();
  for (const c of list || []) {
    const url = c.detailsUrl || c.targetUrl || '', name = c.name || c.context || '', [, id = '', job = ''] = url.match(/\/actions\/runs\/(\d+)(?:\/job\/(\d+))?/) || [];
    const row = { name: c.workflowName ? `${c.workflowName}, ${name}` : name, state: stateOf(c.conclusion || (c.status === 'COMPLETED' ? '' : c.state)), url: /^https?:\/\//.test(url) ? url : '', kind: id ? 'actions' : /jenkins/i.test(`${name} ${url}`) || /\/job\/[^/]+\/.*\d+\//.test(url) ? 'jenkins' : 'other', id, job, at: Date.parse(c.completedAt || c.startedAt) || 0 };
    // Run again, a check is listed twice. The later one counts.
    if (!(out.get(row.name)?.at > row.at)) out.set(row.name, row);
  }
  return [...out.values()];
};

async function actions(root, branch) {
  const why = await reach(root);
  if (why) return { why, items: [] };
  try {
    const rows = JSON.parse(await gh(root, ['run', 'list', `--branch=${branch}`, '--limit=15', '--json=databaseId,workflowName,displayTitle,status,conclusion,headSha,createdAt,updatedAt,url,event']));
    return { why: '', items: rows.map(r => ({ id: String(r.databaseId), kind: 'actions', name: r.workflowName, title: r.displayTitle, state: stateOf(r.conclusion, r.status !== 'completed'), commit: r.headSha.slice(0, 8), url: r.url, at: Date.parse(r.createdAt) || 0, took: r.status === 'completed' ? Date.parse(r.updatedAt) - Date.parse(r.createdAt) || 0 : 0 })) };
  } catch (e) { return { why: /auth login/i.test(e.err) ? 'gh is not signed in. Run gh auth login in a terminal.' : `GitHub Actions did not answer. ${clip(e.err || e.message, 200)}`, items: [] }; }
}

// ---- Jenkins. curl reads the sign-in from the user's own ~/.netrc, so this app never sees it.
export const isJob = url => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) && !u.username && !u.password && /\/job\/[^/]+/.test(u.pathname) && url.length <= 500; } catch { return false; } };
const base = url => { const u = new URL(url); return `${u.origin}${u.pathname.replace(/\/+$/, '')}`; };
async function fetchFrom(url) {
  let out;
  try { out = await run('/usr/bin/curl', ['--silent', '--show-error', '--location', '--max-redirs', '3', '--proto', '=http,https', '--max-time', '20', '--netrc-optional', '--globoff', '--write-out', '\n%{http_code}', '--url', url], { timeout: 25_000 }); } catch (e) { throw new Problem(`Jenkins did not answer. ${clip(e.err || e.message, 200)}`, 502); }
  const cut = out.lastIndexOf('\n'), code = +out.slice(cut + 1), host = new URL(url).hostname;
  if (code === 401 || code === 403) throw new Problem(`Jenkins wants you to sign in. Add this line to the file .netrc in your home folder, with your own name and API token, then look again: machine ${host} login NAME password TOKEN`, 409);
  if (code === 404) throw new Problem('Jenkins does not know this job. Check its address.', 404);
  if (code !== 200) throw new Problem(`Jenkins answered with error ${code}. Try again later.`, 502);
  return out.slice(0, cut);
}
const BUILDS = 'builds[number,result,building,timestamp,duration]{0,15}';
const json = async url => { const t = await fetchFrom(url); try { return JSON.parse(t); } catch { throw new Problem('That address did not answer like Jenkins does. Copy the address of the job\'s own page.', 502); } };
// A job with a branch inside it for each branch (multibranch), or a plain one. -> the address of what has the builds
async function jobFor(url, branch) {
  const at = base(url), j = await json(`${at}/api/json?tree=name,${BUILDS},jobs[name,displayName]`);
  if (!j.jobs) return { at, builds: j.builds || [] };
  const mine = j.jobs.find(x => x.name === encodeURIComponent(branch) || x.name === branch || x.displayName === branch);
  if (!mine) return { at, builds: [], why: `Jenkins has no builds of ${branch} yet.` };
  const inner = `${at}/job/${encodeURIComponent(mine.name)}`;
  return { at: inner, builds: (await json(`${inner}/api/json?tree=${BUILDS}`)).builds || [] };
}
async function jenkins(url, branch) {
  if (!url) return { url: '', why: '', items: [] };
  try {
    const { at, builds, why = '' } = await jobFor(url, branch);
    return { url, why, items: builds.map(b => ({ id: String(b.number), kind: 'jenkins', name: `Build ${b.number}`, title: '', state: stateOf(b.result, b.building), commit: '', url: `${at}/${b.number}/`, at: b.timestamp || 0, took: b.building ? 0 : b.duration || 0 })) };
  } catch (e) { if (!(e instanceof Problem)) throw e; return { url, why: e.message, items: [] }; }
}

export async function ci(root, branch, job) {
  const [a, j] = await Promise.all([actions(root, branch), jenkins(job, branch)]);
  return { branch, actions: a, jenkins: j };
}
// One word for the wall: the newest build of each name, of the commit that was built last, and the tests run here.
export function verdict({ actions, jenkins }, run) {
  const newest = new Map();
  for (const b of actions.items) if (b.commit === actions.items[0].commit && !newest.has(b.name)) newest.set(b.name, b.state);
  const states = [...newest.values(), ...jenkins.items.slice(0, 1).map(b => b.state), ...(run ? [run.status] : [])], count = s => states.filter(x => x === s).length;
  return { failed: count('failed'), running: count('running'), passed: count('passed') };
}
// The end of a log, where the reason is. Actions: only the steps that failed.
export async function log(root, branch, job, { kind, id, step = '' }) {
  if (!/^\d{1,20}$/.test(id || '') || !/^\d{0,20}$/.test(step)) throw new Problem('Pick a build from the list.');
  let text;
  if (kind === 'jenkins') {
    if (!job) throw new Problem('Save the address of the Jenkins job first.', 409);
    text = await fetchFrom(`${(await jobFor(job, branch)).at}/${id}/consoleText`);
  } else {
    // gh prints: job, step, time and line, with tabs between them.
    try { text = await gh(root, ['run', 'view', ...(step ? [`--job=${step}`] : [id]), '--log-failed']); } catch (e) { throw new Problem(`GitHub did not give the log. ${clip(e.err || e.message, 200)}`, 502); }
    let last = '';
    text = text.split('\n').map(l => { const [a, b, ...rest] = l.split('\t'); if (!rest.length) return l; const at = `${a}, ${b}`, line = rest.join('\t').replace(/^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, ''); const out = at === last ? line : `\n== ${at}\n${line}`; last = at; return out; }).join('\n').trim();
    // Some versions of gh give the whole job. What comes after the last error is only tidying up.
    const end = text.lastIndexOf('##[error]');
    if (end >= 0) text = `${text.slice(0, end)}${text.slice(end).split('\n')[0]}`;
  }
  text = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replaceAll('\r', '').trimEnd();
  return { text: text.length > LOG ? `(the start is cut off)\n${text.slice(-LOG)}` : text || 'Nothing in the log says why it failed. Open it in the browser.' };
}
