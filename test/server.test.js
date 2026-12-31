import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { FakeCalendar, FakeMessenger, IcalCalendar, TelegramMessenger } from '../src/server/connectors.js';
import { createHandler } from '../src/server/http.js';
import { createService, undoMs } from '../src/server/service.js';
import { JsonStore } from '../src/server/storage.js';
import { validateCard } from '../src/core/words.js';

const day = '2026-12-27';
const tomorrow = '2026-12-28';
const event = (title, date = day) => ({ title, start: `${date}T11:00:00+05:30`, end: `${date}T12:00:00+05:30` });
const notes = (messenger) => messenger.sent.map((note) => note.text);
const button = (messenger, text) => messenger.sent.at(-1).buttons?.flat().find((item) => item.text === text)?.data;

async function fixture(t, events = {}, overrides = {}) {
  const dir = await mkdtemp(resolve('.test-state-'));
  const file = join(dir, 'state.json');
  const store = new JsonStore(file);
  const calendar = overrides.calendar ?? new FakeCalendar(events);
  const messenger = overrides.messenger ?? new FakeMessenger();
  let now = +new Date(`${day}T06:30:00+05:30`);
  let updates = 0;
  const service = createService({
    store, calendar, messenger, model: overrides.model, modelDeadline: overrides.modelDeadline,
    now: () => new Date(now), timers: false,
    parentBase: 'https://family.example.invalid',
  });
  t.after(async () => {
    service.close();
    await rm(file, { force: true });
    await rmdir(dir);
  });
  const owner = (input) => service.owner({ id: `local.${++updates}`, input });
  const use = (text) => {
    const callback = button(messenger, text);
    assert.ok(callback, `Expected the ${text} button`);
    return service.owner({ id: `local.${++updates}`, callback });
  };
  const parentLink = async (slot = 1) => {
    await owner(`/parent ${slot}`);
    return messenger.sent.at(-1).text.split('/p/')[1];
  };
  const handle = createHandler({ service, messenger, ownerChat: '12345',
    webhookSecret: 'test_webhook', scheduleSecret: 'test_schedule' });
  return {
    dir, file, store, calendar, messenger, service, owner, use, parentLink, handle,
    advance: (ms) => { now += ms; },
    state: () => store.run((state) => state),
  };
}

async function request(handle, method, url, input = '', headers = {}) {
  const req = Readable.from(Array.isArray(input) ? input : [Buffer.from(input)]);
  Object.assign(req, { method, url, headers });
  const res = { writeHead(status, headers) { Object.assign(this, { status, headers }); },
    end(body) { this.body = body; } };
  await handle(req, res);
  return res;
}

test('Concurrent and repeated mornings create one draft, which survives a fresh service', async (t) => {
  const f = await fixture(t, { [day]: [{ ...event('Exam'), description: 'Private notes for Rumi' }, event('Dinner with Rumi')] });
  assert.deepEqual(await Promise.all([f.service.morning(), f.service.morning(), f.service.morning()]), ['review', 'review', 'review']);
  const fresh = createService({ store: new JsonStore(f.file), calendar: f.calendar, messenger: f.messenger,
    now: () => new Date(`${day}T06:45:00+05:30`), timers: false });
  assert.equal(await fresh.morning(), 'review');
  assert.deepEqual(f.calendar.calls, [day]);
  assert.equal(f.messenger.sent.length, 1);
  assert.equal(await f.state().then(({ published }) => published), null);
  const raw = await readFile(f.file, 'utf8');
  assert.doesNotMatch(raw, /Rumi|Private notes|2026-12-27T11:00/);
  assert.deepEqual(await readdir(f.dir), ['state.json']);
  assert.match(notes(f.messenger)[0], /Asked first 1/);
});

