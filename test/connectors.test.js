import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modelFromEnvironment } from '../src/core/cli-model.js';
import { judge } from '../src/core/judge.js';
import { restrictWithModel } from '../src/core/model.js';
import { makeCard } from '../src/core/words.js';
import { GoogleCalendar, IcalCalendar, parseIcal, TelegramMessenger } from '../src/server/connectors.js';
import { rasterize } from '../src/server/raster.js';

const day = '2026-12-27';
const json = (value) => new Response(JSON.stringify(value));

test('Google connector requests only calendar fields, reads pages and strips extras', async () => {
  const requests = [];
  const calendar = new GoogleCalendar('https://connector.example.invalid/workspace/', 'made up', async (url, options) => {
    requests.push({ url: new URL(url), options });
    if (!url.searchParams.has('pageToken')) return json({
      items: [{ summary: 'Exam', start: { dateTime: `${day}T11:00:00+05:30` }, end: { dateTime: `${day}T12:00:00+05:30` },
        description: 'Private notes', attendees: ['Rumi'], location: 'garden' }],
      nextPageToken: 'page two',
    });
    return json({ items: [{ summary: 'Office', start: { date: day }, end: { date: '2026-12-28' } }] });
  });
  const events = await calendar.events(day);
  assert.equal(requests.length, 2);
  const { url, options } = requests[0];
  assert.equal(url.pathname, '/workspace/calendar/v3/calendars/made%20up/events');
  assert.equal(url.searchParams.get('timeMin'), `${day}T00:00:00+05:30`);
  assert.equal(url.searchParams.get('timeMax'), '2026-12-28T00:00:00+05:30');
  assert.equal(url.searchParams.get('fields'), 'items(summary,start(date,dateTime),end(date,dateTime)),nextPageToken');
  assert.equal(url.searchParams.get('singleEvents'), 'true');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(events, [
    { title: 'Exam', start: `${day}T11:00:00+05:30`, end: `${day}T12:00:00+05:30` },
    { title: 'Office', start: day, end: '2026-12-28' },
  ]);
});

test('The iCal connector handles folded text, time zones, all day dates and cancelled events', async () => {
  const input = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'SUMMARY:Safar', 'DESCRIPTION:Private garden',
    'DTSTART;TZID=Asia/Kolkata:20261227T110000', 'DTEND:20261227T070000Z',
    'BEGIN:VALARM', 'SUMMARY:Alarm', 'END:VALARM', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Lunch with Ru', ' mi', 'DTSTART;TZID=America/New_York:20261227T050000', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Travel', 'DTSTART;VALUE=DATE:20261227', 'DTEND;VALUE=DATE:20261228', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:Cancelled', 'STATUS:CANCELLED', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const calendar = new IcalCalendar('https://connector.example.invalid/cal/private.ics', async (url, options) => {
    assert.equal(url.pathname, '/cal/private.ics');
    assert.equal(options.redirect, 'error');
    return new Response(input);
  });
  assert.deepEqual(await calendar.events(day), [
    { title: 'Safar', start: `${day}T11:00:00+05:30`, end: `${day}T07:00:00Z` },
    { title: 'Lunch with Rumi', start: `${day}T10:00:00.000Z`, end: '' },
    { title: 'Travel', start: day, end: '2026-12-28' },
  ]);
  assert.throws(() => parseIcal(input.replace('SUMMARY:Travel', 'SUMMARY:Travel\r\nRRULE:FREQ=WEEKLY')), /recurrence/);
  assert.throws(() => parseIcal('BEGIN:VEVENT\r\nEND:VEVENT'), /Invalid calendar/);
  const ambiguous = input.replace('20261227T050000', '20261101T013000');
  assert.throws(() => parseIcal(ambiguous), /Ambiguous calendar time/);
});

test('Telegram falls back to a checked SVG document, explains why, adds buttons and acknowledges callbacks', async () => {
  const requests = [];
  const telegram = new TelegramMessenger('https://connector.example.invalid/bot/', '12345', async (url, options) => {
    requests.push({ url: new URL(url), options });
    return json({ ok: true });
  }, (svg) => rasterize(svg, { run() { throw new Error('Fake command missing'); } }));
  const draft = makeCard({ id: 'event.1', kind: 'plan', key: 'exam', time: '11:00' });
  const picture = { ...draft, style: 'gulab', seed: day };
  const buttons = [[{ text: 'Approve', data: 'd:test:approve' }]];
  await telegram.send({ text: 'For your approval.', picture, buttons });
  assert.equal(requests[0].url.pathname, '/bot/sendDocument');
  const form = requests[0].options.body;
  assert.equal(form.get('chat_id'), '12345');
  assert.equal(form.get('document').name, 'good-morning.svg');
  assert.match(await form.get('document').text(), /Exam at 11 AM/);
  assert.equal(form.get('caption'), 'I could not make a PNG. Here is the SVG.\n\nFor your approval.');
  assert.deepEqual(JSON.parse(form.get('reply_markup')), { inline_keyboard: [[{ text: 'Approve', callback_data: 'd:test:approve' }]] });
  await telegram.send({ text: 'a'.repeat(1000), picture, buttons });
  assert.equal(requests[1].options.body.get('caption'), 'I could not make a PNG. Here is the SVG.');
  assert.equal(requests[2].url.pathname, '/bot/sendMessage');
  assert.equal(JSON.parse(requests[2].options.body).text.length, 1000);
  await telegram.ack('query id');
  assert.equal(requests[3].url.pathname, '/bot/answerCallbackQuery');
  assert.deepEqual(JSON.parse(requests[3].options.body), { callback_query_id: 'query id' });
  await assert.rejects(telegram.send({ text: 'Bad line.', picture: { ...picture, card: { ...draft.card, fact: [] } } }), /Invalid card/);
  assert.equal(requests.length, 4);
});

test('CLI adapters pass a timeout and unwrap JSON without running either command', async () => {
  const response = { decisions: { 'event.1': 'ask' } };
  const claude = modelFromEnvironment('claude', 1350, async (bin, args, options) => {
    assert.equal(bin, 'claude');
    assert.deepEqual(args.slice(0, 1), ['-p']);
    assert.deepEqual(args.slice(2, 6), ['--output-format', 'json', '--tools', '']);
    assert.equal(options.timeout, 1350);
    assert.match(args[1], /"task":"decisions"/);
    return { stdout: JSON.stringify({ result: JSON.stringify(response) }) };
  });
  const codex = modelFromEnvironment('codex', 1500, async (bin, args, options) => {
    assert.equal(bin, 'codex');
    assert.deepEqual(args.slice(0, 5), ['exec', '--json', '--ephemeral', '--sandbox', 'read-only']);
    assert.equal(options.timeout, 1500);
    return { stdout: [
      JSON.stringify({ type: 'thread.started' }),
      JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(response) } }),
    ].join('\n') };
  });
  const plain = judge([{ title: 'Exam', start: day }]);
  for (const model of [claude, codex]) assert.equal((await restrictWithModel(model, plain)).decisions[0].action, 'ask');
  const malformed = modelFromEnvironment('claude', 1, async () => ({ stdout: 'invalid' }));
  const timedOut = modelFromEnvironment('codex', 1, async () => { throw new Error('Timed out'); });
  assert.equal(await restrictWithModel(malformed, plain), plain);
  assert.equal(await restrictWithModel(timedOut, plain), plain);
  assert.equal(modelFromEnvironment('off'), null);
});
