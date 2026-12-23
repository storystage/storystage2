import { describe, expect, it } from 'vitest';
import { Document, WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { documentFromMesh, figure, box } from '@storystage/sketches/testing';
import { applyExcludes, globToRegExp } from './exclude.ts';

/** The figure, holding a "1H_Sword", with an "Idle" clip and a "1H_Melee_Attack_Chop" clip. */
async function armedFigure(): Promise<Uint8Array> {
  const doc = documentFromMesh(figure());
  const buffer = doc.getRoot().listBuffers()[0]!;
  const sword = documentFromMesh(box([0.8, 1.3, -0.02], [0.84, 2.1, 0.02]));
  const swordPrim = sword.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const prim = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(
          swordPrim.getAttribute('POSITION')!.getArray()!.slice() as Float32Array<ArrayBuffer>,
        )
        .setBuffer(buffer),
    )
    .setIndices(
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(swordPrim.getIndices()!.getArray()!.slice() as Uint32Array<ArrayBuffer>)
        .setBuffer(buffer),
    );
  const hand = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === 'rightHand')!;
  hand.addChild(doc.createNode('1H_Sword').setMesh(doc.createMesh('1H_Sword').addPrimitive(prim)));
  for (const name of ['Idle', '1H_Melee_Attack_Chop']) {
    const sampler = doc
      .createAnimationSampler()
      .setInput(
        doc
          .createAccessor()
          .setType('SCALAR')
          .setArray(new Float32Array([0, 1]))
          .setBuffer(buffer),
      )
      .setOutput(
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array([0, 0, 0, 0, 0.1, 0]))
          .setBuffer(buffer),
      );
    const channel = doc
      .createAnimationChannel()
      .setTargetNode(hand)
      .setTargetPath('translation')
      .setSampler(sampler);
    doc.createAnimation(name).addSampler(sampler).addChannel(channel);
  }
  return new WebIO().writeBinary(doc);
}

describe('globToRegExp', () => {
  it('matches whole names, with * for any run of characters', () => {
    expect(globToRegExp('*Sword*').test('1H_Sword_Offhand')).toBe(true);
    expect(globToRegExp('Hit_*').test('Hit_A')).toBe(true);
    expect(globToRegExp('Hit_*').test('Big_Hit_A')).toBe(false);
    expect(globToRegExp('T-Pose').test('T-Pose')).toBe(true);
    expect(globToRegExp('a.b').test('axb')).toBe(false);
  });
});

