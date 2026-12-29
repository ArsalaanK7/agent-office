import { $, button, choices, el, modal, remember, setText, sync, when } from './dom.js';
import { asks, isBusy, plural, routeId, modelEntries, titleOf } from './logic.js';
import { createModelPicker, createPicker } from './picker.js';
import { framed, prose } from './talk.js';

export const isGoing = (r) => ['reviewing', 'fixing', 'paused'].includes(r.status);
// One review per round, and a fix between two rounds.
export const mostTurns = (rounds) => 2 * rounds - 1;
// What a review says without the fixed last line that the server reads.
export const clean = (text) => String(text ?? '').replace(/\n*^\s*REVIEW: (CLEAN|CHANGES)\s*$/m, '').trim();
const SAY = {
  reviewing: (r, dev, by) => `${by} is reviewing.`, fixing: (r, dev) => `${dev} is fixing what the review found.`, paused: (r) => r.why || 'It waits for an answer from you.',
  clean: () => 'Nothing left to fix.', stopped: (r) => r.why || 'It was stopped.', finished: (r) => (r.why ? r.why : r.rounds === 1 ? 'The review is ready.' : 'All rounds are done.'),
};

export function createReviews(app) {
  const start = modal('review'), rounds = modal('rounds'), { talk } = app;
  const known = () => app.state.reviews ?? [], byId = (id) => known().find((r) => r.id === id);
  const nameOf = (id, none) => { const a = app.agent(id); return a ? titleOf(a) : none; };
  const names = (r) => { const by = app.agent(r.reviewerId); return [nameOf(r.developerId, 'The developer'), !by ? 'The reviewer' : by.role === 'Reviewer' ? by.modelLabel || by.label : titleOf(by)]; }; // a reviewer made for this is named after the work already
  const say = (r) => SAY[r.status]?.(r, ...names(r)) ?? r.status;
  // Reviews whose result the user has sent on or put away.
  let done = [];
  try { done = JSON.parse(remember('reviews')) ?? []; } catch { /* a fresh start */ }
  const putAway = (id) => { done = [...done, id].slice(-200); remember('reviews', JSON.stringify(done)); app.render(); };

  // ---- starting one
  const last = (() => { try { return JSON.parse(remember('review')) ?? {}; } catch { return {}; } })();
  let who = null, by = null, kind = 'new', route = null, skill = '', count = 1, skills = [], sending = false;
  const free = (a) => !a.parentId && a.git && a.folder && !known().some((r) => isGoing(r) && [r.developerId, r.reviewerId].includes(a.id));
  const people = (list) => list.map((a) => ({ id: a.id, label: titleOf(a), quiet: `${a.label}${a.git ? `, on ${a.git.branch}` : ''}`, group: a.project }));
  const here = () => app.state.agents.filter((a) => free(a) && a.role !== 'Reviewer').sort((x, y) => (x.project < y.project ? -1 : x.project > y.project ? 1 : 0));
  const others = () => app.state.agents.filter((a) => a.id !== who && free(a) && a.folder === app.agent(who)?.folder && a.can?.send && !isBusy(a) && !asks(a)); // the server only takes one with nothing to do
  const whoPick = createPicker({ name: 'Who is reviewed', search: 'Search agents', items: () => people(here()), pick: (x) => { who = x.id; by = null; if (!others().length) kind = 'new'; load(); draw(); } });
  const byPick = createPicker({ name: 'Who reviews', search: 'Search agents', items: () => people(others()), pick: (x) => { by = x.id; draw(); } });
  const kindRow = choices('Who reviews', [], (k) => { kind = k; if (k === 'here') by ??= others()[0]?.id ?? null; draw(); });
  const model = createModelPicker(app, { name: 'Model for the review', recent: true, pick: (e) => { route = e; draw(); } });
  const first = (s) => (/review/i.test(s.name) ? 0 : 1);
  const how = createPicker({ name: 'How to review', search: 'Search skills', pick: (x) => { skill = x.id; draw(); },
    items: () => [{ id: '', label: 'Built-in review', quiet: 'Real problems with file and line', group: '' }, ...[...skills].sort((a, b) => first(a) - first(b) || (a.name < b.name ? -1 : 1)).map((s) => ({ id: s.id, label: s.name, quiet: s.description, group: first(s) ? 'Other skills' : 'Review skills' }))] });
  const countRow = choices('Rounds', [1, 2, 3, 4, 5].map((n) => ({ id: n, label: String(n) })), (n) => { count = n; draw(); });
  $('review-who').append(whoPick.node); $('review-kind').append(kindRow.node); $('review-by').append(model.node, byPick.node); $('review-how').append(how.node); $('review-rounds').append(countRow.node);
  const tell = (text, bad = false) => { setText($('review-status'), text); $('review-status').className = bad ? 'failed' : 'hint'; };

  async function load() { // which skills there are depends on the project
    const dir = app.agent(who)?.folder;
    try { skills = (await app.api.call('GET', '/skills' + (dir ? `?folder=${encodeURIComponent(dir)}` : ''))).items; } catch { skills = []; }
    if (skill && !skills.some((s) => s.id === skill)) skill = '';
    if (start.open) draw();
  }
  function open(id) {
    const all = here();
    who = all.some((a) => a.id === id) ? id : all.length === 1 ? all[0].id : null;
    by = null; count = 1; kind = 'new'; sending = false; skill = app.state.settings.review?.skill ?? ''; // the server remembers the last one
    const entries = modelEntries(app.state, app.order, { using: [last.route, ...Object.values(app.routes())].filter(Boolean) }), wanted = [last.route, app.routes()[app.agent(who)?.provider ?? app.state.settings.provider]];
    route = wanted.filter(Boolean).map((r) => entries.find((e) => e.id === routeId(r))).find(Boolean) ?? null;
    tell('');
    load();
    draw();
    start.showModal();
    (who ? $('review-start') : whoPick.button).focus();
  }
  function draw() {
    const a = app.agent(who), able = others(), harness = kind === 'new' ? route?.harness : app.agent(by)?.harness, s = skills.find((x) => x.id === skill);
    whoPick.show(a && people([a])[0], here().length ? 'Pick an agent' : 'No agent works in a git folder right now');
    whoPick.button.disabled = !here().length;
    kindRow.draw(kind, [{ id: 'new', label: 'A new agent' }, { id: 'here', label: 'Someone who is here', off: a && able.length ? '' : a ? `Nobody else in ${a.project} is free.` : 'Pick who is reviewed first.' }]);
    setText($('review-alone'), a && !able.length ? `Nobody else in ${a.project} is free right now, so a new agent reviews.` : '');
    model.node.hidden = kind !== 'new'; byPick.node.hidden = kind === 'new';
    model.draw(route, 'Choose a model');
    byPick.show(app.agent(by) && people([app.agent(by)])[0], 'Pick an agent');
    how.show(s ? { id: s.id, label: s.name, quiet: s.description } : { id: '', label: 'Built-in review', quiet: 'Real problems with file and line' }, '');
    setText($('review-skill'), s && harness && !s.harnesses.includes(harness) ? `${app.harness(harness)?.label ?? 'It'} does not have this skill, so its text goes into the review prompt.` : '');
    setText($('review-asked'), harness && !(kind === 'new' ? app.harness(harness) : app.agent(by)?.can)?.readOnly ? 'It is only asked to change nothing. Its tool cannot be stopped from doing it.' : '');
    countRow.draw(count);
    setText($('review-cost'), count === 1 ? 'One agent turn. Nothing is sent on by itself: you read the review first.' : `Up to ${mostTurns(count)} agent turns. It ends early when a review finds nothing.`);
  }
  $('review-form').onsubmit = async (e) => {
    e.preventDefault();
    if (sending) return;
    if (!app.agent(who)) { tell('Pick who is reviewed first.', true); return whoPick.button.focus(); }
    if (kind === 'new' ? !route : !by) { tell('Pick who reviews first.', true); return (kind === 'new' ? model : byPick).button.focus(); }
    sending = true;
    $('review-start').setAttribute('aria-disabled', 'true');
    tell('Starting');
    const picked = route && { provider: route.provider, harness: route.harness, account: route.account ?? '', model: route.model ?? '' };
    try {
      const { id } = await app.api.call('POST', '/reviews', { developerId: who, ...(kind === 'new' ? { new: picked } : { reviewerId: by }), ...(skill && { skill }), rounds: count });
      if (kind === 'new') { last.route = picked; remember('review', JSON.stringify(last)); }
      start.close();
      app.reviewWhenHere(id);
    } catch (err) { tell(err.message, true); }
    sending = false;
    $('review-start').removeAttribute('aria-disabled');
  };
  for (const b of [$('review-cancel'), $('review-close')]) b.onclick = () => start.close();

  // ---- the rounds so far
  let shown = null;
  const stop = $('rounds-stop'), send = $('rounds-send');
  function drawRounds() {
    const r = byId(shown);
    if (!r) return rounds.close();
    const [dev, by] = names(r), going = isGoing(r);
    setText($('rounds-title'), `Review of ${dev}`);
    setText($('rounds-now'), `${r.rounds > 1 || going ? `Round ${r.round} of ${r.rounds}. ` : ''}${say(r)}`);
    let n = 0;
    sync($('rounds-list'), r.steps.map((s, i) => ({ ...s, i, n: s.kind === 'review' ? ++n : n })), (s) => s.i, () => el('li', {}, el('header', {}, el('b'), el('time')), el('div', { className: 'prose' })), (li, s) => {
      li.className = s.kind;
      setText(li.firstChild.firstChild, s.kind === 'review' ? `Round ${s.n}, ${by} reviewed` : `Then ${dev} fixed`);
      setText(li.firstChild.lastChild, s.at ? when(s.at) : '');
      prose(li.lastChild, clean(s.text));
    });
    if (!r.steps.length) $('rounds-list').replaceChildren(el('li', { className: 'hint' }, 'The first review is not finished yet.'));
    stop.hidden = !going;
    send.hidden = !sendable(r);
    setText(send, `Send to ${dev}`);
    const waiting = [r.reviewerId, r.developerId].map(app.agent).find((a) => a && asks(a)), chat = $('rounds-chat');
    chat.hidden = !waiting; setText(chat, waiting ? `Answer ${titleOf(waiting)}` : '');
    chat.onclick = () => { rounds.close(); app.go(waiting.id); };
    chat.className = waiting ? 'go' : '';
  }
  stop.onclick = async () => {
    stop.setAttribute('aria-disabled', 'true');
    try { await app.api.call('POST', `/reviews/${encodeURIComponent(shown)}/stop`, {}); setText($('rounds-status'), ''); } catch (e) { setText($('rounds-status'), e.message); }
    stop.removeAttribute('aria-disabled');
  };
  send.onclick = () => { const r = byId(shown); rounds.close(); sendOn(r); };
  $('rounds-close').onclick = () => rounds.close();
  function show(id) {
    if (!byId(id)) return;
    shown = id;
    setText($('rounds-status'), '');
    $('rounds-list').replaceChildren();
    drawRounds();
    rounds.showModal();
    $('rounds-close').focus();
  }

  // ---- the result, with the agent that was reviewed
  const latest = (a) => known().filter((r) => r.developerId === a.id || (isGoing(r) && r.reviewerId === a.id)).at(-1);
  const sendable = (r) => !isGoing(r) && r.status !== 'clean' && r.steps.at(-1)?.kind === 'review' && !done.includes(r.id) && !!app.agent(r.developerId);
  async function sendOn(r) {
    const a = app.agent(r.developerId), text = `Please look at this review of your changes and fix what is right in it:\n\n${clean(r.steps.at(-1).text)}`;
    if (await talk.run(a.id, '', () => talk.post(a.id, 'message', { text, when: isBusy(a) && !a.can?.steer ? 'done' : 'now' }), `The review is with ${titleOf(a)}.`)) putAway(r.id);
  }
  function card(node, a) {
    const r = latest(a), going = r && isGoing(r), hide = !r || (!going && done.includes(r.id));
    node.hidden = hide;
    if (hide) { node.dataset.is = ''; return; }
    const ready = sendable(r), key = JSON.stringify([r, names(r), ready]);
    if (node.dataset.is === key) return;
    node.dataset.is = key;
    const text = el('div', { className: 'prose', tabIndex: 0 });
    if (ready) prose(text, clean(r.steps.at(-1).text));
    node.replaceChildren(framed(going ? `Review, round ${r.round} of ${r.rounds}` : 'Review', ready ? text : el('p', { className: 'text' }, say(r)),
      el('div', { className: 'main-row' }, ready && button(`Send to ${titleOf(a)}`, () => sendOn(r), 'go'), (going || r.steps.length > 1 || !ready) && button(r.steps.length ? 'Show the rounds' : 'Show it', () => show(r.id)), !going && button('Put away', () => putAway(r.id), 'quiet'))));
  }

  return {
    open, show, card, say, byId,
    can: (a) => free(a) && !a.gone && a.role !== 'Reviewer',
    any: () => here().length > 0,
    // What the Agents page lists: what is going on, and results nobody has looked after yet.
    list: () => known().filter((r) => isGoing(r) || !done.includes(r.id)),
    title: (r) => nameOf(r.developerId, 'Review'),
    update() { if (start.open) draw(); if (rounds.open) drawRounds(); },
  };
}
export const roundsOf = (r) => (isGoing(r) ? `Round ${r.round} of ${r.rounds}` : plural(r.steps.filter((s) => s.kind === 'review').length, 'round'));
