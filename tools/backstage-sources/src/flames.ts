/**
 * Models made of flame (the owner's choices of 22 Dec 2026), for items that glow (`glow.ts`):
 *
 * - `flames: 'light'`: a fetched flame lights itself in its own colours, as it is.
 * - `flames: 'dragon'`: a dragon built from a fetched flame's tongues. Each of the maker's meshes is
 *   one tongue, stood up its own +Y (its rounder pieces are left out); the dragon's body, head, wings
 *   and legs are laid out below, and each of its flames is one of the tongues, turned, stretched and
 *   lit, in the maker's own colours: the yellowest at its heart, the reddest at its edges.
 * - `fetch: { made: 'fireball' }`: a fireball made here, with nothing fetched: a bright middle with
 *   flames streaming back from it.
 *
 * All face +Z, and are the same at every build (the chances come from a seed).
 */
import { Document, type Material } from '@gltf-transform/core';

export const FLAMES = ['light', 'dragon'] as const;
export type Flames = (typeof FLAMES)[number];

/** The models the build makes with nothing fetched. */
export const MADE = ['fireball'] as const;
export type Made = (typeof MADE)[number];

type V = readonly [number, number, number];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(...a) || 1));
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const mix = (a: V, b: V, t: number): V => add(mul(a, 1 - t), mul(b, t));

