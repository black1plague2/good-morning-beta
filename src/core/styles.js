export const styles = Object.freeze([
  ['gulab', 'गुलाब की चमक', 'Gulab Glitter'],
  ['suraj', 'सूरज की किरणें', 'Suraj Uday'],
  ['chai', 'गरम चाय', 'Chai Garam'],
  ['kabootar', 'सफ़ेद कबूतर', 'Shanti Kabootar'],
  ['indradhanush', 'इंद्रधनुष', 'Indradhanush'],
  ['titli', 'तितलियों का बाग़', 'Titli Bagh'],
  ['genda', 'गेंदे की माला', 'Genda Phool'],
  ['scroll', 'सुविचार की पाती', 'Suvichar Scroll'],
  ['teddy', 'दिल वाला टेडी', 'Teddy Dil'],
  ['naya', 'नए साल की धूम', 'Naya Saal Dhamaka'],
]);

export function seeded(seed) {
  let value = 2166136261;
  for (const char of String(seed)) value = Math.imul(value ^ char.codePointAt(0), 16777619);
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), value | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickStyle(seed, recent = [], preferred) {
  const used = new Set(recent.slice(-5));
  const available = styles.filter(([key]) => !used.has(key));
  if (available.some(([key]) => key === preferred)) return preferred;
  return available[Math.floor(seeded(seed)() * available.length)][0];
}
