// "Auto" for tools with no reviewer of their own. One strict rule: anything not plainly harmless still asks.
import fs from 'node:fs';
import path from 'node:path';

const SECRET = /(^|\/)(\.env[^/]*|\.git|\.ssh|\.aws|\.npmrc|\.netrc|id_(rsa|dsa|ecdsa|ed25519)[^/]*|[^/]*\.(pem|key|p12|pfx)|credentials[^/]*)(\/|$)/i;

// Files that give programs more rights or make them run something. Reading them is fine; changing them asks.
// Any letter case, because macOS file names ignore it.
const POWER = /(^|\/)(\.claude|\.codex|\.opencode|\.copilot|\.cursor|\.grok|\.gemini|\.vscode|\.idea|\.husky|\.github\/workflows|opencode\.jsonc?|\.mcp\.json|\.gitattributes|\.gitmodules|\.envrc)(\/|$)/i;

// Where a name really leads, links followed, also for a file that does not exist yet.
export function real(file) {
  try { return fs.realpathSync(file); } catch {
    if (fs.lstatSync(file, { throwIfNoEntry: false })) return ''; // a link to nowhere could lead anywhere later
    const parent = path.dirname(file);
    if (parent === file) return '';
    const up = real(parent);
    return up && path.join(up, path.basename(file));
  }
}
export function inside(folder, name) {
  if (typeof name !== 'string' || !name || !folder) return false;
  const root = real(folder), file = real(path.resolve(folder, name));
  if (!root || !file) return false;
  const rel = path.relative(root, file);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel) && !SECRET.test(rel) && !SECRET.test(name);
}

// No `git diff` options that write a file or run a program are listed, so none gets through.
const GIT = { status: ['--short', '--porcelain', '-s', '-b'], diff: ['--stat', '--cached', '--staged', '--name-only', '--name-status', '-p'], log: ['--oneline', '--stat', '--name-only', '--name-status', '-p'], show: ['--stat', '--oneline', '--name-only', '--name-status'] };
const SIMPLE = { ls: /^-[1aAlhtrSF]+$/, pwd: /^-[LP]$/, cat: /^-[nbs]+$/, head: /^-([nc]|\d+)$/, tail: /^-([nc]|\d+)$/, wc: /^-[lwcm]+$/, grep: /^-[rniIlLcowvxEFHhAB0-9]+$/, echo: /^-[neE]+$/ };

// Commands joined by && or ; pass when each would pass alone.
export const harmless = (command, folder) => typeof command === 'string' && command.split(/&&|;/).every(part => plainly(part, folder));

// One program from a short list with plain words only: no shell signs, quotes, globs or paths outside the folder.
function plainly(command, folder) {
  if (!/^[\w./:=,@+ -]+$/.test(command)) return false;
  const [program, ...args] = command.trim().split(/ +/);
  if (program === 'git') {
    const [sub, ...rest] = args[0] === '--no-pager' ? args.slice(1) : args;
    if (!Object.hasOwn(GIT, sub)) return false;
    // `rev:path` and `:/` reach files by another spelling.
    return rest.every(a => (a.startsWith('-') ? a === '--' || GIT[sub].includes(a) || /^-\d+$/.test(a) : !a.includes(':') && inside(folder, a)));
  }
  if (!Object.hasOwn(SIMPLE, program)) return false;
  if (program === 'echo') return true;
  return args.every(a => (a.startsWith('-') ? SIMPLE[program].test(a) : inside(folder, a)));
}

const givesPower = (folder, name) => [path.relative(folder, path.resolve(folder, name)), path.relative(real(folder), real(path.resolve(folder, name)))]
  .some(rel => POWER.test(rel.normalize('NFKC')));

// `call` is an ACP tool call: { kind, rawInput, locations, content }.
export function autoAllows(call = {}, folder) {
  const input = call.rawInput || {};
  const named = [...(call.locations || []).map(l => l?.path), ...(call.content || []).filter(c => c.type === 'diff').map(c => c.path),
    ...['path', 'filePath', 'file_path', 'directory', 'dir', 'workdir', 'cwd', 'Cwd'].map(k => input[k])].filter(v => v !== undefined);
  if (call.kind === 'think') return true;
  if (call.kind === 'execute') {
    const command = input.command ?? input.cmd ?? input.CommandLine; // Antigravity's spelling, as is Cwd
    return named.every(n => inside(folder, n)) && harmless(Array.isArray(command) ? command.join(' ') : command, folder);
  }
  return ['read', 'search', 'edit'].includes(call.kind) && named.length > 0 && named.every(n => inside(folder, n) && !(call.kind === 'edit' && givesPower(folder, n)));
}
