export const datasetVersion = 'synthetic-v1';
export const ruleVersion = 'call-rules-v1';
export const currentPatch = 'P2';

export const prior = {
  Rook: ['Sentinel', 'Ridgeback', 'Violet', 'Kindler', 'Beacon'],
  Meridian: ['Boulder', 'Pike', 'Vesper', 'Arrow', 'Wisp'],
};

export const responses = ['No opening pick', 'Harbor', 'Kestrel', 'Mirage'];

export const plans = [
  {
    id: 'river', title: 'Contest first dragon', pick: 'Harbor',
    action: 'Push mid and bot at 6:30. Pair jungle and support through lower river; prepare to contest before 8:00.',
    check: 'If either lane loses priority, concede river and trade top tempo.',
  },
  {
    id: 'trade', title: 'Trade top tempo', pick: 'Kestrel',
    action: 'Hold top and mid priority, then pressure the top tower while Meridian commits players to dragon.',
    check: 'If Meridian leaves river early, reset and protect the next wave.',
  },
];

export function bansFor(roster) {
  return ['No ban', ...new Set([...plans.map(({ pick }) => pick), ...Object.values(roster).flat(), 'Mirage'])];
}

export const bans = bansFor(prior);

export const matchRows = [
  ['S-111', 'P2', 'red', true], ['S-112', 'P2', 'red', false],
  ['S-113', 'P2', 'red', true], ['S-114', 'P2', 'red', false],
  ['S-110', 'P2', 'blue', true], ['S-109', 'P2', 'blue', false],
  ['S-101', 'P1', 'red', true], ['S-102', 'P1', 'red', true],
  ['S-103', 'P1', 'red', false], ['S-104', 'P1', 'red', true],
  ['S-105', 'P1', 'red', true], ['S-106', 'P1', 'red', true],
].map(([id, patch, side, contests]) => ({ id, patch, side, contests }));

const cedarPrior = {
  Cedar: ['Lumen', 'Bramble', 'Thimble', 'Forage', 'Sable'],
  Ember: ['Granite', 'Mallow', 'Drift', 'Cinder', 'Sparrow'],
};

const cedarRows = [
  ['C-211', 'P2', 'red', true], ['C-212', 'P2', 'red', true],
  ['C-213', 'P2', 'red', true], ['C-214', 'P2', 'red', true],
  ['C-215', 'P2', 'red', true], ['C-216', 'P2', 'red', false],
  ['C-209', 'P2', 'blue', true], ['C-210', 'P2', 'blue', false],
  ['C-201', 'P1', 'red', true], ['C-202', 'P1', 'red', false],
  ['C-203', 'P1', 'red', false], ['C-204', 'P1', 'red', false],
].map(([id, patch, side, contests]) => ({ id, patch, side, contests }));

export const scenarios = [
  { id: 'rook', home: 'Rook', opponent: 'Meridian', score: [1, 0], prior, rows: matchRows, datasetVersion },
  { id: 'cedar', home: 'Cedar', opponent: 'Ember', score: [0, 1], prior: cedarPrior, rows: cedarRows, datasetVersion: 'synthetic-cedar-v1' },
];

export function availability(pick, response, ban, roster = prior, opponent = 'Meridian') {
  if (Object.values(roster).some(picks => picks.includes(pick))) return 'Game 1 Fearless lock';
  if (pick === response) return `Taken by ${opponent}`;
  if (pick === ban) return 'Banned in Game 2';
  return '';
}

export function scout(rows, window) {
  const matches = rows.filter(row => row.side === 'red' && (window !== 'current' || row.patch === currentPatch));
  const count = matches.filter(row => row.contests).length;
  const rate = matches.length ? count / matches.length : null;
  return {
    matches, count, rate,
    supportsCommit: matches.length >= 6 && rate >= 0.65,
    limit: matches.length < 6 ? 'Small sample · fewer than 6 matches' : window === 'current' ? 'Current mock patch · six-match minimum met' : 'Mixed patches · patch drift possible',
  };
}

