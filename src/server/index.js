import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { dayKey } from '../core/calendar.js';
import { modelFromEnvironment } from '../core/cli-model.js';
import { FakeCalendar, FakeMessenger, GoogleCalendar, IcalCalendar, TelegramMessenger } from './connectors.js';
import { createHandler } from './http.js';
import { createService } from './service.js';
import { JsonStore } from './storage.js';

function required(env, name) {
  if (!env[name]) throw new Error(`Set ${name}.`);
  return env[name];
}

export function makeApp(env = process.env) {
  let calendar;
  switch (env.CALENDAR_SOURCE ?? 'fake') {
    case 'google':
      calendar = new GoogleCalendar(required(env, 'GOOGLE_CONNECTOR_BASE'), env.CALENDAR_ID);
      break;
    case 'ical':
      calendar = new IcalCalendar(env.ICAL_CONNECTOR_BASE || required(env, 'ICAL_CONNECTOR_URL'));
      break;
    case 'fake': {
      const today = dayKey();
      calendar = new FakeCalendar({ [today]: [
        { title: 'Exam', start: `${today}T11:00:00+05:30`, end: `${today}T12:00:00+05:30` },
        { title: 'Dinner with Rumi', start: `${today}T18:00:00+05:30`, end: `${today}T19:00:00+05:30` },
      ] });
      break;
    }
    default: throw new Error('Choose a calendar source.');
  }
  const ownerChat = env.TELEGRAM_CONNECTOR_BASE ? required(env, 'OWNER_CHAT_ID') : env.OWNER_CHAT_ID;
  const webhookSecret = env.TELEGRAM_CONNECTOR_BASE ? required(env, 'TELEGRAM_WEBHOOK_SECRET') : env.TELEGRAM_WEBHOOK_SECRET;
  if (ownerChat && !/^\d{1,20}$/.test(ownerChat)) throw new Error('Set a private owner chat id.');
  const messenger = env.TELEGRAM_CONNECTOR_BASE
    ? new TelegramMessenger(env.TELEGRAM_CONNECTOR_BASE, ownerChat)
    : new FakeMessenger();
  if (env.MODEL && !['off', 'claude', 'codex'].includes(env.MODEL)) throw new Error('Choose a model or use off.');
  let parentBase = '';
  if (env.PARENT_BASE) {
    const url = new URL(env.PARENT_BASE);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
        !(url.protocol === 'https:' || (local && url.protocol === 'http:'))) throw new Error('Set a parent site origin.');
    parentBase = url.origin;
  }
  const store = new JsonStore(resolve(env.STATE_FILE ?? '.data/state.json'));
  const service = createService({
    store, calendar, messenger, parentBase, model: modelFromEnvironment(env.MODEL, undefined, undefined, env.MODEL_NAME ?? ''),
  });
  const handle = createHandler({ service, messenger, ownerChat, webhookSecret, scheduleSecret: env.SCHEDULE_SECRET });
  return { service, handle, messenger };
}

if (import.meta.main) {
  try {
    const { handle, service } = makeApp();
    await service.flush();
    const server = createServer({ requestTimeout: 20_000, headersTimeout: 10_000, maxHeaderSize: 8192 }, handle);
    server.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? '127.0.0.1', () => {
      process.stdout.write('Good Morning Beta is ready.\n');
    });
    server.on('close', service.close);
    server.on('error', () => {
      process.stderr.write('Could not start the server.\n');
      process.exitCode = 1;
    });
  } catch {
    process.stderr.write('Check the server settings and state file.\n');
    process.exitCode = 1;
  }
}
