// What the developer room shows about a folder, and the developer apps that can open it. Looking only reads.
import path from 'node:path';
import { find } from './files.js';
import { look, status, where } from './git.js';
import { head, isDir, Problem, run, stat } from './lib.js';

// `folder`: whether the app does something useful with a folder. Several ids are editions of one app, best first.
// `editor`: can be picked to open files in, at a line with `url` (its own link scheme) or `line` (JetBrains). `files`: only that, so no button of its own.
export const APPS = [
  { id: 'finder', name: 'Finder', bundles: ['com.apple.finder'], folder: true },
  { id: 'vscode', name: 'VS Code', bundles: ['com.microsoft.VSCode'], folder: true, editor: true, url: 'vscode' },
  { id: 'pycharm', name: 'PyCharm', bundles: ['com.jetbrains.pycharm', 'com.jetbrains.pycharm.ce'], folder: true, editor: true, line: true },
  { id: 'intellij', name: 'IntelliJ IDEA', bundles: ['com.jetbrains.intellij', 'com.jetbrains.intellij.ce'], folder: true, editor: true, line: true },
  { id: 'cursor', name: 'Cursor', bundles: ['com.todesktop.230313mzl4w4u92'], editor: true, files: true, url: 'cursor' },
  { id: 'windsurf', name: 'Windsurf', bundles: ['com.exafunction.windsurf'], editor: true, files: true, url: 'windsurf' },
  { id: 'zed', name: 'Zed', bundles: ['dev.zed.Zed'], editor: true, files: true },
  { id: 'sublime', name: 'Sublime Text', bundles: ['com.sublimetext.4', 'com.sublimetext.3'], editor: true, files: true },
  { id: 'xcode', name: 'Xcode', bundles: ['com.apple.dt.Xcode'], editor: true, files: true },
  { id: 'nova', name: 'Nova', bundles: ['com.panic.Nova'], editor: true, files: true },
  { id: 'webstorm', name: 'WebStorm', bundles: ['com.jetbrains.WebStorm'], editor: true, files: true, line: true },
  { id: 'androidstudio', name: 'Android Studio', bundles: ['com.google.android.studio'], editor: true, files: true, line: true },
  { id: 'bruno', name: 'Bruno', bundles: ['com.usebruno.app'], folder: false },
  { id: 'compass', name: 'MongoDB Compass', bundles: ['com.mongodb.compass'], folder: false },
  { id: 'docker', name: 'Docker', bundles: ['com.docker.docker'], folder: false },
];

const FIND = `ObjC.import('AppKit');
  function run(ids) { return JSON.stringify(ids.filter(i => !$.NSWorkspace.sharedWorkspace.URLForApplicationWithBundleIdentifier(i).isNil())); }`;
const bundlesHere = async () => new Set(JSON.parse(await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', FIND, ...APPS.flatMap(a => a.bundles)])));

async function gitOf(folder) {
  const at = await where(folder);
  if (!at) return null;
  const s = await status(at.root), out = s.head === '(initial)' ? '' : await look(at.root, ['log', '-10', '--no-color', '--format=%h%x1f%s%x1f%an%x1f%ct']);
  return {
    branch: s.branch, ahead: s.ahead, behind: s.behind, changed: s.files.length, files: s.files.slice(0, 200),
    commits: out.split('\n').filter(Boolean).map(l => { const [id, title, who, at] = l.split('\x1f'); return { id, title, who, at: at * 1000 }; }),
  };
}

// Found by reading files, never by running a Python that lies in the folder.
export function pythonOf(folder, shell = process.env.SHELL || '') {
  // A name in someone's folder may be a pipe that never ends, so only plain files are read.
  const read = name => { const f = path.join(folder, name); return stat(f)?.isFile() ? head(f, 16 << 10) : ''; };
  const venv = ['.venv', 'venv'].find(v => stat(path.join(folder, v, 'pyvenv.cfg'))?.isFile()) || '';
  const script = `${venv}/bin/activate${{ fish: '.fish', csh: '.csh', tcsh: '.csh' }[path.basename(shell)] || ''}`;
  const version = venv && read(`${venv}/pyvenv.cfg`).match(/^version(?:_info)?\s*=\s*(\d+(?:\.\d+){1,2})/m)?.[1]
    || read('.python-version').match(/^\s*([\w.-]{1,40})\s*$/m)?.[1]
    || read('pyproject.toml').match(/^\s*requires-python\s*=\s*["']([^"'\n]{1,40})["']/m)?.[1] || '';
  return venv || version ? { version, venv, activate: venv && stat(path.join(folder, script))?.isFile() ? `source ${script}` : '' } : null;
}

// A button of the user's own. The name goes to `open` as one argument, never through a shell.
export async function openOwn(own, folder, start = run) {
  if (!own) throw new Problem('That button is gone. Quit Agent Office and open it again.', 404);
  try { await start('/usr/bin/open', ['-a', own.what, there(folder)]); } catch { throw new Problem(`"${own.what}" did not open. Check its name in your Applications folder.`, 502); }
  return { ok: true };
}

const there = folder => { if (!isDir(folder)) throw new Problem('That folder is not there. Pick another one.'); return folder; };

export async function lookAt(folder) {
  there(folder);
  const [git, here] = await Promise.all([
    gitOf(folder).catch(() => ({ error: 'Git could not read this folder. Open the terminal here and run "git status" to see why.' })),
    bundlesHere().catch(() => new Set()),
  ]);
  return { folder, git, python: pythonOf(folder), apps: APPS.filter(a => !a.files).map(({ id, name, bundles, folder: opens }) => ({ id, name, folder: opens, installed: bundles.some(b => here.has(b)) })) };
}

export async function openApp(id, folder, { here = bundlesHere, start = run } = {}) {
  const app = APPS.find(a => a.id === id && !a.files);
  if (!app) throw new Problem('That app is not on the list. Quit Agent Office and open it again.', 404);
  if (app.folder) there(folder);
  const found = await here(), bundle = app.bundles.find(b => found.has(b));
  if (!bundle) throw new Problem(`${app.name} is not on this Mac. Install it, then try again.`, 409);
  try { await start('/usr/bin/open', ['-b', bundle, ...(app.folder ? [folder] : [])]); } catch { throw new Problem(`${app.name} did not open. Open it yourself and try again.`, 502); }
  return { ok: true };
}

export async function editorsHere(here = bundlesHere) {
  const found = await here();
  return APPS.filter(a => a.editor && a.bundles.some(b => found.has(b))).map(({ id, name }) => ({ id, name }));
}

// Always through the chosen editor, never the file's default app, which could run it.
export async function openFile(id, folder, name, line, { here = bundlesHere, start = run } = {}) {
  const app = APPS.find(a => a.id === id && a.editor);
  if (!app) throw new Problem('Pick an editor under "Open files in" in Settings.', 409);
  const { file } = await find(there(folder), name);
  const found = await here(), bundle = app.bundles.find(b => found.has(b));
  if (!bundle) throw new Problem(`${app.name} is not on this Mac. Pick another editor in Settings.`, 409);
  const at = Number.isInteger(line) && line > 0 ? line : 0;
  const args = at && app.url ? ['-b', bundle, `${app.url}://file${file.split('/').map(encodeURIComponent).join('/')}:${at}`]
    : at && app.line ? ['-n', '-b', bundle, '--args', '--line', String(at), file] : ['-b', bundle, file];
  try { await start('/usr/bin/open', args); } catch { throw new Problem(`${app.name} did not open the file. Open it yourself and try again.`, 502); }
  return { ok: true };
}
