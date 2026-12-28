// Format 1.22.0: an older film's joints look as they did, and it says what may not (issue 1441).
import { describe, expect, it, vi } from 'vitest';
import {
  idMinter,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import {
  backstageId,
  IDENTITY,
  objectId,
  type JointName,
  type SceneObjectSetup,
} from '@storystage/story-api';
import { readArchive, writeArchive } from './archive.ts';
import { exampleProduction } from './example.ts';
import { FORMAT_MIGRATIONS, openProduction, saveProduction } from './file.ts';
import { FORMAT_VERSION, ZIP_LAYOUT, type PackedModel, type Production } from './types.ts';

const base = exampleProduction();
const scene = base.scenes[0]!;
const POSE = { head: { x: 0.1, y: 0.2, z: 0.3, w: Math.sqrt(0.86) } };

/** The example with Agnes and Pat in its first scene, and these blocks after its own. */
function withPeople(
  models: Readonly<Record<string, string>>,
  body: (head: (who: string) => Expression, mint: ReturnType<typeof idMinter>) => Statement[],
): Production {
  const mint = idMinter(base.program);
  const people = Object.keys(models).map((name) => ({
    ...{ id: mint(), kind: 'field' as const, name, initial: null },
    type: { kind: 'story' as const, name: 'Biped' },
  }));
  const head = (who: string): Expression => ({
    ...{ id: mint(), kind: 'functionCall', details: {} },
    target: {
      ...{ id: mint(), kind: 'fieldRef', target: { id: mint(), kind: 'this' } },
      field: people.find((p) => p.name === who)!.id,
    },
    callee: { kind: 'story', name: 'getJoint' },
    args: { joint: { id: mint(), kind: 'enum', type: 'JointId', value: 'head' } },
  });
  const objects = Object.entries(models).map(([name, model]): SceneObjectSetup => ({
    ...{ id: objectId(name), model: backstageId(model), class: 'Biped' },
    ...{ transform: IDENTITY, joints: POSE },
  }));
  const program: Program = {
    ...base.program,
    types: base.program.types.map((t) =>
      t.methods.some((m) => m.id === scene.method)
        ? {
            ...t,
            fields: [...t.fields, ...people],
            methods: t.methods.map((m) =>
              m.id === scene.method ? { ...m, body: [...m.body, ...body(head, mint)] } : m,
            ),
          }
        : t,
    ),
  };
  return {
    ...base,
    program,
    scenes: base.scenes.map((s) =>
      s === scene ? { ...s, setup: { ...s.setup, objects: [...s.setup.objects, ...objects] } } : s,
    ),
  };
}
const nod = (head: (who: string) => Expression, who: string, mint: () => NodeId): Statement => ({
  ...{ id: mint(), kind: 'call', target: head(who), details: {} },
  callee: { kind: 'story', name: 'turn' },
  args: {
    direction: { id: mint(), kind: 'enum', type: 'TurnDirection', value: 'forward' },
    amount: { id: mint(), kind: 'number', value: 0.1 },
  },
});

/** A binary glTF with one node of this name, and nothing else. */
function glb(name: string): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify({ nodes: [{ name }] }));
  const out = new Uint8Array(20 + text.length);
  [0x46546c67, 2, out.length, text.length, 0x4e4f534a].forEach((n, i) =>
    new DataView(out.buffer).setUint32(i * 4, n, true),
  );
  out.set(text, 20);
  return out;
}

/** One of a class's own avatars, packed in the film. */
const packed = (folder: string): PackedModel => ({
  folder,
  item: {
    ...{ id: backstageId(`class/Biped/${folder}`), section: 'cast', class: 'Biped' },
    ...{
      displayName: folder,
      themes: [],
      joints: ['head' as JointName],
      defaultSize: { height: 1 },
    },
    ...{ files: { model: 'model.glb', thumbnail: 't.png' }, licence: 'CC-BY-4.0' },
    ...{ budget: { triangles: 12, textureMaxPx: 0 }, credit: 'Us (CC BY 4.0)' },
    ...{ source: { url: 'https://example.org/us' }, origin: 'imported' },
    sketches: [{ facing: 'front', file: 'front.svg' }],
  },
});

const TURN = 'storystage-face-plus-z';
/** The files of these models. Bo's was turned round. */
const filesOf = (...names: string[]) =>
  new Map(
    names.flatMap((name): [string, Uint8Array][] => [
      [`models/${name}/model.glb`, glb(name === 'bo' ? TURN : 'hips')],
      [`models/${name}/t.png`, new Uint8Array([1])],
      [`models/${name}/front.svg`, new Uint8Array([1])],
    ]),
  );

