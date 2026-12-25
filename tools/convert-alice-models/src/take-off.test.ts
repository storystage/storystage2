import { Document, WebIO } from '@gltf-transform/core';
import { describe, expect, it } from 'vitest';
import { ALICE_GALLERY } from '@storystage/backstage/alice-gallery';
import { heldBack } from './shipped.ts';
import { TAKEN_OFF, takeOff } from './take-off.ts';

/** A model of two parts that follow one joint: a body of one triangle, and a pipe of two. */
async function model(): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const toes = doc.createNode('LEFT_TOES');
  scene.addChild(toes);
  for (const [name, corners] of [
    ['body', 3],
    ['pipe', 6],
  ] as const) {
    const positions = doc
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array(corners * 3).map((_, i) => i))
      .setBuffer(buffer);
    const indices = doc
      .createAccessor()
      .setArray(new Uint16Array(corners).map((_, i) => i))
      .setBuffer(buffer);
    const prim = doc.createPrimitive().setAttribute('POSITION', positions).setIndices(indices);
    const skin = doc.createSkin(name).addJoint(toes);
    scene.addChild(
      doc.createNode(name).setSkin(skin).setMesh(doc.createMesh(name).addPrimitive(prim)),
    );
  }
  return new WebIO().writeBinary(doc);
}

describe('takeOff', () => {
  it('takes the part, its points and its skin out of the file, and nothing else', async () => {
    const out = await takeOff(await model(), { mesh: 'pipe', triangles: 2 });
    const root = (await new WebIO().readBinary(out)).getRoot();
    expect(root.listMeshes().map((m) => m.getName())).toEqual(['body']);
    expect(root.listSkins().map((s) => s.getName())).toEqual(['body']);
    expect(root.listAccessors().map((a) => a.getCount())).toEqual([3, 3]);
    expect(root.listNodes().map((n) => n.getName())).toContain('LEFT_TOES');
  });

  it('refuses a model without that part, or whose part of that name is another', async () => {
    for (const part of [
      { mesh: 'hat', triangles: 2 },
      { mesh: 'pipe', triangles: 268 },
    ])
      await expect(takeOff(await model(), part)).rejects.toThrow(/isn't the one expected/);
  });

  it('is only for looks that ship', () => {
    for (const look of Object.keys(TAKEN_OFF)) {
      const [folder, name, variant] = look.split('/') as [string, string, string];
      const key = `${folder}/${name}`;
      expect(ALICE_GALLERY.has(key)).toBe(true);
      expect(heldBack({ key, variant })).toBeNull();
    }
  });
});
