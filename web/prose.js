// Reads the text of agents: a little Markdown, and diffs. No DOM and no HTML anywhere, so nothing in it can ever run.

// -> [{ kind: text|head|code|list|quote|table|line, ... }]. Anything it does not know stays plain text.
export function blocks(text) {
  const out = [], lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  let list = null, para = null;
  const end = () => { list = para = null; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], fence = /^\s*(```+|~~~+)\s*([\w+#.-]*)/.exec(line);
    if (fence) {
      const code = [];
      while (++i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i]);
      out.push({ kind: 'code', lang: fence[2], text: code.join('\n') });
      end();
      continue;
    }
    const head = /^#{1,6}\s+(.*)/.exec(line), item = /^(\s*)([-*+]|\d+[.)])\s+(.*)/.exec(line);
    if (!line.trim()) { para = null; if (!/^\s*([-*+]|\d+[.)])\s|^\s{2,}\S/.test(lines[i + 1] ?? '')) list = null; } // a list goes on after a blank line
    else if (line.includes('|') && RULE.test(lines[i + 1] ?? '')) { // a table: its head, a line of dashes, its rows
      end();
      const sides = cells(lines[i + 1]).map((c) => (/^:-*:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : '')), table = { kind: 'table', head: cells(line), sides, rows: [] };
      for (i++; lines[i + 1]?.includes('|'); i++) table.rows.push(cells(lines[i + 1]));
      out.push(table);
    } else if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { end(); out.push({ kind: 'line' }); }
    else if (head) { end(); out.push({ kind: 'head', text: head[1] }); }
    else if (item) {
      para = null;
      const ordered = /\d/.test(item[2]);
      if (!list || (list.ordered !== ordered && item[1].length <= list.items[0].deep)) out.push((list = { kind: 'list', ordered, start: ordered ? parseInt(item[2], 10) : 1, items: [] }));
      list.items.push({ deep: item[1].length, mark: ordered && list.ordered ? '' : item[2], text: item[3] });
    } else if (list && /^\s/.test(line)) list.items.at(-1).text += '\n' + line.trim();
    else if (/^>\s?/.test(line)) { list = null; const t = line.replace(/^>\s?/, ''); if (para?.kind === 'quote') para.text += '\n' + t; else out.push((para = { kind: 'quote', text: t })); }
    else if (para?.kind === 'text') para.text += '\n' + line;
    else { list = null; out.push((para = { kind: 'text', text: line })); }
  }
  return out;
}

const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const cells = (line) => line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));

// A web address: with http(s), or plainly one without it.
const REST = '[^\\s<>()"\'`]*[^\\s<>()"\'`.,;:!?]';
const ADDRESS = `https?:\\/\\/${REST}|(?<![\\w.@/:-])(?:(?:localhost|127\\.0\\.0\\.1|\\[::1\\]):\\d{1,5}(?!\\w)|www\\.[\\w-]+(?:\\.[\\w-]+)+(?::\\d+)?)(?:[/?#](?:${REST})?)?`;
const WHOLE = new RegExp(`^(?:${ADDRESS})$`);
const href = (a) => (/^https?:/.test(a) ? a : `${a.startsWith('www.') ? 'https' : 'http'}://${a}`);
// Only the web addresses of a text that is shown as it is. -> [{ kind: text|link, text, href }]
export function links(text) {
  const out = [];
  let from = 0;
  for (const m of String(text).matchAll(new RegExp(ADDRESS, 'g'))) {
    if (m.index > from) out.push({ kind: 'text', text: text.slice(from, m.index) });
    out.push({ kind: 'link', text: m[0], href: href(m[0]) });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ kind: 'text', text: text.slice(from) });
  return out;
}

// "src/a.ts:12", "a.ts#L12-L20", "file:///a.ts" -> { kind: 'file', path, line } (line 0: none), or null where it is no path.
function file(target) {
  const at = /(?::(\d+)(?::\d+)?|#L(\d+)(?:-L?\d+)?)$/.exec(target);
  const path = target.slice(0, at?.index ?? target.length).replace(/^file:\/\//, '');
  if (/^(#|\/\/|[a-z][a-z0-9+.-]*:)/i.test(path) || !/\/|\.\w*[a-z]\w*$/i.test(path)) return null;
  return { kind: 'file', path, line: +(at?.[1] ?? at?.[2] ?? 0) };
}
const decoded = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
function code(text) {
  if (WHOLE.test(text)) return { kind: 'link', text, href: href(text) };
  const f = !/\s/.test(text) && file(text);
  return f && f.path.includes('/') && /\.\w*[a-z]\w*$/i.test(f.path) ? { ...f, text } : { kind: 'code', text };
}
function marked(all, label, target) {
  if (WHOLE.test(target)) return { kind: 'link', text: label, href: href(target) };
  const f = file(target);
  return f ? { ...f, path: decoded(f.path), text: label.replace(/^`(.*)`$/, '$1') } : { kind: 'text', text: all };
}

// `code`, **bold**, *slanted*, ~~struck out~~, links and files inside a line. -> [{ kind: text|code|bold|slanted|gone|link|file, text, href, path, line }]
export function inline(text) {
  const out = [], find = new RegExp(String.raw`\`([^\`\n]+)\`|\*\*((?:[^*\n]|\*(?!\*))+)\*\*|\[([^\]\n]+)\]\(((?:[^\s()]|\([^\s()]*\))+)\)|(` + ADDRESS + String.raw`)|(?<![\w*])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])|(?<!\w)_([^\s_](?:[^_\n]*[^\s_])?)_(?!\w)|~~([^~\n]+)~~`, 'g');
  let from = 0;
  for (const m of text.matchAll(find)) {
    if (m.index > from) out.push({ kind: 'text', text: text.slice(from, m.index) });
    out.push(m[1] ? code(m[1]) : m[2] ? { kind: 'bold', text: m[2] } : m[3] ? marked(m[0], m[3], m[4]) : m[5] ? { kind: 'link', text: m[5], href: href(m[5]) }
      : m[6] ?? m[7] ? { kind: 'slanted', text: m[6] ?? m[7] } : { kind: 'gone', text: m[8] });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ kind: 'text', text: text.slice(from) });
  return out;
}

// A git diff -> Map of path -> [{ kind: add|del|same|gap, old, now, text }]
export function diffs(text) {
  const files = new Map();
  let lines = null, path = '', a = 0, b = 0, inside = 0, kept = 0;
  const name = (s) => { const t = s.replace(/\t$/, ''); return (t.startsWith('"') ? unquote(t) : t).replace(/^[ab]\//, ''); };
  const all = String(text ?? '').split('\n');
  if (all.at(-1) === '') all.pop();
  for (const line of all) {
    if (inside > 0 || kept > 0) { // the header says how many lines follow, so a line such as "--- x" is never taken for a new file
      const c = line[0], rest = line.slice(1);
      if (c === '+') { lines.push({ kind: 'add', now: b++, text: rest }); kept--; }
      else if (c === '-') { lines.push({ kind: 'del', old: a++, text: rest }); inside--; }
      else if (c !== '\\') { lines.push({ kind: 'same', old: a++, now: b++, text: rest }); inside--; kept--; }
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)/.exec(line);
    if (line.startsWith('diff --git ')) lines = null;
    else if (line.startsWith('--- ')) path = name(line.slice(4));
    else if (line.startsWith('+++ ')) { const to = name(line.slice(4)); files.set(to === '/dev/null' ? path : to, (lines = [])); }
    else if (hunk && lines) {
      a = +hunk[1]; b = +hunk[3]; inside = +(hunk[2] ?? 1); kept = +(hunk[4] ?? 1);
      lines.push({ kind: 'gap', text: hunk[5].trim() });
    }
  }
  return files;
}
// git writes unusual names as "caf\303\251.txt"
const unquote = (s) => {
  const bytes = [];
  for (let i = 1; i < s.length - 1; i++) {
    if (s[i] !== '\\') bytes.push(...new TextEncoder().encode(s[i]));
    else if (/[0-7]/.test(s[i + 1])) { bytes.push(parseInt(s.slice(i + 1, i + 4), 8)); i += 3; }
    else bytes.push(({ n: 10, t: 9 })[s[++i]] ?? s.charCodeAt(i));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
};
