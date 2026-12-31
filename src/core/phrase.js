import { artForKind, unsafeWords } from './judge.js';

const plainWords = /^[\p{L}\p{M}\p{Nd}]+(?: +[\p{L}\p{M}\p{Nd}]+)*(?![\s\S])/u;
const letters = /\p{L}/u;
const hindi = /\p{Script_Extensions=Devanagari}/u;
const latin = /\p{Script_Extensions=Latin}/u;
const timeWords = /\b(?:\d+\s*(?:am|pm|oclock)|noon|midnight)\b|बजे/u;
const linkWords = /\b(?:https?|www|mailto|ftp|dot (?:com|org|net|io|in))\b/i;
const personalClaim = /\b(?:i (?:am|feel|slept|ate|had|have)|my (?:health|mood))\b|मैंने|मुझे|मैं खुश|मैं उदास/u;
const tokens = (value) => value.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
const numbers = (value) => value.normalize('NFKC').replace(/[०-९]/g, (digit) => '०१२३४५६७८९'.indexOf(digit))
  .match(/\p{Nd}+/gu) ?? [];

export function plainLine(value, limit = 40) {
  return typeof value === 'string' && value.length <= limit * 2 && [...value].length <= limit &&
    plainWords.test(value) && letters.test(value);
}

const ordinary = new Set(tokens('with ke saath के साथ a my the and for family friend friends project team class study work call meeting lunch dinner train travel to group दोस्त मित्र परिवार घरवालों बात काम पढ़ाई क्लास बैठक खाना'));
const genericEnglish = /\bwith (?:a friend|family)(?: |$)/u;
const genericHindi = /(?:^| )(?:दोस्त|मित्र|परिवार|घरवालों) के साथ(?: |$)/u;
const together = /\bwith\b|\bke saath\b|(?:^| )के साथ(?= |$)/u;
const hindiSounds = Object.fromEntries([
  ['कखक़ख़', 'k'], ['गघग़', 'g'], ['ङञणन', 'n'], ['चछ', 'c'], ['जझज़', 'j'],
  ['टठतथ', 't'], ['डढदध', 'd'], ['पफफ़', 'p'], ['बभ', 'b'],
  ['म', 'm'], ['यय़', 'y'], ['रड़ढ़', 'r'], ['लळ', 'l'], ['व', 'v'], ['सशष', 's'], ['ह', 'h'],
].flatMap(([characters, sound]) => [...characters].map((character) => [character, sound])));

function nameSound(word) {
  const bare = word.normalize('NFD').replace(/\p{M}/gu, '');
  if (hindi.test(bare[0])) return [...bare].map((character) => hindiSounds[character] ?? '').join('');
  return bare.replace(/ao$/u, 'av').replace(/ch/g, 'c').replace(/sh/g, 's').replace(/([kgjtdpb])h/g, '$1')
    .replace(/f/g, 'p').replace(/w/g, 'v').replace(/[aeiou]/g, '').replace(/(.)\1+/g, '$1');
}

function companionNames(title) {
  const value = title.normalize('NFC').toLowerCase();
  const names = [
    ...[...value.matchAll(/\bwith\s+([^;!?]+)/gu)].flatMap((match) =>
      tokens(match[1]).join(' ').split(/ (?:at|from|on|for|about|in) /u)[0].split(' ')),
    ...[...value.matchAll(/([\p{L}\p{M}]+(?: +[\p{L}\p{M}]+){0,2}) +(?:ke saath\b|के साथ(?= |$))/gu)]
      .flatMap((match) => tokens(match[1])),
  ];
  return new Set(names.filter((word) => word && !ordinary.has(word)));
}

function checksFor(title) {
  const permittedNumbers = new Set(numbers(title));
  const names = companionNames(title);
  const sounds = new Set([...names].map(nameSound).filter((sound) => sound.length >= 2));
  return (line, limit = 40) => {
    if (!plainLine(line, limit) || !numbers(line).every((number) => permittedNumbers.has(number))) return false;
    const value = line.normalize('NFC').toLowerCase().replace(/ +/g, ' ');
    return !unsafeWords(value) && !timeWords.test(value) && !linkWords.test(value) && !personalClaim.test(value) &&
      !tokens(value).some((word) => names.has(word) || sounds.has(nameSound(word))) &&
      (!together.test(value) || !together.test(value.replace(genericEnglish, ' ').replace(genericHindi, ' ')));
  };
}

function inScript(line, script) {
  return [...line].every((character) => !letters.test(character) && !/\p{M}/u.test(character) || script.test(character)) &&
    [...line].some((character) => letters.test(character) && script.test(character));
}

export function checkedPhrase(answer, title) {
  if (!answer || !['share', 'ask', 'hold'].includes(answer.action) ||
      typeof answer.kind !== 'string' || !Object.hasOwn(artForKind, answer.kind)) return null;
  const safe = checksFor(title);
  const reason = safe(answer.reason, 60) && answer.reason.toLowerCase() !== title.toLowerCase() ? answer.reason : null;
  const lines = safe(answer.hi) && inScript(answer.hi, hindi) && safe(answer.en) && inScript(answer.en, latin)
    ? [answer.hi, answer.en] : null;
  return { action: answer.action, key: answer.kind, reason, lines };
}

export function repeatsTitle(line, title) {
  const normalize = (value) => value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{Nd}]+/gu)?.join(' ');
  const original = normalize(title);
  return Boolean(original && ` ${normalize(line)} `.includes(` ${original} `));
}

export function checkedHindi(line, ownerWords) {
  return checksFor(ownerWords)(line) && inScript(line, hindi);
}
