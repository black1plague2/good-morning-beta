import { mkdir, writeFile } from 'node:fs/promises';
import { renderCard, escapeText, width, height } from '../src/card/render.js';
import { styles } from '../src/core/styles.js';
import { makeCard, validateCard } from '../src/core/words.js';

const out = new URL('../out/', import.meta.url);
const facts = [['exam', '11:00'], ['travel', '08:30'], ['office', '09:00'], ['free', ''],
  ['lunch', '13:00'], ['gym', '07:00'], ['dinner', '19:30']];

function sample(style, [key, time]) {
  const fact = { id: 'sample.plan', kind: 'plan', key, time };
  const { card, sources } = makeCard(fact, { quiet: style === 'quiet', stamp: 'sample', seed: style });
  if (!validateCard(card, sources)) throw new Error('Invalid sample card');
  return { card, svg: renderCard(card, { style, seed: 'sample' }) };
}

if (process.argv.includes('--readme')) {
  await writeFile(new URL('../docs/example.svg', import.meta.url), sample('gulab', facts[0]).svg);
  process.stdout.write('Wrote the made up README card.\n');
} else {
  await writeSamples();
}

async function writeSamples() {
  await mkdir(out, { recursive: true });
  const tiles = [];
  for (const [index, [style, hi, en]] of [...styles, ['quiet', 'सादा कार्ड', 'Quiet card']].entries()) {
    const { card, svg } = sample(style, facts[index % facts.length]);
    await writeFile(new URL(`${style}.svg`, out), svg);
    tiles.push(`<figure><img alt="${escapeText(card.fact.map((line) => line.text).join(' '))}" width="${width}" height="${height}" src="./${style}.svg">
      <figcaption><span lang="hi">${escapeText(hi)}</span><span>${escapeText(en)}</span></figcaption></figure>`);
  }

  await writeFile(new URL('contact-sheet.html', out), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Good Morning Beta cards</title><style>
  * { box-sizing: border-box; }
  body { margin: auto; width: min(100% - 2rem, 78rem); padding: 1.5rem 0; background: #f4effa; color: #291c35;
    font-family: "Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", "Mangal", sans-serif; }
  main { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 1rem; }
  figure { margin: 0; padding: .6rem; background: #fffcff; border: 1px solid #d2c3dd; }
  img { width: 100%; height: auto; display: block; }
  figcaption { display: grid; gap: .1rem; padding-top: .6rem; }
  h1 { font-family: Georgia, serif; }
</style></head><body><h1>Good Morning Beta cards</h1><main>${tiles.join('')}</main></body></html>`);
  process.stdout.write(`Wrote ${tiles.length} cards and the contact sheet.\n`);
}
