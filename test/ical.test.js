import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planTime } from '../src/core/calendar.js';
import { IcalCalendar } from '../src/server/connectors.js';
import { readIcalDay } from '../src/server/ical.js';

const feed = (...parts) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...parts.flat(), 'END:VCALENDAR'].join('\r\n');
const event = (id, ...lines) => ['BEGIN:VEVENT', `UID:${id}`, ...lines, 'END:VEVENT'];
const allDay = (id, start, ...lines) => event(id, `SUMMARY:${id}`, `DTSTART;VALUE=DATE:${start}`, ...lines);
const titles = (input, day) => {
  const result = readIcalDay(input, day);
  assert.equal(result.unreadRecurring, 0);
  return result.events.map(({ title }) => title);
};

test('Calendar base serves basic.ics and only the requested day of an old feed is returned', async () => {
  const input = feed(...Array.from({ length: 1200 }, (_, i) => allDay(`Old ${i}`, '20100101')),
    event('visit', 'SUMMARY:Saf', ' ar', 'DTSTART:20261226T200000Z', 'DESCRIPTION:Ignored notes'),
    allDay('Travel', '20261226', 'DTEND;VALUE=DATE:20261228'),
    allDay('Cancelled', '20261227', 'STATUS:CANCELLED'), allDay('Future', '20361227'));
  const calendar = new IcalCalendar('https://connector.example.invalid/calendar/', async (url) => {
    assert.equal(url.pathname, '/calendar/basic.ics');
    return new Response(input);
  });
  assert.deepEqual(await calendar.events('2026-12-27'), [
    { title: 'Safar', start: '2026-12-26T20:00:00Z', end: '' },
    { title: 'Travel', start: '2026-12-26', end: '2026-12-28' },
  ]);
});

test('Daily recurrence honors interval and count even when an occurrence is excluded', () => {
  const input = feed(allDay('Gym', '20261223', 'RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3', 'EXDATE;VALUE=DATE:20261225'));
  assert.deepEqual(titles(input, '2026-12-23'), ['Gym']);
  assert.deepEqual(titles(input, '2026-12-24'), []);
  assert.deepEqual(titles(input, '2026-12-25'), []);
  assert.deepEqual(titles(input, '2026-12-27'), ['Gym']);
  assert.deepEqual(titles(input, '2026-12-29'), []);
  const old = feed(allDay('Old daily', '19901226', 'RRULE:FREQ=DAILY;INTERVAL=2'));
  assert.deepEqual(titles(old, '2026-12-27'), ['Old daily']);
});

