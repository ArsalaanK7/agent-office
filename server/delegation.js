// What an agent is told about handing work on, and which models it may hand it to. No model is asked anything here.

const word = list => new RegExp(`(^|[^a-z])(${list})([^a-z]|$)`, 'i');
const SMALL = word('haiku|mini|nano|flash|luna|lite|small|spark|instant');
const TOP = word('opus|fable|mythos|sol|neon|pro|max|ultra|o[134]');

// Runs on this Mac and costs nothing. Ollama's "cloud" models do not.
export const isLocal = id => /^(ollama|lmstudio)\//i.test(id || '') && !/[:-]cloud$/i.test(id);
export const tierOf = (id, local = isLocal(id)) => (local ? 'local' : SMALL.test(id || '') ? 'small' : TOP.test(id || '') ? 'top' : 'middle');

// How a provider's helpers are run: the chosen route, else the first way listed that is ready.
export function wayOf(p) {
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
    if (local) out.push(...p.options.filter(o => o.ready).flatMap(o => o.models.filter(m => m.local && !m.off).map(m => offered(p, o, m))));
    const way = elsewhere && p.id !== own && wayOf(p);
    if (way) out.push(...way.models.filter(m => !m.local && !m.off).map(m => offered(p, way, m)));
  }
  return out.filter((m, i) => out.findIndex(x => x.model === m.model) === i);
}

// How every agent is asked to answer. The user can change both texts in Settings.
export const TOLD = `Your last message is shown in a small box the user glances at. Keep it under 80 words, in Markdown, in this order, and leave out what does not apply:
- **Status:** one line, done, blocked or in progress, and the result.
- **Needs you:** each question or decision the user has to answer.
- **Next:** the next step.
Do not retell your steps. Give detail only when asked.`;
export const HANDOFF = `Delegation: split off work that does not need your full context or judgement, and check what comes back. Give small, mechanical work to the cheapest suitable helper, and choose the helper yourself.`;

// Two agents in one copy of a repository overwrite each other. The app only warns; making a worktree is the agent's own business.
export const WORKTREE = `Worktrees: other agents may work in this repository at the same time. Before you change files here, look with "git worktree list" and "git status". If someone else is at work in this copy, or it holds changes that are not yours, make a git worktree of your own on a new branch, do all your work there, and name both in your last message.`;
export const SHARED = 'Another agent is working in this copy of the repository right now, so start with a worktree of your own.';
export const MOVE = `Another agent is working in this same copy of the repository, so the two of you can overwrite each other. Make a git worktree of your own on a new branch, bring only your own changes along, and go on there. Leave the other agent's changes as they are. If you cannot tell whose a change is, stop and ask me.`;

// The model an errand of the app's own goes to unless the user picked one: small, and the cheapest kind of small first.
// shortcut: goes by names, since no tool tells its prices; add a word here when a maker names a cheaper one.
const CHEAP = [word('nano|luna'), word('lite|spark|instant'), word('mini|flash|haiku'), SMALL];
export function cheapest(providers) {
  const all = providers.flatMap(p => p.options.filter(o => o.ready).flatMap(o => o.models.filter(m => !m.off && !m.local && tierOf(m.id) === 'small').map(m => ({ provider: p.id, harness: o.harness, account: o.account, model: m.id }))));
  const rank = m => CHEAP.findIndex(re => re.test(m.model));
  return all.sort((a, b) => rank(a) - rank(b))[0] || null;
}

export function noteOf({ cheaper }, offer = [], words = HANDOFF) {
  if (!cheaper && !offer.length) return '';
  const by = new Map();
  for (const m of offer) by.set(m.provider, [...(by.get(m.provider) || []), `${m.key} (${m.tier === 'local' ? 'on this Mac, free' : m.tier})`]);
  return [
    words,
    cheaper && 'For helpers from your own model maker, use your own subagent tool with a cheaper model.',
    offer.length && `You also have these models through the delegate tool, which takes a task and one model. Decide yourself whether to use any, and which: ${[...by.values()].flat().join(', ')}.`,
  ].filter(Boolean).join(' ');
}
