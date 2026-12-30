// What the state means, without any DOM: words, who sits where, and what the user can do to an agent.
const short = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
// "1.2M tokens, context 45% full" from whatever a tool can tell about one chat.
export function usedText(u) {
  if (!u?.tokens) return '';
  return [`${short.format(u.tokens)} tokens`,
    u.context && (u.window ? `context ${contextUsed(u)}% full` : `${short.format(u.context)} in context`),
    u.requests && `${u.requests} premium ${u.requests === 1 ? 'request' : 'requests'}`,
    u.cost && `$${u.cost.toFixed(2)}`].filter(Boolean).join(', ');
}

export const contextUsed = (u) => (u?.context && u.window ? Math.min(100, Math.round((u.context / u.window) * 100)) : null);
// What the context bar opens up to: how much is in the chat, how much still fits, and when the tool sums it up by itself.
export function contextLines(u) {
  if (!u?.context) return ['This tool does not say how full the chat is.'];
  return [`${short.format(u.context)} tokens in the chat now`,
    u.window ? `${short.format(Math.max(0, u.window - u.context))} left of ${short.format(u.window)}` : 'Its tool does not say how many fit.',
    u.compact ? `Auto-compacts at about ${short.format(u.compact)}${u.compact > u.context ? `, ${short.format(u.compact - u.context)} from now` : ', soon'}` : u.window ? 'Its tool does not say when it auto-compacts.' : ''].filter(Boolean);
}
export const count = (n) => short.format(n);
export const STATUS = { working: 'Working', thinking: 'Thinking', question: 'Has a question', input: 'Waiting for your input', alert: 'Needs your OK', done: 'Done', idle: 'Resting', error: 'Hit an error' };

// What a status is called for this agent: running out has a name of its own.
export const statusOf = (a) => ({ usage: 'Out of usage', context: 'Context is full' }[a.limit] ?? STATUS[a.status] ?? a.status);

export const asks = (a) => ['question', 'input', 'alert'].includes(a.status);
export const waits = (a) => asks(a) || a.status === 'error';
export const isBusy = (a) => a.status === 'working' || a.status === 'thinking';
// read: agent id -> the reply the user has seen, or null once the agent went back to work, so a same-worded one counts as new.
// Employees answer their manager, so nobody has to read them before they may leave.
export const unread = (read, a) => !a.parentId && !isBusy(a) && !!a.line && read[a.id] !== a.line;
// `open` is whoever the user is looking at. One first met already resting is old news. -> whether `read` changed
export function markRead(read, agents, open) {
  let changed = false;
  for (const a of agents) {
    const seen = isBusy(a) ? null : a.id === open || (!(a.id in read) && a.status === 'idle') ? a.line : undefined;
    if (seen === undefined || read[a.id] === seen) continue;
    read[a.id] = seen;
    changed = true;
  }
  return changed;
}
// What to call someone: the name of the chat, or for an employee its job.
export const titleOf = (a) => (a.parentId ? a.role : a.name) || a.name || a.label;
export const describe = (a) => [titleOf(a), a.label, a.project, statusOf(a).toLowerCase()].join(', ');
// "Gemini 3 Pro, from Gemini via Copilot CLI"
export const runs = (a) => [a.modelLabel, a.role !== 'Manager' && !a.parentId && a.role, `${a.from ? `from ${a.from} ` : ''}via ${a.via}`].filter(Boolean).join(', ').replace(/^f/, (c) => (a.modelLabel ? c : 'F'));
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

const hash = (text) => [...String(text)].reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)) >>> 0, 7) % 9973;

