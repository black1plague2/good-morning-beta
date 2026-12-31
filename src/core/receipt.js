import { labels, mealNotes, pair } from './words.js';

export function receipt(decisions, shown, learned = [], quiet = false, extra = null) {
  const groups = [
    { label: 'Shared', items: [] },
    { label: 'Held back', items: [] },
    { label: 'Asked first', items: [] },
    { label: 'Learned', items: learned.map(({ key, action }) =>
      `${labels[key]?.[1] ?? key}. ${action === 'hold' ? 'Keep private' :
        ['lunch', 'dinner'].includes(key) ? 'Share as a meal with a friend' : 'Allow this kind of plan'}`) },
  ];
  for (const decision of decisions) {
    const { id, action, reason, fact, askedFirst } = decision;
    if (id === shown && fact?.kind === 'suggestion') groups[2].items.push('Suggested words are waiting for approval');
    else if (id === shown) groups[0].items.push(pair(fact)[1].text);
    else if (action === 'share') groups[1].items.push(quiet ? 'Quiet card chosen' : 'Another plan was chosen');
    else groups[action === 'hold' ? 1 : 2].items.push(reason);
    if (action !== 'ask' && askedFirst) groups[2].items.push(askedFirst);
  }
  if (extra?.kind === 'message' && ['ate', ...Object.values(mealNotes)].includes(extra.key) && extra.id === shown) {
    groups[0].items.push(pair(extra)[1].text);
  }
  if (extra?.kind === 'phrased' && extra.id === shown && !decisions.some(({ id }) => id === shown)) {
    groups[0].items.push(pair(extra)[1].text);
  }
  return groups.map((group) => ({ ...group, count: group.items.length }));
}
