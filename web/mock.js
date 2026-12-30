// ?mock fakes the server in the browser, with every provider.
// ?mock=dev: the main case. Claude in three folders, a meeting with a local helper, reviews in every state, a long history.
// ?mock=claude1, claude3, claude10 or any other number: a Mac with only Claude. ?mock=empty: the same Mac, nobody at work.
// ?mock=work: Claude Code plus Copilot CLI. ?mock=firstrun: nothing chosen yet. ?mock=40: that many agents over every provider.
// ?mock=full: 120 agents. Add &solo for a Mac with only Claude Code, &down to lose the server, &lost for a default that
// stopped working, &nogh for a Mac without gh, &nomodels for one without local models, &icons to start with icons,
// &time=night (dawn, morning, afternoon, dusk, evening, latenight) for the hour.
// ?mock=claude10 has a resting agent that can take a task (notes) and one that cannot (photo-sorter).
// Any text with the word "fail" in it is refused, to see how errors look.
const query = new URLSearchParams(location.search), which = query.get('mock');
const data = await (await fetch('mock.json')).json();
const claudes = /^claude(\d+)$/.exec(which)?.[1], many = which === 'full' ? 120 : +which || 0, bare = which === 'firstrun', dev = which === 'dev';
const tools = claudes || which === 'empty' || query.has('solo') ? ['claude'] : which === 'work' || bare ? ['claude', 'copilot'] : dev ? ['claude', 'codex', 'opencode'] : data.harnesses.map((h) => h.id);
const usable = (o) => tools.includes(o.harness) && !(o.account === 'ollama' && query.has('nomodels'));
const providers = data.providers.map((p) => ({ ...p, options: p.options.map((o) => (usable(o) ? o : { ...o, ready: false, why: o.why || `Install ${o.label.split(',')[0]} and sign in.` })) }));
for (const p of providers) {
  const o = p.options.find((x) => x.harness === p.route.harness && x.account === p.route.account && x.ready) ?? p.options.find((x) => x.ready);
  if (o) p.route = { harness: o.harness, account: o.account, model: o.models.some((m) => m.id === p.route.model) ? p.route.model : '' };
}
providers.sort((a, b) => b.options.some((o) => o.ready) - a.options.some((o) => o.ready));
const state = {
  agents: [], reviews: [], providers,
  plans: [{ id: 'claude', provider: 'anthropic', label: 'Claude Code', plan: 'pro', at: Date.now(), limits: [{ label: '5 hours', used: 92, resets: Date.now() + 36e5 }, { label: 'This week', used: 37, resets: Date.now() + 3 * 864e5 }] }], folders: data.folders, mcp: [{ name: 'docs', what: 'npx' }],
  delegation: { note: data.note, told: 'Keep your last message short: status, what you need, what is next.', handoff: 'Split off work that does not need you.', offer: [{ id: 'openai', label: 'OpenAI', models: ['gpt-6-luna'] }] },
  harnesses: data.harnesses.map((h) => ({ ...h, cli: h.label.replace(/( CLI)?$/, ' CLI'), readOnly: h.id !== 'copilot' })).map((h) => (tools.includes(h.id) ? h : { ...h, installed: false, version: '', canStart: false, connected: false, why: '' })),
  settings: {
    provider: bare ? '' : query.has('lost') ? 'xai' : 'anthropic', folder: '', theme: '', world: '', time: query.get('time') ?? 'auto', openWith: {}, terminal: 'cli', shortcuts: [{ kind: 'command', name: 'Dev server', what: 'npm run dev' }], setupDone: !bare,
    breakMinutes: 15, restMinutes: 60, permission: {}, review: { skill: '', rounds: 1 }, delegate: { local: !query.has('nomodels') && dev, cheaper: true, elsewhere: false },
    groupBy: query.get('group') ?? 'provider', told: null, handoff: null, splitRooms: query.get('split') !== 'no', developerShown: true, compactWindow: 0, modelsOff: [],
    developer: { who: 'person', skin: '#c68642', hair: { kind: 'waves', color: '#2b1b14' }, beard: 'none', glasses: { kind: 'none', color: '#1b1626' }, top: { kind: 'hoodie', color: '#2f7d73', second: '#f6f2e4', pattern: 'plain' }, bottom: { kind: 'jeans', color: '#3d5a8c', second: '#e0a43a', pattern: 'plain' }, shoes: '#f6f2e4' },
    characters: query.has('icons') ? Object.fromEntries(['original', 'retro', 'handheld', 'space', 'library', 'neon', 'lineart'].map((t) => [t, Object.fromEntries(data.providers.map((p) => [p.id, 'icon']))])) : {},
  },
};
state.recentModels = bare ? [] : [{ provider: 'anthropic', harness: 'claude', account: '', model: 'sonnet' }, { provider: 'open', harness: 'opencode', account: 'ollama', model: 'qwen-coder' }];
const label = (list, id) => list.find((x) => x.id === id)?.label ?? id;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const COMMAND = { claude: 'claude --resume', codex: 'codex resume', antigravity: 'agy --conversation', grok: 'grok --resume', opencode: 'opencode --session', copilot: 'copilot --resume' };
const busy = (a) => a.status === 'working' || a.status === 'thinking';
let clock = Date.now() - 1e7, asks = 0;

