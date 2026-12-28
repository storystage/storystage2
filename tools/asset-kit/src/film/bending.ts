/**
 * Which of a joint's own words bend it which way. A joint's blocks turn it in its own axes, and
 * every maker's skeleton has its own: "turn forward" on an arm may swing it back, or only twist it.
 * Read from the model's file as the kit is built, so `s.pose` and `s.arms` bend everyone the same
 * way. The stage changed this for models that face away (issue 1441), so a kit built before that
 * bends their joints the wrong way.
 */
import {
  isTurnedRound,
  jointsOf,
  mapSkeleton,
  skeletonOf,
  vrmBoneTable,
} from '@storystage/backstage';
import type { StoryClass } from '@storystage/story-api';
import { PLAIN, type Words } from './catalogue.ts';

type V = readonly [number, number, number];
type Q = readonly [number, number, number, number];

const mul = (a: Q, b: Q): Q => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rotate = (q: Q, p: V): V => {
  const u: V = [q[0], q[1], q[2]];
  const t = cross(u, p).map((n) => 2 * n) as unknown as V;
  const c = cross(u, t);
  return [p[0] + q[3] * t[0] + c[0], p[1] + q[3] * t[1] + c[1], p[2] + q[3] * t[2] + c[2]];
};
/** The shortest turn that takes `from` to straight down. */
const toDown = (from: V): Q => {
  const n = Math.hypot(...from);
  if (n < 1e-6) return [0, 0, 0, 1];
  const a = from.map((x) => x / n) as unknown as V;
  const down: V = [0, -1, 0];
  const w = 1 + dot(a, down);
  if (w < 1e-6) return [0, 0, 1, 0];
  const c = cross(a, down);
  const m = Math.hypot(...c, w);
  return [c[0] / m, c[1] / m, c[2] / m, w / m];
};

interface GltfNode {
  readonly name?: string;
  readonly children?: readonly number[];
  readonly translation?: V;
  readonly rotation?: Q;
  readonly scale?: V;
}

/** Each node's place and turn, as the model faces the front. */
function placesOf(nodes: readonly GltfNode[], facesAway: boolean) {
  const above = new Map(nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i] as const)));
  type Place = { at: V; turn: Q; size: V };
  const out = new Map<number, Place>();
  const place = (i: number): Place => {
    const known = out.get(i);
    if (known) return known;
    const { translation: t = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } = nodes[i]!;
    const p: Place = above.has(i)
      ? place(above.get(i)!)
      : { at: [0, 0, 0], turn: facesAway ? [0, 1, 0, 0] : [0, 0, 0, 1], size: [1, 1, 1] };
    const d = rotate(p.turn, [t[0] * p.size[0], t[1] * p.size[1], t[2] * p.size[2]]);
    const here: Place = {
      at: [p.at[0] + d[0], p.at[1] + d[1], p.at[2] + d[2]],
      turn: mul(p.turn, rotation),
      size: [p.size[0] * scale[0], p.size[1] * scale[1], p.size[2] * scale[2]],
    };
    out.set(i, here);
    return here;
  };
  nodes.forEach((_, i) => place(i));
  return out;
}

/** Each limb's bone, and the joint it points at. The stage stands people with theirs hanging. */
const HANGING: Readonly<Record<string, string>> = Object.fromEntries(
  ['left', 'right'].flatMap((s) => [
    [`${s}UpperArm`, `${s}LowerArm`],
    [`${s}LowerArm`, `${s}Hand`],
    [`${s}UpperLeg`, `${s}LowerLeg`],
    [`${s}LowerLeg`, `${s}Foot`],
  ]),
);

/** Forward turns about a model's +X, a tilt to its right about +Z, and a turn left about +Y. */
const WANTED: readonly V[] = [
  [1, 0, 0],
  [0, 0, 1],
  [0, 1, 0],
];
const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
] as const;