export function decide({ window, response, ban }, rows = matchRows, roster = prior, opponent = 'Meridian') {
  const evidence = scout(rows, window);
  const options = plans.map(plan => ({
    ...plan,
    action: plan.action.replaceAll('Meridian', opponent),
    check: plan.check.replaceAll('Meridian', opponent),
    blocked: availability(plan.pick, response, ban, roster, opponent),
  }));
  const [preferred, fallback] = options;
  const recommendation = evidence.supportsCommit && !preferred.blocked
    ? { plan: preferred, reason: 'The observed tendency clears the rehearsal threshold, and Harbor is available.' }
    : fallback.blocked
      ? { plan: null, reason: 'The fallback is unavailable. Agree a new call before locking.' }
      : { plan: fallback, reason: preferred.blocked ? 'Harbor is unavailable. Use the rehearsed fallback.' : 'The evidence falls below the rehearsal threshold. Use the lower-commitment fallback.' };
  return { evidence, options, ...recommendation };
}

export function coachChoice(recommendation, configuration, previous) {
  const { choice, note } = configuration;
  const selected = choice ? recommendation.options.find(option => option.id === choice) : recommendation.plan;
  if (!selected || selected.blocked) return { plan: null, message: 'Choose an available plan before saving.' };
  const sameScenario = previous && !changesSince(previous, { ...configuration, plan: recommendation.plan?.id ?? null }).length;
  const reusedNote = previous && previous.note === note;
  if (selected.id !== recommendation.plan?.id && (!note.trim() || (reusedNote && !sameScenario))) {
    return { plan: null, message: 'Add a coach’s reason for overriding the recommendation in this scenario.' };
  }
  return { plan: selected, message: '', saved: Boolean(sameScenario && reusedNote) };
}

export function makeHandoff({ window, response, ban, note, choice = '' }, previous, createdAt, fixture = scenarios[0]) {
  const recommendation = decide({ window, response, ban }, fixture.rows, fixture.prior, fixture.opponent);
  const { evidence, options, reason } = recommendation;
  const { plan } = coachChoice(recommendation, { window, response, ban, choice, note }, previous);
  if (!plan) return null;
  const recommendedPlan = recommendation.plan?.id ?? null;
  const fallback = options[1];
  const changes = changesSince(previous, { window, response, ban, choice, plan: recommendedPlan });
  if (previous && previous.note !== note) changes.push('Coach’s note changed');
  return {
    datasetVersion: fixture.datasetVersion, ruleVersion, version: (previous?.version ?? 0) + 1, createdAt,
    window, response, ban, note, choice, plan: plan.id, title: plan.title, reserve: plan.pick,
    recommendedPlan, recommendation: recommendation.plan?.title ?? 'Coach review required',
    reason, action: plan.action, check: plan.check,
    contingency: plan.id === 'river' && !fallback.blocked ? fallback : null,
    fallbackBlocked: plan.id === 'river' ? fallback.blocked : '',
    changes,
    evidence: {
      count: evidence.count, total: evidence.matches.length, limit: evidence.limit,
      rows: evidence.matches.map(row => ({ ...row })),
    },
  };
}

export function changesSince(saved, current) {
  if (!saved) return [];
  const changes = [];
  if (saved.window !== current.window) changes.push('Evidence window changed');
  if (saved.response !== current.response) changes.push('Opponent opener changed');
  if (saved.ban !== current.ban) changes.push('Game 2 ban changed');
  const savedRecommendation = Object.hasOwn(saved, 'recommendedPlan') ? saved.recommendedPlan : saved.plan;
  if (savedRecommendation !== current.plan) changes.push('Recommended call changed');
  if ((saved.choice ?? '') !== (current.choice ?? '')) changes.push('Coach selection changed');
  return changes;
}
