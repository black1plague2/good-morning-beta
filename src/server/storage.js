import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pair } from '../core/words.js';

export const token = (size = 18) => randomBytes(size).toString('base64url');
const writes = new Map();

export function emptyState() {
  return {
    current: null, published: null, lastMorning: null, pauseUntil: null, ate: null,
    rules: {}, learned: [], recent: [], parents: {}, taps: [],
    updates: [], outgoing: [], deliveryMissed: 0,
  };
}

function refreshQuietLine(picture) {
  const source = picture?.sources?.fact;
  const lines = picture?.card?.fact;
  const oldLine = lines?.[0]?.text;
  if (source?.key !== 'quiet' || source.id !== 'owner.quiet' ||
      !['आपकी याद आ रही है।', 'आपके बारे में सोच रहा हूँ।'].includes(oldLine)) return;
  picture.card.fact = pair(source);
  return (text) => text?.replace(oldLine, picture.card.fact[0].text);
}

export class JsonStore {
  constructor(file) { this.file = resolve(file); }

  run(work) {
    const result = (writes.get(this.file) ?? Promise.resolve()).then(async () => {
      const state = await this.#read();
      return work(state, () => this.#write(state));
    });
    const tail = result.catch(() => {}).then(() => {
      if (writes.get(this.file) === tail) writes.delete(this.file);
    });
    writes.set(this.file, tail);
    return result;
  }

  async #read() {
    try {
      const state = { ...emptyState(), ...JSON.parse(await readFile(this.file, 'utf8')) };
      if (!state.lastMorning && (state.current?.draft || ['approved', 'skipped'].includes(state.current?.status))) {
        state.lastMorning = state.current.day;
      }
      state.lastMorning ??= state.published?.day ?? null;
      refreshQuietLine(state.current?.draft);
      const refreshReceipt = refreshQuietLine(state.published);
      if (refreshReceipt && state.current?.receipt) state.current.receipt = refreshReceipt(state.current.receipt);
      for (const note of state.outgoing) {
        const refreshNote = refreshQuietLine(note.picture);
        if (refreshNote) note.text = refreshNote(note.text);
      }
      return state;
    } catch (error) {
      if (error.code === 'ENOENT') return emptyState();
      throw error;
    }
  }

  async #write(state) {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
    const tmp = `${this.file}.${token(8)}.tmp`;
    try {
      await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, { flag: 'wx', mode: 0o600, flush: true });
      await rename(tmp, this.file);
    } finally {
      await rm(tmp, { force: true });
    }
  }
}
