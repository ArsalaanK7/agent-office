// Finds words in what was said in every chat, and in what the open terminals show. It only reads, and asks no model.
import { open } from 'node:fs/promises';
import path from 'node:path';
import { after } from './history.js';
import { clip, pause, Problem } from './lib.js';
import { wordsOf } from './terminal.js';

const MOST = 30, TIME = 4000, PIECE = 1 << 20;

const has = (text, words) => { const low = text.toLowerCase(); return words.every(w => low.includes(w)); };
// Some of the text around the first of the words. `toWellFormed`: a cut can go through an emoji, and the window cannot read half of one.
export function around(text, words) {
  const at = Math.max(0, text.toLowerCase().indexOf(words[0]) - 60);
  return `${at ? '…' : ''}${clip(text.slice(at, at + 400), 220)}`.toWellFormed();
}

// How a word looks in the bytes of a chat file, read as latin1: JSON escapes quotes and the like, and some tools write what is not ASCII as \uXXXX.
export const raw = (word, flags = 'i') => new RegExp([...word].map(c => (/\w/.test(c) ? c : `(?:${[...new Set([c, c.toUpperCase()].flatMap(x => [
  Buffer.from(JSON.stringify(x).slice(1, -1)).toString('latin1'), x.replace(/[^]/g, u => `\\u${u.charCodeAt().toString(16).padStart(4, '0')}`)]))].map(RegExp.escape).join('|')})`)).join(''), flags);

// The first message of a chat file with every word in it. Only rows whose bytes hold the words are parsed, and each await lets the page have its turn.
async function saidIn(file, parse, words, stop) {
  const [first, ...others] = words.map((w, i) => raw(w, i ? 'i' : 'gi')), f = await open(file), buf = Buffer.allocUnsafe(PIECE);
  try {
    for (let rest = '', more = true; more && !stop();) {
      const { bytesRead } = await f.read(buf, 0, PIECE), piece = buf.toString('latin1', 0, bytesRead), end = piece.lastIndexOf('\n') + 1;
      more = bytesRead > 0;
      if (more && !end) { rest += piece; continue; }
      const text = rest + piece.slice(0, end);
      rest = piece.slice(end);
      first.lastIndex = 0;
      for (let m; (m = first.exec(text));) {
        const to = text.indexOf('\n', m.index), line = text.slice(text.lastIndexOf('\n', m.index) + 1, to < 0 ? undefined : to);
        first.lastIndex = to < 0 ? text.length : to;
        if (!others.every(r => r.test(line))) continue;
        let items = [];
        try { items = parse([JSON.parse(Buffer.from(line, 'latin1').toString())]); } catch { /* not a row */ }
        const hit = items.find(i => i.who !== 'tool' && has(i.text, words));
        if (hit) return hit;
      }
    }
  } finally { await f.close(); }
}

// -> { items, terminals, byName, stopped, back }. `chats`: { item, file, parse, log }, where `log` is what this app holds of a chat itself. By name first, then by what was said, newest first.
// `byName`: tools whose chats cannot be read from here.
// `stopped`: '' when everything was looked at, 'hits' when there may be more, 'time' when chats older than `back` were not read.
export async function search({ q = '' }, { chats, terminals }, signal, time = TIME) {
  if (q.length > 200) throw new Problem('That is too long to search for. Use fewer words.');
  // The longest word is the rarest, so it leads.
  const words = [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].sort((a, b) => b.length - a.length), out = { items: [], terminals: [], byName: [], stopped: '', back: 0 };
  if (q.trim().length < 2) return out;
  for (const { seen, ...t } of terminals) {
    await pause();
    const line = wordsOf(seen).split('\n').findLast(l => has(l, words));
    if (line || has(`${t.title}\n${path.basename(t.folder)}`, words)) out.terminals.push({ ...t, text: line ? around(line, words) : '' });
  }
  const sorted = chats.toSorted((a, b) => after(a.item, b.item)), named = new Set(sorted.filter(c => has(`${c.item.name}\n${c.item.project}`, words)));
  out.byName = [...new Set(chats.filter(c => !c.log && !c.parse).map(c => c.item.harness))];
  out.items = [...named].slice(0, MOST).map(c => c.item);
  if (named.size > MOST) out.stopped = 'hits';
  const end = Date.now() + time, late = () => signal?.aborted || Date.now() > end;
  let said = 0;
  for (const { item, file, parse, log = [] } of sorted.filter(c => !named.has(c))) {
    if (said === MOST) { out.stopped = 'hits'; break; }
    const hit = file && parse ? await saidIn(file, parse, words, late).catch(() => null) : log.find(i => i.who !== 'tool' && has(i.text, words));
    if (hit) { said++; out.items.push({ ...item, who: hit.who, text: around(hit.text, words) }); }
    if (late()) { Object.assign(out, { stopped: 'time', back: item.updatedAt }); break; }
  }
  return out;
}