test('The owner can choose a plan, learn rules, approve and carry rules to the next day', async (t) => {
  const f = await fixture(t, {
    [day]: [event('Exam'), event('Gym'), event('Lunch with Rumi')],
    [tomorrow]: [event('Gym', tomorrow), event('Lunch with Rumi', tomorrow)],
  });
  await f.service.morning();
  const originalApproval = button(f.messenger, 'Approve');
  await f.use('Change it');
  await f.use('Keep gym private');
  await f.use('Change it');
  await f.use('Always allow');
  await f.service.owner({ id: 'stale.approve', callback: originalApproval });
  assert.equal((await f.state()).published, null);
  await f.owner('/today');
  assert.match(notes(f.messenger).at(-1), /Learned 2/);
  assert.match(notes(f.messenger).at(-1), /Asked first 1/);
  await f.use('Approve');
  const first = (await f.state()).published;
  assert.equal(first.card.fact[1].text, 'Lunch with a friend at 11 AM');
  assert.equal(validateCard(first.card, first.sources), true);
  assert.match(notes(f.messenger).at(-1), /Shared 1/);
  f.advance(86_400_000);
  await f.service.morning();
  const next = await f.state();
  assert.equal(next.published, null);
  assert.notEqual(next.current.style, first.style);
  assert.deepEqual(next.current.decisions.map(({ action }) => action), ['hold', 'share']);
});

test('The quiet card asks and hides all plans, with skip and pause under owner control', async (t) => {
  const f = await fixture(t, { [day]: [event('Exam'), event('Antim sanskar')] });
  await f.service.morning();
  let last = f.messenger.sent.at(-1);
  assert.equal(last.picture.style, 'quiet');
  assert.equal(last.picture.card.fact[1].text, 'Thinking of you.');
  assert.match(last.text, /Would you like to send a quiet card today\?/);
  assert.match(last.text, /Held back 1/);
  await f.use('Skip');
  assert.equal(await f.service.morning(), 'skipped');
  await f.owner('/pause 3');
  f.advance(86_400_000);
  assert.equal(await f.service.morning(), 'paused');
  assert.deepEqual(f.calendar.calls, [day]);
  await f.owner('/resume');
  assert.equal(await f.service.morning(), 'review');
  await f.use('Quiet card');
  last = f.messenger.sent.at(-1);
  assert.equal(last.picture.style, 'quiet');
});

test('Parent links show only today’s approved card and can be rotated independently', async (t) => {
  const f = await fixture(t, { [day]: [event('Exam'), event('Date with Rumi')] });
  const link = await f.parentLink();
  const other = await f.parentLink(2);
  assert.notEqual(link, other);
  const path = `/p/${link}`;
  await f.service.morning();
  const initial = await request(f.handle, 'GET', path);
  assert.equal(initial.status, 200);
  assert.match(initial.body, /lang="hi"[^]*Your tap goes to Garv only/);
  assert.equal((await request(f.handle, 'GET', `${path}/card.svg`)).status, 404);
  await f.use('Approve');
  const html = await request(f.handle, 'GET', path);
  const svg = await request(f.handle, 'GET', `${path}/card.svg`);
  assert.equal(svg.status, 200);
  assert.equal(svg.headers['Content-Type'], 'image/svg+xml; charset=utf-8');
  assert.equal(svg.headers['Cache-Control'], 'private, no-store');
  assert.match(svg.body, /Exam at 11 AM/);
  assert.doesNotMatch(html.body + svg.body, /Held back|Asked first|Rumi|Private plan/);
  assert.doesNotMatch(html.body, /history/i);
  f.advance(86_400_000);
  assert.equal((await request(f.handle, 'GET', `${path}/card.svg`)).status, 404);
  await f.parentLink();
  assert.equal((await request(f.handle, 'GET', path)).status, 404);
  assert.equal((await request(f.handle, 'GET', `/p/${other}`)).status, 200);
});

