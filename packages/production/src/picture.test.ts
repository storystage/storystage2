import { pictureSize } from '@storystage/backstage';
import { describe, expect, it } from 'vitest';
import { readArchive, writeArchive } from './archive.ts';
import { exampleProduction } from './example.ts';
import {
  KEPT_PICTURES,
  KEPT_PICTURE_NAME,
  openProduction,
  packVersion,
  saveProduction,
  wholeFilm,
} from './file.ts';
import {
  FILM_PICTURE_LIMITS,
  PICTURE_REFUSALS,
  importPicture,
  licensedPicture,
  pictureFault,
  setPicture,
  usedPictures,
  withPicture,
  withPictureChanged,
  type RedrawnPicture,
} from './picture.ts';
import { redrawPicture, type PictureCanvasApi } from './redraw-picture.ts';
import { addObject, removeObject, withObject } from './objects.ts';
import { nameKeptFiles } from './saving.ts';
import { duplicateScene } from './scenes.ts';
import { ProductionSession } from './session.ts';
import { checkReferences, type FilmPicture, type Production } from './types.ts';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n: number) => [(n >>> 8) & 255, n & 255];

/** A whole PNG, as its chunks: enough for everything here, which decodes nothing. */
function png(w: number, h: number, seed = 0): Uint8Array {
  const chunk = (name: string, data: number[]) => [
    ...be32(data.length),
    ...ascii(name),
    ...data,
    ...[0, 0, 0, 0],
  ];
  return new Uint8Array([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...chunk('IHDR', [...be32(w), ...be32(h), 8, 6, 0, 0, 0]),
    ...chunk('IDAT', [seed, seed >> 8, 1, 2, 3, 4]),
    ...chunk('IEND', []),
  ]);
}

/** A JPEG, with `app1` as what a camera writes beside the picture. */
function jpeg(w: number, h: number, app1 = ''): Uint8Array {
  const hidden = app1 ? [0xff, 0xe1, ...be16(app1.length + 2), ...ascii(app1)] : [];
  return new Uint8Array([
    ...[0xff, 0xd8],
    ...hidden,
    ...[0xff, 0xc0, 0, 11, 8, ...be16(h), ...be16(w), 1, 1, 0x11, 0],
    ...[0xff, 0xda, 0, 2, 5, 6, 7],
    ...[0xff, 0xd9],
  ]);
}

/** The browser's canvas, as far as `redrawPicture` can tell: it makes a picture of its own size. */
function canvas(alpha = 255, bytesFor?: (w: number, type: string) => number): PictureCanvasApi {
  return {
    async createImageBitmap(blob) {
      const size = pictureSize(new Uint8Array(await blob.arrayBuffer()));
      if (!size) throw new Error('can’t be read');
      return { width: size.width, height: size.height };
    },
    OffscreenCanvas: class {
      readonly w: number;
      readonly h: number;
      constructor(w: number, h: number) {
        this.w = w;
        this.h = h;
      }
      getContext() {
        return {
          drawImage: () => undefined,
          getImageData: () => ({ data: new Uint8ClampedArray([1, 2, 3, alpha]) }),
        };
      }
      async convertToBlob(options?: { type?: string }) {
        const type = options?.type ?? 'image/png';
        const made = type === 'image/jpeg' ? jpeg(this.w, this.h) : png(this.w, this.h);
        const more = Math.max(0, (bytesFor?.(this.w, type) ?? 0) - made.length);
        return new Blob([made as Uint8Array<ArrayBuffer>, new Uint8Array(more)], { type });
      }
    },
  };
}

/** The example film with a billboard called `sign`, 2 m by 1 m, in its first scene. */
function withSign(): Production {
  const p = exampleProduction();
  const added = addObject(p, p.scenes[0]!.id, SIGN, 'Add sign');
  if (!added.ok) throw new Error('No billboard.');
  return added.step.production;
}
const SIGN = {
  model: { standIn: 'sign', shape: 'billboard', size: { x: 2, y: 1, z: 0.05 } },
  class: 'Billboard',
  name: 'sign',
  transform: {
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0, w: 1 },
    scale: { x: 1, y: 1, z: 1 },
  },
} as const;

