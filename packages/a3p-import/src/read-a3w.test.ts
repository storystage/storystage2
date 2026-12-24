import { aliceModel, aliceModelEntries } from '@storystage/backstage-import/testing';
import { describe, expect, it } from 'vitest';
import { importAliceWorld } from './import.ts';
import { A3W_CODE_BYTES, isA3wFile, readA3w, readA3wParts } from './read-a3w.ts';
import { smallAliceWorld } from './testing.ts';
import { modelClass, playerArchive, resourceClass, type PlayerWorld } from './testing-a3w.ts';

// The owner's own words (24 Dec 2026; decision 0095).
const NOTICE =
  "Due to copyright protections on The Sims 2 models this isn't an Alice world StoryStage can open.";

const codeOf = (world: PlayerWorld) => {
  const r = readA3w(playerArchive(world));
  return r.ok ? 'read' : r.problem.code;
};
const entries = async (...models: Parameters<typeof aliceModel>[0][]) =>
  aliceModelEntries(await Promise.all(models.map(aliceModel)));

describe('readA3w', () => {
  it('reads the world’s code, its version, and what its models’ manifests say', async () => {
    const r = readA3w(
      playerArchive({
        entries: await entries({
          name: 'Tiger',
          parentClass: 'Quadruped',
          creator: 'A maker',
          variants: ['DEFAULT', 'WHITE'],
        }),
        resources: [
          { name: 'dog bark', file: 'resources/bark.wav', type: 'audio' },
          { name: 'my wall', file: 'resources/wall.png', type: 'image' },
        ],
      }),
    );
    if (!r.ok) throw new Error(r.problem.code);
    expect(r.file.version).toMatchObject({ major: 3, minor: 9 });
    expect(r.file.program.props['name']).toBe('Program');
    expect(r.file.models).toMatchObject([
      {
        folder: 'models/Tiger/',
        name: 'Tiger',
        parentClass: 'Quadruped',
        maker: 'A maker',
        variants: ['DEFAULT', 'WHITE'],
      },
    ]);
    expect([...r.file.sounds]).toEqual([['dog bark', 'resources/bark.wav']]);
    expect(r.file.pictures).toEqual(['my wall']);
  });

  it('knows an export by what’s in it', () => {
    expect(isA3wFile(playerArchive())).toBe(true);
    expect(isA3wFile(smallAliceWorld())).toBe(false);
    expect(isA3wFile(new TextEncoder().encode('not a zip'))).toBe(false);
  });

  it('refuses what isn’t one, in plain words that don’t quote it', () => {
    const problem = (bytes: Uint8Array) => {
      const r = readA3w(bytes);
      return r.ok ? null : r.problem;
    };
    expect(problem(new TextEncoder().encode('not a zip'))?.code).toBe('notAnArchive');
    expect(problem(smallAliceWorld())?.code).toBe('notAlice');
    expect(codeOf({ version: '2.4.3' })).toBe('unknownVersion');
    const damaged = problem(playerArchive({ classes: { Cat: 'class Cat extends SECRET {' } }));
    expect(damaged?.code).toBe('badXml');
    expect(damaged?.message).not.toContain('SECRET');
    expect(codeOf({ scene: { code: 'doTogether {'.repeat(5000) } })).toBe('tooDeep');
    // Classes that extend each other in a ring.
    expect(
      codeOf({
        classes: { A: 'class A extends B models A { }', B: 'class B extends A models B { }' },
      }),
    ).toBe('badXml');
  });

  it('refuses more code than any world has, however many files it’s in', () => {
    // Each just under the size at which the archive looks at how far a file unpacks.
    const padded = (name: string) =>
      `class ${name} extends SProp models Prop { }`.padEnd(1_000_000, ' ');
    const names = Array.from({ length: 5 }, (_, i) => `C${i}`);
    expect(5 * 1_000_000).toBeGreaterThan(A3W_CODE_BYTES);
    expect(codeOf({ classes: Object.fromEntries(names.map((n) => [n, padded(n)])) })).toBe(
      'tooMuchUnpacked',
    );
  });

  it('never takes JavaScript’s own names for Alice’s', () => {
    for (const code of [
      '$Random.constructor(a: 1);',
      'toString.LEFT;',
      'this.camera.move(direction: MoveDirection.LEFT, amount: 1.0, toString: 2.0);',
      'this.camera.constructor(valueOf: 1.0);',
    ])
      expect(() => readA3w(playerArchive({ scene: { code } })), code).not.toThrow();
  });

  it('unpacks only the models and sounds it’s asked for', async () => {
    const bytes = playerArchive({
      entries: new Map([
        ...(await entries(
          { name: 'Tiger', parentClass: 'Quadruped' },
          { name: 'Boulder', parentClass: 'Prop' },
        )),
        ['resources/bark.wav', new Uint8Array([1, 2])],
        ['resources/other.wav', new Uint8Array([3])],
      ]),
    });
    const parts = readA3wParts(
      bytes,
      new Set(['models/Tiger/']),
      // A manifest can call anything a sound: a model isn't one.
      new Set(['resources/bark.wav', 'models/Boulder/Boulder_Default.glb', 'src/None.twe']),
    );
    if ('code' in parts) throw new Error(parts.code);
    expect([...parts.models.keys()]).toEqual(['models/Tiger/']);
    expect([...parts.models.get('models/Tiger/')!.keys()]).toEqual(['Tiger_Default.glb']);
    expect([...parts.sounds]).toEqual([['resources/bark.wav', new Uint8Array([1, 2])]]);
  });
});

