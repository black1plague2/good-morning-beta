import { inDay, strip, validDate, zone } from '../core/calendar.js';
import { dateString, dayNumber, readRule, ruleDays } from '../core/recurrence.js';

const dayMs = 86_400_000;
const fields = new Set(['UID', 'SUMMARY', 'DTSTART', 'DTEND', 'STATUS', 'RRULE', 'RDATE', 'EXDATE',
  'DURATION', 'RECURRENCE-ID', 'TZID', 'TZOFFSETFROM', 'TZOFFSETTO', 'SEQUENCE']);
const first = (part, name) => part.properties.get(name)?.[0];
const value = (part, name) => first(part, name)?.value;
const list = (part, name) => (part.properties.get(name) ?? []).flatMap(({ params, value }) =>
  value.split(',').map((entry) => ({ params, value: entry })));
const cancelled = (part) => value(part, 'STATUS')?.toUpperCase() === 'CANCELLED';
const recurring = (part) => ['RRULE', 'RDATE', 'EXDATE', 'RECURRENCE-ID'].some((key) => part.properties.has(key));
const unescapeText = (text) => text?.replace(/\\([nN,;\\])/g, (_, char) => /n/i.test(char) ? '\n' : char);
const parameter = (params, name) => new RegExp(`(?:^|;)${name}=(?:"([^"]*)"|([^;]*))`, 'i')
  .exec(params)?.slice(1).find((item) => item !== undefined);

function components(input) {
  const lines = input.replace(/^\uFEFF/, '').replace(/(?:\r\n|\n|\r)[ \t]/g, '').trim().split(/\r\n|\n|\r/);
  const root = { name: '', children: [] };
  const stack = [root];
  for (const line of lines) {
    const property = /^([\w-]+)((?:;(?:"[^"]*"|[^:"])*)?):(.*)$/.exec(line);
    if (!property) continue;
    const [, key, params, content] = property;
    const name = key.toUpperCase();
    const part = stack.at(-1);
    if (name === 'BEGIN') {
      if (stack.length >= 16) throw new Error('Invalid calendar component');
      const child = { name: content.toUpperCase(), properties: new Map(), children: [] };
      part.children.push(child);
      stack.push(child);
    } else if (name === 'END') {
      if (part.name !== content.toUpperCase()) throw new Error('Invalid calendar component');
      stack.pop();
    } else if (stack.length > 1 && fields.has(name)) {
      if (!part.properties.has(name)) part.properties.set(name, []);
      part.properties.get(name).push({ params, value: content });
    }
  }
  if (stack.length !== 1 || root.children.length !== 1 || root.children[0].name !== 'VCALENDAR') {
    throw new Error('Invalid calendar');
  }
  return root.children[0].children;
}

function readTime(property, defaultZone = zone) {
  const match = /^(\d{4})(\d\d)(\d\d)(?:T([01]\d|2[0-3])([0-5]\d)([0-5]\d)(Z)?)?$/i.exec(property?.value ?? '');
  if (!match) throw new Error('Unsupported calendar time');
  const [, y, m, d, h, min, sec, utc] = match;
  const date = `${y}-${m}-${d}`;
  if (!validDate(date)) throw new Error('Invalid calendar date');
  return { date, wall: h === undefined ? '' : `T${h}:${min}:${sec}`,
    tz: utc ? 'UTC' : parameter(property.params, 'TZID') ?? defaultZone };
}

function offset(text) {
  const match = /^([+-])([01]\d|2[0-3])([0-5]\d)([0-5]\d)?$/.exec(text ?? '');
  if (!match) throw new Error('Invalid calendar offset');
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0)) * 1000;
}

function transitionTable(definition, year) {
  const transitions = [];
  for (const part of definition.children.filter(({ name }) => name === 'STANDARD' || name === 'DAYLIGHT')) {
    const from = offset(value(part, 'TZOFFSETFROM'));
    const to = offset(value(part, 'TZOFFSETTO'));
    const start = readTime(first(part, 'DTSTART'));
    const transition = ({ date, wall }) => Date.parse(`${date}${wall}Z`) - from;
    const dates = [start, ...list(part, 'RDATE').map((item) => readTime(item))];
    const raw = value(part, 'RRULE');
    if (raw) {
      const rule = readRule(raw);
      const until = rule.until ? readTime({ value: rule.until, params: '' }) : null;
      const last = until && (until.tz === 'UTC' ? Date.parse(`${until.date}${until.wall}Z`) : transition(until));
      const upper = dayNumber(`${String(year + 1).padStart(4, '0')}-12-31`);
      const initial = dayNumber(start.date);
      let count = 1;
      for (const day of ruleDays(rule, initial, initial, upper)) {
        const time = { ...start, date: dateString(day) };
        if (count >= rule.count || (until && transition(time) > last)) break;
        dates.push(time);
        count++;
      }
    }
    for (const time of dates) {
      const at = transition(time);
      if (!Number.isFinite(at)) throw new Error('Invalid calendar transition');
      transitions.push({ at, from, to });
    }
  }
  transitions.sort((a, b) => a.at - b.at);
  if (!transitions.length) throw new Error('Empty calendar time zone');
  return transitions;
}

