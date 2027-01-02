// The local server: gives the Mac app the API and the terminal page, and keeps everyone else out.
import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { answered, BEAT, beat, line, reply } from './delegate-tool.js';
import { Problem } from './lib.js';

const WEB = path.join(import.meta.dirname, '../web');
const HEADERS = {
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'cache-control': 'no-store',
};
// The one page there is, for the terminals of the Mac app. What draws them sets styles from script.
const TERMINAL = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PAGE = { '/terminal.html': 'text/html', '/terminal.js': 'text/javascript', '/vendor/xterm.js': 'text/javascript', '/vendor/xterm.css': 'text/css' };
const same = (a, b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createApp({ office, token, hookToken }) {
  const watchers = new Set();
  let last = '', timer = null, sentAt = 0;
  function push() {
    timer = null;
    const now = JSON.stringify(office().state());
    if (now === last) return;
    last = now;
    sentAt = Date.now();
    for (const res of watchers) res.write(`event: state\ndata: ${now}\n\n`);
  }
  const changed = () => { if (watchers.size) timer ||= setTimeout(push, Math.max(0, 250 - (Date.now() - sentAt))); };
  const heartbeat = setInterval(() => { for (const res of watchers) res.write(': still here\n\n'); }, 25_000);

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { ...HEADERS, 'content-type': 'application/json', ...headers });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };

  async function body(req) {
    const parts = [];
    let size = 0;
    for await (const d of req) {
      if ((size += d.length) > 4 << 20) throw new Problem('That is too much at once. Make it shorter.', 413);
      parts.push(d);
    }
    try {
      const v = JSON.parse(Buffer.concat(parts).toString() || '{}');
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch { /* below */ }
    throw new Problem('That request was not understood. Quit Agent Office and open it again.');
  }

  async function api(req, res, [what, id, verb, more], query) {
    const o = office(), get = req.method === 'GET';
    if (get && what === 'state') return send(res, 200, o.state());
    if (get && what === 'events') {
      res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream' });
      res.write(`event: state\ndata: ${JSON.stringify(o.state())}\n\n`);
      watchers.add(res);
      return res.on('close', () => watchers.delete(res));
    }
    if (get && what === 'history') return send(res, 200, await o.history(Object.fromEntries(query)));
    if (get && what === 'search') {
      const closed = new AbortController(); // the next letter typed ends this search
      res.on('close', () => closed.abort());
      const found = await o.search(Object.fromEntries(query), closed.signal);
      return res.destroyed ? undefined : send(res, 200, found);
    }
    if (get && what === 'windows') return send(res, 200, await o.windows(Object.fromEntries(query)));
    if (get && what === 'later' && id) return send(res, 200, o.later.get(id));
    if (get && what === 'skills') return send(res, 200, o.skills(query.get('folder') || ''));
    if (get && what === 'agents' && verb === 'log') return send(res, 200, await o.log(id, query.get('before') || ''));
    if (get && what === 'agents' && verb === 'asked') return send(res, 200, await o.asked(id));
    if (get && what === 'agents' && verb === 'changes') return send(res, 200, await o.changes(id));
    if (get && what === 'agents' && verb === 'pr') return send(res, 200, await o.pr(id));
    // The developer room. `at` is a folder, or where an agent works.
    if (get && what === 'terminals' && id === 'events') {
      res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream' });
      return o.terminals.watch(res);
    }
    if (get && what === 'terminals') return send(res, 200, { items: o.terminals.list() });
    if (get && what === 'dev') return send(res, 200, await (id ? o.devGet(id, Object.fromEntries(query)) : o.lookAt(Object.fromEntries(query))));
    if (!get) {
      const b = await body(req);
      if (what === 'terminals' && !id) return send(res, 200, await o.openTerminal(b));
      if (what === 'terminals' && ['input', 'size', 'close'].includes(verb)) return send(res, 200, await o.terminals[verb](id, b));
      if (what === 'dev' && id === 'open') return send(res, 200, await o.openApp(b));
      if (what === 'dev' && id === 'cli') return send(res, 200, await o.openCli());
      if (what === 'dev' && id === 'openfile') return send(res, 200, await o.openFile(b));
      if (what === 'dev' && id) return send(res, 200, await o.devAct(id, b));
      if (what === 'agents' && !id) return send(res, 200, await o.start(b));
      if (what === 'agents' && verb === 'pr') return send(res, 200, await (more === 'fill' ? o.fillPr(id, b) : o.createPr(id, b)));
      if (what === 'agents' && ['message', 'answer', 'open', 'stop', 'remove', 'commit', 'permission', 'effort', 'rest', 'pin'].includes(verb)) return send(res, 200, await o[verb](id, b));
      if (what === 'agents' && verb === 'name') return send(res, 200, o.rename(id, b));
      if (what === 'history' && verb === 'activate') return send(res, 200, await o.activate(id));
      if (what === 'later' && !id) return send(res, 200, o.later.add(b));
      if (what === 'later' && verb === 'edit') return send(res, 200, o.later.edit(id, b));
      if (what === 'later' && ['remove', 'now'].includes(verb)) return send(res, 200, await o.later[verb](id));
      if (what === 'reviews') return send(res, 200, await (id ? o.stopReview(id) : o.review(b)));
      if (what === 'routes' && id) return send(res, 200, o.setRoute(id, b));
      if (what === 'mcp') return send(res, 200, o.changeMcp(b));
      if (what === 'settings') return send(res, 200, o.changeSettings(b));
      if (what === 'connect' && id) return send(res, 200, await o.connect(id, b.on));
      if (what === 'refresh') return send(res, 200, await o.refresh());
    }
    throw new Problem('There is nothing here.', 404);
  }

  // Claude Code sessions report here through hook.js. A page in a browser never can: it would send an Origin.
  async function hook(req, res) {
    if (req.headers.origin || !same(req.headers.authorization, `Bearer ${hookToken}`)) throw new Problem('Not allowed.', 403);
    const input = await body(req), closed = new AbortController();
    res.on('close', () => closed.abort());
    const answer = await office().hook(input, closed.signal);
    if (!res.destroyed) send(res, 200, answer || {});
  }

  // An agent's office tools come with that agent's own secret. No browser can: it would send an Origin.
  function secretOf(req) {
    const secret = req.headers.authorization?.match(/^Bearer ([\w-]+)$/)?.[1];
    if (req.headers.origin || !secret) throw new Problem('Not allowed.', 403);
    return secret;
  }
  const NO_HELPER = 'The helper could not start. Do this part yourself.', NO_CHAT = 'That chat could not be read.';
  const unable = (e, failed) => { if (!(e instanceof Problem)) console.error(e); return e instanceof Problem ? e.message : failed; };

  // The tool itself, as an MCP server at an address, so that no agent needs a program of its own for it.
  const calls = new Map(); // secret and request id -> what cancels that call
  async function mcp(req, res) {
    const secret = secretOf(req), models = office().offered(secret);
    if (req.method !== 'POST') { res.writeHead(405, { ...HEADERS, allow: 'POST' }); return res.end(); } // it never speaks first
    const m = await body(req), key = id => `${secret} ${JSON.stringify(id)}`;
    if (m.method === 'notifications/cancelled') calls.get(key(m.params?.requestId))?.abort();
    if (m.method !== 'tools/call' || m.id === undefined) {
      const r = reply(m, models);
      return r ? send(res, 200, line(r)) : send(res, 202, '');
    }
    const stop = new AbortController(), token = m.params?._meta?.progressToken, tell = x => { if (!res.destroyed) res.write(`event: message\ndata: ${line(x)}\n\n`); };
    const looking = m.params?.name === 'agents';
    let n = 0;
    res.on('close', () => stop.abort()); // the agent is gone
    res.writeHead(200, { ...HEADERS, 'content-type': 'text/event-stream' });
    res.flushHeaders();
    calls.set(key(m.id), stop);
    const pulse = setInterval(() => { if (token !== undefined) tell(beat(token, ++n)); else if (!res.destroyed) res.write(': still here\n\n'); }, BEAT);
    try {
      tell(answered(m.id, (await office()[looking ? 'lookUp' : 'delegate'](secret, m.params?.arguments || {}, stop.signal)).answer));
    } catch (e) { tell(answered(m.id, unable(e, looking ? NO_CHAT : NO_HELPER), true)); } finally { clearInterval(pulse); calls.delete(key(m.id)); }
    res.end();
  }

  // The same for the program that stands in where a tool takes no address: delegate-mcp.js.
  async function tool(req, res, run, failed) {
    const secret = secretOf(req);
    const input = await body(req), closed = new AbortController();
    res.on('close', () => closed.abort());
    try {
      const answer = await run(secret, input, closed.signal);
      if (!res.destroyed) send(res, 200, answer);
    } catch (e) {
      const error = unable(e, failed);
      if (!res.destroyed) send(res, e.status || 500, { error });
    }
  }

  function page(res, { pathname }) {
    if (!Object.hasOwn(PAGE, pathname)) throw new Problem('There is nothing here.', 404);
    send(res, 200, fs.readFileSync(path.join(WEB, pathname)), { 'content-type': `${PAGE[pathname]}; charset=utf-8`, 'content-security-policy': TERMINAL });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const { port } = server.address(), host = req.headers.host;
      // Another website could point its own name at this computer; only our own two names are let in.
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) throw new Problem('Not allowed.', 403);
      const url = new URL(req.url, `http://${host}`);
      if (req.method === 'POST' && url.pathname === '/hook') return await hook(req, res);
      if (req.method === 'POST' && url.pathname === '/delegate') return await tool(req, res, office().delegate, NO_HELPER);
      if (req.method === 'POST' && url.pathname === '/agents') return await tool(req, res, office().lookUp, NO_CHAT);
      if (url.pathname === '/mcp') return await mcp(req, res);
      const cookie = req.headers.cookie?.match(/(?:^|;\s*)agent_office=([^;]*)/)?.[1];
      if (!same(cookie, token)) throw new Problem('Quit Agent Office and open it again.', 401);
      if (req.method === 'POST' ? req.headers.origin !== `http://${host}` : req.method !== 'GET') throw new Problem('Not allowed.', 403);
      if (url.pathname.startsWith('/api/')) await api(req, res, url.pathname.slice(5).split('/').map(decodeURIComponent), url.searchParams);
      else page(res, url);
    } catch (e) {
      if (res.headersSent) return res.end();
      if (!(e instanceof Problem) && !(e instanceof URIError)) console.error(e);
      send(res, e.status || (e instanceof URIError ? 400 : 500), { error: e instanceof Problem ? e.message : 'Something went wrong. Try again.' });
    }
  });
  server.on('close', () => { clearInterval(heartbeat); clearTimeout(timer); });
  return { server, changed };
}