describe('an export with The Sims 2’s models (decision 0095)', () => {
  it('is refused in the owner’s words', async () => {
    const r = readA3w(
      playerArchive({
        entries: await entries({ name: 'Rug', parentClass: 'Prop', creator: 'EA' }),
      }),
    );
    expect(r).toEqual({ ok: false, problem: { code: 'sims2', message: NOTICE } });
  });

  it.each<[string, () => Promise<PlayerWorld>]>([
    [
      'a model made by EA, whatever it’s called',
      async () => ({ entries: await entries({ name: 'Zog', parentClass: 'Prop', creator: 'EA' }) }),
    ],
    [
      'the bookcase, whose file names no maker',
      async () => ({ entries: await entries({ name: 'Bookcase', parentClass: 'Prop' }) }),
    ],
    [
      'a person’s class',
      async () => ({ classes: { AdultPersonResource: resourceClass('AdultPerson', 'Biped') } }),
    ],
    [
      'a person in the main manifest alone',
      async () => ({ resources: [{ name: 'ChildPersonResource', type: 'Class' }] }),
    ],
    [
      'a person in the code alone',
      async () => ({
        scene: {
          fields: `  Adult u_sam <- new Adult(resource: new AdultPersonResource(skinTone: 1));`,
        },
        classes: { Adult: modelClass('Adult', 'SBiped') },
      }),
    ],
    [
      'the bamboo that wears its picture',
      async () => ({
        entries: await entries({
          name: 'Bamboo',
          parentClass: 'Prop',
          creator: 'A maker',
          variants: ['THICKET_DARK_GREEN'],
        }),
      }),
    ],
    ...['', 'EA', 'Laura Paoletti'].map((creator): [string, () => Promise<PlayerWorld>] => [
      `a "Box" made by ${creator || 'nobody'}`,
      async () => ({ entries: await entries({ name: 'Box', parentClass: 'Prop', creator }) }),
    ]),
    [
      'a model by the name older Alice gave it',
      async () => ({ classes: { UFOPropResource: resourceClass('UFOProp', 'Prop') } }),
    ],
    [
      'a damaged world too: the reason that matters comes first',
      async () => ({
        classes: { ChairResource: resourceClass('Chair', 'Prop'), Bad: 'class Bad extends {' },
      }),
    ],
  ])('is refused for %s', async (_what, world) => {
    expect(codeOf(await world())).toBe('sims2');
  });

  it('is refused whatever the file is called, and whichever folder the model is in', async () => {
    const chair = await entries({ name: 'Chair', parentClass: 'Prop', creator: 'EA' });
    const renamed = new Map(
      [...chair].map(([name, bytes]) => [name.replace('models/Chair/', 'models/Box/'), bytes]),
    );
    expect(codeOf({ entries: renamed })).toBe('sims2');
  });

  it('isn’t refused for other bamboo, or a learner’s own model of the same name', async () => {
    expect(
      codeOf({
        entries: await entries({
          name: 'Bamboo',
          parentClass: 'Prop',
          creator: 'A maker',
          variants: ['SINGLE_GREEN'],
        }),
      }),
    ).toBe('read');
    expect(
      codeOf({
        entries: await entries({ name: 'Chair', parentClass: 'Prop', creator: 'Sam' }),
        classes: { ChairResource: resourceClass('Chair', 'Prop') },
      }),
    ).toBe('read');
  });

  it('isn’t refused for a learner’s own model whose name ends as Alice’s people do', () => {
    const one = (name: string) =>
      codeOf({
        scene: { fields: `  ${name} u_it <- new ${name}(resource: ${name}Resource.DEFAULT);` },
        classes: {
          [name]: modelClass(name, 'SProp'),
          [`${name}Resource`]: resourceClass(name, 'Prop'),
        },
      });
    expect(one('SnowPerson')).toBe('read');
    expect(one('ElderPerson')).toBe('sims2');
  });

  it('leaves an .a3p as it was: it holds no models', () => {
    expect(importAliceWorld(smallAliceWorld()).ok).toBe(true);
    // An export renamed .a3p is still an export, and its own reader is the one that opens it.
    const r = importAliceWorld(playerArchive(), { fileName: 'x.a3p' });
    expect(r).toMatchObject({ ok: false, problem: { code: 'notAlice' } });
  });

  it('is refused before any model is unpacked', async () => {
    // The model is damaged beyond reading: only unpacking it would say so.
    const bytes = playerArchive({
      entries: new Map([
        ...(await entries({ name: 'Rug', parentClass: 'Prop', creator: 'EA' })),
        ['models/Rug/Rug_Default.glb', new Uint8Array(4000).fill(7)],
      ]),
    });
    const at = new TextDecoder('latin1').decode(bytes).indexOf('models/Rug/Rug_Default.glb');
    bytes[at + 'models/Rug/Rug_Default.glb'.length + 2]! ^= 0xff;
    expect('code' in readA3wParts(bytes, new Set(['models/Rug/']), new Set())).toBe(true);
    expect(readA3w(bytes)).toMatchObject({ ok: false, problem: { code: 'sims2' } });
  });
});
