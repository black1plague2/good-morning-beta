import { judge } from '../src/core/judge.js';
import { receipt } from '../src/core/receipt.js';
import { makeCard, message } from '../src/core/words.js';

export const publicPlans = ['exam', 'office', 'travel', 'gym', 'free'];
export const publicTimes = ['07:00', '09:00', '11:00', '13:30', '16:00', '18:30', '20:00'];

export function makeExample(plan, time) {
  const key = publicPlans.includes(plan) ? plan : 'exam';
  const safeTime = publicTimes.includes(time) ? time : '11:00';
  return makeCard({ id: 'sample.plan', kind: 'plan', key, time: key === 'free' ? '' : safeTime },
    { stamp: 'sample', seed: `${key}.${safeTime}` });
}

const morning = (name, style, titles, note, options = {}) => {
  const { chosen = 'event.1', learned = [], rules = {}, ate = false } = options;
  const { decisions, quiet } = judge(titles.map((title) => {
    const hour = title.startsWith('Dinner') ? 19 : 11;
    return { title, start: `2026-12-27T${hour}:00:00+05:30`, end: `2026-12-27T${hour + 1}:00:00+05:30` };
  }), rules);
  const fact = quiet.length ? null : ate ? message('ate', 'sample.owner.ate') :
    decisions.find(({ id, action }) => id === chosen && action === 'share')?.fact;
  return {
    name, note, style, ...makeCard(fact, { quiet: Boolean(quiet.length), stamp: 'sample', seed: name }),
    receipt: receipt(decisions, fact?.id, learned, Boolean(quiet.length), fact),
  };
};

export const week = [
  morning('Monday', 'gulab', ['Exam', 'Bank loan', 'Dinner with Rumi'], 'An exam fit on the card. Dinner needed a question.'),
  morning('Tuesday', 'chai', ['Office', 'Gym'], 'Garv asked to keep gym plans private.', { learned: [{ key: 'gym', action: 'hold' }], rules: { gym: 'hold' } }),
  morning('Wednesday', 'titli', ['Travel', 'Gym'], 'The gym rule still held.', { rules: { gym: 'hold' } }),
  morning('Thursday', 'quiet', ['Hospital', 'Office'], 'Garv chose the quiet card.'),
  morning('Friday', 'genda', ['Office https://example.invalid'], 'Garv chose a greeting. A parent tapped Eat something.'),
  morning('Saturday', 'teddy', [], 'Garv tapped I ate. Only that answer went on the card.', { ate: true }),
  morning('Sunday', 'indradhanush', ['Free day'], 'There was time to take it easy.'),
];
