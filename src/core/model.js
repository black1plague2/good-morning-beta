import { validateCard } from './words.js';
import { checkedHindi, checkedPhrase, repeatsTitle } from './phrase.js';
import { modelTimeout } from './cli-model.js';

export class FakeModel {
  constructor(answer = {}) { this.answer = answer; }
  async suggest() { return this.answer; }
}

const stricter = { share: ['ask', 'hold'], ask: ['hold'], hold: [] };

function restrict(decision, changes) {
  const action = changes && Object.hasOwn(changes, decision.id) ? changes[decision.id] : null;
  if (!stricter[decision.action].includes(action)) return decision;
  return { ...decision, action, modelRestricted: true, reason: 'Extra privacy check' };
}

function modelDecisions(decisions) {
  return decisions.map(({ id, action, fact }) => ({ id, action, ...(action === 'share' ? { fact } : {}) }));
}

async function askWithin(model, input, timeout) {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('Model timed out'));
        controller.abort();
      }, timeout);
    });
    return await Promise.race([deadline, Promise.resolve().then(() => model.suggest(input, controller.signal))]);
  } finally {
    clearTimeout(timer);
  }
}

export async function suggestPhrases(model, events, judgement, timeout = modelTimeout) {
  if (!model) return {};
  const plans = judgement.decisions.flatMap(({ id, needsWords, phraseTime }, index) =>
    needsWords ? [{ id, strangerTitle: events[index].title, time: phraseTime }] : []);
  if (!plans.length && !judgement.decisions.some(({ fact }) => fact)) return {};
  try {
    const input = structuredClone({ task: 'phrase', plans, decisions: modelDecisions(judgement.decisions) });
    const answer = await askWithin(model, input, timeout);
    if (!answer || typeof answer !== 'object' || Array.isArray(answer) ||
        (plans.length && (!answer.phrases || typeof answer.phrases !== 'object' || Array.isArray(answer.phrases)))) {
      throw new Error('Model reply is missing');
    }
    const proposals = Object.fromEntries(plans.map(({ id, strangerTitle }) =>
      [id, checkedPhrase(Object.hasOwn(answer.phrases, id) ? answer.phrases[id] : null, strangerTitle)]));
    return { proposals, decisions: answer.decisions,
      failed: plans.some(({ id }) => !Object.hasOwn(answer.phrases, id)) };
  } catch {
    return { failed: true };
  }
}

export function applyPhrases(judgement, rules, suggestions, events) {
  return judgement.decisions.map(({ needsWords, phraseTime, ...decision }, index) => {
    const strict = restrict(decision, suggestions.decisions);
    const proposal = needsWords && suggestions.proposals?.[decision.id];
    if (!proposal || strict.action === 'hold') return strict;
    const rule = Object.hasOwn(rules, proposal.key) ? rules[proposal.key] : null;
    if (rule === 'hold' || proposal.action === 'hold') {
      return { ...decision, action: 'hold', noSafeWords: false,
        reason: rule === 'hold' ? 'Your rule keeps this private' : 'The agent kept this plan private' };
    }
    // The preview is saved for the owner. Keep the original calendar label out of it.
    const title = events?.[index]?.title;
    if (!proposal.lines || title && proposal.lines.some((line) => repeatsTitle(line, title))) return strict;
    const action = rule === 'share' ? 'share' : proposal.action;
    return { ...decision, action, noSafeWords: false,
      reason: rule === 'share' ? 'Your rule allows this kind of plan' : 'The agent suggested words for this plan',
      kindAllowed: rule === 'share',
      fact: { id: decision.id, kind: 'suggestion', origin: 'agent', key: proposal.key, time: phraseTime, words: proposal.lines } };
  });
}

export async function suggestHindi(model, words, timeout = modelTimeout) {
  try {
    const answer = await askWithin(model, { task: 'phrase', ownerWords: words }, timeout);
    return checkedHindi(answer?.hi, words) ? answer.hi : null;
  } catch {
    return null;
  }
}

export async function restrictWithModel(model, judgement) {
  if (!model) return judgement;
  try {
    const answer = await model.suggest({ task: 'decisions', decisions: structuredClone(modelDecisions(judgement.decisions)) });
    const changes = answer?.decisions && typeof answer.decisions === 'object' ? answer.decisions : {};
    return { ...judgement, decisions: judgement.decisions.map((decision) => restrict(decision, changes)) };
  } catch {
    return judgement;
  }
}

export async function wordWithModel(model, draft) {
  if (!model || draft.sources.fact?.kind !== 'plan') return draft;
  try {
    const result = await model.suggest(structuredClone({ task: 'wording', card: draft.card, sources: draft.sources }));
    const candidate = { ...draft.card, fact: structuredClone(result?.fact) };
    if (validateCard(candidate, draft.sources)) return { ...draft, card: candidate };
  } catch {
    // The rule based card is ready even when the model fails.
  }
  return draft;
}
