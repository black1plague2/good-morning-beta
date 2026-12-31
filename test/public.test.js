import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { makeExample, publicPlans, publicTimes, week } from '../public/examples.js';
import { renderCard } from '../src/card/render.js';
import { validateCard } from '../src/core/words.js';

test('Every combination in the maker uses safe made up sources', () => {
  for (const plan of publicPlans) {
    for (const time of publicTimes) {
      const { card, sources } = makeExample(plan, time);
      assert.equal(validateCard(card, sources), true);
      assert.equal(card.stamp[1].text, 'Made up card');
      assert.ok(card.fact.every(({ source }) => source === 'sample.plan'));
      if (plan === 'free') assert.equal(card.fact[1].text, 'Free day');
    }
  }
  assert.deepEqual(makeExample('<script>secret</script>', 'never'), makeExample('exam', '11:00'));
});

test('The seven day wall has truthful cards, visible receipts and a quiet day', () => {
  assert.equal(week.length, 7);
  assert.equal(new Set(week.map(({ name }) => name)).size, 7);
  assert.equal(week.filter(({ style }) => style === 'quiet').length, 1);
  for (const { card, sources, receipt, style } of week) {
    assert.equal(validateCard(card, sources), true);
    assert.match(renderCard(card, { style }), /Made up card/);
    assert.deepEqual(receipt.map(({ label }) => label), ['Shared', 'Held back', 'Asked first', 'Learned']);
    assert.ok(receipt.every(({ count, items }) => count === items.length));
    assert.doesNotMatch(JSON.stringify({ card, sources, receipt }), /Rumi|example.invalid/);
  }
});

test('The public page ships only relative local assets and has no free text field', async () => {
  const [html, js, css] = await Promise.all(['index.html', 'app.js', 'style.css'].map((name) =>
    readFile(new URL(`../public/${name}`, import.meta.url), 'utf8')));
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /href="\.\/style\.css"/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.doesNotMatch(html, /\b(?:href|src)="(?:\/|https?:)|<textarea|<input(?! type="checkbox")/i);
  assert.doesNotMatch(js + css, /\bfetch\s*\(|XMLHttpRequest\b|https?:\/\//);
  assert.match(js, /canvas\.toBlob\(resolve, 'image\/png'\)/);
  assert.match(css, /:focus-visible/);
});

test('Small screens put large plan chips before the preview and optional controls', async () => {
  const [html, css] = await Promise.all(['index.html', 'style.css'].map((name) =>
    readFile(new URL(`../public/${name}`, import.meta.url), 'utf8')));
  assert.match(html, /turns one calendar plan you approve into a glittery Hindi and English card for your family\./);
  assert.match(html, /id="plans"[\s\S]*id="card"[\s\S]*<details>[\s\S]*id="time"/);
  assert.deepEqual([...html.matchAll(/data-plan="([a-z]+)"/g)].map(([, plan]) => plan), publicPlans);
  assert.match(css, /\.chips \{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.chips button, select \{ min-height: 3rem/);
  assert.match(css, /@media \(max-width: 38rem\)[\s\S]*grid-template-areas: "intro" "preview" "controls"/);
  assert.match(css, /@media \(max-width: 22rem\) and \(max-height: 38rem\)[\s\S]*30svh/);
  const widthAt320 = 320 - 2 * 16;
  assert.ok((widthAt320 - 2 * .45 * 16) / 3 >= 48);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ''), /[-\u2010-\u2015]/u);
});

test('One chip selection draws and announces a new card without the gallery or browser', async (t) => {
  class Element {
    listeners = {};
    attributes = {};
    addEventListener(name, listener) { this.listeners[name] = listener; }
    setAttribute(name, value) { this.attributes[name] = value; }
    replaceChildren(...children) { this.selectedOptions = [children[0]]; }
    append(...children) { (this.children ??= []).push(...children); }
  }
  const elements = Object.fromEntries(['card', 'card-copy', 'time', 'style', 'motion', 'save', 'plans', 'style-name',
    'status', 'status-hi', 'week', 'gallery']
    .map((id) => [id, new Element()]));
  const buttons = publicPlans.map((plan) => Object.assign(new Element(), { dataset: { plan } }));
  elements.plans.querySelectorAll = () => buttons;
  elements.time.value = '11:00';
  elements.style.value = 'gulab';
  let observed;
  class Observer { observe(node) { observed = node; } }
  const preference = Object.assign(new Element(), { matches: true });
  const globals = { document: { getElementById: (id) => elements[id], createElement: () => new Element() },
    window: { IntersectionObserver: Observer, matchMedia: () => preference },
    IntersectionObserver: Observer, Option: class { constructor(text) { this.textContent = text; } } };
  const saved = Object.fromEntries(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
    if (elements.card.src) URL.revokeObjectURL(elements.card.src);
  });
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true });
  await import('../public/app.js');
  const first = elements.card.src;
  assert.equal(observed, elements.week);
  assert.equal(elements.card.hidden, false);
  assert.match(elements.card.alt, /Exam at 11 AM/);
  assert.equal(elements['card-copy'].selectedOptions[0].lang, 'hi');
  assert.equal(elements.gallery.children.length, week.length);
  elements.motion.checked = true;
  buttons[2].listeners.click();
  assert.equal(buttons[2].attributes['aria-pressed'], 'true');
  assert.equal(buttons[0].attributes['aria-pressed'], 'false');
  assert.equal(resolveObjectURL(first), undefined);
  assert.match(elements.status.textContent, /Travel at 11 AM/);
  assert.match(await resolveObjectURL(elements.card.src).text(), /Travel at 11 AM/);
  assert.match(elements['status-hi'].textContent, /सुबह 11 बजे सफ़र/);
  assert.doesNotMatch(await resolveObjectURL(elements.card.src).text(), /morning-drift/);
  preference.matches = false;
  preference.listeners.change();
  assert.match(await resolveObjectURL(elements.card.src).text(), /morning-drift/);
  buttons[4].listeners.click();
  assert.equal(elements.time.disabled, true);
  assert.match(elements.card.alt, /Free day/);
  assert.doesNotMatch(elements.card.alt, /11 AM/);
});

test('Every static public asset resolves under a GitHub Pages project path', async () => {
  const base = new URL('https://site.example.invalid/project/');
  const root = new URL('../', import.meta.url);
  const pending = [new URL('public/index.html', base)];
  const seen = new Set();
  while (pending.length) {
    const page = pending.pop();
    if (seen.has(page.href)) continue;
    seen.add(page.href);
    assert.ok(page.href.startsWith(base.href));
    const file = new URL(page.pathname.slice(base.pathname.length), root);
    assert.ok(existsSync(file));
    const source = await readFile(file, 'utf8');
    const links = page.pathname.endsWith('.html') ? [...source.matchAll(/\b(?:href|src)="([^"]+)"/g)] :
      page.pathname.endsWith('.js') ? [...source.matchAll(/^import .* from ['"]([^'"]+)['"]/gm)] : [];
    for (const [, link] of links) {
      assert.match(link, /^(?:#|\.\.?\/)/u);
      if (!link.startsWith('#')) pending.push(new URL(link, page));
    }
  }
  assert.ok(seen.has(new URL('src/card/render.js', base).href));
  assert.ok(existsSync(new URL('.nojekyll', root)));
});
