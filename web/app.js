import { $, el, isMac, setText, remember } from './dom.js';
import { asks, assignLooks, isBusy, makeSeating, markRead, phaseAt, roll, titleOf, unread, waits } from './logic.js';
import { applyTheme, loadTheme } from './theme.js';
import { createWorld } from './world.js';
import { createTalk } from './talk.js';
import { createPopup } from './popup.js';
import { createChat } from './chat.js';
import { createDev } from './dev.js';
import { createReviews } from './review.js';
import { createPanel } from './panel.js';
import { createNewAgent } from './newagent.js';
import { createSettings, themeCards } from './settings.js';
import { drawPlans } from './usage.js';

const api = await import(new URLSearchParams(location.search).has('mock') ? './mock.js' : './api.js');
const arrange = makeSeating();
let byId = new Map(), notice = 'Looking for agents.', latest = null, expectedHere = null, expectedReview = null, read = '', readShares = '', opens = 0; // opens: how often a pop-up was asked for
const expected = new Map(); // agent id -> until when: tasks on their way to someone who was resting
let looks = {};
try { looks = JSON.parse(remember('looks')) ?? {}; } catch { /* a fresh start */ }
let replies = {};
try { replies = JSON.parse(remember('replies')) ?? {}; } catch { /* a fresh start */ }

const app = {
  api, state: null, seats: null, theme: null, selected: null, order: [],
  world: remember('world') === 'tower' ? 'tower' : 'office',
  time: remember('time') || 'auto',
  get phase() { return app.time === 'auto' ? phaseAt(new Date().getHours()) : app.time; },
  look: (id) => looks[id] ?? 0,
  unread: (a) => unread(replies, a),
  routes: () => Object.fromEntries(app.state.providers.map((p) => [p.id, { provider: p.id, ...p.route }])),
  agent: (id) => byId.get(id),
  harness: (id) => app.state.harnesses.find((h) => h.id === id),
  review: (id) => app.state.reviews?.find((r) => r.id === id),
  // How an agent runs is only news when more than one way is in use.
  get mixed() { return new Set(app.state.agents.map((a) => a.via)).size > 1; },
  provider: (id) => app.state.providers.find((p) => p.id === id),
  toggle: (id) => (app.selected === id ? app.close() : app.open(id)),
  open(id) {
    opens++;
    app.selected = id;
    render();
    app.popup.open(id);
  },
  // From a list or a button, where the worker may be out of sight. While a chat is open, that is where the next one opens.
  go(id, here = false) {
    app.panel.stepAside();
    app.dev.close();
    if (app.chat.isOpen) { if (!here) return app.chat.open(id); app.chat.close(); }
    app.worldView.node(id)?.scrollIntoView({ block: 'center' });
    app.open(id);
  },
  close(back = true) { // back: the keyboard goes on from the worker it belonged to
    const node = back && app.worldView.node(app.selected);
    app.selected = null;
    app.popup.close();
    render();
    if (node) node.focus({ preventScroll: true });
  },
  // Someone just started: open its pop-up as soon as it walks in.
  goWhenHere(id) {
    if (byId.has(id)) app.go(id); else expectedHere = id;
  },
  // A review just started: its table in the meeting room shows what happens.
  reviewWhenHere(id) { expectedReview = id; meet(); },
  // Shows an agent at work from the moment its task is sent, or takes that back.
  expect(id, on = true) {
    if (!on) expected.delete(id); else { expected.set(id, Date.now() + 20_000); setTimeout(ingest, 20_100); }
    ingest();
  },
  save: (part) => api.call('POST', '/settings', part),
  setWorld(world) {
    wander(world);
    app.settings.saved('look', () => app.save({ world }));
  },
  async setTheme(theme) {
    if (await wear(theme)) app.settings.saved('look', () => app.save({ theme }));
  },
  setTime(time) {
    follow(time);
    app.settings.saved('look', () => app.save({ time }));
  },
  connect: (h, on) => api.call('POST', `/connect/${encodeURIComponent(h.id)}`, { on }),
};

