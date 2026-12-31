import { receipt } from '../core/receipt.js';
import { styles } from '../core/styles.js';
import { labels, pair, proposalPair, validateDraft } from '../core/words.js';
import { artForKind } from '../core/judge.js';

const button = (text, data) => ({ text, data });
const styleName = (key) => styles.find(([id]) => id === key)?.[2] ?? 'Quiet card';
const short = (id) => id?.split('.')[1];
const pending = 'Words suggested by the agent are waiting for approval.';
const accepted = 'Words suggested by the agent, approved by you.';

export function canPick(decision) {
  return Boolean(decision?.fact && (decision.action === 'share' ||
    (decision.action === 'ask' && !decision.modelRestricted)));
}

function receiptText(groups) {
  return groups.map(({ label, count, items }) => {
    const reasons = [...new Set(items)];
    const details = reasons.slice(0, 3).join('. ');
    return `${label} ${count}${details ? `. ${details}.` : ''}${reasons.length > 3 ? ' More in the plan list.' : ''}`;
  }).join('\n');
}

export function ownerDraft(current, learned, change = false) {
  const act = (text, key) => button(text, `d:${current.revision}:${key}`);
  const { card, sources, proposal } = current.draft;
  if (!validateDraft(current.draft)) throw new Error('Invalid draft');
  const groups = receipt(current.decisions, current.quiet ? null : current.chosen, learned, current.quiet, sources.fact);
  const source = sources.fact?.id;
  if (change) {
    const choices = current.decisions.filter(({ fact }) => fact).slice(0, 8);
    const rows = choices.map((decision) => {
      const { fact } = decision;
      const id = short(decision.id);
      const wording = fact.origin === 'agent';
      const label = wording ? fact.key : labels[fact.key][1];
      const line = (wording && fact.kind === 'suggestion' ? proposalPair(fact) : pair(fact))[1].text;
      const allow = canPick(decision) && (wording ? Object.hasOwn(artForKind, fact.key) &&
        fact.key !== 'other' && !decision.kindAllowed : decision.action === 'ask');
      return [
        ...(canPick(decision) ? [act(`${fact.kind === 'suggestion' ? 'Review' : 'Use'} ${line}`, `pick.${id}`)] : []),
        ...(label === 'other' ? [] : [act(`Keep ${label.toLowerCase()} private`, `hide.${id}`)]),
        ...(allow ? [act('Always allow', `always.${id}`)] : []),
      ];
    });
    return {
      day: current.day,
      text: [current.quiet ? 'A quiet card is ready. You can keep a plan private.' : 'Choose a plan, change the style or use a greeting.',
        ...(current.decisions.length > 8 ? ['Use /pick with a plan number for more plans.'] : []),
        ...choices.map((decision) => `Plan ${short(decision.id)}. ${decision.reason}.`.replace('?.', '?')),
      ].join('\n'),
      buttons: [...rows, ...(current.ate ? [[act('Use my meal reply', 'ate')]] : []),
        [act('Greeting only', 'greet'), act('Next style', 'style')],
        [act('Quiet card', 'quiet'), act('Back', 'back')]],
    };
  }
  const missing = current.decisions.filter(({ noSafeWords }) => noSafeWords).length;
  return {
    day: current.day,
    text: [
      current.quiet ? 'Would you like to send a quiet card today?' : `Your card today. ${styleName(current.style)}.`,
      ...card.fact.map((line) => line.text),
      ...(current.unreadRecurring ? [`I could not read ${current.unreadRecurring} repeating ${current.unreadRecurring === 1 ? 'event' : 'events'}`] : []),
      ...(current.modelFailed ? ['I could not get words from the agent. I used the words already available.'] : []),
      ...(missing ? [missing === 1 ? '1 plan had no safe words.' : `${missing} plans had no safe words.`] : []),
      ...(proposal ? [pending] : sources.fact?.origin === 'agent' ? [accepted] :
        source ? [source === 'owner.say' ? 'Source for both lines. Words you wrote.' :
        source.startsWith('event.') ? `Source for both lines. Calendar plan ${short(source)}.` :
        source === 'owner.quiet' ? 'Source for both lines. Your quiet card choice.' : 'Source for both lines. Your reply.'] : []),
      receiptText(groups),
    ].join('\n').replaceAll('?.', '?'),
    picture: { ...current.draft, style: current.quiet ? 'quiet' : current.style, seed: current.day },
    buttons: [[act('Approve', 'approve'), act('Change it', 'change')],
      ...(proposal ? [[act('Use these words', 'words')]] : []),
      [act('Quiet card', 'quiet'), act('Skip', 'skip'), act('Pause', 'pause')]],
  };
}

export function tapMessage(tap) {
  const text = { eat: 'Eat something', proud: 'Proud of you', call: 'Call me' }[tap.type];
  return {
    text: `A parent tapped ${text}.`,
    ...(tap.type === 'eat' ? { buttons: [[button('I ate', `ate:${tap.id}`)]] } : {}),
  };
}
