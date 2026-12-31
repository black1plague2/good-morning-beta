const secret = process.env.SCHEDULE_SECRET;
if (!secret) throw new Error('Set SCHEDULE_SECRET.');
const port = Number(process.env.PORT ?? 8080);
const result = await fetch(`http://127.0.0.1:${port}/internal/morning`, {
  method: 'POST',
  headers: { 'x-morning-secret': secret },
  signal: AbortSignal.timeout(300_000),
});
if (!result.ok) throw new Error(`Morning request failed with status ${result.status}.`);
process.stdout.write('Morning checked.\n');
