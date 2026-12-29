import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { alive, readJson, run, useLoginPath, writePrivate } from './lib.js';
import { createOffice, officeDir } from './office.js';

const inApp = process.argv.includes('--in-app'), quiet = inApp || process.argv.includes('--no-open');
const dir = officeDir(), file = f => path.join(dir, f);
const show = async url => {
  console.log(`Agent Office is open at ${url}`);
  if (!quiet) await run('/usr/bin/open', [url]).catch(() => console.log('Open that link in your browser.'));
};

const token = (() => {
  try { const t = fs.readFileSync(file('token'), 'utf8').trim(); if (/^[\w-]{40,}$/.test(t)) return t; } catch { /* first start */ }
  const t = randomBytes(32).toString('base64url');
  writePrivate(file('token'), t);
  return t;
})();
const link = port => `http://127.0.0.1:${port}/?token=${token}`;

// Started twice: show the office that is already running, so two of them never manage the same agents.
const running = readJson(file('live.json'));
if (running && alive(running.pid)) {
  const ok = await fetch(`http://127.0.0.1:${running.port}/api/state`, { headers: { cookie: `agent_office=${token}` }, signal: AbortSignal.timeout(3000) }).then(r => r.ok, () => false);
  if (ok) { await show(link(running.port)); process.exit(); }
}

// Tools started without a folder of their own look around where they start. In the home folder that made macOS ask
// for Desktop, Documents and Downloads, so they start in an empty one.
fs.mkdirSync(file('empty'), { recursive: true, mode: 0o700 });
process.chdir(file('empty'));

await useLoginPath();
const hookToken = randomBytes(32).toString('base64url');
let office;
const app = createApp({ office: () => office, token, hookToken });
office = createOffice({ dir, onChange: app.changed });

let port = 4488;
app.server.on('error', e => {
  if (e.code !== 'EADDRINUSE' || port > 4600) { console.error('Agent Office could not start. Restart your Mac and try again.', e.message); process.exit(1); }
  app.server.listen(++port, '127.0.0.1');
});
app.server.on('listening', async () => {
  // What hook.js needs. It does nothing unless live.json is there and the app still runs.
  fs.copyFileSync(path.join(import.meta.dirname, 'hook.js'), file('hook.mjs'));
  fs.rmSync(file('node'), { force: true });
  fs.symlinkSync(process.execPath, file('node'));
  writePrivate(file('live.json'), JSON.stringify({ port, token: hookToken, pid: process.pid }));
  office.listening(`http://127.0.0.1:${port}/delegate`);
  await office.run();
  await show(link(port));
});
app.server.listen(port, '127.0.0.1');

let leaving = false;
function leave() {
  if (leaving) return;
  leaving = true;
  if (readJson(file('live.json'))?.pid === process.pid) fs.rmSync(file('live.json'), { force: true });
  office.close();
  app.server.close();
  app.server.closeAllConnections();
  setTimeout(() => process.exit(), 1500);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, leave);
// The Mac app holds the other end of stdin, so this server never outlives it, not even after a crash.
if (inApp) process.stdin.on('end', leave).on('error', leave).resume();
