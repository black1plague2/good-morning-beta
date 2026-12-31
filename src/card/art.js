const ring = (count, fn) => Array.from({ length: count }, (_, i) => fn(Math.round(i * 3600 / count) / 10, i)).join('');
const move = (x, y, size, content, turn = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${size})">${content}</g>`;
const ellipse = (x, y, rx, ry, fill, stroke = '') =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" ${stroke}/>`;
const disc = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const gold = 'url(#gold)';
const rose = 'url(#rose)';
const leaf = 'url(#leaf)';

export const sparkle = (s, fill = '#fff9c5') =>
  path(`M0 -${s} Q2 -2 ${s} 0 Q2 2 0 ${s} Q-2 2 -${s} 0 Q-2 -2 0 -${s}Z`, fill);

function petalRing(count, height, width, fill, offset = 0) {
  return ring(count, (angle) => `<g transform="rotate(${angle + offset})">${path(
    `M0 3 C-${width} -${height * .25} -${width} -${height} 0 -${height} C${width} -${height} ${width} -${height * .25} 0 3Z`,
    fill, 'stroke="#fff4b6" stroke-opacity=".42" stroke-width="1.5"'
  )}</g>`);
}

function flower(petals, fill) {
  return petalRing(petals, 88, 44, fill) + petalRing(petals, 59, 33, fill, 20) +
    petalRing(petals, 34, 18, gold, 10) + disc(0, 0, 12, '#fff5a9', 'stroke="#773100" stroke-width="3"');
}

function bloom() {
  const openPetal = path('M-33 26 C-93 11 -130 -41 -109 -85 C-97 -114 -69 -121 -41 -127 C-12 -143 27 -130 59 -103 C92 -70 72 -25 49 -4 C23 11 -3 7 -33 26Z', rose,
    'stroke="#f76da2" stroke-width="3"') +
    path('M-112 -74 C-83 -103 -72 -90 -48 -99 C-6 -115 24 -113 59 -103 C23 -137 -12 -143 -41 -127 C-69 -121 -101 -111 -112 -74Z', 'url(#roseLip)') +
    path('M-100 -47 C-86 -8 -34 9 -11 0', 'none', 'stroke="#ffbdcc" stroke-width="2" opacity=".7"');
  const cup = path('M-61 9 C-83 -31 -56 -80 -19 -86 C13 -99 61 -65 60 -39 C44 -8 23 22 -24 34Z', rose,
    'stroke="#ff84ab" stroke-width="2"') +
    path('M-60 -35 C-41 -80 16 -91 53 -54 C20 -73 -12 -67 -37 -43 Q-47 -35 -60 -35Z', 'url(#roseLip)');
  return ring(5, (angle, i) => move(0, 0, [.96, 1, .88, 1.02, .92][i], openPetal, angle + 13)) +
    ring(4, (angle, i) => move(1, -3, [.93, 1, .84, .76][i], cup, angle + 48)) +
    path('M-37 21 C-64 -9 -23 -57 12 -50 C58 -39 56 13 23 35 C-6 54 -46 39 -37 21Z', rose) +
    path('M-33 24 C-42 5 -24 -25 -3 -29 C19 -35 38 -20 34 -3 C28 20 9 30 -10 23 C-26 18 -22 -3 -10 -11 C5 -22 22 -11 18 1 C14 12 1 16 -5 9 C-9 4 -4 -1 0 1', 'none',
      'stroke="url(#roseLip)" stroke-width="7" stroke-linecap="round"');
}

function ruffledBloom() {
  return [102, 84, 65, 47, 30, 17].map((length, layer) => ring(15 - layer * 2, (angle) => {
    const petal = path('M-3 3 C-20 -18 -33 -62 -19 -84 Q-26 -97 -14 -100 Q-9 -112 -2 -103 Q6 -112 11 -102 Q26 -105 22 -92 C36 -68 14 -11 -3 3Z',
      layer % 2 ? 'url(#gendaLight)' : 'url(#gendaDeep)', 'stroke="#ffda54" stroke-width="1.7" stroke-opacity=".82"') +
      path('M-11 -88 Q-3 -75 -3 -46 M11 -86 Q8 -67 1 -55', 'none', 'stroke="#ffe290" stroke-width="1.7" opacity=".7"');
    return move(0, 0, length / 100, petal, angle + layer * 17);
  })).join('');
}