const file = (bytes: Uint8Array) => ({ size: bytes.length, read: async () => bytes });
const asIs = async (bytes: Uint8Array): Promise<RedrawnPicture> => ({
  bytes,
  width: pictureSize(bytes)!.width,
  height: pictureSize(bytes)!.height,
});

async function picked(p: Production, bytes: Uint8Array) {
  const made = await importPicture(p, file(bytes), asIs);
  if (!made.ok) throw new Error(made.message);
  return made;
}

/** The film with these pictures on the sign's front and back. */
async function signed(front: Uint8Array, back?: Uint8Array) {
  let p = withSign();
  const scene = p.scenes[0]!.id;
  const pictures = new Map<string, Uint8Array>();
  for (const [side, bytes] of [
    ['front', front],
    ['back', back],
  ] as const) {
    if (!bytes) continue;
    const { picture } = await picked(p, bytes);
    const next = withPicture(p, scene, 'sign', side, picture);
    if ('code' in next) throw new Error(next.code);
    p = next;
    pictures.set(`pictures/${picture.file}`, bytes);
  }
  return { p, scene, files: { audio: new Map(), models: new Map(), pictures } };
}

const signOf = (p: Production) => p.scenes[0]!.setup.objects.find((o) => o.id === 'sign')!;
const entriesOf = (bytes: Uint8Array) => {
  const read = readArchive(bytes, { wanted: () => true });
  if (!read.ok) throw new Error(read.problem.message);
  return read;
};
/** A saved film with some entries changed, or left out for `null`. */
function altered(bytes: Uint8Array, change: Record<string, Uint8Array | null>): Uint8Array {
  const { names, entries } = entriesOf(bytes);
  return writeArchive(
    names.flatMap((name) => {
      const to = Object.hasOwn(change, name) ? change[name]! : entries.get(name)!;
      return to === null ? [] : [{ name, bytes: to }];
    }),
  );
}

describe('importPicture', () => {
  it('keeps nothing of the file’s name, and calls each “A picture”', async () => {
    const p = withSign();
    const picker = { ...file(png(40, 20)), name: 'Amara at the park.png' };
    const first = await importPicture(p, picker, asIs);
    if (!first.ok) throw new Error(first.message);
    expect(first.picture.label).toBe('A picture');
    expect(JSON.stringify(first.picture)).not.toMatch(/amara|park/i);
    const { p: film } = await signed(png(40, 20));
    expect((await picked(film, png(41, 20))).picture.label).toBe('A picture');
  });

  it('is the same picture when the same one is picked again', async () => {
    const { p } = await signed(png(40, 20));
    const again = await picked(p, png(40, 20));
    expect(again.there).toBe(true);
    expect(again.picture).toBe(p.manifest.pictures![0]);
  });

  it('refuses what isn’t a picture, is too big, or won’t open, before drawing it', async () => {
    const p = withSign();
    const refused = async (bytes: Uint8Array, redraw = asIs) => {
      const made = await importPicture(p, file(bytes), redraw);
      return made.ok ? null : made.message;
    };
    const never = async () => {
      throw new Error('drawn');
    };
    expect(await refused(new Uint8Array(ascii('<svg></svg>')), never)).toBe(
      PICTURE_REFUSALS.notPicture,
    );
    expect(await refused(png(20000, 20000), never)).toBe(PICTURE_REFUSALS.tooBig);
    expect(await refused(png(0, 5), never)).toBe(PICTURE_REFUSALS.tooBig);
    expect(await refused(png(5, 5), never)).toBe(PICTURE_REFUSALS.wontOpen);
    // Its size is looked at before it's read.
    const huge = { size: 1e9, read: never as () => Promise<Uint8Array> };
    expect(await importPicture(p, huge, asIs)).toEqual({
      ok: false,
      code: 'tooBig',
      message: PICTURE_REFUSALS.tooBig,
    });
  });

  it('counts only the pictures on billboards towards what a film can hold', async () => {
    const { p } = await signed(png(40, 20));
    const [one] = p.manifest.pictures!;
    const big = { ...one!, bytes: FILM_PICTURE_LIMITS.totalBytes - 10 };
    const full = { ...p, manifest: { ...p.manifest, pictures: [big] } };
    const made = await importPicture(full, file(png(41, 20)), asIs);
    expect(made).toEqual({
      ok: false,
      code: 'filmFull',
      message: PICTURE_REFUSALS.filmFull,
    });
    const taken = { ...withSign(), manifest: full.manifest };
    expect((await importPicture(taken, file(png(41, 20)), asIs)).ok).toBe(true);
  });

  it('takes a picture’s licence as a sound’s is taken', async () => {
    const { picture } = await picked(withSign(), png(40, 20));
    expect(picture).toMatchObject({ licence: 'not-sure' });
    const made = licensedPicture(picture, { choice: 'own-work' });
    expect(made).toMatchObject({ ok: true, picture: { id: picture.id, licence: 'own-work' } });
    expect(licensedPicture(picture, { choice: 'CC BY' }).ok).toBe(false);
  });
});

