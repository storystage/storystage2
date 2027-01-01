import { aliceModel, aliceModelEntries } from '@storystage/backstage-import/testing';
import { describe, expect, it } from 'vitest';
import { importAliceWorld } from './import.ts';
import { A3W_CODE_BYTES, isA3wFile, readA3w, readA3wParts } from './read-a3w.ts';
import { smallAliceWorld } from './testing.ts';
import { playerArchive, type PlayerWorld } from './testing-a3w.ts';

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
    expect(r.file.pictures).toEqual(new Map([['my wall', 'resources/wall.png']]));
  });

  it('knows an export by what’s in it', () => {
    expect(isA3wFile(playerArchive())).toBe(true);
    expect(isA3wFile(smallAliceWorld())).toBe(false);
    expect(isA3wFile(new TextEncoder().encode('not a zip'))).toBe(false);
  });

  it('reads Alice 3.7’s, which don’t say what kind of file they are', () => {
    const r = readA3w(playerArchive({ version: '3.7.0.0+build.876', fileType: null }));
    expect(r.ok).toBe(true);
  });

  it('refuses what isn’t one, in plain words that don’t quote it', () => {
    const problem = (bytes: Uint8Array) => {
      const r = readA3w(bytes);
      return r.ok ? null : r.problem;
    };
    expect(problem(new TextEncoder().encode('not a zip'))?.code).toBe('notAnArchive');
    expect(problem(smallAliceWorld())?.code).toBe('notAlice');
    expect(codeOf({ version: '2.4.3' })).toBe('unknownVersion');
    expect(codeOf({ fileType: 'a3t' })).toBe('notAlice');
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

  it('takes a model’s file for its shape, not a picture of the same name', async () => {
    const boulder = await entries({ name: 'Boulder', parentClass: 'Prop' });
    const at = [...boulder.keys()].find((name) => name.endsWith('.json'))!;
    const manifest = JSON.parse(new TextDecoder().decode(boulder.get(at)));
    const [shape] = manifest.resources;
    manifest.resources.push({ name: shape.name, file: 'icon.png', type: 'image' });
    boulder.set(at, new TextEncoder().encode(JSON.stringify(manifest)));
    const r = readA3w(playerArchive({ entries: boulder }));
    expect(r.ok && [...r.file.models[0]!.files.values()]).toEqual([shape.file]);
  });

  it('unpacks only the models and sounds it’s asked for', async () => {
    const bytes = playerArchive({
      entries: new Map([
        ...(await entries(
          { name: 'Tiger', parentClass: 'Quadruped', variants: ['DEFAULT', 'OTHER'] },
          { name: 'Boulder', parentClass: 'Prop' },
        )),
        ['resources/bark.wav', new Uint8Array([1, 2])],
        ['resources/other.wav', new Uint8Array([3])],
      ]),
    });
    const parts = readA3wParts(
      bytes,
      new Map([['models/Tiger/', new Set(['Tiger_Default.glb'])]]),
      // A manifest can call anything a sound: a model isn't one.
      new Set(['resources/bark.wav', 'models/Boulder/Boulder_Default.glb', 'src/None.twe']),
    );
    if ('code' in parts) throw new Error(parts.code);
    expect([...parts.models.keys()]).toEqual(['models/Tiger/']);
    expect([...parts.models.get('models/Tiger/')!.keys()]).toEqual(['Tiger_Default.glb']);
    expect([...parts.others]).toEqual([['resources/bark.wav', new Uint8Array([1, 2])]]);
  });
});

describe('an export renamed .a3p', () => {
  it('is still an export, and its own reader is the one that opens it', () => {
    expect(importAliceWorld(smallAliceWorld()).ok).toBe(true);
    const r = importAliceWorld(playerArchive(), { fileName: 'x.a3p' });
    expect(r).toMatchObject({ ok: false, problem: { code: 'notAlice' } });
  });
});
