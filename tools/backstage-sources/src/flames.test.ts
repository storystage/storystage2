import { describe, expect, it } from 'vitest';
import { Document, getBounds } from '@gltf-transform/core';
import { dragonOf, lightFlame, makeModel } from './flames.ts';
import { glowProblem } from './glow.ts';

const YELLOW = [1, 0.8, 0, 1] as const;
const ORANGE = [1, 0.3, 0, 1] as const;
const RED = [1, 0.1, 0, 1] as const;
const BLUE = [0, 0, 1, 1] as const;

/** A fetched flame like Hippe's: three tongues, each a spike in a colour, and a flat round piece. */
function flame() {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const piece = (name: string, colour: readonly number[], height: number, half: number) => {
    const accessor = (list: number[]) =>
      doc.createAccessor().setType('VEC3').setArray(new Float32Array(list)).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setMaterial(doc.createMaterial(name).setBaseColorFactor([...colour] as never))
      .setAttribute('POSITION', accessor([-half, 0, 0, half, 0, 0, 0, height, 0]))
      .setAttribute('NORMAL', accessor([0, 0, 1, 0, 0, 1, 0, 0, 1]));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  };
  piece('red', RED, 0.3, 0.05);
  piece('yellow', YELLOW, 0.2, 0.05);
  piece('orange', ORANGE, 0.25, 0.05);
  piece('ball', BLUE, 0.1, 0.1);
  return doc;
}

const lights = (doc: Document) =>
  doc
    .getRoot()
    .listMaterials()
    .map((m) => m.getEmissiveFactor().map((c) => Math.round(c * 100) / 100));

const positions = (doc: Document) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .flatMap((p) => [...p.getAttribute('POSITION')!.getArray()!]);

describe('models made of flame (owner, 22 Dec 2026)', () => {
  it('lights a flame in its own colours, leaving little for the scene’s lights to wash out', () => {
    const doc = flame();
    expect(glowProblem(doc)).not.toBeNull();
    lightFlame(doc);
    expect(glowProblem(doc)).toBeNull();
    const red = doc.getRoot().listMaterials()[0]!;
    expect(red.getEmissiveFactor()).toEqual([1, 0.1, 0]);
    expect(red.getBaseColorFactor()[0]).toBeCloseTo(0.2, 6);
    expect(red.getBaseColorFactor()[3]).toBe(1);
  });

  it('builds a dragon from every piece of the flame, each in its own colour', () => {
    const dragon = dragonOf(flame(), 'Dragonflame');
    expect(lights(dragon)).toEqual([RED, YELLOW, ORANGE, BLUE].map((c) => c.slice(0, 3)));
    // It takes the scene's lights in full, too (the owner's choice of 23 Dec).
    expect(dragon.getRoot().listMaterials()[0]!.getBaseColorFactor()).toEqual([...RED]);
    const { min, max } = getBounds(dragon.getRoot().listScenes()[0]!);
    // Its wings are raised and spread, and it's longer than it's wide, facing +Z.
    expect(max[1]! - min[1]!).toBeGreaterThan(2);
    expect(max[2]!).toBeGreaterThan(1.4);
    expect(min[2]!).toBeLessThan(-2);
    expect(min[0]!).toBeLessThan(-1);
    expect(max[0]!).toBeGreaterThan(1);
  });

  it('refuses a model with no meshes', () => {
    const doc = flame();
    for (const n of doc.getRoot().listNodes()) n.dispose();
    expect(() => dragonOf(doc, 'Dragonflame')).toThrow(/no meshes/);
  });

  it('makes a fireball that lights itself, its flames streaming back', () => {
    const ball = makeModel('fireball', 'Fireball');
    expect(glowProblem(ball)).toBeNull();
    const { min, max } = getBounds(ball.getRoot().listScenes()[0]!);
    expect(-min[2]!).toBeGreaterThan(max[2]!);
  });

  it('comes out the same at every build, every point a number', () => {
    for (const make of [() => dragonOf(flame(), 'D'), () => makeModel('fireball', 'F')]) {
      const once = positions(make());
      expect(once.every(Number.isFinite)).toBe(true);
      expect(positions(make())).toEqual(once);
    }
  });
});
