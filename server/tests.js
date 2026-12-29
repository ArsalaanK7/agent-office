// The tests of a folder: which command runs them, running it, and what came out. No model decides anything here. An agent
// can be asked for the command, on the user's click, and what it says is only a suggestion until the user takes it.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { childEnv, head, list, Problem, stat } from './lib.js';

const KEEP = 200_000;
const plainText = s => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/[^\n]*\r(?!\n)/g, '').replaceAll('\r', '');

// What the folder's own files say. -> { command, from } or null
export function detect(folder) {
  const names = new Set(list(folder)), has = n => names.has(n), read = n => (stat(path.join(folder, n))?.isFile() ? head(path.join(folder, n), 256 << 10) : '');
  const make = ['GNUmakefile', 'makefile', 'Makefile'].find(has), target = make && read(make).match(/^(test|tests|check|unit-test|unittest)[ \t]*:(?!=)/m)?.[1];
  if (target) return { command: `make ${target}`, from: make };
  const just = ['justfile', 'Justfile', '.justfile'].find(has);
  if (just && /^test\b[^\n=]*:(?!=)/m.test(read(just))) return { command: 'just test', from: just };
  if (has('package.json')) {
    let script = '';
    try { script = JSON.parse(read('package.json')).scripts?.test || ''; } catch { /* not readable: no script */ }
    if (script && !/no test specified/.test(script)) return { command: `${has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock') || has('bun.lockb') ? 'bun run' : 'npm'} test`, from: 'package.json' };
  }
  const project = read('pyproject.toml'), tests = has('pytest.ini') ? 'pytest.ini' : has('conftest.py') ? 'conftest.py' : /\bpytest\b/.test(project) ? 'pyproject.toml' : '';
  if (tests) return { command: has('uv.lock') ? 'uv run pytest' : has('poetry.lock') ? 'poetry run pytest' : has('.venv') ? '.venv/bin/python -m pytest' : has('venv') ? 'venv/bin/python -m pytest' : 'python3 -m pytest', from: tests };
  if (has('manage.py')) return { command: 'python3 manage.py test', from: 'manage.py' };
  for (const [file, command] of [['Cargo.toml', 'cargo test'], ['go.mod', 'go test ./...'], ['Package.swift', 'swift test'], ['gradlew', './gradlew test'], ['mvnw', './mvnw test'], ['pom.xml', 'mvn test'], ['mix.exs', 'mix test'], ['.rspec', 'bundle exec rspec']]) if (has(file)) return { command, from: file };
  return null;
}

const START = '<<<TEST COMMAND>>>', END = '<<<END TEST COMMAND>>>';
export const askFor = `Find the one shell command that runs this project's unit tests from this folder. Read the files that say so (a Makefile, package.json, pyproject.toml, the CI settings, the readme). Do not run anything and do not change anything.

Reply with the command on one line between these two marker lines, and nothing else. If there are no tests, leave the line between them empty.
${START}
${END}`;
export function commandIn(text) {
  const lines = String(text).split('\n').map(l => l.trim()), from = lines.lastIndexOf(START), to = lines.indexOf(END, from);
  const said = from < 0 || to < 0 ? [] : lines.slice(from + 1, to).filter(Boolean);
  const one = said.length === 1 ? said[0].replace(/^`+|`+$/g, '').replace(/^\$ /, '').trim() : '';
  return one && one.length <= 500 && !/[\x00-\x1f\x7f]/.test(one) ? one : '';
}

export function createTests({ changed = () => {} } = {}) {
  const runs = new Map(); // folder -> its last run
  // The whole group: a test runner starts programs of its own.
  const kill = (r, signal) => { try { process.kill(-r.proc.pid, signal); } catch { /* gone */ } };
  return {
    last(folder) {
      const r = runs.get(folder);
      return r ? { status: r.status, command: r.command, code: r.code, startedAt: r.startedAt, endedAt: r.endedAt, output: plainText(r.output) } : null;
    },
    run(folder, command) {
      if (runs.get(folder)?.status === 'running') throw new Problem('The tests are already running here. Wait for them, or stop them first.', 409);
      const proc = spawn(process.env.SHELL || '/bin/zsh', ['-c', command], { cwd: folder, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: childEnv({ NO_COLOR: '1', TERM: 'dumb' }) });
      const r = { proc, command, status: 'running', code: null, startedAt: Date.now(), endedAt: 0, output: '' };
      runs.set(folder, r);
      const add = d => { r.output += d; if (r.output.length > KEEP * 1.5) r.output = `(the start is cut off)\n${r.output.slice(-KEEP)}`; };
      proc.stdout.setEncoding('utf8').on('data', add);
      proc.stderr.setEncoding('utf8').on('data', add);
      const end = code => { if (r.endedAt) return; Object.assign(r, { code, endedAt: Date.now(), status: r.status === 'stopped' ? 'stopped' : code === 0 ? 'passed' : 'failed' }); changed(); };
      proc.on('error', e => { add(`${e.message}\n`); end(null); }).on('exit', code => setTimeout(end, 200, code)); // not "close": something it left running would keep that from ever coming
      changed();
      return { ok: true };
    },
    stop(folder) {
      const r = runs.get(folder);
      if (r?.status !== 'running') throw new Problem('No tests are running here.', 409);
      r.status = 'stopped';
      kill(r, 'SIGTERM');
      setTimeout(() => { if (!r.endedAt) kill(r, 'SIGKILL'); }, 3000).unref();
      return { ok: true };
    },
    closeAll() { for (const r of runs.values()) if (!r.endedAt) kill(r, 'SIGKILL'); },
  };
}
