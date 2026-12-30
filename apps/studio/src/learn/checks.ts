/**
 * Each guided film step's check (decision 0077): what D's `check` says in plain words, read from
 * the film and the screen. A check is true now (`now`), or of a value that has changed since the
 * step began (`changed`): film 1's shot is already Medium on a new frame, so its step looks for a
 * change, and the step card remembers one it saw, even if the learner changed it back.
 */
import {
  walk,
  type AstNode,
  type Call,
  type Expression,
  type ListenerDecl,
  type NodeId,
} from '@storystage/ast';
import { checkState } from '@storystage/check';
import {
  isInteractive,
  isMarkerField,
  ownStory,
  plannedSketches,
  type Frame,
  type Production,
  type SceneCard,
  type SceneId,
} from '@storystage/production';
import type { ExportJobState } from '@storystage/screening';
import { sceneType } from '@storystage/staging';
import type { BackstageId, StandIn } from '@storystage/story-api';
import type { Mode } from '@storystage/ui';
import { groundedPlace } from '../production/markers.ts';
import type { Screen } from './signals.ts';

/** What a check can look at: the film, and what the screen shows. */
export interface LearnView {
  readonly production: Production;
  readonly mode: Mode;
  /** The scene the Storyboard and the Production stage have chosen. */
  readonly scene: SceneId | null;
  readonly screen: Screen;
  /** Whether the Screening room's Export film is open, and how its export has got on. */
  readonly exportOpen: boolean;
  readonly exported: ExportJobState['kind'];
}

export type StepCheck =
  | { readonly kind: 'now'; readonly test: (v: LearnView) => boolean }
  | {
      readonly kind: 'changed';
      readonly value: (v: LearnView) => unknown;
      /** What must be true as Check my step is pressed, besides the change. */
      readonly and?: (v: LearnView) => boolean;
    };

/** Whether `check` passes now; `seen` is a change the card saw while the step was open. */
export function passes(check: StepCheck, now: LearnView, start: LearnView, seen = false): boolean {
  if (check.kind === 'now') return check.test(now);
  return (seen || changedFrom(check, now, start)) && (check.and?.(now) ?? true);
}

/** Whether a `changed` check's value differs now from the step's start. */
export const changedFrom = (check: StepCheck, now: LearnView, start: LearnView): boolean =>
  check.kind === 'changed' &&
  JSON.stringify(check.value(now)) !== JSON.stringify(check.value(start));

const filled = (s: string | undefined) => (s ?? '').trim() !== '';

/** The same model: the same Backstage id, or stand-ins alike (as `@storystage/staging` has it). */
const sameModel = (a: BackstageId | StandIn, b: BackstageId | StandIn): boolean =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.standIn === b.standIn;

/** Scene 1: the first in the running order. */
export const sceneOne = (p: Production): SceneId | null =>
  p.manifest.runningOrder[0]?.scene ?? null;
const cardOf = (p: Production, scene: SceneId | null): SceneCard | undefined =>
  p.storyboard.cards.find((c) => c.id === scene);
const firstFrame = (p: Production, scene: SceneId | null): Frame | undefined =>
  p.frames.filter((f) => f.scene === scene).sort((a, b) => a.order - b.order)[0];

const now = (test: (v: LearnView) => boolean): StepCheck => ({ kind: 'now', test });
/** A check of scene 1, and of what the screen shows (`also`) if it says. */
const inScene1 = (
  test: (p: Production, scene: SceneId) => boolean,
  also: (v: LearnView) => boolean = () => true,
) =>
  now((v) => {
    const scene = sceneOne(v.production);
    return scene !== null && also(v) && test(v.production, scene);
  });
const editorIs = (editor: 'blocks' | 'tiles') => (v: LearnView) => v.screen.editor === editor;

/** Scene 1's fields whose objects are of its storyboard cast: the cast on its stage. */
function castFields(p: Production, scene: SceneId): ReadonlySet<NodeId> {
  const cast = cardOf(p, scene)?.cast ?? [];
  const objects = p.scenes.find((s) => s.id === scene)?.setup.objects ?? [];
  const names = new Set<string>(
    objects.filter((o) => cast.some((c) => sameModel(c, o.model))).map((o) => o.id),
  );
  return new Set(
    (sceneType(p, scene)?.fields ?? []).filter((f) => names.has(f.name)).map((f) => f.id),
  );
}

/** A block in scene 1's code: its block's name, and whose it is. */
interface Use {
  readonly name: string;
  readonly field: NodeId;
  readonly call: Call;
}

/** The blocks under `root`, each run by one of the scene's characters, in the order it reads. */
function usesUnder(root: AstNode): readonly Use[] {
  const uses: Use[] = [];
  walk(root, (node: AstNode) => {
    if (node.kind !== 'call' || node.callee.kind !== 'story') return;
    const t = node.target;
    if (t.kind === 'fieldRef' && t.target.kind === 'this')
      uses.push({ name: node.callee.name, field: t.field, call: node });
  });
  return uses;
}

