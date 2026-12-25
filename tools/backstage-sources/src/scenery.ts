/**
 * Scenery and small props the build makes itself (`fetch: { made }`; the owner's choice of
 * 23 Dec 2026), where nothing free suited: a river bank in three pieces that join end to end, three
 * traps for a cave that hurt nobody, a roll of bandage with no red cross on it (a protected sign),
 * and a sheet of scribbled schoolwork; and three lamps, for the pictures of the lights a learner
 * places (spec 21, section 5), which the stage never draws.
 *
 * A bank is dressed in the same pictures as the stage's own grass and dirt (`pictures` in its
 * `fetch`), matched to the same colours, so it sits beside them. Everything stands on the ground,
 * faces +Z, and is the same at every build (the chances come from a seed).
 */
import { Document, type Material } from '@gltf-transform/core';
import sharp from 'sharp';
import { hexToRgb, matchColour } from './backdrops.ts';

export const SCENERY = [
  'river-bank',
  'river-bank-bend-in',
  'river-bank-bend-out',
  'rope-snare',
  'hanging-net',
  'leafy-pit',
  'bandage',
  'schoolwork',
  'lamplight',
  'firelight',
  'spotlight',
] as const;
export type Scenery = (typeof SCENERY)[number];

/** The pictures each made model needs, by the names its `fetch.pictures` gives them. */
export const SCENERY_PICTURES: Readonly<Partial<Record<Scenery, readonly string[]>>> = {
  'river-bank': ['grass', 'earth'],
  'river-bank-bend-in': ['grass', 'earth'],
  'river-bank-bend-out': ['grass', 'earth'],
};
export type Pictures = Readonly<Record<string, Uint8Array>>;

type V = readonly [number, number, number];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V): V => mul(a, 1 / (Math.hypot(...a) || 1));

/** Chances from 0 to 1, the same from the same seed. */
function chances(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** One surface's triangles. A normal left out is worked out from the triangles round the point. */
class Surface {
  readonly positions: number[] = [];
  readonly uvs: number[] = [];
  readonly indices: number[] = [];
  readonly material: Material;
  constructor(material: Material) {
    this.material = material;
  }
  get count(): number {
    return this.positions.length / 3;
  }
  point(p: V, uv: readonly [number, number] = [0, 0]): number {
    this.positions.push(...p);
    this.uvs.push(...uv);
    return this.count - 1;
  }
  /** A sheet of points, `row` by `column`, joined into triangles; `flip` turns its face over. */
  sheet(points: readonly (readonly { p: V; uv: readonly [number, number] }[])[], flip = false) {
    const rows = points.map((row) => row.map(({ p, uv }) => this.point(p, uv)));
    for (let r = 0; r + 1 < rows.length; r++)
      for (let c = 0; c + 1 < rows[r]!.length; c++) {
        const [a, b, d, e] = [
          rows[r]![c]!,
          rows[r]![c + 1]!,
          rows[r + 1]![c]!,
          rows[r + 1]![c + 1]!,
        ];
        this.indices.push(...(flip ? [a, d, b, b, d, e] : [a, b, d, b, e, d]));
      }
  }
  /** A round cord through `path`, closed into a ring if `ring`. */
  cord(path: readonly V[], radius: number, sides = 5, ring = false): void {
    const n = path.length;
    const at = (i: number) => path[ring ? (i + n) % n : Math.min(n - 1, Math.max(0, i))]!;
    const start = this.count;
    let side: V = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const d = norm(sub(at(i + 1), at(i - 1)));
      // The first ring faces any way; each after it is carried on from the last, so none twists.
      const from: V = i === 0 ? (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]) : cross(side, d);
      side = norm(cross(d, i === 0 ? from : norm(from)));
      const up = cross(side, d);
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const out = add(mul(side, Math.cos(a) * radius), mul(up, Math.sin(a) * radius));
        this.point(add(path[i]!, out));
      }
    }
    for (let i = 0; i < (ring ? n : n - 1); i++)
      for (let s = 0; s < sides; s++) {
        const a = start + i * sides + s;
        const b = start + i * sides + ((s + 1) % sides);
        const [c, d] = [((i + 1) % n) * sides + s, ((i + 1) % n) * sides + ((s + 1) % sides)];
        this.indices.push(a, start + c, b, b, start + c, start + d);
      }
  }
}

