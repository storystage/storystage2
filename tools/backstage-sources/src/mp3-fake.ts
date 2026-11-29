/**
 * For tests: a made-up MPEG-1 Layer III file, 44.1 kHz, 128 kbps: an Info frame with a LAME header giving
 * `delay` and `padding`, then `frames` empty frames. Only headers matter to `mp3Facts`.
 */
export function fakeMp3({
  frames,
  delay = 576,
  padding = 1404,
  stereo = false,
  id3 = false,
  claimed = frames,
  encoder = 'LAME',
}: {
  frames: number;
  delay?: number;
  padding?: number;
  stereo?: boolean;
  id3?: boolean;
  claimed?: number;
  encoder?: string;
}): Uint8Array {
  const size = 417; // 144 * 128000 / 44100, unpadded
  const head = [0xff, 0xfb, 0x90, stereo ? 0x00 : 0xc0];
  const out: number[] = [];
  if (id3) out.push(0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 10, ...new Array(10).fill(0));
  const info = new Array(size).fill(0);
  head.forEach((b, i) => (info[i] = b));
  const tag = 4 + (stereo ? 32 : 17);
  'Info'.split('').forEach((c, i) => (info[tag + i] = c.charCodeAt(0)));
  info[tag + 7] = 1; // flags: frame count only
  [24, 16, 8, 0].forEach((s, i) => (info[tag + 8 + i] = (claimed >>> s) & 0xff));
  const lame = tag + 12;
  encoder.split('').forEach((c, i) => (info[lame + i] = c.charCodeAt(0)));
  info[lame + 21] = delay >> 4;
  info[lame + 22] = ((delay & 0x0f) << 4) | (padding >> 8);
  info[lame + 23] = padding & 0xff;
  out.push(...info);
  for (let i = 0; i < frames; i++) {
    const f = new Array(size).fill(0);
    head.forEach((b, j) => (f[j] = b));
    out.push(...f);
  }
  return new Uint8Array(out);
}
