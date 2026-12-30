/**
 * Another model for a scene's object (07-ux section 7.2; agreed by S5 and S4, 29 Dec 2026): a real
 * model for a stand-in, or one model for another. In this scene only, and one step. The object
 * keeps its name, its blocks, its place, its height and what it rides on, and so does whatever
 * rides on it. What can't come across is told before the learner agrees: `changeModel` makes the
 * step and says it all, and nothing changes until the session takes the step.
 */
import {
  childrenOf,
  type AstNode,
  type EditOperation,
  type NodeId,
  type TypeRef,
} from '@storystage/ast';
import type { BackstageItem } from '@storystage/backstage';
import {
  shapeOf,
  typeOfClass,
  type BackstageId,
  type SceneObjectSetup,
  type StandIn,
  type Vec3,
} from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { keptJoints } from './pose.ts';
import { applyProgramEdits, type SceneRefusal, type SceneStep } from './scenes.ts';
import {
  storyAncestor,
  type Frame,
  type PlacedSketch,
  type Production,
  type SceneCard,
  type SceneId,
} from './types.ts';

type Model = BackstageId | StandIn;
type Item = Pick<
  BackstageItem,
  'id' | 'section' | 'class' | 'joints' | 'defaultSize' | 'glows' | 'light'
>;

/** Whether two are the same model: the same Backstage id, or stand-ins with the same label. */
export const sameModel = (a: Model, b: Model): boolean =>
  typeof a === 'string' || typeof b === 'string' ? a === b : a.standIn === b.standIn;

/** The least and most an object's size can be on the Production stage: its scale. */
export const OBJECT_SIZE = { min: 0.1, max: 10 } as const;

export interface AnotherModel {
  /** The Backstage item it becomes. */
  readonly item: Item;
  /**
   * The new model's type (as `NewObject.type`): the learner's class for it, or left out for the
   * Story API's own. An object already of a learner's class keeps it while the class is the same.
   */
  readonly type?: TypeRef;
  /** The item it is now, for the height it has: null for a stand-in, or a model that's missing. */
  readonly now: Pick<BackstageItem, 'defaultSize'> | null;
}

/** What the learner is told before they agree. */
export interface ModelChange {
  readonly step: SceneStep;
  /**
   * It stays as tall as it was. Not when it had no height to keep, as a stand-in with no size, or
   * when that would make the model tiny or huge: then it's the model's own size, resized as it was.
   */
  readonly keepsHeight: boolean;
  /** Its colour goes, as the new model gives its own light. */
  readonly losesPaint: boolean;
  /** What goes of how it stands: all of it, or these joints' turns. */
  readonly losesPose: 'all' | readonly string[];
  /** Blocks that ask it for a joint the new model hasn't got. The film stops at each of them. */
  readonly joints: readonly { readonly node: NodeId; readonly joint: string }[];
  /** Blocks that play one of a model's own animations: the film stops there if this one hasn't it. */
  readonly animations: readonly NodeId[];
  /** Frames of this scene whose drawings of it change too. */
  readonly frames: number;
  /** The drawings stay as they are, as another object of the scene is still the old model. */
  readonly keepsDrawings: boolean;
}

export type ModelRefusal =
  | SceneRefusal
  /** Some things can't be another model, or this is the one it has. */
  | { readonly code: 'notThisModel' }
  /** Blocks that wouldn't work on the new model's class: `uses` are the ones, in the code's order. */
  | { readonly code: 'blocksDontFit'; readonly uses: readonly NodeId[] };

export type ModelChangeResult =
  | { readonly ok: true; readonly change: ModelChange }
  | { readonly ok: false; readonly refusal: ModelRefusal };

const refuse = (refusal: ModelRefusal): ModelChangeResult => ({ ok: false, refusal });

/** What an object can be, and can become: something with a body, on the ground or off it. */
const isThing = (o: Pick<SceneObjectSetup, 'class'>): boolean =>
  !['Light', 'Text', 'Ground', 'Scene', 'Camera'].includes(o.class);

/** Whether an object can be given another model at all: not a light, 3D text or the ground. */
export const canChangeModel = (o: Pick<SceneObjectSetup, 'class' | 'light'>): boolean =>
  isThing(o) && o.light === undefined;

/** Whether an item can be an object's model. */
export const canBeModel = (item: Pick<Item, 'section' | 'class' | 'light'>): boolean =>
  item.section !== 'backdrops' && item.light === undefined && isThing(item);

