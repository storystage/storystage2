import { backstageId, IDENTITY, objectId, type SceneObjectSetup } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { posesTheOtherWay, turnedRoundIn } from './turned-round.ts';
import type { PackedModel, Scene } from './types.ts';

/** A binary glTF of just this JSON. */
function glb(json: unknown): Uint8Array {
  const text = new TextEncoder().encode(typeof json === 'string' ? json : JSON.stringify(json));
  const out = new Uint8Array(20 + text.length);
  const view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, text.length, 0x4e4f534a].forEach((n, i) =>
    view.setUint32(i * 4, n, true),
  );
  out.set(text, 20);
  return out;
}

const packed = (name: string) =>
  ({
    folder: name,
    item: { id: backstageId(`class/Biped/${name}`), files: { model: 'model.glb' } },
  }) as unknown as PackedModel;

/** The film's own models, by name, and their files. */
const film = (files: Readonly<Record<string, Uint8Array>>) =>
  turnedRoundIn(Object.keys(files).map(packed), (path) => files[path.split('/')[1]!]);

const TURNED = { nodes: [{ name: 'hips' }, { name: 'storystage-face-plus-z' }] };

describe('the models that were turned round', () => {
  it('are Backstage’s avatars that face away, and Alice’s characters, by their ids', () => {
    const turned = film({});
    for (const id of ['osa/Biped/agnes', 'alice/Biped/pig', 'alice/Swimmer/blue-tang'])
      expect(turned(backstageId(id)), id).toBe(true);
    for (const id of ['makehuman/Biped/p01', 'alice/Prop/wagon-bed', 'poly-google/Biped/osa'])
      expect(turned(backstageId(id)), id).toBe(false);
    expect(turned({ standIn: 'osa/Biped/agnes' })).toBe(false);
  });

  it('are the film’s own ones whose files say so', () => {
    const turned = film({ bo: glb(TURNED), mia: glb({ nodes: [{ name: 'hips' }] }) });
    expect(turned(backstageId('class/Biped/bo'))).toBe(true);
    expect(turned(backstageId('class/Biped/mia'))).toBe(false);
  });

  it('are read only when asked about, and once each', () => {
    const read: string[] = [];
    const turned = turnedRoundIn(['bo', 'mia'].map(packed), (path) => {
      read.push(path);
      return glb(TURNED);
    });
    expect(read).toEqual([]);
    for (let i = 0; i < 2; i++) expect(turned(backstageId('class/Biped/bo'))).toBe(true);
    expect(read).toEqual(['models/bo/model.glb']);
  });

  it('can’t be told from a file that can’t be read, and it doesn’t stop the film opening', () => {
    const whole = glb(TURNED);
    const files = {
      empty: new Uint8Array(),
      cut: whole.subarray(0, 30),
      picture: new Uint8Array(64).fill(7),
      words: glb('{"nodes": ['),
      nothing: glb('null'),
    };
    const turned = film(files);
    for (const name of Object.keys(files))
      expect(turned(backstageId(`class/Biped/${name}`)), name).toBeNull();
    // Nor if the film names it and hasn't got it, or doesn't name it.
    const gone = backstageId('class/Biped/gone');
    expect(turnedRoundIn([packed('gone')], () => undefined)(gone)).toBeNull();
    expect(film({})(gone)).toBeNull();
  });

  it('are read from a file that sits part-way through a bigger one', () => {
    const whole = glb(TURNED);
    const bigger = new Uint8Array(whole.length + 13);
    bigger.set(whole, 13);
    expect(film({ bo: bigger.subarray(13) })(backstageId('class/Biped/bo'))).toBe(true);
  });
});

describe('a saved pose', () => {
  const half = Math.SQRT1_2;
  const object = (id: string, model: string, joints?: SceneObjectSetup['joints']) =>
    ({
      ...{ id: objectId(id), model: backstageId(model), class: 'Biped', transform: IDENTITY },
      ...(joints ? { joints } : {}),
    }) as SceneObjectSetup;
  const scene = (...objects: SceneObjectSetup[]) =>
    ({ id: 's', setup: { backdrop: {}, objects, camera: {}, markers: [] } }) as unknown as Scene;
  const pose = { head: { x: 0.1, y: 0.2, z: 0.3, w: 0.9 }, neck: { x: 0, y: half, z: 0, w: half } };

  it('looks the same: forwards and rolling change about, and turning round stays', () => {
    const before = [scene(object('a', 'osa/Biped/agnes', pose))];
    const { scenes: once, left } = posesTheOtherWay(before, film({}));
    expect(left).toEqual([]);
    expect(once[0]!.setup.objects[0]!.joints).toEqual({
      head: { x: -0.1, y: 0.2, z: -0.3, w: 0.9 },
      neck: pose.neck,
    });
    // It changes nothing it was given, and twice is as it was.
    expect(before[0]!.setup.objects[0]!.joints).toEqual(pose);
    expect(posesTheOtherWay(once, film({})).scenes).toEqual(before);
  });

  it('is left, and said so, if nobody can tell; not if there is no pose to change', () => {
    const lost = 'class/Biped/lost';
    const before = [scene(object('a', lost, pose), object('b', lost), object('c', lost, {}))];
    const { scenes, left } = posesTheOtherWay(before, film({}));
    expect(scenes).toEqual(before);
    expect(left).toEqual([{ scene: 's', object: 'a', why: 'unknownModel' }]);
  });

  it('is left alone on everybody else, and so is a scene with none', () => {
    const plain = scene(object('b', 'makehuman/Biped/p01', pose), object('c', 'osa/Biped/agnes'));
    const mixed = scene(...plain.setup.objects, object('d', 'osa/Biped/agnes', pose));
    const [first, second] = posesTheOtherWay([plain, mixed], film({})).scenes;
    expect(first).toBe(plain);
    expect(second!.setup.objects.slice(0, 2)).toEqual(plain.setup.objects);
    expect(second!.setup.objects[2]!.joints).not.toEqual(pose);
  });
});
