import { describe, expect, it } from 'vitest';
import { timedTake, wipe } from './take.ts';

/** Takes the audio as the worker recogniser does: transferred, so the caller's array is detached. */
const transferring = (words: string, fail?: Error) => ({
  transcribe: (audio: Float32Array) => {
    structuredClone(audio.buffer, { transfer: [audio.buffer] });
    return fail ? Promise.reject(fail) : Promise.resolve(words);
  },
});

describe("the device page's take", () => {
  it('gives the words when the recogniser takes the audio away (the Chromebook, 23 Dec)', async () => {
    const audio = new Float32Array([0.1, 0.2, 0.3]);
    let t = 1000;
    const take = await timedTake(transferring('make the dog jump'), audio, 16000, () => (t += 250));
    expect(take).toEqual({ words: 'make the dog jump', heardMs: 250 });
    expect(audio.byteLength).toBe(0);
  });

  it("passes on the recogniser's own error, not one from wiping", async () => {
    const audio = new Float32Array([0.1]);
    const failure = new Error('out_of_memory');
    await expect(timedTake(transferring('', failure), audio, 16000)).rejects.toBe(failure);
  });

  it('zeroes audio the recogniser left with the page', async () => {
    const audio = new Float32Array([0.5, -0.5]);
    await timedTake({ transcribe: () => Promise.resolve('hi') }, audio, 16000);
    expect([...audio]).toEqual([0, 0]);
  });

  it('wipes a detached array without throwing', () => {
    const audio = new Float32Array([1]);
    structuredClone(audio.buffer, { transfer: [audio.buffer] });
    expect(() => wipe(audio)).not.toThrow();
  });
});