// Turns the list of agents into who sits together, by the places the server gave them. Every person, folder and table keeps
// its position in the order for as long as it is there, whatever order the data arrives in; newcomers go to the end.
// rooms = [{ id, provider, name, folders: [{ id, provider, name, teams: [{ id, boss: is the manager at its desk, helpers, hot, load, look }] }] }]
// A room is a provider with a box per folder or, with groupBy 'folder', a project (provider null) with a box per provider (name '')
// or, with split false, one box for all of them (provider null when they differ).
// meetings = [{ id, people, hot }], rest = [{ id, name, people }]; hot = who in the team needs the user, load = how many are busy
export function makeSeating() {
  const since = new Map();
  let next = 0;
  return (agents, providers, groupBy, split = true) => {
    const byId = new Map(agents.map((a) => [a.id, a])), here = new Set();
    const seat = (key) => { here.add(key); if (!since.has(key)) since.set(key, next++); return since.get(key); };
    const root = (a) => {
      for (let i = 0; i < 9 && byId.has(a.parentId); i++) a = byId.get(a.parentId);
      return a;
    };
    const into = (map, id, make) => { if (!map.has(id)) map.set(id, { id, n: seat(make.key), ...make }); return map.get(id); };
    const when = (a) => +new Date(a.startedAt ?? 0) || 0;
    const rooms = new Map(), tables = new Map(), sofas = new Map();
    for (const a of [...agents].sort((x, y) => when(x) - when(y) || (x.id < y.id ? -1 : 1))) {
      const boss = root(a), where = boss.folder ?? '';
      if (a.place === 'meeting') {
        const table = into(tables, a.table, { key: `table ${a.table}`, people: [], hot: [] });
        table.people.push({ id: a.id, n: seat(`at table ${a.id}`) - (boss === a ? 1e9 : 0) }); // managers sit first
        if (waits(a)) table.hot.push(a.id);
      }
      else if (a === boss && a.place === 'break') into(sofas, where, { key: `sofas ${where}`, name: a.project, people: [] }).people.push({ id: a.id, n: seat(`rest ${a.id}`) });
      else {
        const provider = providers.includes(boss.provider) ? boss.provider : 'other';
        const room = groupBy === 'folder' ? into(rooms, `folder:${where}`, { key: `room folder:${where}`, provider: null, name: (where && boss.project) || 'No folder', folders: new Map() })
          : into(rooms, provider, { key: `room ${provider}`, provider, name: '', folders: new Map() });
        const whose = room.name && !split ? 'all' : provider; // everybody of a project together, or a box per provider
        const folder = into(room.folders, `${whose} ${where}`, { key: `folder ${whose} ${where}`, provider, name: room.name ? '' : boss.project, teams: new Map() });
        if (folder.provider !== provider) folder.provider = null;
        const team = into(folder.teams, boss.id, { key: `team ${boss.id}`, boss: false, helpers: [], hot: [], load: 0, look: hash(boss.id) });
        if (a === boss) team.boss = true; else team.helpers.push({ id: a.id, n: seat(`helper ${a.id}`) });
        if (waits(a)) team.hot.push(a.id);
        if (isBusy(a)) team.load++;
      }
    }
    for (const key of since.keys()) if (!here.has(key)) since.delete(key);
    const inOrder = (list) => [...list].sort((a, b) => a.n - b.n).map(({ n, key, ...x }) => x), ids = (list) => inOrder(list).map((x) => x.id);
    const place = (x) => (x.provider ? [...providers, 'other'].indexOf(x.provider) : 0), byProvider = (list) => [...list].sort((a, b) => place(a) - place(b));
    return {
      rooms: byProvider(inOrder(rooms.values())).map((r) => ({ ...r, folders: (r.provider ? inOrder : (l) => byProvider(inOrder(l)))(r.folders.values()).map((f) => ({ ...f, teams: inOrder(f.teams.values()).map((t) => ({ ...t, helpers: ids(t.helpers) })) })) })),
      meetings: inOrder(tables.values()).map((t) => ({ ...t, people: ids(t.people) })),
      rest: inOrder(sofas.values()).map((f) => ({ ...f, people: ids(f.people) })),
    };
  };
}

export const teamsOf = ({ rooms }) => rooms.flatMap((r) => r.folders.flatMap((f) => f.teams));
// Everyone in the order they are seated.
export const roll = (seats) => [...teamsOf(seats).flatMap((t) => [...(t.boss ? [t.id] : []), ...t.helpers]), ...seats.meetings.flatMap((m) => m.people), ...seats.rest.flatMap((f) => f.people)];
// The same crew with only one room in it, for the maximised view. Null when that room is empty now.
export function only(seats, id) {
  const none = { rooms: [], meetings: [], rest: [] };
  if (id === 'break') return seats.rest.length ? { ...none, rest: seats.rest } : null;
  if (id === 'meeting') return seats.meetings.length ? { ...none, meetings: seats.meetings } : null;
  const rooms = seats.rooms.filter((r) => r.id === id);
  return rooms.length ? { ...none, rooms } : null;
}

const NONE = {};
// Turns `can` into what the pop-up shows. Nothing that would fail gets a button; `why` says what is missing.
// kind: answer | message | task | none. A button says who gets the text (`to`), when, and for a manager how it is put (`as`).
export function actions(a, parent) {
  if (a.starting) return { kind: 'none', why: '' }; // a task is on its way to it
  const can = a.can ?? NONE;
  const own = [];
  if (isBusy(a) || asks(a)) {
    if (can.steer) own.push({ text: 'Steer now', when: 'now', to: a.id });
    if (can.queue) own.push({ text: 'Send when done', when: 'done', to: a.id });
  }
  if (!own.length && can.send) own.push({ text: 'Send', when: 'now', to: a.id });
  // An employee can always be asked about through its manager, also when it takes no messages itself.
  const boss = parent?.can ?? NONE, active = parent && (isBusy(parent) || asks(parent)), when = active ? (boss.steer ? 'now' : boss.queue ? 'done' : '') : boss.send ? 'now' : '';
  const through = when ? [{ text: 'Ask its manager', when, to: parent.id, as: 'about' }, ...(own.length ? [] : [{ text: 'Pass on to it', when, to: parent.id, as: 'pass' }])] : [];
  const buttons = [...own, ...through], message = buttons.length ? { kind: 'message', label: isBusy(a) || parent ? 'Message' : 'Next message', buttons } : null;
  // While it waits, there is always a way to say something else than an answer.
  if (asks(a) && a.ask) return can.answer ? { kind: 'answer', buttons } : { ...(message || { kind: 'none' }), why: a.why || 'Answer this one in its own chat.' };
  // A manager with nothing to do gets a task. If it cannot take one, a new agent can do it instead.
  if (!parent && !isBusy(a) && !asks(a)) return { kind: 'task', to: a.id, can: !!can.send, why: can.send ? '' : a.why || 'It cannot take messages from here.' };
  return message ? { ...message, why: asks(a) ? a.why || 'It waits for something its tool did not pass on. Open its chat to see it.' : '' } : { kind: 'none', why: a.why || parent?.why || 'It cannot take messages from here.' };
}