function greenery() {
  return path('M0 0 C-36 -64 -21 -132 38 -151 C70 -92 54 -28 0 0Z', leaf,
    'stroke="#f6e17e" stroke-width="3"') +
    path('M4 -9 Q35 -77 37 -136 M19 -44 l-28 -33 M28 -73 l25 -27', 'none',
      'stroke="#d5ff91" stroke-width="3" stroke-linecap="round"');
}

function heart(fill) {
  return path('M0 78 C-30 49 -88 18 -88 -26 C-88 -77 -29 -91 0 -49 C28 -91 88 -77 88 -26 C88 18 30 49 0 78Z',
    fill, 'stroke="#fff2a1" stroke-width="4"');
}

function butterfly(fill) {
  const wings = path('M0 0 C-48 -95 -112 -96 -98 -44 C-83 10 -39 7 0 0 C-52 0 -88 29 -65 53 C-36 79 -6 32 0 0Z',
    fill, 'stroke="#fff2ba" stroke-width="5"') +
    path('M-10 -2 Q-41 -10 -84 -51 M-10 8 Q-36 23 -59 42', 'none', 'stroke="#740021" stroke-width="3"') +
    disc(-75, -43, 6, '#fffec3') + disc(-56, 37, 6, '#fffec3');
  return wings + `<g transform="scale(-1 1)">${wings}</g>` +
    ellipse(0, 9, 6, 28, '#4a0010') +
    path('M-2 -15 Q-6 -33 -20 -34 M2 -15 Q6 -33 20 -34', 'none', 'stroke="#fff5bd" stroke-width="3"');
}

const ray = path('M0 -115 C8 -164 14 -207 0 -254 C-14 -207 -8 -164 0 -115Z', gold,
  'stroke="#fff8c7" stroke-width="2"');
const cloud = path('M-124 20 Q-134 -19 -89 -24 Q-72 -64 -33 -45 Q-6 -100 41 -52 Q85 -66 103 -22 Q151 -14 132 20Z',
  'url(#pearl)', 'stroke="#fff" stroke-width="4"');

export const palette = {
  gulab: ['#4a0010', '#e8112d', '#ff2e93', '#ffe600'],
  suraj: ['#7b1233', '#fa5d16', '#ffb300', '#fff581'],
  chai: ['#471326', '#cf4d17', '#ffa84a', '#fff6d6'],
  kabootar: ['#21116f', '#0057ff', '#a9eaff', '#effaff'],
  indradhanush: ['#421079', '#7a1fd1', '#ff2e93', '#fff19d'],
  titli: ['#0b493a', '#138c5d', '#19c24a', '#fff6a0'],
  genda: ['#591337', '#cf3d06', '#ffb300', '#fff6d6'],
  scroll: ['#39206a', '#7a1fd1', '#c965ff', '#ffdb72'],
  teddy: ['#73184c', '#bd226d', '#ff82ab', '#ffe4ed'],
  naya: ['#181344', '#4032b2', '#a752e9', '#fff58e'],
};

const marigold = '<use xlink:href="#marigold"/>';
const roseBloom = '<use xlink:href="#roseBloom"/>';
export const flowerDefinitions = `<g id="marigold">${ruffledBloom()}</g><g id="roseBloom">${bloom()}</g>`;
const flourish = (x, y, turn) => move(x, y, 1, greenery(), turn);

function bouquet(x, y, size, turn) {
  return move(x, y, size, flourish(-36, -28, -62) + flourish(54, 19, 109) + flourish(12, -10, 43) +
    move(-106, -17, .64, roseBloom, -33) + move(94, -29, .74, roseBloom, 29) +
    move(30, 83, .68, roseBloom, 20) + move(-28, -29, .97, roseBloom, -8), turn);
}