function clockFor(parts) {
  const zones = new Map(parts.filter(({ name }) => name === 'VTIMEZONE').map((part) => [value(part, 'TZID'), part]));
  const tables = new Map();
  const formats = new Map();
  return ({ date, wall, tz }, mode = 'explicit') => {
    if (!wall) return date;
    if (tz === 'UTC' || tz === 'Etc/UTC') return `${date}${wall}Z`;
    if (!zones.has(tz) && (tz === zone || tz === 'Asia/Calcutta')) return `${date}${wall}+05:30`;
    const wallTime = Date.parse(`${date}${wall}Z`);
    let offsetAt;
    if (zones.has(tz)) {
      const key = `${tz}\n${date.slice(0, 4)}`;
      if (!tables.has(key)) tables.set(key, transitionTable(zones.get(tz), Number(date.slice(0, 4))));
      const table = tables.get(key);
      offsetAt = (instant) => table.findLast(({ at }) => at <= instant)?.to ?? table[0].from;
    } else {
      if (!formats.has(tz)) formats.set(tz, new Intl.DateTimeFormat('sv-SE', {
        timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
        minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      }));
      const format = formats.get(tz);
      offsetAt = (instant) => Date.parse(`${format.format(instant).replace(' ', 'T')}Z`) - instant;
    }
    const earlier = offsetAt(wallTime - 2 * dayMs);
    const offsets = new Set([earlier, offsetAt(wallTime), offsetAt(wallTime + 2 * dayMs)]);
    const candidates = [...offsets].map((delta) => wallTime - delta).filter((instant) => instant + offsetAt(instant) === wallTime);
    if (mode === 'legacy' && candidates.length !== 1) throw new Error('Ambiguous calendar time');
    if (mode === 'occurrence' && !candidates.length) return null;
    return new Date(candidates.length ? Math.min(...candidates) : wallTime - earlier).toISOString();
  };
}

