// Runs the review loops: watches the two agents, feeds what happened into `step` and sends what it says.
import { randomBytes } from 'node:crypto';
import { toReview } from './git.js';
import { Problem, readJson, writePrivate } from './lib.js';
import { running } from './place.js';
import { BUILT_IN, ENDING, step, verdict } from './review.js';
import { skills, withSkill } from './skills.js';

export function createReviews({ file, agent, find, send, start, turnOver, repoOf, remember, changed, lock, canLock }) {
  let list = readJson(file, []);
  if (!Array.isArray(list)) list = [];
  const save = () => writePrivate(file, JSON.stringify(list));
  // A loop never goes on by itself after a restart.
  list = list.map(r => step(r, { type: 'restart' }).review);

  const AGAIN = `The developer made changes. Review them again, the same way, as they are now. Change nothing. ${ENDING}`;
  const findings = text => `A reviewer looked at your changes and found these problems. Fix the ones that are real, then say what you changed.\n\n${verdict(text) ? text.trim().split('\n').slice(0, -1).join('\n').trim() : text}`;

  async function apply(r, event) {
    const { review, send: next } = step(r, event);
    if (review === r) return r;
    list[list.indexOf(r)] = review;
    save();
    changed();
    if (next) {
      review.since = Date.now();
      try { await send(next.to === 'developer' ? review.developerId : review.reviewerId, next.to === 'developer' ? findings(next.findings) : `${AGAIN}\n\n${await toReview(agent(review.developerId).where)}`, 'done'); } catch (e) {
        return apply(review, { type: 'error', who: next.to, text: e.message });
      }
    }
    return review;
  }

  async function watch(r) {
    const phase = r.status === 'paused' ? r.was : r.status, who = phase === 'reviewing' ? 'reviewer' : 'developer';
    const pair = [['reviewer', find(r.reviewerId)], ['developer', find(r.developerId)]];
    const gone = pair.find(([, a]) => !a), asking = pair.find(([, a]) => a?.ask || ['question', 'input', 'alert'].includes(a?.status));
    if (gone) return apply(r, { type: 'error', who: gone[0], text: 'It left the office.' });
    if (asking) return apply(r, { type: 'asking', who: asking[0] });
    if (r.status === 'paused') r = await apply(r, { type: 'answered' });
    const over = await turnOver(who === 'reviewer' ? r.reviewerId : r.developerId, r.since);
    if (!over || !list.includes(r)) return;
    if (over.error) return apply(r, { type: 'error', who, text: over.error });
    if (over.text) return apply(r, { type: 'said', who, text: over.text, at: Date.now() });
    if (over.quiet > 10_000) return apply(r, { type: 'error', who, text: 'It finished without saying anything.' });
  }

  return {
    get list() { return list; },
    tick: () => list.filter(running).reduce((done, r) => done.then(() => watch(r)), Promise.resolve()),
    // The user spoke to one of them: the loop steps aside.
    async spoke(id) { for (const r of list.filter(r => running(r) && [r.developerId, r.reviewerId].includes(id))) await apply(r, { type: 'user' }); },
    async stop(id) {
      const r = list.find(r => r.id === id);
      if (!r) throw new Problem('That review is no longer there.', 404);
      await apply(r, { type: 'stop' });
      return { ok: true };
    },
    async create({ developerId, reviewerId, new: fresh, skill, rounds = 1 } = {}) {
      if (!Number.isInteger(rounds) || rounds < 1 || rounds > 5) throw new Problem('Pick 1 to 5 rounds.');
      const dev = agent(developerId);
      if (dev.parentId) throw new Problem('Pick a manager to review. Employees cannot be sent messages.');
      if (rounds > 1 && !(dev.can.send || dev.can.queue || dev.can.steer)) throw new Problem(`${dev.name} cannot take messages here, so pick 1 round.`, 409);
      const busy = list.filter(running).flatMap(r => [r.developerId, r.reviewerId]);
      if (busy.includes(developerId) || busy.includes(reviewerId)) throw new Problem('One of them is already in a review. Stop that one first.', 409);
      const found = skill ? skills(dev.where).find(s => s.id === skill) : null;
      if (skill && !found) throw new Problem('That skill is no longer there. Pick another one.');
      const words = `${found ? 'Review the changes at the end of this message.' : BUILT_IN} Change nothing. ${ENDING}\n\n${await toReview(dev.where)}`;
      const task = harness => (found ? withSkill(found, harness, words) : words);
      const since = Date.now();
      let held = { done() {} }, readOnly;
      if (reviewerId !== undefined) {
        const rev = agent(reviewerId);
        if (reviewerId === developerId || rev.parentId) throw new Problem('Pick another agent to review.');
        if (await repoOf(rev.where) !== await repoOf(dev.where)) throw new Problem('Pick an agent working in the same repository.');
        // Switching a tool to read-only in the middle of other work would stop that work.
        if (!rev.can.send) throw new Problem(`${rev.name} is busy or cannot take messages. Ask when it has finished, or pick a new agent.`, 409);
        const there = rev.where === dev.where ? '' : `The work to review is in ${dev.where}. `;
        held = await lock(reviewerId);
        readOnly = held.readOnly;
        try { await send(reviewerId, there + task(rev.harness), 'done'); } catch (e) { held.done(); throw e; }
      } else {
        if (!fresh?.provider) throw new Problem('Pick who does the review.');
        ({ id: reviewerId } = await start({ ...fresh, folder: dev.where, name: `Review of ${dev.name}`.slice(0, 80), permission: 'ask' }, task, { role: 'Reviewer', readOnly: true }));
        readOnly = canLock(reviewerId.split(':')[0]);
      }
      const id = `review-${randomBytes(6).toString('hex')}`;
      list = [...list, { id, developerId, reviewerId, skill: skill || '', rounds, round: 1, status: 'reviewing', why: '', steps: [], since, readOnly }].slice(-20);
      held.done();
      save();
      remember({ skill: skill || '', rounds });
      changed();
      return { id };
    },
  };
}
