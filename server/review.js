// The review loop as a fixed state machine. `step` is pure: it gets a review and something that happened,
// and returns the new review and, at most, one message to send. No model decides anything here.
import { running } from './place.js';

export const ENDING = 'End your reply with exactly one line, on its own: "REVIEW: CLEAN" if nothing needs fixing, or "REVIEW: CHANGES" if something does.';
export const BUILT_IN = 'Review the changes at the end of this message. Read the files around them where you need to. List the real problems with file and line, most serious first.';
export const AGAIN = 'The developer made changes. Review them again, the same way, as they are now.';
export const verdict = text => String(text).trim().split('\n').pop().replace(/[*_`]/g, '').trim().match(/^REVIEW: (CLEAN|CHANGES)$/)?.[1] || '';

export function step(review, event) {
  const same = { review, send: null };
  if (!running(review)) return same;
  const next = (changes, send = null) => ({ review: { ...review, ...changes }, send });
  const stop = why => next({ status: 'stopped', why });
  const who = event.who === 'developer' ? 'The developer' : 'The reviewer';
  switch (event.type) {
    case 'stop': return stop('You stopped it.');
    case 'user': return stop('You sent a message yourself, so the loop stopped.');
    case 'restart': return stop('Agent Office was restarted.');
    case 'error': return stop(`${who} could not go on. ${event.text || 'Open its chat to see why.'}`);
    case 'asking': return review.status === 'paused' ? same : next({ status: 'paused', was: review.status, why: `${who} is waiting for your answer.` });
    case 'answered': return review.status === 'paused' ? next({ status: review.was, why: '' }) : same;
    case 'said': break;
    default: return same;
  }
  const phase = review.status === 'paused' ? review.was : review.status;
  if (event.who !== (phase === 'reviewing' ? 'reviewer' : 'developer')) return same;
  const steps = [...review.steps, { kind: phase === 'reviewing' ? 'review' : 'fix', text: event.text, at: event.at }];
  if (phase === 'fixing') return next({ steps, status: 'reviewing', why: '', round: review.round + 1 }, { to: 'reviewer' });
  const said = verdict(event.text);
  if (said === 'CLEAN') return next({ steps, status: 'clean', why: 'The reviewer found nothing to fix.' });
  if (said !== 'CHANGES') return next({ steps, status: 'stopped', why: 'The review did not say whether changes are needed. You decide.' });
  if (review.round >= review.rounds) return next({ steps, status: 'finished', why: 'The reviewer found things to fix, and there are no rounds left.' });
  return next({ steps, status: 'fixing', why: '' }, { to: 'developer', findings: event.text });
}
