// Adds or removes this app's hooks in Claude Code's own settings file. Only runs on the user's click.
import fs from 'node:fs';
import path from 'node:path';
import { list, Problem, readJson, stat } from './lib.js';

const MARK = '# agent-office';
const quote = s => `'${s.replaceAll("'", `'\\''`)}'`;

// Costs next to nothing while the app is closed: the shell checks for live.json and stops there.
// `node` is a link this app refreshes on every start, so updating Node never breaks the hook.
export const command = (dir, mode = '') => {
  const at = f => quote(path.join(dir, f));
  return `[ -f ${at('live.json')} ] && [ -x ${at('node')} ] && exec ${at('node')} ${at('hook.mjs')} ${mode} || exit 0 ${MARK}`;
};
const DAY = 86_400;
const wanted = dir => {
  // Listens in the background while a chat rests, so a message from the office can wake it.
  const listen = { timeout: DAY, asyncRewake: true };
  const hook = (mode, extra) => ({ hooks: [{ type: 'command', command: command(dir, mode), ...extra }] });
  return {
    PermissionRequest: hook('', { timeout: DAY }), // runs beside the normal prompt, so waiting holds nothing up
    PostToolBatch: hook('', { timeout: 5 }),
    Stop: hook('', { timeout: 5 }),
    'Stop+': hook('wait', listen),
    ConfigChange: hook('wait', listen), // reaches chats that were already resting: see nudge()
  };
};
const isOurs = group => group?.hooks?.some(h => h.command?.endsWith(MARK));

const settings = base => path.join(base, 'settings.json');
function read(base) {
  if (!stat(settings(base))) return {};
  try { return JSON.parse(fs.readFileSync(settings(base), 'utf8')) || {}; } catch {
    throw new Problem(`Your Claude settings file has a mistake in it, so nothing was changed. Fix ${settings(base)} and try again.`, 409);
  }
}
export const hooksOn = base => { try { return Object.values(read(base).hooks || {}).some(g => Array.isArray(g) && g.some(isOurs)); } catch { return false; } };

// A company can allow only its own hooks. Then this app says so and leaves it at that.
const MANAGED = '/Library/Application Support/ClaudeCode';
export function hooksBlocked(base, managed = MANAGED) {
  const files = [path.join(managed, 'managed-settings.json'), ...list(path.join(managed, 'managed-settings.d')).map(f => path.join(managed, 'managed-settings.d', f)), path.join(base, 'remote-settings.json')];
  // shortcut: rules sent as a macOS profile are a binary file this does not read, use `plutil` when someone meets one
  const rules = files.map(f => readJson(f)).filter(Boolean);
  return rules.some(r => r.allowManagedHooksOnly || r.disableAllHooks)
    ? 'Your company manages Claude Code, so Agent Office can only watch chats you start elsewhere. Agents you start here work as usual.' : '';
}

// Connected before this version, or by a copy of the app that kept its data elsewhere: the hooks need one more click.
export const hooksCurrent = (base, dir) => { try { return JSON.stringify(read(base).hooks?.ConfigChange || []).includes(JSON.stringify(command(dir, 'wait')).slice(1, -1)); } catch { return false; } };

// Open chats look at their settings again when the file's date changes, and their ConfigChange hook starts to listen.
// Only the date changes, never the content.
export function nudge(base) {
  const now = new Date();
  try { fs.utimesSync(settings(base), now, now); } catch { /* no settings file, nothing to wake */ }
}

export function setHooks(base, dir, on) {
  const s = read(base), hooks = {};
  for (const [event, groups] of Object.entries(s.hooks || {})) {
    const others = Array.isArray(groups) ? groups.filter(g => !isOurs(g)) : groups;
    if (!Array.isArray(others) || others.length) hooks[event] = others;
  }
  if (on) for (const [event, group] of Object.entries(wanted(dir))) (hooks[event.replace('+', '')] ||= []).push(group);
  if (Object.keys(hooks).length) s.hooks = hooks; else delete s.hooks;

  fs.mkdirSync(base, { recursive: true });
  // Settings are often a link into a dotfiles folder: write to the real file, not over the link.
  const file = stat(settings(base)) ? fs.realpathSync(settings(base)) : settings(base);
  const mode = stat(file)?.mode ?? 0o600;
  if (stat(file)) fs.copyFileSync(file, `${file}.before-agent-office-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.writeFileSync(`${file}.agent-office.tmp`, JSON.stringify(s, null, 2) + '\n', { mode });
  fs.renameSync(`${file}.agent-office.tmp`, file);
}
