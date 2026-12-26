/**
 * Where everything in a frame is: the camera worked out from the shot, and the storyboard's drawing
 * worked out from the camera, with the sums the automatic check uses (`@storystage/check`). So a
 * storyboard made here matches the film made from it.
 */
import { ASPECT, facing, figureOnPicture, inCamera, project } from '@storystage/check';
import type { PlacedSketch } from '@storystage/production';
import { SCALE, SKETCH_LIMIT, backdropSketchFor } from '@storystage/sketches';
import { ROOM } from '@storystage/stage';
import { DEFAULT_LENS, STANDARD_HEIGHT } from '@storystage/staging';
import type { Quat, Transform, Vec3 } from '@storystage/story-api';
import {
  LIVING,
  objectName,
  type FramePlan,
  type Place,
  type PlannedFrame,
  type PlannedScene,
  type Thing,
} from './plan.ts';

const RAD = Math.PI / 180;
const TAN_V = Math.tan(DEFAULT_LENS * Math.PI);
const round = (n: number, to = 1e4) => Math.round(n * to) / to + 0;

const about = (axis: 'x' | 'y', degrees: number): Quat => {
  const a = (degrees * RAD) / 2;
  return {
    x: axis === 'x' ? Math.sin(a) : 0,
    y: axis === 'y' ? Math.sin(a) : 0,
    z: 0,
    w: Math.cos(a),
  };
};
const times = (a: Quat, b: Quat): Quat => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});

/** The floor's metres as the stage's: its +x is the picture's left, seen from the front. */
export const point = (across: number, back: number, up = 0): Vec3 => ({
  x: round(-across),
  y: round(up),
  z: round(back),
});
export const rotationOf = (turn: number, lean = 0): Quat =>
  lean ? times(about('y', turn + 180), about('x', lean)) : about('y', turn + 180);
/** A thing's place on the stage. */
export const transformOf = (thing: Thing, p: Place): Transform => ({
  position: point(p.across, p.back, p.up),
  rotation: rotationOf(p.turn, p.lean),
  scale: { x: round(thing.scale, 1e5), y: round(thing.scale, 1e5), z: round(thing.scale, 1e5) },
});

/** A camera at `from`, looking at `to`. */
export function looking(from: Vec3, to: Vec3): Transform {
  const [x, y, z] = [to.x - from.x, to.y - from.y, to.z - from.z];
  const flat = Math.hypot(x, z);
  return {
    position: { x: round(from.x), y: round(from.y), z: round(from.z) },
    rotation: times(about('y', Math.atan2(x, z) / RAD), about('x', -Math.atan2(y, flat) / RAD)),
    scale: { x: 1, y: 1, z: 1 },
  };
}

/** How tall somebody is as they're posed: sitting takes off about a quarter. */
const POSED: Readonly<Record<string, number>> = { walk: 0.98, point: 1, sit: 0.77 };
export const tall = (t: Thing, p: Place): number => t.height * (p.pose ? (POSED[p.pose] ?? 1) : 1);

/** Where the head starts, as a share of the height. */
export const headOf = (t: Thing): number => t.item.head ?? 0.85;