/** A film as version `formatVersion` wrote it, with the files of its own models. */
function asWritten(
  p: Production,
  formatVersion: string,
  models: ReadonlyMap<string, Uint8Array> = new Map(),
): Uint8Array {
  const r = readArchive(saveProduction(p, { audio: new Map(), models }), { wanted: () => true });
  if (!r.ok) throw new Error(r.problem.code);
  const manifest = JSON.parse(new TextDecoder().decode(r.entries.get(ZIP_LAYOUT.manifest)!));
  const older = new TextEncoder().encode(JSON.stringify({ ...manifest, formatVersion }));
  return writeArchive(
    r.names.map((name) => ({
      name,
      bytes: name === ZIP_LAYOUT.manifest ? older : r.entries.get(name)!,
    })),
  );
}
function open(bytes: Uint8Array) {
  const result = openProduction(bytes);
  if (result.status === 'broken') throw new Error(result.problems.join('\n'));
  const poses = result.production.scenes
    .find((s) => s.id === scene.id)!
    .setup.objects.filter((o) => o.joints)
    .map((o) => o.joints!['head' as keyof typeof o.joints]);
  const ways = [
    ...JSON.stringify(result.production.program).matchAll(/"TurnDirection","value":"(\w+)"/g),
  ];
  return { ...result, poses, ways: ways.map((m) => m[1]) };
}

describe('a film from before 1.22.0', () => {
  const both = withPeople(
    { agnes: 'osa/Biped/agnes', pat: 'makehuman/Biped/p01' },
    (head, mint) => [nod(head, 'agnes', mint), nod(head, 'pat', mint)],
  );
  const { head } = POSE;
  const other = { ...head, x: -head.x, z: -head.z };

  it('has the blocks and the poses of a model that was turned round the other way', () => {
    const bytes = asWritten(both, '1.21.0');
    const now = open(bytes);
    expect(now.status).toBe('migrated');
    expect(now.production.manifest.formatVersion).toBe(FORMAT_VERSION);
    expect(now.ways).toEqual(['backward', 'forward']);
    expect(now.poses).toEqual([other, head]);
    // Nothing it can't be sure of, so it says nothing; and the film as it was is kept.
    expect(now).not.toHaveProperty('mayLookDifferent');
    expect(now.original).toEqual(bytes);
  });

  it('is changed once: saved and opened again, it stays as it is', () => {
    const once = open(asWritten(both, '1.21.0'));
    const again = open(saveProduction(once.production));
    expect(again.status).toBe('ok');
    expect(again.production).toEqual(once.production);
    expect(open(saveProduction(both)).ways).toEqual(['forward', 'forward']);
  });

  it('comes all the way from an older version, markers and all', () => {
    for (const version of ['1.0.0', '1.18.0', '1.19.0', '1.20.0'])
      expect(open(asWritten(both, version)), version).toMatchObject({
        status: 'migrated',
        ways: ['backward', 'forward'],
      });
  });

  it('is left as it is, the same objects, when nothing in it was turned round', () => {
    const plain = withPeople({ pat: 'makehuman/Biped/p01' }, (head, mint) => [
      nod(head, 'pat', mint),
    ]);
    const { parts } = FORMAT_MIGRATIONS['1.21.0']!;
    const now = parts!(plain.program, plain.scenes, () => false);
    expect(now.program).toBe(plain.program);
    expect(now.scenes.every((s, i) => s === plain.scenes[i])).toBe(true);
    expect(now.left).toEqual([]);
    const { production } = open(asWritten(plain, '1.21.0'));
    expect(production).toEqual(open(saveProduction(plain)).production);
  });

  it('goes by the file of an imported avatar that the film carries', () => {
    const film = withPeople({ bo: 'class/Biped/bo', mia: 'class/Biped/mia' }, (head, mint) => [
      nod(head, 'bo', mint),
      nod(head, 'mia', mint),
    ]);
    const own = {
      ...film,
      manifest: { ...film.manifest, models: [packed('bo'), packed('mia')] },
    };
    const files = filesOf('bo', 'mia');
    const now = open(asWritten(own, '1.21.0', files));
    expect(now.ways).toEqual(['backward', 'forward']);
    expect(now.poses).toEqual([other, head]);
    expect(now).not.toHaveProperty('mayLookDifferent');
  });

  it('has its own models’ files read here only when a joint asks about them', () => {
    const film = withPeople({ bo: 'class/Biped/bo' }, (head, mint) => [nod(head, 'bo', mint)]);
    const own = { ...film, manifest: { ...film.manifest, models: [packed('bo')] } };
    const files = filesOf('bo');
    const parse = vi.spyOn(JSON, 'parse');
    const read = () => parse.mock.calls.filter(([text]) => text.includes(TURN)).length;
    open(asWritten(own, '1.21.0', files));
    expect(read()).toBe(1);
    // Not in a film that's up to date, nor in an older one where nothing's about its joints.
    parse.mockClear();
    open(asWritten(own, FORMAT_VERSION, files));
    const still = withPeople({}, () => []);
    open(asWritten({ ...still, manifest: own.manifest }, '1.21.0', files));
    expect(read()).toBe(0);
    parse.mockRestore();
  });

  it('says what may look different, each thing once', () => {
    const lost = withPeople({ lost: 'class/Biped/lost' }, (head, mint) => [
      nod(head, 'lost', mint),
      nod(head, 'lost', mint),
    ]);
    const now = open(asWritten(lost, '1.21.0'));
    expect(now.ways).toEqual(['forward', 'forward']);
    expect(now.poses).toEqual([head]);
    expect(now.mayLookDifferent).toEqual([
      { scene: scene.id, object: 'lost', why: 'unknownModel' },
    ]);
    // Only as it's brought up to date.
    expect(open(saveProduction(now.production))).not.toHaveProperty('mayLookDifferent');
  });
});
