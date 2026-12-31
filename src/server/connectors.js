import { addDays, strip, zone } from '../core/calendar.js';
import { validateDraft } from '../core/words.js';
import { renderCard } from '../card/render.js';
import { rasterize } from './raster.js';
import { readIcalDay } from './ical.js';

export { parseIcal } from './ical.js';

export class FakeCalendar {
  constructor(days = {}) { this.days = days; this.calls = []; }
  async events(day) { this.calls.push(day); return structuredClone(this.days[day] ?? []); }
}

export class FakeMessenger {
  constructor() { this.sent = []; this.acknowledged = []; }
  async send(note) { this.sent.push(structuredClone(note)); }
  async ack(id) { this.acknowledged.push(id); }
}

function connectorUrl(base, suffix = '') {
  const url = new URL(base);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error('Invalid connector address');
  }
  if (suffix) url.pathname = `${url.pathname.replace(/\/$/, '')}/${suffix}`;
  return url;
}

async function readConnector(fetcher, url, options = {}, limit = 1_000_000) {
  const response = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Connector request failed');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error('Connector response is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export class GoogleCalendar {
  constructor(base, id = 'primary', fetcher = globalThis.fetch) {
    this.base = base;
    this.id = id;
    this.fetcher = fetcher;
  }

  async events(day) {
    const url = connectorUrl(this.base, `calendar/v3/calendars/${encodeURIComponent(this.id)}/events`);
    url.searchParams.set('timeMin', `${day}T00:00:00+05:30`);
    url.searchParams.set('timeMax', `${addDays(day, 1)}T00:00:00+05:30`);
    url.searchParams.set('timeZone', zone);
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('orderBy', 'startTime');
    url.searchParams.set('maxResults', '250');
    url.searchParams.set('fields', 'items(summary,start(date,dateTime),end(date,dateTime)),nextPageToken');
    const events = [];
    for (let page = 0; page < 12; page++) {
      const result = JSON.parse(await readConnector(this.fetcher, url));
      if (result.items !== undefined && !Array.isArray(result.items)) throw new Error('Unexpected calendar response');
      for (const item of result.items ?? []) {
        events.push(strip({ title: item.summary, start: item.start?.dateTime ?? item.start?.date,
          end: item.end?.dateTime ?? item.end?.date }));
      }
      if (!result.nextPageToken) return events;
      if (typeof result.nextPageToken !== 'string') throw new Error('Unexpected page token');
      url.searchParams.set('pageToken', result.nextPageToken);
    }
    throw new Error('Too many calendar pages');
  }
}

export class IcalCalendar {
  constructor(address, fetcher = globalThis.fetch) { this.address = address; this.fetcher = fetcher; }
  async readDay(day) {
    const base = connectorUrl(this.address);
    const url = /\.ics$/i.test(base.pathname) ? base : connectorUrl(base, 'basic.ics');
    return readIcalDay(await readConnector(this.fetcher, url, {}, 5_000_000), day);
  }
  async events(day) { return (await this.readDay(day)).events; }
}

export class TelegramMessenger {
  constructor(base, chat, fetcher = globalThis.fetch, raster = rasterize) {
    this.base = base;
    this.chat = chat;
    this.fetcher = fetcher;
    this.raster = raster;
  }

  async request(method, body) {
    const form = body instanceof FormData;
    const reply = JSON.parse(await readConnector(this.fetcher, connectorUrl(this.base, method), {
      method: 'POST', body: form ? body : JSON.stringify(body),
      ...(form ? {} : { headers: { 'content-type': 'application/json' } }),
    }));
    if (reply.ok !== true) throw new Error('Message request failed');
  }

  async send({ text, picture, buttons = [] }) {
    const markup = { inline_keyboard: buttons.map((row) => row.map(({ text, data }) => ({ text, callback_data: data }))) };
    if (picture) {
      if (!validateDraft(picture)) throw new Error('Invalid card');
      const svg = renderCard(picture.card, picture);
      let png;
      try { png = await this.raster(svg); } catch { /* Send the SVG with a note. */ }
      const notice = 'I could not make a PNG. Here is the SVG.';
      const caption = png ? text : `${notice}\n\n${text}`;
      const form = new FormData();
      form.set('chat_id', this.chat);
      if (png) form.set('photo', new Blob([png], { type: 'image/png' }), 'good-morning.png');
      else form.set('document', new Blob([svg], { type: 'image/svg+xml' }), 'good-morning.svg');
      if (caption.length <= 960) {
        form.set('caption', caption);
        if (buttons.length) form.set('reply_markup', JSON.stringify(markup));
      } else if (!png) form.set('caption', notice);
      await this.request(png ? 'sendPhoto' : 'sendDocument', form);
      if (caption.length <= 960) return;
    }
    await this.request('sendMessage', { chat_id: this.chat, text, link_preview_options: { is_disabled: true },
      ...(buttons.length ? { reply_markup: markup } : {}) });
  }

  async ack(id) { await this.request('answerCallbackQuery', { callback_query_id: id }); }
}