app.render = render;
app.worldView = createWorld(app);
app.talk = createTalk(app);
app.reviews = createReviews(app);
app.popup = createPopup(app);
app.chat = createChat(app);
app.dev = createDev(app);
app.panel = createPanel(app);
app.settings = createSettings(app);
app.newAgent = createNewAgent(app);

function render() {
  for (const b of document.querySelectorAll('[data-world]')) b.setAttribute('aria-pressed', String(b.dataset.world === app.world));
  const { state } = app, waiting = state?.agents.filter(waits).length ?? 0, empty = state && !state.agents.length, bar = $('notice');
  const news = state?.notice !== read && state?.notice; // something the server wants the user to know once
  const a = state?.agents.find((x) => x.shares?.length), crowd = a && [a.id, ...a.shares].sort().join(' '), crowded = crowd && crowd !== readShares;
  bar.hidden = !notice && !empty && !news && !crowded;
  bar.classList.toggle('lost', !!notice && !!state);
  if (notice) setText(bar, notice);
  else if (news) { if (bar.dataset.news !== news || !bar.firstElementChild) { bar.dataset.news = news; bar.replaceChildren(el('p', {}, news), el('button', { type: 'button', onclick: () => { read = news; bar.replaceChildren(); render(); } }, 'OK')); } }
  else if (crowded) {
    if (bar.dataset.crowd !== crowd || !bar.firstElementChild) {
      bar.dataset.crowd = crowd;
      bar.replaceChildren(el('p', {}, `${[a, ...a.shares.map((id) => app.agent(id)).filter(Boolean)].map(titleOf).join(' and ')} are working in the same copy of ${a.project}, so they can overwrite each other.`),
        el('button', { type: 'button', className: 'go', onclick: () => app.go(a.id) }, 'Show'), el('button', { type: 'button', onclick: () => { readShares = crowd; bar.replaceChildren(); render(); } }, 'OK'));
    }
  }
  else if (empty && !bar.querySelector('button')) {
    bar.replaceChildren(el('p', {}, 'Nobody is at work yet. Say what you need at the front desk, or open an agent in any tool and it walks in by itself.'), el('button', { type: 'button', className: 'go', onclick: () => app.newAgent.open() }, 'Start an agent'));
  }
  setText($('waiting'), waiting ? `${waiting} ${waiting === 1 ? 'needs' : 'need'} you` : 'All good');
  $('waiting').disabled = !waiting;
  document.title = (waiting ? `(${waiting}) ` : '') + 'Agent Office';
  if (!state || !app.theme) return;
  if (markRead(replies, state.agents, document.hidden ? null : app.selected)) {
    remember('replies', JSON.stringify(Object.fromEntries(Object.entries(replies).slice(-600))));
    queueMicrotask(ingest); // whoever was just read may now go and rest
  }
  app.worldView.render();
  app.popup.update();
  app.chat.update();
  app.dev.update();
  app.panel.update();
  drawPlans(app, $('plan-rings'));
  app.reviews.update();
  app.settings.update();
}

