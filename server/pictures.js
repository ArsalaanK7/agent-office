// The pictures an agent shows in its chat: files on this Mac, written as ![name](path) in its message. No model is asked anything here.
import os from 'node:os';
import path from 'node:path';
import { atWork } from './place.js';

const PICTURE = /!\[([^\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))+)\)/g, KINDS = /\.(png|jpe?g|gif|webp|svg|heic)$/i;
const decoded = s => { try { return decodeURIComponent(s); } catch { return s; } };

// Never one from the web: fetching it would tell its server whatever the address holds.
export function picturesIn(text, folder) {
  const shown = String(text ?? '').replace(/(```|~~~)[\s\S]*?(\1|$)/g, '').replace(/`[^`\n]*`/g, '');
  return [...shown.matchAll(PICTURE)].flatMap(([, name, target]) => {
    const file = decoded(target.trim().replace(/\s+"[^"]*"$/, '').replace(/^<(.*)>$/, '$1').replace(/^file:\/\//, ''));
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(file) || !KINDS.test(file)) return [];
    return [{ name: name.trim(), path: file.startsWith('~/') ? path.join(os.homedir(), file.slice(2)) : path.resolve(folder || '/', file) }];
  });
}
export const withPictures = (items, folder) => items.map(i => {
  const pictures = i.who === 'agent' ? picturesIn(i.text, folder) : [];
  return pictures.length ? { ...i, pictures } : i;
});

// What each agent has shown since the user last wrote: { count, id }, where a new id means there is something new to see.
// null until its chat was read once, so that what was there before the app opened is no news.
export function createPictures(log, changed) {
  const seen = new Map(); // agent -> { key, at, value }
  // shortcut: ten pages at most, and a message sent while it worked counts as the start of its turn; raise it if longer turns lose pictures.
  async function read(a) {
    const found = [];
    let turn = '';
    for (let at = '', i = 0; i < 10 && !turn; i++) {
      const page = await log(a, at), from = page.items.findLastIndex(x => x.who === 'you');
      found.unshift(...page.items.slice(from + 1).filter(x => x.who === 'agent').flatMap(x => picturesIn(x.text, a.where)));
      if (from >= 0) turn = page.items[from].id;
      if (!page.before) break;
      at = page.before;
    }
    // The tool may write its last message down a moment after it is done. At work, `said` is the reply of the turn before.
    if (!atWork(a)) found.push(...picturesIn(a.said, a.where).filter(p => !found.some(f => f.path === p.path)));
    return { count: found.length, id: found.length ? `${turn} ${found.map(p => p.path).join('\n')}` : '' };
  }
  return a => {
    const old = seen.get(a.id), key = `${a.status} ${a.updatedAt}`;
    if (['working', 'thinking'].includes(a.status)) {
      if (!old?.value) seen.set(a.id, { key: '', at: 0, value: { count: 0, id: '' } });
      return seen.get(a.id).value;
    }
    // While it asks, nothing says that its chat was written down since: look again now and then.
    if (old?.key === key && !(atWork(a) && Date.now() - old.at > 3000)) return old.value;
    const now = { key, at: Date.now(), value: old?.value || null };
    seen.set(a.id, now);
    read(a).then(value => {
      if (seen.get(a.id) !== now || value.id === now.value?.id) return;
      now.value = value;
      changed();
    }, () => { now.key = ''; }); // asked again with the next state
    return now.value;
  };
}
