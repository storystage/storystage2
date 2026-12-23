/**
 * Spike 11.5: how fast Mediabunny's WASM AAC encoder (@mediabunny/aac-encoder, FFmpeg's own AAC
 * encoder) is on a device whose browser can't encode AAC, such as the reference Chromebook
 * (spike 1.8 there: avc true, aac false). The film's track is one mono channel at 48 kHz, fed in
 * 1-second chunks, as packages/export does.
 */

/** The film's track rate (packages/export's TRACK_RATE). */
export const RATE = 48_000;

/**
 * A speech-like test signal: syllables of a few voiced harmonics with a little noise, in bursts
 * with gaps, at about a third of full scale. Seeded, so every run encodes the same samples.
 */
export function signal(seconds: number, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  let seed = 0x2545f491;
  const noise = () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 2 ** 31 - 1;
  };
  const syllable = 0.25 * rate;
  for (let i = 0; i < out.length; i++) {
    const n = Math.floor(i / syllable);
    const inSyllable = (i % syllable) / syllable;
    // Every fourth syllable is a gap, as between words.
    const envelope = n % 4 === 3 ? 0 : Math.sin(Math.PI * inSyllable);
    const pitch = 110 + 40 * Math.sin(n * 1.7);
    const t = i / rate;
    let voiced = 0;
    for (let h = 1; h <= 5; h++) voiced += Math.sin(2 * Math.PI * pitch * h * t) / h;
    out[i] = 0.33 * envelope * (0.8 * (voiced / 2.3) + 0.2 * noise());
  }
  return out;
}

export interface Run {
  /** 'native' is the browser's own WebCodecs encoder; 'wasm' is the fallback. */
  readonly encoder: 'native' | 'wasm';
  readonly seconds: number;
  readonly encodeMs: number;
  readonly bytes: number;
  /** What the MP4's audio track reads back as. */
  readonly codec: string | null;
  readonly decodedSeconds: number | null;
}

/** How many times faster than real time a run was. */
export const speedOf = (r: Pick<Run, 'seconds' | 'encodeMs'>) => r.seconds / (r.encodeMs / 1000);

/**
 * The bar from the plan: the sound may add at most a tenth to an export that runs at about real
 * time (spike 1.8), so the encoder must run at 10× real time or faster.
 */
export const FAST_ENOUGH = 10;

/** One line for the owner to send: the fallback's speed, and what a 10-minute film costs. */
export function words(r: Run): string {
  const speed = speedOf(r);
  const tenMinutes = 600 / speed;
  const right =
    r.codec === 'aac' && r.decodedSeconds !== null && Math.abs(r.decodedSeconds - r.seconds) < 0.1;
  if (!right)
    return `The fallback made a file that doesn't read back as ${r.seconds} s of AAC (it read ${r.codec ?? 'no audio'}, ${r.decodedSeconds ?? '?'} s).`;
  const verdict = speed >= FAST_ENOUGH ? 'Fast enough' : 'Too slow';
  return `${verdict}: the fallback encodes sound at ${speed.toFixed(1)}× real time, so a 10-minute film's sound takes about ${Math.round(tenMinutes)} s.`;
}