/** The scene's code: its methods, then its events. */
function usesIn(p: Production, scene: SceneId): readonly Use[] {
  const type = sceneType(p, scene);
  return [...(type?.methods ?? []), ...(type?.listeners ?? [])].flatMap(usesUnder);
}

/** Words in a block's gap: typed words, not just spaces, or anything else that makes some. */
const hasWords = (e: Expression | undefined): boolean =>
  e !== undefined && (e.kind !== 'text' || filled(e.value));

/** A say or speak line that has its words, or a line from the script. */
const worded = (u: Use): boolean =>
  hasWords(u.call.args['text']) || u.call.details['line'] !== undefined;

/** A cast member's `name` block in scene 1's code, after (or before) its `other` if given. */
export function castUses(
  p: Production,
  scene: SceneId,
  name: string,
  order?: { readonly after?: string; readonly before?: string },
): readonly Use[] {
  const cast = castFields(p, scene);
  const uses = usesIn(p, scene);
  return uses.filter((u, i) => {
    if (u.name !== name || !cast.has(u.field)) return false;
    const mine = (other: string) => (x: Use) => x.name === other && x.field === u.field;
    if (order?.after && !uses.slice(0, i).some(mine(order.after))) return false;
    if (order?.before && !uses.slice(i + 1).some(mine(order.before))) return false;
    return true;
  });
}

/** The event film 5 makes: "when the screen is clicked". */
export const CLICKED = 'clickOnScreen';

/** Scene 1's "when the screen is clicked", the first if there are more. */
export function clickEvent(p: Production): ListenerDecl | undefined {
  const scene = sceneOne(p);
  const listeners = scene === null ? [] : (sceneType(p, scene)?.listeners ?? []);
  return listeners.find((l) => l.event === CLICKED);
}

/** One of scene 1's cast speaks or says some words when the screen is clicked. */
function answers(p: Production, scene: SceneId): boolean {
  const cast = castFields(p, scene);
  return (sceneType(p, scene)?.listeners ?? [])
    .filter((l) => l.event === CLICKED)
    .flatMap(usesUnder)
    .some((u) => (u.name === 'say' || u.name === 'speakLine') && cast.has(u.field) && worded(u));
}

/** Scene 1 has done this since the step began: been rehearsed, waited, been answered, looked around or seen closer. */
const sceneOneHas = (
  count: 'rehearsed' | 'waited' | 'answered' | 'lookedAround' | 'wentCloser',
): Extract<StepCheck, { kind: 'changed' }> => ({
  kind: 'changed',
  value: ({ production: p, screen }) => {
    const scene = sceneOne(p);
    return scene === null ? 0 : (screen[count][scene] ?? 0);
  },
});
const rehearsed = sceneOneHas('rehearsed');

/** The palette shows the blocks for one of scene 1's cast. */
const blocksForCast = now(({ production: p, screen }) => {
  const scene = sceneOne(p);
  const shown = screen.blocksFor;
  return (
    scene !== null &&
    shown?.scene === scene &&
    shown.field !== null &&
    castFields(p, scene).has(shown.field)
  );
});

/** The Production stage is on scene 1, with one of its cast there. */
const castOnStage = inScene1(
  (p, s) => castFields(p, s).size > 0,
  (v) => v.mode === 'production' && v.scene === sceneOne(v.production),
);

/** Scene 1's view is this one: Look around, or Camera view. */
const viewIs =
  (looking: boolean) =>
  ({ production: p, screen }: LearnView): boolean =>
    screen.view !== null && screen.view.scene === sceneOne(p) && screen.view.looking === looking;

/** Scene 1's markers. */
export const markersOf = (p: Production, scene: SceneId) =>
  p.scenes.find((s) => s.id === scene)?.setup.markers ?? [];

/** A marker still has the name it was given: `marker1`, `marker2` and so on. */
const AS_ADDED = /^marker\d+$/;

/** The blocks film 6 takes: which of them a character has depends on its class. */
export const GOES = ['walkTo', 'runTo', 'moveTo'] as const;

/** One of scene 1's cast walks, runs or moves to a marker. */
function goesToMarker(p: Production, scene: SceneId): boolean {
  const markers = new Set(
    (sceneType(p, scene)?.fields ?? []).filter(isMarkerField).map((f) => f.id),
  );
  return GOES.some((name) =>
    castUses(p, scene, name).some(({ call }) => {
      const to = call.args['target'];
      return to?.kind === 'fieldRef' && markers.has(to.field);
    }),
  );
}

