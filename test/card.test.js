import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderCard } from '../src/card/render.js';
import { styles } from '../src/core/styles.js';
import { makeCard } from '../src/core/words.js';

const draft = makeCard({ id: 'event.1', kind: 'plan', key: 'exam', time: '11:00' }, { stamp: 'sample' }).card;

function assertXml(xml) {
  const stack = [];
  const pieces = xml.match(/<[^<>]*>|[^<>]+/g);
  assert.equal(pieces.join(''), xml);
  for (const part of pieces) {
    assert.doesNotMatch(part, /&(?!amp;|lt;|gt;|quot;|apos;)/);
    if (!part.startsWith('<')) {
      assert.ok(stack.length || !part.trim());
      continue;
    }
    const match = /^<(\/?)([\w:-]+)((?:\s+[\w:-]+="[^"]*")*\s*)(\/?)>$/.exec(part);
    assert.ok(match, part);
    if (match[1]) assert.equal(stack.pop(), match[2]);
    else if (!match[4]) stack.push(match[2]);
  }
  assert.deepEqual(stack, []);
}

test('All ten styles and the quiet style produce distinct well formed SVG', () => {
  const cards = [...styles, ['quiet']].map(([style]) => renderCard(draft, { style, seed: 27 }));
  assert.equal(new Set(cards).size, 11);
  for (const svg of cards) {
    assert.match(svg, /^<svg.*width="1080" height="1350"/);
    assert.match(svg, /सुबह 11 बजे परीक्षा/);
    assert.match(svg, /fill="#fff"/);
    assert.ok(Buffer.byteLength(svg) < 600_000);
    assert.doesNotMatch(svg, /<foreignObject|\b(?:href|xlink:href)="(?!#)/);
    assertXml(svg);
  }
});

test('The ten festive cards give the greeting and plaque different compositions', () => {
  const cards = styles.map(([style]) => renderCard(draft, { style, seed: 27 }));
  const headings = cards.map((svg) => /<g transform="([^"]+)" font-weight="900"/.exec(svg)[1]);
  const plaques = cards.map((svg) => /<g transform="([^"]+)">\s*<rect x="109" y="942"/.exec(svg)[1]);
  assert.equal(new Set(headings).size, 10);
  assert.equal(new Set(plaques).size, 10);
  assert.match(cards[1], /V1360 H-42Z/);
  assert.match(cards[6], /M23 0 V/);
});

test('Ribbons and plaques leave room for the main rainbow, dove and scroll artwork', () => {
  const geometry = [
    ['indradhanush', /translate\(-11 15\) scale\(1.02\)/, 495 * 1.02 + 15, 810 * 1.02 + 15],
    ['kabootar', /translate\(20 4\)/, 468 + 4, 844 + 4],
    ['scroll', /translate\(-54 -59\) scale\(1.1\)/, 495 * 1.1 - 59, 850 * 1.1 - 59],
  ];
  for (const [style, transform, artTop, artBottom] of geometry) {
    const svg = renderCard(draft, { style });
    const [, ribbonY, ribbonSize] = /translate\(\d+ (\d+)\) scale\(([.\d]+)\) translate\(-540 0\)" font-weight="900"/.exec(svg);
    const [, plaqueY, plaqueSize] = /translate\(\d+ (\d+)\) scale\(([.\d]+)\) translate\(-540 -1039\)"/.exec(svg);
    assert.match(svg, transform);
    assert.ok(+ribbonY + 410 * +ribbonSize < artTop, style);
    assert.ok(+plaqueY - 114 * +plaqueSize > artBottom, style);
  }
  const teddy = renderCard(draft, { style: 'teddy' });
  assert.match(teddy, /translate\(540 647\) rotate\(0\) scale\(3.3\)/);
  assert.match(teddy, /translate\(540 186\) rotate\(0\) scale\(0.68\)"><g transform="translate\(-540 0\)">/);
  assert.match(teddy, /cx="540" cy="600"/);
  assert.match(teddy, /translate\(540 756\)/);
});

test('Quiet wording and the sender’s fixed meal replies use neutral Hindi', () => {
  const getHindi = (svg) => [...svg.matchAll(/<text[^>]+xml:lang="hi"[^>]*>([^<]*)<\/text>/g)].map(([, line]) => line);
  const quiet = renderCard(makeCard(null, { quiet: true }).card, { style: 'quiet' });
  assert.ok(getHindi(quiet).includes('आप मेरे ख़यालों में हैं।'));
  for (const [key, expected] of [
    ['ate', 'मैंने खाना खा लिया।'], ['ateFruit', 'मैंने फल खाए।'],
    ['ateLunch', 'मैंने दोपहर का खाना खा लिया।'], ['ateSnack', 'मैंने थोड़ा नाश्ता कर लिया।'],
  ]) {
    const { card } = makeCard({ id: 'owner.ate', kind: 'message', key });
    assert.ok(getHindi(renderCard(card)).includes(expected));
  }
});

test('Still is the default and motion follows the visitor preference', () => {
  const still = renderCard(draft, { seed: 'a' });
  assert.equal(still, renderCard(draft, { seed: 'a' }));
  assert.notEqual(still, renderCard(draft, { seed: 'b' }));
  assert.doesNotMatch(still, /animation:/);
  const animated = renderCard(draft, { animate: true });
  assert.match(animated, /prefers-reduced-motion: reduce/);
  assert.equal([...animated.matchAll(/class="drift"/g)].length, 2);
  assert.doesNotMatch(renderCard(draft, { animate: true, style: 'quiet' }), /animation:/);
  assertXml(animated);
});

test('Long lines fit their plaque and input cannot add SVG markup', () => {
  const nasty = `<script>alert("&")</script> ' \u0000 \ud800`;
  const card = { ...draft, fact: [
    { ...draft.fact[0], text: 'लंबी बात '.repeat(200) + nasty },
    { ...draft.fact[1], text: 'Park and play '.repeat(300) + nasty },
  ] };
  const svg = renderCard(card);
  assertXml(svg);
  assert.doesNotMatch(svg, /<script|\u0000/);
  assert.match(svg, /&lt;script&gt;alert\(&quot;&amp;&quot;\)/);
  assert.equal([...svg.matchAll(/textLength="790" lengthAdjust="spacingAndGlyphs"/g)].length, 2);
  assert.match(svg, /clip-path="url\(#plaque\)"/);
});
