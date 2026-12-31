/**
 * Pictures the learner puts on billboards (format 1.21.0, spec 03 section 1.9; the owner's choice of
 * 30 Dec 2026). A film holds each once, in `pictures/`, as it holds imported sounds, and a billboard
 * names one for its front and one for its back.
 *
 * - **Nothing is kept as picked.** Each picture is drawn afresh (`redrawPicture`), so what a camera
 *   writes in a file, such as where a photo was taken, never reaches the film. Its file name isn't
 *   kept either: it may be a child's name.
 * - **One that no billboard or shape shows isn't saved,** so a photo taken off one leaves the film.
 * - **A film may come from anywhere,** so each is checked again as it opens (`pictureFault`).
 */
import {
  captureLicence,
  pictureSize,
  type LicenceAnswers,
  type LicenceProblem,
  type PictureSize,
} from '@storystage/backstage';
import {
  STARTING_SIZE,
  takesPicture,
  type PictureLayout,
  type SceneObjectSetup,
  type StandIn,
} from '@storystage/story-api';
import type { SceneRefusal, SceneStepResult } from './scenes.ts';
import { soundHash } from './sound.ts';
import { SAFE_ID, type FilmPicture, type Production, type SceneId } from './types.ts';

/** The types a film keeps, by file extension, with the media type each is read as. */
export const PICTURE_TYPES = { png: 'image/png', jpg: 'image/jpeg' } as const;
export type PictureType = keyof typeof PICTURE_TYPES;

/** What a film may hold (S1's yes, 30 Dec 2026). */
export const FILM_PICTURE_LIMITS = {
  /** The longer side, in pixels: a bigger picture is made smaller, not refused. */
  side: 2048,
  /** One picture, as kept. */
  fileBytes: 8 * 1024 * 1024,
  /** All of a film's pictures together, as kept. */
  totalBytes: 60 * 1024 * 1024,
  /** Pictures in one film. */
  pictures: 100,
  /** A picture's name. */
  label: 60,
} as const;

/** What may be picked, before it's drawn afresh: a phone's 48-megapixel photo fits. */
export const PICKED_PICTURE_LIMITS = {
  fileBytes: 50 * 1024 * 1024,
  side: 9000,
  pixels: 50_000_000,
} as const;

/** The file input's `accept`. A filter only: the bytes are checked. */
export const PICTURE_ACCEPT = '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';

const EXTENSION: Readonly<Record<PictureSize['kind'], string>> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

/** Whether the file goes on to its own end: one cut off half-way still has a good header. */
function isWhole(b: Uint8Array, kind: PictureSize['kind']): boolean {
  if (kind === 'jpeg') return b.at(-2) === 0xff && b.at(-1) === 0xd9;
  if (kind !== 'png') return false;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // Each chunk is its length, its name, its data and a check, and IEND is the last.
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + view.getUint32(at);
    if (view.getUint32(at + 4) === 0x49454e44) return end === b.length;
    at = end;
  }
  return false;
}

/**
 * Why `bytes` aren't the picture the manifest says, or `null` when they are. Nothing is decoded: the
 * kind and the size in pixels come from the bytes' own header.
 */
export function pictureFault(
  picture: Pick<FilmPicture, 'id' | 'file' | 'width' | 'height' | 'bytes'>,
  bytes: Uint8Array | undefined,
): string | null {
  if (bytes === undefined) return 'is missing';
  if (bytes.length > FILM_PICTURE_LIMITS.fileBytes) return 'is too big a file';
  if (bytes.length !== picture.bytes) return 'isn’t the size the manifest says';
  const size = pictureSize(bytes);
  if (!size || !Object.hasOwn(PICTURE_TYPES, EXTENSION[size.kind]))
    return 'isn’t a PNG or JPEG picture';
  if (`${picture.id}.${EXTENSION[size.kind]}` !== picture.file)
    return 'isn’t the kind its name says';
  if (size.width !== picture.width || size.height !== picture.height)
    return 'isn’t as many pixels as the manifest says';
  if (
    Math.min(size.width, size.height) < 1 ||
    Math.max(size.width, size.height) > FILM_PICTURE_LIMITS.side
  )
    return 'has too many pixels';
  return isWhole(bytes, size.kind) ? null : 'is cut off';
}

/** A picture's id, made from its bytes, so the same picture is always the same one. */
export async function pictureId(bytes: Uint8Array): Promise<string> {
  return `p${(await soundHash(bytes)).slice(0, 24)}`;
}

