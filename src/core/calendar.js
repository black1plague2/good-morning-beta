export const zone = 'Asia/Kolkata';

export function strip({ title, start, end } = {}) {
  const string = (value) => typeof value === 'string' ? value : '';
  return { title: string(title), start: string(start), end: string(end) };
}

const dateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
});
const timeParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const dateForm = /^\d{4}-\d{2}-\d{2}$/;
const stampForm = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function validDate(value) {
  if (!dateForm.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function dayKey(date = new Date()) {
  const parts = Object.fromEntries(dateParts.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function addDays(day, number) {
  const date = new Date(day);
  date.setUTCDate(date.getUTCDate() + number);
  return date.toISOString().slice(0, 10);
}

export function planTime(start) {
  if (validDate(start)) return '';
  if (!stampForm.test(start) || !validDate(start.slice(0, 10))) return null;
  const date = new Date(start);
  return Number.isFinite(+date) ? timeParts.format(date) : null;
}

export function inDay(event, day) {
  if (validDate(event.start)) {
    return event.start <= day && (event.start === day || (validDate(event.end) && day < event.end));
  }
  if (planTime(event.start) === null) return true;
  const morning = Date.parse(`${day}T00:00:00+05:30`);
  const starts = Date.parse(event.start);
  return starts < morning + 86_400_000 && (starts >= morning || Date.parse(event.end) > morning);
}

export function forDay(events, day) {
  const morning = Date.parse(`${day}T00:00:00+05:30`);
  return events.map((event) => strip(event ?? {})).filter((event) => inDay(event, day))
    .map((event) => planTime(event.start) !== null && Date.parse(event.start) < morning ? { ...event, start: day } : event);
}