function add(a, boss) {
  const { crew = [], cannot, ...rest } = a, account = a.account ?? '', free = !cannot && !boss, tool = label(data.harnesses, a.harness);
  const model = data.providers.flatMap((p) => p.options.flatMap((o) => o.models)).find((m) => m.id === a.model);
  // The server says this with levelOf; here each provider just takes turns.
  const levels = { anthropic: ['Opus', 'Fable', 'Sonnet', 'Haiku'], openai: ['Sol', 'Terra', 'Luna', 'Astra'], google: ['Hydrogen', 'Helium', 'Neon'], xai: ['Grok 5'], open: ['DeepSeek', 'Qwen', 'Nemotron'], other: ['Pickle'] }[a.provider];
  const agent = {
    level: levels[state.agents.length % levels.length], account, role: 'Manager', parentId: null, model: '', modelLabel: model?.label ?? '', owned: false, ask: null, permission: a.owned ? 'ask' : null, git: null, review: null, ...rest, name: a.name ?? '', named: false,
    label: label(data.providers, a.provider), via: [tool, data.accounts[account]].filter(Boolean).join(', '),
    folder: '/Users/you/code/' + a.project, why: cannot ?? '',
    can: { steer: free && a.harness !== 'copilot', queue: free, send: free, answer: free, stop: !!a.owned, open: !boss, rename: !boss, permission: !!a.owned && !boss, readOnly: a.harness !== 'copilot' },
    cli: { label: tool.replace(/( CLI)?$/, ' CLI'), command: `${COMMAND[a.harness]} ${a.id.split(':')[1]?.split('/')[0]}` },
    used: a.harness === 'claude' || a.harness === 'codex' ? { tokens: 40_000 * ++asks, context: 90_000, window: 200_000, compact: 167_000 } : null, from: label(data.providers, a.provider), said: a.line,
    startedAt: (clock += 1000), updatedAt: Date.now() - (a.status === 'idle' ? 6e5 : 0),
  };
  if (agent.project === 'No folder') agent.folder = null;
  if (agent.ask) agent.ask = { id: 'ask' + ++asks, detail: '', ...agent.ask, options: agent.ask.options.map((o, i) => ({ id: String(i), description: '', ...o })) };
  state.agents.push(agent);
  for (const k of crew) add({ provider: a.provider, harness: a.harness, account: k.harness ? '' : account, project: a.project, ...k, id: `${a.id}/${k.id}`, parentId: a.id }, agent);
  return agent;
}
const cast = claudes ? data.claude.map((a) => ({ provider: 'anthropic', harness: 'claude', ...a })) : which === 'work' ? data.work : which === 'empty' || bare ? [] : dev ? [...data.dev, ...data.reviewers] : data.all;
for (let i = 0; i < (claudes ? +claudes : many || cast.length) && !(many && state.agents.length >= many); i++) {
  const a = cast[i % cast.length], again = Math.floor(i / cast.length);
  add({ ...a, id: a.id + (again ? 'x' + i : ''), name: a.name + (again ? ` ${again + 1}` : ''), status: many && again % 4 && a.ask ? 'done' : a.status, ...(many && again % 4 && { ask: null }), crew: claudes === '1' ? [] : many ? a.crew?.slice(0, many - state.agents.length - 1).map((k) => ({ ...k, status: again % 4 && k.status === 'error' ? 'done' : k.status })) : a.crew });
}
if (dev) state.reviews = data.reviews.map((r) => ({ ...r, steps: r.steps.map((s) => ({ at: Date.now() - 3e5, ...s })) }));