test('Taps are POST only, undoable and capped at five per parent even with concurrent requests', async (t) => {
  const f = await fixture(t);
  const link = await f.parentLink();
  const path = `/p/${link}`;
  const form = (await f.service.parent(link)).form;
  const push = (fields) => request(f.handle, 'POST', `${path}/tap`, new URLSearchParams(fields).toString(),
    { 'content-type': 'application/x-www-form-urlencoded' });
  assert.equal((await request(f.handle, 'GET', `${path}/tap?tap=eat`)).status, 405);
  await request(f.handle, 'GET', `${path}?tap=eat`);
  assert.equal((await f.state()).taps.length, 0);
  assert.equal((await push({ form: 'wrong', tap: 'eat' })).status, 403);
  const responses = await Promise.all(Array.from({ length: 7 }, () => push({ form, tap: 'eat' })));
  assert.equal(responses.filter(({ status }) => status === 303).length, 5);
  assert.equal(responses.filter(({ status }) => status === 429).length, 2);
  const back = responses[0].headers.Location;
  const undo = back.split('=')[1];
  assert.match((await request(f.handle, 'GET', back)).body, /Undo/);
  assert.equal((await push({ form, undo })).status, 303);
  await f.service.flush();
  assert.equal(f.messenger.sent.length, 1);
  f.advance(undoMs + 1);
  assert.equal((await push({ form, undo: responses[1].headers.Location.split('=')[1] })).status, 409);
  await f.service.flush();
  await f.service.flush();
  assert.equal(notes(f.messenger).filter((line) => line.includes('Eat something')).length, 4);
  assert.equal((await push({ form, tap: 'eat' })).status, 429);
  f.advance(86_400_000);
  assert.equal((await push({ form, tap: 'proud' })).status, 303);
});

test('Only the owner’s meal reply may appear tomorrow and a tap never runs the model', async (t) => {
  let modelCalls = 0;
  const model = { suggest() { modelCalls += 1; return {}; } };
  const f = await fixture(t, { [day]: [event('Exam')] }, { model });
  const link = await f.parentLink();
  const { form } = await f.service.parent(link);
  await f.service.parent(link, { form, tap: 'eat' });
  f.advance(undoMs + 1);
  await f.service.flush();
  assert.equal(modelCalls, 0);
  assert.equal((await f.state()).ate, null);
  await f.use('I ate');
  await f.service.morning();
  assert.equal(f.messenger.sent.at(-1).picture.card.fact[1].text, 'Exam at 11 AM');
  f.advance(86_400_000);
  await f.service.morning();
  assert.equal(f.messenger.sent.at(-1).picture.card.fact[1].text, 'I ate.');
  assert.equal(f.messenger.sent.at(-1).picture.card.fact[1].source, 'owner.ate');
  await f.use('Approve');
  f.advance(86_400_000);
  await f.service.morning();
  assert.deepEqual(f.messenger.sent.at(-1).picture.card.fact, []);
});

test('The owner can add an exact meal detail and the card keeps the owner source', async (t) => {
  const f = await fixture(t);
  await f.owner('/ate');
  await f.use('I ate fruit');
  await f.owner('/ate Rumi');
  assert.doesNotMatch(await readFile(f.file, 'utf8'), /Rumi/);
  f.advance(86_400_000);
  await f.service.morning();
  const { picture, text } = f.messenger.sent.at(-1);
  assert.deepEqual(picture.card.fact[1], { lang: 'en', text: 'I ate some fruit.', source: 'owner.ate' });
  assert.match(text, /Shared 1/);
  assert.equal(validateCard(picture.card, picture.sources), true);
});

test('Forget clears cards, rules, pending taps and parent links', async (t) => {
  const f = await fixture(t, { [day]: [event('Gym')] });
  const link = await f.parentLink();
  const { form } = await f.service.parent(link);
  await f.service.parent(link, { form, tap: 'call' });
  await f.service.morning();
  await f.use('Change it');
  await f.use('Keep gym private');
  await f.use('Approve');
  await f.owner('forget everything');
  const state = await f.state();
  assert.deepEqual(state.rules, {});
  assert.deepEqual(state.learned, []);
  assert.deepEqual(state.recent, []);
  assert.deepEqual(state.taps, []);
  assert.deepEqual(state.parents, {});
  assert.equal(state.current, null);
  assert.equal(state.published, null);
  assert.equal(await f.service.parent(link), null);
  f.advance(undoMs + 1);
  await f.service.flush();
  assert.doesNotMatch(notes(f.messenger).join('\n'), /A parent tapped Call me/);
});