/** The words for a joint whose own axes are turned by `q` as its owner stands. */
export function wordsFor(q: Q): Words {
  const axes: readonly V[] = [rotate(q, [1, 0, 0]), rotate(q, [0, 1, 0]), rotate(q, [0, 0, 1])];
  const near = (way: number, axis: number) => dot(WANTED[way]!, axes[axis]!);
  let best: Words = PLAIN;
  let most = -Infinity;
  for (const order of ORDERS) {
    const score = order.reduce<number>((sum, axis, way) => sum + near(way, axis) ** 2, 0);
    if (score <= most + 1e-9) continue;
    most = score;
    best = order.map((axis, way) => (near(way, axis) < 0 ? -1 : 1) * (axis + 1)) as never;
  }
  return best;
}

/** The joints whose words aren't the plain ones, from a model's file. */
export function bendingOf(
  gltf: unknown,
  cls: StoryClass,
  listed: readonly string[] | 'prop-only',
  id = 'This model',
): Record<string, Words> {
  const { nodes = [], extensions } = gltf as {
    nodes?: readonly GltfNode[];
    extensions?: { VRM?: unknown };
  };
  const skeleton = skeletonOf(cls);
  if (listed === 'prop-only' || !skeleton) return {};
  // Which node is which joint, as the stage finds them (`jointNodes`): by the avatar's own table,
  // then by the names its maker gave, then by those names with the table's put in.
  const { bones } = vrmBoneTable(gltf);
  const nodeOf = new Map<string, number>();
  const used = new Set<number>();
  const take = (joint: string, node: number | undefined) => {
    if (node === undefined || nodeOf.has(joint) || used.has(node)) return;
    nodeOf.set(joint, node);
    used.add(node);
  };
  const ids = new Set<string>(jointsOf(skeleton).map((d) => d.id));
  for (const [node, bone] of bones) if (ids.has(bone)) take(bone, node);
  const byName = new Map(nodes.flatMap((n, i) => (n.name ? [[n.name, i] as const] : [])));
  const renamed = new Map([...byName].map(([name, i]) => [bones.get(i) ?? name, i] as const));
  for (const [joint, bone] of Object.entries(mapSkeleton([...byName.keys()], skeleton).bones))
    take(joint, byName.get(bone));
  if (bones.size > 0)
    for (const [joint, bone] of Object.entries(mapSkeleton([...renamed.keys()], skeleton).bones))
      if (listed.includes(joint)) take(joint, renamed.get(bone));
  for (const joint of listed) take(joint, byName.get(joint));

  const places = placesOf(nodes, extensions?.VRM !== undefined);
  const down = new Map<string, Q>();
  if (skeleton === 'biped')
    for (const [joint, end] of Object.entries(HANGING)) {
      const [a, b] = [nodeOf.get(joint), nodeOf.get(end)];
      if (a === undefined || b === undefined) continue;
      const [p, q] = [places.get(a)!.at, places.get(b)!.at];
      down.set(joint, toDown([q[0] - p[0], q[1] - p[1], q[2] - p[2]]));
    }
  // A hand, a finger or a foot goes with the bone it hangs from.
  const hung = (joint: string): Q | undefined => {
    const side = /^(left|right)/.exec(joint)?.[1];
    if (!side || skeleton !== 'biped') return undefined;
    if (down.has(joint)) return down.get(joint);
    if (/Hand|Thumb|Index|Middle|Ring|Little/.test(joint)) return down.get(`${side}LowerArm`);
    return /Foot|Toe/.test(joint) ? down.get(`${side}LowerLeg`) : undefined;
  };
  const out: Record<string, Words> = {};
  for (const joint of listed) {
    const node = nodeOf.get(joint);
    if (node === undefined) throw new Error(`${id} has no ${joint} in its file.`);
    // The stage turns the axes of a model that faces away back again, half a turn about Y.
    const own = places.get(node)!.turn;
    const turn = isTurnedRound(gltf) ? mul(own, [0, 1, 0, 0]) : own;
    const h = hung(joint);
    const words = wordsFor(h ? mul(h, turn) : turn);
    if (words.some((w, i) => w !== PLAIN[i])) out[joint] = words;
  }
  return out;
}
