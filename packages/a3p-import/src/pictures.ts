/**
 * The world's own pictures, on the billboards and simple shapes that wear them (the owner's choices of 30 Dec 2026;
 * spec 19, section 4; spec 03, section 1.9). The worker hands each one over as it was in the file,
 * and the page adds them here, drawn afresh, through the same checks as a picture the learner picks
 * (`importPicture`). Each starts as "not sure" where it came from, which keeps the film in school,
 * until the learner says.
 *
 * A picture's name in Alice is its file's, which may be a child's, so nothing here is given it: not
 * the film, nor the report, which says which thing instead.
 *
 * Light: the page can load it (`@storystage/a3p-import/pictures`) without the importer.
 */
import {
  FILM_PICTURE_LIMITS,
  importPicture,
  withPicture,
  type PictureImport,
  type PictureRefusal,
  type Production,
  type RedrawnPicture,
} from '@storystage/production';
import { words, type ImportGap } from './gaps.ts';
import type { AlicePicture, ImportReport } from './import.ts';

export interface WithAlicePictures {
  readonly production: Production;
  /** Each picture's file, by its place in the film (`ProductionFiles.pictures`). */
  readonly files: ReadonlyMap<string, Uint8Array>;
  /** The import's report, with any picture that couldn't come in. */
  readonly report: ImportReport;
}

/** Why a side is plain, by `importPicture`'s code: its own words are for somebody choosing one (D's words). */
const WHY: Readonly<Record<PictureRefusal | 'missing', string>> = {
  tooBig: 'It’s too big for StoryStage',
  notPicture: 'StoryStage couldn’t read it',
  // Not "it's damaged": it may only be this device that can't open it.
  wontOpen: 'StoryStage couldn’t read it',
  filmFull: 'The film has all the pictures it can hold',
  missing: 'It isn’t in the Alice file',
};
const PLAIN = ', so you’ll see a plain colour there.';
/** Said once, after the last picture a learner could put right. */
const TIP =
  ' You can add a picture yourself: save it as a smaller PNG or JPEG, then choose “Add a picture” in its settings.';

/** Whose setting stops pictures being added. Only a school's own may name the school. */
export type PicturesOff = 'school' | 'device';

/**
 * An imported world with its pictures. `redraw` is `importPicture`'s: it draws one
 * afresh, here, in its own proportions. Alice stretches a picture to its board; on a
 * billboard here it's as big as fits, with the board's colour in any space left over, so it's never
 * distorted (the owner, 30 Dec 2026). On a shape it goes round it, as in Alice. `off` is whose
 * setting has switched adding pictures off (`pictures.add`), if any has: then none come in, and the
 * report says so once. `stopped` says whether the learner has pressed Cancel, so no more are drawn.
 */
export async function addAlicePictures(
  {
    production,
    pictures,
    report,
  }: {
    readonly production: Production;
    readonly pictures: readonly AlicePicture[];
    readonly report: ImportReport;
  },
  redraw: (bytes: Uint8Array) => Promise<RedrawnPicture>,
  off: PicturesOff | null,
  stopped: () => boolean = () => false,
): Promise<WithAlicePictures> {
  let p = production;
  const files = new Map<string, Uint8Array>();
  const gaps: ImportGap[] = [];
  const where = production.manifest.title;
  const nameOf = (picture: AlicePicture) =>
    `the picture on ${isBoard(p, picture.object) ? `the ${picture.side} of ` : ''}${words(picture.object)}`;
  const scene = p.scenes[0]!.id;
  // One picture can be on many things: it's drawn once, whether or not it can be.
  const drawn = new Map<Uint8Array, PictureImport>();
  let tipAt = -1;
  // Once it has as many as it can hold, the rest aren't drawn just to be refused.
  let full: PictureImport | null = null;
  for (const picture of off ? [] : pictures) {
    if (stopped()) break;
    const { object, side, bytes } = picture;
    let made = bytes && drawn.get(bytes);
    if (bytes && !made) made = full ?? undefined;
    if (bytes && !made) {
      made = await importPicture(
        p,
        { size: bytes.length, read: () => Promise.resolve(withoutTurn(bytes)) },
        redraw,
      );
      drawn.set(bytes, made);
      const held = p.manifest.pictures?.length ?? 0;
      if (!made.ok && made.code === 'filmFull' && held >= FILM_PICTURE_LIMITS.pictures) full = made;
    }
    if (!made?.ok) {
      if (made?.code !== 'filmFull') tipAt = gaps.length;
      gaps.push({
        kind: 'value',
        what: nameOf(picture),
        where,
        why: WHY[made?.code ?? 'missing'] + PLAIN,
      });
      continue;
    }
    // On a shape it lies as Alice has it: one picture over the whole of it, like a paper net.
    const next = withPicture(p, scene, object, side, made.picture, 'net');
    if ('code' in next) throw new Error(`An Alice picture’s place: ${next.code}`);
    p = withSizeOf(next, production, object);
    files.set(`pictures/${made.picture.file}`, made.bytes);
  }
  if (tipAt >= 0) gaps[tipAt] = { ...gaps[tipAt]!, why: gaps[tipAt]!.why + TIP };
  if (off && pictures.length > 0) {
    // One picture on many things is one picture.
    const many = new Set(pictures.map((c) => c.bytes ?? c)).size;
    const [it, was] = many === 1 ? ['it', 'it was'] : ['they', 'they were'];
    gaps.push({
      kind: 'value',
      what: many === 1 ? 'one picture from this world' : `${many} pictures from this world`,
      where,
      why:
        off === 'school'
          ? `Your school has switched off adding pictures on this device, so ${it} didn’t come in. You’ll see a plain colour where ${was}.`
          : `You can’t add pictures on this device, so ${it} didn’t come in. You’ll see a plain colour where ${was}. Settings says why, under Class set-up.`,
    });
  }
  return {
    production: p,
    files,
    report: {
      ...report,
      gaps: [...report.gaps, ...gaps],
      counts: { ...report.counts, value: report.counts.value + gaps.length },
    },
  };
}

/**
 * A photo without its camera's note of which way up it was held. Alice shows the picture as it's
 * stored, whatever the note says; a browser would turn it. The note is in a JPEG's `Exif` part.
 */
export function withoutTurn(bytes: Uint8Array): Uint8Array {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  let at = 2;
  while (at + 10 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    // The picture itself starts here, and no notes come after it.
    if (marker === 0xda) break;
    const end = at + 2 + ((bytes[at + 2]! << 8) | bytes[at + 3]!);
    if (end <= at + 2 || end > bytes.length) break;
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (marker === 0xe1 && name === 'Exif') {
      const rest = new Uint8Array(bytes.length - (end - at));
      rest.set(bytes.subarray(0, at));
      rest.set(bytes.subarray(end), at);
      return withoutTurn(rest);
    }
    at = end;
  }
  return bytes;
}

const isBoard = (p: Production, name: string): boolean => {
  const { model } = boardOf(p, name);
  return typeof model !== 'string' && model.shape === 'billboard';
};

const boardOf = (p: Production, name: string) =>
  p.scenes[0]!.setup.objects.find((o) => o.id === name)!;

/** `p` with `name`'s model as in `was`: Alice's own size for the board, not the picture's. */
const withSizeOf = (p: Production, was: Production, name: string): Production => {
  const { model } = boardOf(was, name);
  return {
    ...p,
    scenes: p.scenes.map((s, i) =>
      i > 0
        ? s
        : {
            ...s,
            setup: {
              ...s.setup,
              objects: s.setup.objects.map((o) => (o.id === name ? { ...o, model } : o)),
            },
          },
    ),
  };
};
