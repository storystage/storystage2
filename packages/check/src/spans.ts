/**
 * Each frame's span in the film (spec 08 section 9.3): when it starts and ends within its
 * scene's run, from the frames' links to blocks (10.8) and the blocks' measured starts, or from
 * the frames' planned lengths where nothing linked has run.
 */
import type { MeasuredBlock, MeasuredScene } from '@storystage/playback';
import type { Frame, FrameId } from '@storystage/production';
import { micros, type Micros } from '@storystage/story-api';

export interface FrameSpan {
  /** On the film's clock. */
  readonly start: Micros;
  readonly end: Micros;
}

/**
 * The spans of one scene's frames, in storyboard order:
 * - a frame starts when the first of its linked blocks first runs in the scene's run, unless
 *   that's before the frame before it starts;
 * - otherwise where the frame before was planned to end (its start plus its planned length), or
 *   with the scene for the first;
 * - a frame ends where the next one starts, or with the scene for the last; when the next one
 *   doesn't start later, at its own start plus its planned length;
 * - every span is inside the scene.
 */
export function frameSpans(
  scene: MeasuredScene,
  frames: readonly Frame[],
  blocks: readonly MeasuredBlock[],
): Map<FrameId, FrameSpan> {
  const sceneEnd = scene.start + scene.length;
  const inScene = blocks.filter(
    (b) => b.scene === scene.scene && b.at >= scene.start && b.at <= sceneEnd,
  );
  const firstRun = (frame: Frame): Micros | null => {
    let first: Micros | null = null;
    for (const b of inScene)
      if (frame.links.includes(b.node) && (first === null || b.at < first)) first = b.at;
    return first;
  };
  const within = (t: Micros) => Math.min(sceneEnd, Math.max(scene.start, t));
  const ordered = [...frames].sort((a, b) => a.order - b.order);

  const starts: Micros[] = [];
  ordered.forEach((frame, i) => {
    const before = i > 0 ? starts[i - 1]! : null;
    const linked = firstRun(frame);
    const planned = before === null ? scene.start : before + micros(ordered[i - 1]!.lengthSeconds);
    starts.push(
      within(linked !== null && (before === null || linked >= before) ? linked : planned),
    );
  });

  const spans = new Map<FrameId, FrameSpan>();
  ordered.forEach((frame, i) => {
    const start = starts[i]!;
    const next = starts[i + 1];
    const end =
      next === undefined
        ? sceneEnd
        : next > start
          ? next
          : within(start + micros(frame.lengthSeconds));
    spans.set(frame.id, { start, end });
  });
  return spans;
}

/**
 * The frames' spans over the scene's own blocks, so the last one leaves out a wait for the viewer.
 * It's what a plan is set from ("Plan 7 s", 0097): from `frameSpans` the plan would take in the
 * wait, and grow each time.
 */
export const ownSpans = (
  scene: MeasuredScene,
  frames: readonly Frame[],
  blocks: readonly MeasuredBlock[],
): Map<FrameId, FrameSpan> => frameSpans({ ...scene, length: scene.own }, frames, blocks);

/** A frame's planned length, in whole seconds. */
export const FRAME_SECONDS = { min: 1, max: 30 } as const;

export interface PlanFromRun {
  /** How long the scene is now: its own blocks, in whole seconds, rounded up. */
  readonly now: number;
  /** Each frame's length, to plan it as it is now. */
  readonly frames: ReadonlyMap<FrameId, number>;
  /** What the frames add up to: `now`, unless they can't be that short or that long. */
  readonly total: number;
  /** A frame would need more than `FRAME_SECONDS.max`, so the plan can't match. */
  readonly tooLong: boolean;
}

/** Whole seconds, rounded up, so a plan that matches is never shorter; not for a clock's rounding. */
export const wholeSeconds = (time: Micros): number => Math.ceil(time / micros(1) - 0.001);

/**
 * The plan that matches a scene as it played (decision 0097): what the studio's "Plan 7 s" sets,
 * and what a starter's own plan should be. Each frame is as long as it lasts (`ownSpans`). Where a
 * frame ends is rounded, not its length, and the scene's end is rounded up, so the frames add up to
 * the scene. A frame has at least a second, which the frames after it, or else before it, make up.
 */
export function planFromRun(
  scene: MeasuredScene,
  frames: readonly Frame[],
  blocks: readonly MeasuredBlock[],
): PlanFromRun {
  const ordered = [...frames].sort((a, b) => a.order - b.order);
  const spans = ownSpans(scene, ordered, blocks);
  const now = wholeSeconds(scene.own);
  const { min, max } = FRAME_SECONDS;
  // The frames whose start no linked block sets: it's planned, so theirs to move. One that plays
  // only once the viewer acts is one, as `ownSpans` has it.
  const ownEnd = scene.start + scene.own;
  const free = ordered.map((f) => {
    const { start } = spans.get(f.id)!;
    return !blocks.some(
      (b) =>
        b.scene === scene.scene && b.at === start && b.at <= ownEnd && f.links.includes(b.node),
    );
  });
  const wanted: number[] = [];
  let sum = 0;
  ordered.forEach((frame, i) => {
    const next = ordered[i + 1];
    // Before a frame that's free to move, this one keeps its own length, so that the plan this
    // gives, once set, gives itself back (S2).
    const end = !next
      ? now
      : free[i + 1]
        ? sum + frame.lengthSeconds
        : Math.round((spans.get(next.id)!.start - scene.start) / micros(1));
    const seconds = Math.max(min, end - sum);
    wanted.push(seconds);
    sum += seconds;
  });
  for (let i = wanted.length - 1; i >= 0 && sum > now; i--) {
    const less = Math.min(sum - now, wanted[i]! - min);
    wanted[i]! -= less;
    sum -= less;
  }
  // More than a frame can have goes to the frame after, or the one before, where the later of the
  // two is free to move: a frame just added has no blocks yet.
  const pass = (from: number, to: number) => {
    const over = Math.max(0, wanted[from]! - max);
    wanted[from]! -= over;
    wanted[to]! += over;
  };
  for (let i = 0; i < wanted.length - 1; i++) if (free[i + 1]) pass(i, i + 1);
  for (let i = wanted.length - 1; i > 0; i--) if (free[i]) pass(i, i - 1);
  const lengths = wanted.map((s) => Math.min(max, s));
  return {
    now,
    frames: new Map(ordered.map((f, i) => [f.id, lengths[i]!])),
    total: lengths.reduce((all, s) => all + s, 0),
    tooLong: wanted.some((s) => s > max),
  };
}
