import { isLocal, tierOf } from './delegation.js';

// Whose model it is (provider), which program runs it (harness), and which login it uses (account).
export const PROVIDERS = { anthropic: 'Claude', openai: 'OpenAI', google: 'Gemini', xai: 'Grok', open: 'Local and open models', other: 'Other' };
export const HARNESSES = {
  claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity', grok: 'Grok Build', opencode: 'opencode', copilot: 'Copilot CLI', other: 'Other',
};
const MAKER = { claude: 'anthropic', codex: 'openai', antigravity: 'google', grok: 'xai', opencode: 'open' };
const NAMES = [
  ['anthropic', /claude|anthropic|\b(opus|sonnet|haiku|fable)\b/],
  ['openai', /gpt|openai|codex|\bo[1-9]\b/],
  ['google', /gemini|gemma|google|\b(helium|neon|hydrogen)\b/], // Copilot lists some Gemini models by their last name only
  ['xai', /grok|\bx-?ai\b|composer/],
  ['open', /deepseek|qwen|qwq|kimi|moonshot|glm|z-?ai\b|minimax|llama|mistral|mixtral|codestral|devstral|nemotron|\bphi\b|hermes/],
];
const OPEN = [[/deepseek/, 'DeepSeek'], [/qwen|qwq/, 'Qwen'], [/kimi|moonshot/, 'Kimi'], [/glm|z-?ai\b/, 'GLM'], [/minimax/, 'MiniMax'], [/llama|\bmuse\b/, 'Meta'], [/mistral|mixtral|codestral|devstral/, 'Mistral'], [/nemotron/, 'NVIDIA'], [/\bphi\b/, 'Microsoft'], [/mimo/, 'Xiaomi']];
// Whose model it is, in the words of "from X via Y".
export const makerOf = (provider, model = '') => (provider === 'open' ? OPEN.find(([re]) => re.test(model.toLowerCase()))?.[1] || 'an open model' : provider === 'other' ? '' : PROVIDERS[provider]);

// The model's own name decides ("github-copilot/gemini-3" is Google), then the parts before it, then what the tool calls it, then the harness's maker.
export function providerOf(modelId, harness, label = '') {
  if (isLocal(modelId)) return 'open';
  for (const part of String(modelId || '').toLowerCase().split('/').reverse()) {
    const hit = NAMES.find(([, re]) => re.test(part));
    if (hit) return hit[0];
  }
  const named = NAMES.find(([, re]) => re.test(label.toLowerCase()));
  if (named) return named[0];
  return MAKER[harness] || 'other';
}

const ACCOUNTS = {
  'github-copilot': 'GitHub Copilot', 'claude-agent': 'Claude Agent', openai: 'OpenAI', anthropic: 'Anthropic', google: 'Google',
  xai: 'xAI', openrouter: 'OpenRouter', ollama: 'Ollama', lmstudio: 'LM Studio', opencode: 'OpenCode Zen',
};
export const accountName = id => ACCOUNTS[id] || id;
export const via = (harness, account) => HARNESSES[harness] + (account ? `, ${accountName(account)}` : '');

// Ways worth listing before they are set up, so Settings can say what each one needs. The order means nothing: ready ones go first.
const KNOWN = {
  anthropic: ['claude', 'copilot', 'opencode/claude-agent', 'opencode/github-copilot'],
  openai: ['codex', 'copilot', 'opencode/openai', 'opencode/github-copilot'],
  google: ['antigravity', 'copilot', 'opencode/google', 'opencode/github-copilot'],
  xai: ['grok', 'copilot', 'opencode/xai'],
  open: ['opencode/ollama', 'opencode/openrouter'],
  other: [],
};
// The model level in a word, for the sign on a desk: Opus, Sol, Flash. '' when the model is unknown.
const CLAUDE_LEVELS = ['opus', 'sonnet', 'haiku', 'fable', 'mythos'];
// Only for OpenAI and Google: an open model's "flash" is not its level, its family name is.
const LEVELS = ['astra', 'sol', 'terra', 'luna', 'nano', 'mini', 'codex', 'ultra', 'pro', 'lite', 'flash', 'neon', 'helium', 'hydrogen'];
const capital = w => w[0].toUpperCase() + w.slice(1);
export function levelOf(model, label = '') {
  const id = String(model || '').toLowerCase().split('/').pop();
  if (!id || /^<|^(auto|default|unknown)$/.test(id)) return '';
  const name = String(label || model).split('/').pop();
  const words = `${id} ${name.toLowerCase()}`.split(/[^a-z0-9]+/);
  const provider = providerOf(model, '', label);
  const family = [...CLAUDE_LEVELS, ...(provider === 'openai' || provider === 'google' ? LEVELS : [])].find(w => words.includes(w));
  if (family) return capital(family);
  const gpt = /^gpt-?(\d[\w.]*)/.exec(id);
  if (gpt) return `GPT ${gpt[1]}`.slice(0, 8);
  const word = name.split(/[\s\-_:()]+/).find(w => /[a-z]/i.test(w) && !/^big$/i.test(w)) || '';
  return capital(/^[a-z]{3,}/i.exec(word)?.[0] || word || ' ').trim().slice(0, 8);
}