// ---- models
export const optionId = (o) => `${o.harness}|${o.account ?? ''}`;
export const routeId = (r) => (r ? `${r.provider}|${optionId(r)}|${r.model ?? ''}` : '');
export const isReady = (p) => p.options.some((o) => o.ready);
const optionOf = (state, r) => state.providers.find((p) => p.id === r.provider)?.options.find((o) => optionId(o) === optionId(r));

// A model's file is the least memory it takes; a long chat takes more.
const onMac = (m, way) => (m.size ? `On this Mac, needs ${(m.size / 1e9).toFixed(1)} GB+ of RAM` : `On this Mac, via ${way}`);

// Everything the model picker can offer: one entry per model and way to run it, only what works on this Mac now.
// A route may leave the model to the tool; that is an entry too, as long as something uses it.
export function modelEntries(state, order, { only, using = [] } = {}) {
  const entries = [];
  for (const id of order) {
    const p = state.providers.find((x) => x.id === id);
    if (!p || (only && only !== id)) continue;
    for (const o of p.options.filter((x) => x.ready)) {
      const base = { provider: p.id, harness: o.harness, account: o.account ?? '', group: p.label, quiet: `via ${o.label}` };
      const plain = { ...base, model: '', label: `${o.label} auto` };
      // What the tool picks by itself could be a model that is switched off.
      if (!o.models.length || (!o.models.some((m) => m.off || m.id === 'auto') && using.some((r) => routeId(r) === routeId(plain)))) entries.push(plain);
      for (const m of o.models.filter((x) => !x.off)) entries.push({ ...base, model: m.id, label: m.id === 'auto' ? `${o.label} auto` : m.label, ...(m.local && { quiet: onMac(m, o.label) }) });
    }
  }
  return entries.map((e) => ({ ...e, id: routeId(e) }));
}
// What a saved choice is called, and why it does not work if it does not.
export function readRoute(state, r) {
  if (!r?.harness) return null;
  const p = state.providers.find((x) => x.id === r.provider), o = optionOf(state, r), m = o?.models.find((x) => x.id === r.model);
  return { label: m?.label ?? (r.model || `${o?.label ?? r.harness} auto`), quiet: m?.local ? onMac(m, o.label) : `via ${o?.label ?? r.harness}`, why: o?.ready ? '' : o?.why || 'It is not set up on this Mac any more.' };
}

// ---- time of day
export const PHASES = { dawn: 'Dawn', morning: 'Morning', afternoon: 'Afternoon', dusk: 'Dusk', evening: 'Evening', night: 'Night', latenight: 'Late night' };
export const phaseAt = (hour) => (hour >= 21 || hour < 1 ? 'night' : hour < 5 ? 'latenight' : hour < 7 ? 'dawn' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 19 ? 'dusk' : 'evening');

// ---- looks
// Gives every agent one of n looks and never takes it back. `saved` is remembered between visits. Nobody shares a look with
// someone of the same provider in the room, nor with anyone of that provider while there are looks left. After that the
// look worn least comes first, and then the one given out longest ago, so twins never sit next door.
export function assignLooks(saved, agents, n) {
  const byId = new Map(agents.map((a) => [a.id, a])), room = (a) => (byId.has(a.parentId) ? a.parentId : a.id);
  const when = (a) => +new Date(a.startedAt ?? 0) || 0;
  let added = false;
  for (const a of [...agents].sort((x, y) => when(x) - when(y) || (x.id < y.id ? -1 : 1))) {
    if (a.id in saved) continue;
    const given = Object.keys(saved), kin = agents.filter((b) => b.id in saved && b.provider === a.provider), first = hash(a.id) % n;
    const cost = (look) => {
      const worn = kin.filter((b) => saved[b.id] % n === look);
      return [worn.some((b) => room(b) === room(a)) ? 1 : 0, worn.length, Math.max(-1, ...worn.map((b) => given.indexOf(b.id)))];
    };
    const best = Array.from({ length: n }, (_, i) => (first + i) % n).map((look) => ({ look, cost: cost(look) }));
    saved[a.id] = best.reduce((x, y) => { const i = [0, 1, 2].find((k) => x.cost[k] !== y.cost[k]); return i !== undefined && y.cost[i] < x.cost[i] ? y : x; }).look;
    added = true;
  }
  return added;
}
