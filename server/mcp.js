// The user's own MCP servers, given to every agent started here on top of what its tool already has.
// They can hold keys, so they stay in a private file and the page only ever gets their names.
import path from 'node:path';
import { Problem, readJson, writePrivate } from './lib.js';

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const texts = v => v === undefined || (isMap(v) && Object.values(v).every(x => typeof x === 'string'));
function clean(name, s) {
  if (!/^[\w-]{1,40}$/.test(name) || name === 'office') throw new Problem(`"${String(name).slice(0, 40)}" cannot be used as a name. Use letters, numbers, - and _.`);
  if (typeof s?.command === 'string' && s.command.trim()) {
    if (!(s.args === undefined || (Array.isArray(s.args) && s.args.every(a => typeof a === 'string'))) || !texts(s.env)) throw new Problem(`${name}: "args" is a list of texts, and "env" holds texts by name.`);
    return { command: s.command, args: s.args || [], env: s.env || {} };
  }
  if (typeof s?.url === 'string' && /^https?:$/.test(URL.parse(s.url)?.protocol) && texts(s.headers)) return { type: 'http', url: s.url, headers: s.headers || {} };
  throw new Problem(`${name} needs a "command", or a "url" that starts with http.`);
}

export function createMcp(file) {
  let all = readJson(file, {});
  if (!isMap(all)) all = {};
  const save = next => { writePrivate(file, JSON.stringify(next, null, 2)); all = next; return { ok: true }; };
  return {
    all: () => all,
    list: () => Object.entries(all).map(([name, s]) => ({ name, what: s.url ? new URL(s.url).host : path.basename(s.command) })),
    add(text) {
      let got;
      try { got = JSON.parse(text); } catch { throw new Problem('That is not valid JSON. Paste it the way the server\'s own instructions show it.'); }
      got = isMap(got?.mcpServers) ? got.mcpServers : got;
      if (!isMap(got) || !Object.keys(got).length) throw new Problem('There is no server in that text.');
      return save({ ...all, ...Object.fromEntries(Object.entries(got).map(([name, s]) => [name, clean(name, s)])) });
    },
    remove(name) { const { [name]: gone, ...rest } = all; return save(rest); },
  };
}
