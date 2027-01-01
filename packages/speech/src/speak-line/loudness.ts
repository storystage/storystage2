/**
 * Each voice as loud as the others (S1, 1 Jan 2027; spec 06, 4.3). Kokoro's voices aren't: in one
 * film, a woman was 4 dB louder than the wolf she was talking to. Each has one fixed amount, so a
 * shout is still louder than a whisper, and a line made on the device matches the recorded ones
 * beside it.
 */

/**
 * How far each voice is turned up or down, in dB. Measured on the same twelve lines in each voice,
 * changed as each preset changes it, by loudness as heard (LUFS, ITU-R BS.1770). The change of pitch
 * moves that by 0.5 dB or less, so an amount goes with the voice alone. Learn's two voices
 * (`bf_emma`, `af_heart`) are what the rest of their accent is matched to: they aren't here, and
 * neither is anything else. None moves by more than 3 dB (S1), so `am_adam` and `am_puck` stay a
 * little over 1 dB louder than the rest, and `af_nova` 0.5 dB quieter.
 */
export const VOICE_LEVELS: Readonly<Record<string, number>> = {
  bf_isabella: -3,
  bf_lily: 1,
  bf_alice: 0.5,
  bm_george: 1,
  bm_lewis: 2.5,
  bm_daniel: 1,
  bm_fable: 0.5,
  af_bella: -0.5,
  af_nicole: -1,
  af_sarah: -2,
  af_sky: 1,
  af_nova: 3,
  af_river: -1.5,
  am_adam: -3,
  am_michael: 1,
  am_eric: -1.5,
  am_liam: -1,
  am_onyx: -0.5,
  am_echo: -1,
  am_puck: -3,
};

/** The highest a sample may go once a voice is turned up: just below the limit, where it clips. */
const CEILING = 0.97;

/** The least, or the average, of each sample and those within `reach` either side. */
function around(input: Float32Array, reach: number, kind: 'least' | 'average'): Float32Array {
  const out = new Float32Array(input.length);
  if (kind === 'average') {
    let sum = 0;
    for (let i = -reach; i < input.length; i++) {
      sum += input[i + reach] ?? 1;
      if (i >= 0) {
        out[i] = sum / (2 * reach + 1);
        sum -= input[i - reach] ?? 1;
      } else if (i === -reach) sum += reach; // those before the start count as 1
    }
    return out;
  }
  out.fill(1);
  for (let i = 0; i < input.length; i++) {
    const x = input[i]!;
    if (x >= 1) continue;
    for (let j = Math.max(0, i - reach); j <= Math.min(input.length - 1, i + reach); j++)
      if (x < out[j]!) out[j] = x;
  }
  return out;
}

/**
 * Turns the few moments above the ceiling down, and smoothly, over 5 ms either side: cutting them
 * off flat would be heard as a crackle.
 */
function limit(samples: Float32Array, sampleRate: number): Float32Array {
  const reach = Math.round(sampleRate * 0.005);
  const needed = samples.map((x) => Math.min(1, CEILING / Math.max(Math.abs(x), CEILING)));
  const turned = around(around(needed, reach, 'least'), reach, 'average');
  return samples.map((x, i) => x * turned[i]!);
}

/** `samples` turned up or down by its voice's amount. A voice with none is returned as it is. */
export function level(
  samples: Float32Array,
  sampleRate: number,
  base: string | undefined,
): Float32Array {
  const db = base !== undefined && Object.hasOwn(VOICE_LEVELS, base) ? VOICE_LEVELS[base]! : 0;
  if (db === 0) return samples;
  const gain = 10 ** (db / 20);
  const out = samples.map((x) => x * gain);
  return out.some((x) => Math.abs(x) > CEILING) ? limit(out, sampleRate) : out;
}
