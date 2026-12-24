/**
 * What one device's run of the film keeps, and how two runs are compared (WP26.7).
 *
 * Every frame of the film is kept small: the average colour of each of 576 blocks, a hash of its
 * pixels, and the stage's own hash of where everything is. Every second and a half, the whole
 * picture is kept too, as a PNG. So a fault in any frame shows, and the pictures say what it looks like.
 */
import type { Stage } from '@storystage/stage';

export const ACROSS = 32;
export const DOWN = 18;
/** Bytes a frame's blocks take: red, green and blue of each. */
export const GRID = ACROSS * DOWN * 3;
/** A whole picture is kept this often, in frames: every second and a half. */
export const KEEP_EVERY = 45;

/** Pixels as the stage gives them: four bytes each, from the top left. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array | Float32Array;
}

/** One device's run, as it's saved to a file. */
export interface DeviceRun {
  readonly kind: 'storystage-two-devices';
  readonly version: 1;
  /** The commit the page was built from. */
  readonly commit: string;
  readonly graphics: string;
  readonly browser: string;
  /** How much of the film was made, in seconds from its start, or null for all of it. */
  readonly start: number | null;
  readonly width: number;
  readonly height: number;
  /** Each frame's pixel hash, its length the film's frames. */
  readonly pictures: readonly string[];
  /** Each frame's `stateHash`. */
  readonly states: readonly number[];
  /** Every frame's blocks, one after another, in base 64. */
  readonly grids: string;
  /** Whole pictures, as PNG in base 64. */
  readonly kept: readonly { readonly frame: number; readonly png: string }[];
}

/** The average colour of each block of a picture. */
export function blocksOf({ width, height, data }: Pixels): Uint8Array {
  const sums = new Float64Array(GRID);
  const counts = new Uint32Array(ACROSS * DOWN);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y * DOWN) / height) * ACROSS;
    for (let x = 0; x < width; x++) {
      const block = row + Math.floor((x * ACROSS) / width);
      const p = (y * width + x) * 4;
      sums[block * 3]! += data[p]!;
      sums[block * 3 + 1]! += data[p + 1]!;
      sums[block * 3 + 2]! += data[p + 2]!;
      counts[block]!++;
    }
  }
  return Uint8Array.from(sums, (sum, i) => Math.round(sum / counts[Math.floor(i / 3)]!));
}

