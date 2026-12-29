// What an agent is told about handing work on, and which models it may hand it to. No model is asked anything here.

const word = list => new RegExp(`(^|[^a-z])(${list})([^a-z]|$)`, 'i');
const SMALL = word('haiku|mini|nano|flash|luna|lite|small|spark|instant');
const TOP = word('opus|fable|mythos|sol|neon|pro|max|ultra|o[134]');

// Runs on this Mac and costs nothing. Ollama's "cloud" models do not.
export const isLocal = id => /^(ollama|lmstudio)\//i.test(id || '') && !/[:-]cloud$/i.test(id);
export const tierOf = (id, local = isLocal(id)) => (local ? 'local' : SMALL.test(id || '') ? 'small' : TOP.test(id || '') ? 'top' : 'middle');

// How a ticked provider's helpers are run: the chosen route, else the first way listed that is ready.
export function wayOf(p) {
  const cloud = o => o?.ready && o.models.some(m => !m.local && !m.off);
  const chosen = p.options.find(o => o.harness === p.route?.harness && o.account === p.route?.account);
  // A route that only holds models on this Mac says nothing about where cloud work should go.
  return cloud(chosen) ? chosen : p.options.find(cloud) || null;
}

// What an agent of `own` provider may hand work to outside its own tool: models on this Mac when the user
// switched them on, and the providers the user ticked. Nothing else, so code never travels on its own.
export function offerOf(providers, { local, others = [] }, own) {
  const out = [];
  const offered = (p, o, m) => ({ provider: p.id, harness: o.harness, account: o.account, model: m.id, tier: tierOf(m.id, !!m.local), key: m.id });
  for (const p of providers) {
    if (local) out.push(...p.options.filter(o => o.ready).flatMap(o => o.models.filter(m => m.local && !m.off).map(m => offered(p, o, m))).slice(0, 4));
    const way = p.id !== own && others.includes(p.id) && wayOf(p);
    if (!way) continue;
    const models = way.models.filter(m => !m.local && !m.off).map(m => offered(p, way, m));
    const pick = models.find(m => m.tier === 'small') || models.find(m => m.tier === 'middle') || models[0];
    if (pick) out.push(pick);
  }
  return out.filter((m, i) => out.findIndex(x => x.model === m.model) === i).slice(0, 8);
}

// The one short note, under 120 words.
export function noteOf({ cheaper }, offer = []) {
  if (!cheaper && !offer.length) return '';
  return [
    'Delegation: split off work that does not need your full context or judgement, and check what comes back.',
    'Give small, mechanical work to the cheapest suitable helper, and choose the helper yourself.',
    cheaper && 'For helpers from your own model maker, use your own subagent tool with a cheaper model.',
    offer.length && `For these other models, call the delegate tool with a task and one model: ${offer.map(m => `${m.key} (${m.tier === 'local' ? 'on this Mac, free' : m.tier})`).join(', ')}.`,
  ].filter(Boolean).join(' ');
}