export function sunburst(x, y, count, color, opacity) {
  return move(x, y, 1, ring(count, (angle, i) => path(`M0 0 L${i % 2 ? -156 : -92} -1500 L${i % 2 ? 156 : 92} -1500Z`,
    color, `transform="rotate(${angle})" opacity="${opacity}"`)));
}

export function decorations(style) {
  switch (style) {
    case 'gulab': return path('M0 327 Q420 69 1080 219 M0 358 Q457 108 1080 251 M0 917 Q588 1170 1080 903', 'none',
      'stroke="#ffb9d7" stroke-width="7" opacity=".58"');
    case 'suraj': return sunburst(540, 615, 28, '#fff7a6', .28);
    case 'chai': return path('M38 905 Q54 671 276 655 Q440 665 521 781 Q693 1048 1020 858 M50 965 Q108 733 263 736 Q411 745 495 856 Q730 1131 1003 946',
      'none', 'stroke="#ffe39e" stroke-width="9" opacity=".5"');
    case 'kabootar': return path('M-52 620 C255 103 645 680 1104 206 M-92 687 C269 192 636 733 1093 280', 'none',
      'stroke="#bcf3ff" stroke-width="23" opacity=".35"');
    case 'indradhanush': return path('M-80 671 Q539 -380 1160 671 M-37 693 Q539 -306 1117 693', 'none',
      'stroke="#fff4ac" stroke-width="9" opacity=".56"');
    case 'titli': return path('M54 1180 Q173 840 37 647 Q-23 257 361 36 M1019 17 Q839 342 1028 519 Q1150 857 871 1297', 'none',
      'stroke="#eef88a" stroke-width="14" opacity=".55"');
    case 'genda': return path('M65 45 Q541 530 1014 45 M58 90 Q540 550 1021 90', 'none',
      'stroke="#ffef9a" stroke-width="11" opacity=".55"');
    case 'scroll': return path('M50 482 L540 57 L1030 482 L540 913Z M50 905 L540 480 L1030 905 L540 1327Z', 'none',
      'stroke="#ffc576" stroke-width="9" opacity=".44"');
    case 'naya': return sunburst(540, 485, 30, '#f4b9ff', .19) + sunburst(511, 1084, 24, '#9dfdff', .16);
    default: return '';
  }
}

