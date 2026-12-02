/**
 * Where each face of a surface lands in a projector's picture, so a MapMap project can start
 * with every face already in place: the source side of a layer is the face's rectangle in the
 * texture layout, and the screen side is the face's corners as the virtual projector sees them
 * (23.4). Babylon.js's conventions, as in spike 23.1: left-handed, y up, vertical field of view.
 * Pure functions, unit-tested.
 */
export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];

export interface Projector {
  position: V3;
  target: V3;
  /** Vertical field of view, in radians. */
  fov: number;
  /** The projector's picture, in pixels (MapMap's output screen). */
  width: number;
  height: number;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalise = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A point in the projector's picture, in pixels from its top left, or null if behind it. */
export function project(p: Projector, point: V3): V2 | null {
  const forward = normalise(sub(p.target, p.position));
  const right = normalise(cross([0, 1, 0], forward));
  const up = cross(forward, right);
  const d = sub(point, p.position);
  const z = dot(d, forward);
  if (z <= 0) return null;
  const t = Math.tan(p.fov / 2);
  const x = dot(d, right) / (z * t * (p.width / p.height));
  const y = dot(d, up) / (z * t);
  return [((x + 1) / 2) * p.width, ((1 - y) / 2) * p.height];
}

/** Does the face turn towards the projector? (Its corners go anticlockwise from the front.) */
export function facesProjector(p: Projector, corners: readonly V3[]): boolean {
  const n = cross(sub(corners[3]!, corners[0]!), sub(corners[1]!, corners[0]!));
  return dot(n, sub(p.position, corners[0]!)) > 1e-9;
}

/**
 * A face's corners in the texture picture, in pixels from its top left: corner k of a face is
 * (u0, v0), (u1, v0), (u1, v1), (u0, v1) of its rectangle (23.1's meshArrays), and the picture's
 * top row is v = 1.
 */
export function texturePixels(rect: readonly number[], size: number): V2[] {
  const [u0, v0, u1, v1] = rect as [number, number, number, number];
  return [
    [u0 * size, (1 - v0) * size],
    [u1 * size, (1 - v0) * size],
    [u1 * size, (1 - v1) * size],
    [u0 * size, (1 - v1) * size],
  ];
}
