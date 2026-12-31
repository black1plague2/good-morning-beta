import { seeded } from '../core/styles.js';
import { decorations, flowerDefinitions, heroes, palette, smallFlower, sparkle } from './art.js';

export const width = 1080;
export const height = 1350;
const fonts = "'Noto Sans Devanagari','Nirmala UI','Kohinoor Devanagari','Mangal',sans-serif";
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('hi', { granularity: 'grapheme' }) : null;

const layouts = {
  gulab: { heading: [540, 34, .97], plaque: [540, 0, 1], hero: '', frame: '#ffb7d5' },
  suraj: { heading: [540, 33, 1.04], plaque: [540, 23, 1.01], hero: '', frame: '#fff09e' },
  chai: { heading: [555, 1, .99], plaque: [555, 13, 1], hero: 'translate(-129 37)', frame: '#ffcc86' },
  kabootar: { heading: [540, 27, .9], plaque: [540, 14, 1], hero: 'translate(20 4)', frame: '#bdeaff' },
  indradhanush: { heading: [540, 39, .91], plaque: [540, -30, 1], hero: 'translate(-11 15) scale(1.02)', frame: '#ffd4fb' },
  titli: { heading: [525, 12, 1], plaque: [555, -14, .96], hero: 'translate(0 18) rotate(-4 540 640)', frame: '#d8ff95' },
  genda: { heading: [540, 237, .99], plaque: [540, 7, 1.01], hero: '', frame: '#ffe359' },
  scroll: { heading: [510, 25, .98], plaque: [540, -6, .87], hero: 'translate(-54 -59) scale(1.1)', frame: '#ffca84' },
  teddy: { heading: [540, 4, .99], plaque: [540, -19, .9], hero: '', frame: '#ffb3d2' },
  naya: { heading: [540, 81, .89], plaque: [540, -15, .99], hero: '', frame: '#adf6ff' },
};