/** Joins surfaces into a document: one node of the model's name, with a mesh for each surface. */
function finish(doc: Document, name: string, surfaces: readonly Surface[]): Document {
  const buffer = doc.createBuffer();
  const root = doc.createNode(name);
  doc.createScene(name).addChild(root);
  for (const s of surfaces) {
    const normals = new Float32Array(s.positions.length);
    const at = (i: number): V => [
      s.positions[i * 3]!,
      s.positions[i * 3 + 1]!,
      s.positions[i * 3 + 2]!,
    ];
    for (let i = 0; i < s.indices.length; i += 3) {
      const [a, b, c] = [s.indices[i]!, s.indices[i + 1]!, s.indices[i + 2]!];
      const n = cross(sub(at(b), at(a)), sub(at(c), at(a)));
      for (const v of [a, b, c]) for (let k = 0; k < 3; k++) normals[v * 3 + k]! += n[k]!;
    }
    for (let v = 0; v < s.count; v++) {
      const n = norm([normals[v * 3]!, normals[v * 3 + 1]!, normals[v * 3 + 2]!]);
      normals.set(n, v * 3);
    }
    const list = (
      type: 'VEC2' | 'VEC3' | 'SCALAR',
      array: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>,
    ) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setMaterial(s.material)
      .setAttribute('POSITION', list('VEC3', new Float32Array(s.positions)))
      .setAttribute('NORMAL', list('VEC3', normals))
      .setIndices(list('SCALAR', new Uint32Array(s.indices)));
    if (s.material.getBaseColorTexture())
      prim.setAttribute('TEXCOORD_0', list('VEC2', new Float32Array(s.uvs)));
    const surface = s.material.getName();
    root.addChild(doc.createNode(surface).setMesh(doc.createMesh(surface).addPrimitive(prim)));
  }
  return doc;
}

/** A colour as painted (`rrggbb`, sRGB) as a material's factor (linear). */
const linearOf = (hex: string) =>
  hexToRgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));

/** Paints a whole fetched model one matt colour (`colour` in a source list): a grey iceberg. */
export function oneColour(doc: Document, hex: string): void {
  const [r, g, b] = linearOf(hex);
  for (const m of doc.getRoot().listMaterials())
    m.setBaseColorTexture(null)
      .setBaseColorFactor([r!, g!, b!, 1])
      .setMetallicRoughnessTexture(null)
      .setMetallicFactor(0)
      .setRoughnessFactor(0.8);
}

/** A matt surface in one colour, `rrggbb` as painted (sRGB). */
function plain(doc: Document, name: string, hex: string, twoSided = false): Surface {
  const linear = linearOf(hex);
  return new Surface(
    doc
      .createMaterial(name)
      .setBaseColorFactor([linear[0]!, linear[1]!, linear[2]!, 1])
      .setMetallicFactor(0)
      .setRoughnessFactor(1)
      .setDoubleSided(twoSided),
  );
}

/** A matt surface in a picture. */
function pictured(doc: Document, name: string, png: Uint8Array, twoSided = false): Surface {
  return new Surface(
    doc
      .createMaterial(name)
      .setBaseColorTexture(
        doc
          .createTexture(name)
          .setImage(png as never)
          .setMimeType('image/png'),
      )
      .setMetallicFactor(0)
      .setRoughnessFactor(1)
      .setDoubleSided(twoSided),
  );
}

// --- The river bank ----------------------------------------------------------------------------

/** How long a bank is along the water, and how wide the land behind it is, in metres. */
export const BANK = { length: 12, width: 6 } as const;
/** The radius its bends turn on: a quarter circle about as long as the straight piece. */
const BEND = 7.64;
/** A picture's tile, as the stage's grounds: 2 m, so every piece ends where the next begins. */
const TILE = 2;
const PICTURE_PX = 512;
/** The stage's own colours for grass, and for the earth of a dug bank. */
const LOOKS: Record<string, string> = { grass: '5f9e3a', earth: '6b4d33' };