/** A hash of a picture's colours (FNV-1a over each pixel), for "exactly the same". */
export function pictureHash({ data }: Pixels): string {
  let h = 0x811c9dc5;
  for (let p = 0; p < data.length; p += 4)
    h = Math.imul(h ^ (data[p]! | (data[p + 1]! << 8) | (data[p + 2]! << 16)), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * A picture is judged in patches this many pixels across, as an eye sees one. Each graphics card
 * smooths the fine grain of the ground its own way, so single pixels of grass differ and the
 * grass looks the same.
 */
export const PATCH = 4;

/** The picture with each patch averaged to one pixel. */
export function patched({ width, height, data }: Pixels): Pixels {
  const [w, h] = [Math.floor(width / PATCH), Math.floor(height / PATCH)];
  const small = new Float32Array(w * h * 4);
  for (let y = 0; y < h * PATCH; y++)
    for (let x = 0; x < w * PATCH; x++) {
      const to = (Math.floor(y / PATCH) * w + Math.floor(x / PATCH)) * 4;
      for (let c = 0; c < 4; c++)
        small[to + c]! += data[(y * width + x) * 4 + c]! / (PATCH * PATCH);
    }
  return { width: w, height: h, data: small };
}

/** How far apart two pictures are, in steps of 255. */
export interface Apart {
  /** Of every pixel's largest difference in red, green or blue. */
  readonly mean: number;
  readonly most: number;
  /** The share of pixels more than `SEEN` apart. */
  readonly many: number;
}

/** A pixel or patch this far apart or less can't be told from the same by eye. */
export const SEEN = 8;

export function apart(a: Pixels, b: Pixels): Apart {
  if (a.width !== b.width || a.height !== b.height)
    throw new Error('The two pictures are different sizes.');
  let [sum, most, many] = [0, 0, 0];
  for (let p = 0; p < a.data.length; p += 4) {
    let by = 0;
    for (let c = 0; c < 3; c++) by = Math.max(by, Math.abs(a.data[p + c]! - b.data[p + c]!));
    sum += by;
    most = Math.max(most, by);
    if (by > SEEN) many++;
  }
  const all = a.data.length / 4;
  return { mean: sum / all, most, many: many / all };
}

export const toBase64 = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};
export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/**
 * Why a film can't be used, when something in it didn't load, or null. It would have a stand-in
 * in it: on one device that looks like a graphics fault, and on both it could pass (S2's review).
 */
export function notLoaded(missing: ReturnType<Stage['missing']>): string | null {
  if (missing.length === 0) return null;
  const names = missing.map((m) =>
    m.kind === 'model'
      ? m.model
      : m.kind === 'backdrop'
        ? m.id
        : m.kind === 'joint'
          ? `${m.object}'s ${m.joint}`
          : m.sound,
  );
  return `Some of it didn't load: ${[...new Set(names)].join(', ')}. Check the connection, load this page again and make the film again.`;
}

/** Reads a saved run, or says in plain words why it can't. */
export function readRun(text: string): DeviceRun {
  let run: Partial<DeviceRun> | null = null;
  try {
    run = JSON.parse(text) as Partial<DeviceRun> | null;
  } catch {
    // Not JSON: said below.
  }
  if (run?.kind !== 'storystage-two-devices')
    throw new Error("That file isn't one this page saved.");
  if (run.version !== 1) throw new Error('That file is from a newer version of this page.');
  return run as DeviceRun;
}

export interface KeptApart {
  readonly frame: number;
  /** Pixel by pixel. */
  readonly pixels: Apart;
  /** Patch by patch, which decides. */
  readonly patches: Apart;
}

export interface Comparison {
  /** Frames in each film. */
  readonly frames: readonly [number, number];
  /** Frames where everything is in the same place on both. */
  readonly sameScene: number;
  /** Frames whose every pixel is the same on both. */
  readonly samePicture: number;
  /** The most any block of any frame differs, and that frame. */
  readonly worstBlock: { readonly by: number; readonly frame: number };
  /** Every whole picture, in the film's order. */
  readonly kept: readonly KeptApart[];
}

/** The most a block's average colour may differ, and a whole picture's patches, for "the same film". */
export const LIMITS = { block: 4, mean: 1, many: 0.01 } as const;

/** Compares two runs. `decode` reads a kept PNG's pixels. */
export async function compareRuns(
  a: DeviceRun,
  b: DeviceRun,
  decode: (png: Uint8Array<ArrayBuffer>) => Promise<Pixels>,
): Promise<Comparison> {
  if (a.commit !== b.commit)
    throw new Error(
      `The two films were made by different versions of this page (${a.commit} and ${b.commit}). Make both again.`,
    );
  if (a.start !== b.start)
    throw new Error('One file has only the start of the film. Make both the same way.');
  const frames = Math.min(a.pictures.length, b.pictures.length);
  let [sameScene, samePicture] = [0, 0];
  for (let f = 0; f < frames; f++) {
    if (a.states[f] === b.states[f]) sameScene++;
    if (a.pictures[f] === b.pictures[f]) samePicture++;
  }
  const [ga, gb] = [fromBase64(a.grids), fromBase64(b.grids)];
  let worstBlock = { by: 0, frame: 0 };
  for (let i = 0; i < frames * GRID; i++) {
    const by = Math.abs(ga[i]! - gb[i]!);
    if (by > worstBlock.by) worstBlock = { by, frame: Math.floor(i / GRID) };
  }
  const kept: KeptApart[] = [];
  for (const { frame, png } of a.kept) {
    const other = b.kept.find((k) => k.frame === frame);
    if (!other) continue;
    const [pa, pb] = [await decode(fromBase64(png)), await decode(fromBase64(other.png))];
    kept.push({ frame, pixels: apart(pa, pb), patches: apart(patched(pa), patched(pb)) });
  }
  return {
    frames: [a.pictures.length, b.pictures.length],
    sameScene,
    samePicture,
    worstBlock,
    kept,
  };
}

const at = (frame: number) => `${(frame / 30).toFixed(1)} s`;
const percent = (share: number) => `${(share * 100).toFixed(2)}%`;
const numbers = ({ mean, many, most }: Apart) =>
  `${mean.toFixed(2)}, ${percent(many)}, ${Math.round(most)}`;

/** What's wrong, in plain words: none when the two films look the same. */
export function problems(c: Comparison): string[] {
  const found: string[] = [];
  const [a, b] = c.frames;
  if (a !== b) found.push(`One film has ${a} frames and the other has ${b}.`);
  const frames = Math.min(a, b);
  if (frames === 0) found.push('There are no frames to compare.');
  if (c.sameScene < frames)
    found.push(`Things are in different places in ${frames - c.sameScene} of ${frames} frames.`);
  if (c.worstBlock.by > LIMITS.block)
    found.push(
      `Part of the picture at ${at(c.worstBlock.frame)} differs by ${c.worstBlock.by} of 255 (the limit is ${LIMITS.block}).`,
    );
  for (const { frame, patches } of c.kept)
    if (patches.mean > LIMITS.mean || patches.many > LIMITS.many)
      found.push(
        `The picture at ${at(frame)} differs by ${patches.mean.toFixed(2)} of 255 on average, with ${percent(patches.many)} of it far enough apart to see.`,
      );
  return found;
}

/** What a pass is about, so it isn't read as the whole MP4. */
export const COMPARED = `This compares the stage’s pictures at 720p. It doesn’t compare captions, the title and credits, the video file each device makes of them, or a 1080p film.`;

/** The kept pictures, the least alike first. */
export const leastAlike = (kept: readonly KeptApart[]) =>
  [...kept].sort((x, y) => y.patches.many - x.patches.many || y.patches.mean - x.patches.mean);

/** The report, line by line, the verdict first. */
export function report(a: DeviceRun, b: DeviceRun, c: Comparison): string[] {
  const wrong = problems(c);
  const films = a.start === null ? 'the two films' : `the first ${a.start} s of the two films`;
  return [
    wrong.length === 0
      ? `Passed: ${films} look the same.`
      : `Failed: ${films} don’t look the same.`,
    ...wrong,
    COMPARED,
    `Everything is in the same place in ${c.sameScene} of ${c.frames[0]} frames.`,
    `Every pixel is the same in ${c.samePicture} of ${c.frames[0]} frames.`,
    `The most any part of any frame differs: ${c.worstBlock.by} of 255, at ${at(c.worstBlock.frame)}.`,
    `Whole pictures, in patches of ${PATCH} by ${PATCH} pixels and then pixel by pixel (the average difference, the share more than ${SEEN} apart, and the most):`,
    ...c.kept.map(
      ({ frame, patches, pixels }) =>
        `${at(frame)}: ${numbers(patches)}; pixels ${numbers(pixels)}`,
    ),
    `First film: ${a.graphics}; ${a.browser}`,
    `Second film: ${b.graphics}; ${b.browser}`,
    `Page built from ${a.commit}.`,
  ];
}
