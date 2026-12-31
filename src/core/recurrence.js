const dayMs = 86_400_000;
const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export const dayNumber = (date) => Date.parse(date) / dayMs;
export const dateString = (day) => new Date(day * dayMs).toISOString().slice(0, 10);
const dateAt = (year, month, date = 1) => {
  const stamp = new Date(0);
  stamp.setUTCFullYear(year, month, date);
  return +stamp / dayMs;
};
const weekday = (day) => ((day + 4) % 7 + 7) % 7;
const weekStart = (day, wkst) => day - (weekday(day) - wkst + 7) % 7;

export function readRule(value) {
  const fail = () => { throw new Error('Unsupported calendar recurrence'); };
  const parts = {};
  for (const part of value.toUpperCase().split(';')) {
    const match = /^(FREQ|INTERVAL|COUNT|UNTIL|BYDAY|BYMONTHDAY|BYMONTH|WKST)=([^=]+)$/.exec(part);
    if (!match || Object.hasOwn(parts, match[1])) fail();
    parts[match[1]] = match[2];
  }
  const { FREQ: freq, UNTIL: until } = parts;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq) || (until && parts.COUNT)) fail();
  const positive = (input, fallback) => {
    if (input === undefined) return fallback;
    if (!/^\d+$/.test(input) || Number(input) < 1 || Number(input) > 2_147_483_647) fail();
    return Number(input);
  };
  const numberList = (input, max, signed) => (input?.split(',') ?? []).map((part) => {
    if (!(signed ? /^[+-]?\d+$/ : /^\d+$/).test(part) || !Number(part) || Math.abs(Number(part)) > max) fail();
    return Number(part);
  });
  const byDay = (parts.BYDAY?.split(',') ?? []).map((part) => {
    const match = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(part);
    if (!match || (match[1] && (!Number(match[1]) || Math.abs(Number(match[1])) > 53 ||
        freq === 'DAILY' || freq === 'WEEKLY'))) fail();
    return { ordinal: Number(match[1] ?? 0), weekday: weekdays.indexOf(match[2]) };
  });
  const byMonthDay = numberList(parts.BYMONTHDAY, 31, true);
  const wkst = weekdays.indexOf(parts.WKST ?? 'MO');
  if (wkst < 0 || (freq === 'WEEKLY' && byMonthDay.length)) fail();
  return { freq, until, interval: positive(parts.INTERVAL, 1), count: positive(parts.COUNT, Infinity),
    byDay, byMonthDay, byMonth: numberList(parts.BYMONTH, 12, false), wkst };
}

// Walk aligned periods in the event's wall date. A finite count needs the earlier occurrences.
export function* ruleDays(rule, start, lower, upper) {
  if (upper < start) return;
  const initial = new Date(start * dayMs);
  const year = initial.getUTCFullYear();
  const month = initial.getUTCMonth();
  const date = initial.getUTCDate();
  const week = weekStart(start, rule.wkst);
  const from = new Date(Math.max(start, lower) * dayMs);
  const { freq, interval, byDay, byMonthDay, byMonth } = rule;
  const monthDelta = (from.getUTCFullYear() - year) * 12 + from.getUTCMonth() - month;
  const position = { DAILY: lower - start, WEEKLY: (lower - week) / 7,
    MONTHLY: monthDelta, YEARLY: from.getUTCFullYear() - year }[freq];
  let period = Math.max(0, Math.floor(position / interval));
  const firstPeriod = period;
  for (;; period++) {
    const offset = period * interval;
    let first;
    let next;
    if (freq === 'DAILY') { first = start + offset; next = first + 1; }
    if (freq === 'WEEKLY') { first = week + offset * 7; next = first + 7; }
    if (freq === 'MONTHLY') { first = dateAt(year, month + offset); next = dateAt(year, month + offset + 1); }
    if (freq === 'YEARLY') { first = dateAt(year + offset, 0); next = dateAt(year + offset + 1, 0); }
    if (!Number.isFinite(first) || first > upper) return;
    if (period - firstPeriod >= 120_000) throw new Error('Calendar recurrence is too long');
    for (let day = Math.max(first, start + 1, lower); day < next && day <= upper; day++) {
      const on = new Date(day * dayMs);
      const yy = on.getUTCFullYear();
      const mm = on.getUTCMonth();
      const dd = on.getUTCDate();
      if (byMonth.length && !byMonth.includes(mm + 1)) continue;
      if (freq === 'YEARLY' && !byMonth.length && !byDay.length && !byMonthDay.length && mm !== month) continue;
      const last = dateAt(yy, mm + 1) - 1;
      if (byMonthDay.length && !byMonthDay.includes(dd) && !byMonthDay.includes(day - last - 1)) continue;
      if (byDay.length) {
        const wholeYear = freq === 'YEARLY' && !byMonth.length;
        const scopeStart = wholeYear ? first : day - dd + 1;
        const scopeEnd = wholeYear ? next - 1 : last;
        if (!byDay.some((entry) => entry.weekday === weekday(day) && (!entry.ordinal ||
          entry.ordinal === Math.floor((day - scopeStart) / 7) + 1 ||
          entry.ordinal === -Math.floor((scopeEnd - day) / 7) - 1))) continue;
      } else if (freq === 'WEEKLY' && weekday(day) !== weekday(start)) continue;
      else if ((freq === 'MONTHLY' || freq === 'YEARLY') && !byMonthDay.length && dd !== date) continue;
      yield day;
    }
  }
}
