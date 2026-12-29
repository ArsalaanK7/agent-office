// The few things only macOS can do: open a terminal, open another app, pick a folder, use the Trash.
import path from 'node:path';
import { Problem, run, stat, which } from './lib.js';

const quote = s => `'${s.replaceAll("'", `'\\''`)}'`;
export const shellLine = (folder, args) => `cd ${quote(folder)} && ${args.map(quote).join(' ')}`;

// Everything that varies travels as an argument, never inside the script text, so none of it can run as a script.
export const SCRIPTS = {
  iTerm: ['on run argv', 'tell application "iTerm"', 'activate', 'set w to (create window with default profile)', 'tell current session of w to write text (item 1 of argv)', 'end tell', 'end run'],
  Terminal: ['on run argv', 'tell application "Terminal"', 'activate', 'do script (item 1 of argv)', 'end tell', 'end run'],
};
const js = (source, args = [], timeout = 15_000) => run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', source, ...args], { timeout }).then(s => s.trimEnd());

export async function openInTerminal(folder, [bin, ...args]) {
  const line = shellLine(folder, [which(bin) || bin, ...args]);
  // A line break or control key would be typed into the terminal as a key press.
  if (/[\x00-\x1f\x7f]/.test(line)) throw new Problem('This folder has a name that cannot be opened safely. Open the chat yourself in a terminal.');
  const app = stat('/Applications/iTerm.app') ? 'iTerm' : 'Terminal';
  try {
    await run('/usr/bin/osascript', [...SCRIPTS[app].flatMap(l => ['-e', l]), line], { timeout: 60_000 });
  } catch {
    throw new Problem(`${app} did not open. In System Settings, Privacy & Security, Automation, let Agent Office control ${app}. Or run this yourself: ${path.basename(bin)} ${args.join(' ')}`, 502);
  }
}

// Which installed app answers each kind of link: { claude: "/Applications/Claude.app", ... }
export const appsFor = async schemes => JSON.parse(await js(`ObjC.import('AppKit');
  function run(names) { const out = {}; for (const n of names) { const u = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString(n + '://x')); if (!u.isNil()) out[n] = u.path.js; } return JSON.stringify(out); }`, schemes));

export async function openLink(link) {
  try { await run('/usr/bin/open', [link]); } catch { throw new Problem('The app did not open. Open the chat in the command line instead.', 502); }
}

// The normal macOS folder window, on top of everything. Choosing there is itself the permission. '' when cancelled.
export const pickFolder = () => js(`ObjC.import('AppKit');
  function run() {
    const app = $.NSApplication.sharedApplication;
    app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
    const p = $.NSOpenPanel.openPanel;
    p.canChooseFiles = false; p.canChooseDirectories = true; p.canCreateDirectories = true;
    p.message = 'Choose a folder for the new agent'; p.prompt = 'Choose';
    p.level = $.NSModalPanelWindowLevel;
    app.activateIgnoringOtherApps(true);
    return p.runModal == $.NSModalResponseOK ? p.URL.path.js : '';
  }`, [], 10 * 60_000);

export async function trash(files) {
  const failed = await js(`ObjC.import('Foundation');
    function run(files) { return files.filter(f => !$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(f), null, null)).join('\\n'); }`, files);
  if (failed) throw new Problem('macOS did not move the chat to the Trash. Nothing else was changed. Try again.', 502);
}