/** A wave that comes back to where it began after `u` goes from 0 to 1, so pieces join. */
const wave = (u: number, seed: number) =>
  Math.sin(2 * Math.PI * (u + seed)) * 0.5 +
  Math.sin(2 * Math.PI * (3 * u + seed * 2.7)) * 0.32 +
  Math.sin(2 * Math.PI * (7 * u + seed * 5.1)) * 0.18;

/**
 * A bank's profile, from the water to its back: how far behind the water's edge, how high, and
 * how much of the edge's wander it follows. The first rows are the earth, the rest the grass.
 */
const EARTH: readonly V[] = [
  [0, 0, 1],
  [0.12, 0.14, 1],
  [0.2, 0.32, 0.9],
  [0.24, 0.5, 0.85],
  [0.2, 0.6, 0.85],
];
const GRASS: readonly V[] = [
  [0.12, 0.58, 0.85],
  [0.14, 0.66, 0.85],
  [0.32, 0.72, 0.8],
  [0.8, 0.79, 0.6],
  [1.6, 0.86, 0.4],
  [2.6, 0.92, 0.2],
  [3.8, 0.96, 0],
  [5, 0.94, 0],
  [5.6, 0.78, 0],
  [5.85, 0.42, 0],
  [BANK.width, 0, 0],
];

/** Where an end's picture goes: along the ground from the water's edge, and up. */
const endUv = (p: V, edge: V) =>
  [Math.hypot(p[0] - edge[0], p[2] - edge[2]) / TILE, p[1] / TILE] as const;

/** `bend`: 0 straight, 1 with the land inside the curve (a headland), -1 with it outside (a bay). */
async function riverBank(name: string, pictures: Pictures, bend: 0 | 1 | -1): Promise<Document> {
  const doc = new Document();
  const surface = async (key: string) => {
    const { data, info } = await sharp(pictures[key]!)
      .resize(PICTURE_PX, PICTURE_PX, { fit: 'fill' })
      .removeAlpha()
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });
    const matched = matchColour(new Uint8Array(data), hexToRgb(LOOKS[key]!));
    const raw = { width: info.width, height: info.height, channels: 3 as const };
    return pictured(doc, key, await sharp(matched, { raw }).png().toBuffer());
  };
  const [earth, grass] = [await surface('earth'), await surface('grass')];
  const columns = 48;
  const place = (u: number, back: number, up: number): V => {
    if (bend === 0) return [(u - 0.5) * BANK.length, up, -back];
    // Turned about a centre behind the water's edge (land inside) or before it (land outside).
    const a = (u - 0.5) * (Math.PI / 2);
    const r = BEND - bend * back;
    return [Math.sin(a) * r, up, bend * (Math.cos(a) * r - BEND)];
  };
  // Along a bay the land's side is the longer, so it turns the other way round: `u` runs from the
  // left on every piece, and the face is always out of the land.
  const row = ([back, up, wander]: V, run: number, shift: number) =>
    Array.from({ length: columns + 1 }, (_, c) => {
      const u = c / columns;
      const edge = wave(u, 0.13) * 0.38 * wander;
      const lift = up === 0 ? 0 : wave(u, 0.41 + back * 0.05) * 0.07 * Math.min(1, up * 1.6);
      const p = place(u, back + edge + 0.38, up + lift);
      return { p, uv: [(u * BANK.length) / TILE + shift, run / TILE] as const };
    });
  const strip = (profile: readonly V[], shift: number) => {
    let run = 0;
    return profile.map((p, i) => {
      if (i > 0) run += Math.hypot(p[0] - profile[i - 1]![0], p[1] - profile[i - 1]![1]);
      return row(p, run, shift);
    });
  };
  const face = strip(EARTH, 0);
  const top = strip(GRASS, 0.37);
  earth.sheet(face);
  grass.sheet(top);
  // Its two ends, closed in earth, so an end left showing isn't hollow.
  for (const c of [0, columns]) {
    const outline = [...face, ...top].map((r) => r[c]!.p);
    const edge = outline[0]!;
    // Which way is out of this end, so its face is seen from there and not from inside the bank.
    const out = sub(edge, face[0]![c === 0 ? 1 : columns - 1]!.p);
    const across = cross([0, 1, 0], sub(outline.at(-1)!, edge));
    earth.sheet(
      [
        outline.map((p) => ({ p, uv: endUv(p, edge) })),
        outline.map((p) => ({ p: [p[0], 0, p[2]] as V, uv: endUv([p[0], 0, p[2]], edge) })),
      ],
      across[0] * out[0] + across[1] * out[1] + across[2] * out[2] < 0,
    );
  }
  return finish(doc, name, [earth, grass]);
}

