import { button, el, fill, grow, setText, sync } from './dom.js';
import { isBusy, plural, titleOf } from './logic.js';
import { diffs } from './prose.js';

const MARK = { add: '+', del: '-', same: ' ', gap: '' }, STATE = { added: 'New', deleted: 'Deleted', renamed: 'Renamed' };
const WHY = { large: 'This file is too large to show here.', binary: 'This is not a text file, so it is not shown here.', link: 'This is a link to another file.', 'not a file': 'This is a folder with its own repository, so it is not shown here.' };
const MANY = 500; // lines of one file shown before the user asks for the rest

// What an agent changed, file by file, and the way from there to a commit and a pull request.
export function createChanges(app, page) {
  const { talk } = app, kept = new Map(); // agent id -> everything the user typed or picked here, and what the server said last
  let a = null;

  const say = el('p', { className: 'text' }), note = el('p', { role: 'status' }), openAll = button('', () => { const s = mine(); s.open = !allOpen(s); s.opened.clear(); draw(a); }, 'quiet'), again = button('Look again', () => load(true), 'quiet');
  const files = el('ul', { className: 'files' }), review = el('div');
  const message = el('textarea', { id: 'commit-text', rows: 2, placeholder: 'What changed, in one line' }), fresh = el('input', { type: 'checkbox' }), branch = el('input', { type: 'text', 'aria-label': 'Name of the new branch', spellcheck: false, autocomplete: 'off' });
  const onMain = el('span'), commitTo = el('p', { className: 'hint' }), commit = button('Commit', doCommit, 'go'), commitNote = el('p', { role: 'status' });
  const branchRow = el('div', { className: 'field' }, el('label', { className: 'check' }, fresh, onMain), branch);
  const commitPart = el('section', {}, el('h3', {}, 'Commit'), el('label', { htmlFor: 'commit-text', className: 'sr' }, 'Commit message'), message, branchRow, commit, commitTo, commitNote);
  const prStart = button('Create a pull request', () => { mine().wants = true; draw(a); title.focus(); }), prWhy = el('p', { className: 'hint' }), prLink = el('a', { target: '_blank', rel: 'noreferrer' }), prPush = button('', () => doPull({ pushOnly: true }), 'go');
  const base = el('select', { id: 'pr-base' }), template = el('select', { id: 'pr-template' }), title = el('input', { id: 'pr-title', type: 'text' }), text = el('textarea', { id: 'pr-text', rows: 10, className: 'big' }), draft = el('input', { type: 'checkbox' });
  const ask = button('', doAsk), prSay = el('p', { className: 'hint' }), create = button('Push and open the pull request', () => doPull(), 'go'), prNote = el('p', { role: 'status' });
  const swap = el('div', { className: 'swap', role: 'group', 'aria-label': 'Replace what you wrote?' }, el('p', {}), el('div', { className: 'pair' }, button('Replace', () => { const s = mine(); put(s, s.offer); s.offer = null; draw(a); }), button('Keep mine', () => { mine().offer = null; draw(a); })));
  const pick = (id, label, node) => el('div', { className: 'field' }, el('label', { htmlFor: id }, label), node), templateRow = pick('pr-template', 'Template', template);
  const form = el('div', { className: 'form' }, pick('pr-base', 'Into', base), templateRow, pick('pr-title', 'Title', title), pick('pr-text', 'Description', text), swap, ask, el('label', { className: 'check' }, draft, el('span', {}, 'Open it as a draft')), create, prSay);
  const prPart = el('section', {}, el('h3', {}, 'Pull request'), prLink, prStart, prWhy, prPush, form, prNote);
  const reviewPart = el('section', {}, el('h3', {}, 'Review'), review, button('Start a review', () => app.reviews.open(a.id)));
  page.append(el('div', { className: 'seen' }, el('div', { className: 'area-head' }, say, el('span', {}, openAll, again)), note, files), el('div', { className: 'steps' }, commitPart, prPart, reviewPart));
  const fits = [grow(message), grow(text)];

  const mine = (id = a.id) => kept.get(id) ?? kept.set(id, { data: null, error: '', seen: '', off: new Set(), open: null, opened: new Map(), all: new Set(), message: '', branch: null, fresh: true, pr: null, touched: false, offer: null }).get(id);
  const isOpen = (s, f) => s.opened.get(f.path) ?? s.open ?? s.data.files.length <= 6;
  const allOpen = (s) => s.data.files.every((f) => isOpen(s, f));
  const get = (id, what) => app.api.call('GET', `/agents/${encodeURIComponent(id)}/${what}`);

  async function load(byHand = false) {
    const { id } = a, s = mine();
    if (s.loading) return;
    s.loading = true;
    s.seen = String(a.updatedAt);
    if (byHand) { s.error = ''; setText(note, 'Looking'); }
    try { const data = await get(id, 'changes'); s.lines = s.data?.diff === data.diff ? s.lines : diffs(data.diff); s.data = data; s.error = ''; } catch (e) { s.error = e.message; }
    s.loading = false;
    s.at = Date.now();
    if (a?.id === id) draw(a);
  }

  // ---- files
  function file(f, s) {
    const box = el('input', { type: 'checkbox', onchange: () => { box.checked ? s.off.delete(f.path) : s.off.add(f.path); draw(a); } }), show = el('details');
    show.append(el('summary', {}, el('span', { className: 'path' }, el('span'), el('b')), el('i'), el('span', { className: 'grew' }), el('span', { className: 'shrank' })), el('div', { className: 'diff', tabIndex: 0, role: 'group' }));
    show.addEventListener('toggle', () => { const now = mine(); if (show.open !== isOpen(now, f)) now.opened.set(f.path, show.open); if (show.open) lines(show.lastChild, f, now); });
    return el('li', {}, box, show);
  }
  function lines(node, f, s) {
    const all = s.lines.get(f.path), key = `${s.all.has(f.path)} ${all ? JSON.stringify(all).length : 'none'} ${s.data.files.length}`;
    if (node.dataset.is === key) return;
    node.dataset.is = key;
    if (!all?.length) return node.replaceChildren(el('p', { className: 'hint' }, WHY[f.note] ?? (all || f.status === 'renamed' ? 'Nothing in it changed.' : 'This file is too large or not text, so it is not shown here.')));
    const some = s.all.has(f.path) ? all : all.slice(0, MANY);
    node.replaceChildren(el('table', {}, el('tbody', {}, some.map((l) => el('tr', { className: l.kind }, el('td', {}, String(l.old ?? '')), el('td', {}, String(l.now ?? '')), el('td', {}, MARK[l.kind]), el('td', {}, l.text))))),
      ...(some.length < all.length ? [button(`Show all ${all.length} lines`, () => { s.all.add(f.path); lines(node, f, s); })] : []));
  }

  // ---- commit
  message.oninput = () => { mine().message = message.value; setText(commitNote, ''); draw(a); };
  branch.oninput = () => { mine().branch = branch.value; };
  fresh.onchange = () => { mine().fresh = fresh.checked; draw(a); };
  const busy = (b, on) => b.setAttribute('aria-disabled', String(!!on));
  const tell = (n, words, bad = false) => { setText(n, words); n.className = bad ? 'failed' : 'note'; };
  async function doCommit() {
    const s = mine(), { id } = a, words = s.message.trim(), { data } = s, own = data.branch === data.defaultBranch && s.fresh, name = (s.branch ?? data.newBranch ?? '').trim();
    if (s.committing) return;
    if (!words) { tell(commitNote, 'Write what changed first.', true); return message.focus(); }
    if (own && !name) { tell(commitNote, 'Give the new branch a name first.', true); return branch.focus(); }
    s.committing = true; busy(commit, true); tell(commitNote, 'Committing');
    try {
      await talk.post(id, 'commit', { files: data.files.map((f) => f.path).filter((p) => !s.off.has(p)), message: words, ...(own && { branch: name }) });
      Object.assign(s, { message: '', branch: null, committed: 'Committed.' });
      s.off.clear();
    } catch (e) { s.committed = ''; if (a?.id === id) tell(commitNote, e.message, true); }
    s.committing = false; busy(commit, false);
    if (a?.id === id && s.committed) { tell(commitNote, s.committed); await load(); if (s.pr) loadPull(); }
  }

  // ---- pull request
  const put = (s, { title: t, body, template: from }) => { if (t !== undefined) s.title = t; s.body = body; if (from !== undefined) s.template = from; s.touched = false; };
  title.oninput = () => { const s = mine(); s.title = title.value; s.touched = true; };
  text.oninput = () => { const s = mine(); s.body = text.value; s.touched = true; };
  base.onchange = () => { mine().base = base.value; draw(a); };
  draft.onchange = () => { mine().draft = draft.checked; };
  // Text the user wrote is only replaced after a yes.
  const offer = (s, given) => { if (s.touched) s.offer = given; else put(s, given); };
  template.onchange = () => { const s = mine(), i = +template.value; offer(s, { body: s.pr.templates[i].body, template: i, say: 'Use this template instead of what you wrote?' }); draw(a); };
  async function loadPull() {
    const { id } = a, s = mine();
    if (s.pulling) return;
    s.pulling = true;
    try {
      const pr = await get(id, 'pr'), was = s.pr?.fill?.status;
      if (s.title === undefined) put(s, { title: pr.title, body: pr.body, template: 0 });
      s.pr = pr;
      s.base ??= pr.base;
      if (was === 'waiting' && pr.fill?.status === 'done') { offer(s, { title: pr.fill.title, body: pr.fill.body, say: `${titleOf(a)} has filled it in. Replace what you wrote?` }); s.said = 'Filled in. Read it over before you open the pull request.'; }
      if (was === 'waiting' && pr.fill?.status === 'missing') s.said = `${titleOf(a)} did not send a title and a description, so nothing was changed. Fill it in yourself, or ask again.`;
      s.prError = '';
    } catch (e) { s.prError = e.message; }
    s.pulling = false;
    if (a?.id === id) draw(a);
    if (s.pr?.fill?.status === 'waiting') setTimeout(() => { if (a?.id === id && !page.closest('[hidden]')) loadPull(); }, 2500);
  }
  async function doAsk() {
    const { id } = a, s = mine();
    if (s.pr.fill?.status === 'waiting') return;
    s.said = '';
    s.pr.fill = { status: 'waiting' };
    draw(a);
    try { await talk.post(id, 'pr/fill', { template: s.pr.templates[s.template]?.name ?? '' }); loadPull(); } catch (e) { s.pr.fill = null; s.prError = e.message; if (a?.id === id) draw(a); }
  }
  async function doPull(given) {
    const { id } = a, s = mine();
    if (s.opening) return;
    if (!given && !s.title?.trim()) { tell(prNote, 'Give it a title first.', true); return title.focus(); }
    s.opening = true; s.prError = ''; s.said = given ? 'Pushing' : 'Pushing, then opening the pull request';
    draw(a);
    try {
      await talk.post(id, 'pr', given ?? { base: s.base, title: s.title.trim(), body: s.body, draft: !!s.draft });
      s.said = given ? 'Pushed.' : 'The pull request is open.';
      s.opening = false;
      if (a?.id === id) await loadPull();
    } catch (e) { s.said = ''; s.prError = e.message; }
    s.opening = false;
    if (a?.id === id) draw(a);
  }

  // ---- all of it
  function draw(next) {
    if (a?.id !== next.id) { files.replaceChildren(); setText(commitNote, ''); }
    a = next;
    const s = mine(), { data } = s;
    if (!s.loading && (!data && !s.error || (s.seen !== String(a.updatedAt) && Date.now() - (s.at ?? 0) > 4000))) load();
    if (!s.pr && !s.looked && a.git) { s.looked = true; loadPull(); }
    const on = data ? data.files.filter((f) => !s.off.has(f.path)) : [], own = data && data.branch === data.defaultBranch;
    setText(note, s.error); note.className = 'failed';
    setText(say, !data ? (s.error ? '' : 'Looking at the changes') : data.files.length ? `${plural(data.files.length, 'file')} changed on ${data.branch} since the last commit` : `Nothing has changed on ${data.branch} since the last commit.`);
    openAll.hidden = !data?.files.length;
    if (data) setText(openAll, allOpen(s) ? 'Close all' : 'Open all');
    if (data) sync(files, data.files, (f) => f.path, (f) => file(f, s), (n, f) => {
      const [box, show] = n.children, [path, state, plus, minus] = show.firstChild.children, cut = f.path.lastIndexOf('/') + 1;
      box.checked = !s.off.has(f.path); box.setAttribute('aria-label', `Commit ${f.path}`);
      setText(path.firstChild, f.path.slice(0, cut)); setText(path.lastChild, f.path.slice(cut)); path.title = f.path;
      setText(state, STATE[f.status] ?? ''); setText(plus, f.added ? `+${f.added}` : ''); setText(minus, f.removed ? `-${f.removed}` : '');
      show.lastChild.setAttribute('aria-label', `Changes in ${f.path}`);
      show.open = isOpen(s, f);
      if (show.open) lines(show.lastChild, f, s);
    });

    commitPart.hidden = !data?.files.length && !commitNote.textContent;
    for (const n of [message, commit, commitTo]) n.hidden = !data?.files.length;
    if (message.value !== s.message) { message.value = s.message; fits[0](); }
    branchRow.hidden = !own || !data.files.length;
    setText(onMain, `You are on ${data?.branch}. Put this on a new branch`);
    fresh.checked = s.fresh; branch.hidden = !s.fresh;
    if (document.activeElement !== branch) branch.value = s.branch ?? data?.newBranch ?? '';
    setText(commit, on.length === data?.files.length ? `Commit ${plural(on.length, 'file')}` : `Commit ${on.length} of ${plural(data?.files.length ?? 0, 'file')}`);
    commit.disabled = !on.length;
    setText(commitTo, isBusy(a) ? `${titleOf(a)} is still working, so more may change.` : '');

    const { pr } = s, there = pr?.existing, ready = pr?.ready && !there, wanted = ready && s.wants;
    prStart.hidden = !ready || wanted;
    setText(prWhy, pr && !pr.ready ? pr.why : '');
    prLink.hidden = !there;
    if (there) { prLink.href = /^https:\/\//.test(there.url) ? there.url : ''; setText(prLink, `#${there.number} ${there.title}`); }
    prPush.hidden = !there?.unpushed; setText(prPush, `Push ${plural(there?.unpushed ?? 0, 'new commit')}`);
    form.hidden = !wanted;
    if (wanted) {
      fill(base, pr.bases.map((b) => [b, b])); base.value = s.base;
      templateRow.hidden = pr.templates.length < 2;
      fill(template, pr.templates.map((t, i) => [String(i), t.name])); template.value = String(s.template ?? 0);
      if (title.value !== s.title) title.value = s.title ?? '';
      if (text.value !== s.body) { text.value = s.body ?? ''; fits[1](); }
      swap.hidden = !s.offer; setText(swap.firstChild, s.offer?.say ?? '');
      draft.checked = !!s.draft;
      const waiting = pr.fill?.status === 'waiting';
      ask.hidden = !a.can?.send && !a.can?.queue; busy(ask, waiting);
      setText(ask, waiting ? `${titleOf(a)} is writing it` : `Ask ${titleOf(a)} to fill this in`);
      ask.title = 'This sends the agent one message.';
      setText(prSay, `This pushes ${data?.branch ?? 'the branch'} to GitHub and opens a pull request into ${s.base}. Nothing is sent before you press it.${data?.files.length ? ` The ${plural(data.files.length, 'file')} you have not committed ${data.files.length === 1 ? 'is' : 'are'} not in it.` : ''}`);
    }
    for (const b of [create, prPush]) busy(b, s.opening);
    tell(prNote, s.prError || s.said || '', !!s.prError);
    prPart.hidden = !pr && !s.prError;
    app.reviews.card(review, a);
    reviewPart.lastChild.hidden = !app.reviews.can(a);
  }
  return { draw };
}
