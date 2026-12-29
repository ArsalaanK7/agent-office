import fs from 'node:fs';
import path from 'node:path';
import { isDir, Problem, readJson, stat, writePrivate } from './lib.js';
import { findOption, HARNESSES, PROVIDERS } from './providers.js';

const EMPTY = { provider: '', folder: '', theme: '', world: '', time: 'auto', openIn: {}, setupDone: false,
  breakMinutes: 15, restMinutes: 60, permission: {}, delegate: { local: false, cheaper: true, elsewhere: false }, characters: {}, review: { skill: '', rounds: 1 }, modelsOff: [],
  groupBy: 'provider', told: null, handoff: null, compactAt: 0 }; // told, handoff: null means our own words
const TIMES = ['auto', 'dawn', 'morning', 'afternoon', 'dusk', 'evening', 'night', 'latenight'];
const themes = () => (readJson(path.join(import.meta.dirname, '../web/themes/index.json')) || []).map(t => t.id);
const isWay = v => v && ['harness', 'account', 'model'].every(k => typeof v[k] === 'string');
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const every = (v, ok) => isMap(v) && Object.entries(v).every(([k, x]) => ok(k, x));
const FITS = {
  provider: v => v === '' || Object.hasOwn(PROVIDERS, v),
  folder: v => ['', 'none'].includes(v) || isDir(v),
  theme: v => v === '' || themes().includes(v),
  world: v => ['', 'office', 'tower'].includes(v),
  time: v => TIMES.includes(v),
  openIn: v => !!v && typeof v === 'object' && Object.entries(v).every(([k, x]) => Object.hasOwn(HARNESSES, k) && ['cli', 'app', 'here'].includes(x)),
  breakMinutes: v => [1, 5, 15, 30, 60].includes(v),
  restMinutes: v => [0, 15, 60, 240, 1440].includes(v),
  permission: v => every(v, (k, x) => Object.hasOwn(HARNESSES, k) && ['ask', 'auto'].includes(x)),
  delegate: v => every(v, (k, x) => ['local', 'cheaper', 'elsewhere'].includes(k) && typeof x === 'boolean'),
  characters: v => every(v, (theme, m) => themes().includes(theme) && every(m, (p, x) => Object.hasOwn(PROVIDERS, p) && ['person', 'icon'].includes(x))),
  review: v => isMap(v) && typeof v.skill === 'string' && Number.isInteger(v.rounds) && v.rounds >= 1 && v.rounds <= 5,
  setupDone: v => typeof v === 'boolean',
  groupBy: v => ['provider', 'folder'].includes(v),
  told: v => v === null || (typeof v === 'string' && v.length <= 4000),
  handoff: v => v === null || (typeof v === 'string' && v.length <= 4000),
  compactAt: v => [0, 100_000, 200_000, 400_000, 600_000, 800_000].includes(v),
  modelsOff: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
};
const WRONG = {
  provider: 'Pick a provider from the list.', folder: 'That folder does not exist. Pick another folder.', theme: 'That theme does not exist. Pick one from the list.',
  world: 'Pick Office or Tower.', time: 'Pick a time of day from the list.', openIn: 'Pick the command line or the app.', setupDone: 'That setting has a value it cannot have.',
  breakMinutes: 'Pick a break room delay from the list.', restMinutes: 'Pick a rest time from the list.', permission: 'Pick Ask me or Auto.', delegate: 'Turn that helper setting on or off.', characters: 'Pick Character or Icon.', review: 'Pick 1 to 5 rounds.',
  groupBy: 'Pick by provider or by folder.', told: 'That text is too long. Use 4,000 characters or fewer.', handoff: 'That text is too long. Use 4,000 characters or fewer.', compactAt: 'Pick a size from the list.', modelsOff: 'Pick models from the list.',
};

// Everything the user chose, in one file in the app's own folder.
export function createSettings(dir) {
  const file = path.join(dir, 'settings.json');
  let saved = {}, damaged = '';
  if (stat(file)) {
    try {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('not settings');
    } catch {
      damaged = `${file}.damaged-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      fs.renameSync(file, damaged);
      saved = {};
    }
  }
  // Saved when providers were ticked one by one.
  if (Array.isArray(saved.delegate?.others)) { const { others, ...rest } = saved.delegate; saved.delegate = { ...rest, elsewhere: others.length > 0 }; }
  const values = Object.fromEntries(Object.keys(EMPTY).map(k => [k, k in saved && (k === 'folder' || FITS[k](saved[k])) ? saved[k] : EMPTY[k]]));
  values.delegate = { ...EMPTY.delegate, ...values.delegate }; // saved before `elsewhere` existed
  const routes = Object.fromEntries(Object.entries(saved.routes || {}).filter(([k, v]) => Object.hasOwn(PROVIDERS, k) && isWay(v)));
  const recentModels = (Array.isArray(saved.recentModels) ? saved.recentModels : []).filter(w => isWay(w) && Object.hasOwn(PROVIDERS, w.provider)).slice(0, 5);
  const save = () => writePrivate(file, JSON.stringify({ ...values, routes, recentModels }, null, 2) + '\n');

  // `providers` is the current list, so a choice can only name something that exists.
  const checked = (providers, provider, { harness, account = '', model = '' }) => {
    const option = findOption(providers.find(p => p.id === provider)?.options || [], { harness, account });
    if (!option) throw new Problem('That way of running it does not exist. Pick one from the list.');
    if (model && !option.models.some(m => m.id === model)) throw new Problem('That model is not available there. Pick another model.');
    return { harness, account, model };
  };
  return {
    damaged, values, routes, recentModels, save,
    used(way) {
      const key = w => [w.provider, w.harness, w.account, w.model].join();
      recentModels.splice(0, recentModels.length, way, ...recentModels.filter(w => key(w) !== key(way)).slice(0, 4));
      save();
    },
    set(changes, providers) {
      const next = {};
      for (const [k, v] of Object.entries(changes || {})) {
        if (!Object.hasOwn(FITS, k)) throw new Problem(`There is no setting called "${k}".`);
        if (!FITS[k](v)) throw new Problem(WRONG[k]);
        if (k === 'delegate' && v.local && !providers.some(p => p.options.some(o => o.ready && o.models.some(m => m.local)))) {
          throw new Problem('No model on this Mac is ready. Install Ollama, download a model, then press Look again.', 409);
        }
        next[k] = k === 'characters' ? Object.fromEntries([...Object.entries(values.characters), ...Object.entries(v).map(([theme, m]) => [theme, { ...values.characters[theme], ...m }])])
          : ['openIn', 'permission', 'delegate'].includes(k) ? { ...values[k], ...v } : v;
      }
      Object.assign(values, next);
      save();
    },
    setRoute(provider, way, providers) {
      if (!isWay({ account: '', model: '', ...way })) throw new Problem('That way of running it does not exist. Pick one from the list.');
      routes[provider] = checked(providers, provider, way);
      save();
    },
  };
}
