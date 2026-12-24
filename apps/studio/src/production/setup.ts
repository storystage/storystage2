/**
 * A scene's set-up, as the Production stage edits it (`07-ux.md` section 7.2): an object's place
 * in metres, its turn in turns (Alice's unit, spec 02 section 1) and its size. Pure functions from
 * one production to the next, for `studio.commit`; the program isn't touched.
 */
import type { Production, SceneId } from '@storystage/production';
import type { LightKind, Quat, Transform, Vec3 } from '@storystage/story-api';
import { withSetup } from '@storystage/staging';

// Setting the stage needs these too, so they live with that (`@storystage/staging`).
export {
  BACKDROP_PARTS,
  backdropPartOf,
  withBackdrop,
  withCamera,
  type BackdropPart,
} from '@storystage/staging';

/** How far round an object faces, about the vertical: 0 to just under 1 turn. */
export function turnOf(rotation: Quat): number {
  const turns = (2 * Math.atan2(rotation.y, rotation.w)) / (2 * Math.PI);
  const wrapped = ((turns % 1) + 1) % 1;
  // Round away floating-point dust, so a quarter turn reads 0.25.
  return Math.round(wrapped * 1e6) / 1e6;
}

/** A rotation of `turns` about the vertical. */
export function rotationOf(turns: number): Quat {
  const half = turns * Math.PI;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

/** One turn and then another: `a` after `b`. */
const after = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

/**
 * A rotation turned to `turns` about the vertical, keeping any tilt it has (a spotlight's, or one
 * from an Alice world), as the stage's ring does.
 */
const turnedTo = (rotation: Quat, turns: number): Quat =>
  rotation.x === 0 && rotation.z === 0
    ? rotationOf(turns)
    : after(rotationOf(turns - turnOf(rotation)), rotation);

/** How far down a spotlight points, in degrees: -90 straight up, 0 level, 90 straight down. */
export function tiltOf(rotation: Quat): number {
  const down = -rotate(rotation, { x: 0, y: 0, z: 1 }).y;
  const degrees = (Math.asin(Math.min(1, Math.max(-1, down))) * 180) / Math.PI;
  // Asin loses digits near straight up and down, so a thousandth of a degree is as fine as it goes.
  return Math.round(degrees * 1e3) / 1e3 + 0;
}

/** The way a spotlight points: a turn about the vertical, and then the tilt (spec 21 section 5). */
export const aimedAt = (turns: number, tilt: number): Quat => {
  const half = (tilt * Math.PI) / 360;
  return after(rotationOf(turns), { x: Math.sin(half), y: 0, z: 0, w: Math.cos(half) });
};

/** An object's size: its scale, which the Production stage keeps the same on every side. */
export const sizeOf = (t: Transform): number => Math.round(t.scale.x * 1e6) / 1e6;

export type SetupField = 'x' | 'y' | 'z' | 'turn' | 'tilt' | 'size';

/** The limits a field keeps to, so a typed value can't throw an object out of the world. */
export const FIELD_LIMITS: Record<SetupField, { min: number; max: number; step: number }> = {
  x: { min: -100, max: 100, step: 0.1 },
  y: { min: -10, max: 50, step: 0.1 },
  z: { min: -100, max: 100, step: 0.1 },
  turn: { min: 0, max: 1, step: 0.125 },
  // Degrees down: a spotlight only.
  tilt: { min: -90, max: 90, step: 1 },
  size: { min: 0.1, max: 10, step: 0.1 },
};

/**
 * A field's limits for a transform: `FIELD_LIMITS`, widened to take in the value it has. A marker
 * added where the view is can be further off than the boxes go (Zoom out stands back from a big
 * thing, S3's #1068); it stays there, and a step goes on from it, but a typed value keeps within.
 */
export function limitsOf(t: Transform, field: SetupField): { min: number; max: number } {
  const { min, max } = FIELD_LIMITS[field];
  const now = fieldOf(t, field);
  return { min: Math.min(min, now), max: Math.max(max, now) };
}

/** A transform with one field set, kept within its limits (`limitsOf`). */
export function withField(t: Transform, field: SetupField, value: number): Transform {
  const { min, max } = limitsOf(t, field);
  const v = Math.min(max, Math.max(min, value));
  switch (field) {
    case 'x':
    case 'y':
    case 'z':
      return { ...t, position: { ...t.position, [field]: v } };
    case 'turn':
      return { ...t, rotation: turnedTo(t.rotation, v === 1 ? 0 : v) };
    case 'tilt':
      return { ...t, rotation: aimedAt(turnOf(t.rotation), v) };
    case 'size':
      return { ...t, scale: { x: v, y: v, z: v } };
  }
}

/** The value a field shows for a transform. */
export function fieldOf(t: Transform, field: SetupField): number {
  switch (field) {
    case 'x':
    case 'y':
    case 'z':
      return Math.round(t.position[field] * 1000) / 1000;
    case 'turn':
      return turnOf(t.rotation);
    case 'tilt':
      return tiltOf(t.rotation);
    case 'size':
      return sizeOf(t);
  }
}

/** The production with one object of `scene` given `transform`. Unchanged if it isn't there. */
export function withObjectTransform(
  p: Production,
  scene: SceneId,
  object: string,
  transform: Transform,
): Production {
  return {
    ...p,
    scenes: p.scenes.map((s) =>
      s.id !== scene
        ? s
        : {
            ...s,
            setup: {
              ...s.setup,
              objects: s.setup.objects.map((o) => (o.id === object ? { ...o, transform } : o)),
            },
          },
    ),
  };
}

/**
 * The production with `scene`'s shadows on or off (spec 21 section 3). On leaves the field out,
 * so a scene turned on again is the same as one never changed.
 */
export function withShadows(p: Production, scene: SceneId, on: boolean): Production {
  return withSetup(p, scene, ({ shadows: _shadows, ...setup }) =>
    on ? setup : { ...setup, shadows: false },
  );
}

/** A vector turned by a rotation. */
function rotate(q: Quat, v: { x: number; y: number; z: number }) {
  // v' = q v q*, written out.
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y;
  const iy = w * v.y + z * v.x - x * v.z;
  const iz = w * v.z + x * v.y - y * v.x;
  const iw = -x * v.x - y * v.y - z * v.z;
  return {
    x: ix * w + iw * -x + iy * -z - iz * -y,
    y: iy * w + iw * -y + iz * -x - ix * -z,
    z: iz * w + iw * -z + ix * -y - iy * -x,
  };
}

/**
 * Which way an arrow key goes along the ground as a camera sees it, as (x, z): Up away from the
 * camera, Right to its right. Null for any other key.
 */
function groundWay(key: string, camera: Transform): [number, number] | null {
  // The camera looks along its +Z (spec 08 section 9.2); its right on the ground is (-fz, fx).
  const ahead = rotate(camera.rotation, { x: 0, y: 0, z: 1 });
  const flat = Math.hypot(ahead.x, ahead.z) || 1;
  const fx = ahead.x / flat;
  const fz = ahead.z / flat;
  const ground: Record<string, [number, number]> = {
    ArrowUp: [fx, fz],
    ArrowDown: [-fx, -fz],
    ArrowRight: [-fz, fx],
    ArrowLeft: [fz, -fx],
  };
  return ground[key] ?? null;
}

/**
 * Where a key moves a hand or foot in Pose (0073; S3's `handlePlace` and `posedReaching`), or
 * `null` for a key that does nothing: the arrow keys along the ground as the view sees it, and
 * Page Up and Page Down up and down, 10 cm, or 1 m with Shift, as a picked-up object moves.
 */
export function nudgePlace(at: Vec3, key: string, shift: boolean, view: Transform): Vec3 | null {
  const step = shift ? NUDGE.large : NUDGE.small;
  const along = groundWay(key, view);
  if (along)
    return {
      x: toMillimetre(at.x + along[0] * step),
      y: at.y,
      z: toMillimetre(at.z + along[1] * step),
    };
  if (key === 'PageUp' || key === 'PageDown')
    return { ...at, y: toMillimetre(at.y + (key === 'PageUp' ? step : -step)) };
  return null;
}

/** How far one key moves a picked-up object, in metres: 10 cm, or 1 m with Shift. */
export const NUDGE = { small: 0.1, large: 1 } as const;

/** One key's change to a picked-up object, and what kind of change it was, for its step's name. */
export interface Nudge {
  readonly kind: 'move' | 'turn' | 'size';
  readonly transform: Transform;
}

const toMillimetre = (n: number) => Math.round(n * 1000) / 1000;

/**
 * What a key does to an object picked up in Objects in this scene (`07-ux.md` section 7.2), or
 * `null` for a key that does nothing. The arrow keys move it along the ground as the scene's camera
 * sees it (Up away from the camera, Right to its right), Page Up and Page Down raise and lower it,
 * [ and ] turn it an eighth (keeping any tilt), and + and − resize it by 10%, each within the
 * fields' limits.
 */
export function nudgeObject(
  t: Transform,
  key: string,
  shift: boolean,
  camera: Transform,
): Nudge | null {
  const step = shift ? NUDGE.large : NUDGE.small;
  const along = groundWay(key, camera);
  if (along) {
    const x = withField(t, 'x', toMillimetre(t.position.x + along[0] * step));
    return {
      kind: 'move',
      transform: withField(x, 'z', toMillimetre(t.position.z + along[1] * step)),
    };
  }
  if (key === 'PageUp' || key === 'PageDown') {
    const by = key === 'PageUp' ? step : -step;
    return { kind: 'move', transform: withField(t, 'y', toMillimetre(t.position.y + by)) };
  }
  if (key === '[' || key === ']') {
    const turns = turnOf(t.rotation) + (key === ']' ? 0.125 : -0.125);
    const wrapped = Math.round((((turns % 1) + 1) % 1) * 1e6) / 1e6;
    return { kind: 'turn', transform: withField(t, 'turn', wrapped) };
  }
  if (key === '+' || key === '=' || key === '-' || key === '_') {
    const grow = key === '+' || key === '=' ? 1.1 : 1 / 1.1;
    return { kind: 'size', transform: withField(t, 'size', toMillimetre(sizeOf(t) * grow)) };
  }
  return null;
}

/** How far in front of the camera a new object lands, in metres. */
export const ADD_DISTANCE = 4;

/**
 * Where a new object goes when it's added from Backstage by Enter (07-ux section 7.2): on the
 * ground in front of the scene's camera, facing it. The `nth` new one is set a little to the side,
 * alternately left and right, so several added in a row don't stand inside each other.
 */
export function inFrontOfCamera(camera: Transform, nth = 0): Transform {
  // The camera looks along its +Z (spec 08 section 9.2); on the ground, only its heading counts.
  const ahead = rotate(camera.rotation, { x: 0, y: 0, z: 1 });
  const flat = Math.hypot(ahead.x, ahead.z) || 1;
  const fx = ahead.x / flat;
  const fz = ahead.z / flat;
  // Its right on the ground, for the step to the side.
  const side = nth === 0 ? 0 : Math.ceil(nth / 2) * (nth % 2 === 1 ? 1 : -1) * 1.2;
  const x = camera.position.x + fx * ADD_DISTANCE - fz * side;
  const z = camera.position.z + fz * ADD_DISTANCE + fx * side;
  return facingCamera(camera, { x, y: 0, z });
}

/**
 * Where a model dropped from Backstage goes: the point of the ground under the pointer (the
 * stage's `pick`), facing the camera, at its own size.
 */
export function facingCamera(camera: Transform, at: Vec3): Transform {
  const round = (n: number) => Math.round(n * 1000) / 1000;
  // Facing the camera: the model's +Z turned towards it.
  const towards = Math.atan2(camera.position.x - at.x, camera.position.z - at.z);
  return {
    position: { x: round(at.x), y: round(at.y), z: round(at.z) },
    rotation: { x: 0, y: Math.sin(towards / 2), z: 0, w: Math.cos(towards / 2) },
    scale: { x: 1, y: 1, z: 1 },
  };
}

/** How far up a new light goes, in metres, and how far down a new spotlight points, in degrees. */
export const LIGHT_UP = 2;
export const SPOT_TILT = 45;

/**
 * Where a new light goes, from where a model would (spec 21 section 5): 2 m up. A spotlight points
 * down and away from the camera, so it lights the side the audience sees.
 */
export function asNewLight(t: Transform, kind: LightKind): Transform {
  const position = { ...t.position, y: t.position.y + LIGHT_UP };
  if (kind === 'point') return { ...t, position };
  return { ...t, position, rotation: aimedAt(turnOf(t.rotation) + 0.5, SPOT_TILT) };
}

/** The production with one of the scene's markers moved. */
export function withMarker(
  p: Production,
  scene: SceneId,
  id: string,
  transform: Transform,
): Production {
  return withSetup(p, scene, (setup) => ({
    ...setup,
    markers: setup.markers.map((m) => (m.id === id ? { ...m, transform } : m)),
  }));
}

/**
 * The production with a marker added where the view is (`07-ux.md` section 7.2, Add a marker):
 * a camera marker, as it keeps the view's turn too. Named `marker1`, `marker2`, … as the first
 * free.
 */
export function addMarker(
  p: Production,
  scene: SceneId,
  transform: Transform,
): { production: Production; id: string } {
  const taken = new Set(p.scenes.find((s) => s.id === scene)?.setup.markers.map((m) => m.id));
  let n = 1;
  while (taken.has(`marker${n}`)) n++;
  const id = `marker${n}`;
  return {
    production: withSetup(p, scene, (setup) => ({
      ...setup,
      markers: [...setup.markers, { id, transform }],
    })),
    id,
  };
}

/** The production without one of the scene's markers. */
export const removeMarker = (p: Production, scene: SceneId, id: string): Production =>
  withSetup(p, scene, (setup) => ({
    ...setup,
    markers: setup.markers.filter((m) => m.id !== id),
  }));

/**
 * What a handle drag did, for its undo step's name: a move along the ground or up and down, a
 * turn, or a resize. The handles do one at a time; a move wins if more than one changed.
 */
export function dragKind(before: Transform, after: Transform): 'move' | 'turn' | 'size' {
  const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const moved = (['x', 'y', 'z'] as const).some(
    (k) => !close(before.position[k], after.position[k]),
  );
  if (moved) return 'move';
  if (!close(before.scale.x, after.scale.x)) return 'size';
  return 'turn';
}
