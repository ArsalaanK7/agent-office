// What the developer room shows about a folder, and the developer apps that can open it. Looking only reads.
import path from 'node:path';
import { look, status, where } from './git.js';
import { head, isDir, Problem, run, stat } from './lib.js';

// `folder`: whether the app does something useful with a folder. Several ids are editions of one app, best first.
export const APPS = [
  { id: 'finder', name: 'Finder', bundles: ['com.apple.finder'], folder: true },
  { id: 'vscode', name: 'VS Code', bundles: ['com.microsoft.VSCode'], folder: true },
  { id: 'pycharm', name: 'PyCharm', bundles: ['com.jetbrains.pycharm', 'com.jetbrains.pycharm.ce'], folder: true },
  { id: 'intellij', name: 'IntelliJ IDEA', bundles: ['com.jetbrains.intellij', 'com.jetbrains.intellij.ce'], folder: true },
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
  if (!own) throw new Problem('That button is gone. Reload the page and try again.', 404);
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
  return { folder, git, python: pythonOf(folder), apps: APPS.map(({ id, name, bundles, folder: opens }) => ({ id, name, folder: opens, installed: bundles.some(b => here.has(b)) })) };
}

export async function openApp(id, folder, { here = bundlesHere, start = run } = {}) {
  const app = APPS.find(a => a.id === id);
  if (!app) throw new Problem('That app is not on the list. Reload the page and try again.', 404);
  if (app.folder) there(folder);
  const found = await here(), bundle = app.bundles.find(b => found.has(b));
  if (!bundle) throw new Problem(`${app.name} is not on this Mac. Install it, then try again.`, 409);
  try { await start('/usr/bin/open', ['-b', bundle, ...(app.folder ? [folder] : [])]); } catch { throw new Problem(`${app.name} did not open. Open it yourself and try again.`, 502); }
  return { ok: true };
}
