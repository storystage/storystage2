/**
 * The pause at "…" (spec 06, 4.2; the owner heard it missing, 1 Jan 2027). Kokoro runs straight
 * through the mark, and through "...", so a line is said in parts with a real pause between them.
 */

/** How long a pause is, and how many a line has at most: later marks are run through, as before. */
export const PAUSE_SECONDS = 0.4;
export const PAUSES_MAX = 2;

/** The mark, with a word after it. */
const MARK = /(?:…|\.{3,})\s*(?=["'“”‘’(]*[\p{L}\p{N}])/gu;

/** `text` in the parts said between its pauses. A mark that starts or ends the line makes none. */
export function pausedParts(text: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (const mark of text.matchAll(MARK)) {
    if (parts.length === PAUSES_MAX) break;
    const part = text.slice(from, mark.index + mark[0].length).trim();
    if (!/[\p{L}\p{N}]/u.test(part)) continue;
    parts.push(part);
    from = mark.index + mark[0].length;
  }
  return [...parts, text.slice(from)];
}

/** As loud as words are, and as quiet as the silence Kokoro leaves around them. */
const LOUD = 0.05;
const SILENT = 0.012;

/**
 * Where the words end, going `step` (1 or -1) from a loud sample: at 20 ms of silence. Some voices
 * leave a faint tick a third of a second after the last word, which isn't part of it.
 */
function edge(sound: Float32Array, from: number, step: 1 | -1, sampleRate: number): number {
  let at = from;
  for (let i = from + step; i >= 0 && i < sound.length; i += step) {
    if (Math.abs(sound[i]!) >= SILENT) at = i;
    else if (Math.abs(i - at) > sampleRate * 0.02) break;
  }
  return at;
}

/** The parts' sounds in turn, `PAUSE_SECONDS` of quiet between the end of one and the next. */
export function joinWithPauses(sounds: readonly Float32Array[], sampleRate: number): Float32Array {
  const side = Math.round((PAUSE_SECONDS * sampleRate) / 2);
  const loud = (x: number) => Math.abs(x) >= LOUD;
  const pieces = sounds.map((s, i) => {
    // Its own start and end stay, where no other part meets them. A part with no words is kept whole.
    const first = i === 0 ? -1 : s.findIndex(loud);
    const last = i === sounds.length - 1 ? -1 : s.findLastIndex(loud);
    const start = first < 0 ? 0 : edge(s, first, -1, sampleRate) - side;
    const end = last < 0 ? s.length : edge(s, last, 1, sampleRate) + 1 + side;
    const piece = new Float32Array(end - start); // quiet where it reaches past the sound
    const kept = s.subarray(Math.max(0, start), Math.min(s.length, end));
    piece.set(kept, Math.max(0, -start));
    return piece;
  });
  const out = new Float32Array(pieces.reduce((n, p) => n + p.length, 0));
  pieces.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}
