/**
 * Two characters in each other at a frame's end (spec 08 section 9.4; the owner's ask, 27 Dec
 * 2026): a note, and nothing is moved. The stage says how deep, by the bodies' rods
 * (`Stage.overlap`, S3's). This decides which pairs to ask about, and which are worth a note: a
 * false alarm is worse than a miss, so light contact, a hug and a crowd standing close aren't.
 */
import { indexProgram, type NodeId } from '@storystage/ast';
import type { MeasuredBlock } from '@storystage/playback';
import type { Production } from '@storystage/production';
import type { Overlap, Stage } from '@storystage/stage';
import {
  API_CLASSES,
  entriesOf,
  type Micros,
  type ObjectId,
  type StageCommand,
  type Transform,
} from '@storystage/story-api';
import { project } from './geometry.ts';

/** Two characters in each other, and the block that last moved either, if that's known. */
export interface Overlapping {
  readonly a: string;
  readonly b: string;
  readonly node: NodeId | null;
}

/** Shallower than this, in metres, or than the thinner part's thickness, isn't worth saying. */
const LEAST = { depth: 0.05, share: 1 };
/**
 * And it's one of these as well. Measured on 27 Dec 2026 over the starters, the finished class
 * films and pairs set out on purpose: two people hugging as close as they can are at 7 cm and 1.5,
 * a man standing in a horse at 17 cm and 1.5, and a cub in a bear at 5 cm and 5.6.
 */
const PLAIN = { depth: 0.1, share: 2 };
/** A pile of characters gives its deepest few: a frame's result holds 200 items at most. */
const MOST = 10;

export const worthNoting = ({ depth, share }: Pick<Overlap, 'depth' | 'share'>): boolean =>
  depth >= LEAST.depth && share >= LEAST.share && (depth >= PLAIN.depth || share >= PLAIN.share);

/** The stage's answer for a pair or an object, or `null` for one it doesn't know. */
function answer<T>(ask: () => { readonly value: unknown }): T | null {
  try {
    return ask().value as T;
  } catch {
    return null;
  }
}

/** What an object rides on, and what that rides on, and so on, itself first. */
function carriers(stage: Stage, object: string, at: Micros): readonly string[] {
  const chain = [object];
  for (;;) {
    const next = answer<string | null>(() =>
      stage.answer({ kind: 'vehicle', object: chain.at(-1)! as ObjectId, at }),
    );
    if (!next || chain.includes(next)) return chain;
    chain.push(next);
  }
}

export interface Look {
  readonly stage: Stage;
  /** The time of a step the scene played. */
  readonly at: Micros;
  readonly camera: Transform;
  readonly lens: number;
  /** The people and animals showing then, in the set-up's order. */
  readonly characters: readonly string[];
  /** Lets the window draw, between one model's fitting and the next. */
  readonly pause: () => Promise<void>;
  /** Characters whose models have been fitted already in this run. */
  readonly fitted: Set<string>;
}

/**
 * Who's in whom at `at`, deepest first, in the picture only: a waiting cast is often parked on one
 * spot out of sight. Someone riding is left out with what they ride, and with others riding it.
 * Moves the stage there with `seek`, so it's for after the scene has played.
 */
export async function overlapsAt(look: Look): Promise<readonly (readonly [string, string])[]> {
  const { stage, at, characters } = look;
  if (characters.length < 2) return [];
  stage.seek(at);
  const riding = new Map(characters.map((c) => [c, carriers(stage, c, at)]));
  const found: { pair: readonly [string, string]; share: number }[] = [];
  for (const [i, a] of characters.entries())
    for (const b of characters.slice(i + 1)) {
      if (riding.get(a)!.some((c) => riding.get(b)!.includes(c))) continue;
      const [idA, idB] = [a as ObjectId, b as ObjectId];
      if (!answer<boolean>(() => stage.answer({ kind: 'isColliding', a: idA, b: idB, at })))
        continue;
      // The first question about a model reads and fits it: up to a third of a second on a slow
      // device, so one at a time.
      for (const id of [a, b]) {
        if (look.fitted.has(id)) continue;
        look.fitted.add(id);
        stage.overlap(id as ObjectId, id as ObjectId);
        await look.pause();
      }
      const deep = stage.overlap(idA, idB);
      if (!deep || !worthNoting(deep)) continue;
      if (project(look.camera, look.lens, deep.point).onScreen)
        found.push({ pair: [a, b], share: deep.share });
    }
  return found
    .sort((x, y) => y.share - x.share)
    .slice(0, MOST)
    .map((f) => f.pair);
}

/** The commands that take an object somewhere else. */
const MOVES: ReadonlySet<StageCommand['kind']> = new Set([
  ...(['translate', 'moveTo', 'moveToward', 'moveAndOrientTo', 'place'] as const),
  ...(['walk', 'enter', 'posture', 'goAlong', 'steer'] as const),
]);

/** A command that moved something, as the run sent it. */
export type Move = Pick<StageCommand, 'kind' | 'object' | 'start'>;

export const isMove = (command: StageCommand): boolean => MOVES.has(command.kind);

/** What each procedure sends the stage, from the catalogue: `move` sends `translate`. */
let sends: ReadonlyMap<string, string> | null = null;

/**
 * The block that last moved `a` or `b` by `until`. A command doesn't say which block sent it, so
 * it's the block of that kind that started with it: for that object, if the block names one.
 * `null` when nothing moved them, or two blocks fit as well.
 */
export function lastMover(
  production: Production,
  blocks: readonly MeasuredBlock[],
  moves: readonly Move[],
  [a, b]: readonly [string, string],
  until: Micros,
): NodeId | null {
  let last: Move | null = null;
  for (const m of moves)
    if ((m.object === a || m.object === b) && m.start <= until && (!last || m.start >= last.start))
      last = m;
  if (!last) return null;
  const { kind, object, start } = last;
  sends ??= new Map(API_CLASSES.flatMap((c) => entriesOf(c).map((e) => [e.name, e.runs])));
  const index = indexProgram(production.program);
  const named: NodeId[] = [];
  const unnamed: NodeId[] = [];
  for (const id of new Set(blocks.filter((x) => x.at === start).map((x) => x.node))) {
    const node = index.get(id)?.node;
    if (node?.kind !== 'call' || node.callee.kind !== 'story') continue;
    if (sends.get(node.callee.name) !== `command:${kind}`) continue;
    const field = node.target.kind === 'fieldRef' ? index.get(node.target.field)?.node : null;
    // A scene object's field has its name. `this`, or a parameter, could be anyone.
    if (field?.kind !== 'field' || field.initial !== null) unnamed.push(id);
    else if (field.name === object) named.push(id);
  }
  const fits = named.length > 0 ? named : unnamed;
  return fits.length === 1 ? fits[0]! : null;
}