// --- The traps ---------------------------------------------------------------------------------

/** Two strands wound round `path`, as a rope is; `points` is how finely the path is drawn. */
function rope(
  surface: Surface,
  path: (t: number) => V,
  points: number,
  turns: number,
  thick = 0.013,
) {
  for (const strand of [0, Math.PI]) {
    const line = Array.from({ length: points + 1 }, (_, i) => {
      const t = i / points;
      const d = norm(sub(path(Math.min(1, t + 0.002)), path(Math.max(0, t - 0.002))));
      const side = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(side, d);
      const a = strand + t * turns * Math.PI * 2;
      return add(path(t), add(mul(side, Math.cos(a) * thick), mul(up, Math.sin(a) * thick)));
    });
    surface.cord(line, thick * 1.1, 4);
  }
}

const HEMP = 'b08d57';
const WOOD = '6f4e2f';

/** A loop of rope laid on the ground, with a slip knot, and its end tied to a peg. */
function ropeSnare(name: string): Document {
  const doc = new Document();
  const hemp = plain(doc, 'rope', HEMP);
  const wood = plain(doc, 'peg', WOOD);
  const [r, y] = [0.42, 0.028];
  const loop = (t: number): V => {
    const a = t * Math.PI * 2 - Math.PI / 2;
    const wide = r * (1 + 0.05 * Math.sin(a * 3 + 1));
    return [Math.cos(a) * wide, y, Math.sin(a) * wide * 0.9 + 0.25];
  };
  rope(hemp, loop, 100, 34);
  const knot = loop(0);
  const peg: V = [0.12, 0.2, -1.15];
  const lead = (t: number): V => {
    const p = add(mul(knot, 1 - t), mul(peg, t));
    const lift = t < 0.75 ? 0 : ((t - 0.75) / 0.25) ** 2 * (peg[1] - y);
    return [p[0] + Math.sin(t * Math.PI * 2) * 0.09 * (1 - t), y + lift, p[2]];
  };
  rope(hemp, lead, 70, 28);
  // The slip knot, and the turns round the peg.
  for (const [k, turn] of [0, 1, 2].entries())
    hemp.cord(
      Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return add(knot, [Math.cos(a) * 0.036, 0.008 + Math.sin(a) * 0.034, (turn - 1) * 0.027]);
      }),
      0.0145,
      5,
      k >= 0,
    );
  for (const k of [0, 1, 2])
    hemp.cord(
      Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return [peg[0] + Math.cos(a) * 0.05, peg[1] + (k - 1) * 0.027, peg[2] + Math.sin(a) * 0.05];
      }),
      0.0145,
      5,
      true,
    );
  const lean = (h: number): V => [peg[0] + (h - 0.2) * 0.12, h, peg[2] - (h - 0.2) * 0.3];
  wood.cord([lean(0), lean(0.1), lean(0.2), lean(0.33)], 0.038, 7);
  wood.cord(
    [lean(0.329), lean(0.345), lean(0.35)].map((p, i) => add(p, [0, i * 0.001, 0])),
    0.03,
    7,
  );
  return finish(doc, name, [hemp, wood]);
}