export const heroes = {
  gulab: () => [
    bouquet(84, 109, 1.27, -21), bouquet(1037, 223, .93, 71), bouquet(977, 1182, 1.35, -26),
    bouquet(82, 1238, .95, 10), bouquet(540, 672, 1.30, -12),
  ].join(''),
  suraj: () => [
    move(540, 638, .8, ring(18, (angle) => `<g transform="rotate(${angle})">${ray}</g>`) +
      disc(0, 0, 113, gold, 'stroke="#fffce3" stroke-width="9"') +
      disc(0, 0, 87, 'none', 'stroke="#fffce3" stroke-opacity=".65" stroke-width="2"')),
    move(155, 694, .92, cloud), move(917, 687, .87, cloud, 4),
    path('M-42 846 C147 627 315 747 504 849 C703 778 897 689 1122 800 V1360 H-42Z', 'url(#distantHill)',
      'stroke="#fbe377" stroke-width="6"'),
    path('M-38 962 C203 745 356 909 517 934 C776 929 882 775 1120 925 V1360 H-38Z', 'url(#leaf)',
      'stroke="#f8d969" stroke-width="6"'),
    path('M715 1350 C629 1203 244 1176 472 1043 C599 972 677 977 634 909 C727 985 623 1020 556 1069 C470 1145 843 1210 898 1350Z',
      'url(#gold)', 'opacity=".63"'),
  ].join(''),
  chai: () => [
    ellipse(536, 798, 253, 65, gold, 'stroke="#fff5c1" stroke-width="7"'),
    ellipse(536, 791, 185, 37, '#ae4519', 'stroke="#fff5c1" stroke-width="4"'),
    path('M672 629 C843 587 835 766 668 745 L677 712 C788 728 798 625 686 662Z', gold,
      'stroke="#fff4c2" stroke-width="5"'),
    path('M351 602 Q365 777 432 792 Q530 825 629 792 Q696 775 710 602Z', 'url(#pearl)',
      'stroke="#fff3ae" stroke-width="7"'),
    ellipse(531, 602, 179, 47, '#fff1ba', 'stroke="#ffce5d" stroke-width="7"'),
    ellipse(531, 609, 160, 29, '#a54b1c'),
    path('M425 535 C357 472 521 465 469 407 M529 538 C459 464 607 467 550 405 M632 539 C567 475 704 472 651 414',
      'none', 'stroke="#fff4d8" stroke-width="14" stroke-linecap="round" opacity=".84"'),
    move(530, 704, .45, heart(rose)),
    move(343, 813, .38, marigold), move(739, 835, .41, marigold),
    move(947, 686, 1.2, petalRing(8, 77, 21, gold) + petalRing(8, 53, 15, rose) + sparkle(24), 28),
    move(1055, 776, .58, marigold), move(909, 788, .55, marigold),
  ].join(''),
  kabootar: () => [
    move(285, 755, .8, cloud), move(773, 775, .85, cloud),
    path('M587 724 Q644 779 722 789 Q684 812 656 807 Q696 831 677 840 Q635 838 575 791 Q439 840 408 709 Q384 660 352 651 Q340 620 371 611 Q417 575 465 643 C496 686 551 679 587 724Z',
      'url(#pearl)', 'stroke="#d9f9ff" stroke-width="6"'),
    path('M448 723 Q593 641 678 468 Q699 522 649 611 Q699 568 721 519 Q756 595 645 696 Q719 651 745 619 Q739 706 590 763 Q517 777 448 723Z',
      'url(#pearl)', 'stroke="#e6f7ff" stroke-width="7"'),
    path('M474 723 Q594 695 662 593 M528 738 Q637 705 686 655', 'none',
      'stroke="#86b5e4" stroke-width="4" stroke-linecap="round"'),
    path('M350 632 l-36 16 37 5Z', gold), disc(384, 632, 6, '#292052'), disc(386, 630, 2, '#fff'),
    move(359, 682, .32, greenery(), -90),
  ].join(''),
  indradhanush: () => [
    ...['#e8112d', '#ffb300', '#ffe600', '#19c24a', '#0057ff', '#7a1fd1'].map((fill, i) => {
      const radius = 245 - i * 27;
      return path(`M${540 - radius} 750 A${radius} ${radius} 0 0 1 ${540 + radius} 750`, 'none',
        `stroke="${fill}" stroke-width="30"`);
    }),
    path('M288 750 A252 252 0 0 1 792 750', 'none', 'stroke="#fff1ad" stroke-width="4"'),
    move(300, 768, 1, cloud), move(766, 772, 1, cloud),
    move(539, 753, .58, heart(rose)), move(530, 603, 1, sparkle(19)),
  ].join(''),
  titli: () => [
    ...[232, 333, 427, 646, 748, 833].map((x, i) =>
      move(x, 849 - (i % 3) * 10, .61, greenery(), i % 2 ? 30 : -42) +
      move(x + 14, 762 + (i % 3) * 21, .39, flower(6, i % 2 ? rose : gold))),
    move(541, 634, 1.55, butterfly(rose), -16),
    move(314, 659, .60, butterfly(gold), -23),
    move(760, 597, .62, butterfly(gold), 21),
  ].join(''),
  genda: () => [
    ...Array.from({ length: 12 }, (_, i) => {
      const x = 23 + i * 94;
      const count = 4 + Math.floor(Math.abs(5.5 - i)) + i % 2;
      return path(`M${x} 0 V${count * 34 + 24}`, 'none', 'stroke="#fff1a9" stroke-width="5"') +
        Array.from({ length: count }, (_, j) => move(x + (j % 2 ? 8 : -7), 17 + j * 34,
          j === count - 1 ? .32 : .24, marigold, j * 17)).join('') +
        move(x, count * 34 + 12, .42, greenery(), 178);
    }),
    move(465, 788, .82, marigold, 15), move(605, 789, .82, marigold),
    move(539, 746, 1.08, marigold, 14),
  ].join(''),
  scroll: () => [
    path('M252 531 H830 Q783 556 791 605 L829 738 Q848 789 784 820 H247 Q285 771 273 730 L228 595 Q217 556 252 531Z',
      'url(#pearl)', 'stroke="#ffcd6c" stroke-width="10"'),
    path('M275 560 H780 M296 791 H767', 'none', 'stroke="#df7864" stroke-width="3"'),
    ellipse(267, 534, 48, 34, gold, 'stroke="#fff2be" stroke-width="5"'),
    ellipse(796, 817, 49, 29, gold, 'stroke="#fff2be" stroke-width="5"'),
    move(539, 606, .64, petalRing(12, 96, 22, rose) + petalRing(8, 57, 24, gold) + disc(0, 0, 16, '#a12c4a')),
    move(375, 673, 1, sparkle(24, '#d45579')), move(704, 673, 1, sparkle(24, '#d45579')),
  ].join(''),
  teddy: () => [
    move(540, 647, 3.3, heart('url(#roseLip)')),
    move(540, 186, .68, `<g transform="translate(-540 0)">${[
      ...[404, 676].map((x) => disc(x, 542, 68, 'url(#fur)', 'stroke="#ffe2ae" stroke-width="7"') +
        disc(x, 547, 38, '#e28387')),
      ellipse(540, 739, 142, 125, 'url(#fur)', 'stroke="#ffe2ae" stroke-width="7"'),
      ellipse(540, 600, 149, 119, 'url(#fur)', 'stroke="#ffe2ae" stroke-width="7"'),
      ellipse(540, 634, 64, 44, '#fff0c9'),
      disc(482, 589, 13, '#4a0010'), disc(598, 589, 13, '#4a0010'),
      disc(485, 585, 4, '#fff'), disc(601, 585, 4, '#fff'),
      path('M524 621 Q539 610 556 621 Q546 644 539 641 Q533 644 524 621Z', '#4a0010'),
      path('M540 639 V647 Q530 659 522 648 M540 647 Q550 659 558 648', 'none',
        'stroke="#4a0010" stroke-width="4" stroke-linecap="round"'),
      ellipse(414, 801, 65, 52, 'url(#fur)'), ellipse(666, 801, 65, 52, 'url(#fur)'),
      move(540, 756, 1.02, heart(rose)),
    ].join('')}</g>`),
    move(286, 663, .45, heart(rose), -18),
    move(786, 664, .44, heart(rose), 14),
  ].join(''),
  naya: (random) => {
    const burst = (x, y, size, fill) => move(x, y, size, ring(16, (angle, i) =>
      `<g transform="rotate(${angle})">${path('M0 -18 Q17 -47 0 -104', 'none',
        `stroke="${fill}" stroke-width="5" stroke-linecap="round"`)}${disc(0, -116 - (i % 3) * 9, 4, fill)}</g>`) +
      sparkle(19, fill));
    return burst(312, 580, 1.18, '#ffde69') + burst(759, 567, 1.12, '#ffa2e7') +
      burst(264, 780, .72, '#a8f6ff') + burst(818, 767, .83, '#ffde69') + burst(925, 1176, .63, '#ffa2e7') +
      Array.from({ length: 32 }, (_, i) => move(
        Math.round(235 + random() * 610), Math.round(482 + random() * 375), .8, sparkle(6,
          ['#ffe963', '#ff9cd9', '#fff', '#a8f6ff'][i % 4]), i * 13)).join('');
  },
};

export function smallFlower() {
  return move(540, 654, .32, petalRing(5, 83, 35, '#d99c9b') + disc(0, 0, 21, '#9b424b'));
}