describe('applyExcludes', () => {
  // A model the build reduced has WebP textures, so it requires EXT_texture_webp; a rebuild
  // reads it again (the people, kept from `models/`). Reading it must not fail, nor lose that.
  it('reads a model that needs a glTF extension, and keeps the extension', async () => {
    const doc = documentFromMesh(figure());
    doc.createExtension(EXTTextureWebP).setRequired(true);
    const texture = doc
      .createTexture('skin')
      .setImage(new Uint8Array([0x52, 0x49, 0x46, 0x46]))
      .setMimeType('image/webp');
    const material = doc.createMaterial('skin').setBaseColorTexture(texture);
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives()) prim.setMaterial(material);
    const hand = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === 'rightHand')!;
    hand.addChild(doc.createNode('Sword'));
    const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
    const result = await applyExcludes(await io.writeBinary(doc), { nodes: ['Sword'] });
    expect(result.removed.nodes).toEqual(['Sword']);
    const { json } = await io.binaryToJSON(result.bytes);
    expect(json.extensionsRequired).toEqual(['EXT_texture_webp']);
  });

  it('removes matching nodes and clips, and what only they used', async () => {
    const before = await armedFigure();
    const result = await applyExcludes(before, { nodes: ['*Sword*'], animations: ['*Melee*'] });
    expect(result.removed).toEqual({ nodes: ['1H_Sword'], animations: ['1H_Melee_Attack_Chop'] });
    const doc = await new WebIO().readBinary(result.bytes);
    expect(
      doc
        .getRoot()
        .listNodes()
        .map((n) => n.getName()),
    ).not.toContain('1H_Sword');
    expect(doc.getRoot().listMeshes()).toHaveLength(1);
    expect(
      doc
        .getRoot()
        .listAnimations()
        .map((a) => a.getName()),
    ).toEqual(['Idle']);
    expect(result.bytes.length).toBeLessThan(before.length);
  });

  // Six crystals out of one file of thirty (23 Dec 2026).
  it('keeps only the parts named, the other way round', async () => {
    const before = await armedFigure();
    const result = await applyExcludes(before, { allBut: ['1H_Sword'] });
    const doc = await new WebIO().readBinary(result.bytes);
    const meshes = doc
      .getRoot()
      .listNodes()
      .filter((n) => n.getMesh());
    expect(meshes.map((n) => n.getName())).toEqual(['1H_Sword']);
    expect(doc.getRoot().listMeshes()).toHaveLength(1);
    expect(result.bytes.length).toBeLessThan(before.length);
    await expect(applyExcludes(before, { allBut: ['Shield'] })).rejects.toThrow(
      'No part is named Shield.',
    );
  });

  // Mamzi's four savanna animals share one file, each with its own armature, skeleton and skin,
  // and every clip moves all four. Keeping one excludes the others' armatures.
  it('removes an excluded armature with its bones, skin and the channels that moved them', async () => {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const times = () =>
      doc
        .createAccessor()
        .setType('SCALAR')
        .setArray(new Float32Array([0, 1]))
        .setBuffer(buffer);
    const moves = () =>
      doc
        .createAccessor()
        .setType('VEC3')
        .setArray(new Float32Array([0, 0, 0, 0, 1, 0]))
        .setBuffer(buffer);
    const animal = (name: string) => {
      const armature = doc.createNode(name);
      const hip = doc.createNode('Bone');
      const leg = doc.createNode('Bone.001');
      hip.addChild(leg);
      armature.addChild(hip);
      const prim = doc.createPrimitive().setAttribute(
        'POSITION',
        doc
          .createAccessor()
          .setType('VEC3')
          .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))
          .setBuffer(buffer),
      );
      const skin = doc.createSkin(name).addJoint(hip).addJoint(leg);
      armature.addChild(
        doc
          .createNode(`${name} body`)
          .setMesh(doc.createMesh(name).addPrimitive(prim))
          .setSkin(skin),
      );
      doc.createScene().addChild(armature);
      return leg;
    };
    const elephant = animal('Armature.001');
    const giraffe = animal('Armature');
    const run = doc.createAnimation('01Run');
    const giraffeOnly = doc.createAnimation('Giraffe wave');
    for (const [anim, leg] of [
      [run, elephant],
      [run, giraffe],
      [giraffeOnly, giraffe],
    ] as const) {
      const sampler = doc.createAnimationSampler().setInput(times()).setOutput(moves());
      anim
        .addSampler(sampler)
        .addChannel(
          doc
            .createAnimationChannel()
            .setTargetNode(leg)
            .setTargetPath('translation')
            .setSampler(sampler),
        );
    }
    const io = new WebIO();
    const result = await applyExcludes(await io.writeBinary(doc), { nodes: ['Armature'] });
    expect(result.removed).toEqual({ nodes: ['Armature'], animations: ['Giraffe wave'] });
    const after = (await io.readBinary(result.bytes)).getRoot();
    expect(after.listNodes().filter((n) => n.getName() === 'Bone')).toHaveLength(1);
    expect(after.listSkins().map((s) => s.getName())).toEqual(['Armature.001']);
    expect(after.listMeshes().map((m) => m.getName())).toEqual(['Armature.001']);
    expect(after.listAnimations().map((a) => [a.getName(), a.listChannels().length])).toEqual([
      ['01Run', 1],
    ]);
  });

  it('leaves a model alone when nothing matches', async () => {
    const before = await armedFigure();
    const result = await applyExcludes(before, { nodes: ['Nothing'] });
    expect(result.removed).toEqual({ nodes: [], animations: [] });
    expect(result.bytes).toBe(before);
  });
});
