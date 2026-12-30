import { el } from './dom.js';

const json = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} is missing.`);
  return r.json();
};
const image = (url) => new Promise((ok, no) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = () => no(new Error(`${url} is missing.`));
  img.src = url;
});

export const themeList = () => json('themes/index.json');

const cache = new Map();
export function loadTheme(id) {
  if (!cache.has(id)) cache.set(id, (async () => {
    const t = await json(`themes/${id}/theme.json`);
    const file = (name) => image(`themes/${id}/${name}`);
    // The character sheets are not loaded here: CSS fetches and decodes only the ones someone on screen is cut from.
    const [props, icons] = await Promise.all([file('props.png'), file(t.icons.image)]);
    return { ...t, iconImage: icons, propImage: props };
  })().catch((e) => { cache.delete(id); throw e; }));
  return cache.get(id);
}

const family = (font) => font.split(',')[0].trim().replace(/^['"]|['"]$/g, '');
export function loadFonts(t) {
  const names = [...new Set([family(t.fonts.head), family(t.fonts.body)])].filter((n) => !/^(ui-)?(monospace|sans-serif|serif|system-ui)$/.test(n));
  if (!names.length) return;
  const href = 'https://fonts.googleapis.com/css2?' + names.map((n) => 'family=' + encodeURIComponent(n).replace(/%20/g, '+')).join('&') + '&display=swap';
  if (![...document.head.querySelectorAll('link')].some((l) => l.href === href)) document.head.append(el('link', { rel: 'stylesheet', href }));
}

const stack = (font) => (font.includes(',') ? font : `'${family(font)}', monospace`);
// A step up from the theme's own size: pixel letters are small for their height.
export const rem = (t) => Math.round((parseFloat(t.fonts.bodySize) || 22) * 1.09);

// Puts a theme's colours and fonts on the page, or on one menu entry as a preview.
export function dress(node, t) {
  for (const [k, v] of Object.entries(t.css)) node.style.setProperty(k, v);
  node.style.setProperty('--head', stack(t.fonts.head));
  node.style.setProperty('--body', stack(t.fonts.body));
}
export function applyTheme(t) {
  loadFonts(t);
  dress(document.documentElement, t);
  document.documentElement.style.setProperty('--rem', rem(t) + 'px');
  document.documentElement.style.colorScheme = light(t.css['--bg']) > 0.4 ? 'light' : 'dark';
}

function light(hex) {
  const n = hex.replace('#', ''), full = n.length < 6 ? [...n].map((c) => c + c).join('') : n;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// The theme colour that reads best on `back`: signs sit on provider colours, which differ per theme.
export const inkOn = (back, t) => ['--ink', '--bg', '--panel', '--accentInk'].map((k) => t.css[k]).sort((a, b) => contrast(b, back) - contrast(a, back))[0];

// Whether the user wants to see this provider as its icon instead of a character. Per theme, in Settings.
export const asIcon = (t, settings, provider) => settings?.characters?.[t.id]?.[provider] === 'icon';

// Shows one worker in `node`, a .window or .face with a .sprite in it, cut from the sheet and animated by CSS. It gets the
// size of the character at `scale`; an icon stands in the same space, so that nothing around it moves.
export function paint(node, t, { provider, kind, look = 0, status, world = 'office', scale, flip = false, icon = false, mcp = false }) {
  const S = icon ? t.icons : t.workers, W = t.workers, [w, h] = S.cell, body = W[kind];
  // People on a sofa or at a table look the same in both worlds, so they are only in the tower's sheet.
  const view = kind === 'rest' || kind === 'meet' ? 'tower' : world, rows = icon ? S.rows : (view === 'office' && W.officeRows) || W.rows;
  const at = (p) => { if (icon) return rows.indexOf(p); let i = mcp ? rows.indexOf(`${p}.${kind}.mcp`) : -1; if (i < 0) i = rows.indexOf(`${p}.${kind}.${look % W.looks}`); return i < 0 ? rows.indexOf(`${p}.${kind}`) : i; };
  const row = Math.max(0, at(provider) < 0 ? at('other') : at(provider)), state = Math.max(0, S.states.indexOf(status));
  // Icons are whole or, on a sharp screen, half steps of the art size; employees get smaller ones, and at a table they float above it.
  const fine = devicePixelRatio >= 2 ? 2 : 1, k = icon ? Math.max(1, Math.floor(Math.min((body.w * scale) / w, (body.h * scale) / h, scale * (kind === 'helper' ? 1 : 1.5)) * fine) / fine) : scale, lift = kind === 'meet' ? t.props.table[3] * scale : 0;
  // Each provider has its own sheet, holding its rows in the order of the full list. A file name with # is one person.
  const owner = (r) => r.split('.')[0], file = W[`${view}Image`], mine = icon ? rows : file.includes('#') ? [rows[row]] : rows.filter((r) => owner(r) === owner(rows[row]));
  const image = icon ? t.iconImage.src : `themes/${t.id}/${file.replace('*', owner(rows[row])).replace('#', rows[row])}`;
  const sprite = node.firstChild, css = sprite.style, src = `url("${image}")`;
  if (css.backgroundImage !== src) css.backgroundImage = src;
  node.style.width = body.w * scale + 'px';
  node.style.height = body.h * scale + 'px';
  node.style.transform = flip && !icon ? 'scaleX(-1)' : '';
  css.width = w * k + 'px';
  css.height = h * k + 'px';
  css.left = (icon ? Math.floor((body.w * scale - w * k) / 2) : -body.x * k) + 'px';
  css.top = (icon ? body.h * scale - h * k - lift : -body.y * k) + 'px';
  css.backgroundSize = `${w * S.frames * S.states.length * k}px ${mine.length * h * k}px`;
  css.backgroundPositionY = -(icon ? row : mine.indexOf(rows[row])) * h * k + 'px';
  css.setProperty('--from', -state * S.frames * w * k + 'px');
  css.setProperty('--to', -(state + 1) * S.frames * w * k + 'px');
  css.setProperty('--frames', S.frames);
  css.setProperty('--time', S.frames / S.fps + 's');
}

// Draws a prop on a canvas. A finely drawn theme has `fine` pixels of its own to each of the page's; part of a prop is [x, y, w, h].
export function stamp(ctx, t, [x, y, w, h], ...at) { const f = t.fine ?? 1; ctx.drawImage(t.propImage, x * f, y * f, w * f, h * f, ...at); }

// One prop as its own little picture, for places outside the scene.
export function prop(node, t, name, scale) {
  const r = t.props[name];
  node.hidden = !r;
  if (!r || node.dataset.shown === t.id + name + scale) return node;
  const [, , w, h] = r, f = t.fine ?? 1;
  node.dataset.shown = t.id + name + scale;
  node.width = w * f; node.height = h * f;
  stamp(node.getContext('2d'), t, r, 0, 0, w * f, h * f);
  node.style.imageRendering = f > 1 ? 'auto' : '';
  node.style.width = w * scale + 'px'; node.style.height = h * scale + 'px';
  return node;
}
export const badge = (node, t, harness, scale = 2) => prop(node, t, t.props['badge.' + harness] ? 'badge.' + harness : 'badge.other', scale);
// Whose model it is, whatever program it runs in.
export const mark = (node, t, provider, scale = 2) => prop(node, t, t.props['mark.' + provider] ? 'mark.' + provider : 'mark.other', scale);
// An empty battery or a full stack of paper: why an agent could not go on. Hidden when `kind` is empty.
export const flag = (node, t, kind, scale = 2) => prop(node, t, `flag.${kind}`, scale);

// The sign with a model's level (mac/App/Plate.swift is its twin): an art unit to each pixel of the font in plate.json, in
// a finely drawn theme thin strokes between them. The first three letters when the word does not fit, nothing when those do not.
export function plate(node, t, font, provider, level, [ax, ay, aw, ah]) {
  const wide = (w) => 4 * w.length + 3;
  let word = [...level.toUpperCase()].filter((c) => font[c]).join('');
  if (wide(word) > aw) word = word.slice(0, 3);
  node.hidden = !word || wide(word) > aw;
  if (node.hidden) return null;
  const f = t.fine ?? 1, w = wide(word), h = Math.min(ah, 9), main = (t.provider[provider] ?? t.provider.other).main, key = [t.id, provider, word, h].join();
  if (node.dataset.shown !== key) {
    node.dataset.shown = key;
    node.width = w * f; node.height = h * f;
    const ctx = node.getContext('2d'), fill = (c, ...r) => { ctx.fillStyle = c; ctx.fillRect(...r); };
    fill(t.css['--line'], 0, 0, w * f, h * f);
    fill(main, 1, 1, w * f - 2, h * f - 2);
    const ink = inkOn(main, t), top = Math.floor((h - 5) / 2);
    [...word].forEach((ch, i) => {
      const on = (x, y) => font[ch][y]?.[x] === '#';
      for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
        if (!on(x, y)) continue;
        const px = (2 + 4 * i + x) * f, py = (top + y) * f;
        if (f === 1) { fill(ink, px, py, 1, 1); continue; }
        // To the right, down, and slanted only where no corner leads there.
        const to = [[0, 0], on(x + 1, y) && [1, 0], on(x, y + 1) && [0, 1], ...[1, -1].map((d) => on(x + d, y + 1) && !on(x + d, y) && !on(x, y + 1) && [d, 1])];
        for (const d of to) if (d) for (let k = 0; k <= f; k++) fill(ink, px + d[0] * k, py + d[1] * k, 2, 2);
      }
    });
    node.style.imageRendering = f > 1 ? 'auto' : '';
  }
  return { x: ax + Math.floor((aw - w) / 2), y: ay + Math.floor((ah - h) / 2), w, h };
}

// How many rows at the bottom of the roof are solid from side to side.
export function ledgeOf(t) {
  if (t.ledge) return t.ledge;
  const f = t.fine ?? 1, [w, h] = t.props.roof.slice(2).map((n) => n * f), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), ctx = c.getContext('2d');
  stamp(ctx, t, t.props.roof, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const solid = (row) => { for (let i = 0; i < w; i++) if (!data[(row * w + i) * 4 + 3]) return false; return true; };
  let n = 0;
  while (n < h && solid(h - 1 - n)) n++;
  return (t.ledge = Math.floor(n / f) || 1);
}

// The version of a prop for a time of day, or the only one there is.
export const phased = (t, name, phase) => (t.props[`${name}.${phase}`] ? `${name}.${phase}` : name);
