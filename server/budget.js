// The user's own warnings and stops for each plan, and how much of a plan went today. No tool reports the latter,
// so it is added up from one reading to the next.
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }), count = n => compact.format(n);

const dayOf = now => new Date(now).toDateString();
const short = label => /^\d+ ?h/i.test(label); // a window of hours comes and goes many times a day

// shortcut: what was used between yesterday's last reading and today's first is counted for neither day.
export function track(rec, limits, now = Date.now()) {
  const same = rec?.date === dayOf(now);
  return { date: dayOf(now), windows: Object.fromEntries(limits.map(l => {
    const w = rec?.windows?.[l.label];
    const more = same && w ? (l.used < w.last ? l.used : l.used - w.last) : 0; // less than before: it reset in between
    return [l.label, { today: (same && w?.today || 0) + more, last: l.used }];
  })) };
}
// The share of the plan's longer limits used since midnight; of the short ones where it has no other.
export function todayOf(rec, now = Date.now()) {
  if (rec?.date !== dayOf(now)) return 0;
  const all = Object.entries(rec.windows), long = all.filter(([label]) => !short(label));
  return Math.max(0, ...(long.length ? long : all).map(([, w]) => w.today));
}

// What to tell the user about one plan. `set`: { day, dayStop, cycle, cycleStop }, where 0 or nothing is off.
// A plan without limits counts tokens, and only its days.
export function warningsOf({ id, label, limits, spent }, set = {}, today = 0, now = Date.now()) {
  const out = [], tokens = !limits.length, at = n => (tokens ? count(n) : `${n}%`);
  const stopped = 'Agent Office starts and sends nothing more on this plan until';
  const check = (scope, used, warn, stop, what, until) => {
    if (stop && used >= stop) out.push({ id: `${id}:${scope}:stop`, level: 'stop', text: `${what} Your stop is at ${at(stop)}: ${stopped} ${until}, or you raise it.` });
    else if (warn && used >= warn) out.push({ id: `${id}:${scope}:warn`, level: 'warn', text: `${what} Your warning is at ${at(warn)}.` });
  };
  const day = tokens ? spent ?? 0 : today;
  check(`day:${dayOf(now)}`, day, set.day, set.dayStop, tokens ? `${label}: ${count(day)} tokens used today.` : `${label}: ${Math.round(day)}% of your plan used today.`, 'tomorrow');
  for (const l of limits) {
    if (l.resets && l.resets <= now) continue; // read before it reset
    check(`${l.label}:${Math.round(l.resets / 36e5)}`, l.used, set.cycle, set.cycleStop, `${label}: ${Math.round(l.used)}% of the limit "${l.label}" is used.`, 'it resets');
  }
  return out;
}
