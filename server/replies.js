import { lastWords } from './lib.js';
import { atWork } from './place.js';

// The last whole reply of each agent. What it says on its way to the next one is not shown as its answer.
export function createReplies(log, changed) {
  const replies = new Map(); // id -> that reply
  // shortcut: ten pages at most, and a message sent while it worked counts as the start of its turn; read the turns from the tool if that ever shows the wrong reply.
  async function before(a) {
    for (let at = '', asked = false, i = 0; i < 10; i++) {
      const page = await log(a, at);
      for (const x of page.items.toReversed()) { if (x.who === 'you') asked = true; else if (asked && x.who === 'agent') return x.text; }
      if (!page.before) break;
      at = page.before;
    }
    return '';
  }
  return a => {
    if (!atWork(a)) { if (a.said) replies.set(a.id, a.said); return a.said || ''; }
    if (!replies.has(a.id)) { // already at work when first seen
      replies.set(a.id, '');
      before(a).then(text => { if (text && !replies.get(a.id)) { replies.set(a.id, lastWords(text)); changed(); } }, () => {});
    }
    return replies.get(a.id);
  };
}