function readDuration(raw) {
  const match = /^P(?:(\d+)W|(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/i.exec(raw);
  if (!match || !match.slice(1).some((part) => part !== undefined) || /T$/i.test(raw)) throw new Error('Invalid calendar duration');
  const [weeks, days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return [weeks * 7 + days, (hours * 3600 + minutes * 60 + seconds) * 1000];
}

function readEvent(part, clock, fallback) {
  const start = first(part, 'DTSTART') ? readTime(first(part, 'DTSTART')) : fallback?.start;
  if (!start) throw new Error('Missing calendar start');
  const stamp = clock(start);
  const endTime = first(part, 'DTEND');
  const rawDuration = value(part, 'DURATION');
  const end = endTime ? clock(readTime(endTime, start.tz)) : '';
  if (end && ((end.length === 10) !== !start.wall || Date.parse(end) < Date.parse(stamp))) throw new Error('Invalid calendar end');
  let duration = fallback?.duration ?? [0, 0];
  if (end) duration = start.wall ? [0, Date.parse(end) - Date.parse(stamp)] : [dayNumber(end) - dayNumber(stamp), 0];
  else if (rawDuration !== undefined) duration = readDuration(rawDuration);
  if (!duration.every(Number.isSafeInteger) || (!start.wall && duration[1])) throw new Error('Invalid calendar duration');
  return { title: unescapeText(value(part, 'SUMMARY')) ?? fallback?.title, start, stamp, end, duration };
}

function occurrence(event, time, stamp, clock, exactEnd = '') {
  const [days, millis] = event.duration;
  let end = exactEnd;
  if (!end && (days || millis)) {
    const shifted = days ? { ...time, date: dateString(dayNumber(time.date) + days) } : time;
    end = time.wall ? new Date(Date.parse(days ? clock(shifted) : stamp) + millis).toISOString() : shifted.date;
  }
  return strip({ title: event.title, start: stamp, end });
}

const keyFor = (stamp) => stamp.length === 10 ? stamp : Date.parse(stamp);

function expand(master, overrides, day, clock) {
  const matched = [];
  const changes = new Map();
  const original = master && readEvent(master, clock);
  for (const part of overrides) {
    const id = first(part, 'RECURRENCE-ID');
    if (parameter(id.params, 'RANGE')) throw new Error('Unsupported calendar recurrence range');
    const recurrence = readTime(id, original?.start.tz);
    changes.set(keyFor(clock(recurrence)), { part, recurrence });
  }
  for (const { part, recurrence } of changes.values()) {
    if (cancelled(part)) continue;
    const event = readEvent(part, clock, { ...original, start: recurrence });
    const item = occurrence(event, event.start, event.stamp, clock, event.end);
    if (inDay(item, day)) matched.push(item);
  }
  if (!original) return matched;
  const { start, stamp, duration } = original;
  const exclusions = new Set(list(master, 'EXDATE').map((item) => keyFor(clock(readTime(item, start.tz)))));
  const seen = new Set();
  function add(time, instant, end) {
    const key = keyFor(instant);
    if (seen.has(key) || changes.has(key) || exclusions.has(key)) return;
    const item = occurrence(original, time, instant, clock, end);
    if (inDay(item, day)) { matched.push(item); seen.add(key); }
  }
  add(start, stamp, original.end);
  for (const item of list(master, 'RDATE')) {
    const extra = readTime(item, start.tz);
    add(extra, clock(extra));
  }
  if (!master.properties.has('RRULE')) return matched;
  if (master.properties.get('RRULE').length !== 1) throw new Error('Unsupported calendar recurrence');
  const rule = readRule(value(master, 'RRULE'));
  const until = rule.until ? readTime({ value: rule.until, params: '' }, start.tz) : null;
  if (until && Boolean(until.wall) !== Boolean(start.wall)) throw new Error('Invalid calendar recurrence end');
  const final = until ? keyFor(clock(until)) : null;
  const target = dayNumber(day);
  const initial = dayNumber(start.date);
  const earliest = target - duration[0] - Math.ceil(duration[1] / dayMs) - 2;
  const upper = Math.min(target + 2, until ? dayNumber(until.date) + 2 : Infinity);
  let count = 1;
  if (rule.count === 1) return matched;
  for (const day of ruleDays(rule, initial, rule.count === Infinity ? earliest : initial, upper)) {
    const time = { ...start, date: dateString(day) };
    const instant = clock(time, 'occurrence');
    if (!instant) continue;
    if (until && keyFor(instant) > final) break;
    if (day >= earliest) add(time, instant);
    if (++count >= rule.count) break;
  }
  return matched;
}

export function readIcalDay(input, day) {
  if (!validDate(day)) throw new Error('Invalid calendar day');
  const parts = components(input);
  const clock = clockFor(parts);
  const groups = new Map();
  for (const part of parts.filter(({ name }) => name === 'VEVENT')) {
    const id = value(part, 'UID') || Symbol();
    if (!groups.has(id)) groups.set(id, { master: null, overrides: [] });
    const group = groups.get(id);
    if (first(part, 'RECURRENCE-ID')) group.overrides.push(part);
    else if (!group.master || Number(value(part, 'SEQUENCE') ?? 0) >= Number(value(group.master, 'SEQUENCE') ?? 0)) group.master = part;
  }
  const events = [];
  let unreadRecurring = 0;
  for (const { master, overrides } of groups.values()) {
    if (master && cancelled(master)) continue;
    try {
      for (const event of expand(master, overrides, day, clock)) events.push(event);
    } catch {
      if (overrides.length || (master && recurring(master))) unreadRecurring++;
    }
  }
  return { events, unreadRecurring };
}

// A date is mandatory when asking for expanded recurring events.
export function parseIcal(input, day) {
  if (day !== undefined) return readIcalDay(input, day).events;
  const parts = components(input);
  const clock = clockFor(parts);
  return parts.filter((part) => part.name === 'VEVENT' && !cancelled(part)).map((part) => {
    if (recurring(part)) throw new Error('Calendar needs recurrence expansion');
    const legacy = (time) => clock(time, 'legacy');
    const event = readEvent(part, legacy);
    return occurrence(event, event.start, event.stamp, legacy, event.end);
  });
}
