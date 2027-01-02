import fs from 'node:fs';
import path from 'node:path';
import { isJob } from './ci.js';
import { isCluster } from './cluster.js';
import { APPS } from './devtools.js';
import { isDir, Problem, readJson, stat, writePrivate } from './lib.js';
import { findOption, HARNESSES, PROVIDERS } from './providers.js';

const EMPTY = { provider: '', folder: '', theme: '', world: '', time: 'auto', openWith: {}, openIn: {}, terminal: 'cli', cliFolder: '', filesIn: '', shortcuts: [], setupDone: false,
  sleepMinutes: 1, breakMinutes: 15, restMinutes: 60, permission: {}, delegate: { local: false, cheaper: true, elsewhere: false }, review: { skill: '', rounds: 1 }, modelsOff: [],
  groupBy: 'provider', splitRooms: true, told: null, handoff: null, reviewer: null, reviewAgain: null, compactWindow: 0, projects: {}, errand: null, awake: 'off', awakeScreen: false, alerts: 'all', macAlerts: false, cat: 'ginger', developerShown: true, usage: {},
  developer: { who: 'person', skin: '#c68642', hair: { kind: 'waves', color: '#2b1b14' }, beard: 'none', glasses: { kind: 'none', color: '#1b1626' },
    top: { kind: 'hoodie', color: '#2f7d73', second: '#f6f2e4' }, bottom: { kind: 'jeans', color: '#3d5a8c', second: '#e0a43a' }, shoes: '#f6f2e4' } }; // told, handoff, reviewer, reviewAgain: null means our own words. errand: the model for small jobs, null: the cheapest
// Auto-compact windows a new agent can be given, in tokens. 0: the tool decides.
export const WINDOWS = [0, 200_000, 400_000, 600_000, 800_000, 1_000_000];
const TIMES = ['auto', 'dawn', 'morning', 'afternoon', 'dusk', 'evening', 'night', 'latenight'];
const themes = () => (readJson(path.join(import.meta.dirname, '../web/themes/index.json')) || []).map(t => t.id);
const isWay = v => v && ['harness', 'account', 'model'].every(k => typeof v[k] === 'string');
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const every = (v, ok) => isMap(v) && Object.entries(v).every(([k, x]) => ok(k, x));
// The person in the developer room: what each part of the look may be.
const colour = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const oneOf = (...list) => v => list.includes(v);
const clothes = (...kinds) => ({ kind: oneOf(...kinds), color: colour, second: colour });
const LOOK = { who: oneOf('person', 'duck', 'robot'), skin: colour, hair: { kind: oneOf('waves', 'curls', 'crop', 'buzz', 'bob', 'long', 'bun', 'none'), color: colour }, beard: oneOf('none', 'goatee', 'full'),
  glasses: { kind: oneOf('none', 'round', 'square', 'browline'), color: colour }, top: clothes('hoodie', 'shirt', 'sweater'), bottom: clothes('jeans', 'slacks', 'skirt'), shoes: colour };
const fitsPart = (k, v) => Object.hasOwn(LOOK, k) && (typeof LOOK[k] === 'function' ? LOOK[k](v) : every(v, (f, x) => Object.hasOwn(LOOK[k], f) && LOOK[k][f](x)));
// What was saved, with the default wherever something is missing or wrong.
const wholeLook = saved => Object.fromEntries(Object.entries(EMPTY.developer).map(([k, d]) => [k, typeof LOOK[k] === 'function' ? (LOOK[k](saved?.[k]) ? saved[k] : d)
  : Object.fromEntries(Object.entries(d).map(([f, x]) => [f, LOOK[k][f](saved?.[k]?.[f]) ? saved[k][f] : x]))]));