test('Webhook checks method, size, secret, private chat and sender and deduplicates valid input', async (t) => {
  const f = await fixture(t, { [day]: [event('Exam')] });
  const path = '/hooks/telegram';
  const headers = { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'test_webhook' };
  const update = (sender, chat = 12345, type = 'private') => JSON.stringify({ update_id: 7,
    message: { from: { id: sender }, chat: { id: chat, type }, text: '/pause 3' } });
  const post = (input, overrides = {}) => request(f.handle, 'POST', path, input, { ...headers, ...overrides });
  assert.equal((await request(f.handle, 'GET', path)).status, 405);
  assert.equal((await post(update(12345), { 'x-telegram-bot-api-secret-token': 'wrong' })).status, 403);
  assert.equal((await post(update(44444))).status, 403);
  assert.equal((await post(update(12345, 44444))).status, 403);
  assert.equal((await post(update(12345, 12345, 'group'))).status, 403);
  assert.equal((await post([Buffer.alloc(20_000), Buffer.alloc(20_000)])).status, 413);
  assert.equal((await post(update(12345), { 'content-length': '90000' })).status, 413);
  assert.equal((await post('not json')).status, 400);
  assert.equal((await post(update(12345), { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post(update(12345))).status, 200);
  assert.equal((await post(update(12345))).status, 200);
  assert.equal(f.messenger.sent.length, 1);
  await f.owner('/resume');
  await f.service.morning();
  const data = button(f.messenger, 'Approve');
  const callback = { update_id: 8, callback_query: { id: 'test_callback', data,
    from: { id: 12345 }, message: { chat: { id: 12345, type: 'private' } } } };
  assert.equal((await post(JSON.stringify(callback))).status, 200);
  assert.deepEqual(f.messenger.acknowledged, ['test_callback']);
  assert.equal((await f.state()).current.status, 'approved');
});

test('The private schedule endpoint has no effect without its secret', async (t) => {
  const f = await fixture(t);
  for (const headers of [{}, { 'x-morning-secret': 'wrong' }]) {
    assert.equal((await request(f.handle, 'POST', '/internal/morning', '', headers)).status, 403);
  }
  assert.deepEqual(f.calendar.calls, []);
  const headers = { 'x-morning-secret': 'test_schedule' };
  assert.equal((await request(f.handle, 'POST', '/internal/morning', 'unexpected', headers)).status, 400);
  assert.equal((await request(f.handle, 'POST', '/internal/morning', '', headers)).status, 200);
  assert.equal((await request(f.handle, 'POST', '/internal/morning', '', headers)).status, 200);
  assert.deepEqual(f.calendar.calls, [day]);
});

test('A failed send does not duplicate on another run and the owner can ask for the card', async (t) => {
  const messenger = new FakeMessenger();
  let sends = 0;
  const send = messenger.send.bind(messenger);
  messenger.send = async (note) => {
    if (++sends === 1) throw new Error('Uncertain send');
    return send(note);
  };
  const f = await fixture(t, {}, { messenger });
  await f.service.morning();
  await f.service.morning();
  assert.equal(sends, 1);
  assert.equal((await f.state()).deliveryMissed, 1);
  await f.owner('/today');
  assert.equal(sends, 2);
  assert.ok(messenger.sent[0].picture);
});

test('An unreadable rule and a failed PNG still produce one usable review', async (t) => {
  const input = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:malformed', 'SUMMARY:Velmora',
    'DTSTART:20261201T053000Z', 'RRULE:FREQ=DAILY;BYDAY=7X', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:exam', 'SUMMARY:Exam', 'DTSTART:20261201T053000Z', 'RRULE:FREQ=DAILY',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const calendar = new IcalCalendar('https://connector.example.invalid', async () => new Response(input));
  const requests = [];
  const messenger = new TelegramMessenger('https://connector.example.invalid/bot', '12345', async (url, { body }) => {
    requests.push({ path: url.pathname, body });
    return new Response('{"ok":true}');
  }, () => { throw new Error('Fake converter failure'); });
  const f = await fixture(t, {}, { calendar, messenger });
  assert.equal(await f.service.morning(), 'review');
  assert.equal(await f.service.morning(), 'review');
  assert.equal(requests.length, 1);
  const [{ path, body }] = requests;
  assert.equal(path, '/bot/sendDocument');
  assert.match(body.get('caption'), /I could not read 1 repeating event\n/);
  assert.match(body.get('caption'), /I could not make a PNG/);
  assert.doesNotMatch(body.get('caption'), /Velmora|BYDAY/);
  assert.match(await body.get('document').text(), /Exam at 11 AM/);
  const callback = JSON.parse(body.get('reply_markup')).inline_keyboard[0][0].callback_data;
  await f.service.owner({ id: 'fake.approval', callback });
  assert.equal((await f.state()).current.status, 'approved');
  assert.equal((await f.state()).deliveryMissed, 0);
  assert.equal(requests.length, 2);
});

test('Saved quiet drafts use neutral wording after reopening', async (t) => {
  const f = await fixture(t, { [day]: [event('Hospital')] });
  await f.service.morning();
  for (const older of ['आपकी याद आ रही है।', 'आपके बारे में सोच रहा हूँ।']) {
    await f.store.run(async (state, save) => {
      state.current.draft.card.fact[0].text = older;
      await save();
    });
    await f.owner('/today');
    assert.match(f.messenger.sent.at(-1).text, /आप मेरे ख़यालों में हैं।/);
  }
  await f.use('Approve');
  assert.equal((await f.state()).published.card.fact[0].text, 'आप मेरे ख़यालों में हैं।');
});

const studyWords = { action: 'share', key: 'study', kind: 'study', reason: 'It is a class',
  hi: 'एल्गोरिदम की कक्षा', en: 'Algorithms class' };

test('Suggested wording waits for approval and Always allow can learn a kind for another day', async (t) => {
  let calls = 0;
  const model = { suggest(input) {
    calls += 1;
    const answer = calls === 1 ? studyWords : { ...studyWords, action: 'ask', hi: 'मौखिक परीक्षा का अभ्यास', en: 'Viva practice' };
    return { phrases: Object.fromEntries(input.plans.map(({ id }) => [id, answer])) };
  } };
  const f = await fixture(t, {
    [day]: [event('DSA class in Room Lotus')],
    [tomorrow]: [event('Mock viva at college', tomorrow)],
  }, { model });
  const link = await f.parentLink();
  const path = `/p/${link}/card.svg`;
  await f.service.morning();
  const draft = f.messenger.sent.at(-1);
  assert.equal(draft.picture.style, 'suraj');
  assert.match(draft.text, /waiting for approval/);
  assert.match(draft.text, /Shared 0/);
  assert.equal(validateCard(draft.picture.card, draft.picture.sources), false);
  assert.equal((await request(f.handle, 'GET', path)).status, 404);
  assert.doesNotMatch(await readFile(f.file, 'utf8'), /Room Lotus/);
  await f.use('Change it');
  await f.use('Always allow');
  assert.match(f.messenger.sent.at(-1).text, /waiting for approval/);
  assert.deepEqual((await f.state()).rules, { study: 'share' });
  await f.use('Use these words');
  const accepted = f.messenger.sent.at(-1);
  assert.match(accepted.text, /Words suggested by the agent, approved by you/);
  assert.match(accepted.text, /Shared 1/);
  assert.equal(validateCard(accepted.picture.card, accepted.picture.sources), true);
  assert.equal((await request(f.handle, 'GET', path)).status, 404);
  await f.use('Approve');
  assert.match((await request(f.handle, 'GET', path)).body, /Algorithms class at 11 AM/);
  assert.match((await f.state()).current.receipt, /Words suggested by the agent, approved by you/);

  f.advance(86_400_000);
  await f.service.morning();
  assert.equal(calls, 2);
  assert.match(f.messenger.sent.at(-1).text, /Viva practice at 11 AM/);
  assert.match(f.messenger.sent.at(-1).text, /waiting for approval/);
  assert.doesNotMatch(await readFile(f.file, 'utf8'), /Algorithms class|Mock viva at college/);
  await f.use('Approve');
  const next = (await f.state()).published;
  assert.equal(next.sources.fact.approval, 'owner');
  assert.equal(validateCard(next.card, next.sources), true);
  assert.match((await f.state()).current.receipt, /Words suggested by the agent, approved by you/);
});

test('A day change clears an unused proposal from storage without a new morning', async (t) => {
  const model = { suggest: () => ({ phrases: { 'event.1': studyWords } }) };
  const f = await fixture(t, { [day]: [event('DSA class')] }, { model });
  await f.service.morning();
  assert.match(await readFile(f.file, 'utf8'), /Algorithms class/);
  f.advance(86_400_000);
  await f.service.flush();
  assert.doesNotMatch(await readFile(f.file, 'utf8'), /Algorithms class/);
  await f.owner('/today');
  assert.match(f.messenger.sent.at(-1).text, /There is no card ready today/);
});

test('Fallback keeps the known plan and counts plans with no safe wording', async (t) => {
  const calendar = { [day]: [event('Exam'), event('Mock viva at college'), event('Train to Jaipur'), event('Doctor visit')] };
  for (const [model, failed] of [
    [undefined, false],
    [{ suggest() { throw new Error('Timeout with secret fixture detail'); } }, true],
    [{ suggest: () => ({ phrases: { 'event.2': { ...studyWords, en: 'Meet at https://example.invalid' },
      'event.3': { ...studyWords, hi: 'wrong script' } } }) }, false],
  ]) {
    const f = await fixture(t, calendar, { model });
    await f.service.morning();
    const note = f.messenger.sent.at(-1);
    assert.match(note.text, /2 plans had no safe words/);
    assert.equal(/I could not get words from the agent/.test(note.text), failed);
    assert.match(note.text, /Exam at 11 AM/);
    assert.doesNotMatch(await readFile(f.file, 'utf8'), /Timeout|secret fixture detail|wrong script|example.invalid|Doctor visit/);
  }
});

test('A queued model leaves parent requests and owner buttons free and cannot undo a pause', { timeout: 3000 }, async (t) => {
  const started = Promise.withResolvers();
  const reply = Promise.withResolvers();
  let calls = 0;
  const model = { suggest() { calls += 1; started.resolve(); return reply.promise; } };
  const f = await fixture(t, { [day]: [event('DSA class')] }, { model });
  const link = await f.parentLink();
  const morning = f.service.morning();
  const repeat = f.service.morning();
  await started.promise;
  try {
    assert.equal((await request(f.handle, 'GET', `/p/${link}`)).status, 200);
    await f.owner('/today');
    assert.match(f.messenger.sent.at(-1).text, /I am preparing/);
    await f.owner('/pause 3');
    assert.match(f.messenger.sent.at(-1).text, /Paused for 3 days/);
  } finally {
    reply.resolve({ phrases: { 'event.1': studyWords } });
  }
  assert.deepEqual(await Promise.all([morning, repeat]), ['paused', 'paused']);
  assert.equal(calls, 1);
  assert.doesNotMatch(await readFile(f.file, 'utf8'), /Algorithms class/);
});

test('The owner can supply both lines verbatim when the model is off', async (t) => {
  const f = await fixture(t);
  await f.owner('/say Hackathon work');
  const note = f.messenger.sent.at(-1);
  assert.deepEqual(note.picture.card.fact.map(({ text }) => text), ['Hackathon work', 'Hackathon work']);
  assert.match(note.text, /Words you wrote/);
  assert.equal(validateCard(note.picture.card, note.picture.sources), true);
  await f.use('Approve');
  assert.equal((await f.state()).published.sources.fact.id, 'owner.say');
});

test('The model can suggest Hindi for owner words without delaying the command', { timeout: 3000 }, async (t) => {
  const reply = Promise.withResolvers();
  const shown = Promise.withResolvers();
  const messenger = new FakeMessenger();
  const originalSend = messenger.send.bind(messenger);
  messenger.send = async (note) => {
    await originalSend(note);
    if (note.picture?.proposal) shown.resolve();
  };
  const model = { suggest(input) {
    assert.deepEqual(input, { task: 'phrase', ownerWords: 'Hackathon work' });
    return reply.promise;
  } };
  const f = await fixture(t, {}, { model, messenger });
  await f.owner('/say Hackathon work');
  assert.equal(f.messenger.sent.at(-1).picture.card.fact[0].text, 'Hackathon work');
  reply.resolve({ hi: 'हैकाथॉन का काम', en: 'Invented extra words' });
  await shown.promise;
  assert.deepEqual(f.messenger.sent.at(-1).picture.card.fact.map(({ text }) => text), ['हैकाथॉन का काम', 'Hackathon work']);
  assert.match(f.messenger.sent.at(-1).text, /waiting for approval/);
  await f.use('Approve');
  assert.match((await f.state()).current.receipt, /Words suggested by the agent, approved by you/);
});

test('Calendar title echoes and model reasons do not enter state or the owner preview', async (t) => {
  const model = { suggest: () => ({ phrases: {
    'event.1': { ...studyWords, en: 'A VELMORA   PRACTICE session' },
    'event.2': { ...studyWords, action: 'hold', reason: 'Neralis workshop is private' },
    'event.3': { ...studyWords, kind: ['study'] },
  } }) };
  const f = await fixture(t, { [day]: [event('Velmora practice'), event('Neralis workshop'), event('Example class')] }, { model });
  await f.service.morning();
  const note = f.messenger.sent.at(-1);
  assert.match(note.text, /2 plans had no safe words/);
  assert.match(note.text, /The agent kept this plan private/);
  assert.deepEqual(note.picture.card.fact, []);
  assert.doesNotMatch(await readFile(f.file, 'utf8'), /velmora|neralis|example class/i);
});

test('An old saved proposal put in the published slot stays off the parent page and out of Today', async (t) => {
  const model = { suggest: () => ({ phrases: { 'event.1': studyWords } }) };
  const f = await fixture(t, { [day]: [event('Practice session')] }, { model });
  const link = await f.parentLink();
  await f.service.morning();
  await f.store.run(async (state, save) => {
    state.published = { ...state.current.draft, day };
    state.current = null;
    await save();
  });
  const page = await request(f.handle, 'GET', `/p/${link}`);
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.body, /Algorithms class|एल्गोरिदम/);
  assert.equal((await request(f.handle, 'GET', `/p/${link}/card.svg`)).status, 404);
  await f.owner('/today');
  assert.equal(f.messenger.sent.at(-1).picture, undefined);
});

test('A saved approved picture opens even when older state lacks newer fields and the receipt', async (t) => {
  const f = await fixture(t, { [day]: [event('Exam')] });
  const link = await f.parentLink();
  await f.service.morning();
  await f.use('Approve');
  const { published, parents } = await f.state();
  await writeFile(f.file, JSON.stringify({ published, parents }));
  assert.equal((await request(f.handle, 'GET', `/p/${link}/card.svg`)).status, 200);
  assert.equal(await f.service.morning(), 'skipped');
  assert.deepEqual(f.calendar.calls, [day]);
  await f.owner('/today');
  assert.match(f.messenger.sent.at(-1).text, /Today’s approved card/);
  assert.deepEqual(f.messenger.sent.at(-1).picture, published);
});

test('A hung model is cut off and its late reply cannot change the fallback card', { timeout: 3000 }, async (t) => {
  const reply = Promise.withResolvers();
  let signal;
  const model = { suggest(_input, callSignal) { signal = callSignal; return reply.promise; } };
  const f = await fixture(t, { [day]: [event('Exam'), event('Practice session')] }, { model, modelDeadline: 15 });
  assert.equal(await f.service.morning(), 'review');
  assert.equal(signal.aborted, true);
  assert.match(f.messenger.sent[0].text, /could not get words from the agent/);
  assert.match(f.messenger.sent[0].text, /Exam at 11 AM/);
  reply.resolve({ phrases: { 'event.2': studyWords } });
  await f.use('Approve');
  assert.doesNotMatch(await readFile(f.file, 'utf8'), /Algorithms class/);
});

test('Skip during model work takes effect before the reply and sends no draft', { timeout: 3000 }, async (t) => {
  const started = Promise.withResolvers();
  const reply = Promise.withResolvers();
  const model = { suggest() { started.resolve(); return reply.promise; } };
  const f = await fixture(t, { [day]: [event('Practice session')] }, { model });
  const morning = f.service.morning();
  await started.promise;
  try {
    await f.owner('/skip');
    assert.equal(f.messenger.sent.at(-1).text, 'Skipped today.');
    assert.equal((await f.state()).current.status, 'skipped');
  } finally {
    reply.resolve({ phrases: { 'event.1': studyWords } });
  }
  assert.equal(await morning, 'skipped');
  assert.equal(await f.service.morning(), 'skipped');
  assert.equal(f.messenger.sent.length, 1);
});

test('Pausing then resuming preserves the draft without a second scheduled send', async (t) => {
  const f = await fixture(t, { [day]: [event('Exam')] });
  await f.service.morning();
  const stale = button(f.messenger, 'Approve');
  await f.owner('/pause 1');
  await f.owner('/resume');
  assert.equal(await f.service.morning(), 'review');
  assert.deepEqual(f.calendar.calls, [day]);
  assert.equal(f.messenger.sent.filter(({ picture }) => picture).length, 1);
  await f.service.owner({ id: 'stale.resume', callback: stale });
  assert.equal((await f.state()).published, null);
  await f.owner('/today');
  await f.use('Approve');
  assert.match((await f.state()).published.card.fact[1].text, /Exam/);
});

test('Two service instances sharing one file cannot both deliver the same morning', { timeout: 3000 }, async (t) => {
  const bothStarted = Promise.withResolvers();
  const release = Promise.withResolvers();
  let calls = 0;
  const calendar = { async events() {
    if (++calls === 2) bothStarted.resolve();
    await release.promise;
    return [event('Exam')];
  } };
  const f = await fixture(t, {}, { calendar });
  const second = createService({ store: new JsonStore(f.file), calendar, messenger: f.messenger,
    now: () => new Date(`${day}T06:30:00+05:30`), timers: false });
  const results = [f.service.morning(), second.morning()];
  await bothStarted.promise;
  release.resolve();
  assert.deepEqual(await Promise.all(results), ['review', 'review']);
  assert.equal(f.messenger.sent.length, 1);
});

test('Parent pages show readable language changes and a persistent acknowledgement after undo closes', async (t) => {
  const f = await fixture(t, { [day]: [event('Exam')] });
  const link = await f.parentLink();
  const path = `/p/${link}`;
  const empty = await request(f.handle, 'GET', path);
  assert.match(empty.body, /Some days there may be no card/);
  assert.match(empty.body, /<span lang="hi">कुछ खा लो<\/span><span lang="en">Eat something<\/span>/);
  await f.service.morning();
  await f.use('Approve');
  const approved = await request(f.handle, 'GET', path);
  assert.match(approved.body, /<figcaption>.*<span lang="hi">सुबह 11 बजे परीक्षा<\/span><span lang="en">Exam at 11 AM<\/span>/);
  const { form } = await f.service.parent(link);
  const push = await request(f.handle, 'POST', `${path}/tap`, new URLSearchParams({ form, tap: 'call' }).toString(),
    { 'content-type': 'application/x-www-form-urlencoded' });
  const back = push.headers.Location;
  assert.match((await request(f.handle, 'GET', back)).body, /role="status"[^>]*autofocus[^]*You can still undo/);
  f.advance(undoMs + 1);
  await f.service.flush();
  const recorded = await request(f.handle, 'GET', back);
  assert.match(recorded.body, /Your tap was recorded/);
  assert.doesNotMatch(recorded.body, /name="undo"/);
});
