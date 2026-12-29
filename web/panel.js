import { $, setText, remember, tabs } from './dom.js';
import { createAgents } from './agents.js';
import { createHistory } from './history.js';
import { createUsage } from './usage.js';

const TABS = ['desk', 'agents', 'history', 'usage'];

// The side panel: the front desk, everyone at work, and every chat there ever was.
export function createPanel(app) {
  const panel = $('panel'), drawer = matchMedia('(max-width: 899px)'), agents = createAgents(app), history = createHistory(app), usage = createUsage(app);
  let tab = TABS.includes(remember('tab')) ? remember('tab') : 'desk', open = !drawer.matches && remember('panel') !== 'closed';

  const showTab = tabs(TABS, (t) => show(t));
  function show(which = tab) {
    tab = which;
    open = true;
    remember('tab', tab);
    if (!drawer.matches) remember('panel', 'open');
    if (tab === 'history' && app.state) history.load();
    frame();
  }
  function hide() {
    open = false;
    if (!drawer.matches) remember('panel', 'closed');
    frame();
  }
  function frame() {
    panel.hidden = !open;
    setText($('panel-toggle'), open ? 'Hide panel' : 'Show panel');
    $('panel-toggle').setAttribute('aria-expanded', String(open));
    showTab(tab);
    update();
  }
  $('panel-toggle').onclick = () => (open ? hide() : show());
  drawer.onchange = () => { open = !drawer.matches && remember('panel') !== 'closed'; frame(); };

  function update() {
    if (!app.state || !app.theme || !open) return;
    ({ desk: () => app.newAgent.draw(), agents: agents.draw, history: history.draw, usage: usage.draw })[tab]();
  }

  return {
    update, frame, hide, show, remove: agents.remove,
    ready: () => { if (open && tab === 'history') history.load(); },
    // On a small screen the drawer covers the world, so it steps aside for a pop-up.
    stepAside() { if (drawer.matches && open) hide(); },
    get isDrawer() { return open && drawer.matches; },
  };
}
