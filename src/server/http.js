import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { renderCard } from '../card/render.js';
import { validateCard } from '../core/words.js';
import { parentPage } from './parent.js';

const css = readFileSync(new URL('./parent.css', import.meta.url), 'utf8');
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

function send(res, code, text, contentType = 'text/plain; charset=utf-8', headers = {}) {
  res.writeHead(code, { ...privateHeaders, 'Content-Type': contentType, ...headers });
  res.end(text);
}

function secretMatches(value, expected) {
  if (typeof value !== 'string' || typeof expected !== 'string' || !expected) return false;
  const incoming = Buffer.from(value);
  const secret = Buffer.from(expected);
  return incoming.length === secret.length && timingSafeEqual(incoming, secret);
}

function requestError(code) { return Object.assign(new Error(), { status: code }); }

async function body(req, max) {
  if (Number(req.headers['content-length']) > max) throw requestError(413);
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > max) throw requestError(413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function telegramOwner(update, ownerChat) {
  if (!Number.isSafeInteger(update?.update_id)) return null;
  const query = update.callback_query;
  const message = query ? query.message : update.message;
  const from = query ? query.from : message?.from;
  if (!ownerChat || message?.chat?.type !== 'private' ||
      String(message.chat.id) !== ownerChat || String(from?.id) !== ownerChat || from?.is_bot === true) return null;
  const id = `telegram.${update.update_id}`;
  if (query) {
    if (typeof query.id !== 'string' || typeof query.data !== 'string' ||
        query.id.length > 128 || Buffer.byteLength(query.data) > 64) return null;
    return { id, callback: query.data, ack: query.id };
  }
  if (typeof message.text !== 'string' || message.text.length > 512) return null;
  return { id, input: message.text };
}

const unauthorized = (res) => send(res, 403, 'This request is private.');

export function createHandler({ service, messenger, ownerChat = '', webhookSecret = '', scheduleSecret = '' }) {
  return async function handle(req, res) {
    try {
      const url = new URL(req.url, 'http://morning.invalid');
      const { pathname } = url;
      if (pathname === '/hooks/telegram') {
        if (req.method !== 'POST') return send(res, 405, 'Use POST.', undefined, { Allow: 'POST' });
        if (!secretMatches(req.headers['x-telegram-bot-api-secret-token'], webhookSecret)) return unauthorized(res);
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw requestError(415);
        const data = await body(req, 32_768);
        let update;
        try { update = JSON.parse(data); } catch { throw requestError(400); }
        const owner = telegramOwner(update, ownerChat);
        if (!owner) return unauthorized(res);
        if (owner.ack) await messenger.ack(owner.ack).catch(() => {});
        await service.owner(owner);
        return send(res, 200, 'Received.');
      }
      if (pathname === '/internal/morning') {
        if (req.method !== 'POST') return send(res, 405, 'Use POST.', undefined, { Allow: 'POST' });
        if (!secretMatches(req.headers['x-morning-secret'], scheduleSecret)) return unauthorized(res);
        if ((await body(req, 128)).length) throw requestError(400);
        await service.morning();
        return send(res, 200, 'Morning checked.');
      }
      if (req.method === 'GET' && pathname === '/health') return send(res, 200, 'Ready.');
      if (req.method === 'GET' && pathname === '/parent.css') return send(res, 200, css, 'text/css; charset=utf-8');
      const page = /^\/p\/([A-Za-z0-9_-]{24})(?:\/(card\.svg|tap))?$/.exec(pathname);
      if (!page) return send(res, 404, 'Page not found.');
      const [, link, kind] = page;
      if (kind === 'tap' && req.method === 'POST') {
        if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw requestError(415);
        const fields = new URLSearchParams(await body(req, 512));
        const press = { form: fields.get('form'), tap: fields.get('tap'), undo: fields.get('undo') };
        const view = await service.parent(link, press);
        if (!view) return send(res, 404, 'Page not found.');
        if (view.status === 'tapped' || view.status === 'undone') {
          const query = view.status === 'tapped' ? `?tap=${view.id}` : '?undone=1';
          return send(res, 303, 'Back to the card.', undefined, { Location: `/p/${link}${query}` });
        }
        return send(res, view.status === 'invalid' ? 403 : view.status === 'limit' ? 429 : 409,
          parentPage(link, view, true), 'text/html; charset=utf-8');
      }
      if (kind === 'tap' || req.method !== 'GET') {
        return send(res, 405, kind === 'tap' ? 'Use POST.' : 'Use GET.', undefined, { Allow: kind === 'tap' ? 'POST' : 'GET' });
      }
      const view = await service.parent(link, null, url.searchParams.get('tap'));
      if (!view) return send(res, 404, 'Page not found.');
      if (kind === 'card.svg') {
        if (!view.picture) return send(res, 404, 'No card today.');
        const { card, sources } = view.picture;
        if (!validateCard(card, sources)) throw new Error('Invalid card');
        return send(res, 200, renderCard(card, view.picture), 'image/svg+xml; charset=utf-8');
      }
      if (url.searchParams.get('undone') === '1') view.status = 'undone';
      return send(res, 200, parentPage(link, view), 'text/html; charset=utf-8');
    } catch (error) {
      req.resume();
      const statuses = { 413: 'This request is too large.', 415: 'This format does not work.', 400: 'This request could not be read.' };
      if (Object.hasOwn(statuses, error?.status)) return send(res, error.status, statuses[error.status]);
      return send(res, 503, 'Please try again later.');
    }
  };
}
