import { seeded } from './styles.js';
import { plainLine } from './phrase.js';

export const labels = Object.freeze({
  exam: ['परीक्षा', 'Exam'],
  office: ['दफ़्तर', 'Office'],
  travel: ['सफ़र', 'Travel'],
  gym: ['जिम', 'Gym'],
  hackathon: ['हैकाथॉन का काम', 'Hackathon work'],
  free: ['फ़ुर्सत का दिन', 'Free day'],
  lunch: ['दोस्त के साथ खाना', 'Lunch with a friend'],
  dinner: ['दोस्त के साथ रात का खाना', 'Dinner with a friend'],
});

const fixed = Object.freeze({
  greeting: ['सुप्रभात', 'Good morning'],
  greetingShubh: ['शुभ प्रभात', 'Good morning'],
  greetingNamaste: ['नमस्ते', 'Good morning'],
  quiet: ['आप मेरे ख़यालों में हैं।', 'Thinking of you.'],
  ate: ['मैंने खाना खा लिया।', 'I ate.'],
  ateFruit: ['मैंने फल खाए।', 'I ate some fruit.'],
  ateLunch: ['मैंने दोपहर का खाना खा लिया।', 'I ate lunch.'],
  ateSnack: ['मैंने थोड़ा नाश्ता कर लिया।', 'I had a snack.'],
  sample: ['काल्पनिक कार्ड', 'Made up card'],
  draft: ['आपकी मंज़ूरी के लिए', 'For your approval'],
  sent: ['Garv के रोबोट ने बनाया। Garv ने भेजा।', 'Made by Garv’s robot. Sent by Garv.'],
});
export const mealNotes = Object.freeze({ fruit: 'ateFruit', lunch: 'ateLunch', snack: 'ateSnack' });
const clock = /^([01]\d|2[0-3]):([0-5]\d)$/;
const formatTime = new Intl.NumberFormat('hi-IN', { useGrouping: false });
const greetings = ['greeting', 'greetingShubh', 'greetingNamaste'];

function translations(source, preview = false) {
  if (source?.kind === 'message' && Object.hasOwn(fixed, source.key)) return [fixed[source.key]];
  const known = source?.kind === 'plan' && Object.hasOwn(labels, source.key);
  const written = source?.kind === 'phrased' && source.approval === 'owner' || preview && source?.kind === 'suggestion';
  const words = known ? labels[source.key] : written ? source.words : null;
  if (!Array.isArray(words) || words.length !== 2 || written && !words.every((word) => plainLine(word))) return [];
  const [hi, en] = words;
  if (source.time === '') return [[hi, en]];
  const match = clock.exec(source.time);
  if (!match) return [];
  const hour = Number(match[1]);
  const minutes = match[2] === '00' ? '' : `:${match[2]}`;
  const time = `${formatTime.format(hour % 12 || 12)}${minutes}`;
  const part = hour < 4 ? 'रात' : hour < 12 ? 'सुबह' : hour < 16 ? 'दोपहर' : hour < 20 ? 'शाम' : 'रात';
  const english = `${time} ${hour < 12 ? 'AM' : 'PM'}`;
  return [
    [`${part} ${time} बजे ${hi}`, `${en} at ${english}`],
    [`${hi} ${part} ${time} बजे`, `${english} · ${en}`],
  ];
}

export function pair(source, variant = 0) {
  return sourcedLines(source, translations(source)[variant]);
}

function sourcedLines(source, words) {
  return words ? words.map((text, i) => ({ lang: i === 0 ? 'hi' : 'en', text, source: source.id })) : [];
}

export function proposalPair(source) {
  return source?.kind === 'suggestion' ? sourcedLines(source, translations(source, true)[0]) : [];
}

export function approveWords(proposal) {
  return { ...proposal, kind: 'phrased', approval: 'owner' };
}

export function message(key, id = `copy.${key}`) {
  return { id, kind: 'message', key };
}

export function makeCard(fact, { quiet = false, stamp = 'draft', seed } = {}) {
  const greeting = quiet || seed === undefined ? greetings[0] : greetings[Math.floor(seeded(`greeting:${seed}`)() * greetings.length)];
  const sources = {
    greeting: message(greeting),
    fact: quiet ? message('quiet', 'owner.quiet') : fact?.kind === 'suggestion' ? null : fact ?? null,
    stamp: message(stamp),
  };
  const proposal = !quiet && fact?.kind === 'suggestion' ? fact : null;
  return { sources, ...(proposal ? { proposal } : {}), card: {
    greeting: pair(sources.greeting), fact: proposal ? proposalPair(proposal) : pair(sources.fact), stamp: pair(sources.stamp),
  } };
}

function matches(lines, source, words) {
  return typeof source?.id === 'string' && source.id.length > 0 && Array.isArray(lines) && lines.length === 2 &&
    lines.every((line, i) => line && Object.keys(line).length === 3 && line.lang === (i === 0 ? 'hi' : 'en') &&
      line.source === source.id && line.text === words[i]);
}

export function validateCard(card, approved) {
  const fields = ['greeting', 'fact', 'stamp'];
  if (!card || !approved || Object.keys(card).length !== fields.length) return false;
  return fields.every((field) => {
    if (!Object.hasOwn(card, field)) return false;
    const lines = card[field];
    const source = approved[field];
    if (!Array.isArray(lines)) return false;
    if (field === 'fact' && source === null) return lines.length === 0;
    return translations(source).some((words) => matches(lines, source, words));
  });
}

export function validateDraft({ card, sources, proposal }) {
  if (!proposal) return validateCard(card, sources);
  return proposal.kind === 'suggestion' && sources?.fact === null && sources.stamp?.key === 'draft' &&
    card && Object.hasOwn(card, 'fact') && matches(card.fact, proposal, translations(proposal, true)[0] ?? []) &&
    validateCard({ ...card, fact: [] }, sources);
}