/** A square net hanging from its corners, sagging in the middle, with a rope at each corner. */
function hangingNet(name: string): Document {
  const doc = new Document();
  const hemp = plain(doc, 'rope', HEMP);
  const [half, lines, steps] = [1.3, 12, 18];
  const chance = chances(23);
  const wobble = Array.from({ length: (lines + 1) * 2 }, () => (chance() - 0.5) * 0.03);
  /** Where the net is at (u, v), each -1 to 1: lowest in the middle, highest at the corners. */
  const net = (u: number, v: number): V => {
    const edge = (u ** 2 + v ** 2) / 2;
    const pull = 1 - 0.12 * (1 - Math.max(Math.abs(u), Math.abs(v)) ** 2);
    return [u * half * pull, 0.01 + 0.62 * edge ** 1.3 + 0.2 * (u * v) ** 2, v * half * pull];
  };
  for (let i = 0; i <= lines; i++) {
    const k = (i / lines) * 2 - 1;
    const outer = i === 0 || i === lines;
    for (const across of [0, 1]) {
      const shift = outer ? 0 : wobble[i + across * (lines + 1)]!;
      const path = Array.from({ length: steps + 1 }, (_, s) => {
        const t = (s / steps) * 2 - 1;
        const bent = k + shift * Math.cos((t * Math.PI) / 2);
        return across ? net(bent, t) : net(t, bent);
      });
      hemp.cord(path, outer ? 0.017 : 0.0095, 4);
    }
  }
  for (const u of [-1, 1])
    for (const v of [-1, 1]) {
      const c = net(u, v);
      hemp.cord([c, add(c, [u * 0.12, 0.28, v * 0.12]), add(c, [u * 0.2, 0.6, v * 0.2])], 0.017, 5);
    }
  return finish(doc, name, [hemp]);
}

/** A pit covered over with sticks and leaves: all that shows is a low, too tidy heap. */
function leafyPit(name: string): Document {
  const doc = new Document();
  const chance = chances(41);
  const earth = plain(doc, 'earth', '3a2a1c');
  const wood = plain(doc, 'sticks', WOOD);
  const leaves = ['7a8f3a', '9a7a34', '8a5a2b', '5d7a34'].map((hex, i) =>
    plain(doc, `leaves ${i + 1}`, hex, true),
  );
  const radius = 1.1;
  const mound = (r: number) => 0.015 + 0.11 * Math.max(0, 1 - (r / radius) ** 2);
  const rings = 5;
  earth.sheet(
    Array.from({ length: rings + 1 }, (_, i) =>
      Array.from({ length: 25 }, (_, s) => {
        const a = (s / 24) * Math.PI * 2;
        const r = (i / rings) * radius * (1 + (i === rings ? 0.05 * Math.sin(a * 5) : 0));
        const y = i === rings ? 0 : mound(r) - 0.012;
        return { p: [Math.cos(a) * r, y, Math.sin(a) * r] as V, uv: [0, 0] as const };
      }),
    ),
  );
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + chance() * 0.4;
    const off = (chance() - 0.5) * 1.1;
    const [along, side]: [V, V] = [
      [Math.cos(a), 0, Math.sin(a)],
      [-Math.sin(a), 0, Math.cos(a)],
    ];
    const reach = Math.sqrt(radius ** 2 - off ** 2) + 0.1 + chance() * 0.15;
    const at = (t: number): V => {
      const p = add(mul(along, t * reach), mul(side, off + Math.sin(t * 2 + i) * 0.03));
      return [p[0], mound(Math.hypot(p[0], p[2])) + 0.018, p[2]];
    };
    wood.cord([-1, -0.6, -0.2, 0.2, 0.6, 1].map(at), 0.014 + chance() * 0.008, 5);
  }
  for (let i = 0; i < 420; i++) {
    const a = chance() * Math.PI * 2;
    const r = Math.sqrt(chance()) * radius * 1.06;
    const turn = chance() * Math.PI * 2;
    const [long, wide] = [0.075 + chance() * 0.05, 0.032 + chance() * 0.018];
    const tilt = (chance() - 0.5) * 0.7;
    const y = mound(r) + 0.012 + chance() * 0.03;
    const d: V = [Math.cos(turn), tilt * 0.6, Math.sin(turn)];
    const s: V = [-Math.sin(turn), 0.25, Math.cos(turn)];
    const c: V = [Math.cos(a) * r, y, Math.sin(a) * r];
    const leaf = leaves[Math.floor(chance() * leaves.length)]!;
    // A leaf folded a little along its middle: foot, two sides, tip.
    const foot = leaf.point(add(c, mul(d, -long)));
    const tip = leaf.point(add(c, mul(d, long)));
    const left = leaf.point(add(c, mul(s, wide)));
    const right = leaf.point(add(c, [-s[0] * wide, s[1] * wide, -s[2] * wide]));
    leaf.indices.push(foot, left, tip, foot, tip, right);
  }
  return finish(doc, name, [earth, wood, ...leaves]);
}