describe('a picture’s credit', () => {
  it('never has its label in it, whenever that was typed, as it may be a child’s name', async () => {
    const p = withSign();
    const scene = p.scenes[0]!.id;
    const made = await importPicture(p, file(png(40, 20)), asIs, 'Amara at the park');
    if (!made.ok) throw new Error(made.message);
    expect(made.picture).toMatchObject({
      label: 'Amara at the park',
      credit: 'Picture, source not checked',
    });
    for (const [answers, credit] of [
      [{ choice: 'own-work' }, 'Picture, made by our class'],
      [{ choice: 'not-sure' }, 'Picture, source not checked'],
      [
        { choice: 'CC BY', maker: 'Ana Silva', sourceUrl: 'https://example.org/map' },
        'Picture by Ana Silva, CC BY 4.0',
      ],
      [{ choice: 'CC0', sourceUrl: 'https://example.org/map' }, 'Picture (CC0)'],
    ] as const) {
      const licensed = licensedPicture(made.picture, answers);
      if (!licensed.ok) throw new Error(licensed.problems.join());
      expect(licensed.picture).toMatchObject({ label: 'Amara at the park', credit });
      const film = withPicture(p, scene, 'sign', 'front', licensed.picture);
      if ('code' in film) throw new Error(film.code);
      const renamed = withPictureChanged(film, made.picture.id, (c) => ({ ...c, label: 'Zadie' }));
      expect(renamed.manifest.pictures).toMatchObject([{ label: 'Zadie', credit }]);
    }
  });
});

describe('redrawPicture', () => {
  const place = 'Exif GPSLatitude 51.4934 N Canon 2026:12:30';

  it('makes our own picture, with nothing a camera wrote in the file', async () => {
    const photo = jpeg(4000, 3000, place);
    expect(new TextDecoder('latin1').decode(photo)).toContain('GPSLatitude');
    const made = await importPicture(withSign(), file(photo), (b) => redrawPicture(b, canvas()));
    if (!made.ok) throw new Error(made.message);
    expect(made.picture).toMatchObject({ width: 2048, height: 1536 });
    expect(made.picture.file).toMatch(/\.jpg$/);
    expect(new TextDecoder('latin1').decode(made.bytes)).not.toMatch(/Exif|GPS|Canon|2026/);
  });

  it('keeps a see-through picture as a PNG, and a big solid one as a JPEG', async () => {
    const kind = async (from: Uint8Array, api: PictureCanvasApi) =>
      pictureSize((await redrawPicture(from, api)).bytes)!.kind;
    expect(await kind(png(100, 50), canvas(128))).toBe('png');
    expect(await kind(png(100, 50), canvas())).toBe('png');
    const heavy = canvas(255, (_w, type) => (type === 'image/png' ? 3 * 1024 * 1024 : 0));
    expect(await kind(png(100, 50), heavy)).toBe('jpeg');
  });

  it('makes one that is too big a file smaller, not refused', async () => {
    const api = canvas(0, (w) => (w > 1200 ? FILM_PICTURE_LIMITS.fileBytes + 1 : 0));
    const made = await redrawPicture(png(2000, 1000), api);
    expect(made).toMatchObject({ width: 1125, height: 563 });
  });
});

