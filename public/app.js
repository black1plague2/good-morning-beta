import { renderCard, width, height } from '../src/card/render.js';
import { styles } from '../src/core/styles.js';
import { validateCard } from '../src/core/words.js';
import { makeExample, week } from './examples.js';

const $ = (id) => document.getElementById(id);
const img = $('card');
const time = $('time');
const style = $('style');
const motion = $('motion');
const buttons = [...$('plans').querySelectorAll('button')];
const save = $('save');
const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
let plan = 'exam';
let previewUrl;

const svgUrl = (svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
const linesOf = (card) => [...card.greeting, ...card.fact, ...card.stamp];
const alt = (card) => linesOf(card).map((line) => line.text).join('. ');
const seed = () => `public.${plan}.${time.value}`;

function transcript(card) {
  return linesOf(card).map(({ text, lang }) => {
    const line = element('span', text);
    line.lang = lang;
    return line;
  });
}

function draw(announce = true) {
  const { card, sources } = makeExample(plan, time.value);
  if (!validateCard(card, sources)) return;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = svgUrl(renderCard(card, { style: style.value, seed: seed(), animate: motion.checked && !reducedMotion?.matches }));
  img.src = previewUrl;
  img.alt = alt(card);
  img.hidden = false;
  $('card-copy').replaceChildren(...transcript(card));
  time.disabled = plan === 'free';
  const name = style.selectedOptions[0].textContent;
  $('style-name').textContent = name;
  if (announce) {
    $('status-hi').textContent = card.fact[0].text;
    $('status').textContent = `${card.fact[1].text}. ${name}.`;
  }
}

function download(url, extension) {
  const link = document.createElement('a');
  link.href = url;
  link.download = `good-morning.${extension}`;
  document.body.append(link);
  link.click();
  link.remove();
}

async function savePicture() {
  const { card, sources } = makeExample(plan, time.value);
  if (!validateCard(card, sources)) return;
  const url = svgUrl(renderCard(card, { style: style.value, seed: seed() }));
  save.disabled = true;
  $('status-hi').textContent = '';
  try {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(picture, 0, 0);
    const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error();
    const downloadUrl = URL.createObjectURL(png);
    download(downloadUrl, 'png');
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 15_000);
    $('status').textContent = 'Picture ready to save.';
  } catch {
    download(url, 'svg');
    $('status').textContent = 'Your SVG picture is ready to save.';
  } finally {
    save.disabled = false;
    setTimeout(() => URL.revokeObjectURL(url), 15_000);
  }
}

function element(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

style.replaceChildren(...styles.map(([value, , name]) => new Option(name, value)));
for (const button of buttons) {
  button.addEventListener('click', () => {
    plan = button.dataset.plan;
    for (const choice of buttons) choice.setAttribute('aria-pressed', String(choice === button));
    draw();
  });
}
for (const input of [time, style, motion]) input.addEventListener('change', () => draw());
reducedMotion?.addEventListener?.('change', () => draw(false));
save.addEventListener('click', savePicture);
save.disabled = false;
draw(false);

function prepareWeek() {
  const gallery = $('gallery');
  const pictures = [];
  for (const { card, sources, name, style, note, receipt } of week) {
    if (!validateCard(card, sources)) continue;
    const tile = element('article', '', 'morning');
    const picture = document.createElement('img');
    picture.width = width;
    picture.height = height;
    picture.loading = 'lazy';
    picture.alt = alt(card);
    picture.setAttribute('aria-hidden', 'true');
    picture.hidden = true;
    pictures.push(() => {
      picture.addEventListener('load', () => URL.revokeObjectURL(picture.src), { once: true });
      picture.src = svgUrl(renderCard(card, { style, seed: name }));
      picture.hidden = false;
    });
    const copy = element('div', '', 'spoken');
    copy.append(...transcript(card));
    const slip = element('div', '', 'slip');
    const counts = document.createElement('dl');
    for (const { label, count } of receipt) {
      const row = document.createElement('div');
      row.append(element('dt', label), element('dd', count));
      counts.append(row);
    }
    slip.append(counts, element('p', note));
    tile.append(element('h3', name), picture, copy, slip);
    gallery.append(tile);
  }
  return () => pictures.forEach((drawPicture) => drawPicture());
}

const drawWeek = prepareWeek();
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
    observer.disconnect();
    drawWeek();
  }, { rootMargin: '200px' });
  observer.observe($('week'));
} else {
  drawWeek();
}