// --- Small props -------------------------------------------------------------------------------

/** A roll of plain white bandage, its end let out along the ground. */
function bandage(name: string): Document {
  const doc = new Document();
  const cloth = plain(doc, 'cloth', 'f1ede2', true);
  const [width, turns, inner, outer] = [0.07, 9, 0.006, 0.03];
  const roll = Array.from({ length: turns * 18 + 1 }, (_, i): [number, number] => {
    const t = i / (turns * 18);
    const a = -Math.PI / 2 - (1 - t) * turns * Math.PI * 2;
    const r = inner + (outer - inner) * t;
    return [Math.cos(a) * r, outer + Math.sin(a) * r];
  });
  const tail = Array.from({ length: 14 }, (_, i): [number, number] => {
    const t = (i + 1) / 14;
    return [t * 0.17, 0.0015 + 0.004 * Math.sin(t * 9) ** 2];
  });
  // Turned a little, so its round end shows from the front.
  const [c, s] = [Math.cos(0.7), Math.sin(0.7)];
  // The end is a strip of its own: its upper side was the roll's inner one.
  for (const [strip, under] of [
    [roll, false],
    [[[0, 0.0005] as [number, number], ...tail], true],
  ] as const)
    cloth.sheet(
      [-0.5, 0.5].map((k) =>
        strip.map(([x, y]) => {
          const z = k * width;
          return { p: [x * c + z * s, y, -x * s + z * c] as V, uv: [0, 0] as const };
        }),
      ),
      under,
    );
  return finish(doc, name, [cloth]);
}

