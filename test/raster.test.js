import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { makeCard } from '../src/core/words.js';
import { TelegramMessenger } from '../src/server/connectors.js';
import { rasterize } from '../src/server/raster.js';

function blankPng() {
  const size = Buffer.alloc(13);
  size.writeUInt32BE(1080, 0);
  size.writeUInt32BE(1350, 4);
  size[8] = 1;
  const chunk = (type, data = Buffer.alloc(0)) => {
    const bytes = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    const checksum = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    checksum.writeUInt32BE(crc32(bytes));
    return Buffer.concat([length, bytes, checksum]);
  };
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', size),
    chunk('IDAT', deflateSync(Buffer.alloc((1080 / 8 + 1) * 1350))), chunk('IEND')]);
}

const png = blankPng();

function fakeCommand({ output = png, status = 0, silent = false, missing = false } = {}) {
  const calls = [];
  let stopped = 0;
  const run = (program, args, options) => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), kill() { stopped++; },
    });
    const call = { program, args, options, input: '' };
    calls.push(call);
    child.stdin.setEncoding('utf8').on('data', (part) => { call.input += part; });
    child.stdin.on('end', () => {
      if (silent) return;
      if (missing) { child.emit('error', new Error('Fake missing command')); return; }
      child.stdout.write(output.subarray(0, 11));
      child.stdout.end(output.subarray(11));
      child.emit('close', status);
    });
    return child;
  };
  return { run, calls, stopped: () => stopped };
}

test('Raster sends SVG to the command without a shell and returns a real PNG as Telegram photo', async () => {
  const fake = fakeCommand();
  const requests = [];
  const telegram = new TelegramMessenger('https://connector.example.invalid/bot/', '12345', async (url, options) => {
    requests.push({ url, options });
    return new Response('{"ok":true}');
  }, (svg) => rasterize(svg, { run: fake.run }));
  const draft = makeCard({ id: 'event.1', kind: 'plan', key: 'exam', time: '11:00' });
  const buttons = [[{ text: 'Approve', data: 'd:fake:approve' }]];
  await telegram.send({ text: 'For your approval.', picture: draft, buttons });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.pathname, '/bot/sendPhoto');
  assert.equal(requests[0].options.method, 'POST');
  const form = requests[0].options.body;
  assert.ok(form instanceof FormData);
  assert.equal(form.get('chat_id'), '12345');
  assert.equal(form.get('photo').type, 'image/png');
  assert.equal(form.get('photo').name, 'good-morning.png');
  assert.deepEqual(Buffer.from(await form.get('photo').arrayBuffer()), png);
  assert.equal(form.get('caption'), 'For your approval.');
  assert.deepEqual(JSON.parse(form.get('reply_markup')), { inline_keyboard: [[{ text: 'Approve', callback_data: 'd:fake:approve' }]] });
  assert.equal(fake.calls.length, 1);
  const [{ program, args, options, input }] = fake.calls;
  assert.equal(program, 'rsvg-convert');
  assert.deepEqual(args, ['--format=png', '--width=1080', '--height=1350']);
  assert.equal(options.shell, false);
  assert.deepEqual(options.stdio, ['pipe', 'pipe', 'ignore']);
  assert.match(input, /<svg[^]*Exam at 11 AM/);
});

test('Raster rejects a bad signature, wrong dimensions, truncated output and nonzero exit', async () => {
  const wrongSize = Buffer.from(png);
  wrongSize.writeUInt32BE(1000, 16);
  for (const options of [{ output: Buffer.from('not a PNG') }, { output: wrongSize },
    { output: png.subarray(0, -4) }, { status: 1 }, { missing: true }]) {
    await assert.rejects(rasterize('<svg/>', { run: fakeCommand(options).run }), /Could not make a PNG/);
  }
});

test('Raster stops a stalled or oversized command', async () => {
  const stalled = fakeCommand({ silent: true });
  await assert.rejects(rasterize('<svg/>', { run: stalled.run, timeout: 10 }), /Could not make a PNG/);
  assert.equal(stalled.stopped(), 1);
  const oversized = fakeCommand();
  await assert.rejects(rasterize('<svg/>', { run: oversized.run, limit: png.length - 1 }), /Could not make a PNG/);
  assert.equal(oversized.stopped(), 1);
});