describe('withPicture', () => {
  it('gives the board the picture’s proportions at its height, as one undo step', async () => {
    const p = withSign();
    const { picture } = await picked(p, png(300, 100));
    const step = setPicture(p, p.scenes[0]!.id, 'sign', 'front', picture, 'Add a picture to sign');
    if (!step.ok) throw new Error('refused');
    const after = step.step.production;
    expect(signOf(after)).toMatchObject({ frontPicture: picture.id });
    expect(signOf(after).model).toMatchObject({ size: { x: 3, y: 1, z: 0.05 } });
    expect(after.manifest.pictures).toEqual([picture]);
    expect(checkReferences(after)).toEqual([]);
    // Undo is the production before, which nothing here changed.
    expect(signOf(p).frontPicture).toBeUndefined();
  });

  it('takes the board’s sides from the front picture, and from the back one only without it', async () => {
    const { p: film, scene } = await signed(png(300, 100), png(100, 100));
    expect(signOf(film).model).toMatchObject({ size: { x: 3, y: 1 } });
    expect(usedPictures(film)).toHaveLength(2);

    const p = withSign();
    const { picture: back } = await picked(p, png(400, 100));
    const { picture: front } = await picked(p, png(200, 100));
    const one = withPicture(p, scene, 'sign', 'back', back) as Production;
    expect(signOf(one).model).toMatchObject({ size: { x: 4, y: 1 } });
    const both = withPicture(one, scene, 'sign', 'front', front) as Production;
    expect(signOf(both).model).toMatchObject({ size: { x: 2, y: 1 } });
  });

  it('takes a picture out of the film with its last billboard side', async () => {
    const { p, scene } = await signed(png(300, 100), png(300, 100));
    expect(p.manifest.pictures).toHaveLength(1);
    const one = withPicture(p, scene, 'sign', 'front', null) as Production;
    expect(one.manifest.pictures).toHaveLength(1);
    const none = withPicture(one, scene, 'sign', 'back', null) as Production;
    expect(none.manifest).not.toHaveProperty('pictures');
    expect(signOf(none)).not.toHaveProperty('backPicture');
  });

  it('puts one picture on a simple shape, and never changes its size', async () => {
    const p = exampleProduction();
    const scene = p.scenes[0]!.id;
    const model = { standIn: 'Crate', shape: 'box', size: { x: 1, y: 2, z: 3 } } as const;
    const added = addObject(p, scene, { ...SIGN, model, class: 'Prop', name: 'crate' }, 'Add');
    if (!added.ok) throw new Error('No box.');
    const { picture } = await picked(p, png(300, 100));
    const film = withPicture(added.step.production, scene, 'crate', 'front', picture) as Production;
    const crate = (film: Production) =>
      film.scenes[0]!.setup.objects.find((o) => o.id === 'crate')!;
    expect(crate(film)).toMatchObject({ frontPicture: picture.id, model });
    expect(withPicture(film, scene, 'crate', 'back', picture)).toMatchObject({ code: 'refused' });

    // It's saved, opened, counted, lost and taken off as a billboard's is.
    const files = {
      audio: new Map(),
      models: new Map(),
      pictures: new Map([[`pictures/${picture.file}`, png(300, 100)]]),
    };
    const saved = saveProduction(film, files);
    const opened = openProduction(saved);
    if (opened.status !== 'ok') throw new Error(opened.message ?? opened.status);
    expect(opened.production).toEqual(film);
    expect(usedPictures(film)).toEqual([picture]);
    expect(checkReferences(film)).toEqual([]);
    const without = openProduction(altered(saved, { [`pictures/${picture.file}`]: null }));
    if (without.status !== 'ok') throw new Error(without.message ?? without.status);
    expect(without.picturesLost).toMatchObject([{ object: 'crate', side: null }]);
    expect(crate(without.production)).not.toHaveProperty('frontPicture');
    // A copy of its scene shows the same picture, still once in the film.
    const twice = duplicateScene(film, scene, { heading: 'Copy', label: 'Copy scene' });
    if (!twice.ok) throw new Error(twice.refusal.code);
    const two = twice.step.production;
    const showing = two.scenes.flatMap((s) => s.setup.objects.filter((o) => o.frontPicture));
    expect(showing.map((o) => o.frontPicture)).toEqual([picture.id, picture.id]);
    expect(usedPictures(two)).toEqual([picture]);
    expect(checkReferences(two)).toEqual([]);
    const off = withPicture(film, scene, 'crate', 'front', null) as Production;
    expect(crate(off)).toEqual(crate(added.step.production));
    expect(usedPictures(off)).toEqual([]);
  });

  it('keeps how a shape’s picture lies and is lit, as long as each should last', async () => {
    const p = exampleProduction();
    const scene = p.scenes[0]!.id;
    const model = { standIn: 'Crate', shape: 'box' } as const;
    const added = addObject(p, scene, { ...SIGN, model, class: 'Prop', name: 'crate' }, 'Add');
    if (!added.ok) throw new Error('No box.');
    const plain = added.step.production;
    const { picture } = await picked(p, png(300, 100));
    const crate = (film: Production) =>
      film.scenes[0]!.setup.objects.find((o) => o.id === 'crate')!;
    const alice = withPicture(plain, scene, 'crate', 'front', picture, 'net') as Production;
    expect(crate(alice)).toMatchObject({ frontPicture: picture.id, pictureLayout: 'net' });

    const files = {
      audio: new Map(),
      models: new Map(),
      pictures: new Map([[`pictures/${picture.file}`, png(300, 100)]]),
    };
    const saved = saveProduction(alice, files);
    const opened = openProduction(saved);
    if (opened.status !== 'ok') throw new Error(opened.message ?? opened.status);
    expect(opened.production).toEqual(alice);
    // One that can't be opened goes with its layout, and so does one that's taken off.
    const without = openProduction(altered(saved, { [`pictures/${picture.file}`]: null }));
    if (without.status !== 'ok') throw new Error(without.message ?? without.status);
    expect(crate(without.production)).toEqual(crate(plain));
    expect(crate(withPicture(alice, scene, 'crate', 'front', null) as Production)).toEqual(
      crate(plain),
    );
    // A learner's own is whole, and one undo step brings Alice's back.
    const session = new ProductionSession(alice);
    const { picture: own } = await picked(alice, png(200, 200));
    const step = setPicture(alice, scene, 'crate', 'front', own, 'Change the picture on crate');
    if (!step.ok) throw new Error(step.refusal.code);
    session.step(step.step, 'stage');
    expect(crate(session.production())).toMatchObject({ frontPicture: own.id });
    expect(crate(session.production())).not.toHaveProperty('pictureLayout');
    session.undo();
    expect(crate(session.production())).toEqual(crate(alice));

    // How it's lit is a choice about the shape: another picture keeps it, and none has none.
    const light = (film: Production, pictureLight: 'scene' | null) =>
      withObject(film, scene, 'crate', { pictureLight });
    const dim = light(alice, 'scene') as Production;
    expect(crate(dim)).toEqual({ ...crate(alice), pictureLight: 'scene' });
    expect(crate(light(dim, null) as Production)).toEqual(crate(alice));
    expect(light(plain, 'scene')).toMatchObject({ code: 'refused' });
    const changed = withPicture(dim, scene, 'crate', 'front', own) as Production;
    expect(crate(changed)).toEqual({
      ...crate(plain),
      frontPicture: own.id,
      pictureLight: 'scene',
    });
    const taken = setPicture(dim, scene, 'crate', 'front', null, 'Take the picture off crate');
    if (!taken.ok) throw new Error(taken.refusal.code);
    const dimmed = new ProductionSession(dim);
    dimmed.step(taken.step, 'stage');
    expect(crate(dimmed.production())).toEqual(crate(plain));
    dimmed.undo();
    expect(crate(dimmed.production())).toEqual(crate(dim));
    const kept = saveProduction(dim, files);
    const again = openProduction(kept);
    if (again.status !== 'ok') throw new Error(again.message ?? again.status);
    expect(again.production).toEqual(dim);
    const gone = openProduction(altered(kept, { [`pictures/${picture.file}`]: null }));
    if (gone.status !== 'ok') throw new Error(gone.message ?? gone.status);
    expect(crate(gone.production)).toEqual(crate(plain));

    // A billboard has neither, whoever asks.
    const { p: signs } = await signed(png(300, 100));
    const board = withPicture(signs, scene, 'sign', 'front', picture, 'net') as Production;
    expect(board.scenes[0]!.setup.objects.at(-1)).not.toHaveProperty('pictureLayout');
    expect(withObject(board, scene, 'sign', { pictureLight: 'scene' })).toMatchObject({
      code: 'refused',
    });
  });

  it('is only for a billboard or a shape', async () => {
    const { p, scene } = await signed(png(300, 100));
    const [picture] = p.manifest.pictures!;
    const other = p.scenes[0]!.setup.objects.find((o) => o.class !== 'Billboard')!;
    expect(withPicture(p, scene, other.id, 'front', picture!)).toMatchObject({ code: 'refused' });
    expect(withPicture(p, scene, 'nobody', 'front', picture!)).toEqual({ code: 'noSuchObject' });
  });

  it('changes a picture’s name for every board, never which picture it is', async () => {
    const { p } = await signed(png(300, 100));
    const id = p.manifest.pictures![0]!.id;
    const named = withPictureChanged(p, id, (c) => ({ ...c, id: 'x', label: 'Map' }));
    expect(named.manifest.pictures).toMatchObject([{ id, label: 'Map' }]);
  });
});

