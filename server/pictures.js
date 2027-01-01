// The pictures an agent shows in its chat: files on this Mac, written as ![name](path) in its message. No model is asked anything here.
import os from 'node:os';
import path from 'node:path';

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
