/**
 * The way a character walks from one place to another, round what stays put (5.8, spec 02).
 *
 * A person goes round with a person's room (`WALKER`). An animal goes round too, whoever else is in
 * the scene, with room for its own width, and never less than a person's. Where nothing that wide
 * gets through, it squeezes through as a person would. It stops where it would have stopped anyway.
 * A bird up in the air and a fish go straight, as they'd go over things.
 */
import type { StoryClass, Vec3 } from '@storystage/story-api';
import type { Box } from './hull.ts';
import { v } from './math.ts';
import { WALKER, type Navigation } from './navigation.ts';

/** The classes that find a way round things when they walk. A swimmer never does. */
export const GO_ROUND: readonly StoryClass[] = ['Biped', 'Quadruped', 'Flyer', 'Slitherer'];

/** The room round things is rounded up to this, in metres, so animals of a size share one area. */
const ROOM_STEP = 0.1;
/** Nearer to a thing than this, a place may be off a person's walkable area, which stops just short. */
const CLEAR = 0.34;

/** What finding a way needs of the scene, as it is when the walk starts. */
export interface Ground {
  /** The boxes of what stays put. */
  obstacles(): readonly Box[];
  /** The walkable area, with `extra` metres more round everything than a person needs. */
  navigation(extra: number): Navigation | null;
}

/** How much more room an animal needs round things than a person, in metres. */
export function extraRoom(box: Box | null, size: Vec3): number {
  if (!box) return 0;
  // Never wider than it's long: wings or arms held out in the model aren't how it walks.
  const wide = Math.min((box.max.x - box.min.x) * size.x, (box.max.z - box.min.z) * size.z);
  const extra = Math.abs(wide) / 2 - WALKER.radius;
  return extra > 1e-6 ? Math.ceil(extra / ROOM_STEP - 1e-6) * ROOM_STEP : 0;
}

/** A person's way, from `from` to `to`. */
export function personWay(ground: Ground, from: Vec3, to: Vec3): Vec3[] {
  const nav = ground.navigation(0);
  return level(nav ? nav.toward(from, to) : [from, to], from.y);
}

/** An animal's way, with `extra` metres more room than a person's (`extraRoom`). */
export function animalWay(ground: Ground, from: Vec3, to: Vec3, extra: number): Vec3[] {
  const obstacles = ground.obstacles();
  // Most walks have nothing in the way, and building the walkable area takes a while.
  if (isClear(obstacles, from, to, CLEAR + extra)) return level([from, to], from.y);
  if (extra === 0) return personWay(ground, from, to);
  const end = isClear(obstacles, to, to, CLEAR) ? to : personWay(ground, from, to).at(-1)!;
  // The end can be nearer to a thing than its width, such as what it's walking to. It goes as near as
  // it can the wide way, then straight there. Any wall is thicker than that with the room round it.
  const wide = ground.navigation(extra)?.path(from, end, extra + WALKER.radius * 2);
  if (!wide) return personWay(ground, from, to);
  return level([from, ...wide.slice(1, -1), ...lastSteps(wide, end)], from.y);
}

/** From the last corner of a wide way to `end`: by the nearest it got, unless that's all but there. */
function lastSteps(wide: readonly Vec3[], end: Vec3): Vec3[] {
  const near = wide.at(-1)!;
  return wide.length > 1 && Math.hypot(near.x - end.x, near.z - end.z) > WALKER.radius
    ? [near, end]
    : [end];
}

/** Whether the straight way keeps `gap` metres from every box too high to step onto. */
function isClear(boxes: readonly Box[], from: Vec3, to: Vec3, gap: number): boolean {
  return boxes.every((b) => b.max.y - from.y <= WALKER.climb - 0.01 || !crosses(b, from, to, gap));
}

/** Whether the line from `from` to `to`, seen from above, enters the box grown by `gap`. */
function crosses({ min, max }: Box, from: Vec3, to: Vec3, gap: number): boolean {
  let enter = 0;
  let leave = 1;
  for (const axis of ['x', 'z'] as const) {
    const low = min[axis] - gap;
    const high = max[axis] + gap;
    const start = from[axis];
    const by = to[axis] - start;
    if (Math.abs(by) < 1e-9) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const a = (low - start) / by;
    const b = (high - start) / by;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave;
}

const level = (way: readonly Vec3[], y: number) => way.map((p) => v(p.x, y, p.z));