describe('a film with pictures', () => {
  it('opens as it was saved', async () => {
    const { p, files } = await signed(png(300, 100), jpeg(100, 100));
    const opened = openProduction(saveProduction(p, files));
    if (opened.status !== 'ok') throw new Error(opened.message ?? opened.status);
    expect(opened.production).toEqual(p);
    expect(opened.files.pictures).toEqual(files.pictures);
    expect(opened.dropped).toEqual([]);
    expect(opened).not.toHaveProperty('picturesLost');
  });

  it('leaves out one no billboard uses, bytes and name both', async () => {
    const { p, scene, files } = await signed(png(300, 100), png(301, 100));
    const [first, second] = p.manifest.pictures!;
    // As deleting the board leaves it, before a save: named, and used by nothing.
    const removed = removeObject(p, scene, 'sign', 'Remove sign');
    if (!removed.ok) throw new Error('Not removed.');
    const after = removed.step.production;
    expect(after.manifest.pictures).toHaveLength(2);
    const saved = saveProduction(after, files);
    const read = entriesOf(saved);
    expect(read.names.filter((n) => n.startsWith('pictures/'))).toEqual([]);
    const all = read.names.map((n) => new TextDecoder().decode(read.entries.get(n)!)).join('\n');
    for (const c of [first!, second!]) expect(all).not.toContain(c.id);
    expect(
      JSON.parse(new TextDecoder().decode(read.entries.get('manifest.json')!)),
    ).not.toHaveProperty('pictures');
  });

  it('won’t save one it hasn’t the bytes of', async () => {
    const { p, files } = await signed(png(300, 100));
    expect(() => saveProduction(p, { ...files, pictures: new Map() })).toThrow();
  });

  const damage: Record<string, [Uint8Array | null, string]> = {
    'is missing, as from a copy 0.1.4 made': [null, 'is missing'],
    'is cut off half-way': [png(300, 100).slice(0, 40), 'isn’t the size the manifest says'],
    'is really something else': [
      new Uint8Array(png(300, 100).length).fill(60),
      'isn’t a PNG or JPEG picture',
    ],
    'has another size in its header': [png(299, 100), 'isn’t as many pixels as the manifest says'],
  };
  for (const [name, [bytes, why]] of Object.entries(damage))
    it(`opens without a picture that ${name}, and says which board`, async () => {
      const { p, scene, files } = await signed(png(300, 100), png(50, 50));
      const [bad, good] = p.manifest.pictures!;
      const opened = openProduction(
        altered(saveProduction(p, files), { [`pictures/${bad!.file}`]: bytes }),
      );
      if (opened.status !== 'ok') throw new Error(opened.message ?? opened.status);
      expect(opened.picturesLost).toEqual([
        { scene, object: 'sign', side: 'front', label: 'A picture', why },
      ]);
      expect(opened.production.manifest.pictures).toEqual([good]);
      expect(signOf(opened.production)).not.toHaveProperty('frontPicture');
      expect(signOf(opened.production)).toMatchObject({ backPicture: good!.id });
      // And it saves again.
      expect(openProduction(saveProduction(opened.production, opened.files)).status).toBe('ok');
    });

  it('finds a picture cut off, or too big, even when the manifest agrees with it', () => {
    const says = (bytes: Uint8Array, width: number, height: number, type = 'png') =>
      pictureFault({ id: 'p1', file: `p1.${type}`, width, height, bytes: bytes.length }, bytes);
    expect(says(png(30, 10), 30, 10)).toBeNull();
    expect(says(jpeg(30, 10), 30, 10, 'jpg')).toBeNull();
    expect(says(png(30, 10).slice(0, -6), 30, 10)).toBe('is cut off');
    expect(says(jpeg(30, 10).slice(0, -2), 30, 10, 'jpg')).toBe('is cut off');
    expect(says(png(4096, 10), 4096, 10)).toBe('has too many pixels');
    expect(says(jpeg(30, 10), 30, 10)).toBe('isn’t the kind its name says');
  });

  it('refuses a manifest that names pictures it can’t have', async () => {
    const { p } = await signed(png(300, 100));
    const [picture] = p.manifest.pictures!;
    const problems = (change: Partial<FilmPicture>) =>
      checkReferences({
        ...p,
        manifest: { ...p.manifest, pictures: [{ ...picture!, ...change }] },
      });
    expect(problems({})).toEqual([]);
    expect(problems({ file: '../x.png' })).toHaveLength(1);
    expect(problems({ width: 5000 })).toHaveLength(1);
    expect(problems({ bytes: FILM_PICTURE_LIMITS.totalBytes + 1 })).toHaveLength(2);
    expect(problems({ licence: 'CC-BY-4.0' })).toHaveLength(1);
    expect(problems({ source: { url: 'javascript:alert(1)' } })).toHaveLength(1);
  });

  it('packs for a pupil’s folder without its pictures, and goes back to the same bytes', async () => {
    const { p, files } = await signed(png(300, 100), jpeg(100, 100));
    const names = new Map<string, string>();
    await nameKeptFiles(p, files, names);
    const packed = packVersion(p, files, names);
    expect(packed.uses).toHaveLength(2);
    for (const name of packed.uses) expect(name).toMatch(KEPT_PICTURE_NAME);
    const read = entriesOf(packed.bytes);
    expect(read.names).toContain(KEPT_PICTURES);
    expect(read.names.filter((n) => n.startsWith('pictures/'))).toEqual([]);
    const whole = saveProduction(p, files);
    expect(wholeFilm(packed.bytes, files.pictures)).toEqual(whole);
    expect(packed.wholeBytes).toBeGreaterThanOrEqual(whole.length);
  });
});