/** How each shot sees its subjects, before the plan's own camera changes it. */
export function cameraOf(
  frame: FramePlan,
  places: ReadonlyMap<string, Place>,
  scene: PlannedScene,
): Transform {
  const c = frame.camera ?? {};
  const on = frame.on.flatMap((n) => {
    const name = objectName(n);
    const [thing, place] = [scene.things.get(name), places.get(name)];
    return thing && place ? [{ thing, place, h: tall(thing, place) }] : [];
  });
  const first = on[0];
  const [a, b] = on;
  if (frame.shot === 'overTheShoulder' && a && b && !c.width && !c.aim) {
    // Behind the first one's shoulder, looking at the second one's face.
    const [dx, dz] = [b.place.across - a.place.across, b.place.back - a.place.back];
    const d = Math.hypot(dx, dz) || 1;
    const [ux, uz] = [dx / d, dz / d];
    const away = 0.75 * a.h;
    const side = 0.32 * a.h * ((c.round ?? 1) < 0 ? -1 : 1);
    return looking(
      point(
        a.place.across - ux * away + uz * side,
        a.place.back - uz * away - ux * side,
        a.place.up + a.h * 1.02 + Math.sin((c.above ?? 0) * RAD) * away,
      ),
      point(b.place.across, b.place.back, b.place.up + b.h * (0.6 * headOf(b.thing) + 0.4)),
    );
  }
  const tallest = Math.max(...on.map((s) => s.place.up + s.h), 0.1);
  const lowest = Math.min(...on.map((s) => s.place.up), tallest);
  const mean = (pick: (s: (typeof on)[number]) => number) =>
    on.reduce((n, s) => n + pick(s), 0) / Math.max(1, on.length);
  // The subjects' spread as the camera sees it, from the side it's on.
  const turn = (c.round ?? 0) * RAD;
  const sideways = on.map((s) => ({
    at: s.place.across * Math.cos(turn) + s.place.back * Math.sin(turn),
    half: Math.max(s.thing.item.size.width * s.thing.scale, 0.25) / 2,
  }));
  const spread =
    Math.max(...sideways.map((s) => s.at + s.half), 0) -
    Math.min(...sideways.map((s) => s.at - s.half), 0);
  const span = on.length
    ? Math.max(...sideways.map((s) => s.at + s.half)) -
      Math.min(...sideways.map((s) => s.at - s.half))
    : spread;
  const upright = first
    ? LIVING.includes(first.thing.item.class) &&
      first.h > first.thing.item.size.depth * first.thing.scale
    : false;
  let height: number;
  let up: number;
  const whole = tallest - lowest;
  switch (frame.shot) {
    case 'closeUp':
      height = first
        ? first.h * (upright ? Math.max(0.42, 1.4 * (1 - headOf(first.thing))) : 1.15)
        : 1;
      height = Math.max(height, ((span * 1.05) / ASPECT) * (upright ? 0.6 : 1));
      // A little room over the head.
      up = first ? first.place.up + (upright ? first.h - 0.4 * height : first.h * 0.55) : 1;
      break;
    case 'medium':
      height = Math.max(whole * (upright ? 0.95 : 1.5), (span * 1.2) / ASPECT);
      up = lowest + whole * (upright ? 0.62 : 0.5);
      break;
    case 'twoShot':
    case 'overTheShoulder':
      height = Math.max(whole * 1.05, (span * 1.3) / ASPECT);
      up = lowest + whole * 0.58;
      break;
    case 'follow':
      height = Math.max(whole * 1.7, (span * 1.6) / ASPECT);
      up = lowest + whole * 0.55;
      break;
    default:
      height = Math.max(whole * 2, (span * 1.35) / ASPECT);
      up = lowest + whole * 0.62;
  }
  if (c.width) height = c.width / ASPECT;
  const aim = c.aim ?? [mean((s) => s.place.across), mean((s) => s.place.back), up];
  const d = height / (2 * TAN_V);
  const above = (c.above ?? 2) * RAD;
  const from = point(
    aim[0] + d * Math.sin(turn) * Math.cos(above),
    aim[1] - d * Math.cos(turn) * Math.cos(above),
    // Never under the ground.
    Math.max(0.08, aim[2] + d * Math.sin(above)),
  );
  return looking(from, point(aim[0], aim[1], aim[2]));
}

/** The horizon's height on the picture, from the top. */
const horizon = (camera: Transform): number => {
  const far = project(camera, DEFAULT_LENS, {
    x: camera.position.x + 200 * Math.sin(yawOf(camera)),
    y: 0,
    z: camera.position.z + 200 * Math.cos(yawOf(camera)),
  });
  return far.y;
};
const yawOf = (camera: Transform): number => {
  const { x, y, z, w } = camera.rotation;
  return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
};