/** Chances from 0 to 1, the same from the same seed. */
function chances(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Two directions square to `d` and each other; with it, `[side, d, out]` is right-handed. */
function around(d: V): { side: V; out: V } {
  const side = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  return { side, out: cross(side, d) };
}

/** One flame: from `base` towards `to`, `length` long, `radius` wide, curling aside by `curl`. */
interface Flame {
  readonly base: V;
  readonly to: V;
  readonly length: number;
  readonly radius: number;
  readonly curl: number;
  readonly layer: Layer;
}
const LAYERS = ['edge', 'mid', 'core'] as const;
type Layer = (typeof LAYERS)[number];

/**
 * How much of its colour a lit surface keeps for the scene's lights: they add to its own light, and
 * at full strength they wash a flame's reds and oranges out to yellow and white.
 */
const SCENE_LIGHT = 0.2;

/** Lights a surface in its own colour. */
function light(material: Material): Material {
  const [r, g, b, a] = material.getBaseColorFactor();
  return material
    .setEmissiveFactor([r, g, b])
    .setBaseColorFactor([r * SCENE_LIGHT, g * SCENE_LIGHT, b * SCENE_LIGHT, a]);
}

/** Lights every surface of a fetched flame in its own colour (`flames: 'light'`). */
export function lightFlame(doc: Document): void {
  for (const m of doc.getRoot().listMaterials()) light(m);
}

// --- The dragon -------------------------------------------------------------------------------

/** The dragon's back, tail tip to head, about 3 m long. */
const SPINE: readonly V[] = [
  [0.25, 0.75, -2.3],
  [0.05, 0.6, -1.9],
  [-0.1, 0.75, -1.4],
  [0, 1.0, -0.85],
  [0, 1.15, -0.3],
  [0, 1.2, 0.2],
  [0, 1.55, 0.55],
  [0, 2.05, 0.75],
  [0, 2.35, 1.05],
  [0, 2.4, 1.4],
];

/** The point `t` of the way along the back, 0 at the tail tip and 1 at the head. */
function along(t: number): V {
  const f = t * (SPINE.length - 1);
  const i = Math.min(SPINE.length - 2, Math.floor(f));
  return mix(SPINE[i]!, SPINE[i + 1]!, f - i);
}

/** How thick the body is there: a thin tail, a full chest, a slimmer neck, a head. */
const girth = (t: number) =>
  t > 0.62
    ? 0.09 + (t > 0.93 ? 0.06 : 0)
    : 0.04 + 0.22 * Math.sin((Math.PI / 2) * Math.min(1, t / 0.55)) ** 1.2;

/** Where each of the dragon's flames goes. */
function dragonFlames(): Flame[] {
  const chance = chances(7);
  const out: Flame[] = [];
  const put = (base: V, to: V, length: number, radius: number, curl: number, layer: Layer) =>
    out.push({ base, to, length, radius, curl, layer });
  // The body: short flames trailing back along it, so its outline shows; longer ones on the back.
  const body = 90;
  for (let i = 0; i < body; i++) {
    const t = i / (body - 1);
    const g = girth(t);
    const angle = chance() * Math.PI * 2;
    const off: V = [Math.cos(angle) * g * 0.6, Math.sin(angle) * g * 0.5, 0];
    const back = Math.sin(angle) > 0.3 && chance() < 0.5;
    const to = norm([
      off[0] * 0.6 + (chance() - 0.5) * 0.15,
      0.35 + (back ? 0.5 : 0.1) * chance(),
      -1,
    ]);
    const length = 0.22 + g * (back ? 1.6 : 0.9) + chance() * 0.1;
    const curl = (chance() - 0.5) * 0.5;
    const bright = t > 0.25 && t < 0.7 && chance() < 0.35;
    const layer = bright ? 'core' : chance() < 0.65 ? 'mid' : 'edge';
    put(add(along(t), off), to, length, g * 0.6 + 0.025, curl, layer);
  }
  // The head: a snout forward over a lower jaw, two horns swept back and a cheek each side.
  const head = along(1);
  put(add(head, [0, 0, -0.1]), [0, -0.05, 1], 0.55, 0.14, 0, 'core');
  put(add(head, [0, -0.12, -0.05]), [0, -0.35, 1], 0.45, 0.09, 0, 'mid');
  for (const s of [-1, 1]) {
    put(add(head, [s * 0.09, 0.08, -0.1]), [s * 0.35, 0.7, -0.9], 0.6, 0.06, s * 0.3, 'edge');
    put(add(head, [s * 0.1, 0, 0.05]), [s * 0.6, 0.3, -1], 0.35, 0.05, 0, 'mid');
  }
  // The wings, raised in a V: a fan of six long flames from each shoulder, like a bat's fingers,
  // with wider ones between them, so they show from the side as well as the front.
  const shoulder = add(along(0.55), [0, 0.15, 0]);
  for (const s of [-1, 1]) {
    const finger = (f: number) => norm([s * (0.75 - f * 0.2), 1 - f * 0.45, -0.1 - f]);
    for (let k = 0; k < 6; k++) {
      const f = k / 5;
      const to = finger(f);
      const length = 2.3 - f * 0.9;
      const from = add(shoulder, [s * 0.12, 0, 0]);
      put(from, to, length, 0.11 - f * 0.03, s * 0.12, k === 0 ? 'core' : 'mid');
      if (k === 5) continue;
      const between = norm(add(to, finger(f + 0.2)));
      for (const far of [0.15, 0.45])
        put(
          add(shoulder, mul(between, length * far)),
          add(between, [0, -0.2, -0.6]),
          length * 0.55,
          0.17,
          -s * 0.1,
          'edge',
        );
    }
  }
  // The legs, tucked under as it flies.
  for (const t of [0.55, 0.3])
    for (const s of [-1, 1])
      put(add(along(t), [s * 0.15, -0.1, 0]), [s * 0.2, -0.8, -0.6], 0.5, 0.07, 0, 'mid');
  return out;
}

/** One of the maker's tongues, in the model's frame, less its foot. */
interface Tongue {
  readonly points: Float32Array;
  readonly normals: Float32Array;
  readonly indices: readonly number[];
  readonly colour: readonly [number, number, number, number];
  readonly height: number;
  /** Across, at its widest. */
  readonly width: number;
}

/** A piece at least this many times as tall as it's wide is a tongue; the rest are left out. */
const TONGUE = 1.6;

/** How wide a tongue is drawn, times its flame's `radius`: some overlap, so the shape is full. */
const TONGUE_WIDTH = 2.6;

function tonguesOf(doc: Document): Tongue[] {
  const tongues: Tongue[] = [];
  for (const node of doc.getRoot().listNodes()) {
    const m = node.getWorldMatrix();
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const pos = prim.getAttribute('POSITION')!;
      const nrm = prim.getAttribute('NORMAL');
      if (!nrm) throw new Error('flames: the flame has no normals.');
      const count = pos.getCount();
      const points = new Float32Array(count * 3);
      const normals = new Float32Array(count * 3);
      const low = [Infinity, Infinity, Infinity];
      const high = [-Infinity, -Infinity, -Infinity];
      const middle = [0, 0];
      const e: number[] = [];
      for (let i = 0; i < count; i++) {
        const turn = (w: number) =>
          [0, 1, 2].map(
            (r) => m[r]! * e[0]! + m[4 + r]! * e[1]! + m[8 + r]! * e[2]! + w * m[12 + r]!,
          );
        pos.getElement(i, e);
        const p = turn(1);
        points.set(p, i * 3);
        middle[0]! += p[0]! / count;
        middle[1]! += p[2]! / count;
        for (const c of [0, 1, 2]) {
          low[c] = Math.min(low[c]!, p[c]!);
          high[c] = Math.max(high[c]!, p[c]!);
        }
        nrm.getElement(i, e);
        normals.set(turn(0), i * 3);
      }
      for (let i = 0; i < points.length; i += 3) {
        points[i]! -= middle[0]!;
        points[i + 1]! -= low[1]!;
        points[i + 2]! -= middle[1]!;
      }
      const index = prim.getIndices();
      tongues.push({
        points,
        normals,
        indices: index ? [...index.getArray()!] : Array.from({ length: count }, (_, i) => i),
        colour: prim.getMaterial()?.getBaseColorFactor() ?? [1, 0.5, 0, 1],
        height: Math.max(high[1]! - low[1]!, 1e-3),
        width: Math.max(high[0]! - low[0]!, high[2]! - low[2]!, 1e-3),
      });
    }
  }
  const long = tongues.filter((t) => t.height >= TONGUE * t.width);
  if (long.length === 0) throw new Error('flames: the flame has no tongues.');
  return long;
}