// Theme and world live in the server's settings. The browser keeps a copy only so the page opens in the right look.
function wander(world) {
  if (app.world === world) return;
  app.world = world;
  remember('world', world);
  render();
  app.worldView.node(app.selected)?.scrollIntoView({ block: 'nearest' });
}
function follow(time) {
  app.time = time;
  remember('time', time);
  render();
}
// The scene keeps up with the clock, also after the Mac wakes from sleep.
setInterval(render, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
for (const b of document.querySelectorAll('[data-world]')) b.onclick = () => app.setWorld(b.dataset.world);
$('new-agent').onclick = () => app.newAgent.open();
$('waiting').onclick = () => {
  const ids = roll(app.seats).filter((id) => waits(byId.get(id)));
  if (ids.length) app.go(ids[(ids.indexOf(app.selected) + 1) % ids.length]);
};
$('new-agent').title = `New agent (${isMac ? 'Command' : 'Control'}+N)`;
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'n' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
  e.preventDefault();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  app.newAgent.open();
}, true);
// A click elsewhere closes the pop-up, after it did what it does: it may have opened another one.
let away = null;
addEventListener('pointerdown', (e) => { away = e.button || !app.selected || e.target.closest?.('#popup, dialog, [popover]') || document.querySelector(':popover-open') ? null : [app.selected, opens]; }, true);
addEventListener('pointerup', () => { const was = away; away = null; if (was) setTimeout(() => { if (app.selected === was[0] && opens === was[1]) app.close(false); }); });
// Escape takes one step back: the panel on a small screen, then the pop-up, the chat, the maximised room.
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || document.querySelector(':popover-open, dialog[open]')) return;
  if (app.panel.isDrawer) { app.panel.hide(); $('panel-toggle').focus(); } else if (app.dev.isOpen) app.dev.close(); else if (app.chat.isOpen) app.chat.close(); else if (app.selected) app.close(); else if (app.worldView.big) app.worldView.back();
});

async function wear(id) {
  try {
    const t = await loadTheme(id);
    app.theme = t;
    applyTheme(t);
    remember('theme', id);
    render();
    for (const b of document.querySelectorAll('.theme')) b.setAttribute('aria-pressed', String(b.dataset.theme === id));
    return true;
  } catch { return false; }
}
$('themes').addEventListener('beforetoggle', (e) => { if (e.newState === 'open') themeCards(app, $('themes')); });

// ---- go
let seen = {};
function ingest() {
  if (!latest) return;
  const agents = latest.agents.map((a) => {
    // Nobody with an unread reply is shown in the break room.
    if (!expected.has(a.id)) return a.place === 'break' && !a.pinned && unread(replies, a) ? { ...a, place: 'desk' } : a;
    if (isBusy(a) || asks(a) || Date.now() > expected.get(a.id)) { expected.delete(a.id); return a; }
    return { ...a, status: 'working', place: a.place === 'break' ? 'desk' : a.place, starting: true };
  });
  app.state = { ...latest, agents };
  app.order = [...latest.providers].sort((a, b) => a.label.localeCompare(b.label)).map((p) => p.id);
  byId = new Map(agents.map((a) => [a.id, a]));
  app.seats = arrange(agents, app.order, latest.settings.groupBy, latest.settings.splitRooms);
  if (app.theme && assignLooks(looks, agents, app.theme.workers.looks || 8)) remember('looks', JSON.stringify(Object.fromEntries(Object.entries(looks).slice(-600))));
  render();
  meet();
  if (expectedHere && byId.has(expectedHere)) { const id = expectedHere; expectedHere = null; app.go(id); }
}
function meet() {
  if (!expectedReview || !app.review(expectedReview)) return;
  const n = app.worldView.sign(expectedReview);
  expectedReview = null;
  if (app.chat.isOpen || app.dev.isOpen || !n) return;
  app.close();
  n.scrollIntoView({ block: 'nearest' });
  n.focus({ preventScroll: true });
}
app.panel.frame();
render();
const dressed = wear(remember('theme') ?? 'original').then((ok) => ok || wear('original')).then((ok) => { ingest(); return ok; });
api.watch((state) => {
  const { settings } = state, before = seen, isFirst = !latest;
  latest = state;
  notice = '';
  seen = { theme: settings.theme, world: settings.world, time: settings.time };
  ingest();
  // Only follow the server when its setting changed, so a click is never undone by a state that was already on its way.
  if (settings.world && settings.world !== before.world) wander(settings.world);
  if (settings.theme && settings.theme !== before.theme && settings.theme !== app.theme?.id) wear(settings.theme);
  if (settings.time && settings.time !== before.time) follow(settings.time);
  if (!isFirst) return;
  app.panel.ready();
  if (!settings.setupDone) dressed.then(app.settings.openSetup);
}, (why) => { notice = why; render(); });
if (!(await dressed)) { notice = 'The theme files could not be loaded. Reload the page to try again.'; render(); }