/** A picture's name in a pupil's folder (spec 03, section 1.4.1): `picture-<hash>.<type>`. */
export async function keptPictureName(file: string, bytes: Uint8Array): Promise<string> {
  const type = file.slice(file.lastIndexOf('.') + 1);
  if (!Object.hasOwn(PICTURE_TYPES, type)) throw new Error(`${file} isn't a picture's file.`);
  return `picture-${await soundHash(bytes)}.${type}`;
}

/** The pictures an object shows. */
const shownBy = (o: SceneObjectSetup) =>
  [o.frontPicture, o.backPicture].filter((id) => id !== undefined);

/** The pictures on the film's billboards and shapes, each once, in the order they were added. */
export function usedPictures(p: Production): readonly FilmPicture[] {
  const pictures = p.manifest.pictures ?? [];
  if (pictures.length === 0) return pictures;
  const used = new Set(p.scenes.flatMap((s) => s.setup.objects.flatMap(shownBy)));
  return pictures.filter((c) => used.has(c.id));
}

/** The production naming `pictures`, or without the list when there are none. */
export function withPictureList(p: Production, pictures: readonly FilmPicture[]): Production {
  const manifest: { -readonly [K in keyof Production['manifest']]: Production['manifest'][K] } = {
    ...p.manifest,
    pictures,
  };
  if (pictures.length === 0) delete manifest.pictures;
  return { ...p, manifest };
}

/** The production without the pictures no billboard uses, as every save writes it. */
export function withoutUnusedPictures(p: Production): Production {
  const used = usedPictures(p);
  return used.length === (p.manifest.pictures ?? []).length ? p : withPictureList(p, used);
}

// ---- Adding one ------------------------------------------------------------------------------

/** What `importPicture` says, in plain words for the learner. */
export const PICTURE_REFUSALS = {
  tooBig: 'That picture is too big. Choose a smaller one.',
  notPicture:
    'StoryStage can add PNG, JPEG and WebP pictures. Save this one as a PNG or JPEG, then try again.',
  wontOpen:
    'StoryStage can’t read this picture. Try another one, or save it again as a PNG or JPEG.',
  filmFull: 'This film has all the pictures it can hold. Remove one you don’t need first.',
} as const;
export type PictureRefusal = keyof typeof PICTURE_REFUSALS;

/**
 * What every picture's credit calls it. Never its label: a learner may type a child's name in that,
 * and credits are shown at the end of the film (S1, S5 and D, 30 Dec 2026).
 */
const CREDITED_AS = 'Picture';

/** In plain words, for the licence step: a sound's rules, said of a picture. */
export const PICTURE_LICENCE_PROBLEMS: Readonly<Record<LicenceProblem, string>> = {
  needsSource: 'Paste the address of the picture’s own page, where you found it.',
  badSource: 'That doesn’t look like a web page’s address. It should start with https://.',
  needsMaker:
    'This licence asks you to name who made the picture. Their name is usually on its page.',
  // Never happens: every picture's credit calls it the same.
  needsName: 'Give the picture a name first.',
};