/** The dragon, built from a fetched flame's tongues (`flames: 'dragon'`); the flame is replaced. */
export function dragonOf(flame: Document, name: string): Document {
  const tongues = tonguesOf(flame);
  // The maker's colours, yellowest first: a layer each, its flames whichever tongues come next.
  const colours = [...new Map(tongues.map((t) => [t.colour.join(), t.colour])).values()].sort(
    (a, b) => b[1] / (b[0] || 1) - a[1] / (a[0] || 1),
  );
  const colourOf: Record<Layer, Tongue['colour']> = {
    core: colours[0]!,
    mid: colours[Math.floor(colours.length / 2)]!,
    edge: colours.at(-1)!,
  };
  const shapes = new Map(LAYERS.map((layer) => [layer, new Shape()]));
  dragonFlames().forEach(({ base, to, length, radius, layer }, i) => {
    const { points: p, normals: n, indices, height, width } = tongues[i % tongues.length]!;
    const d = norm(to);
    const { side, out } = around(d);
    const tall = length / height;
    const wide = (radius * TONGUE_WIDTH) / width;
    const place = (x: number, y: number, z: number): V =>
      add(add(mul(side, x), mul(d, y)), mul(out, z));
    const shape = shapes.get(layer)!;
    const start = shape.count;
    for (let k = 0; k < p.length; k += 3)
      shape.point(
        add(base, place(p[k]! * wide, p[k + 1]! * tall, p[k + 2]! * wide)),
        // A stretched surface's normal is squashed by as much.
        norm(place(n[k]! / wide, n[k + 1]! / tall, n[k + 2]! / wide)),
      );
    for (const j of indices) shape.indices.push(start + j);
  });
  const doc = new Document();
  finish(
    doc,
    name,
    LAYERS.map((layer) => ({
      material: light(
        doc.createMaterial(`flame ${layer}`).setBaseColorFactor([...colourOf[layer]]),
      ),
      shape: shapes.get(layer)!,
    })),
  );
  return doc;
}

