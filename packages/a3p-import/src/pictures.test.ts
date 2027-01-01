import { pictureSize } from '@storystage/backstage';
import { FILM_PICTURE_LIMITS, openProduction, saveProduction } from '@storystage/production';
import { describe, expect, it } from 'vitest';
import {
  arg,
  constant,
  create,
  field,
  invoke,
  javaMethod,
  javaType,
  make,
  n,
  on,
  statement,
  world,
} from './alice-testing.ts';
import type { AliceNode } from './decode.ts';
import { importAliceWorld } from './import.ts';
import { addAlicePictures, withoutTurn, type PicturesOff } from './pictures.ts';
import { aliceArchive, type ArchiveResource } from './testing.ts';

// The pictures on a world's billboards (spec 19, section 4; spec 03, section 1.9). Made-up ones, and
// a made-up child's name for their files.

const be32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
/** A whole PNG, as its chunks: nothing here decodes it. `note` is hidden in it, as a camera's are. */
const png = (width: number, height: number, note = '') => {
  const chunk = (name: string, data: number[]) => [
    ...be32(data.length),
    ...[...name].map((c) => c.charCodeAt(0)),
    ...data,
    ...[0, 0, 0, 0],
  ];
  return new Uint8Array([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...chunk('IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]),
    ...(note
      ? chunk(
          'tEXt',
          [...note].map((c) => c.charCodeAt(0)),
        )
      : []),
    ...chunk('IDAT', [1, 2, 3, 4]),
    ...chunk('IEND', []),
  ]);
};
/** The browser's drawing: the same picture, and how many it was asked for. */
const drawing = () => {
  let times = 0;
  const redraw = async (bytes: Uint8Array) => {
    times++;
    const { width, height } = pictureSize(bytes)!;
    return { bytes: png(width, height), width, height };
  };
  return { redraw, times: () => times };
};

const WIDE = '48cd89db-2159-46f3-be0b-a4ce4ca28b8f';
const TALL = '5b0f7f0e-6c1c-4a53-9d2b-0d0f0b7f3c11';
const file = (uuid: string, name: string, bytes?: Uint8Array): ArchiveResource => ({
  uuid,
  name,
  path: `resources/${name}`,
  kind: 'Image',
  ...(bytes ? { bytes } : {}),
});
const files = [
  file(WIDE, 'Zebedee at home.png', png(40, 20)),
  file(TALL, 'zebedee2.png', png(10, 30)),
];

const pictureOf = (uuid: string) => {
  const made = make('ImageSource');
  return {
    ...made,
    props: { ...made.props, requiredArguments: [arg(n('ResourceExpression', { resource: uuid }))] },
  };
};
const camera = field('camera', javaType('SCamera'));
const board = (name: string) => field(name, javaType('SBillboard'), create(javaType('SBillboard')));
const sign = board('sign');
const poster = board('poster');
const set = (of: AliceNode, name: string, value: AliceNode) =>
  statement(invoke(on(of), javaMethod('SBillboard', name), [value]));

async function opened(
  calls: AliceNode[],
  {
    resources = files,
    off = null,
    boards = [sign, poster],
    stopped,
  }: {
    resources?: ArchiveResource[];
    off?: PicturesOff | null;
    boards?: AliceNode[];
    stopped?: (times: number) => boolean;
  } = {},
) {
  const r = importAliceWorld(
    aliceArchive(world([camera, ...boards], calls), undefined, resources),
    {
      fileName: 'show.a3p',
    },
  );
  if (!r.ok) throw new Error(r.problem.message);
  const { redraw, times } = drawing();
  const added = await addAlicePictures(r, redraw, off, () => stopped?.(times()) ?? false);
  const objects = Object.fromEntries(
    added.production.scenes[0]!.setup.objects.map((o) => [o.id, o]),
  );
  return { ...added, sign: objects['sign']!, poster: objects['poster']!, times: times() };
}

describe('withoutTurn', () => {
  const part = (marker: number, data: number[]) => [0xff, marker, 0, data.length + 2, ...data];
  const exif = part(
    0xe1,
    [...'Exif\0\0and where it was taken'].map((c) => c.charCodeAt(0)),
  );
  const start = [0xff, 0xd8, ...part(0xe0, [1, 2, 3])];
  const rest = [
    ...part(
      0xe1,
      [...'http'].map((c) => c.charCodeAt(0)),
    ),
    ...part(0xda, [1]),
    7,
    8,
  ];
  const jpeg = (...bytes: number[]) => new Uint8Array(bytes);

  it('takes a photo’s note of which way up it was held out, and nothing else', () => {
    expect(withoutTurn(jpeg(...start, ...exif, ...rest))).toEqual(jpeg(...start, ...rest));
    expect(withoutTurn(jpeg(...start, ...exif, ...exif, ...rest))).toEqual(jpeg(...start, ...rest));
  });

  it('leaves any other file as it is, and one that’s cut short', () => {
    for (const bytes of [
      jpeg(...start, ...rest),
      // Past the picture's own start, bytes that look like a note are the picture.
      jpeg(...start, ...rest, ...exif),
      jpeg(...start, ...exif.slice(0, 12)),
      jpeg(...start, 0xff),
      jpeg(0xff, 0xd8),
      jpeg(),
      png(4, 4, 'Exif'),
    ])
      expect(withoutTurn(bytes)).toBe(bytes);
  });
});

describe('addAlicePictures', () => {
  it('puts each picture on its side, the board keeping Alice’s size, and the film opens again', async () => {
    const r = await opened([
      set(sign, 'setPaint', pictureOf(WIDE)),
      set(sign, 'setBackPaint', pictureOf(TALL)),
      set(sign, 'setSize', make('Size', 3, 1, 0.5)),
    ]);
    const [wide, tall] = r.production.manifest.pictures!;
    expect([wide, tall]).toMatchObject([
      // In its own proportions, whatever its board's (3 by 1).
      { width: 40, height: 20, licence: 'not-sure', label: 'A picture' },
      { width: 10, height: 30, licence: 'not-sure', label: 'A picture' },
    ]);
    expect(r.sign).toMatchObject({
      frontPicture: wide!.id,
      backPicture: tall!.id,
      model: { shape: 'billboard', size: { x: 3, y: 1, z: 0.01 } },
    });
    expect(r.sign).not.toHaveProperty('pictureLayout');
    expect(r.poster).not.toHaveProperty('frontPicture');
    expect(r.report.gaps).toEqual([]);
    const again = openProduction(
      saveProduction(r.production, { audio: new Map(), models: new Map(), pictures: r.files }),
    );
    if (again.status !== 'ok') throw new Error('It didn’t open again.');
    expect(again.picturesLost).toBeUndefined();
    expect(again.production.scenes).toEqual(r.production.scenes);
    expect([...again.files.pictures!.keys()].sort()).toEqual([...r.files.keys()].sort());
  });

  it('never has the name of a picture’s file, in the film or the report', async () => {
    const paints = [
      set(sign, 'setPaint', pictureOf(WIDE)),
      set(poster, 'setPaint', pictureOf(TALL)),
    ];
    for (const r of [
      await opened(paints),
      await opened(paints, { off: 'school' }),
      await opened(paints, {
        resources: [
          file(WIDE, 'Zebedee at home.png'),
          file(TALL, 'zebedee2.png', new Uint8Array([1])),
        ],
      }),
    ])
      expect(JSON.stringify([r.production, r.report, [...r.files.keys()]])).not.toMatch(/zebedee/i);
  });

  it('draws a picture once, however many billboards wear it, and the film holds it once', async () => {
    const r = await opened([
      set(sign, 'setPaint', pictureOf(WIDE)),
      set(sign, 'setBackPaint', pictureOf(WIDE)),
      set(poster, 'setPaint', pictureOf(WIDE)),
    ]);
    expect(r.times).toBe(1);
    expect(r.production.manifest.pictures).toHaveLength(1);
    expect(r.files.size).toBe(1);
    expect(r.poster.frontPicture).toBe(r.sign.backPicture);
  });

  it('keeps only the fresh drawing, so a photo’s place and date never reach the film', async () => {
    const note = 'GPS 51.4934N 0.0098W 2026:12:30';
    const photo = png(40, 20, note);
    const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);
    expect(text(photo)).toContain(note);
    // A billboard and a simple shape go the same way.
    const ball = field('ball', javaType('SSphere'), create(javaType('SSphere')));
    const onBall = statement(
      invoke(on(ball), javaMethod('SSphere', 'setPaint'), [pictureOf(WIDE)]),
    );
    for (const [board, paint] of [
      [sign, set(sign, 'setPaint', pictureOf(WIDE))],
      [ball, onBall],
    ] as const) {
      const r = await opened([paint], {
        boards: [board],
        resources: [file(WIDE, 'a.png', photo)],
      });
      expect(r.production.scenes[0]!.setup.objects[0]).toHaveProperty('frontPicture');
      expect([...r.files.values()].map(text)).toEqual([text(png(40, 20))]);
      expect(JSON.stringify([r.production, r.report])).not.toMatch(/GPS|51\.4934|2026:12/);
      const none = await opened([paint], { boards: [board], off: 'school' });
      expect([none.times, none.files.size]).toEqual([0, 0]);
      expect(none.production.scenes[0]!.setup.objects[0]).not.toHaveProperty('frontPicture');
    }
  });

  it('says which billboards are plain when the film is full', async () => {
    const most = FILM_PICTURE_LIMITS.pictures;
    const ids = Array.from({ length: most + 3 }, (_, i) => `picture-${i}`);
    const boards = ids.map((_, i) => board(`board${i}`));
    const r = await opened(
      boards.map((b, i) => set(b, 'setPaint', pictureOf(ids[i]!))),
      { boards, resources: ids.map((id, i) => file(id, `${id}.png`, png(8 + i, 8))) },
    );
    expect(r.production.manifest.pictures).toHaveLength(most);
    expect(r.report.gaps.map((g) => [g.what, g.why])).toEqual(
      [0, 1, 2].map((i) => [
        `the picture on the front of board${most + i}`,
        'The film has all the pictures it can hold, so you’ll see a plain colour there.',
      ]),
    );
    // One was drawn to find that out, and no more.
    expect(r.times).toBe(most + 1);
  });

  it('draws no more once the learner presses Cancel', async () => {
    const paints = [
      set(sign, 'setPaint', pictureOf(WIDE)),
      set(poster, 'setPaint', pictureOf(TALL)),
    ];
    expect((await opened(paints)).times).toBe(2);
    expect((await opened(paints, { stopped: (times) => times > 0 })).times).toBe(1);
  });

  it('puts one on a simple shape, at the shape’s own size, and on no model', async () => {
    const shape = (name: string, type: string) =>
      field(name, javaType(type), create(javaType(type)));
    const ball = shape('ball', 'SSphere');
    const crate = shape('crate', 'SBox');
    const cat = field('cat', javaType('SBiped'), create(javaType('SBiped')));
    const paint = (of: AliceNode, type: string, picture: string) =>
      statement(invoke(on(of), javaMethod(type, 'setPaint'), [pictureOf(picture)]));
    const r = await opened(
      [
        paint(ball, 'SSphere', WIDE),
        paint(crate, 'SBox', WIDE),
        paint(cat, 'SBiped', TALL),
        statement(
          invoke(on(ball), javaMethod('SSphere', 'setRadius'), [n('DoubleLiteral', { value: 2 })]),
        ),
      ],
      { boards: [ball, crate, cat] },
    );
    const at = Object.fromEntries(r.production.scenes[0]!.setup.objects.map((o) => [o.id, o]));
    expect(r.times).toBe(1);
    expect(at['ball']).toMatchObject({
      frontPicture: r.production.manifest.pictures![0]!.id,
      // As Alice lays it. Without this it's whole on each face, as a learner's own is.
      pictureLayout: 'net',
      model: { shape: 'ball', size: { x: 4, y: 4, z: 4 } },
    });
    expect(at['crate']).toMatchObject({
      pictureLayout: 'net',
      model: { shape: 'box', size: { x: 1, y: 1, z: 1 } },
    });
    expect(at['crate']!.frontPicture).toBe(at['ball']!.frontPicture);
    expect(at['cat']).not.toHaveProperty('frontPicture');
    expect(r.report.gaps.map((g) => g.what)).toContain('the picture on cat');
    const again = openProduction(
      saveProduction(r.production, { audio: new Map(), models: new Map(), pictures: r.files }),
    );
    if (again.status !== 'ok') throw new Error('It didn’t open again.');
    expect(again.production.scenes).toEqual(r.production.scenes);
  });

  it('says how to put it right on a shape too, where its picture can’t come in', async () => {
    const crate = field('crate', javaType('SBox'), create(javaType('SBox')));
    const r = await opened(
      [statement(invoke(on(crate), javaMethod('SBox', 'setPaint'), [pictureOf(WIDE)]))],
      { boards: [crate], resources: [file(WIDE, 'a.png', new Uint8Array([1, 2, 3]))] },
    );
    expect(r.report.gaps.map((g) => [g.what, g.why])).toEqual([
      [
        'the picture on crate',
        'StoryStage couldn’t read it, so you’ll see a plain colour there. You can add a picture yourself: save it as a smaller PNG or JPEG, then choose “Add a picture” in its settings.',
      ],
    ]);
  });

  it('goes by the last of a side’s paints', async () => {
    const red = constant('Color', 'RED');
    const painted = await opened([
      set(sign, 'setPaint', pictureOf(WIDE)),
      set(sign, 'setPaint', red),
      set(poster, 'setPaint', red),
      set(poster, 'setPaint', pictureOf(WIDE)),
    ]);
    expect(painted.sign).toMatchObject({ paint: 'red' });
    expect(painted.sign).not.toHaveProperty('frontPicture');
    // Round a picture and behind it, Alice's board is white.
    expect(painted.poster).toHaveProperty('frontPicture');
    expect(painted.poster).not.toHaveProperty('paint');
  });

  it('leaves the pictures out where the school has switched adding them off, and says so once', async () => {
    const front = set(sign, 'setPaint', pictureOf(WIDE));
    const one = await opened([front], { off: 'school' });
    expect(one.times).toBe(0);
    expect(one.production.manifest).not.toHaveProperty('pictures');
    expect(one.report.gaps).toEqual([
      {
        kind: 'value',
        what: 'one picture from this world',
        where: 'show',
        why: 'Your school has switched off adding pictures on this device, so it didn’t come in. You’ll see a plain colour where it was.',
      },
    ]);
    const two = await opened([front, set(poster, 'setPaint', pictureOf(TALL))], { off: 'school' });
    expect(two.report.gaps.map((g) => g.what)).toEqual(['2 pictures from this world']);
    expect(two.report.counts.value).toBe(1);
    // Only a school's own setting names the school: a learner may have made any other.
    const here = await opened([front], { off: 'device' });
    expect(here.report.gaps[0]!.why).toBe(
      'You can’t add pictures on this device, so it didn’t come in. You’ll see a plain colour where it was. Settings says why, under Class set-up.',
    );
    // Nothing to say where there were none.
    expect((await opened([], { off: 'school' })).report.gaps).toEqual([]);
  });

  it('says which billboard is plain when its picture can’t come in, and brings the rest', async () => {
    const r = await opened(
      [
        set(sign, 'setBackPaint', pictureOf(WIDE)),
        set(poster, 'setPaint', pictureOf(TALL)),
        set(poster, 'setBackPaint', pictureOf('nowhere')),
      ],
      { resources: [file(WIDE, 'a.png', new Uint8Array([1, 2, 3])), files[1]!] },
    );
    expect(r.poster).toHaveProperty('frontPicture');
    expect(r.sign).not.toHaveProperty('backPicture');
    expect(r.report.gaps.map((g) => [g.what, g.why])).toEqual([
      [
        'the picture on the back of sign',
        'StoryStage couldn’t read it, so you’ll see a plain colour there.',
      ],
      [
        'the picture on the back of poster',
        'It isn’t in the Alice file, so you’ll see a plain colour there. You can add a picture yourself: save it as a smaller PNG or JPEG, then choose “Add a picture” in its settings.',
      ],
    ]);
  });
});
