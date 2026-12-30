// The files of a folder, for the editor in the developer room: listing, reading, saving, and both sides of a change.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { look, status, where } from './git.js';
import { Problem, stat } from './lib.js';
import { real } from './rules.js';

const MOST = 20_000, BIG = 2 << 20, SKIP = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.build', 'DerivedData']);
const version = data => createHash('sha256').update(data).digest('hex').slice(0, 24);

// Only what is really inside the folder, links followed, and never git's own files.
function inside(root, name) {
  if (typeof name !== 'string' || !name || name.includes('\0') || path.isAbsolute(name)) throw new Problem('Pick a file from the list.');
  const top = real(root), file = real(path.resolve(root, name)), rel = file && path.relative(top, file);
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel) || rel.split(path.sep).some(p => p.toLowerCase() === '.git')) throw new Problem('That file is not in this folder.', 403);
  return file;
}

// A file as an agent wrote it: relative or whole, else the one file that ends with it. `path` is as the listing spells it.
export async function find(folder, name) {
  if (typeof name !== 'string' || !name || name.includes('\0')) throw new Problem('Pick a file from the list.');
  const root = (await where(folder))?.root || folder, given = name.startsWith('~/') ? os.homedir() + name.slice(1) : name;
  // Relative to where the agent works, else to the top of the repository.
  const from = [folder, root].map(f => path.resolve(f, given)).find(f => stat(f)?.isFile()) || path.resolve(root, given);
  const rel = path.relative(real(root), real(from) || from) || '.', file = inside(root, rel);
  if (stat(file)?.isFile()) return { path: rel, file };
  const end = path.normalize(given), all = path.isAbsolute(given) ? [] : (await files(folder)).files.filter(f => f === end || f.endsWith(`/${end}`));
  if (all.length === 1) return { path: all[0], file: inside(root, all[0]) };
  throw new Problem(all.length ? `Several files here end in ${name}. Pick one from the list.` : `There is no file ${name} here.`, 404);
}

export async function files(folder) {
  const at = await where(folder);
  if (at) {
    const [all, s] = await Promise.all([look(at.root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--deduplicate']), status(at.root)]);
    const gone = new Set(s.files.filter(f => f.status === 'deleted').map(f => f.path)), names = all.split('\0').filter(f => f && !gone.has(f));
    return { root: at.root, files: names.slice(0, MOST).sort(), more: Math.max(0, names.length - MOST), changed: Object.fromEntries(s.files.map(f => [f.path, f.status])) };
  }
  const names = [];
  let more = 0;
  for (const dirs = ['']; dirs.length && !more;) {
    const dir = dirs.shift();
    let rows = [];
    try { rows = fs.readdirSync(path.join(folder, dir), { withFileTypes: true }); } catch { /* not ours to read */ }
    for (const e of rows) {
      const name = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP.has(e.name) && dirs.length < 5000) dirs.push(name); } else if (e.isFile()) names.push(name);
    }
    if (names.length > MOST) more = 1; // shortcut: stops counting here, page through folders when someone opens one this large
  }
  return { root: folder, files: names.slice(0, MOST).sort(), more, changed: {} };
}

const textOf = data => { if (data.includes(0)) return null; const t = data.toString('utf8'); return Buffer.from(t, 'utf8').equals(data) ? t : null; };
export function read(root, name) {
  const file = inside(root, name), s = stat(file);
  if (!s?.isFile()) throw new Problem('That file is not there any more. Look again.', 404);
  if (s.size > BIG) return { note: 'large' };
  const data = fs.readFileSync(file), text = textOf(data);
  return text === null ? { note: 'binary' } : { text, version: version(data) };
}
// `was`: the version the user was editing, '' for a new file. Written in one step, so a crash never leaves half a file.
export function write(root, { path: name, text, version: was, force = false }) {
  if (typeof text !== 'string' || typeof was !== 'string') throw new Problem('That was not understood. Open the file again.');
  const file = inside(root, name), s = fs.lstatSync(file, { throwIfNoEntry: false });
  if (s && !s.isFile()) throw new Problem('That is not a file, so it cannot be saved.', 409);
  if (was === '' && s) throw new Problem('There is a file with that name already. Pick another name.', 409);
  if (was && force !== true && (!s || version(fs.readFileSync(file)) !== was)) throw new Problem(s ? 'This file was changed by someone else since you opened it.' : 'This file was deleted since you opened it.', 412);
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, text, { mode: s ? s.mode & 0o777 : 0o666, flag: 'wx' });
    if (s) fs.chmodSync(tmp, s.mode & 0o7777); // the mode above is cut by the umask
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw new Problem(`The file was not saved: ${e.code === 'EACCES' ? 'you may not write there' : e.code || e.message}. Your text is still here.`, 409);
  }
  return { ok: true, version: version(Buffer.from(text)) };
}

// One file against the last commit with every line of it, so both sides can be shown whole.
export async function sides(folder, name) {
  const at = await where(folder);
  if (!at) throw new Problem('This folder is not a git repository, so there is nothing to compare with.', 409);
  inside(at.root, name);
  const fresh = !(await look(at.root, ['rev-parse', '--verify', '--quiet', 'HEAD']).catch(() => '')).trim();
  const known = !fresh && (await Promise.all([look(at.root, ['ls-files', '-z', '--', name]), look(at.root, ['ls-tree', '-z', '--name-only', 'HEAD', '--', name])])).some(Boolean);
  if (!known) {
    const now = read(at.root, name);
    if (now.note) return { diff: '', note: now.note };
    const lines = now.text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    return { diff: `diff --git a/${name} b/${name}\n--- /dev/null\n+++ b/${name}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(l => `+${l}\n`).join('')}` };
  }
  const diff = await look(at.root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--no-color', '--ignore-submodules=all', '-U1000000', 'HEAD', '--', name]);
  return /^Binary files/m.test(diff) ? { diff: '', note: 'binary' } : diff.length > BIG * 2 ? { diff: '', note: 'large' } : { diff };
}