test('Weekly recurrence uses every selected weekday and aligns the interval to the week start', () => {
  const input = feed(allDay('Office', '20261221', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,', ' SU;WKST=SU'));
  assert.deepEqual(titles(input, '2026-12-21'), ['Office']);
  assert.deepEqual(titles(input, '2026-12-27'), []);
  assert.deepEqual(titles(input, '2027-01-03'), ['Office']);
  assert.deepEqual(titles(input, '2027-01-04'), ['Office']);
  assert.deepEqual(titles(input, '2027-01-05'), []);
});

test('Monthly recurrence supports ordinal weekdays, signed month days and short months', () => {
  const input = feed(allDay('Last Sunday', '20261025', 'RRULE:FREQ=MONTHLY;BYDAY=-1SU;COUNT=3'),
    allDay('Ends of month', '20261001', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=1,-1'),
    allDay('On the 31st', '20261031', 'RRULE:FREQ=MONTHLY;COUNT=2'));
  assert.deepEqual(titles(input, '2026-11-29'), ['Last Sunday']);
  assert.deepEqual(titles(input, '2026-11-30'), ['Ends of month']);
  assert.deepEqual(titles(input, '2026-12-01'), ['Ends of month']);
  assert.deepEqual(titles(input, '2026-12-27'), ['Last Sunday']);
  assert.deepEqual(titles(input, '2026-12-31'), ['Ends of month', 'On the 31st']);
  assert.deepEqual(titles(input, '2027-01-31'), ['Ends of month']);
});

test('Yearly recurrence keeps leap days and supports month and year ordinal rules', () => {
  const input = feed(allDay('Leap day', '20200229', 'RRULE:FREQ=YEARLY;INTERVAL=2;BYMONTH=2;BYMONTHDAY=29;COUNT=3'),
    allDay('Last Friday', '20251226', 'RRULE:FREQ=YEARLY;BYDAY=-1FR'),
    allDay('First Friday in January', '20250103', 'RRULE:FREQ=YEARLY;BYMONTH=1;BYDAY=1FR'));
  assert.deepEqual(titles(input, '2028-02-29'), ['Leap day']);
  assert.deepEqual(titles(input, '2032-02-29'), []);
  assert.deepEqual(titles(input, '2026-02-28'), []);
  assert.deepEqual(titles(input, '2026-12-25'), ['Last Friday']);
  assert.deepEqual(titles(input, '2027-01-01'), ['First Friday in January']);
});

test('Timed UTC UNTIL is inclusive even across midnight in Kolkata', () => {
  const input = feed(event('daily', 'SUMMARY:Office', 'DTSTART:20261224T200000Z', 'DTEND:20261224T210000Z',
    'RRULE:FREQ=DAILY;UNTIL=20261226T200000Z'));
  const day = readIcalDay(input, '2026-12-27');
  assert.deepEqual(day, { events: [{ title: 'Office', start: '2026-12-26T20:00:00Z', end: '2026-12-26T21:00:00.000Z' }], unreadRecurring: 0 });
  assert.equal(planTime(day.events[0].start), '01:30');
  assert.deepEqual(titles(input, '2026-12-28'), []);
  const all = feed(allDay('Travel', '20261225', 'RRULE:FREQ=DAILY;UNTIL=20261227'));
  assert.deepEqual(titles(all, '2026-12-27'), ['Travel']);
  assert.deepEqual(titles(all, '2026-12-28'), []);
});

test('EXDATE and RECURRENCE ID handle exclusions, moved occurrences and cancelled instances', () => {
  const input = feed(event('morning', 'SUMMARY:Office', 'DTSTART;TZID=Asia/Kolkata:20261224T110000',
    'DTEND;TZID=Asia/Kolkata:20261224T120000', 'RRULE:FREQ=DAILY;COUNT=5',
    'EXDATE;TZID=Asia/Kolkata:20261224T110000,20261225T110000'),
  event('morning', 'RECURRENCE-ID:20261226T053000Z', 'STATUS:CANCELLED'),
  event('morning', 'RECURRENCE-ID;TZID=Asia/Kolkata:20261227T110000', 'DTSTART:20261229T063000Z', 'SUMMARY:Travel'),
  event('morning', 'RECURRENCE-ID;TZID=Asia/Kolkata:20261228T110000', 'DTSTART:20261227T070000Z'),
  allDay('Cancelled series', '20261227', 'RRULE:FREQ=HOURLY', 'STATUS:CANCELLED'));
  for (const date of ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-28']) assert.deepEqual(titles(input, date), []);
  assert.deepEqual(readIcalDay(input, '2026-12-27').events, [
    { title: 'Office', start: '2026-12-27T07:00:00Z', end: '2026-12-27T08:00:00.000Z' },
  ]);
  assert.deepEqual(titles(input, '2026-12-29'), ['Travel']);
});

test('Calendar uses custom VTIMEZONE transitions and keeps an IANA recurrence at its wall time through winter', () => {
  const timezone = ['BEGIN:VTIMEZONE', 'TZID:Made Up Local',
    'BEGIN:STANDARD', 'DTSTART:20251026T030000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0200',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:20250330T020000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0300',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT', 'END:VTIMEZONE'];
  const input = feed(timezone,
    event('custom', 'SUMMARY:Office', 'DTSTART;TZID="Made Up Local":20261005T110000', 'RRULE:FREQ=WEEKLY'),
    event('iana', 'SUMMARY:Exam', 'DTSTART;TZID=America/New_York:20261005T110000', 'RRULE:FREQ=WEEKLY'));
  for (const [date, expected] of [['2026-10-19', ['08:00', '15:00']], ['2026-11-09', ['09:00', '16:00']]]) {
    const { events, unreadRecurring } = readIcalDay(input, date);
    assert.equal(unreadRecurring, 0);
    assert.deepEqual(events.map(({ start }) => start.slice(11, 16)), expected);
  }
});

test('A nonexistent IANA occurrence is skipped before count and an ambiguous time uses the first instant', () => {
  const input = feed(event('spring', 'SUMMARY:Office', 'DTSTART;TZID=America/New_York:20260301T023000', 'RRULE:FREQ=WEEKLY;COUNT=2'),
    event('fall', 'SUMMARY:Travel', 'DTSTART;TZID=America/New_York:20261101T013000'));
  assert.deepEqual(titles(input, '2026-03-08'), []);
  assert.deepEqual(titles(input, '2026-03-15'), ['Office']);
  assert.equal(readIcalDay(input, '2026-11-01').events[0].start, '2026-11-01T05:30:00.000Z');
});

test('A long occurrence overlapping the target day and an added date are both included', () => {
  const input = feed(allDay('Travel', '20260101', 'RRULE:FREQ=MONTHLY;BYMONTHDAY=1', 'DURATION:P3D'),
    allDay('Gym', '20260106', 'RRULE:FREQ=YEARLY', 'RDATE;VALUE=DATE:20261203'));
  assert.deepEqual(titles(input, '2026-12-03'), ['Travel', 'Gym']);
  assert.deepEqual(titles(input, '2026-12-04'), []);
});