// Where everyone sits, by the rules of the real server.
const going = (r) => ['reviewing', 'fixing', 'paused'].includes(r.status);
function seat() {
  for (const a of state.agents) {
    const boss = state.agents.find((x) => x.id === a.parentId) ?? a, crew = state.agents.filter((x) => x.parentId === boss.id && x.provider !== boss.provider && busy(x));
    const review = state.reviews.find((r) => going(r) && [r.developerId, r.reviewerId].includes(a.id));
    a.review = (review ?? [...state.reviews].reverse().find((r) => [r.developerId, r.reviewerId].includes(a.id)))?.id ?? null;
    const meets = review || (crew.length && (a === boss || crew.includes(a)));
    Object.assign(a, { place: meets ? 'meeting' : a.status === 'idle' ? 'break' : 'desk', table: review?.id ?? (meets ? boss.id : null) });
  }
}
const old = Array.from({ length: which === 'empty' || bare ? 0 : 130 }, (_, i) => {
  const p = data.providers[i % 7 === 3 ? 1 : i % 11 === 5 ? 4 : 0], project = data.folders[i % 6].split('/').at(-1), harness = p.route.harness;
  return { id: `${harness}:old${i}`, provider: p.id, label: p.label, harness, via: label(data.harnesses, harness), name: data.past[i % 16] + (i > 15 ? `, part ${Math.floor(i / 16) + 1}` : ''), folder: data.folders[i % 6], project, updatedAt: Date.now() - 72e5 * (i + 1) ** 1.3, removed: i === 2 };
}).filter((x) => !claudes || x.provider === 'anthropic');

let push = () => {};
const send = () => { seat(); push(structuredClone(state)); };
const change = (a, more) => { Object.assign(a, more, { updatedAt: Date.now() }); send(); };
function start({ provider, folder, harness, account, model, task, name, permission, role }) {
  const { route } = state.providers.find((p) => p.id === provider), project = folder ? folder.split('/').filter(Boolean).at(-1) : 'No folder';
  return add({ id: `${harness ?? route.harness}:n${state.agents.length + 1}`, provider, harness: harness ?? route.harness, account: harness ? account : route.account, model, project, role: role ?? 'Manager', status: 'thinking', name: name || task.slice(0, 40), line: '', owned: true, permission: permission ?? 'auto', git: folder ? { branch: 'main', changed: 0, ahead: 0, behind: 0 } : null });
}
const said = new Map(); // agent id -> what was said since the page opened
const say = (a, who, text) => said.set(a.id, [...(said.get(a.id) ?? []), { who, text, at: Date.now() }]);
function chat(a) {
  const long = dev && a.id === 'claude:d1' ? 14 : 1, items = [];
  for (let i = 0; i < long; i++) items.push(...data.logs.map((x) => ({ at: Date.now() - (long - i) * 36e5, detail: '', ...x, text: x.text + (long > 1 && x.who === 'you' ? ` (${i + 1})` : '') })));
  return [...items, ...(a.line ? [{ who: 'agent', text: a.line, at: a.updatedAt }] : []), ...(said.get(a.id) ?? [])].map((x, i) => ({ detail: '', ...x, id: String(i) }));
}
const pulls = new Map(dev ? [['claude:d6', { existing: { number: 41, title: 'Night mode colours', url: 'https://github.com/you/star-projector/pull/41', unpushed: 2 } }]] : []), committed = new Map();
function pull(a) {
  const p = pulls.get(a.id) ?? {}, why = query.has('nogh') ? 'Install the GitHub command line tool (gh), then run gh auth login. You can still commit here.' : '';
  return { ready: !why, why, base: 'main', bases: ['main', 'release'], title: a.git?.branch.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()) ?? '', body: data.templates[0].body, templates: data.templates, existing: null, fill: null, ...p };
}

async function step(r) { // one review plays itself, a few seconds per step
  const dev1 = state.agents.find((a) => a.id === r.developerId), by = state.agents.find((a) => a.id === r.reviewerId);
  for (;;) {
    await wait(5000);
    if (!going(r) || !dev1 || !by) return;
    r.steps.push({ kind: 'review', text: r.round < 2 ? data.reviews[0].steps[0].text : data.reviews[2].steps[0].text, at: Date.now() });
    if (r.round > 1) { r.status = 'clean'; by.status = 'done'; return change(dev1, { status: 'done' }); }
    if (r.round === r.rounds) { r.status = 'finished'; by.status = 'done'; return change(dev1, { status: 'done' }); }
    r.status = 'fixing'; by.status = 'done'; change(dev1, { status: 'working', line: 'Working on what the review found.' });
    await wait(5000);
    if (!going(r)) return;
    r.steps.push({ kind: 'fix', text: data.reviews[0].steps[1].text, at: Date.now() });
    Object.assign(r, { status: 'reviewing', round: r.round + 1 }); dev1.status = 'done'; change(by, { status: 'thinking' });
  }
}

