// The few things only macOS can do: open a terminal, open another app, pick a folder, use the Trash, stay awake.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { Problem, ps, run, stat, which } from './lib.js';

const quote = s => `'${s.replaceAll("'", `'\\''`)}'`;
export const shellLine = (folder, args) => [`cd ${quote(folder)}`, args.map(quote).join(' ')].filter(Boolean).join(' && ');

// Everything that varies travels as an argument, never inside the script text, so none of it can run as a script.
export const SCRIPTS = {
  // Both open a window of their own when they start, so that one is used instead of adding a second.
  iTerm: ['on run argv', 'set wasOn to application "iTerm" is running', 'tell application "iTerm"', 'activate', 'if not wasOn then', 'repeat 50 times', 'if (count of windows) > 0 then exit repeat', 'delay 0.1', 'end repeat', 'end if',
    'if wasOn or (count of windows) is 0 then create window with default profile', 'tell current session of current window to write text (item 1 of argv)', 'end tell', 'end run'],
  Terminal: ['on run argv', 'set wasOn to application "Terminal" is running', 'tell application "Terminal"', 'activate', 'if not wasOn then', 'repeat 50 times', 'if (count of windows) > 0 then exit repeat', 'delay 0.1', 'end repeat', 'end if',
    'if wasOn or (count of windows) is 0 then', 'do script (item 1 of argv)', 'else', 'do script (item 1 of argv) in window 1', 'end if', 'end tell', 'end run'],
  // "look", "start" or "end". Never starts one while another is on, because that would end the other. "ours": like the ones started here.
  Amphetamine: ['on run argv', 'set what to item 1 of argv', 'tell application "Amphetamine"', 'if not ((session is active) as boolean) then', 'if what is not "start" then return "none"',
    'start new session with options {duration:0, interval:0, displaySleepAllowed:true}', 'return "started"', 'end if',
    'if ((session is Trigger) as boolean) or ((session time remaining) as integer) is not 0 or not ((display sleep allowed) as boolean) then return "other"',
    'if what is not "end" then return "ours"', 'end session', 'return "ended"', 'end tell', 'end run'],
};
const js = (source, args = [], timeout = 15_000) => run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', source, ...args], { timeout }).then(s => s.trimEnd());

export async function openInTerminal(folder, [bin, ...args] = []) {
  const line = shellLine(folder, bin ? [which(bin) || bin, ...args] : []);
  // A line break or control key would be typed into the terminal as a key press.
  if (/[\x00-\x1f\x7f]/.test(line)) throw new Problem('This folder has a name that cannot be opened safely. Open the chat yourself in a terminal.');
  const app = stat('/Applications/iTerm.app') ? 'iTerm' : 'Terminal';
  try {
    await run('/usr/bin/osascript', [...SCRIPTS[app].flatMap(l => ['-e', l]), line], { timeout: 60_000 });
  } catch {
    throw new Problem(`${app} did not open. In System Settings, Privacy & Security, Automation, let Agent Office control ${app}. ${bin ? `Or run this yourself: ${path.basename(bin)} ${args.join(' ')}` : 'Or open it yourself.'}`, 502);
  }
}

// Which installed app answers each kind of link: { claude: "/Applications/Claude.app", ... }
export const appsFor = async schemes => JSON.parse(await js(`ObjC.import('AppKit');
  function run(names) { const out = {}; for (const n of names) { const u = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString(n + '://x')); if (!u.isNil()) out[n] = u.path.js; } return JSON.stringify(out); }`, schemes));

// An app that is only just starting can drop the link, so it is sent again until `arrived` says the chat is there.
export async function openLink(link, arrived) {
  try { await run('/usr/bin/open', [link]); } catch { throw new Problem('The app did not open. Open the chat in the command line instead.', 502); }
  if (arrived) again(link, arrived);
}
async function again(link, arrived) {
  for (let i = 0; i < 5; i++) {
    await new Promise(ok => setTimeout(ok, 3000).unref());
    if (await arrived()) return;
    await run('/usr/bin/open', [link]).catch(() => {});
  }
}
export async function openApp(app) {
  try { await run('/usr/bin/open', ['-a', app]); } catch { throw new Problem('The app did not open. Open it yourself from your Applications folder.', 502); }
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
  if (failed) throw new Problem('macOS did not move it to the Trash. Nothing else was changed. Try again.', 502);
}

// Until it is killed, this Mac does not go to sleep by itself; its display may. -w: it ends with this engine, however that ends.
export const caffeinate = () => spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });

export const amphetamine = {
  installed: () => !!stat('/Applications/Amphetamine.app'),
  missing: 'Amphetamine is not on this Mac any more. Install it again, or pick another choice. Until then macOS itself keeps this Mac awake.',
  // When the running one was opened, 0 if it is not running. Asking the app itself would open it.
  since: async () => (await ps()).find(p => p.command.startsWith('/Applications/Amphetamine.app/Contents/MacOS/'))?.startedAt || 0,
  async ask(what, osascript = '/usr/bin/osascript') {
    if (!this.installed()) throw new Problem(this.missing, 409);
    try { return (await run(osascript, [...SCRIPTS.Amphetamine.flatMap(l => ['-e', l]), what], { timeout: 60_000 })).trim(); } catch (e) {
      throw new Problem(`${/-1743/.test(e.err) ? 'macOS does not let Agent Office control Amphetamine. Allow it in System Settings, Privacy & Security, Automation.' : 'Amphetamine did not answer. If macOS asks whether Agent Office may control it, allow it.'} Until then macOS itself keeps this Mac awake.`, 502);
    }
  },
};
