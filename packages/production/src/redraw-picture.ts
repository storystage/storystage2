/**
 * Draws a picked picture afresh with the browser's own canvas, for the studio and the Alice import
 * alike (format 1.21.0). What comes out is ours: its colours, and nothing else the file held, such as
 * where and when a photo was taken. It's decoded from the bytes, never fetched from an address: the
 * apps' security rule allows no `blob:` in `connect-src`.
 */
import { pictureSize } from '@storystage/backstage';
import { FILM_PICTURE_LIMITS, PICKED_PICTURE_LIMITS, type RedrawnPicture } from './picture.ts';

/** What it needs from the browser, in a page or a worker. A test stands in for it. */
export interface PictureCanvasApi {
  createImageBitmap(
    blob: Blob,
    options?: { imageOrientation?: 'from-image' },
  ): Promise<{ readonly width: number; readonly height: number; close?(): void }>;
  OffscreenCanvas: new (
    width: number,
    height: number,
  ) => {
    getContext(kind: '2d'): {
      imageSmoothingQuality?: string;
      drawImage(image: unknown, x: number, y: number, w: number, h: number): void;
      getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray };
    } | null;
    convertToBlob(options?: { type?: string; quality?: number }): Promise<Blob>;
  };
}

export interface RedrawOptions {
  /**
   * The width over the height to draw it at, stretching the whole picture to fit; its own if left
   * out. For the Alice import alone: Alice stretches a picture to its board, so one drawn at its
   * board's proportions looks as it did there. A learner's own picture is never stretched.
   */
  readonly proportions?: number;
  /** A test's stand-in for the browser. */
  readonly api?: PictureCanvasApi;
}

const JPEG_QUALITY = 0.9;
/** A drawing with flat colours and sharp edges stays a PNG up to this size: a JPEG would smudge it. */
const PNG_WHILE_UNDER = 2 * 1024 * 1024;
/** How much smaller each try is, when a see-through picture makes too big a file. */
const SMALLER = 0.75;

const MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;

/**
 * `picked` as our own PNG or JPEG, at most `FILM_PICTURE_LIMITS.side` pixels a side and the right
 * way up. It's a PNG if any of it is see-through, and otherwise a JPEG, or a PNG if it came as one
 * and is small. Throws if the browser can't read it. Check its header first (`importPicture` does).
 */
export async function redrawPicture(
  picked: Uint8Array,
  { proportions, api = globalThis as unknown as PictureCanvasApi }: RedrawOptions = {},
): Promise<RedrawnPicture> {
  const kind = pictureSize(picked)?.kind;
  if (!kind) throw new Error('It isn’t a PNG, JPEG or WebP picture.');
  const bitmap = await api.createImageBitmap(
    new Blob([picked as Uint8Array<ArrayBuffer>], { type: MIME[kind] }),
    { imageOrientation: 'from-image' },
  );
  try {
    const { width: w, height: h } = bitmap;
    if (!(Math.min(w, h) > 0 && Math.max(w, h) <= PICKED_PICTURE_LIMITS.side))
      throw new Error('It has no size, or too big a one.');
    const shape = proportions ?? w / h;
    if (!(shape > 0 && Number.isFinite(shape))) throw new Error('It can’t be drawn at that shape.');
    // Made longer one way, never shorter the other, so it only loses detail to fit the limit.
    const full =
      proportions === undefined
        ? { width: w, height: h }
        : { width: Math.max(w, h * shape), height: Math.max(h, w / shape) };
    const longest = Math.max(full.width, full.height);
    for (
      let scale = Math.min(1, FILM_PICTURE_LIMITS.side / longest);
      longest * scale >= 1;
      scale *= SMALLER
    ) {
      const width = Math.max(1, Math.round(full.width * scale));
      const height = Math.max(1, Math.round(full.height * scale));
      const canvas = new api.OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('This browser can’t draw pictures off screen.');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, width, height);
      const as = async (type: string, quality?: number) => {
        const blob = await canvas.convertToBlob({ type, ...(quality ? { quality } : {}) });
        if (blob.type !== type) throw new Error(`This browser can’t make ${type}.`);
        return new Uint8Array(await blob.arrayBuffer());
      };
      const seeThrough =
        kind !== 'jpeg' && isSeeThrough(ctx.getImageData(0, 0, width, height).data);
      let bytes = kind === 'png' || seeThrough ? await as('image/png') : null;
      if (!seeThrough && (!bytes || bytes.length > PNG_WHILE_UNDER))
        bytes = await as('image/jpeg', JPEG_QUALITY);
      if (bytes && bytes.length <= FILM_PICTURE_LIMITS.fileBytes) return { bytes, width, height };
    }
    throw new Error('It makes too big a file.');
  } finally {
    bitmap.close?.();
  }
}

/** Whether any of a picture's red, green, blue and alpha bytes lets what's behind it show. */
function isSeeThrough(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! < 255) return true;
  return false;
}
