import test from 'node:test';
import assert from 'node:assert/strict';
import { availability, changesSince, decide, makeHandoff, matchRows, prior, scenarios, scout } from './engine.mjs';

const defaults = { window: 'all', response: 'No opening pick', ban: 'No ban', note: '' };

test('scouting uses red-side games and excludes older patch rows on request', () => {
  const all = scout(matchRows, 'all');
  assert.equal(all.count, 7);
  assert.equal(all.matches.length, 10);
  assert.equal(all.rate, 0.7);
  assert.equal(all.supportsCommit, true);
  const current = scout(matchRows, 'current');
  assert.equal(current.count, 2);
  assert.equal(current.matches.length, 4);
  assert.equal(current.supportsCommit, false);
  assert.ok(current.matches.every(row => row.patch === 'P2' && row.side === 'red'));
});

test('empty evidence is explicit and a perfect but undersized sample cannot justify a commit', () => {
  assert.equal(scout([], 'all').rate, null);
  const small = matchRows.filter(row => row.side === 'red' && row.contests).slice(0, 5);
  assert.equal(scout(small, 'all').rate, 1);
  assert.equal(decide(defaults, small).plan.id, 'trade');
});

test('both Game 1 rosters are Fearless locked while fresh picks have contextual availability', () => {
  for (const pick of Object.values(prior).flat()) assert.equal(availability(pick, '', ''), 'Game 1 Fearless lock');
  assert.equal(availability('Harbor', 'Harbor', ''), 'Taken by Meridian');
  assert.equal(availability('Kestrel', '', 'Kestrel'), 'Banned in Game 2');
  assert.equal(availability('Mirage', '', ''), '');
});

test('strong evidence selects the primary, and independent evidence and pick changes each activate fallback', () => {
  assert.equal(decide(defaults).plan.id, 'river');
  assert.equal(decide({ ...defaults, window: 'current' }).plan.id, 'trade');
  assert.equal(decide({ ...defaults, response: 'Harbor' }).plan.id, 'trade');
  assert.equal(decide({ ...defaults, ban: 'Harbor' }).plan.id, 'trade');
  assert.equal(decide({ ...defaults, response: 'Mirage' }).plan.id, 'river');
});

test('an unavailable fallback requests review and cannot be saved', () => {
  const blocked = { ...defaults, response: 'Harbor', ban: 'Kestrel' };
  assert.equal(decide(blocked).plan, null);
  assert.equal(makeHandoff(blocked, null, 'test-time'), null);
});

test('handoff versions freeze source match IDs, branch and notes and expose causal drift', () => {
  const first = makeHandoff({ ...defaults, note: 'Check bot priority' }, null, 'v1-date');
  const revised = { ...defaults, window: 'current', response: 'Harbor', plan: 'trade' };
  assert.deepEqual(changesSince(first, revised), ['Evidence window changed', 'Opponent opener changed', 'Recommended call changed']);
  const second = makeHandoff(revised, first, 'v2-date');
  assert.equal(first.contingency.id, 'trade');
  assert.equal(first.version, 1);
  assert.equal(first.note, 'Check bot priority');
  assert.equal(first.evidence.rows.length, 10);
  assert.equal(first.plan, 'river');
  assert.equal(second.version, 2);
  assert.equal(second.evidence.rows.length, 4);
  assert.equal(second.plan, 'trade');
  assert.deepEqual(second.changes, ['Evidence window changed', 'Opponent opener changed', 'Recommended call changed', 'Coach’s note changed']);
  assert.deepEqual(changesSince(second, revised), []);
});

test('saving a valid primary does not present a banned fallback as available', () => {
  const handoff = makeHandoff({ ...defaults, ban: 'Kestrel' }, null, 'test-time');
  assert.equal(handoff.plan, 'river');
  assert.equal(handoff.contingency, null);
  assert.equal(handoff.fallbackBlocked, 'Banned in Game 2');
});

test('coach override needs a reason, preserves the recommendation, and cannot use a blocked pick', () => {
  const override = { ...defaults, choice: 'trade' };
  assert.equal(makeHandoff(override, null, 'test-time'), null);
  const accepted = makeHandoff({ ...override, note: 'Prefer a lower commitment' }, null, 'test-time');
  assert.equal(accepted.plan, 'trade');
  assert.equal(accepted.recommendedPlan, 'river');
  assert.equal(accepted.note, 'Prefer a lower commitment');
  assert.equal(makeHandoff({ ...override, note: 'Prefer the trade', ban: 'Kestrel' }, null, 'test-time'), null);
});

test('a saved override accepts its rationale for the same scenario and requires a new one after a change', () => {
  const override = { ...defaults, choice: 'trade', note: 'Prefer a low-commitment call.' };
  const saved = makeHandoff(override, null, 'v1-date');
  assert.equal(makeHandoff(override, saved, 'v2-date').plan, 'trade');
  const changed = { ...override, response: 'Mirage' };
  assert.equal(makeHandoff(changed, saved, 'v2-date'), null);
  assert.equal(makeHandoff({ ...changed, note: 'Expect pressure after Mirage.' }, saved, 'v2-date').plan, 'trade');
});

test('second synthetic matchup changes the evidence call without changing the original fixture', () => {
  const cedar = scenarios[1];
  assert.equal(scenarios[0].rows, matchRows);
  assert.equal(scout(matchRows, 'all').count, 7);
  assert.equal(scout(cedar.rows, 'all').count, 6);
  assert.equal(scout(cedar.rows, 'all').matches.length, 10);
  assert.equal(decide(defaults, cedar.rows, cedar.prior).plan.id, 'trade');
  const current = decide({ ...defaults, window: 'current' }, cedar.rows, cedar.prior, cedar.opponent);
  assert.equal(current.evidence.count, 5);
  assert.equal(current.evidence.matches.length, 6);
  assert.equal(current.plan.id, 'river');
  assert.match(current.evidence.limit, /Current mock patch/);
  assert.match(current.options[1].action, /Ember/);
  assert.doesNotMatch(current.options[1].check, /Meridian/);
  assert.equal(availability('Lumen', '', '', cedar.prior), 'Game 1 Fearless lock');
  assert.equal(availability('Sentinel', '', '', cedar.prior), '');
});

test('second matchup handoff keeps its own source rows and blocks an unavailable fallback', () => {
  const cedar = scenarios[1];
  const first = makeHandoff({ ...defaults, window: 'current' }, null, 'test-time', cedar);
  assert.equal(first.version, 1);
  assert.equal(first.datasetVersion, 'synthetic-cedar-v1');
  assert.deepEqual(first.evidence.rows.map(row => row.id), ['C-211', 'C-212', 'C-213', 'C-214', 'C-215', 'C-216']);
  assert.equal(first.plan, 'river');
  assert.match(first.contingency.action, /Ember/);
  const taken = decide({ ...defaults, response: 'Harbor' }, cedar.rows, cedar.prior, cedar.opponent);
  assert.equal(taken.plan.id, 'trade');
  assert.equal(taken.options[0].blocked, 'Taken by Ember');
  assert.equal(decide({ ...defaults, response: 'Kestrel' }, cedar.rows, cedar.prior, cedar.opponent).options[1].blocked, 'Taken by Ember');
  assert.equal(makeHandoff({ ...defaults, response: 'Harbor', ban: 'Kestrel' }, first, 'test-time', cedar), null);
  assert.equal(makeHandoff(defaults, null, 'test-time').datasetVersion, 'synthetic-v1');
});
