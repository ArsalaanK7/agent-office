import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import codex from '../adapters/codex.js';

test('Codex: a lock file left behind does not count, a held lock does', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-lock-')), file = path.join(dir, 'thread-writer-locks', 'a.lock');
  const before = process.env.CODEX_HOME;
  process.env.CODEX_HOME = dir;
  t.after(() => { before === undefined ? delete process.env.CODEX_HOME : (process.env.CODEX_HOME = before); fs.rmSync(dir, { recursive: true }); });
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, '');
  const { inUse } = codex({ owned: new Map() });
  assert.equal(await inUse('a'), '');
  assert.ok(fs.existsSync(file));
  const holder = spawn('/usr/bin/lockf', ['-k', file, '/bin/sh', '-c', 'echo; exec cat'], { stdio: ['pipe', 'pipe', 'ignore'] });
  await new Promise(ok => holder.stdout.once('data', ok));
  try { assert.match(await inUse('a'), /another window/); } finally { holder.stdin.end(); }
});
