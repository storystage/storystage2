import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';
import { type Standing, distances, inDrawingOrder } from './draw-order.ts';
import { headlessEngine } from './headless.ts';

/** An object standing at `z`, whose room is a cube this big round its middle. */
const object = (z: number, more: { middle?: number; size?: number; faded?: boolean } = {}) => {
  const { middle = z, size = 0.2, faded = false } = more;
  return {
    origin: new Vector3(0, 0, z),
    middle: new Vector3(0, 0, middle),
    bulk: size ** 3,
    isPartFaded: faded,
    holds: ({ x, y, z: at }: Vector3) =>
      Math.max(Math.abs(x), Math.abs(y), Math.abs(at - middle)) < size / 2,
  } satisfies Standing;
};

describe('see-through surfaces are drawn', () => {
  const scene = new Scene(headlessEngine());
  const box = (name: string, z: number) => {
    const mesh = CreateBox(name, { size: 0.2 }, scene);
    mesh.position.z = z;
    mesh.computeWorldMatrix(true);
    return mesh;
  };
  // The eye at 0, looking along +Z. Ann stands at 5, Bob at 10; a pane of glass is at 7.
  const ann = object(5);
  const bob = object(10);
  const annFront = box('annFront', 4.8);
  const annBack = box('annBack', 5.2);
  const bobFront = box('bobFront', 9.8);
  const bobBack = box('bobBack', 10.2);
  const glass = box('glass', 7);
  // Objects' parts drawn solid when they are, so with a depth pre-pass while faded.
  const solid = new StandardMaterial('solid', scene);
  solid.needDepthPrePass = true;
  for (const m of [annFront, annBack, bobFront, bobBack]) m.material = solid;
  const owners = new Map<AbstractMesh, Standing>([
    [annFront, ann],
    [annBack, ann],
    [bobFront, bob],
    [bobBack, bob],
  ]);
  const order = inDrawingOrder(
    () => Vector3.Zero(),
    (m) => owners.get(m),
    distances([ann, bob], Vector3.Zero()),
  );
  const drawn = (...meshes: AbstractMesh[]) =>
    meshes
      .map((m) => m.subMeshes[0]!)
      .sort(order)
      .map((s) => s.getMesh().name);

  it('object by object, back to front, and each object nearest first', () => {
    expect(drawn(annBack, glass, bobFront, annFront, bobBack)).toEqual([
      'bobFront',
      'bobBack',
      'glass',
      'annFront',
      'annBack',
    ]);
  });

  it("its own see-through parts after the rest of it, back to front (S4's review of #667)", () => {
    // Bob's hair is his nearest part, and his back part blends too.
    const hair = box('hair', 9.6);
    owners.set(hair, bob);
    const blended = new StandardMaterial('blended', scene);
    hair.material = blended;
    bobBack.material = blended;
    expect(drawn(hair, bobBack, bobFront)).toEqual(['bobFront', 'bobBack', 'hair']);
    bobBack.material = solid;
    owners.delete(hair);
    hair.dispose();
  });

  it('by where an object stands, not where its parts are', () => {
    // Bob's front part is nearer than the glass, but Bob stands behind it.
    bobFront.position.z = 6.5;
    bobFront.computeWorldMatrix(true);
    expect(drawn(glass, bobFront)).toEqual(['bobFront', 'glass']);
    bobFront.position.z = 9.8;
    bobFront.computeWorldMatrix(true);
  });

  it('in the order a mesh is told to be drawn in first', () => {
    annBack.alphaIndex = 0;
    expect(drawn(annFront, annBack, bobFront)).toEqual(['annBack', 'bobFront', 'annFront']);
    annBack.alphaIndex = Number.MAX_VALUE;
  });
});

