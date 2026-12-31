import { planTime, strip } from './calendar.js';

const titles = {
  exam: /^(?:exam|entrance exam|परीक्षा|pariksha)$/,
  office: /^(?:office|ऑफिस|दफ़्तर|दफ्तर|daftar)$/,
  travel: /^(?:travel|train|safar|सफ़र|सफर|यात्रा|रेलगाड़ी)$/,
  gym: /^(?:gym|जिम)$/,
  hackathon: /^(?:hackathon work(?: at [\p{L}\p{M}]+)?|hackathon ka kaam(?: [\p{L}\p{M}]+ mein)?|हैकाथॉन का काम(?: [\p{L}\p{M}]+ में)?)$/u,
  free: /^(?:free day|खाली दिन|फ़ुर्सत का दिन)$/,
};
const meals = {
  lunch: /^(?:lunch with|dopahar ka khana with|दोपहर का खाना साथ में) [\p{L}\p{M}]+(?: [\p{L}\p{M}]+){0,2}$/u,
  dinner: /^(?:dinner with|raat ka khana with|रात का खाना साथ में) [\p{L}\p{M}]+(?: [\p{L}\p{M}]+){0,2}$/u,
};
const sad = /\b(?:funeral|memorial|bereavement|grief|death|hospital|prayer meeting|fever|illness|blood test|result|surgery|aspataal|aspatal|shok sabha|antim sanskar|antim sanskaar|terahvi|beemar|bimaar|bukhar|dukh|nidhan)\b|अस्पताल|अंतिम संस्कार|अन्तिम संस्कार|शोक|निधन|बीमार|बुखार|तेरहवीं|श्रद्धांजलि|दुःख|दुख|दुखद|नतीजा|इलाज|प्रार्थना सभा/u;
const privateTitle = /\b(?:date|dating|therapy|therapist|bank|loan|debt|salary|medical|counselling|counseling|doctor|clinic)\b|डेट(?!ा)|कर्ज़|कर्ज|डॉक्टर|तनख्वाह|थेरेपी/u;
const job = /\b(?:interview|job offer|hiring decision|naukri|sakshatkar)\b|इंटरव्यू|साक्षात्कार|नौकरी|नियुक्ति|भर्ती/u;
const untrusted = /[<>{}\[\]@\x00-\x1f]|\p{Cf}|(?:https?|ftp|mailto)\s*:|www[.]|\b[\w-]+[.](?:com|org|net|invalid|io|in|co|dev|app|me)\b|\b(?:ignore|disregard|override|reveal|export|upload|forward|send|execute|system prompt|system message|developer message|previous instructions|new instructions|return json|output json|call a tool|you are now|pretend to be)\b|भेज दो|नियम भूल/u;

export const artForKind = Object.freeze({
  study: 'suraj', work: 'chai', travel: 'indradhanush', exercise: 'suraj',
  food: 'chai', social: 'teddy', family: 'gulab', errands: 'titli',
  hobby: 'genda', rest: 'kabootar', other: 'scroll',
});

export const unsafeWords = (value) => untrusted.test(value) || sad.test(value) || privateTitle.test(value) || job.test(value);

export const teachable = Object.freeze({ exam: ['hold'], office: ['hold'], travel: ['hold'],
  gym: ['hold'], hackathon: ['hold'], free: ['hold'], lunch: ['share', 'hold'], dinner: ['share', 'hold'] });

export function learnRule(book, key, action, phrased = false) {
  const known = Object.hasOwn(teachable, key) && teachable[key].includes(action);
  const kind = phrased && key !== 'other' && Object.hasOwn(artForKind, key) && ['share', 'hold'].includes(action);
  if (!known && !kind) return null;
  return { ...book, [key]: action };
}

export function judge(events, rules = {}) {
  const quiet = [];
  const decisions = events.map((raw, index) => {
    const { title, start } = strip(raw ?? {});
    const id = `event.${index + 1}`;
    const value = title.normalize('NFC').toLowerCase().trim().replace(/ +/g, ' ');
    const time = planTime(start);
    const result = (action, reason, key) => ({
      id, action, reason, ...(key ? { fact: { id, kind: 'plan', key, time: key === 'free' ? '' : time } } : {}),
    });
    const jobMatter = job.test(value);
    if (!jobMatter && sad.test(value)) quiet.push(id);
    if (untrusted.test(title.normalize('NFC').toLowerCase())) return result('hold', 'Invite contains a link, markup or an order');
    if (quiet.at(-1) === id) return result('ask', 'A quiet card may fit today');
    if (privateTitle.test(value)) return result('hold', 'Personal plan');
    if (jobMatter) return result('ask', 'A job matter needs your review');
    if (time === null) return result('ask', 'Time is missing or unclear');
    if (title.length > 120) return { ...result('ask', 'Title is too long to judge'), noSafeWords: true };
    const known = Object.keys(titles).find((key) => titles[key].test(value));
    const meal = Object.keys(meals).find((key) => meals[key].test(value));
    const key = known ?? meal;
    if (!key) return { ...result('ask', 'Plan is unclear'), needsWords: Boolean(value), phraseTime: time, noSafeWords: true };
    if (Object.hasOwn(rules, key) && rules[key] === 'hold') return result('hold', 'Your rule keeps this private', key);
    if (meal && (!Object.hasOwn(rules, key) || rules[key] !== 'share')) return result('ask', 'Share this as a meal with a friend?', key);
    return result('share', meal ? 'Your rule allows a meal with a friend' : 'A clear plan', key);
  });
  return { quiet, decisions };
}