/** A picture drawn afresh: a PNG or a JPEG of ours, with nothing of the file it came from. */
export interface RedrawnPicture {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export type PictureImport =
  | {
      readonly ok: true;
      /** Its entry. "Not sure" where it's from, unless `there`. */
      readonly picture: FilmPicture;
      readonly bytes: Uint8Array;
      /** The film shows this picture already, so where it's from has been answered. */
      readonly there: boolean;
    }
  /**
   * `message` is for somebody choosing a picture. The Alice import's report goes by `code`, and has
   * its own words, as nobody there is choosing one.
   */
  | { readonly ok: false; readonly code: PictureRefusal; readonly message: string };

/**
 * A picked file, ready to put on a billboard. Its size is checked before it's read, its kind and its
 * pixels from its header before it's decoded, and then `redraw` makes our own picture of it. The
 * picker's file name isn't asked for, so nothing can keep it: `label`, which a screen reader says, starts the same for each.
 */
export async function importPicture(
  p: Production,
  file: { readonly size: number; readonly read: () => Promise<Uint8Array> },
  redraw: (bytes: Uint8Array) => Promise<RedrawnPicture>,
  label = 'A picture',
): Promise<PictureImport> {
  const refuse = (code: PictureRefusal): PictureImport => ({
    ok: false,
    code,
    message: PICTURE_REFUSALS[code],
  });
  if (file.size > PICKED_PICTURE_LIMITS.fileBytes) return refuse('tooBig');
  const picked = await file.read();
  if (picked.length > PICKED_PICTURE_LIMITS.fileBytes) return refuse('tooBig');
  const size = pictureSize(picked);
  if (!size) return refuse('notPicture');
  if (!fitsPicked(size)) return refuse('tooBig');
  let made: RedrawnPicture;
  try {
    made = await redraw(picked);
  } catch {
    return refuse('wontOpen');
  }
  const { bytes, width, height } = made;
  const kind = pictureSize(bytes)?.kind;
  const id = await pictureId(bytes);
  const entry = { id, file: `${id}.${kind ? EXTENSION[kind] : ''}`, width, height };
  // What's kept must open again, whatever drew it.
  if (pictureFault({ ...entry, bytes: bytes.length }, bytes) !== null) return refuse('wontOpen');
  const used = usedPictures(p);
  const there = used.find((c) => c.id === id);
  if (there) return { ok: true, picture: there, bytes, there: true };
  const total = used.reduce((sum, c) => sum + c.bytes, 0);
  if (
    used.length >= FILM_PICTURE_LIMITS.pictures ||
    total + bytes.length > FILM_PICTURE_LIMITS.totalBytes
  )
    return refuse('filmFull');
  return {
    ok: true,
    picture: {
      ...entry,
      label,
      bytes: bytes.length,
      licence: 'not-sure',
      credit: `${CREDITED_AS}, source not checked`,
    },
    bytes,
    there: false,
  };
}

const fitsPicked = ({ width, height }: PictureSize) =>
  width > 0 &&
  height > 0 &&
  Math.max(width, height) <= PICKED_PICTURE_LIMITS.side &&
  width * height <= PICKED_PICTURE_LIMITS.pixels;

/**
 * `picture` with where it came from, and its credit made from that, as an imported sound's is, but
 * without its label.
 */
export function licensedPicture(
  picture: FilmPicture,
  answers: LicenceAnswers,
):
  | { readonly ok: true; readonly picture: FilmPicture }
  | { readonly ok: false; readonly problems: readonly LicenceProblem[] } {
  const made = captureLicence(CREDITED_AS, answers, false);
  if (!made.ok) return made;
  const { licence, credit, source } = made.record;
  const next: { -readonly [K in keyof FilmPicture]: FilmPicture[K] } = {
    ...picture,
    licence,
    credit,
  };
  // The page goes with the licence it was given for.
  if (source) next.source = { url: source.url };
  else delete next.source;
  return { ok: true, picture: next };
}

/**
 * The production with picture `id` as `change` makes it, such as another name or licence
 * (`licensedPicture`). It stays the same picture. A pure change.
 */
export const withPictureChanged = (
  p: Production,
  id: string,
  change: (picture: FilmPicture) => FilmPicture,
): Production => {
  const { pictures } = p.manifest;
  if (!pictures?.some((c) => c.id === id)) return p;
  return withPictureList(
    p,
    pictures.map((c) => (c.id === id ? { ...change(c), id, file: c.file } : c)),
  );
};

// ---- On a billboard --------------------------------------------------------------------------

export type BillboardSide = 'front' | 'back';
const FIELD = { front: 'frontPicture', back: 'backPicture' } as const;

/**
 * The production with `picture` on one side of scene `scene`'s billboard `name`, or with none there
 * for `null`. A front picture gives the board its proportions, at the height it has, and so does a
 * back one when there's no front one. One that doesn't match its board is drawn whole, in the middle,
 * with the board's colour round it. A simple shape's one picture is its `front`, and never changes
 * its size. It's shown whole, unless `layout` says otherwise, as the Alice import does: another picture
 * put there is whole again, and lit as the last one was. A billboard has no layout. Pictures nothing shows any more leave the film.
 * The caller keeps the bytes, for Undo.
 */
export function withPicture(
  p: Production,
  scene: SceneId,
  name: string,
  side: BillboardSide,
  picture: FilmPicture | null,
  layout?: PictureLayout,
): Production | SceneRefusal {
  const found = p.scenes.find((s) => s.id === scene);
  if (!found) return { code: 'noSuchScene' };
  const object = found.setup.objects.find((o) => o.id === name);
  if (!object) return { code: 'noSuchObject' };
  if (!takesPicture(object, side) || typeof object.model === 'string')
    return { code: 'refused', reason: 'It can’t have a picture there.' };
  const next: { -readonly [K in keyof SceneObjectSetup]: SceneObjectSetup[K] } = { ...object };
  delete next[FIELD[side]];
  delete next.pictureLayout;
  if (!picture) delete next.pictureLight;
  if (picture) {
    next[FIELD[side]] = picture.id;
    if (object.class === 'Billboard') {
      const sets = side === 'front' || next.frontPicture === undefined;
      next.model = boardFor(object.model, object.transform.scale, sets ? picture : null);
    } else if (layout) next.pictureLayout = layout;
  }
  const listed = p.manifest.pictures ?? [];
  const pictures = !picture
    ? listed
    : listed.some((c) => c.id === picture.id)
      ? listed.map((c) => (c.id === picture.id ? picture : c))
      : [...listed, picture];
  const scenes = p.scenes.map((s) =>
    s.id === scene
      ? {
          ...s,
          setup: { ...s.setup, objects: s.setup.objects.map((o) => (o.id === name ? next : o)) },
        }
      : s,
  );
  return withoutUnusedPictures(withPictureList({ ...p, scenes }, pictures));
}

/** `withPicture` as one undo step ("Add a picture to sign"), for `session.step`. */
export function setPicture(
  p: Production,
  scene: SceneId,
  name: string,
  side: BillboardSide,
  picture: FilmPicture | null,
  label: string,
): SceneStepResult {
  const production = withPicture(p, scene, name, side, picture);
  if ('code' in production) return { ok: false, refusal: production };
  return { ok: true, step: { label, edits: [], inverses: [], production } };
}

/** A billboard to draw a picture on: an older film's has no shape, and one may have no size. */
function boardFor(
  model: StandIn,
  scale: SceneObjectSetup['transform']['scale'],
  picture: FilmPicture | null,
): StandIn {
  const size = model.size ?? STARTING_SIZE.billboard;
  if (!picture) return { ...model, shape: 'billboard', size };
  // As it's seen: a board may be scaled more one way than the other.
  const x = ((picture.width / picture.height) * size.y * scale.y) / scale.x;
  const fits = Number.isFinite(x) && x > 0 && x <= 1000;
  return { ...model, shape: 'billboard', size: fits ? { ...size, x } : size };
}

/** What's wrong with a production's pictures, for `checkReferences`. */
export function pictureProblems(
  p: Production,
  licenceProblem: (picture: FilmPicture) => string | null,
): string[] {
  const problems: string[] = [];
  const pictures = p.manifest.pictures ?? [];
  if (pictures.length > FILM_PICTURE_LIMITS.pictures)
    problems.push(`The film has more than ${FILM_PICTURE_LIMITS.pictures} pictures.`);
  const ids = new Set<string>();
  let total = 0;
  const pixels = (n: number) => Number.isInteger(n) && n > 0 && n <= FILM_PICTURE_LIMITS.side;
  for (const c of pictures) {
    if (!SAFE_ID.test(c.id)) problems.push(`Picture id ${c.id} is not safe as a file name.`);
    if (ids.has(c.id)) problems.push(`Two pictures have the id ${c.id}.`);
    ids.add(c.id);
    if (!Object.keys(PICTURE_TYPES).some((type) => c.file === `${c.id}.${type}`))
      problems.push(`Picture ${c.id}'s file should be ${c.id}.png or .jpg.`);
    if (!pixels(c.width) || !pixels(c.height))
      problems.push(`Picture ${c.id} should be up to ${FILM_PICTURE_LIMITS.side} pixels a side.`);
    if (!(Number.isInteger(c.bytes) && c.bytes > 0 && c.bytes <= FILM_PICTURE_LIMITS.fileBytes))
      problems.push(`Picture ${c.id} should be up to ${FILM_PICTURE_LIMITS.fileBytes} bytes.`);
    const licence = licenceProblem(c);
    if (licence) problems.push(`Picture ${c.id}${licence}`);
    total += c.bytes;
  }
  if (total > FILM_PICTURE_LIMITS.totalBytes)
    problems.push(`The film's pictures come to more than ${FILM_PICTURE_LIMITS.totalBytes} bytes.`);
  for (const scene of p.scenes)
    for (const o of scene.setup.objects)
      for (const id of shownBy(o))
        if (!ids.has(id))
          problems.push(
            `Scene ${scene.id}'s ${o.id} shows picture ${id}, which the film hasn't got.`,
          );
  return problems;
}
