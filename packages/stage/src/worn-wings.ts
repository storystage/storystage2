/**
 * Worn wings beat by themselves while their wearer moves (the owner's choice, 23 Dec 2026; #1157).
 * A worn pair is a Flyer with two wings and nothing else to it (Backstage's fairy and bat wings,
 * spec 17's "Worn wings"), riding on whoever wears it. This works out when it beats, from what has
 * happened so far and nothing later, so Rehearse, where a click can start a move, shows what the
 * export does.
 */
import type { JointName, Quat } from '@storystage/story-api';
import type { CodedGait } from './coded-gait.ts';
import { IDENTITY_Q, mul } from './math.ts';

/** How long the beat takes to come in, and to settle once the wearer stops, in seconds. */
export const BEAT_IN = 0.3;
export const BEAT_OUT = 0.5;

const LEFT = 'leftWingShoulder' as JointName;
const RIGHT = 'rightWingShoulder' as JointName;
const HEAD = 'head' as JointName;

/**
 * Whether a model is a pair of wings to wear: both wings, no legs and no head. Every other flyer
 * in Backstage with its wing joints found has a head, so a bird riding on someone sits still.
 */
export const isWornPair = (joints: readonly JointName[], gait: CodedGait | null): boolean =>
  gait !== null &&
  gait.legs.length === 0 &&
  gait.wings.length === 2 &&
  joints.includes(LEFT) &&
  joints.includes(RIGHT) &&
  !joints.includes(HEAD);

/** From when to when, in seconds. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** A learner's own turn of the wing joints: spread, fold, straighten or turn a joint. */
export interface WingTurn extends Span {
  readonly turns: readonly { readonly joint: JointName; readonly by: Quat }[];
  /** Spreading or folding holds the wings (true) until they're straightened (false). */
  readonly holds?: boolean;
}

const same = (a: Quat, b: Quat) =>
  Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) > 1 - 1e-6;

/**
 * When the learner's own animation has the wings, up to `t`: while one of `turns` runs, and after
 * it for as long as it leaves a wing turned from where the scene starts it (`posed`) and from rest.
 * Spread or folded, they stay so until they're straightened, even if it turned nothing: Backstage's
 * bat wings rest folded already.
 */
export function heldSpans(
  turns: readonly WingTurn[],
  posed: ReadonlyMap<JointName, Quat>,
  t: number,
): Span[] {
  const at = new Map(posed);
  const turned = () =>
    [LEFT, RIGHT].some((j) => {
      const q = at.get(j) ?? IDENTITY_Q;
      return !same(q, IDENTITY_Q) && !same(q, posed.get(j) ?? IDENTITY_Q);
    });
  const events = turns
    .flatMap((w) => [
      { at: w.start, from: w, to: null },
      { at: w.end, from: null, to: w },
    ])
    .filter((e) => e.at <= t)
    .sort((a, b) => a.at - b.at);
  const spans: Span[] = [];
  let running = 0;
  let posedNow = false;
  let since: number | null = null;
  for (const e of events) {
    if (e.from) running++;
    else {
      running--;
      posedNow = e.to!.holds ?? posedNow;
      for (const { joint, by } of e.to!.turns) at.set(joint, mul(at.get(joint) ?? IDENTITY_Q, by));
    }
    const held = running > 0 || posedNow || turned();
    if (held) since ??= e.at;
    else if (since !== null) {
      spans.push({ start: since, end: e.at });
      since = null;
    }
  }
  if (since !== null) spans.push({ start: since, end: Infinity });
  return spans;
}

/**
 * The beat at `t`: how strong, and how long since it began, in seconds; null when the wings are
 * still. It comes in while the wearer travels and the wings aren't held, and goes out otherwise.
 * Moves one after another are one beat, which only starts again from rest once it has settled.
 */
export function beatAt(
  all: readonly Span[],
  held: readonly Span[],
  t: number,
): { weight: number; elapsed: number } | null {
  const travels = sinceSettled(all, t);
  const inside = (spans: readonly Span[], x: number) =>
    spans.some((s) => s.start <= x && x < s.end);
  const from = Math.min(...travels.map((s) => s.start));
  const changes = [
    ...new Set(
      [...travels, ...held].flatMap((s) => [s.start, s.end]).filter((x) => x < t && x >= from),
    ),
  ].sort((a, b) => a - b);
  let weight = 0;
  let began = 0;
  changes.forEach((from, i) => {
    const long = (changes[i + 1] ?? t) - from;
    if (inside(travels, from) && !inside(held, from)) {
      if (weight === 0) began = from;
      weight = Math.min(1, weight + long / BEAT_IN);
    } else weight = Math.max(0, weight - long / BEAT_OUT);
  });
  return weight > 0 ? { weight, elapsed: t - began } : null;
}

/**
 * The travels since the wings last had long enough to settle: what came before that no longer
 * matters, and somebody who's steered may have set off thousands of times.
 */
function sinceSettled(travels: readonly Span[], t: number): readonly Span[] {
  let first = 0;
  let end = -Infinity;
  for (const [i, s] of travels.entries()) {
    // Only if they're in order, as one object's are.
    if (i > 0 && s.start < travels[i - 1]!.start) return travels;
    if (s.start <= t && s.start > end + 2 * BEAT_OUT) first = i;
    end = Math.max(end, s.end);
  }
  return travels.slice(first);
}
