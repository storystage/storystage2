/**
 * The rough cut's logic (WP11.1, spec 08 section 2), from `measure`'s timeline: the segments of
 * the bar under the player, the time, the scene and frame at a moment, and the moment Compare's
 * film still shows (11.2, section 3). Pure, so the screen only draws what these give.
 */
import type { NodeId } from '@storystage/ast';
import { ownSpans, type FrameSpan } from '@storystage/check';
import type { MeasuredScene, Timeline } from '@storystage/playback';
import type { Frame, Production, SceneId } from '@storystage/production';
import { MICROS_PER_SECOND, micros, type Micros } from '@storystage/story-api';

/** One scene's part of the film. A scene that plays twice has two. */
export interface Segment {
  readonly scene: SceneId;
  /** Its place in the running order, from 1. */
  readonly number: number;
  readonly heading: string;
  readonly start: Micros;
  readonly length: Micros;
  /** It waits on the viewer, so it has no fixed length: its segment ends in a mark. */
  readonly waits: boolean;
}

export function segments(production: Production, timeline: Timeline): Segment[] {
  const order = production.manifest.runningOrder.map((e) => e.scene);
  const heading = (scene: SceneId) =>
    production.storyboard.cards.find((c) => c.id === scene)?.heading ?? '';
  return timeline.scenes.map((s: MeasuredScene) => ({
    scene: s.scene,
    number: order.indexOf(s.scene) + 1,
    heading: heading(s.scene),
    start: s.start,
    length: s.length,
    waits: s.waits,
  }));
}

/** "1:12": minutes and whole seconds. */
export function clock(t: Micros): string {
  const seconds = Math.floor(Math.max(0, t) / MICROS_PER_SECOND);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

const waits = (timeline: Timeline) => timeline.scenes.some((s) => s.waits);

/** "0:38 / 1:12", or "0:38 / 1:12+" when a scene waits on the viewer. */
export function timeLabel(t: Micros, timeline: Timeline): string {
  return `${clock(t)} / ${clock(timeline.length)}${waits(timeline) ? '+' : ''}`;
}

/** The bar's `aria-valuetext`: "0:38 of 1:12". */
export function sliderText(t: Micros, timeline: Timeline): string {
  return `${clock(t)} of ${clock(timeline.length)}${waits(timeline) ? ' or more' : ''}`;
}

/** The segment playing at `t`: the later one at a boundary, the last one at the end. */
export function sceneAt(all: readonly Segment[], t: Micros): Segment | null {
  let found: Segment | null = null;
  for (const s of all) if (s.start <= t) found = s;
  return found;
}

/** A scene's frames in storyboard order. */
const framesOf = (production: Production, scene: SceneId) =>
  production.frames.filter((f) => f.scene === scene).sort((a, b) => a.order - b.order);

/** The frame whose planned length covers `offset` into its scene, or the last one after them. */
function plannedFrame(frames: readonly Frame[], offset: Micros): Frame | null {
  let end = 0;
  for (const f of frames) {
    end += micros(f.lengthSeconds);
    if (offset < end) return f;
  }
  return frames.at(-1) ?? null;
}

/**
 * The current frame at `t`: the frame linked to the block that ran most recently in this
 * scene; if none is linked, the frame whose planned length covers this moment.
 */
export function currentFrame(production: Production, timeline: Timeline, t: Micros): Frame | null {
  const segment = sceneAt(segments(production, timeline), t);
  if (!segment) return null;
  const ran = timeline.blocks
    .filter((b) => b.scene === segment.scene && b.at >= segment.start && b.at <= t)
    .map((b) => b.node);
  return frameAfter(production, segment.scene, ran, t - segment.start);
}

/** The current frame `offset` into a scene in which the blocks `ran` have run, in that order. */
export function frameAfter(
  production: Production,
  scene: SceneId,
  ran: readonly NodeId[],
  offset: Micros,
): Frame | null {
  const frames = framesOf(production, scene);
  if (frames.length === 0) return null;
  const linked = ran
    .map((node) => frames.find((f) => f.links.includes(node)))
    .filter((f) => f !== undefined);
  return linked.at(-1) ?? plannedFrame(frames, offset);
}

/** The player's label, "Scene 2 · Frame 2.3", as numbers for the strings to say. */
export function frameLabel(
  segment: Pick<Segment, 'number'>,
  frame: Frame | null,
): { readonly scene: number; readonly frame: string | null } {
  if (!frame) return { scene: segment.number, frame: null };
  return { scene: segment.number, frame: `${segment.number}.${frame.order + 1}` };
}

/**
 * The moment Compare's film still shows for a frame: just before the frame ends, in the scene's
 * first play (the owner, 25 Dec 2026). It's the moment the automatic check compares with the
 * sketch, from the same spans, so the sketch, the still and the check agree: by then a camera move
 * the frame starts with has arrived. The scene's last frame ends with its own blocks: a moment
 * later, where the check looks, nothing the script began is still moving, but the picture can be a
 * fade's black or the next scene (S4's find). `null` if the scene never played.
 */
export function stillMoment(
  production: Production,
  timeline: Timeline,
  frame: Frame,
): Micros | null {
  const span = spanOf(production, timeline, frame);
  return span ? Math.max(span.start, span.end - 1) : null;
}

/**
 * Where the film on the stage is for `frame`'s still, as Compare follows it (spec 08 section 3):
 * `passed` its moment, so the still is there to draw, or `ahead` of the film. `changed`: a click
 * has made the scene its own, so it has no such moment, only the picture as it is now. `never`:
 * its scene doesn't play in the film.
 */
export function stillPlace(
  production: Production,
  timeline: Timeline,
  film: {
    readonly time: Micros;
    readonly showing: { readonly scene: SceneId } | null;
    readonly changed: boolean;
  },
  frame: Frame,
): 'passed' | 'ahead' | 'changed' | 'never' {
  const at = stillMoment(production, timeline, frame);
  const segment = sceneAt(segments(production, timeline), film.time);
  const here = (film.showing?.scene ?? segment?.scene) === frame.scene;
  if (here && (film.changed || at === null)) return 'changed';
  if (at === null) return 'never';
  // In a scene played a second time, the frame's moment is back in the first.
  return here && segment && segment.start <= at && at <= film.time ? 'passed' : 'ahead';
}

/** When a frame starts, in the scene's first play. `null` if the scene never played. */
export const frameStart = (
  production: Production,
  timeline: Timeline,
  frame: Frame,
): Micros | null => spanOf(production, timeline, frame)?.start ?? null;

function spanOf(production: Production, timeline: Timeline, frame: Frame): FrameSpan | null {
  const scene = timeline.scenes.find((s) => s.scene === frame.scene);
  if (!scene) return null;
  const spans = ownSpans(scene, framesOf(production, frame.scene), timeline.blocks);
  return spans.get(frame.id) ?? null;
}

/** The bar's keys: the arrows move 5 seconds, Home and End go to the ends. */
export function nudge(t: Micros, key: string, timeline: Timeline): Micros | null {
  const step = micros(5);
  const within = (x: Micros) => Math.min(timeline.length, Math.max(0, x));
  switch (key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return within(t + step);
    case 'ArrowLeft':
    case 'ArrowDown':
      return within(t - step);
    case 'Home':
      return 0;
    case 'End':
      return timeline.length;
    default:
      return null;
  }
}
