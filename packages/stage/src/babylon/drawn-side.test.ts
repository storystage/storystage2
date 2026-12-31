import '@babylonjs/core/Culling/ray.js';
import { Ray } from '@babylonjs/core/Culling/ray.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';
import { headlessEngine } from './headless.ts';
import { drawnFrom } from './drawn-side.ts';

/** A box 2 across at the middle of a scene as the stage makes one. */
function box() {
  const scene = new Scene(headlessEngine());
  scene.useRightHandedSystem = true;
  const mesh = CreateBox('box', { size: 2 }, scene);
  const material = new StandardMaterial('box', scene);
  mesh.material = material;
  return { scene, mesh, material };
}

/** How far along Z a ray from here meets it. */
function met(mesh: AbstractMesh, z: number): number | null {
  mesh.computeWorldMatrix(true);
  const ray = new Ray(new Vector3(0.2, 0.3, z), new Vector3(0, 0, 1), 100);
  const isDrawn = drawnFrom(mesh);
  const hit = ray.intersectsMesh(mesh, false, (a, b, c, { direction }) =>
    isDrawn(a, b, c, direction),
  );
  return hit.hit ? hit.distance : null;
}

describe('what a click can land on', () => {
  it('is met from outside, and not from inside', () => {
    const { mesh } = box();
    expect(met(mesh, -5)).toBeCloseTo(4);
    expect(met(mesh, 0)).toBeNull();
  });

  it('is the same for a mirrored model, however it is turned', () => {
    const { mesh } = box();
    for (const [x, y, z] of [
      [-1, 1, 1],
      [1, -1, 1],
      [1, 1, -1],
      [-1, -1, -1],
      [-1, -1, 1],
    ] as const) {
      mesh.scaling.set(x, y, z);
      expect(met(mesh, -5)).toBeCloseTo(4);
      expect(met(mesh, 0)).toBeNull();
    }
  });

  it('is met from both sides where both are drawn', () => {
    const { mesh, material } = box();
    material.backFaceCulling = false;
    expect(met(mesh, -5)).toBeCloseTo(4);
    expect(met(mesh, 0)).toBeCloseTo(1);
    mesh.material = null;
    expect(met(mesh, 0)).toBeCloseTo(1);
  });

  it('goes by the material’s own way round, where it has one, as an imported model’s', () => {
    const { mesh, material } = box();
    const own = mesh.sideOrientation;
    const other =
      own === Material.ClockWiseSideOrientation
        ? Material.CounterClockWiseSideOrientation
        : Material.ClockWiseSideOrientation;
    material.sideOrientation = other;
    expect(met(mesh, -5)).toBeCloseTo(6);
    expect(met(mesh, 0)).toBeCloseTo(1);
    material.sideOrientation = own;
    expect(met(mesh, 0)).toBeNull();
  });

  it('takes an instance as its source is', () => {
    const { mesh } = box();
    for (const way of [
      Material.ClockWiseSideOrientation,
      Material.CounterClockWiseSideOrientation,
    ]) {
      mesh.sideOrientation = way;
      const copy = mesh.createInstance('copy');
      for (const z of [-5, 0]) expect(met(copy, z)).toEqual(met(mesh, z));
    }
  });

  it('counts one with several materials from both sides', () => {
    const { scene, mesh, material } = box();
    const several = new MultiMaterial('several', scene);
    several.subMaterials.push(material);
    mesh.material = several;
    expect(met(mesh, 0)).toBeCloseTo(1);
  });
});
