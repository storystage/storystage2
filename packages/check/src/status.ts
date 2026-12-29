/**
 * A frame's check status (spec 08 sections 9.6 and 9.7): its `basis`, whether its saved result is
 * stale, Checked or Look at, and keeping a flag. Cheap enough to call for every frame on every
 * render: the program's and each set-up's share of `basis` are hashed once and cached.
 */
import { walk, withoutMarks, withoutShown, type NodeId, type Program } from '@storystage/ast';
import {
  isInteractive,
  playedProgram,
  stableJson,
  type CheckItem,
  type Frame,
  type FrameId,
  type Production,
  type SceneId,
} from '@storystage/production';

/** A short, stable hash of text (53 bits, as hex). Not for security: only to see a change. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** How a value is written to be hashed, with each program's and set-up's hash kept. */
interface Rule {
  readonly write: (value: unknown) => string;
  readonly kept: WeakMap<object, string>;
}

/** With its keys sorted, as a film is saved: opened again, a film has them in another order. */
const SORTED: Rule = { write: stableJson, kept: new WeakMap() };

/**
 * As it was until #1433, in the order the keys came. Results saved then still count, or an update
 * would take Checked off films that hadn't changed (S1). It can go after the end of 2027.
 */
const AS_WRITTEN: Rule = { write: (value) => JSON.stringify(value), kept: new WeakMap() };

const hashOnce = <T extends object>(
  value: T,
  { write, kept }: Rule,
  asHashed: (value: T) => object = (v) => v,
): string => {
  let h = kept.get(value);
  if (h === undefined) kept.set(value, (h = hash(write(asHashed(value)))));
  return h;
};

/**
 * A program as both rules hash it: with no "made with AI" marks and no variables shown to the viewer,
 * as neither changes the story's picture, and with the version it had before there were any. Without that, updating StoryStage, or a mark,
 * would take Checked off every frame (spec 01 section 4.7).
 */
const asPlayed = (program: Program): Program => ({
  ...withoutShown(withoutMarks(program)),
  schemaVersion: '1.0.0',
});

/** The types of a program whose code reads or sets one of the film's own variables. */
const filmUsers = new WeakMap<Program, ReadonlySet<NodeId>>();
function usersOf(program: Program): ReadonlySet<NodeId> {
  let users = filmUsers.get(program);
  if (!users) {
    const found = new Set<NodeId>();
    if (program.variables)
      for (const type of program.types)
        walk(type, (node) => void (node.kind === 'filmRef' && found.add(type.id)));
    filmUsers.set(program, (users = found));
  }
  return users;
}

/**
 * Whether a scene's code may use the film's own variables: its own does, or a class of the learner's
 * does, which any scene can use. What such a scene does depends on the scenes before it.
 */
export function usesFilmVariables(production: Production, scene: SceneId): boolean {
  const users = usersOf(production.program);
  if (users.size === 0) return false;
  const methods = new Map(production.scenes.map((s) => [s.method, s.id]));
  return production.program.types.some((type) => {
    const mine = type.methods.map((m) => methods.get(m.id)).find((id) => id !== undefined);
    return users.has(type.id) && (mine === undefined || mine === scene);
  });
}

/** What a frame's check result depends on, without the result itself. */
const frameWithoutCheck = ({ check: _, ...rest }: Frame) => rest;

function basisBy(
  rule: Rule,
  production: Production,
  frame: Frame,
  items: readonly CheckItem[],
): string {
  const { write } = rule;
  const scene = production.scenes.find((s) => s.id === frame.scene);
  const siblings = production.frames
    .filter((f) => f.scene === frame.scene)
    .sort((a, b) => a.order - b.order);
  const at = siblings.findIndex((f) => f.id === frame.id);
  const near = siblings.slice(Math.max(0, at - 1), at + 2).map(frameWithoutCheck);
  const lines = production.script.filter((l) => l.pinnedFrame === frame.id);
  const named = new Set(items.flatMap((i) => (i.line ? [i.line] : [])));
  const others = production.script.filter((l) => named.has(l.id) && l.pinnedFrame !== frame.id);
  return hash(
    [
      hashOnce(playedProgram(production), rule, asPlayed),
      scene ? hashOnce(scene, rule) : '',
      write(near),
      write(lines),
      // Only when there are any, so a result without speak lines keeps the basis it had.
      ...(others.length > 0 ? [write(others)] : []),
      // The scenes before it set the film's variables: their set-ups, their order and, where one can
      // wait for the viewer, how long each is planned to be.
      ...(usesFilmVariables(production, frame.scene)
        ? [
            ...production.scenes.map((s) => hashOnce(s, rule)),
            hashOnce(production.manifest.runningOrder, rule),
            isInteractive(production)
              ? hashOnce(production.frames, rule, (all) =>
                  all.map((f) => [f.scene, f.lengthSeconds]),
                )
              : '',
          ]
        : []),
    ].join('|'),
  );
}

/**
 * The frame's `basis`: the program as the film plays it, the scene's set-up, the frame and the
 * frames beside it, the script lines pinned to it, and the other script lines its result's items
 * name (a speak line's). A result whose `basis` differs is stale (`checkState`). `items` are the
 * result's: the saved ones by default.
 */
export const basisFor = (
  production: Production,
  frame: Frame,
  items: readonly CheckItem[] = frame.check?.items ?? [],
): string => basisBy(SORTED, production, frame, items);

/** The `basis` as results saved before #1433 have it (`AS_WRITTEN`). New ones never do. */
export const basisBefore = (
  production: Production,
  frame: Frame,
  items: readonly CheckItem[] = frame.check?.items ?? [],
): string => basisBy(AS_WRITTEN, production, frame, items);

export interface CheckState {
  /** The saved result no longer fits what's there. */
  readonly stale: boolean;
  /** Flags not kept, which hold the frame back. */
  readonly flags: number;
  /** Flags the learner chose to keep. */
  readonly kept: number;
}

/** The state of a frame's saved result, or `null` if it has none. */
export function checkState(frame: Frame, production: Production): CheckState | null {
  const check = frame.check;
  if (!check) return null;
  const kept = new Set(check.kept);
  const flags = check.items.filter((i) => i.outcome === 'flag');
  return {
    stale:
      check.basis !== basisFor(production, frame) && check.basis !== basisBefore(production, frame),
    flags: flags.filter((i) => !kept.has(i.id)).length,
    kept: flags.filter((i) => kept.has(i.id)).length,
  };
}

/**
 * Checked when the result isn't stale and every flag is kept; Look at when a flag isn't kept;
 * `null` when there's no result, or a stale one, so the frame shows the studio's own status.
 */
export function frameStatus(frame: Frame, production: Production): 'checked' | 'lookAt' | null {
  const state = checkState(frame, production);
  if (!state || state.stale) return null;
  return state.flags > 0 ? 'lookAt' : 'checked';
}

/**
 * The production with a flag kept, or let go: the learner's own choice, for an undoable step
 * ("Keep the flag on frame 2.3"). Unchanged if the frame has no result.
 */
export function keepFlag(
  production: Production,
  frame: FrameId,
  itemId: string,
  keep: boolean,
): Production {
  return {
    ...production,
    frames: production.frames.map((f) => {
      if (f.id !== frame || !f.check) return f;
      const kept = f.check.kept.filter((id) => id !== itemId);
      return { ...f, check: { ...f.check, kept: keep ? [...kept, itemId] : kept } };
    }),
  };
}
