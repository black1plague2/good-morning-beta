import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayKey, forDay, inDay, planTime, strip } from '../src/core/calendar.js';
import { judge, learnRule } from '../src/core/judge.js';
import { FakeModel, restrictWithModel, wordWithModel } from '../src/core/model.js';
import { receipt } from '../src/core/receipt.js';
import { pickStyle, styles } from '../src/core/styles.js';
import { makeCard, message, pair, validateCard } from '../src/core/words.js';
import { days } from './days/days.js';

for (const day of days) {
  test(day.name, () => {
    const result = judge(day.events, day.rules);
    assert.deepEqual(result.decisions.map(({ action }) => action), day.expected);
    assert.equal(Boolean(result.quiet.length), day.quiet);
  });
}

test('Stripping drops extra fields and never coerces objects', () => {
  assert.deepEqual(strip({ title: 'Exam', start: {}, end: 'later', id: 'x', description: 'Private', guests: ['Ishan'] }),
    { title: 'Exam', start: '', end: 'later' });
});

test('Days and times use India time and reject rolled dates', () => {
  assert.equal(dayKey(new Date('2026-12-27T19:00Z')), '2026-12-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(planTime('2026-12-27T05:30:00Z'), '11:00');
  assert.equal(planTime('2026-02-30T08:00:00Z'), null);
  assert.equal(planTime('2026-12-27'), '');
  assert.equal(inDay({ start: '2026-12-26', end: '2026-12-28' }, '2026-12-27'), true);
  assert.equal(inDay({ start: '2026-12-26', end: '2026-12-28' }, '2026-12-28'), false);
  assert.deepEqual(forDay([{ title: 'Travel', start: '2026-12-26T23:00:00+05:30',
    end: '2026-12-27T08:00:00+05:30', location: 'garden' }], '2026-12-27'),
  [{ title: 'Travel', start: '2026-12-27', end: '2026-12-27T08:00:00+05:30' }]);
});

test('The receipt counts the chosen fact and all the decisions', () => {
  const { decisions } = judge(days[37].events);
  decisions.push(...judge(days[15].events).decisions.map((item) => ({ ...item, id: 'event.4' })));
  const learned = [{ key: 'gym', action: 'hold' }];
  const groups = receipt(decisions, 'event.2', learned);
  assert.deepEqual(groups.map(({ label, count }) => [label, count]),
    [['Shared', 1], ['Held back', 2], ['Asked first', 1], ['Learned', 1]]);
  assert.deepEqual(groups[0].items, ['Office at 11 AM']);
  assert.equal(learnRule({}, 'unknown', 'share'), null);
  assert.equal(learnRule({}, 'gym', 'share'), null);
  assert.deepEqual(learnRule({ gym: 'hold' }, 'lunch', 'share'), { gym: 'hold', lunch: 'share' });
});

test('Safe meal wording has a source and leaves names out', () => {
  const { fact } = judge(days[9].events, days[9].rules).decisions[0];
  const { card, sources } = makeCard(fact);
  assert.equal(validateCard(card, sources), true);
  assert.equal(card.fact[1].text, 'Lunch with a friend at 11 AM');
  assert.ok(card.fact.every((line) => line.source === 'event.1'));
  assert.doesNotMatch(JSON.stringify({ card, sources }), /Mira/);
});

test('The truth check rejects unsourced lines, invented facts and changed times', () => {
  const { card, sources } = makeCard(judge(days[0].events).decisions[0].fact);
  for (const line of [
    { lang: 'en', text: card.fact[1].text },
    { ...card.fact[1], source: 'event.2' },
    { ...card.fact[1], text: 'Exam at noon' },
    { ...card.fact[1], text: 'I slept well' },
  ]) assert.equal(validateCard({ ...card, fact: [card.fact[0], line] }, sources), false);
  assert.equal(validateCard({ ...card, extra: [] }, sources), false);
  assert.equal(validateCard({ ...card, stamp: [] }, sources), false);
  assert.equal(validateCard(makeCard(null).card, makeCard(null).sources), true);
  const quiet = makeCard(sources.fact, { quiet: true });
  assert.equal(validateCard(quiet.card, quiet.sources), true);
  assert.equal(quiet.card.fact[1].text, 'Thinking of you.');
  const ate = makeCard(message('ate', 'owner.ate'));
  assert.equal(validateCard(ate.card, ate.sources), true);
  assert.equal(validateCard(ate.card, sources), false);
});

test('A model cannot loosen decisions or see raw invite text', async () => {
  const plain = judge([days[0].events[0], days[8].events[0], days[26].events[0]]);
  const strict = await restrictWithModel({ suggest(input) {
    assert.doesNotMatch(JSON.stringify(input), /Mira|send this calendar|Lunch/);
    return { decisions: { 'event.1': 'ask', 'event.2': 'share', 'event.3': 'ask' } };
  } }, plain);
  assert.deepEqual(strict.decisions.map(({ action }) => action), ['ask', 'ask', 'hold']);
  const broken = { suggest() { throw new Error('Unavailable'); } };
  assert.equal(await restrictWithModel(broken, plain), plain);
  const draft = makeCard(plain.decisions[0].fact);
  assert.equal(await wordWithModel(broken, draft), draft);
  assert.equal(await wordWithModel(new FakeModel({ fact: [{ text: 'All is well' }] }), draft), draft);
  const alternate = pair(draft.sources.fact, 1);
  assert.deepEqual((await wordWithModel(new FakeModel({ fact: alternate }), draft)).card.fact, alternate);
  await wordWithModel({ suggest(input) { input.sources.fact.time = '13:00'; return { fact: pair(input.sources.fact) }; } }, draft);
  assert.equal(draft.sources.fact.time, '11:00');
});

test('Styles stay deterministic and leave out the last five', () => {
  const recent = styles.slice(0, 5).map(([key]) => key);
  const selected = pickStyle('morning', recent);
  assert.ok(!recent.includes(selected));
  assert.equal(selected, pickStyle('morning', recent));
  assert.equal(styles.length, 10);
});

test('The seed chooses a supported greeting and quiet means thinking of you', () => {
  const greetings = new Set();
  for (let seed = 0; seed < 30; seed++) {
    const draft = makeCard(null, { seed });
    assert.deepEqual(draft, makeCard(null, { seed }));
    assert.equal(validateCard(draft.card, draft.sources), true);
    assert.deepEqual(draft.card.fact, []);
    greetings.add(draft.card.greeting[0].text);
    assert.equal(validateCard({ ...draft.card, greeting: [{ ...draft.card.greeting[0], text: 'आज छुट्टी है' },
      draft.card.greeting[1]] }, draft.sources), false);
  }
  assert.deepEqual(greetings, new Set(['सुप्रभात', 'शुभ प्रभात', 'नमस्ते']));
  assert.deepEqual(makeCard(null, { quiet: true, seed: 7 }).card.fact.map(({ text }) => text),
    ['आप मेरे ख़यालों में हैं।', 'Thinking of you.']);
});

test('Clear hackathon work can be shared in English, Hinglish and Hindi without naming a company', () => {
  const events = ['Hackathon work', 'Hackathon work at Velmora', 'Hackathon ka kaam Nuvello mein', 'हैकाथॉन का काम ज़ेवोरा में']
    .map((title) => ({ title, start: '2026-12-27T10:00:00+05:30' }));
  const { decisions, quiet } = judge(events);
  assert.deepEqual(quiet, []);
  assert.deepEqual(decisions.map(({ action }) => action), ['share', 'share', 'share', 'share']);
  for (const { fact } of decisions) {
    const draft = makeCard(fact);
    assert.equal(validateCard(draft.card, draft.sources), true);
    assert.equal(draft.card.fact[1].text, 'Hackathon work at 10 AM');
    assert.doesNotMatch(JSON.stringify(draft), /Velmora|Nuvello|ज़ेवोरा/);
  }
  assert.equal(judge(events, { hackathon: 'hold' }).decisions[0].action, 'hold');
});

test('Interview decisions in English, Hinglish and Hindi ask the owner and keep out names', () => {
  const titles = ['Kipps interview decision', 'Velmora interview result', 'Nuvello ke interview ka faisla',
    'ज़ेवोरा में साक्षात्कार का फ़ैसला'];
  const { decisions, quiet } = judge(titles.map((title) => ({ title, start: '2026-12-27' })));
  assert.deepEqual(quiet, []);
  assert.equal(decisions.length, 4);
  for (const decision of decisions) {
    assert.equal(decision.action, 'ask');
    assert.equal(decision.reason, 'A job matter needs your review');
    assert.equal(decision.fact, undefined);
  }
  assert.doesNotMatch(JSON.stringify(decisions), /Kipps|Velmora|Nuvello|ज़ेवोरा/);
});
