/**
 * Whether this browser starts a shelf MP3 on time (spec 08 section 4; the iPad's run sheet, step
 * 8). An MP3 encoder puts a short silence before the sound and pads the end; the file's LAME tag
 * says how much. Chrome and Edge trim both, sample for sample (S3's measurement, 29 Nov 2026), so
 * neither Rehearse nor the export corrects for it. Safari is unconfirmed: if it keeps the delay,
 * every shelf sound starts late by its delay (13 ms for the click this page uses; about 25 ms for a
 * 128 kbps file), too little to hear but enough to tell here.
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

/** Samples either way that count as the same, for a decoder's rounding. */
const SLACK = 1;

export function verdict(v: {
  readonly sampleRate: number;
  readonly expectedLength: number;
  readonly expectedOnset: number;
  readonly decodedLength: number;
  readonly onset: number | null;
}): Verdict {
  const extraSamples = v.decodedLength - v.expectedLength;
  const longer =
    Math.abs(extraSamples) > SLACK
      ? ` The sound is ${Math.abs(extraSamples)} samples ${extraSamples > 0 ? 'longer' : 'shorter'} than its listed length.`
      : ' The sound is its listed length.';
  if (v.onset === null)
    return {
      onTime: false,
      lateSamples: null,
      extraSamples,
      words: `No sound: the click decoded as silence.${longer}`,
    };
  const lateSamples = v.onset - v.expectedOnset;
  const ms = ((lateSamples / v.sampleRate) * 1000).toFixed(1);
  if (Math.abs(lateSamples) <= SLACK && Math.abs(extraSamples) <= SLACK)
    return {
      onTime: true,
      lateSamples,
      extraSamples,
      words: `On time: the click starts at sample ${v.onset}, as in Chrome and Edge.${longer}`,
    };
  const when =
    Math.abs(lateSamples) <= SLACK
      ? 'Starts on time'
      : lateSamples > 0
        ? `Late by ${ms} ms (${lateSamples} samples)`
        : `Early by ${ms.replace('-', '')} ms (${-lateSamples} samples)`;
  return { onTime: false, lateSamples, extraSamples, words: `${when}.${longer}` };
}
