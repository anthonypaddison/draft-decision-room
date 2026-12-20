import { availability, bansFor, changesSince, coachChoice, decide, makeHandoff, responses, scenarios } from './engine.mjs';

const find = selector => document.querySelector(selector);
const storageKey = 'draft-decision-room-handoffs-v1';
const selectionKey = 'draft-decision-room-scenario-v1';
const histories = new Map();
let scenario = scenarios[0];
let history = [];
let storageAvailable = true;
try {
  scenario = scenarios.find(item => item.id === localStorage.getItem(selectionKey)) ?? scenario;
} catch {
  storageAvailable = false;
}

function historyKey(fixture) {
  return fixture.id === scenarios[0].id ? storageKey : storageKey + '-' + fixture.id;
}

function loadHistory(fixture) {
  if (histories.has(fixture.id)) return histories.get(fixture.id);
  let saved = [];
  try {
    const stored = JSON.parse(localStorage.getItem(historyKey(fixture)) ?? '[]');
    if (Array.isArray(stored)) saved = stored.filter(item => Number.isInteger(item?.version) && Array.isArray(item.evidence?.rows));
  } catch {
    storageAvailable = false;
  }
  histories.set(fixture.id, saved);
  return saved;
}

const inputs = () => ({
  window: find('input[name=patch]:checked').value,
  response: find('#response').value,
  ban: find('#first-ban').value,
  note: find('#note').value.trim(),
  choice: find('#choice').value,
});

function element(tag, text = '', cls = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function options(select, choices) {
  for (const name of choices) {
    const option = element('option', name);
    option.value = name;
    select.append(option);
  }
}

for (const fixture of scenarios) {
  const option = element('option', fixture.home + ' vs. ' + fixture.opponent);
  option.value = fixture.id;
  find('#scenario').append(option);
}
options(find('#response'), responses);

function activateScenario(fixture) {
  scenario = fixture;
  history = loadHistory(fixture);
  const bans = bansFor(fixture.prior);
  find('#first-ban').replaceChildren();
  options(find('#first-ban'), bans);
  find('#scenario').value = fixture.id;
  find('#match-title').textContent = fixture.home + ' vs. ' + fixture.opponent;
  find('#home-name').textContent = fixture.home.toUpperCase();
  find('#opponent-name').textContent = fixture.opponent.toUpperCase();
  find('#home-score').textContent = fixture.score[0];
  find('#opponent-score').textContent = fixture.score[1];
  find('#response-label').textContent = fixture.opponent + ' opens with';
  find('#evidence-intro').textContent = fixture.opponent + ' contests first dragon by 8:00 when playing red side.';
  find('#prior').replaceChildren(...Object.entries(fixture.prior).map(([team, roster]) => element('p', team + ' · ' + roster.join(', '))));
  find('input[value=all]').checked = true;
  find('#response').value = responses[0];
  find('#first-ban').value = bans[0];
  find('#choice').value = '';
  find('#note').value = '';
  const latest = history.at(-1);
  if (latest) {
    find('#response').value = responses.includes(latest.response) ? latest.response : responses[0];
    find('#first-ban').value = bans.includes(latest.ban) ? latest.ban : bans[0];
    if (['river', 'trade'].includes(latest.choice)) {
      find('#choice').value = latest.choice;
      if (latest.choice !== latest.recommendedPlan) find('#note').value = latest.note ?? '';
    }
    if (latest.window === 'current') find('input[value=current]').checked = true;
  }
  find('#status').textContent = '';
  render();
}

function renderRows(matches) {
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const title of ['Match', 'Patch', 'Contest by 8:00']) {
    const cell = element('th', title);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const { id, patch, contests } of matches) {
    const row = body.insertRow();
    for (const value of [id, patch, contests ? 'Yes' : 'No']) row.insertCell().textContent = value;
  }
  return table;
}

function renderEvidence({ count, rate, matches, limit }) {
  const summary = element('div', '', 'metric');
  summary.append(element('strong', rate === null ? '—' : Math.round(rate * 100) + '%'),
    element('span', count + ' of ' + matches.length + ' red-side matches'));
  const meter = document.createElement('meter');
  meter.min = 0;
  meter.max = 1;
  meter.value = rate ?? 0;
  meter.setAttribute('aria-label', 'Observed contest rate');
  find('#evidence-score').replaceChildren(summary, meter, element('p', limit, 'caution'));
  find('#rows').replaceChildren(
    element('p', 'Source: hand-authored synthetic match records ' + scenario.datasetVersion + '. P2 is the current mock patch. Red-side matches are the denominator.'),
    renderRows(matches),
    element('p', 'The rehearsal threshold is 65% across at least 6 matches. Counts describe the selected fixture and do not estimate future outcomes.'),
  );
}

function renderPlans(options, plan) {
  const cards = options.map(option => {
    const selected = option.id === plan?.id;
    const card = element('article', '', 'plan' + (selected ? ' selected' : ''));
    card.append(element('div', option.id === 'river' ? 'PRIMARY' : 'FALLBACK', 'overline'),
      element('h3', option.title),
      element('p', 'Reserve ' + option.pick + ' · ' + (option.blocked || 'Available'), option.blocked ? 'caution' : ''),
      element('p', option.action),
      element('p', option.check, 'check'));
    return card;
  });
  find('#plans').replaceChildren(...cards);
}

