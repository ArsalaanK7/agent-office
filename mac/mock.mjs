// Made-up agents as a state for AGENT_OFFICE_STATE (see App/Dev.swift): node mac/mock.mjs [query] > state.json, for example "mock=40&group=folder".
// mock=dev: the main case. Claude in three folders, a meeting with a local helper, reviews in every state.
// mock=claude1, claude3, claude10 or any other number: a Mac with only Claude. mock=empty: the same Mac, nobody at work.
// mock=work: Claude Code plus Copilot CLI. mock=firstrun: nothing chosen yet. mock=40: that many agents over every provider.
// mock=full: 120 agents. Add &solo for a Mac with only Claude Code, &lost for a default that stopped working,
// &nomodels for one without local models, &time=night (dawn, morning, afternoon, dusk, evening, latenight) for the hour.
import fs from 'node:fs';
const query = new URLSearchParams(process.argv[2] ?? 'mock'), which = query.get('mock');
const data = JSON.parse(fs.readFileSync(new URL('mock.json', import.meta.url)));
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
    sleepMinutes: 1, breakMinutes: 15, restMinutes: 60, permission: {}, review: { skill: '', rounds: 1 }, delegate: { local: !query.has('nomodels') && dev, cheaper: true, elsewhere: false },
    alerts: 'all', macAlerts: false, cat: 'ginger', usage: {}, filesIn: '',
    groupBy: query.get('group') ?? 'provider', told: null, handoff: null, splitRooms: query.get('split') !== 'no', developerShown: true, compactWindow: 0, modelsOff: [],
    developer: { who: 'person', skin: '#c68642', hair: { kind: 'waves', color: '#2b1b14' }, beard: 'none', glasses: { kind: 'none', color: '#1b1626' }, top: { kind: 'hoodie', color: '#2f7d73', second: '#f6f2e4' }, bottom: { kind: 'jeans', color: '#3d5a8c', second: '#e0a43a' }, shoes: '#f6f2e4' },
  },
};
state.recentModels = bare ? [] : [{ provider: 'anthropic', harness: 'claude', account: '', model: 'sonnet' }, { provider: 'open', harness: 'opencode', account: 'ollama', model: 'qwen-coder' }];
const label = (list, id) => list.find((x) => x.id === id)?.label ?? id;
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
seat();
fs.writeSync(1, JSON.stringify(state));
