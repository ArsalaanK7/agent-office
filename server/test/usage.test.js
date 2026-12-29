import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { usedText } from '../../web/logic.js';
import { count as claude, planOf as claudePlan } from '../adapters/claude.js';
import { planOf as codexPlan, rollout } from '../adapters/codex.js';
import { count as copilot } from '../adapters/copilot.js';
import { tally } from '../lib.js';
import { tempDir } from '../pretend/helpers.js';

test('a Claude chat is counted once per reply, and only what is new is read', () => {
  const file = path.join(tempDir(), 'chat.jsonl');
  const row = (id, output_tokens) => JSON.stringify({ type: 'assistant', message: { id, usage: { input_tokens: 10, cache_read_input_tokens: 100, output_tokens } } }) + '\n';
  fs.writeFileSync(file, row('a', 1) + row('a', 5));
  assert.equal(tally(file, '"usage"', claude).tokens, 115);
  const next = row('b', 2);
  fs.appendFileSync(file, next.slice(0, 20)); // still being written
  assert.equal(tally(file, '"usage"', claude).tokens, 115);
  fs.appendFileSync(file, next.slice(20));
  assert.equal(tally(file, '"usage"', claude).tokens, 227);
});

test('Codex, Copilot and plan limits take the same shape', () => {
  const event = { type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { total_tokens: 900 }, last_token_usage: { total_tokens: 300 }, model_context_window: 1000 } } };
  assert.equal(usedText(rollout([event]).used), '900 tokens, context 30% full');
  const sum = {};
  copilot(sum, { type: 'session.usage_record', data: { usage: { inputTokens: 1200, outputTokens: 300 } } });
  copilot(sum, { type: 'session.usage_checkpoint', data: { totalPremiumRequests: 1 } });
  assert.equal(usedText(sum), '1.5K tokens, 1.5K in context, 1 premium request');
  assert.deepEqual(claudePlan({ rate_limits_available: true, subscription_type: 'pro', rate_limits: { limits: [{ kind: 'session', percent: 80, resets_at: '2030-01-01T00:00:00Z' }] } }),
    { plan: 'pro', limits: [{ label: '5 hours', used: 80, resets: Date.parse('2030-01-01T00:00:00Z') }] });
  assert.equal(claudePlan({ rate_limits_available: false }), null);
  assert.deepEqual(codexPlan({ planType: 'free', primary: { usedPercent: 1, windowDurationMins: 43200, resetsAt: 5 }, secondary: null }), { plan: 'free', limits: [{ label: 'This month', used: 1, resets: 5000 }] });
});
