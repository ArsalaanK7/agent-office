import { $, el, setText, sync, when } from './dom.js';
import { titleOf, usedText } from './logic.js';

const at = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const resets = (t) => (t > Date.now() ? `resets ${(t - Date.now() < 6 * 864e5 ? at : day).format(t)}` : '');
const named = (s) => s && s[0].toUpperCase() + s.slice(1);

// How much of each plan is gone, and what each chat in the office has used.
export function createUsage(app) {
  const limit = () => el('div', { className: 'limit' }, el('p'), el('meter', { min: 0, max: 100, low: 70, high: 90, optimum: 0 }));
  function patchPlan(n, p) {
    setText(n.firstChild, [p.label, named(p.plan) && `${named(p.plan)} plan`].filter(Boolean).join(', '));
    sync(n.children[1], p.limits, (l) => l.label, limit, (row, l) => {
      const [text, bar] = row.children, say = [l.label, `${Math.round(l.used)}% used`, l.used >= 90 && 'nearly gone', resets(l.resets)].filter(Boolean).join(', ');
      setText(text, say);
      bar.value = l.used;
      bar.setAttribute('aria-label', `${p.label}: ${say}`);
    });
    setText(n.lastChild, `Read ${when(p.at).toLowerCase()}`);
  }
  function draw() {
    const { plans = [], agents } = app.state;
    sync($('plans'), plans, (p) => p.id, () => el('section', {}, el('h3'), el('div'), el('p', { className: 'hint' })), patchPlan);
    $('plans-none').hidden = plans.length > 0;
    const used = agents.filter((a) => a.used?.tokens).sort((a, b) => b.used.tokens - a.used.tokens);
    sync($('chats-used'), used, (a) => a.id, (a) => el('li', {}, el('button', { type: 'button', className: 'row', onclick: () => app.go(a.id) }, el('b'), el('span'))), (li, a) => {
      const [name, says] = li.firstChild.children;
      setText(name, titleOf(a));
      setText(says, `${a.label}, ${usedText(a.used)}`);
    });
    $('chats-none').hidden = used.length > 0;
  }
  return { draw };
}