export function escapeText(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
  return String(value ?? '').replace(/[\uD800-\uDFFF\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/gu, '�')
    .replace(/[&<>"']/g, (char) => entities[char]);
}

function letters(line, y, maxWidth, maxSize, fill, attributes = '') {
  if (!line?.text) return '';
  const text = String(line.text).replace(/\s+/g, ' ').trim();
  const segments = graphemes ? Array.from(graphemes.segment(text), ({ segment }) => segment) : [...text];
  const units = segments.reduce((sum, segment) => {
    if (segment === ' ') return sum + .37;
    if (/\p{Script=Devanagari}/u.test(segment)) return sum + .49 + [...segment].length * .27;
    return sum + (/[MW@%\p{Extended_Pictographic}]/u.test(segment) ? .94 : .65);
  }, 0);
  const minimum = Math.min(30, maxSize);
  const size = Math.max(minimum, Math.min(maxSize, Math.floor(maxWidth / (units || 1))));
  const squeeze = size * units > maxWidth ? `textLength="${maxWidth}" lengthAdjust="spacingAndGlyphs"` : '';
  const language = line.lang === 'hi' && /\p{Script=Devanagari}/u.test(text) ? 'hi' : 'en';
  return `<text x="540" y="${y}" xml:lang="${language}" text-anchor="middle" font-size="${size}" fill="${fill}" ${squeeze} ${attributes}>${escapeText(text)}</text>`;
}

function definitions([edge, base, flare, light], animate) {
  return `<defs>
    <radialGradient id="background" cx="50%" cy="43%" r="69%">
      <stop stop-color="${light}"/><stop offset=".26" stop-color="${flare}"/><stop offset=".58" stop-color="${base}"/><stop offset="1" stop-color="${edge}"/>
    </radialGradient>
    <linearGradient id="gold" x2=".8" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#fff8d6"/><stop offset=".24" stop-color="#ffdf58"/><stop offset=".53" stop-color="#ff9b18"/><stop offset=".75" stop-color="#a94000"/><stop offset="1" stop-color="#ffe370"/>
    </linearGradient>
    <linearGradient id="rainbow" x2="1" y2=".7">
      <stop stop-color="#fff27a"/><stop offset=".13" stop-color="#ffcf2c"/><stop offset=".30" stop-color="#ff91e3"/>
      <stop offset=".48" stop-color="#fff5b3"/><stop offset=".67" stop-color="#bafa5d"/><stop offset=".84" stop-color="#78efff"/><stop offset="1" stop-color="#ffd0fb"/>
    </linearGradient>
    <linearGradient id="ribbon" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="${light}"/><stop offset=".14" stop-color="${flare}"/><stop offset=".46" stop-color="${base}"/><stop offset=".48" stop-color="${edge}"/><stop offset="1" stop-color="${base}"/>
    </linearGradient>
    <linearGradient id="roseLip" x2=".55" y2="1">
      <stop stop-color="#fff0c5"/><stop offset=".25" stop-color="#ffacba"/><stop offset=".54" stop-color="#ff698d"/><stop offset="1" stop-color="#ce2455"/>
    </linearGradient>
    <linearGradient id="gendaLight" x1="0" y1="1" x2="0" y2="0">
      <stop stop-color="#d86100"/><stop offset=".7" stop-color="#ffae08"/><stop offset="1" stop-color="#fff179"/>
    </linearGradient>
    <linearGradient id="gendaDeep" x1="0" y1="1" x2="0" y2="0">
      <stop stop-color="#be3800"/><stop offset=".65" stop-color="#f47800"/><stop offset="1" stop-color="#ffcd35"/>
    </linearGradient>
    <linearGradient id="distantHill" x2=".25" y2="1">
      <stop stop-color="#ffe774"/><stop offset=".26" stop-color="#9ac447"/><stop offset="1" stop-color="#145b44"/>
    </linearGradient>
    <radialGradient id="rose" cx=".32" cy=".2" r=".84">
      <stop stop-color="#fff0b5"/><stop offset=".23" stop-color="#ff73b3"/><stop offset=".52" stop-color="#ff2e93"/><stop offset=".76" stop-color="#e8112d"/><stop offset="1" stop-color="#730126"/>
    </radialGradient>
    <linearGradient id="pearl" x2=".4" y2="1">
      <stop stop-color="#fff"/><stop offset=".48" stop-color="#fff6d6"/><stop offset="1" stop-color="#b9a9ec"/>
    </linearGradient>
    <linearGradient id="leaf" x2="1" y2=".6">
      <stop stop-color="#4e672b"/><stop offset=".39" stop-color="#19c24a"/><stop offset=".61" stop-color="#a8e13b"/><stop offset="1" stop-color="#0b553d"/>
    </linearGradient>
    <radialGradient id="fur" cx=".4" cy=".28" r=".76">
      <stop stop-color="#fff0c6"/><stop offset=".5" stop-color="#e7a766"/><stop offset="1" stop-color="#a44f38"/>
    </radialGradient>
    <pattern id="specks" width="44" height="44" patternUnits="userSpaceOnUse">
      <circle cx="5" cy="7" r="1.6" fill="#fff5ad" opacity=".55"/><circle cx="25" cy="25" r="1" fill="#fff" opacity=".68"/>
    </pattern>
    <radialGradient id="orb"><stop stop-color="#fffdf0" stop-opacity=".94"/><stop offset=".37" stop-color="${light}" stop-opacity=".64"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>
    <filter id="glow" x="-.15" y="-.65" width="1.3" height="2.3"><feGaussianBlur stdDeviation="7"/></filter>
    <clipPath id="plaque"><rect x="118" y="934" width="844" height="209" rx="34"/></clipPath>
    ${flowerDefinitions}
  </defs>${animate ? `<style>
    .drift { animation: morning-drift 3s ease-in-out infinite; transform-origin: center; }
    @keyframes morning-drift { 0%, 100% { opacity: .55; transform: translateY(0); } 50% { opacity: 1; transform: translateY(-9px); } }
    @media (prefers-reduced-motion: reduce) { .drift { animation: none; } }
  </style>` : ''}`;
}

function border(color) {
  const corner = `<path d="M0 125 Q0 0 125 0 M14 101 Q14 14 102 14 M21 68 Q32 17 80 30 Q45 31 47 59 Q49 82 23 89 M62 19 Q101 55 122 22 Q114 60 80 49" fill="none" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/>
    <circle cx="34" cy="34" r="8" fill="#fff7c7"/>`;
  return `<rect x="19" y="19" width="1042" height="1312" rx="55" fill="none" stroke="#4a0010" stroke-width="24"/>
    <rect x="25" y="25" width="1030" height="1300" rx="50" fill="none" stroke="url(#gold)" stroke-width="8"/>
    <rect x="39" y="39" width="1002" height="1272" rx="43" fill="none" stroke="${color}" stroke-width="9" stroke-dasharray="1 16" stroke-linecap="round"/>
    <rect x="50" y="50" width="980" height="1250" rx="37" fill="none" stroke="#fff5a8" stroke-width="3" stroke-dasharray="2 9"/>
    <rect x="61" y="61" width="958" height="1228" rx="33" fill="none" stroke="url(#gold)" stroke-width="3"/>
    ${[[64, 64, 1, 1], [1016, 64, -1, 1], [64, 1286, 1, -1], [1016, 1286, -1, -1]]
      .map(([x, y, sx, sy]) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">${corner}</g>`).join('')}`;
}

function glitter(random, animate, color, confetti = false) {
  const groups = [[], [], []];
  for (let i = 0; i < 264; i++) {
    const edge = i < 56;
    const x = Math.round(edge ? (i % 2 ? 37 : 1043) + random() * 21 - 10 : 48 + random() * 984);
    const y = Math.round(38 + random() * 1274);
    const size = Math.round(3 + random() * (i % 7 === 0 ? 31 : 9));
    const ink = i % 2 ? '#fffbd7' : color;
    let mark = `<circle r="${(size / 3).toFixed(1)}" fill="${ink}"/>`;
    if (i % 7 === 0) mark = `<circle r="${size}" fill="url(#orb)"/>${sparkle(Math.round(size * 1.22), ink)}`;
    else if (i % 5 === 0) mark = `<circle r="${size * 2}" fill="url(#orb)" opacity=".63"/>`;
    else if (confetti && i % 3 === 0) mark = `<path d="M0 10 C-22 -1 -8 -18 0 -8 C8 -18 22 -1 0 10Z" fill="${ink}" transform="rotate(${i % 73 - 36})"/>`;
    else if (i % 3 === 0) mark = sparkle(size, ink);
    groups[i % 3].push(`<g transform="translate(${x} ${y})" opacity="${(.39 + random() * .6).toFixed(2)}">${mark}</g>`);
  }
  return groups.map((marks, i) => `<g${animate && i < 2 ? ` class="drift" style="animation-delay:${i * -1.5}s"` : ''}>${marks.join('')}</g>`).join('');
}

function heading(lines, [x, y, scale]) {
  const ribbon = 'M104 129 Q295 154 540 106 Q791 59 976 123 L946 340 Q771 297 540 362 Q297 420 127 355Z';
  const title = (line, index) => {
    const baseline = index ? 306 : 221;
    const stroke = (color, amount) => `stroke="${color}" stroke-width="${amount}" stroke-linejoin="round"`;
    const text = (move, fill, attrs) => letters(line, baseline + move, index ? 742 : 772, index ? 77 : 128,
      fill, `${attrs}${index ? ' font-style="italic"' : ''}`);
    return `<g filter="url(#glow)">${text(2, '#fff5bd', stroke('#fff5bd', 26))}</g>
      ${text(13, '#410328', stroke('#410328', 16))}${text(8, '#870052', stroke('#870052', 12))}
      ${text(0, '#4a0010', stroke('#4a0010', index ? 12 : 16))}
      ${text(0, '#fff0a9', stroke('#fff0a9', 4))}${text(0, 'url(#rainbow)', '')}`;
  };
  return `<g transform="translate(${x} ${y}) scale(${scale}) translate(-540 0)" font-weight="900">
    <path d="M25 178 L149 143 L188 325 L49 366 L75 269Z M1055 156 L938 119 L907 289 L1047 342 L1016 254Z" fill="url(#gold)" stroke="#7d1350" stroke-width="7"/>
    <path d="${ribbon}" fill="#4a0010" transform="translate(0 13)" opacity=".62"/>
    <path d="${ribbon}" fill="url(#ribbon)" stroke="url(#gold)" stroke-width="10"/>
    <path d="M113 147 Q305 172 540 124 Q790 78 965 143 M130 338 Q306 400 540 345 Q778 279 949 327" fill="none" stroke="#fff6b6" stroke-width="3"/>
    ${lines.map(title).join('')}
    <g transform="translate(112 163)">${sparkle(27)}</g><g transform="translate(961 300)">${sparkle(26)}</g>
  </g>`;
}

function plaque(lines, [x, y, scale]) {
  if (!lines.length) return '';
  return `<g transform="translate(${x} ${1039 + y}) scale(${scale}) translate(-540 -1039)">
    <rect x="109" y="942" width="862" height="229" rx="44" fill="#39032b" opacity=".37"/>
    <rect x="109" y="934" width="862" height="229" rx="44" fill="#710d4d" opacity=".54"/>
    <rect x="109" y="925" width="862" height="227" rx="44" fill="url(#gold)" stroke="#fff4c9" stroke-width="4"/>
    <rect x="118" y="934" width="844" height="209" rx="35" fill="#fff"/>
    <rect x="131" y="946" width="818" height="185" rx="26" fill="none" stroke="#efe2cb" stroke-width="2"/>
    <g clip-path="url(#plaque)" font-weight="800">
      ${letters(lines[0], 1028, 790, 72, '#4a0010')}
      ${letters(lines[1], 1103, 790, 65, '#4a0010')}
    </g>
  </g>`;
}

function footer(lines, quiet) {
  if (!lines.length) return '';
  return `<g font-weight="700">
    <rect x="262" y="1178" width="556" height="86" rx="43" fill="${quiet ? '#f3e8d4' : '#fff6d6'}" stroke="${quiet ? '#d6ba9e' : 'url(#gold)'}" stroke-width="3"/>
    ${letters(lines[0], 1214, 500, 31, '#4a0010')}
    ${letters(lines[1], 1248, 500, 27, '#4a0010')}
  </g>`;
}

function quietCard({ greeting, fact, stamp }) {
  return `<rect width="1080" height="1350" fill="#fff6e4"/>
    <rect x="54" y="54" width="972" height="1242" rx="34" fill="none" stroke="#dbc0a7" stroke-width="3"/>
    <g font-weight="700">
      ${letters(greeting[0], 430, 854, 105, '#552c32')}
      ${letters(greeting[1], 531, 854, 77, '#552c32')}
    </g>${smallFlower()}
    <rect x="118" y="790" width="844" height="188" rx="37" fill="#fff"/>
    <g font-weight="700">
      ${letters(fact[0], 875, 775, 70, '#552c32')}
      ${letters(fact[1], 944, 775, 65, '#552c32')}
    </g>${footer(stamp, true)}`;
}

export function renderCard(card, { style = 'gulab', seed = '', animate = false } = {}) {
  const key = Object.hasOwn(heroes, style) ? style : 'gulab';
  const quiet = style === 'quiet';
  const random = seeded(`${key}:${seed}`);
  const layout = layouts[key];
  const title = [...card.greeting, ...card.fact, ...card.stamp].map((line) => escapeText(line.text)).join('. ');
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" font-family="${fonts}">
    <title>${title}</title>
    ${quiet ? quietCard(card) : `${definitions(palette[key], animate)}
    <rect width="1080" height="1350" fill="url(#background)"/>
    ${decorations(key)}<rect width="1080" height="1350" fill="url(#specks)"/>
    ${key === 'suraj' ? heroes[key](random) : ''}${border(layout.frame)}
    ${key === 'suraj' ? '' : `<g${layout.hero ? ` transform="${layout.hero}"` : ''}>${heroes[key](random)}</g>`}
    ${glitter(random, animate, layout.frame, key === 'gulab' || key === 'teddy')}
    ${heading(card.greeting, layout.heading)}${plaque(card.fact, layout.plaque)}${footer(card.stamp, false)}`}
  </svg>`;
}
