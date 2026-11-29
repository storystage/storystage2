/**
 * A shelf sound's length, read from the MP3 the build ships (spec 17 section 2b, rule 4): its
 * frames times the samples in each, at its sample rate, less the encoder's delay and padding that
 * its LAME header gives. Chrome and Edge honour the header (Safari unconfirmed) and decode exactly that
 * many samples, so a loop from 0 to `length` starts on time (S3's review of #763).
 *
 * No decoding and no dependencies: the frame headers and the Xing/Info and LAME tags are read
 * directly. A file whose frames can't be read is refused, as the rule asks.
 */

/** What the build learns from an MP3. */
export interface Mp3Facts {
  /** Seconds, to three decimal places: the samples a gapless decoder gives, at `sampleRate`. */
  readonly length: number;
  readonly sampleRate: number;
  readonly channels: 1 | 2;
  /** Audio frames, not counting the Xing/Info frame. */
  readonly frames: number;
  /** The encoder's delay and padding from the LAME header, in samples. */
  readonly delay: number;
  readonly padding: number;
}

/** MPEG-1, 2 and 2.5 Layer III: bit rates (kbps) by version and index, and sample rates. */
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const RATES: Readonly<Record<number, readonly number[]>> = {
  3: [44100, 48000, 32000], // MPEG-1
  2: [22050, 24000, 16000], // MPEG-2
  0: [11025, 12000, 8000], // MPEG-2.5
};

interface FrameHeader {
  readonly version: 1 | 2;
  readonly sampleRate: number;
  readonly channels: 1 | 2;
  readonly bytes: number;
  readonly samples: number;
}

/** The Layer III frame header at `at`, or null if there isn't one. */
function header(b: Uint8Array, at: number): FrameHeader | null {
  if (at + 4 > b.length) return null;
  if (b[at] !== 0xff || (b[at + 1]! & 0xe0) !== 0xe0) return null;
  const versionBits = (b[at + 1]! >> 3) & 3;
  const layerBits = (b[at + 1]! >> 1) & 3;
  if (versionBits === 1 || layerBits !== 1) return null; // reserved version, or not Layer III
  const rateIndex = (b[at + 2]! >> 2) & 3;
  const bitIndex = b[at + 2]! >> 4;
  if (rateIndex === 3 || bitIndex === 0 || bitIndex === 15) return null;
  const sampleRate = RATES[versionBits]![rateIndex]!;
  const mpeg1 = versionBits === 3;
  const kbps = (mpeg1 ? BITRATES_V1 : BITRATES_V2)[bitIndex]!;
  const padded = (b[at + 2]! >> 1) & 1;
  const samples = mpeg1 ? 1152 : 576;
  const bytes = Math.floor(((samples / 8) * kbps * 1000) / sampleRate) + padded;
  const channels = b[at + 3]! >> 6 === 3 ? 1 : 2;
  return { version: mpeg1 ? 1 : 2, sampleRate, channels, bytes, samples };
}

/** Past an ID3v2 tag at the start, if there is one. */
function afterId3(b: Uint8Array): number {
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return 0;
  const size =
    ((b[6]! & 0x7f) << 21) | ((b[7]! & 0x7f) << 14) | ((b[8]! & 0x7f) << 7) | (b[9]! & 0x7f);
  const footer = (b[5]! & 0x10) !== 0 ? 10 : 0;
  return 10 + size + footer;
}

const ascii = (b: Uint8Array, at: number, n: number) =>
  String.fromCharCode(...b.subarray(at, at + n));

/**
 * Reads an MP3's length and format. Throws, saying why, if its first frame can't be found, if it
 * has no Xing/Info frame with a LAME header (the build keeps one, so a gapless decoder can trim
 * the delay), or if the frames that follow don't add up.
 */
export function mp3Facts(b: Uint8Array): Mp3Facts {
  const first = afterId3(b);
  const h = header(b, first);
  if (!h) throw new Error('No MP3 frame where the audio should start.');
  // Decoders don't agree on MPEG-2's delay (ffmpeg keeps 529 samples it should trim), so the
  // shelf is MPEG-1 only: the build encodes at 44.1 kHz.
  if (h.version !== 1)
    throw new Error(`An MPEG-2 file (${h.sampleRate} Hz): encode at 44.1 or 48 kHz.`);
  // The Xing/Info tag follows MPEG-1's side information: 32 bytes for stereo, 17 for mono.
  const side = h.channels === 2 ? 32 : 17;
  const tag = first + 4 + side;
  const id = ascii(b, tag, 4);
  if (id !== 'Xing' && id !== 'Info')
    throw new Error('No Xing/Info frame: encode with a LAME header so the length is exact.');
  const flags = (b[tag + 4]! << 24) | (b[tag + 5]! << 16) | (b[tag + 6]! << 8) | b[tag + 7]!;
  if ((flags & 1) === 0) throw new Error('The Xing/Info frame gives no frame count.');
  let at = tag + 8;
  const frames = ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
  at += 4;
  if (flags & 2) at += 4; // bytes
  if (flags & 4) at += 100; // table of contents
  if (flags & 8) at += 4; // quality
  // The LAME extension: 9 bytes of encoder version, then 12 bits of delay and 12 of padding at +21.
  const encoder = ascii(b, at, 4);
  if (encoder !== 'LAME' && encoder !== 'Lavc' && encoder !== 'Lavf')
    throw new Error('No LAME header after the Xing/Info frame: the delay and padding are unknown.');
  const d = at + 21;
  const delay = (b[d]! << 4) | (b[d + 1]! >> 4);
  const padding = ((b[d + 1]! & 0x0f) << 8) | b[d + 2]!;

  // Count the frames that follow, so a damaged or cut file is refused rather than mismeasured.
  let counted = 0;
  let pos = first + h.bytes;
  for (;;) {
    const f = header(b, pos);
    if (!f) break;
    if (f.sampleRate !== h.sampleRate) throw new Error('The sample rate changes part-way through.');
    counted++;
    pos += f.bytes;
  }
  if (counted !== frames)
    throw new Error(`The Xing/Info frame says ${frames} frames, but ${counted} follow it.`);
  const samples = frames * h.samples - delay - padding;
  if (samples <= 0) throw new Error('No audio once the delay and padding are taken off.');
  return {
    length: Math.round((samples / h.sampleRate) * 1000) / 1000,
    sampleRate: h.sampleRate,
    channels: h.channels,
    frames,
    delay,
    padding,
  };
}