describe('a see-through ground', () => {
  const scene = new Scene(headlessEngine());
  const box = (name: string, y: number, z: number) => {
    const mesh = CreateBox(name, { size: 0.2 }, scene);
    mesh.position.set(0, y, z);
    mesh.computeWorldMatrix(true);
    return mesh;
  };
  // The ground's middle is at 0. A boat stands past it and one before it, and a fish is under each.
  const ground = box('ground', 0, 0);
  const far = box('far boat', 0.5, 9);
  const near = box('near boat', 0.5, -4);
  const deep = box('far fish', -0.5, 9);
  const shallow = box('near fish', -0.5, -4);
  const drawn = (height: number, sea: AbstractMesh | null) => {
    const eye = new Vector3(0, height, -8);
    const order = inDrawingOrder(
      () => eye,
      () => undefined,
      () => 0,
      sea,
    );
    return [near, shallow, ground, deep, far]
      .map((m) => m.subMeshes[0]!)
      .sort(order)
      .map((s) => s.getMesh().name);
  };

  it('is drawn over what is under it, and never over what stands on it', () => {
    expect(drawn(2, ground)).toEqual(['far fish', 'near fish', 'ground', 'far boat', 'near boat']);
  });

  it('is the other way up to an eye under it', () => {
    expect(drawn(-2, ground)).toEqual(['far boat', 'near boat', 'ground', 'far fish', 'near fish']);
  });

  it('comes after 3D text that goes through it, unless the text is part faded', () => {
    const front = new StandardMaterial('front', scene);
    front.needDepthPrePass = true;
    const sunk = box('sunk', 0.05, -4);
    sunk.material = front;
    const standing = box('standing', 0.5, -4);
    standing.material = front;
    const names = (faded: boolean) => {
      const owner = { ...object(-4, { faded }), middle: new Vector3(0, 0.5, -4) };
      const order = inDrawingOrder(
        () => new Vector3(0, 2, -8),
        (mesh) => (mesh === ground ? undefined : owner),
        () => 0,
        ground,
      );
      return [standing, ground, sunk]
        .map((m) => m.subMeshes[0]!)
        .sort(order)
        .map((s) => s.getMesh().name);
    };
    expect(names(false)).toEqual(['sunk', 'ground', 'standing']);
    expect(names(true)[0]).toBe('ground');
  });
});

describe('what is inside something part faded', () => {
  /** Farthest first, as they're drawn. */
  const order = (objects: Record<string, Standing>, eye = 0) => {
    const away = distances(Object.values(objects), new Vector3(0, 0, eye));
    return Object.entries(objects)
      .sort(([, a], [, b]) => away(b) - away(a))
      .map(([name]) => name);
  };
  const button = object(5, { size: 1, faded: true });

  it('is drawn before it, wherever each stands', () => {
    for (const z of [4.6, 4.9, 5, 5.1, 5.4])
      expect(order({ button, words: object(z) })).toEqual(['words', 'button']);
    // Just outside it, where each stands decides.
    expect(order({ button, words: object(4.4) })).toEqual(['button', 'words']);
    expect(order({ button, words: object(5.6) })).toEqual(['words', 'button']);
  });

  it('is left alone where nothing hides it', () => {
    const solid = object(5, { size: 1 });
    expect(order({ solid, words: object(4.9) })).toEqual(['solid', 'words']);
    // The eye is inside too, so the far side is behind the words.
    expect(order({ button, words: object(4.9) }, 4.6)).toEqual(['button', 'words']);
  });

  it('keeps its own order, and never goes round in a circle with something between', () => {
    const [near, far, between] = [object(4.8), object(4.9), object(4.95, { middle: 9 })];
    const drawn = ['far', 'near', 'button', 'between'];
    expect(order({ near, far, between, button })).toEqual(drawn);
    expect(order({ button, between, far, near })).toEqual(drawn);
    expect(order({ between, near, button, far })).toEqual(drawn);
  });

  it('counts for one thing inside another, inside another', () => {
    const room = object(6, { size: 3, faded: true });
    expect(order({ room, words: object(4.7), button })).toEqual(['words', 'button', 'room']);
  });

  it('is only ever a smaller thing', () => {
    // A big sign with its middle in a small ball isn't inside the ball.
    const ball = object(5, { faded: true });
    expect(order({ ball, sign: object(4.9, { size: 3 }) })).toEqual(['ball', 'sign']);
    const twin = () => object(5, { size: 1, faded: true });
    expect(order({ a: twin(), b: twin() })).toEqual(['a', 'b']);
  });
});
