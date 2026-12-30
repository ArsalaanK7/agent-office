import { $, SEND_KEYS, choices, fill, grow, remember, sendOnCommandEnter, setText } from './dom.js';
import { count, isReady, routeId, modelEntries } from './logic.js';
import { createFolderPicker, createModelPicker } from './picker.js';
import { suggestSkills } from './skills.js';
import { permissionOptions } from './talk.js';

// The front desk: the form that starts an agent. What was typed stays there until an agent has started with it.
export function createNewAgent(app) {
  const task = $('new-task'), name = $('new-name'), status = $('new-status'), start = $('new-start');
  let route = null, started = null, sending = false, mode = null;
  const model = createModelPicker(app, { recent: true, pick: (e) => { route = e; draw(); } });
  const folder = createFolderPicker(app, { changed: () => { tell(''); draw(); } });
  const modes = choices('Permissions', [], (m) => { mode = m; draw(); });
  $('new-model').append(model.node);
  $('new-folder').append(folder.node);
  $('new-mode').append(modes.node);
  const fit = grow(task);
  task.after(suggestSkills(app, task, () => folder.value));
  setText($('new-keys'), SEND_KEYS);
  const tell = (text, bad = false) => { setText(status, text); status.className = bad ? 'failed' : 'hint'; };
  task.value = remember('task') ?? '';
  task.addEventListener('input', () => { remember('task', task.value); tell(''); });

  // The auto-compact windows this model can be given. The field is only there when there is something to choose.
  const windows = new Map(), size = $('new-window'), effort = $('new-effort');
  function drawWindows() {
    const key = route && new URLSearchParams({ harness: route.harness, model: route.model ?? '' }).toString(), got = windows.get(key), items = got?.items, efforts = got?.efforts;
    if (key && !got) { windows.set(key, {}); app.api.call('GET', `/windows?${key}`).then((r) => { windows.set(key, r); drawWindows(); }, () => windows.delete(key)); }
    $('new-window-field').hidden = !items?.length;
    $('new-effort-field').hidden = !efforts?.length;
    if (efforts?.length) fill(effort, [['', 'Let the tool decide'], ...efforts.map((e) => [e, e])]);
    const usual = app.state.settings.compactWindow;
    if (items?.length) fill(size, [['', usual ? `As in Settings, ${count(usual)}` : 'Let the tool decide'], ...items.map((n) => [String(n), `${count(n)} tokens`])]);
  }

  // The defaults fill in what the user has not picked, and follow Settings until then.
  function defaults() {
    const { settings, folders } = app.state, p = app.provider(settings.provider);
    const key = JSON.stringify([settings.provider, p?.route, p && isReady(p), settings.folder]);
    if (key === started) return;
    started = key;
    route = p && isReady(p) ? { provider: p.id, ...p.route } : null;
    if (route && !modelEntries(app.state, app.order, { using: [route] }).some((e) => e.id === routeId(route))) route = null;
    folder.value = settings.folder === 'none' ? null : settings.folder || folders[0] || null;
  }
  function draw() {
    if (!app.state) return;
    defaults();
    folder.draw();
    $('new-tree-field').hidden = !folder.value;
    const why = model.draw(route, 'Choose a model'), { settings, providers } = app.state, mine = app.provider(settings.provider), h = app.harness(route?.harness), able = h?.auto?.available !== false;
    const note = !providers.some(isReady) ? 'Nothing on this Mac can start agents yet. Open Settings to see what is missing.'
      : why ? `This model is not ready. ${why}` : !route && mine && !isReady(mine) ? `${mine.label} is your default, but it is not ready. ${mine.options.find((o) => o.why)?.why ?? ''}` : '';
    setText($('new-note').firstElementChild, note);
    $('new-note').hidden = !note;
    drawWindows();
    const now = able ? mode ?? settings.permission?.[route?.harness] ?? 'auto' : 'ask';
    modes.draw(now, permissionOptions(h));
    setText($('new-auto'), now === 'auto' || !able ? h?.auto?.note ?? '' : '');
    return now;
  }
  async function send() {
    if (sending) return;
    const text = task.value.trim();
    if (!text) { tell('Say what it should do first.', true); return task.focus(); }
    if (!route) { tell('Choose a model first.', true); return model.button.focus(); }
    sending = true;
    start.setAttribute('aria-disabled', 'true');
    tell('Starting');
    try {
      const { id } = await app.api.call('POST', '/agents', { provider: route.provider, harness: route.harness, account: route.account ?? '', ...(route.model && { model: route.model }), folder: folder.value, task: text, ...(name.value.trim() && { name: name.value.trim() }), ...(!$('new-window-field').hidden && size.value && { compactWindow: +size.value }), ...(!$('new-effort-field').hidden && effort.value && { effort: effort.value }), permission: draw(), ...(folder.value && $('new-tree').checked && { worktree: true }) });
      if (task.value.trim() === text) { task.value = name.value = ''; remember('task', ''); }
      mode = null;
      $('new-tree').checked = false;
      fit();
      tell('Started. It walks in now.');
      app.goWhenHere(id);
    } catch (e) { tell(e.message, true); }
    sending = false;
    start.removeAttribute('aria-disabled');
  }
  $('new-form').onsubmit = (e) => { e.preventDefault(); send(); };
  sendOnCommandEnter($('new-form'), send);
  $('new-fix').onclick = () => app.settings.open('providers');

  return {
    draw,
    // given: { task, folder, route } from a resting agent that cannot take the work itself
    open(given) {
      if (!app.state) return;
      app.panel.show('desk');
      draw();
      if (given) {
        if (given.task) { task.value = [task.value.trim(), given.task].filter((t, i, all) => t && all.indexOf(t) === i).join('\n\n'); remember('task', task.value); }
        folder.value = given.folder;
        if (given.route && modelEntries(app.state, app.order, { using: [given.route] }).some((e) => e.id === routeId(given.route))) route = given.route;
        draw();
      }
      tell('');
      fit();
      task.focus();
    },
  };
}