/** What changes if scene `scene`'s object `name` becomes `next`, with the step that does it. */
export function changeModel(
  p: Production,
  scene: SceneId,
  name: string,
  { item, type, now }: AnotherModel,
  label: string,
): ModelChangeResult {
  const found = p.scenes.find((s) => s.id === scene);
  if (!found) return refuse({ code: 'noSuchScene' });
  const object = found.setup.objects.find((o) => o.id === name);
  if (!object) return refuse({ code: 'noSuchObject' });
  if (!canChangeModel(object) || !canBeModel(item) || sameModel(object.model, item.id))
    return refuse({ code: 'notThisModel' });

  // In the same Story API class, a learner's class for the object stays, with its moves. An object
  // without one takes the new model's, or that class's moves wouldn't be on it (S6's review).
  const own = p.program.types.find((t) => t.methods.some((m) => m.id === found.method));
  const field = own?.fields.find((f) => f.name === name);
  const edits: EditOperation[] = [];
  const joins = field?.type.kind === 'story' && type?.kind === 'user';
  if (field && (item.class !== object.class || joins)) {
    const to: TypeRef = type ?? { kind: 'story', name: typeOfClass(item.class) };
    // The caller's mistake, not the learner's, as in `addObject`.
    if (storyAncestor(to, new Map(p.program.types.map((t) => [t.id, t])))?.class !== item.class)
      throw new Error(`changeModel: the field's type doesn't come down from ${item.class}.`);
    edits.push({ kind: 'retype', label, node: field.id, type: to });
  }
  const applied = applyProgramEdits(p, edits);
  if ('code' in applied) return refuse(applied);
  if (edits.length > 0) {
    const had = new Set(checkProgram(p.program).map((x) => `${x.node} ${x.key}`));
    const wrong = checkProgram(applied.program).filter((x) => !had.has(`${x.node} ${x.key}`));
    const uses = new Set(wrong.flatMap((x) => x.node ?? []));
    if (wrong.length > 0) return refuse({ code: 'blocksDontFit', uses: [...uses] });
  }

  const { entry, keepsHeight, losesPaint, losesPose } = asModel(object, item, now);
  const board = drawnAgain(p, scene, name, object.model, item);
  const stops = field
    ? blocksThatMayStop({ ...p, program: applied.program }, field.id, item)
    : null;
  return {
    ok: true,
    change: {
      step: {
        label,
        edits,
        inverses: applied.inverses,
        production: {
          ...p,
          program: applied.program,
          scenes: p.scenes.map((s) =>
            s.id !== scene
              ? s
              : {
                  ...s,
                  setup: {
                    ...s.setup,
                    objects: s.setup.objects.map((o) => (o === object ? entry : o)),
                  },
                },
          ),
          storyboard: { ...p.storyboard, cards: board.cards },
          frames: board.frames,
        },
      },
      keepsHeight,
      losesPaint,
      losesPose,
      joints: stops?.joints ?? [],
      animations: stops?.animations ?? [],
      frames: board.changed,
      keepsDrawings: board.keeps,
    },
  };
}

/**
 * Where the new model stands. A model stands on its origin, and a ball or a ring has its own at its
 * centre (format 1.21.0): so it goes to the ball's underside, or it would float. That's along
 * the ball's own way down, as the model is turned as the ball was.
 */
function standingPlace({
  model,
  transform: { position, rotation: q, scale },
}: SceneObjectSetup): Vec3 {
  if (typeof model === 'string' || !model.size) return position;
  const shape = shapeOf(model);
  if (shape !== 'ball' && shape !== 'ring') return position;
  // Half its height, along its own way down.
  const down = -(model.size.y * scale.y) / 2;
  return {
    x: position.x + 2 * (q.x * q.y - q.w * q.z) * down,
    y: position.y + (1 - 2 * (q.x * q.x + q.z * q.z)) * down,
    z: position.z + 2 * (q.y * q.z + q.w * q.x) * down,
  };
}

/** The set-up entry with its new model: as tall as it is now if it can be, with what still fits. */
function asModel(object: SceneObjectSetup, item: Item, now: AnotherModel['now']) {
  // A stand-in with no size says nothing of how tall the thing is, so the model's own height counts.
  const height = typeof object.model === 'string' ? now?.defaultSize.height : object.model.size?.y;
  const { scale } = object.transform;
  const same = height === undefined ? null : height / item.defaultSize.height;
  // A person as tall as a key can't be seen. One already past the limits, as an Alice world's
  // thing can be, keeps its height if that takes it no further out.
  const far = (size: number) => Math.abs(Math.log(size));
  const inside = (size: number) => size >= OBJECT_SIZE.min && size <= OBJECT_SIZE.max;
  const keepsHeight =
    same !== null && (inside(scale.x * same) || far(scale.x * same) <= far(scale.x));
  const by = same !== null && keepsHeight ? same : 1;
  const { paint, backPaint, joints, ...rest } = object;
  const has = new Set<string>(item.joints === 'prop-only' ? [] : item.joints);
  const turned = Object.entries(joints ?? {});
  const fits = item.class === object.class ? turned.filter(([joint]) => has.has(joint)) : [];
  const moved = {
    ...rest,
    model: item.id,
    class: item.class,
    transform: {
      ...object.transform,
      position: standingPlace(object),
      scale: { x: scale.x * by, y: scale.y * by, z: scale.z * by },
    },
  };
  const kept =
    fits.length > 0
      ? keptJoints({ ...moved, joints: Object.fromEntries(fits) }, 'joints').joints
      : undefined;
  const entry: SceneObjectSetup = {
    ...moved,
    ...(paint !== undefined && !item.glows ? { paint } : {}),
    // Only a billboard has a back, and the film wouldn't open with this on anything else.
    ...(backPaint !== undefined && item.class === 'Billboard' ? { backPaint } : {}),
    ...(kept ? { joints: kept } : {}),
  };
  const gone = turned.filter(([joint]) => !kept || !Object.hasOwn(kept, joint)).map(([j]) => j);
  return {
    entry,
    keepsHeight,
    losesPaint: paint !== undefined && item.glows === true,
    losesPose: turned.length > 0 && !kept ? ('all' as const) : gone,
  };
}

