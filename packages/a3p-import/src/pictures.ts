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

/** Why a side is plain, by `importPicture`'s code: its own words are for somebody choosing one. */
const WHY: Readonly<Record<PictureRefusal | 'missing', string>> = {
  tooBig: 'It’s too big to bring in',
  notPicture: 'It isn’t a PNG, JPEG or WebP picture',
  wontOpen: 'It won’t open on this device',
  filmFull: 'The film has all the pictures it can hold',
  missing: 'The Alice file hasn’t got it',
};

/**
 * An imported world with its pictures. `redraw` is `importPicture`'s: it draws one
 * afresh, here, in its own proportions. Alice stretches a picture to its board; on a
 * billboard here it's as big as fits, with the board's colour in any space left over, so it's never
 * distorted (the owner, 30 Dec 2026). On a shape it goes round it, as in Alice. `allowed` is the school's switch for adding pictures (`pictures.add`): off, none come in,
 * and the report says so.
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
  allowed: boolean,
): Promise<WithAlicePictures> {
  let p = production;
  const files = new Map<string, Uint8Array>();
  const gaps: ImportGap[] = [];
  const where = production.manifest.title;
  const nameOf = (picture: AlicePicture) =>
    `the picture on ${words(picture.object)}${picture.side === 'back' ? '’s back' : ''}`;
  const scene = p.scenes[0]!.id;
  // One picture can be on many things: it's drawn once, whether or not it can be.
  const drawn = new Map<Uint8Array, PictureImport>();
  for (const picture of allowed ? pictures : []) {
    const { object, side, bytes } = picture;
    let made = bytes && drawn.get(bytes);
    if (bytes && !made) {
      made = await importPicture(
        p,
        { size: bytes.length, read: () => Promise.resolve(bytes) },
        redraw,
      );
      drawn.set(bytes, made);
    }
    if (!made?.ok) {
      gaps.push({
        kind: 'value',
        what: nameOf(picture),
        where,
        why: `${WHY[made?.code ?? 'missing']}, so ${picture.side === 'back' ? 'the back is' : 'it’s'} plain.`,
      });
      continue;
    }
    const next = withPicture(p, scene, object, side, made.picture);
    if ('code' in next) throw new Error(`An Alice picture’s place: ${next.code}`);
    p = withSizeOf(next, production, object);
    files.set(`pictures/${made.picture.file}`, made.bytes);
  }
  if (!allowed && pictures.length > 0)
    gaps.push({
      kind: 'value',
      what:
        pictures.length === 1
          ? nameOf(pictures[0]!)
          : `the pictures on ${new Set(pictures.map((c) => c.object)).size} things`,
      where,
      why: `Your school has switched off adding pictures, so ${pictures.length === 1 ? 'it’s' : 'they’re'} plain.`,
    });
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