/** A page of sums and handwriting, scribbled over in crayon: marks that look written, no words. */
async function schoolPage(seed: number): Promise<Uint8Array> {
  const chance = chances(seed);
  const [w, h] = [512, 724];
  const n = (x: number) => x.toFixed(1);
  const lines: string[] = [];
  for (let y = 90; y < h - 20; y += 34)
    lines.push(`<path d="M0 ${y}H${w}" stroke="#9cc3e6" stroke-width="2"/>`);
  lines.push(`<path d="M70 0V${h}" stroke="#e8a0a0" stroke-width="2"/>`);
  for (let y = 88; y < h - 60; y += 34) {
    let x = 86;
    const end = w - 40 - chance() * 180;
    while (x < end) {
      // A word: a wavering line of loops.
      const letters = 2 + Math.floor(chance() * 6);
      let d = `M${n(x)} ${n(y - 4)}`;
      for (let i = 0; i < letters; i++) {
        const tall = chance() < 0.25 ? 20 : 11;
        const step = 8 + chance() * 4;
        d += ` q${n(step * 0.2)} ${n(-tall)} ${n(step * 0.6)} ${n(-tall * 0.8)} t${n(step * 0.4)} ${n(tall * 0.8)}`;
        x += step;
      }
      lines.push(`<path d="${d}" stroke="#3b4a6b" stroke-width="2.6"/>`);
      x += 14;
    }
  }
  const scribble = (x: number, y: number, wide: number, high: number, colour: string) => {
    let d = `M${n(x)} ${n(y)}`;
    for (let i = 1; i <= 26; i++) {
      const px = x + (i / 26) * wide + (chance() - 0.5) * 30;
      d += ` L${n(px)} ${n(y + (i % 2 ? -high : high) * (0.6 + chance() * 0.5))}`;
    }
    lines.push(`<path d="${d}" stroke="${colour}" stroke-width="8" opacity="0.85"/>`);
  };
  scribble(60, 250, 380, 95, '#c8323c');
  scribble(110, 480, 300, 80, '#7a3fa0');
  scribble(40, 610, 220, 45, '#c8323c');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fbf8ee"/>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${lines.join('')}</g></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}

/** Two sheets of a child's schoolwork, scribbled over, one lying askew on the other. */
async function schoolwork(name: string): Promise<Document> {
  const doc = new Document();
  // Drawn together, added in order: whichever finished first would change the file's bytes.
  const drawn = await Promise.all([7, 19].map(schoolPage));
  const pages = drawn.map((page, i) => pictured(doc, `page ${i + 1}`, page, true));
  for (const [i, page] of pages.entries()) {
    const [w, h] = [0.21, 0.297];
    const turn = i === 0 ? 0.35 : -0.18;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    page.sheet(
      Array.from({ length: 9 }, (_, r) =>
        Array.from({ length: 7 }, (_, k) => {
          const [u, v] = [k / 6, r / 8];
          const [x, z] = [(u - 0.5) * w + (i ? 0.03 : -0.03), (v - 0.5) * h + (i ? 0.02 : -0.02)];
          // The upper sheet's near corners curl up, as handled paper's do.
          const curl = i ? 0.03 * Math.abs((u - 0.5) * 2) ** 3 * v : 0;
          return {
            p: [x * c + z * s, 0.001 + i * 0.006 + curl, -x * s + z * c] as V,
            uv: [u, v] as const,
          };
        }),
      ),
      true,
    );
  }
  return finish(doc, name, pages);
}

// --- The lamps ---------------------------------------------------------------------------------

/**
 * A shape turned on a lathe: `profile` is its outline, each point how far out and how far along
 * `along` from `base`. Each stretch of the outline has points of its own, so its edges stay sharp.
 */
function turned(
  surface: Surface,
  base: V,
  along: V,
  profile: readonly (readonly [number, number])[],
  sides = 20,
): void {
  const d = norm(along);
  const side = norm(cross(d, Math.abs(d[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]));
  const up = cross(d, side);
  const ring = ([out, far]: readonly [number, number]) =>
    Array.from({ length: sides + 1 }, (_, i) => {
      const a = ((i % sides) / sides) * Math.PI * 2;
      const round = add(mul(side, Math.cos(a) * out), mul(up, Math.sin(a) * out));
      return { p: add(add(base, mul(d, far)), round), uv: [0, 0] as const };
    });
  for (let i = 0; i + 1 < profile.length; i++)
    surface.sheet([ring(profile[i]!), ring(profile[i + 1]!)]);
}

/** A table lamp, its shade lit. */
function lamplight(name: string): Document {
  const doc = new Document();
  const brass = plain(doc, 'brass', 'b5893c');
  const shade = plain(doc, 'shade', 'ffdf9e', true);
  const bulb = plain(doc, 'bulb', 'fff6d8');
  turned(
    brass,
    [0, 0, 0],
    [0, 1, 0],
    [
      [0, 0],
      [0.09, 0],
      [0.09, 0.015],
      [0.03, 0.035],
      [0.014, 0.06],
      [0.03, 0.11],
      [0.034, 0.15],
      [0.012, 0.2],
      [0.012, 0.27],
      [0, 0.27],
    ],
  );
  turned(
    shade,
    [0, 0.23, 0],
    [0, 1, 0],
    [
      [0.15, 0],
      [0.085, 0.17],
    ],
  );
  turned(
    bulb,
    [0, 0.27, 0],
    [0, 1, 0],
    [
      [0.012, 0],
      [0.032, 0.04],
      [0.026, 0.07],
      [0, 0.085],
    ],
  );
  return finish(doc, name, [brass, shade, bulb]);
}

/** A small camp fire: five logs leaning together, with flames between them. */
function firelight(name: string): Document {
  const doc = new Document();
  const bark = plain(doc, 'bark', WOOD);
  const cut = plain(doc, 'cut wood', 'c79a63');
  const [edge, mid, core] = ['f0641e', 'ff9a2b', 'ffd45c'].map((hex, i) =>
    plain(doc, `flame ${i + 1}`, hex),
  ) as [Surface, Surface, Surface];
  const [long, thick] = [0.52, 0.045];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    // Each leans in from its foot, on the ground, past the middle.
    const foot: V = [Math.cos(a) * 0.3, thick, Math.sin(a) * 0.3];
    const d = norm([-Math.cos(a) * 0.9, 0.5, -Math.sin(a) * 0.9]);
    turned(
      bark,
      foot,
      d,
      [
        [thick, 0],
        [thick * 0.85, long],
      ],
      9,
    );
    const ends: readonly (readonly [V, V, number])[] = [
      [foot, mul(d, -1), thick],
      [add(foot, mul(d, long)), d, thick * 0.85],
    ];
    for (const [at, way, r] of ends)
      turned(
        cut,
        at,
        way,
        [
          [r, 0],
          [0, 0],
        ],
        9,
      );
  }
  /** A flame's outline: round at its foot, swelling, then drawn to a tip. */
  const flame = (tall: number, wide: number) =>
    [0, 0.12, 0.28, 0.45, 0.62, 0.8, 1].map(
      (t) => [wide * Math.sin(Math.PI * t ** 0.6) ** 0.9 || 0, tall * t] as const,
    );
  turned(edge, [0, 0.08, 0], [0.04, 1, 0], flame(0.62, 0.15), 12);
  for (const [x, z, tall] of [
    [0.13, 0.05, 0.4],
    [-0.12, 0.08, 0.46],
    [0.02, -0.13, 0.42],
  ] as const)
    turned(mid, [x, 0.08, z], [x * 0.6, 1, z * 0.6], flame(tall, 0.09), 12);
  // In front of the others, so each colour shows in its picture.
  turned(mid, [0.02, 0.1, 0.1], [0, 1, 0.06], flame(0.4, 0.1), 12);
  turned(core, [0.01, 0.1, 0.17], [0, 1, 0.03], flame(0.24, 0.06), 12);
  return finish(doc, name, [bark, cut, edge, mid, core]);
}

/** A theatre spotlight on a stand, shining along +Z as its light does. */
function spotlight(name: string): Document {
  const doc = new Document();
  const black = plain(doc, 'black metal', '34383f', true);
  const lens = plain(doc, 'lens', 'fff4c8');
  const middle: V = [0, 0.62, 0];
  const forward: V = [0, 0, 1];
  turned(black, add(middle, [0, 0, -0.17]), forward, [
    [0, 0],
    [0.07, 0.01],
    [0.1, 0.05],
    [0.1, 0.3],
    [0.12, 0.3],
    [0.12, 0.37],
  ]);
  turned(lens, add(middle, [0, 0, 0.14]), forward, [
    [0.115, 0],
    [0.08, 0.03],
    [0, 0.045],
  ]);
  // The fork it hangs in, its pole, and three feet.
  const fork = Array.from({ length: 13 }, (_, i): V => {
    const a = Math.PI + (i / 12) * Math.PI;
    return [Math.cos(a) * 0.14, 0.62 + Math.sin(a) * 0.17, 0];
  });
  black.cord(fork, 0.012, 6);
  black.cord(
    [
      [0, 0.45, 0],
      [0, 0.14, 0],
    ],
    0.016,
    8,
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    black.cord(
      [
        [0, 0.2, 0],
        [Math.cos(a) * 0.2, 0.012, Math.sin(a) * 0.2],
      ],
      0.012,
      6,
    );
  }
  return finish(doc, name, [black, lens]);
}

/** One of the models above, with the pictures its `fetch` brings. */
export async function makeScenery(
  made: Scenery,
  name: string,
  pictures: Pictures = {},
): Promise<Document> {
  for (const key of SCENERY_PICTURES[made] ?? [])
    if (!pictures[key]) throw new Error(`${name}: ${made} needs a picture of ${key}.`);
  switch (made) {
    case 'river-bank':
      return riverBank(name, pictures, 0);
    case 'river-bank-bend-in':
      return riverBank(name, pictures, -1);
    case 'river-bank-bend-out':
      return riverBank(name, pictures, 1);
    case 'rope-snare':
      return ropeSnare(name);
    case 'hanging-net':
      return hangingNet(name);
    case 'leafy-pit':
      return leafyPit(name);
    case 'bandage':
      return bandage(name);
    case 'schoolwork':
      return schoolwork(name);
    case 'lamplight':
      return lamplight(name);
    case 'firelight':
      return firelight(name);
    case 'spotlight':
      return spotlight(name);
  }
}