const keyOf = ({ harness, account }) => (account ? `${harness}/${account}` : harness);
export const findOption = (options, way) => options.find(o => keyOf(o) === keyOf(way));

// Every way to run each provider, from what the tools say about themselves. `infos` is { harness: info }.
export function buildProviders(infos, routes = {}, off = []) {
  const readyFirst = ready => (a, b) => ready(b) - ready(a);
  return Object.entries(PROVIDERS).map(([id, label]) => {
    // A saved choice stays listed even when its login is gone, so the page can say what happened.
    const ways = new Map([...KNOWN[id], ...(routes[id] ? [keyOf(routes[id])] : [])].map(k => [k, []]));
    for (const [harness, info] of Object.entries(infos)) {
      for (const m of info.models || []) {
        if (providerOf(m.id, harness, m.label) !== id) continue;
        const key = keyOf({ harness, account: m.account });
        if (ways.get(key)?.some(x => x.id === m.id)) continue; // Copilot lists "auto" twice
        ways.set(key, [...(ways.get(key) || []), { id: m.id, label: m.label || m.id, tier: tierOf(m.id, isLocal(m.id) && !m.remote), local: isLocal(m.id) && !m.remote, ...(m.size && { size: m.size }), ...(m.unfit && { unfit: true }), ...(off.includes(m.id) && { off: true }) }]);
      }
    }
    const options = [...ways].map(([key, models]) => {
      const [harness, account = ''] = key.split('/'), info = infos[harness] || {};
      // The maker's own tool can run on its default model; any other tool must name a model of this provider.
      const ready = !!info.canStart && (models.length > 0 || (!account && MAKER[harness] === id));
      return { harness, account, label: via(harness, account), ready, why: ready ? '' : whyNot(harness, account, info), models };
    }).sort(readyFirst(o => o.ready));
    const only = options.filter(o => o.ready);
    const { harness = '', account = '', model = '' } = routes[id] || (only.length === 1 ? { harness: only[0].harness, account: only[0].account } : {});
    // A choice that was switched off gives way to one that is on. The saved one stays, for when it is switched on again.
    const there = findOption(options, { harness, account })?.models || [];
    return { id, label, route: { harness, account, model: there.some(m => m.off && (!model || m.id === model)) || (!model && there.some(m => m.off)) ? there.find(m => !m.off)?.id || '' : model }, options };
  }).filter(p => p.options.length).sort(readyFirst(p => p.options.some(o => o.ready)));
}

// Which model to name. A tool that runs many makers' models would otherwise start on a default of its own.
// With one switched off, the tool's own default could be that one, so a model is named then too.
export const modelFor = (provider, option, model) => model || (option.account || MAKER[option.harness] !== provider || option.models.some(m => m.off) ? option.models.find(m => !m.off)?.id || '' : '');

function whyNot(harness, account, info) {
  if (!info.canStart) return info.why || `${HARNESSES[harness]} is not set up yet.`;
  if (account === 'ollama') return 'Install Ollama, download a model, then press Re-check installed tools under Settings, Tools.';
  if (account) return `Sign in to ${accountName(account)} in ${HARNESSES[harness]}: run opencode auth login${account === 'claude-agent' ? ' claude-agent' : ''} in a terminal.`;
  return `${HARNESSES[harness]} offers no model of this kind on your plan.`;
}
