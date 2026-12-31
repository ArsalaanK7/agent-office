// What an agent is told about handing work on, and which models it may hand it to. No model is asked anything here.

const word = list => new RegExp(`(^|[^a-z])(${list})([^a-z]|$)`, 'i');
const SMALL = word('haiku|mini|nano|flash|luna|lite|small|spark|instant');
const TOP = word('opus|fable|mythos|sol|neon|pro|max|ultra|o[134]');

// Runs on this Mac and costs nothing. Ollama's "cloud" models do not.
export const isLocal = id => /^(ollama|lmstudio)\//i.test(id || '') && !/[:-]cloud$/i.test(id);
export const tierOf = (id, local = isLocal(id)) => (local ? 'local' : SMALL.test(id || '') ? 'small' : TOP.test(id || '') ? 'top' : 'middle');

// How a provider's helpers are run: the chosen route, else the first way listed that is ready.
function wayOf(p) {
  const cloud = o => o?.ready && o.models.some(m => !m.local && !m.off);
  const chosen = p.options.find(o => o.harness === p.route?.harness && o.account === p.route?.account);
  // A route that only holds models on this Mac says nothing about where cloud work should go.
  return cloud(chosen) ? chosen : p.options.find(cloud) || null;
}

// What an agent of `own` provider may hand work to outside its own tool: models on this Mac when the user switched them
// on, and with `elsewhere` everything else that is ready and not switched off. The agent chooses; this only says what there is.
export function offerOf(providers, { local, elsewhere }, own) {
  const out = [];
  const offered = (p, o, m) => ({ provider: p.id, harness: o.harness, account: o.account, model: m.id, tier: tierOf(m.id, !!m.local), key: m.id });
  for (const p of providers) {
    if (local) out.push(...p.options.filter(o => o.ready).flatMap(o => o.models.filter(m => m.local && !m.off && !m.unfit).map(m => offered(p, o, m))));
    const way = elsewhere && p.id !== own && wayOf(p);
    if (way) out.push(...way.models.filter(m => !m.local && !m.off).map(m => offered(p, way, m)));
  }
  return out.filter((m, i) => out.findIndex(x => x.model === m.model) === i);
}

// What agents are told is about keeping costs down and nothing else. The user can change both texts in Settings.
export const TOLD = `Keep costs down: read only what the task needs, do not repeat work, and stop when it is done. Your last message is shown in a small box, so keep it under 80 words, in Markdown: the result first, then anything the user has to answer. Do not retell your steps. Give detail only when asked.`;
export const HANDOFF = `Helpers: do the work yourself. A subagent starts from nothing, reads everything again and costs extra. Start one only when the task really needs it: the user or a skill you were given asks for it, or a large part stands on its own and a cheaper model can do it for clearly less. Never start one to search, to read a few files, for a small edit or for a second look at your own work. Start one at a time, and say exactly what to do and what to return.`;

// Said to every agent the user talks to, also when the text above is the user's own: the chat can only show what is written this way.
export const SHOW = 'The chat shows images. When the user should see something, such as a proposed UI change, save a screenshot or drawing of it as a PNG outside the repository, under a new name each time, and put ![short name](/absolute/path.png) in your message.';

// Two agents in one copy of a repository overwrite each other. The app only warns; making a worktree is the agent's own business.
export const SHARED = 'Another agent is working in this copy of the repository right now. Before you change files, make a git worktree of your own on a new branch, do all your work there, and name both in your last message.';

// Added to a new agent's task when the user asks for a worktree. The agent makes it: the app creates none.
export const APART = 'Before you change any file, make a git worktree of your own on a new branch and do all your work there. Name both in your last message.';

// The model an errand of the app's own goes to unless the user picked one: small, and the cheapest kind of small first.
// shortcut: goes by names, since no tool tells its prices; add a word here when a maker names a cheaper one.
const CHEAP = [word('nano|luna'), word('lite|spark|instant'), word('mini|flash|haiku'), SMALL];
export function cheapest(providers) {
  const all = providers.flatMap(p => p.options.filter(o => o.ready).flatMap(o => o.models.filter(m => !m.off && !m.local && tierOf(m.id) === 'small').map(m => ({ provider: p.id, harness: o.harness, account: o.account, model: m.id }))));
  const rank = m => CHEAP.findIndex(re => re.test(m.model));
  return all.sort((a, b) => rank(a) - rank(b))[0] || null;
}

// Every agent gets `words`, also one without a cheaper helper or another model to turn to: its own tool may still offer it subagents.
export function noteOf({ cheaper }, offer = [], words = HANDOFF) {
  const by = new Map();
  for (const m of offer) by.set(m.provider, [...(by.get(m.provider) || []), `${m.key} (${m.tier === 'local' ? 'on this Mac, free' : m.tier})`]);
  return [
    words,
    cheaper && 'If you do need a helper from your own model maker, use your own subagent tool with a cheaper model.',
    offer.length && `If another model suits that part better, the delegate tool takes a task and one of these: ${[...by.values()].flat().join(', ')}.`,
  ].filter(Boolean).join(' ');
}
