import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const tempDir = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-test-')));
export const sleep = ms => new Promise(ok => setTimeout(ok, ms));
export async function until(what, fn, ms = 20_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(100); }
  throw new Error(`Waited too long for: ${what}`);
}

// This computer's own Claude and API variables must never reach a test.
// AGENT_OFFICE_AGENT is set on chats this app starts; a test run from inside one must not look like it.
export const cleanEnv = extra => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|OPENROUTER|OPENAI|CODEX|AGENT_OFFICE)/.test(k))), ...extra });

// Stands in for macOS: remembers what would have been opened, and has a Trash of its own.
export function pretendMac(dir) {
  const bin = path.join(dir, 'Trash'), did = [];
  return {
    did, bin, folder: '', amphetamine: { installed: () => false },
    appsFor: async schemes => Object.fromEntries(schemes.map(s => [s, `/Applications/${s === 'codex' ? 'ChatGPT' : s === 'claude' ? 'Claude' : s}.app`])),
    openInTerminal: async (folder, args) => { did.push(['cli', folder, args.join(' ')]); },
    openLink: async link => { did.push(['app', link]); },
    async pickFolder() { return this.folder; },
    async trash(files) { fs.mkdirSync(bin, { recursive: true }); for (const f of files) fs.renameSync(f, path.join(bin, path.basename(f))); },
  };
}

// Starts the real server in a temp folder and talks to it like the page does.
export async function startOffice(env = {}) {
  const dir = tempDir(), home = path.join(dir, 'office');
  let proc, out, url, origin, token;
  async function launch() {
    out = '';
    proc = spawn(process.execPath, [path.join(import.meta.dirname, '../index.js'), '--no-open'], { env: cleanEnv({ AGENT_OFFICE_HOME: home, ...env }), stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stdout.on('data', d => { out += d; });
    proc.stderr.on('data', d => { out += d; });
    url = await until('the server to start', () => { if (proc.exitCode !== null) throw new Error(out); return out.match(/http:\/\/\S+/)?.[0]; }, 30_000);
    ({ origin } = new URL(url));
    token = new URL(url).searchParams.get('token');
  }
  const quit = async () => { proc.kill(); await until('the server to stop', () => proc.exitCode !== null || proc.signalCode); };
  await launch();
  const call = async (method, p, body, headers = {}) => {
    const r = await fetch(origin + p, { method, redirect: 'manual', headers: { cookie: `agent_office=${token}`, ...(method === 'POST' && { origin, 'content-type': 'application/json' }), ...headers }, ...(body && { body: JSON.stringify(body) }) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* a page */ }
    return { status: r.status, json, text, headers: r.headers };
  };
  const post = async (p, body = {}) => { const r = await call('POST', `/api${p}`, body); if (r.status !== 200) throw new Error(`${r.status} ${r.text}`); return r.json; };
  const state = async () => (await call('GET', '/api/state')).json;
  const agent = async id => (await state()).agents.find(a => a.id === id);
  return {
    dir, home, call, post, state, agent, output: () => out,
    get url() { return url; }, get origin() { return origin; }, get token() { return token; }, get proc() { return proc; },
    async when(id, what, test, ms) {
      let a;
      try { return await until(what, async () => { a = await agent(id); return a && test(a) && a; }, ms); } catch (e) { e.message += `\nLast seen: ${JSON.stringify(a)}`; throw e; }
    },
    async restart() { await quit(); await launch(); },
    async stop() { await quit(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

// Turns a test folder into a git repository with something to review.
export function withChange(dir) {
  const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args]);
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'First');
  fs.writeFileSync(path.join(dir, 'changed.txt'), 'new\n');
}
