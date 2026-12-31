import { escapeText } from '../card/render.js';

const buttons = [
  ['eat', '🍊', 'कुछ खा लो', 'Eat something'],
  ['proud', '✿', 'शाबाश बेटा', 'Proud of you'],
  ['call', '☎', 'फ़ोन करो', 'Call me'],
];

export function parentPage(link, view, atTap = false) {
  const root = atTap ? '.' : `./${escapeText(link)}`;
  const hidden = `<input type="hidden" name="form" value="${escapeText(view.form)}">`;
  const phrases = {
    undone: ['संदेश वापस ले लिया।', 'Tap undone.'],
    late: ['संदेश वापस लेने का समय निकल गया।', 'The time to undo has passed.'],
    recorded: ['आपका संदेश दर्ज हो गया।', 'Your tap was recorded.'],
    limit: ['आज के पाँच संदेश भेज दिए।', 'You used all five taps today.'],
    invalid: ['पेज फिर से खोलकर कोशिश करें।', 'Open this page again and try.'],
  };
  const feedback = view.active ? ['बटन दब गया। चाहें तो वापस लें।', 'Tap recorded. You can still undo it.'] : phrases[view.status];
  const bilingual = (hi, en) => `<span lang="hi">${escapeText(hi)}</span><span lang="en">${escapeText(en)}</span>`;
  const transcript = view.picture && [
    ...view.picture.card.greeting, ...view.picture.card.fact, ...view.picture.card.stamp,
  ].filter((line, index, lines) => line.text !== lines[index - 1]?.text).map(({ lang, text }) =>
    `<span lang="${lang === 'hi' && /\p{Script=Devanagari}/u.test(text) ? 'hi' : 'en'}">${escapeText(text)}</span>`).join('');
  return `<!doctype html>
<html lang="hi">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title lang="en">Good Morning Beta</title>
<link rel="stylesheet" href="${atTap ? '../../' : '../'}parent.css"></head>
<body><main>
<header><h1>${bilingual('आज का कार्ड', 'Today’s card')}</h1>
<p class="notice">${bilingual('आपके बटन दबाने पर सिर्फ़ गर्व को खबर मिलेगी।', 'Your tap goes to Garv only.')}</p></header>
${feedback ? `<div class="feedback" role="status" tabindex="-1" autofocus>${bilingual(...feedback)}</div>` : ''}
${view.active ? `<div class="petals" aria-hidden="true">${Array.from({ length: 8 }, () => '<i></i>').join('')}</div>
<form method="post" action="${root}/tap">${hidden}<button class="undo" name="undo" value="${escapeText(view.active)}">${bilingual('वापस लें', 'Undo')}</button></form>
<p class="small">${bilingual('संदेश वापस लेने के लिए 10 सेकंड हैं।', 'You have 10 seconds to undo.')}</p>` : ''}
${view.picture ? `<figure><img width="1080" height="1350" src="${root}/card.svg" alt="">
<figcaption>${transcript}</figcaption></figure>` :
    `<p class="empty">${bilingual('आज का कार्ड अभी नहीं आया। किसी दिन कार्ड न भी आए, तब भी आप अपना प्यार भेज सकते हैं।',
      'There is no card yet today. Some days there may be no card, and you can still send a little love.')}</p>`}
<h2>${bilingual('गर्व को संदेश भेजें', 'Send Garv a message')}</h2>
<form class="press" method="post" action="${root}/tap">${hidden}
${buttons.map(([key, icon, hi, en]) => `<button name="tap" value="${key}" class="${key}" ${view.remaining ? '' : 'disabled'}>
<span class="icon" aria-hidden="true">${icon}</span><span>${bilingual(hi, en)}</span></button>`).join('')}
</form>
<p class="small">${bilingual(`आज ${view.remaining} संदेश बाकी।`, `${view.remaining} taps left today.`)}</p>
</main></body></html>`;
}
