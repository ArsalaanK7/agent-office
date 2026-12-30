// Real shells for the developer room. Each runs in a small helper (mac/pty.c) that gives it a terminal and
// ends it together with this server. The page gets the output as text and never anything else.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { childEnv, isDir, Problem, ps, run, stat } from './lib.js';
import { shellLine } from './mac.js';

const KEEP = 256 << 10, BATCH = 64 << 10, BEHIND = 4 << 20, FRAME = 16, MOST = 20;

// The helper inside the Mac app, or one made once from its source.
async function helper(dir) {
  const ready = path.join(import.meta.dirname, '../../MacOS/pty'), source = path.join(import.meta.dirname, '../mac/pty.c');
  if (stat(ready)?.isFile()) return ready;
  try {
    const made = path.join(dir, 'bin', `pty-${createHash('sha256').update(fs.readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (stat(made)?.isFile()) return made;
    await run('/usr/bin/xcode-select', ['-p']); // without the tools, clang would open an install window instead
    const tmp = `${made}.${randomBytes(4).toString('hex')}`;
    fs.mkdirSync(path.dirname(made), { recursive: true, mode: 0o700 });
    await run('/usr/bin/clang', ['-O2', '-o', tmp, source], { timeout: 60_000 });
    fs.renameSync(tmp, made);
    return made;
  } catch {
    throw new Problem('The terminal needs the Agent Office Mac app, or Apple\'s command line tools. Install those with "xcode-select --install", then try again.', 501);
  }
}

// The words a program wrote, without colours, window titles and corrected typing. Where it moved the cursor, a gap.
export function wordsOf(s) {
  const out = [];
  for (const c of s.replace(/\x1b(?:[\]P_^][^\x07\x1b]*(?:\x07|\x1b\\)?|\[[0-?]*[ -/]*([@-~])|[ -/]*[0-~])/g, (_, move) => (move === 'C' ? ' ' : 'Hf'.includes(move) ? '\n' : '')).replace(/\r+\n?/g, '\n')) {
    if (c === '\b') { if (out.length && out.at(-1) !== '\n') out.pop(); } else if (c >= ' ' || c === '\n' || c === '\t') out.push(c);
  }
  return out.join('');
}

export function createTerminals({ dir }) {
  const all = new Map(), watchers = new Set();
  let size = '80 24', closed = false;

  const tell = (event, data, to = watchers) => {
    // A page that stopped reading is let go. It connects again and gets what was kept.
    for (const res of to) if (res.writableLength > BEHIND) res.destroy(); else res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const list = () => [...all.values()].map(({ id, title, folder, ended }) => ({ id, title, folder, ended }));
  const find = id => { const t = all.get(id); if (!t) throw new Problem('That terminal is closed. Open a new one.', 404); return t; };

  function flush(t) {
    clearTimeout(t.timer);
    t.timer = null;
    if (!t.next) return;
    tell('out', { id: t.id, text: t.next });
    t.seen += t.next;
    t.next = '';
    // shortcut: a full-screen program that has written more than this shows up garbled after a reload until it redraws, keep a real screen here if that bothers.
    if (t.seen.length > KEEP) { t.seen = t.seen.slice(-KEEP); t.seen = t.seen.slice(t.seen.indexOf('\n') + 1); }
    t.proc.stdout.resume();
  }
  function hangUp(t) {
    t.proc.stdin.end();
    t.proc.stdio[3].end();
    t.proc.stdout.resume();
  }

  // -> { id }. `args` runs one program instead of a shell, started by the login shell so that it is found.
  async function open({ folder, args, title }) {
    if (!isDir(folder)) throw new Problem('That folder is not there. Pick another one.');
    if (args !== undefined && !(Array.isArray(args) && args.length && args.every(a => typeof a === 'string' && !a.includes('\0')))) throw new Problem('That command was not understood. Quit Agent Office and open it again.');
    const bin = await helper(dir);
    if (closed) throw new Problem('Agent Office is closing. Open it again first.', 503);
    if (all.size >= MOST) throw new Problem(`${MOST} terminals are open. Close one first.`, 409);
    const shell = process.env.SHELL || '/bin/zsh', { LANG, LC_ALL, LC_CTYPE } = process.env;
    const proc = spawn(bin, [...size.split(' '), shell, ...(args ? ['-ilc', shellLine(folder, args)] : ['-il'])], {
      cwd: folder, stdio: ['pipe', 'pipe', 'ignore', 'pipe'],
      env: childEnv({ TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'AgentOffice', ...(!LANG && !LC_ALL && !LC_CTYPE && { LC_CTYPE: 'UTF-8' }) }),
    });
    const base = typeof title === 'string' && title.trim().slice(0, 60) || path.basename(folder) || '/', taken = new Set(list().map(t => t.title));
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
    const t = { id: randomBytes(16).toString('hex'), title: name, folder, args, proc, seen: '', next: '', timer: null, ended: false };
    all.set(t.id, t);
    const end = () => { if (t.ended) return; flush(t); t.ended = true; tell('list', list()); };
    proc.on('error', end).on('close', end);
    for (const s of [proc.stdin, proc.stdio[3]]) s?.on('error', () => {});
    proc.stdout.setEncoding('utf8').on('data', d => {
      t.next += d;
      t.timer ||= setTimeout(flush, FRAME, t);
      if (t.next.length > BATCH) proc.stdout.pause(); // a flood of output waits in the program, not in memory
    });
    tell('list', list());
    return { id: t.id };
  }

  const busy = async t => {
    if (t.args) return true;
    const rows = await ps(), shell = rows.find(r => r.ppid === t.proc.pid);
    return !!shell && rows.some(r => r.ppid === shell.pid);
  };

  return {
    open, list, seen: () => [...all.values()].map(({ id, title, folder, seen }) => ({ id, title, folder, seen })), shells: () => [...all.values()].filter(t => !t.ended).map(t => ({ pid: t.proc.pid, title: t.title })),
    watch(res) {
      tell('list', list(), [res]);
      for (const t of all.values()) if (t.seen) tell('seen', { id: t.id, text: t.seen }, [res]);
      watchers.add(res);
      res.on('close', () => watchers.delete(res));
    },
    input(id, { text }) {
      const t = find(id);
      if (typeof text !== 'string') throw new Problem('That was not understood. Quit Agent Office and open it again.');
      if (!t.ended) t.proc.stdin.write(text);
      return { ok: true };
    },
    size(id, { cols, rows }) {
      const t = find(id);
      if (![cols, rows].every(n => Number.isInteger(n) && n > 0 && n <= 1000)) throw new Problem('That is not a usable size. Make the window larger.');
      size = `${cols} ${rows}`;
      if (!t.ended) t.proc.stdio[3].write(`${size}\n`);
      return { ok: true };
    },
    // -> { busy: true } and nothing closed when a program still runs in it and the user has not said so.
    async close(id, { sure } = {}) {
      const t = find(id);
      if (!t.ended && !sure && await busy(t)) return { busy: true };
      all.delete(id);
      hangUp(t);
      tell('list', list());
      return { ok: true };
    },
    closeAll() { closed = true; for (const t of all.values()) hangUp(t); },
  };
}