/**
 * The scene's card and frames with the new model in the old one's place, as the automatic check
 * finds an object's drawing by its model. While another object of the scene is still the old
 * model, no one can tell whose the drawings are, so they stay, and the cast gains the new one.
 */
function drawnAgain(p: Production, scene: SceneId, object: string, old: Model, item: Item) {
  const objects = p.scenes.find((s) => s.id === scene)?.setup.objects ?? [];
  const others = objects.some((o) => o.id !== object && sameModel(o.model, old));
  const recast = (card: SceneCard): SceneCard => {
    if (card.id !== scene || !card.cast.some((c) => sameModel(c, old))) return card;
    const there = card.cast.some((c) => sameModel(c, item.id));
    if (others) return there ? card : { ...card, cast: [...card.cast, item.id] };
    return {
      ...card,
      cast: there
        ? card.cast.filter((c) => !sameModel(c, old))
        : card.cast.map((c) => (sameModel(c, old) ? item.id : c)),
    };
  };
  const drawn = (f: Frame) => f.scene === scene && f.sketches.some((k) => sameModel(k.item, old));
  // Only a model of the cast with joints is drawn in poses (`sketchesOf` in `@storystage/sketches`).
  const posed = item.section === 'cast' && item.joints !== 'prop-only';
  const redraw = (k: PlacedSketch): PlacedSketch =>
    sameModel(k.item, old) ? { ...k, item: item.id, pose: posed ? k.pose : null } : k;
  const changed = others ? 0 : p.frames.filter(drawn).length;
  return {
    cards: p.storyboard.cards.map(recast),
    frames:
      changed === 0
        ? p.frames
        : p.frames.map((f) => (drawn(f) ? { ...f, sketches: f.sketches.map(redraw) } : f)),
    changed,
    keeps: others && p.frames.some(drawn),
  };
}

/**
 * The blocks that name something of the model itself: a joint `item` hasn't got, and an animation.
 * On the object by its name, and on "this" in the learner's classes it's of. One handed on, as a
 * parameter or in a variable, can't be told apart, so it isn't here. Nor is a block that's
 * switched off, or in one that is.
 */
function blocksThatMayStop(p: Production, field: NodeId, item: Item) {
  const has = new Set<string>(item.joints === 'prop-only' ? [] : item.joints);
  const joints: { node: NodeId; joint: string }[] = [];
  const animations: NodeId[] = [];
  const look = (node: AstNode, itself: boolean): void => {
    if ('enabled' in node && node.enabled === false) return;
    if (
      (node.kind === 'call' || node.kind === 'functionCall') &&
      node.callee.kind === 'story' &&
      ((node.target?.kind === 'fieldRef' && node.target.field === field) ||
        (itself && node.target?.kind === 'this'))
    ) {
      const { joint } = node.args;
      if (node.callee.name === 'getJoint' && joint?.kind === 'enum' && !has.has(joint.value))
        joints.push({ node: node.id, joint: joint.value });
      if (node.callee.name === 'playAnimation') animations.push(node.id);
    }
    for (const child of childrenOf(node)) look(child.node, itself);
  };
  const classes = classesOf(p, field);
  for (const type of p.program.types) look(type, classes.has(type.id));
  return { joints, animations };
}

/** The learner's classes that field `field` is of: its own, and each that one extends. */
function classesOf(p: Production, field: NodeId): ReadonlySet<NodeId> {
  const classes = new Set<NodeId>();
  let at = p.program.types.flatMap((t) => t.fields).find((f) => f.id === field)?.type;
  while (at?.kind === 'user' && !classes.has(at.type)) {
    const { type } = at;
    classes.add(type);
    at = p.program.types.find((t) => t.id === type)?.extends;
  }
  return classes;
}
