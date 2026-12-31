import { spawn } from 'node:child_process';

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ending = Buffer.from('0000000049454e44ae426082', 'hex');

export function rasterize(svg, { run = spawn, timeout = 8_000, limit = 8_000_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = run('rsvg-convert', ['--format=png', '--width=1080', '--height=1350'], {
      shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    const chunks = [];
    let size = 0;
    let settled = false;
    function fail() {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      reject(new Error('Could not make a PNG'));
    }
    const timer = setTimeout(fail, timeout);
    child.on('error', fail);
    child.stdin.on('error', fail);
    child.stdout.on('error', fail);
    child.stdout.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) fail();
      else chunks.push(chunk);
    });
    child.on('close', (code) => {
      if (settled) return;
      if (code !== 0) return fail();
      const png = Buffer.concat(chunks, size);
      if (png.length < 57 || !png.subarray(0, 8).equals(signature) || png.readUInt32BE(8) !== 13 ||
          png.toString('ascii', 12, 16) !== 'IHDR' || png.readUInt32BE(16) !== 1080 || png.readUInt32BE(20) !== 1350 ||
          !png.subarray(-ending.length).equals(ending)) {
        return fail();
      }
      settled = true;
      clearTimeout(timer);
      resolve(png);
    });
    child.stdin.end(svg, 'utf8');
  });
}