/** Each film's checks, by step id, as D's `check` words them. */
export const CHECKS: Readonly<Record<string, Readonly<Record<string, StepCheck>>>> = {
  'first-frame': {
    'open-storyboard': now((v) => v.mode === 'storyboard'),
    title: now((v) => filled(v.production.manifest.title)),
    // What an imported Alice world starts with isn't the learner's own, here or in `sketch`.
    logline: now((v) => filled(ownStory(v.production.storyboard).logline)),
    synopsis: now((v) => filled(ownStory(v.production.storyboard).synopsis)),
    'add-scene': now((v) => v.production.storyboard.cards.length > 0),
    heading: inScene1((p, s) => filled(cardOf(p, s)?.heading)),
    cast: inScene1((p, s) => (cardOf(p, s)?.cast.length ?? 0) > 0),
    'add-frame': inScene1((p, s) => firstFrame(p, s) !== undefined),
    sketch: inScene1((p, s) => {
      const cast = cardOf(p, s)?.cast ?? [];
      const frame = firstFrame(p, s);
      const sketches = frame ? plannedSketches(p, frame) : [];
      return sketches.some((k) => cast.some((c) => sameModel(c, k.item)));
    }),
    shot: {
      kind: 'changed',
      value: ({ production: p }) => firstFrame(p, sceneOne(p))?.shot ?? null,
    },
    caption: inScene1((p, s) => filled(firstFrame(p, s)?.caption)),
  },
  'make-them-speak': {
    'open-production': now((v) => v.mode === 'production' && v.scene === sceneOne(v.production)),
    place: inScene1((p, s) => castFields(p, s).size > 0),
    'blocks-for': blocksForCast,
    // Its words too: a dropped block is kept only once its menu is answered.
    'say-block': inScene1((p, s) =>
      castUses(p, s, 'say').some((u) => hasWords(u.call.args['text'])),
    ),
    rehearse: rehearsed,
    'speak-line': inScene1((p, s) =>
      castUses(p, s, 'speakLine', { after: 'say' }).some(
        (u) => hasWords(u.call.args['text']) || u.call.details['line'] !== undefined,
      ),
    ),
    listen: rehearsed,
  },
  'same-code-tiles': {
    'open-production': inScene1(
      (p, s) => (sceneType(p, s)?.methods ?? []).some((m) => m.body.length > 0),
      (v) => v.mode === 'production',
    ),
    switch: now(editorIs('tiles')),
    find: inScene1((p, s) => castUses(p, s, 'say').length > 0, editorIs('tiles')),
    // The character with the say, whose turn the next step asks for.
    'blocks-for': now(({ production: p, screen }) => {
      const scene = sceneOne(p);
      const shown = screen.blocksFor;
      return (
        scene !== null &&
        shown?.scene === scene &&
        castUses(p, scene, 'say').some((u) => u.field === shown.field)
      );
    }),
    'turn-tile': inScene1((p, s) => castUses(p, s, 'turn', { before: 'say' }).length > 0),
    rehearse: rehearsed,
    'back-to-blocks': inScene1(
      (p, s) => castUses(p, s, 'turn', { before: 'say' }).length > 0,
      editorIs('blocks'),
    ),
  },
  'check-and-export': {
    'open-screening': now((v) => v.mode === 'screening'),
    play: { kind: 'changed', value: (v) => v.screen.played },
    // A looking step: Compare with storyboard is always open, beside the film.
    compare: now((v) => v.mode === 'screening'),
    // `flags` counts the flags not kept, so a frame that matches or has each flag kept passes.
    look: inScene1((p, s) => {
      const frames = p.frames.filter((f) => f.scene === s);
      return frames.every((f) => {
        const state = checkState(f, p);
        return state !== null && !state.stale && state.flags === 0;
      });
    }),
    save: now((v) => v.exported === 'done'),
  },
  'make-it-interactive': {
    'open-storyboard': now((v) => v.mode === 'storyboard'),
    interactive: now((v) => isInteractive(v.production)),
    'open-production': castOnStage,
    event: now((v) => clickEvent(v.production) !== undefined),
    'blocks-for': blocksForCast,
    answer: inScene1(answers),
    play: sceneOneHas('waited'),
    click: sceneOneHas('answered'),
  },
  'mark-the-spot': {
    'open-production': castOnStage,
    'look-around': { ...sceneOneHas('lookedAround'), and: viewIs(true) },
    'zoom-in': { ...sceneOneHas('wentCloser'), and: viewIs(true) },
    add: inScene1((p, s) => markersOf(p, s).length > 0),
    ground: inScene1((p, s) => markersOf(p, s).some((m) => groundedPlace(m.transform) === null)),
    'camera-view': now(viewIs(false)),
    rename: inScene1((p, s) => markersOf(p, s).some((m) => !AS_ADDED.test(m.id))),
    'blocks-for': blocksForCast,
    go: inScene1(goesToMarker),
    rehearse: rehearsed,
  },
};