// What belongs to one project: the command that runs its tests, its Jenkins job, and where it runs. An empty one is taken away.
const PROJECT = {
  test: v => typeof v === 'string' && v.length <= 500 && !/[\x00-\x1f\x7f]/.test(v),
  jenkins: v => v === '' || (typeof v === 'string' && isJob(v)),
  cluster: v => v === null || isCluster(v),
};
const FITS = {
  provider: v => v === '' || Object.hasOwn(PROVIDERS, v),
  folder: v => ['', 'none'].includes(v) || isDir(v),
  theme: v => v === '' || themes().includes(v),
  world: v => ['', 'office', 'tower'].includes(v),
  time: v => TIMES.includes(v),
  openWith: v => every(v, (p, h) => Object.hasOwn(PROVIDERS, p) && (h === '' || Object.hasOwn(HARNESSES, h))),
  openIn: v => every(v, (h, mode) => Object.hasOwn(HARNESSES, h) && ['cli', 'app'].includes(mode)),
  terminal: v => ['cli', 'here'].includes(v),
  cliFolder: v => v === '' || isDir(v),
  filesIn: v => v === '' || APPS.some(a => a.editor && a.id === v),
  // The user's own buttons in the developer room: an app by name, or a command typed into a terminal there.
  shortcuts: v => Array.isArray(v) && v.length <= 40 && v.every(x => isMap(x) && ['app', 'command'].includes(x.kind) && ['name', 'what'].every(k => typeof x[k] === 'string' && x[k].trim() && x[k].length <= 500 && !/[\x00-\x1f\x7f]/.test(x[k]))) && new Set(v.map(x => x.name)).size === v.length,
  sleepMinutes: v => Number.isInteger(v) && v >= 1 && v <= 300,
  breakMinutes: v => Number.isInteger(v) && v >= 1 && v <= 300,
  restMinutes: v => Number.isInteger(v) && v >= 0 && v <= 300,
  permission: v => every(v, (k, x) => Object.hasOwn(HARNESSES, k) && ['ask', 'auto'].includes(x)),
  delegate: v => every(v, (k, x) => ['local', 'cheaper', 'elsewhere'].includes(k) && typeof x === 'boolean'),
  review: v => isMap(v) && typeof v.skill === 'string' && Number.isInteger(v.rounds) && v.rounds >= 1 && v.rounds <= 5,
  setupDone: v => typeof v === 'boolean',
  groupBy: v => ['provider', 'folder'].includes(v),
  told: v => v === null || (typeof v === 'string' && v.length <= 4000),
  handoff: v => v === null || (typeof v === 'string' && v.length <= 4000),
  reviewer: v => v === null || (typeof v === 'string' && !!v.trim() && v.length <= 4000),
  reviewAgain: v => FITS.reviewer(v),
  splitRooms: v => typeof v === 'boolean',
  compactWindow: v => WINDOWS.includes(v),
  awake: v => ['off', 'mac', 'amphetamine'].includes(v),
  modelsOff: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
  projects: v => every(v, (folder, p) => path.isAbsolute(folder) && every(p, (k, x) => Object.hasOwn(PROJECT, k) && PROJECT[k](x))),
  errand: v => v === null || (isWay(v) && Object.hasOwn(PROVIDERS, v.provider)),
  developer: v => every(v, fitsPart),
  cat: oneOf('ginger', 'calico', 'grey'),
  alerts: v => ['all', 'asks', 'off'].includes(v),
  macAlerts: v => typeof v === 'boolean',
  awakeScreen: v => typeof v === 'boolean',
  developerShown: v => typeof v === 'boolean',
  usage: v => every(v, (plan, b) => Object.hasOwn(HARNESSES, plan) && every(b, (k, x) => ['day', 'dayStop', 'cycle', 'cycleStop'].includes(k) && Number.isSafeInteger(x) && x >= 0)),
};
const WRONG = {
  cat: 'Pick a cat from the list.',
  provider: 'Pick a provider from the list.', folder: 'That folder does not exist. Pick another folder.', theme: 'That theme does not exist. Pick one from the list.',
  world: 'Pick Office or Tower.', time: 'Pick a time of day from the list.', openWith: 'Pick a tool from the list.', openIn: 'Pick the command line or the app.', terminal: 'Pick where terminals open.', cliFolder: 'That folder does not exist. Pick another folder.', filesIn: 'Pick where files open from the list.', shortcuts: 'Give each button a name of its own, and an app or a command.', splitRooms: 'Turn that on or off.', setupDone: 'That setting has a value it cannot have.',
  sleepMinutes: 'Type a number of minutes from 1 to 300.', breakMinutes: 'Type a number of minutes from 1 to 300.', restMinutes: 'Type a number of minutes from 0 to 300.', permission: 'Pick Ask me or Auto.', delegate: 'Turn that helper setting on or off.', review: 'Pick 1 to 5 rounds.',
  groupBy: 'Pick by provider or by folder.', told: 'That text is too long. Use 4,000 characters or fewer.', handoff: 'That text is too long. Use 4,000 characters or fewer.', reviewer: 'Say how to review, in 4,000 characters or fewer.', reviewAgain: 'Say how to review again, in 4,000 characters or fewer.', compactWindow: 'Pick a size from the list.', modelsOff: 'Pick models from the list.',
  projects: 'Check what you typed: a test command is one line, and a Jenkins address is that of a job, without a name or password in it.', errand: 'Pick a model from the list.', awake: 'Pick how to keep this Mac awake from the list.', alerts: 'Pick when to be told.', macAlerts: 'Turn that on or off.', awakeScreen: 'Turn that on or off.', developerShown: 'Turn that on or off.', usage: 'Type a whole number, or leave it empty.', developer: 'Pick a look from the choices, and colours written like #2b1b14.',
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
  const values = Object.fromEntries(Object.keys(EMPTY).map(k => [k, k in saved && (['folder', 'cliFolder'].includes(k) || FITS[k](saved[k])) ? saved[k] : EMPTY[k]]));
  values.delegate = { ...EMPTY.delegate, ...values.delegate }; // saved before `elsewhere` existed
  values.developer = wholeLook(saved.developer);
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
          throw new Problem('No model on this Mac is ready. Install Ollama, download a model, then press Re-check installed tools under Settings, Tools.', 409);
        }
        if (k === 'projects') {
          const all = { ...values.projects };
          for (const [folder, p] of Object.entries(v)) {
            all[folder] = Object.fromEntries(Object.entries({ ...all[folder], ...p }).filter(([, x]) => x));
            if (!Object.keys(all[folder]).length) delete all[folder];
          }
          next.projects = all;
          continue;
        }
        if (k === 'developer') { // one part of one thing keeps the rest
          next.developer = { ...values.developer, ...Object.fromEntries(Object.entries(v).map(([part, x]) => [part, isMap(x) ? { ...values.developer[part], ...x } : x])) };
          continue;
        }
        if (k === 'usage') { // one number of one plan keeps the rest
          next.usage = { ...values.usage, ...Object.fromEntries(Object.entries(v).map(([plan, b]) => [plan, { ...values.usage[plan], ...b }])) };
          continue;
        }
        next[k] = ['openWith', 'openIn', 'permission', 'delegate'].includes(k) ? { ...values[k], ...v } : v;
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