// --- The fireball ------------------------------------------------------------------------------

/** The made flames' colours, a yellow middle to a red edge. */
const COLOURS: Record<Layer, V> = {
  core: [1, 0.62, 0.06],
  mid: [1, 0.26, 0.02],
  edge: [0.9, 0.08, 0.01],
};

/** A model the build makes itself (`fetch: { made }`). */
export function makeModel(made: Made, name: string): Document {
  const flames = { fireball: fireballFlames }[made]();
  const doc = new Document();
  finish(
    doc,
    name,
    LAYERS.map((layer) => {
      const shape = new Shape();
      for (const f of flames) if (f.layer === layer) tongue(shape, f);
      const material = doc
        .createMaterial(`flame ${layer}`)
        .setBaseColorFactor([...COLOURS[layer], 1]);
      return { material: light(material), shape };
    }),
  );
  return doc;
}

function fireballFlames(): Flame[] {
  const chance = chances(11);
  const middle: V = [0, 0.45, 0];
  const out: Flame[] = [
    {
      base: add(middle, [0, 0, 0.35]),
      to: [0, 0, -1],
      length: 0.55,
      radius: 0.3,
      curl: 0,
      layer: 'core',
    },
  ];
  for (let i = 0; i < 26; i++) {
    const a = chance() * Math.PI * 2;
    const r = 0.12 + chance() * 0.22;
    out.push({
      base: add(middle, [Math.cos(a) * r, Math.sin(a) * r, 0.25 - chance() * 0.2]),
      to: [Math.cos(a) * 0.5, Math.sin(a) * 0.5 + 0.15, -1],
      length: 0.5 + chance() * 0.5,
      radius: 0.1 + chance() * 0.06,
      curl: (chance() - 0.5) * 0.8,
      layer: chance() < 0.3 ? 'core' : chance() < 0.6 ? 'mid' : 'edge',
    });
  }
  return out;
}

/** Draws a made flame: a teardrop, round at its foot, swelling, then drawn to a tip. */
function tongue(shape: Shape, { base, to, length, radius, curl }: Flame): void {
  const d = norm(to);
  const { side, out } = around(d);
  const [rings, sides] = [10, 8];
  const start = shape.count;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const swell = Math.max(0, Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.05))) ** 0.7;
    const wide = radius * swell * (1 - t * 0.55);
    const centre = add(add(base, mul(d, length * t)), mul(side, curl * length * t * t));
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const n = norm(add(mul(side, Math.cos(a)), mul(out, Math.sin(a))));
      shape.point(add(centre, mul(n, wide)), n);
    }
  }
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < sides; s++) {
      const a = start + r * sides + s;
      const b = start + r * sides + ((s + 1) % sides);
      shape.indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
}

// --- Meshes ------------------------------------------------------------------------------------

/** One surface's triangles, as they are put together. */
class Shape {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly indices: number[] = [];
  get count(): number {
    return this.positions.length / 3;
  }
  point(p: V, n: V): void {
    this.positions.push(...p);
    this.normals.push(...n);
  }
}

/** Adds the scene: one node of the model's name, with a mesh for each surface that has any. */
function finish(
  doc: Document,
  name: string,
  surfaces: readonly { readonly material: Material; readonly shape: Shape }[],
): void {
  const buffer = doc.createBuffer();
  const root = doc.createNode(name);
  doc.createScene(name).addChild(root);
  for (const { material, shape } of surfaces) {
    if (shape.count === 0) continue;
    // Seen from both sides: a flame is thin, and open at its foot.
    material.setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true);
    const list = (
      type: 'VEC3' | 'SCALAR',
      array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>,
    ) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute('POSITION', list('VEC3', new Float32Array(shape.positions)))
      .setAttribute('NORMAL', list('VEC3', new Float32Array(shape.normals)))
      .setIndices(list('SCALAR', new Uint32Array(shape.indices)));
    const surface = material.getName();
    root.addChild(doc.createNode(surface).setMesh(doc.createMesh(surface).addPrimitive(prim)));
  }
}