function renderHistory(latest, changes, liveEvidence, selectedPlan) {
  const elements = [];
  if (changes.length) {
    const breakpoint = element('div', '', 'breakpoint');
    const savedCount = latest.evidence.count + '/' + latest.evidence.total;
    const nowCount = liveEvidence.count + '/' + liveEvidence.matches.length;
    const transition = latest.title + ' → ' + (selectedPlan?.title ?? 'Coach review');
    breakpoint.append(element('strong', 'Breakpoint · review v' + latest.version),
      element('p', changes.join(' · ')), element('p', transition + ' · evidence ' + savedCount + ' → ' + nowCount));
    if (selectedPlan?.id === latest.contingency?.id && latest.contingency && !latest.contingency.blocked) {
      breakpoint.append(element('p', 'Fallback was available when v' + latest.version + ' was saved.'));
    }
    elements.push(breakpoint);
  }
  for (const item of history.toReversed()) {
    const version = document.createElement('details');
    version.append(element('summary', 'v' + item.version + ' · ' + item.title),
      element('p', 'Reserve ' + item.reserve + ' · ' + item.evidence.count + '/' + item.evidence.total + ' matches · ' + item.evidence.limit),
      ...(item.recommendation && item.recommendation !== item.title ? [element('p', 'Recommendation at save: ' + item.recommendation)] : []),
      element('p', item.reason), element('p', item.action), element('p', item.check),
      element('p', 'Opener: ' + item.response + ' · Ban: ' + item.ban),
      ...(item.contingency ? [element('p', 'Fallback: ' + item.contingency.title + ' · reserve ' + item.contingency.pick)] : []),
      ...(item.fallbackBlocked ? [element('p', 'Fallback unavailable: ' + item.fallbackBlocked, 'caution')] : []),
      ...(item.changes?.length ? [element('p', 'Revision: ' + item.changes.join(' · '))] : []),
      element('p', item.note ? 'Coach’s note: ' + item.note : 'No coach’s note'),
      element('p', item.createdAt + ' · ' + item.datasetVersion + ' · ' + item.ruleVersion),
      renderRows(item.evidence.rows));
    elements.push(version);
  }
  find('#history').replaceChildren(...(elements.length ? elements : [element('p', 'Save a handoff to freeze the recommendation, source matches and any coaching dissent.')]));
  find('#export').disabled = !latest;
}

function renderCoachStatus(choice, selection, latest) {
  const savedPrefix = selection.saved ? 'Saved v' + latest.version + ' · ' : '';
  find('#choice-status').textContent = choice
    ? selection.message || savedPrefix + 'Coach selected ' + selection.plan.title + '.'
    : '';
}

function render() {
  const configuration = inputs();
  const { window, response, ban, choice } = configuration;
  for (const option of find('#first-ban').options) {
    option.disabled = Boolean(availability(option.value, response, '', scenario.prior, scenario.opponent));
  }
  for (const option of find('#response').options) option.disabled = option.value === ban;
  const recommendation = decide(configuration, scenario.rows, scenario.prior, scenario.opponent);
  const { evidence, options, plan, reason } = recommendation;
  const latest = history.at(-1);
  const selection = coachChoice(recommendation, configuration, latest);
  for (const option of options) {
    find('#choice').querySelector('option[value=' + option.id + ']').disabled = Boolean(option.blocked);
  }
  renderCoachStatus(choice, selection, latest);
  const carried = Object.values(scenario.prior).flat().length;
  const locks = carried + Number(response !== responses[0]) + Number(ban !== 'No ban');
  find('#locks').textContent = locks + ' unavailable picks · ' + carried + ' carried from Game 1';
  renderEvidence(evidence);
  const changes = changesSince(latest, { window, response, ban, choice, plan: plan?.id ?? null });
  const savedBlock = latest && options.find(option => option.id === latest.plan)?.blocked;
  if (savedBlock) changes.push('Saved pick unavailable: ' + savedBlock);
  const headline = plan?.title ?? 'Coach review required';
  find('#decision').replaceChildren(
    element('strong', headline),
    element('p', reason),
    ...(changes.length ? [element('a', 'Review handoff breakpoint ↓', 'jump')] : []),
  );
  find('#decision a')?.setAttribute('href', '#ledger-title');
  find('#save').disabled = !selection.plan;
  renderPlans(options, selection.plan);
  renderHistory(latest, changes, evidence, selection.plan);
}

for (const input of document.querySelectorAll('select:not(#scenario), input[type=radio]')) {
  input.addEventListener('change', () => {
    find('#status').textContent = '';
    render();
  });
}
find('#note').addEventListener('input', () => {
  find('#status').textContent = '';
  const configuration = inputs();
  const latest = history.at(-1);
  const selection = coachChoice(decide(configuration, scenario.rows, scenario.prior, scenario.opponent), configuration, latest);
  if (find('#save').disabled !== !selection.plan) render();
  else renderCoachStatus(configuration.choice, selection, latest);
});

find('#save').addEventListener('click', () => {
  const handoff = makeHandoff(inputs(), history.at(-1), new Date().toISOString(), scenario);
  if (!handoff) return;
  history.push(handoff);
  try {
    if (storageAvailable) localStorage.setItem(historyKey(scenario), JSON.stringify(history));
  } catch {
    storageAvailable = false;
  }
  render();
  find('#status').textContent = 'Saved v' + handoff.version + (storageAvailable ? '.' : ' for this tab only. Browser storage is unavailable.');
});

find('#export').addEventListener('click', () => {
  const latest = history.at(-1);
  if (!latest) return;
  const href = URL.createObjectURL(new Blob([JSON.stringify(latest, null, 2)], { type: 'application/json' }));
  const link = element('a');
  link.href = href;
  link.download = 'draft-handoff-' + scenario.id + '-v' + latest.version + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
});

find('#scenario').addEventListener('change', event => {
  const next = scenarios.find(item => item.id === event.target.value);
  if (!next) return;
  try {
    if (storageAvailable) localStorage.setItem(selectionKey, next.id);
  } catch {
    storageAvailable = false;
  }
  activateScenario(next);
});

activateScenario(scenario);
