/**
 * Whether this browser starts a shelf MP3 on time (spec 08 section 4; the iPad's run sheet, step
 * 8). An MP3 encoder puts a short silence before the sound and pads the end; the file's LAME tag
 * says how much. Chrome and Edge trim both, sample for sample (S3's measurement, 29 Nov 2026), so
 * neither Rehearse nor the export corrects for it. Safari is unconfirmed: if it keeps the delay,
 * every shelf sound starts late by it, 13 to 25 ms for the click this page uses (the later if it
 * keeps the decoder's own delay too): too little to hear, but enough to tell here.
 */

/** The samples a gapless decoder gives: the frames times the samples in each, less the delay and padding. */
export function gaplessSamples(f: {
  readonly frames: number;
  readonly sampleRate: number;
  readonly delay: number;
  readonly padding: number;
}): number {
  // MPEG-1 (32 kHz and up) has 1152 samples a frame; MPEG-2 and 2.5, 576.
  const perFrame = f.sampleRate >= 32_000 ? 1152 : 576;
  return f.frames * perFrame - f.delay - f.padding;
}

/** The first sample at a tenth of the loudest or louder, either way up; `null` for silence. */
export function onsetOf(samples: Float32Array): number | null {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  if (peak === 0) return null;
  const at = samples.findIndex((s) => Math.abs(s) >= peak / 10);
  return at < 0 ? null : at;
}

export interface Verdict {
  readonly onTime: boolean;
  /** How much later than Chrome and Edge the sound starts. */
  readonly lateSamples: number | null;
  /** How much longer than the gapless length the decoded sound is. */
  readonly extraSamples: number;
  /** One line for the owner to read and send. */
  readonly words: string;
}

/**
 * Samples either way a start counts as the same. Decoders aren't bit-exact (Apple's and FFmpeg's
 * synthesis filters differ), and a click's pre-echo can move where it first reaches a tenth of its
 * peak by a few samples. A kept delay is hundreds of samples, so 16 (0.4 ms) can't hide one (S3).
 */
const ONSET_SLACK = 16;
/** Samples either way a length counts as the same: it's a count, so only rounding (S3). */
const LENGTH_SLACK = 1;
/**
 * The delay an MP3 decoder adds of its own, which a LAME tag's figure doesn't include: a decoder
 * that ignores the tag usually keeps it as well as the encoder's (S3).
 */
export const DECODER_DELAY = 529;

export function verdict(v: {
  readonly sampleRate: number;
  readonly expectedLength: number;
  readonly expectedOnset: number;
  /** The encoder's delay from the file's LAME tag. */
  readonly delay: number;
  readonly decodedLength: number;
  readonly onset: number | null;
}): Verdict {
  const extraSamples = v.decodedLength - v.expectedLength;
  const lengthRight = Math.abs(extraSamples) <= LENGTH_SLACK;
  const longer = lengthRight
    ? ' The sound is its listed length.'
    : ` The sound is ${Math.abs(extraSamples)} samples ${extraSamples > 0 ? 'longer' : 'shorter'} than its listed length.`;
  if (v.onset === null)
    return {
      onTime: false,
      lateSamples: null,
      extraSamples,
      words: `No sound: the click decoded as silence.${longer}`,
    };
  const lateSamples = v.onset - v.expectedOnset;
  const near = (n: number) => Math.abs(lateSamples - n) <= ONSET_SLACK;
  const ms = (Math.abs(lateSamples / v.sampleRate) * 1000).toFixed(1);
  const by = `${ms} ms (${Math.abs(lateSamples)} samples)`;
  if (near(0)) {
    const onTime = lengthRight;
    const start = onTime
      ? `On time: the click starts at sample ${v.onset}, as in Chrome and Edge.`
      : `Starts on time, at sample ${v.onset}.`;
    return { onTime, lateSamples, extraSamples, words: `${start}${longer}` };
  }
  // The nearest case, so a run can say which it saw.
  const when =
    lateSamples < 0
      ? `Early by ${by}.`
      : near(v.delay)
        ? `Late by ${by}: it keeps the MP3's encoder delay (${v.delay} samples).`
        : near(v.delay + DECODER_DELAY)
          ? `Late by ${by}: it keeps the MP3's encoder delay and the decoder's own (${v.delay} + ${DECODER_DELAY} samples).`
          : `Late by ${by}, which isn't the MP3's delay.`;
  return { onTime: false, lateSamples, extraSamples, words: `${when}${longer}` };
}