export async function call(method, path, body = {}) {
  await wait(path === '/pick-folder' ? 1200 : 350);
  if (query.has('down')) throw new Error('Agent Office is not answering. Check that it is still running, then try again.');
  if (/\bfail\b/.test(body.text ?? body.task ?? body.message ?? body.title ?? body.name ?? body.folder ?? '')) throw new Error('That did not work. Open its chat to see what happened, then try again.');
  const url = new URL(path, 'http://x'), [, kind, id, what, more] = url.pathname.split('/').map(decodeURIComponent), a = kind === 'agents' && state.agents.find((x) => x.id === id), q = (k) => url.searchParams.get(k) ?? '';
  if (what === 'message') {
    say(a, 'you', body.text);
    if (a.status === 'idle') await wait(2500); // time to see that it is shown at work at once
    const was = busy(a);
    if (!was) { change(a, { status: 'working', line: a.line }); setTimeout(() => { say(a, 'agent', 'Got it. I will start with the part you mentioned, and tell you when it is ready to try.'); change(a, {}); }, 1500); }
    return { ok: true, note: !was ? 'Sent.' : body.when === 'done' ? 'Queued. Sends when it finishes.' : 'Sent now. It reads this at its next step.' };
  }
  if (what === 'log') { const all = chat(a), end = q('before') ? +q('before') : all.length, from = Math.max(0, end - 50); return { items: all.slice(from, end), before: from ? String(from) : null }; }
  if (what === 'answer') { setTimeout(change, 500, a, { status: 'working', ask: null, line: 'Thanks. Carrying on.' }); const r = state.reviews.find((x) => x.reviewerId === id && x.status === 'paused'); if (r) { Object.assign(r, { status: 'reviewing', why: '' }); step(r); } return { ok: true }; }
  if (what === 'open') return { ok: true };
  if (what === 'name') { change(a, { name: body.name || 'Its own title', named: !!body.name }); return { ok: true }; }
  if (what === 'permission') { change(a, { permission: body.mode }); return { ok: true }; }
  if (what === 'changes') return a.git?.changed || a.git?.ahead ? { branch: a.git.branch, base: 'main', defaultBranch: 'main', newBranch: 'page-turn', ...(a.git.changed && !committed.has(id) ? data.changes : { files: [], diff: '' }) } : { branch: a.git?.branch ?? 'main', base: 'main', defaultBranch: 'main', newBranch: 'new-work', files: [], diff: '' };
  if (what === 'commit') { committed.set(id, true); change(a, { git: { ...a.git, branch: body.branch || a.git.branch, changed: 0, ahead: a.git.ahead + 1 } }); return { ok: true }; }
  if (what === 'pr' && more === 'fill') {
    pulls.set(id, { fill: { status: 'waiting', title: '', body: '' } });
    setTimeout(() => { pulls.set(id, { fill: { status: 'done', title: 'Let the page follow your finger', body: '## What does this change?\n\nTurning a page now follows your finger, and the page falls back when you let go too early.\n\n## Changes\n\n- Let the page follow the finger\n- Let the page fall back when it is let go too early\n\n## How did you test it?\n\n- [x] On a phone\n- [x] On a tablet\n' } }); change(a, {}); }, 5000);
    return { ok: true };
  }
  if (what === 'pr' && method === 'GET') return pull(a);
  if (what === 'pr') { const { url: link } = pull(a).existing ?? {}, now = { number: 42, url: link ?? 'https://github.com/you/reader-app/pull/42', title: body.title ?? pull(a).existing?.title, unpushed: 0 }; await wait(1200); pulls.set(id, { existing: now }); return { url: now.url }; }
  if (path === '/pick-folder') return { folder: query.has('nofolder') ? null : '/Users/you/work/new-thing' };
  if (kind === 'dev') return { folder: q('folder'), git: { branch: 'main', ahead: 1, behind: 0, changed: 1, files: [{ path: 'src/index.js', status: 'changed' }], commits: [{ id: 'a1b2c3d', title: 'First version', who: 'You', at: Date.now() - 864e5 }] }, python: null, apps: [{ id: 'finder', name: 'Finder', folder: true, installed: true }, { id: 'bruno', name: 'Bruno', folder: false, installed: false }] };
  if (kind === 'windows') return { items: /claude|codex/.test(path) ? [200_000, 400_000, 1_000_000] : [] };
  if (kind === 'skills') return { items: data.skills };
  if (kind === 'reviews' && id) { const r = state.reviews.find((x) => x.id === id); Object.assign(r, { status: 'stopped', why: 'You stopped it.' }); for (const x of state.agents) if ([r.developerId, r.reviewerId].includes(x.id)) Object.assign(x, { status: 'done', ask: null }); send(); return { ok: true }; }
  if (kind === 'reviews') {
    const d = state.agents.find((x) => x.id === body.developerId), by = body.reviewerId ? state.agents.find((x) => x.id === body.reviewerId) : start({ ...body.new, folder: d.folder, task: `Review of ${d.name}`, role: 'Reviewer' });
    const r = { id: 'review' + (state.reviews.length + 1), developerId: d.id, reviewerId: by.id, skill: body.skill ?? '', rounds: body.rounds, round: 1, status: 'reviewing', why: '', steps: [] };
    state.settings.review = { skill: r.skill, rounds: r.rounds };
    state.reviews.push(r); by.status = 'thinking'; send(); step(r);
    return { id: r.id };
  }
  if (kind === 'history' && id) {
    const i = old.findIndex((x) => x.id === id), [x] = old.splice(i, 1);
    add({ id: x.id, provider: x.provider, harness: x.harness, project: x.project, status: 'idle', name: x.name, line: 'That is done. Tell me when there is more.', git: { branch: 'main', changed: 0, ahead: 0, behind: 0 } });
    send();
    return { ok: true };
  }
  if (kind === 'history') {
    const hits = old.filter((x) => (!q('q') || `${x.name} ${x.project}`.toLowerCase().includes(q('q').toLowerCase())) && (!q('provider') || x.provider === q('provider')) && (!q('folder') || x.folder === q('folder'))), from = +q('before') || 0;
    return { items: hits.slice(from, from + 40), before: hits.length > from + 40 ? String(from + 40) : null };
  }
  if (what === 'remove') {
    if (body.deleteChat && a.status === 'working' && !a.owned) throw new Error('This chat is still open somewhere else. Close it there first, then remove it here.');
    state.agents = state.agents.filter((x) => x !== a && x.parentId !== id);
    if (!body.deleteChat) old.unshift({ ...a, removed: true });
    send();
    return { ok: true, note: body.deleteChat ? 'Removed. The chat is in the Trash.' : 'Removed from here. You find it in History.' };
  }
  if (what === 'pin') { change(a, { pinned: body.to, ...(body.to && { place: body.to }) }); return { ok: true }; }
  if (what === 'rest') { change(a, { place: 'break' }); return { ok: true }; }
  if (what === 'stop') { state.agents = state.agents.filter((x) => x.parentId !== id); change(a, { status: 'done', line: 'Stopped.' }); return { ok: true }; }
  if (kind === 'agents') { const made = start(body); say(made, 'you', body.task); send(); return { id: made.id }; }
  if (kind === 'settings') { Object.assign(state.settings, body); send(); return { ok: true }; }
  if (kind === 'connect') {
    const h = state.harnesses.find((x) => x.id === id);
    if (h.why && body.on) throw new Error(h.why);
    h.connected = body.on;
    if (body.on) for (const x of state.agents) if (x.harness === id) Object.assign(x, { why: '', can: { ...x.can, steer: true, queue: true, send: true, answer: true } });
    send();
    return { ok: true };
  }
  if (kind === 'routes') {
    if (body.model === 'haiku') throw new Error('That could not be saved. Pick another model and try again.');
    state.providers.find((p) => p.id === id).route = body;
    send();
    return { ok: true };
  }
  throw new Error('The mock does not know ' + path);
}

export function watch(onState, onLost) {
  push = onState;
  send();
  if (query.has('down')) setTimeout(onLost, 800, 'Lost the connection to Agent Office. Trying again.');
  else setInterval(() => { // small signs of life, in a new order each time
    state.agents.reverse();
    const at = state.agents.filter(busy);
    if (at.length) change(at[Math.floor(Math.random() * at.length)], { status: Math.random() < 0.5 ? 'working' : 'thinking' });
  }, 4000);
}