/** Where each backdrop drawing's ground line is, as a share of its height. */
const LINE: Readonly<Record<string, number>> = { 'backdrop/room': 0.6, 'backdrop/sea': 0.6 };

export interface DrawnFrame {
  readonly camera: Transform;
  readonly sketches: readonly PlacedSketch[];
  /** The same at their real sizes, for the review page: a film's sketches have a biggest size. */
  readonly real: readonly PlacedSketch[];
  /** What looks wrong with it, for Claude to look at. */
  readonly look: readonly string[];
}

/** Whether a camera is behind one of the Room's walls, or above its ceiling, and so sees only that. */
export const outsideRoom = (scene: PlannedScene, { position: p }: Transform): boolean =>
  scene.plan.ground === 'room' &&
  (Math.abs(p.x) > ROOM.width / 2 - 0.05 ||
    Math.abs(p.z) > ROOM.depth / 2 - 0.05 ||
    p.y > ROOM.height - 0.05);
export const ROOM_SIZE = `${ROOM.width} metres across, ${ROOM.depth} deep and ${ROOM.height} high`;

/** The storyboard's drawing of one frame, from its camera. */
export function draw(scene: PlannedScene, frame: PlannedFrame): DrawnFrame {
  const camera = cameraOf(frame.plan, frame.places, scene);
  const look: string[] = [];
  if (outsideRoom(scene, camera))
    look.push(`The camera is outside the room (${ROOM_SIZE}), so it sees only a wall.`);
  const seen: (PlacedSketch & { depth: number })[] = [];
  const on = new Set(frame.plan.on.map(objectName));
  const hidden = new Set((frame.plan.hidden ?? []).map(objectName));
  for (const [name, place] of frame.places) {
    const thing = scene.things.get(name);
    if (!thing || thing.item.class === 'Light' || hidden.has(name)) continue;
    const h = tall(thing, place);
    const t = transformOf(thing, place);
    const middle = { ...t.position, y: t.position.y + h / 2 };
    const c = inCamera(camera, middle);
    if (c.z < 0.3) {
      if (on.has(name)) look.push(`${name} is behind the camera.`);
      continue;
    }
    const at = project(camera, DEFAULT_LENS, middle);
    const share = h / (2 * c.z * TAN_V);
    const wide =
      (Math.max(thing.item.size.width, 0.6 * thing.item.size.depth) * thing.scale) /
      (2 * c.z * TAN_V * ASPECT);
    const inside =
      at.x + wide / 2 > 0.02 &&
      at.x - wide / 2 < 0.98 &&
      at.y + share / 2 > 0.02 &&
      at.y - share / 2 < 0.98;
    if (!inside) {
      if (on.has(name)) look.push(`${name} is out of the picture.`);
      continue;
    }
    // Specks in the distance only clutter a drawing.
    if (share < 0.02 && !on.has(name)) continue;
    if (thing.role === 'cast' && !thing.on) {
      if (at.x < 0.04 || at.x > 0.96) look.push(`${name} is cut off at the side of the picture.`);
      if (on.has(name) && at.y - share / 2 < -0.01)
        look.push(`${name}'s head is out of the top of the picture.`);
      if (on.has(name) && share < 0.15) look.push(`${name} is very small in the picture.`);
    }
    const scale = share / STANDARD_HEIGHT;
    // Something that fills the picture (a wall, the ground it stands on) isn't drawn.
    if (scale > 9 && !on.has(name)) continue;
    const way = facing(t, camera);
    seen.push({
      id: `${frame.plan.name.replace('.', '-')}-${name}`.toLowerCase().slice(0, 60),
      item: thing.item.id as PlacedSketch['item'],
      facing: way.view,
      pose: place.pose && thing.item.poses.includes(place.pose) ? place.pose : null,
      x: round(Math.min(1, Math.max(0, at.x))),
      y: round(at.y),
      scale: round(Math.max(SCALE.min, scale)),
      flipped: way.towards === 'right',
      layer: 0,
      depth: c.z,
    });
  }
  const [living, others] = [
    seen.filter((s) => scene.things.get(nameIn(s, frame))?.role === 'cast'),
    seen.filter((s) => scene.things.get(nameIn(s, frame))?.role !== 'cast'),
  ];
  // Too many for a frame: the smallest scenery goes first.
  const room = SKETCH_LIMIT - 1 - living.length;
  const kept = [...living, ...others.sort((a, b) => b.scale - a.scale).slice(0, Math.max(0, room))];
  kept.sort((a, b) => b.depth - a.depth);
  // Outdoors, only the sky and the ground choose it: a LIGHTHOUSE isn't a room.
  const words =
    scene.plan.ground === 'room' || scene.plan.sky === 'room'
      ? 'room'
      : [scene.plan.sky, scene.plan.ground]
          .filter((w) => w && w !== 'clearDay' && w !== 'sunset' && w !== 'cloudy')
          .join(' ') || 'day';
  const hand = backdropSketchFor({ displayName: words, themes: [] }).id;
  const size = 1.9;
  const behind: PlacedSketch = {
    id: `${frame.plan.name.replace('.', '-')}-backdrop`,
    item: hand as PlacedSketch['item'],
    facing: 'front',
    pose: null,
    x: 0.5,
    y: round(
      Math.min(0.9, Math.max(0.1, horizon(camera))) -
        STANDARD_HEIGHT * size * ((LINE[hand] ?? 0.9) - 0.5),
    ),
    scale: size,
    flipped: false,
    layer: 0,
  };
  const real = [behind, ...kept].map((s, layer): PlacedSketch => {
    const { id, item, facing: f, pose, x, y, scale, flipped } = s;
    return { id, item, facing: f, pose, x, y, scale, flipped, layer };
  });
  // StoryStage draws a sketch up to its biggest size, so a close-up keeps the head where it is.
  const shown = real.filter((s) => {
    const name = nameIn(s, frame);
    const [thing, place] = [scene.things.get(name), frame.places.get(name)];
    if (!thing || !place) return true;
    const { position } = transformOf(thing, place);
    return figureOnPicture(camera, DEFAULT_LENS, position, tall(thing, place)).onScreen;
  });
  const sketches = shown.map((s): PlacedSketch =>
    s.scale > SCALE.max
      ? {
          ...s,
          scale: SCALE.max,
          y: round(s.y - ((s.scale - SCALE.max) * STANDARD_HEIGHT) / 2),
        }
      : s,
  );
  // Somebody the shot is of, behind somebody nearer.
  for (const s of living)
    for (const n of living) {
      const [far, near] = [nameIn(s, frame), nameIn(n, frame)];
      if (!on.has(far) || n.depth >= s.depth - 0.05 || scene.things.get(near)?.on === far) continue;
      const wide = (k: typeof s) => {
        const { width, height } = scene.things.get(nameIn(k, frame))!.item.size;
        return (k.scale * STANDARD_HEIGHT * width) / height / ASPECT;
      };
      const over =
        Math.min(s.x + wide(s) / 2, n.x + wide(n) / 2) -
        Math.max(s.x - wide(s) / 2, n.x - wide(n) / 2);
      const top = (k: typeof s) => k.y - (k.scale * STANDARD_HEIGHT) / 2;
      if (over > 0.5 * wide(s) && top(n) < s.y) look.push(`${near} hides ${far}.`);
    }
  return { camera, sketches, real, look };
}

/** The object a sketch is of, from the id `draw` gave it. */
const nameIn = (s: PlacedSketch, frame: PlannedFrame): string => {
  const tail = s.id.slice(frame.plan.name.length + 1);
  for (const n of frame.places.keys()) if (n.toLowerCase().slice(0, 60) === tail) return n;
  return tail;
};
