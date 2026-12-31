import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';

// An error whose message is written for the person using the app.
export class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const home = (...p) => path.join(os.homedir(), ...p);
export const MINUTE = 60_000;
export const RECENT = 30 * MINUTE; // sessions stay listed this long after their last activity
export const LEAVE = 3 * MINUTE; // how long a meeting, or an employee that failed, stays after it is over
export const GONE = 20_000; // finished employees leave after this

export const clip = (s, n = 280) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
export const plain = s => clip(String(s ?? '')
  .replace(/```[\s\S]*?(```|$)/g, ' ')
  .replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/^[ \t]*\|?[ \t:|-]*-[ \t:|-]*\|?[ \t]*$/gm, '').replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_, row) => `${row.split('|').map(c => c.trim()).join(', ')}.`)
  .replace(/^\s*(#+|[-*>])\s+/gm, '')
  .replace(/\*\*|__|`/g, ''), 1200);

// The last reply with its Markdown kept, for the pop-up to lay out.
export const lastWords = s => { s = String(s ?? '').trim(); return s.length > 10_000 ? s.slice(0, 9999) + '…' : s; };

// Why an agent could not go on, from its tool's own words: its chat is full, the plan or credits are used up, or something else.
export const limitOf = s => (/context (window|length|limit)|prompt is too long|maximum context|input is too long|ran out of room/i.test(s) ? 'context'
  : /(hit|reached|exceeded|over).{0,40}(limit|quota)|(usage|spend|rate).?limit|quota|out of (usage|(\w+ )?credits)|insufficient.{0,12}(credit|balance|fund)|too many requests|\b429\b/i.test(s) ? 'usage' : null);

export const readJson = (file, fallback = null) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
};
export const stat = file => { try { return fs.statSync(file); } catch { return null; } };
export const list = dir => { try { return fs.readdirSync(dir); } catch { return []; } };
export const isDir = dir => typeof dir === 'string' && path.isAbsolute(dir) && !!stat(dir)?.isDirectory();
export const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// Private file, written in one step so a crash never leaves half a file.
export function writePrivate(file, text, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode });
  fs.renameSync(tmp, file);
}

// An app opened by double-click gets a bare PATH. The login shell knows where the user's tools are.
export async function useLoginPath() {
  const ask = run(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "\\n<path>%s</path>" "$PATH"'], { timeout: 5000 }).catch(e => e.out || '');
  const out = await Promise.race([ask, new Promise(ok => setTimeout(ok, 5500, '').unref())]);
  const found = out.match(/<path>(.*)<\/path>/)?.[1].split(':') || [];
  process.env.PATH = [...new Set([...found, ...(process.env.PATH || '').split(':')])].filter(Boolean).join(':');
}

export function which(bin) {
  for (const dir of (process.env.PATH || '').split(':')) {
    const file = path.join(dir, bin);
    try { if (path.isAbsolute(dir) && fs.statSync(file).isFile()) { fs.accessSync(file, fs.constants.X_OK); return file; } } catch { /* next */ }
  }
  return '';
}

// Started from inside a Claude session, the app would pass that session's own variables on to its agents.
export function childEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (process.env.CLAUDECODE) {
    for (const k of Object.keys(env)) if (/^(CLAUDE|ANTHROPIC_BASE_URL)/.test(k) && k !== 'CLAUDE_CONFIG_DIR') delete env[k];
  }
  return env;
}

export function run(cmd, args, { input, timeout = 15_000, cwd, env } = {}) {
  return new Promise((ok, fail) => {
    const p = execFile(cmd, args, { timeout, killSignal: 'SIGKILL', cwd, env: childEnv(env), maxBuffer: 32 << 20 }, (e, out, err) =>
      e ? fail(Object.assign(e, { out, err })) : ok(out));
    p.stdin.on('error', () => {});
    p.stdin.end(input ?? '');
  });
}

// Calls `fn` with every JSON line; anything else on the stream is ignored.
export function jsonLines(stream, fn) {
  readline.createInterface({ input: stream }).on('line', l => {
    let j;
    try { j = JSON.parse(l); } catch { return; }
    if (j && typeof j === 'object') fn(j);
  });
}

let psCache = { at: 0 };
export async function ps() {
  if (Date.now() - psCache.at > 1000) {
    const rows = run('/bin/ps', ['-axo', 'pid=,ppid=,pcpu=,tty=,lstart=,command='], { env: { LC_ALL: 'C' } }).then(out =>
      out.split('\n').flatMap(l => {
        const m = l.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\S+)\s+(.{24})\s+(.*)$/);
        return m ? [{ pid: +m[1], ppid: +m[2], cpu: +m[3], tty: m[4], startedAt: Date.parse(m[5]), command: m[6] }] : [];
      }));
    psCache = { at: Date.now(), rows };
  }
  return psCache.rows;
}
// The program behind a command line, also when a script runner such as node or python starts it.
export const programs = command => command.split(' ').slice(0, 3).map(w => path.basename(w).replace(/\.(exe|js|mjs|py)$/, ''));

const folderOf = new Map();
export async function cwdOf(pid) {
  if (!folderOf.has(pid)) {
    const out = await run('/usr/sbin/lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn']).catch(() => '');
    folderOf.set(pid, out.match(/^n(.*)$/m)?.[1] || '');
  }
  return folderOf.get(pid);
}

// Reads the end of a JSON-lines file and keeps what `fn` made of it until the file changes.
const tails = new Map();
export function tail(file, fn, bytes = 256 << 10) {
  const s = stat(file);
  if (!s) return null;
  const key = `${s.size}:${s.mtimeMs}`, slot = `${fn.name}:${file}`;
  const old = tails.get(slot);
  if (old?.key === key) return old.value;
  const start = Math.max(0, s.size - bytes);
  const buf = Buffer.alloc(s.size - start);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, buf.length, start); } finally { fs.closeSync(fd); }
  const text = buf.toString('utf8').split('\n');
  if (start) text.shift();
  const rows = text.flatMap(l => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
  // One huge line (a pasted picture) can fill the whole tail: look further back once.
  if (!rows.length && start && bytes < 4 << 20) return tail(file, fn, 4 << 20);
  const value = fn(rows);
  if (tails.size > 500) tails.clear();
  tails.set(slot, { key, value });
  return value;
}
export function head(file, bytes = 64 << 10) {
  try {
    const fd = fs.openSync(file, 'r');
    try { const buf = Buffer.alloc(bytes); return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, bytes, 0)); } finally { fs.closeSync(fd); }
  } catch { return ''; }
}

// JSON-RPC over a child process, one message per line. Used for Codex and for every ACP tool.
export function rpc(cmd, args, { cwd, env, onNotify, onRequest, onExit }) {
  const proc = spawn(cmd, args, { cwd, env: childEnv(env), stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  let next = 1, errors = '', gone = null;
  const write = m => { if (!gone) proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n'); };
  const end = why => {
    if (gone) return;
    gone = new Problem(why, 502);
    for (const w of waiting.values()) w.fail(gone);
    onExit?.(errors);
  };
  proc.stdin.on('error', () => {});
  proc.stderr.on('data', d => { errors = (errors + d).slice(-2000); });
  proc.on('error', () => end(`${path.basename(cmd)} could not start. Check that it is installed.`));
  proc.on('close', () => end(`${path.basename(cmd)} stopped unexpectedly. Send a message to start it again.`));
  jsonLines(proc.stdout, async m => {
    if (m.method && m.id !== undefined) {
      try { write({ id: m.id, result: await onRequest(m.method, m.params, m.id) }); }
      catch (e) { write({ id: m.id, error: { code: -32601, message: e.message } }); }
    } else if (m.method) onNotify(m.method, m.params);
    else if (waiting.has(m.id)) {
      const { ok, fail } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) fail(Object.assign(new Problem(m.error.message || 'The tool answered with an error.', 502), { code: m.error.code, data: m.error.data }));
      else ok(m.result);
    }
  });
  return {
    proc,
    get closed() { return !!gone; },
    notify: (method, params) => write({ method, params }),
    request: (method, params, timeout = 0) => new Promise((ok, fail) => {
      if (gone) return fail(gone);
      const id = next++;
      waiting.set(id, { ok, fail });
      if (timeout) setTimeout(() => { if (waiting.delete(id)) fail(new Problem(`${path.basename(cmd)} did not answer in time. Try again.`, 504)); }, timeout).unref();
      write({ id, method, params });
    }),
    // Closing its input lets a tool shut down its own helpers; the kill is for one that does not listen.
    close: () => new Promise(ok => {
      if (gone) return ok();
      proc.on('close', ok);
      proc.stdin.end();
      setTimeout(() => proc.kill(), 4000).unref();
    }),
  };
}

// A page of a chat, newest last, read backwards from the file so that a long chat stays quick.
// `parse` turns rows (each with `_at`, its place in the file) into items whose ids start with that number.
export function page(file, before, parse, size = 50) {
  const s = stat(file);
  const end = before ? Math.min(Number(before) || 0, s?.size || 0) : s?.size || 0;
  if (!end) return { items: [], before: null };
  const fd = fs.openSync(file, 'r');
  try {
    for (let bytes = 256 << 10; ; bytes *= 2) {
      const start = Math.max(0, end - bytes), buf = Buffer.alloc(end - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      const rows = [];
      for (let at = start ? buf.indexOf(10) + 1 || buf.length : 0; at < buf.length;) {
        let to = buf.indexOf(10, at);
        if (to < 0) to = buf.length;
        try { rows.push(Object.assign(JSON.parse(buf.toString('utf8', at, to)), { _at: start + at })); } catch { /* not a row */ }
        at = to + 1;
      }
      const items = parse(rows);
      if (items.length < size && start && bytes < 32 << 20) continue;
      // Whole rows only, so the cursor is simply where the first one kept starts.
      const row = item => Number(item.id.split('.')[0]);
      let first = Math.max(0, items.length - size);
      while (first && row(items[first - 1]) === row(items[first])) first--;
      const cursor = first ? row(items[first]) : start && items.length ? row(items[0]) : 0;
      return { items: items.slice(first), before: cursor ? String(cursor) : null };
    }
  } finally { fs.closeSync(fd); }
}

// The same for a chat this app holds in memory.
export function pageList(all, before, size = 50) {
  const end = before ? all.findIndex(i => i.id === before) : all.length;
  if (end <= 0) return { items: [], before: null };
  const from = Math.max(0, end - size);
  return { items: all.slice(from, end), before: from ? all[from].id : null };
}

// What was learned from each file, kept on disk, so a file is read again only after it changed.
export function createIndex(file) {
  let data = readJson(file, {}), dirty = false;
  return {
    get(target, read) {
      const s = stat(target);
      if (!s) return null;
      const key = `${s.size}:${s.mtimeMs}`, old = data[target];
      if (old?.[0] === key) return old[1];
      let value = null;
      try { value = read(target, s); } catch { /* unreadable: nothing to say about it */ }
      data[target] = [key, value];
      dirty = true;
      return value;
    },
    save() {
      if (!dirty) return;
      dirty = false;
      data = Object.fromEntries(Object.entries(data).filter(([f]) => stat(f)));
      writePrivate(file, JSON.stringify(data));
    },
  };
}

// The first and the last part of a file.
export function ends(file, bytes = 64 << 10) {
  const s = stat(file);
  if (!s) return ['', ''];
  const first = head(file, bytes);
  if (s.size <= bytes) return [first, first];
  const buf = Buffer.alloc(bytes), fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, buf, 0, bytes, s.size - bytes); } finally { fs.closeSync(fd); }
  return [first, buf.toString('utf8')];
}

// Feeds `add` every row holding `needle`, each once: only what was written since the last call is read.
const tallies = new Map();
export function tally(file, needle, add) {
  const s = stat(file);
  if (!s) return null;
  const slot = `${needle}:${file}`;
  let t = tallies.get(slot);
  if (!t || s.size < t.at) tallies.set(slot, t = { at: 0, sum: {} });
  if (s.size === t.at) return t.sum;
  const fd = fs.openSync(file, 'r');
  try {
    for (let bytes = 1 << 20; t.at < s.size;) {
      const buf = Buffer.alloc(Math.min(bytes, s.size - t.at));
      fs.readSync(fd, buf, 0, buf.length, t.at);
      const end = buf.lastIndexOf(10) + 1;
      if (!end) { if (t.at + buf.length >= s.size) break; bytes *= 2; continue; } // a row still being written waits
      for (const l of buf.toString('utf8', 0, end).split('\n')) {
        if (l.match(needle)) try { add(t.sum, JSON.parse(l)); } catch { /* not a row */ }
      }
      t.at += end;
    }
  } finally { fs.closeSync(fd); }
  return t.sum;
}

// Who started the turns of a chat kept as JSON lines, and when the user's last one was last at work.
// `kind(row)` says 'user' (typed by the user), 'machine' (a turn something else started), 'work', 'end' (work that ends a turn) or null.
const turns = new Map();
export function lastTurn(file, kind) {
  const s = stat(file);
  if (!s) return null;
  const slot = `${kind.name}:${file}`;
  let t = turns.get(slot);
  if (t?.size === s.size) return t;
  if (!t || s.size < t.size) turns.set(slot, t = { at: null, size: 0, asked: 0, end: 0, mine: false, done: true });
  const fd = fs.openSync(file, 'r');
  const rows = from => {
    const buf = Buffer.alloc(s.size - from);
    fs.readSync(fd, buf, 0, buf.length, from);
    const start = from && t.at === null ? buf.indexOf(10) + 1 || buf.length : 0, to = Math.max(start, buf.lastIndexOf(10) + 1); // a row still being written waits
    const out = buf.toString('utf8', start, to).split('\n').flatMap(l => { try { const r = JSON.parse(l), k = kind(r); return k ? [[k, Date.parse(r.timestamp ?? r.created_at) || r.timestamp * 1000 || 0]] : []; } catch { return []; } });
    return { out, next: from + to };
  };
  try {
    let got;
    // The first time: further and further back from the end until the user's last message is in it. After that, only what is new.
    if (t.at !== null) got = rows(t.at);
    else for (let bytes = 256 << 10; ; bytes *= 4) {
      const from = Math.max(0, s.size - bytes);
      got = rows(from);
      if (!from || got.out.some(([k]) => k === 'user')) break;
    }
    for (const [k, at] of got.out) {
      if (k === 'user') Object.assign(t, { asked: at, end: at, mine: true, done: false });
      else if (k === 'machine') { if (t.done) t.mine = false; } // one that arrives mid-turn is part of the user's turn
      else {
        if (t.done && at - t.end > 2 * MINUTE) t.mine = false; // long after it finished: something else woke it
        if (t.mine) t.end = Math.max(t.end, at);
        t.done = k === 'end';
      }
    }
    Object.assign(t, { at: got.next, size: s.size });
  } finally { fs.closeSync(fd); }
  return t;
}
// Whether a chat started elsewhere belongs in the office: only for a message of the user's (or one sent from here, `kept`),
// for as long as the agent is at it, then for `window` after its last work on it. Returns since when it has rested, or 0.
export function stays(turn, { busy = false, window, kept = 0 }) {
  const since = Math.max(turn?.asked ? turn.end : 0, kept);
  return (busy && turn?.asked && turn.mine) || (since && Date.now() - since < window) ? since || Date.now() : 0;
}

// A JSON string value found by name in raw text, without parsing whole rows.
export function field(text, name, last = false) {
  const all = text.matchAll(new RegExp(`"${name}":\\s*("(?:[^"\\\\]|\\\\.)*")`, 'g'));
  let hit;
  for (const m of all) { hit = m[1]; if (!last) break; }
  try { return hit ? JSON.parse(hit) : ''; } catch { return ''; }
}

export const pause = () => new Promise(ok => setImmediate(ok));
