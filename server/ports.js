// Which program listens on which port, and where it came from. Read from macOS, ps and docker, by fixed rules.
import path from 'node:path';
import { where } from './git.js';
import { clip, Problem, ps, run, which } from './lib.js';

// What a command line says is running, first match wins. The program's own name is the fallback.
const SYSTEMS = [
  [/ControlCenter/, 'AirPlay Receiver (macOS)'], [/\bvite(st)?\b/, 'Vite'], [/\bnext(-server|\.js)?\b.*(dev|start|server)/, 'Next.js'], [/\bnuxt/, 'Nuxt'], [/\bastro\b/, 'Astro'], [/react-scripts/, 'Create React App'], [/\bng serve\b/, 'Angular'], [/webpack/, 'webpack'], [/storybook/, 'Storybook'],
  [/manage\.py.*runserver/, 'Django'], [/uvicorn/, 'Uvicorn'], [/gunicorn/, 'Gunicorn'], [/\bflask\b/, 'Flask'], [/streamlit/, 'Streamlit'], [/jupyter/, 'Jupyter'], [/http\.server/, 'Python web server'],
  [/\bpuma\b|rails s/, 'Rails'], [/spring|\.jar\b/, 'Java app'], [/\bpostgres/, 'PostgreSQL'], [/redis-server/, 'Redis'], [/\bmongod\b/, 'MongoDB'], [/\bmysqld\b/, 'MySQL'], [/\bnginx\b/, 'nginx'], [/\bollama\b/i, 'Ollama'], [/kubectl.*port-forward/, 'Kubernetes port-forward'],
];
export const systemOf = command => SYSTEMS.find(([re]) => re.test(command))?.[1] || '';
// Part of macOS, an app that was not started from a folder of code, or an agent's own program.
const isApp = (name, command) => /^\/(System|usr\/libexec|Applications|Library)\//.test(command) || /^(claude|codex|opencode|copilot|agy|grok)\b/i.test(name);
// "node server.js" says more than "node".
// ps does not say where a program's path ends, so a path with a space in it is cut after the program's own name.
export const nameOf = (name, command) => {
  if (/Agent Office( Dev)?\.app\//.test(command)) return 'Agent Office';
  if (!/^(node|bun|deno|python[\d.]*|ruby|java|php)$/i.test(name)) return name;
  const at = command.toLowerCase().indexOf(`${name.toLowerCase()} `), script = at < 0 ? '' : command.slice(at + name.length + 1).split(' ').find(w => w && !w.startsWith('-')) || '';
  return [name, path.basename(script)].filter(Boolean).join(' ');
};

// lsof prints one field to a line: p<pid>, c<name>, n<address>.
export function readLsof(text) {
  const out = new Map();
  let pid = 0, name = '';
  for (const l of text.split('\n')) {
    if (l[0] === 'p') pid = +l.slice(1);
    else if (l[0] === 'c') name = l.slice(1);
    else if (l[0] === 'n') {
      const m = l.match(/^n(.*):(\d+)$/), key = m && `${pid} ${m[2]}`;
      if (!m) continue;
      const row = out.get(key) || { pid, port: +m[2], name, open: false };
      row.open ||= !/^(127\.|\[::1\]|localhost)/.test(m[1]); // other computers can reach it too
      out.set(key, row);
    }
  }
  return [...out.values()];
}
// The ports of running containers, from `docker ps`, one JSON object to a line.
export const readDocker = text => text.split('\n').filter(Boolean).flatMap(l => {
  let c;
  try { c = JSON.parse(l); } catch { return []; }
  const folder = String(c.Labels || '').match(/(?:^|,)com\.docker\.compose\.project\.working_dir=([^,]+)/)?.[1] || '';
  return [...new Set([...String(c.Ports || '').matchAll(/:(\d+)->/g)].map(m => +m[1]))].map(port => ({ port, name: c.Names, image: c.Image, folder }));
});

const cwds = async pids => {
  const out = new Map();
  let pid = 0;
  if (pids.length) for (const l of (await run('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-p', pids.join(), '-Fpn']).catch(e => e.out || '')).split('\n')) if (l[0] === 'p') pid = +l.slice(1); else if (l[0] === 'n') out.set(pid, l.slice(1));
  return out;
};

// `shells`: [{ pid, title }], the terminals of the developer room. `mine`: this program's own process.
export async function listening({ shells = [], mine = process.pid } = {}) {
  // lsof leaves with an error when it could not look at everything, and still prints what it saw.
  const rows = readLsof(await run('/usr/sbin/lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-FpcLn']).catch(e => e.out || ''));
  const [all, folders] = await Promise.all([ps(), cwds([...new Set(rows.map(r => r.pid))])]), byPid = new Map(all.map(p => [p.pid, p]));
  const boxes = rows.some(r => /docker|orb|colima|podman/i.test(r.name)) && which('docker') ? readDocker(await run(which('docker'), ['ps', '--format', '{{json .}}'], { timeout: 5000 }).catch(() => '')) : [];
  const roots = new Map();
  const rootOf = f => { if (!roots.has(f)) roots.set(f, where(f).catch(() => null)); return roots.get(f); };
  return Promise.all(rows.map(async r => {
    const p = byPid.get(r.pid), command = p?.command || r.name, box = boxes.find(b => b.port === r.port), shell = shells.find(s => { for (let x = p, n = 0; x && n < 30; x = byPid.get(x.ppid), n++) if (x.pid === s.pid) return true; return false; });
    const folder = box ? box.folder : folders.get(r.pid) || '', at = folder && folder !== '/' ? await rootOf(folder) : null;
    return {
      pid: r.pid, port: r.port, open: r.open, startedAt: p?.startedAt || 0, command: clip(command, 300),
      name: box ? `${box.name} (${box.image})` : r.pid === mine ? 'Agent Office' : systemOf(command) || nameOf(r.name, command),
      root: at?.root || '', folder: at?.main || (folder === '/' ? '' : folder), project: at ? path.basename(at.main) : '',
      from: box ? 'Docker' : shell ? `Terminal ${shell.title}` : '',
      // Something of the user's own, rather than a part of macOS or an app that happens to listen.
      yours: !!(box || shell || (at && !isApp(r.name, command))),
      stop: r.pid === mine || box ? '' : 'yes', why: r.pid === mine ? 'This is Agent Office itself.' : box ? 'It runs in Docker. Stop the container there.' : '',
    };
  })).then(list => list.sort((a, b) => a.port - b.port || a.pid - b.pid));
}

// Asked again right before it is stopped: the number could belong to another program by now.
export async function stopPort({ pid, port, startedAt, force = false }, opts = {}) {
  const row = (await listening(opts)).find(r => r.pid === pid && r.port === port && r.startedAt === startedAt);
  if (!row) throw new Problem('It is not running any more. Look again.', 404);
  if (!row.stop) throw new Problem(row.why, 409);
  try { process.kill(pid, force === true ? 'SIGKILL' : 'SIGTERM'); } catch { throw new Problem('macOS did not let Agent Office stop it. Stop it where you started it.', 403); }
  for (let i = 0; i < 20; i++) {
    await new Promise(ok => setTimeout(ok, 150));
    try { process.kill(pid, 0); } catch { return { ok: true }; }
  }
  return { ok: true, still: true };
}
