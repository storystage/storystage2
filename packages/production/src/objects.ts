/**
 * Adding, removing and changing a scene's objects (07-ux section 7.2; spec 03 section 2.1), for
 * the Production stage's Backstage rail and its Objects in this scene list (S5, M2). A scene
 * object is a field in the scene's type and an entry in its set-up, so adding or removing one
 * changes both as one step, which the production's session holds (`session.step`), with the
 * program edits it made and the edits that undo them, as `scenes.ts`'s steps do.
 */
import {
  idMinter,
  walkProgram,
  type EditOperation,
  type FieldDecl,
  type NodeId,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import {
  TEXT_MODEL_LENGTH,
  originHeight,
  shapeOf,
  typeOfClass,
  type BackstageId,
  type LightChange,
  type ObjectId,
  type PictureLight,
  type SceneObjectSetup,
  type StandIn,
  type StoryClass,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { skeletonOf } from '@storystage/backstage';
import { isCodeName } from './markers.ts';
import { JOINT_PLACE_MAX, keptJoints, keptPlaces } from './pose.ts';
import { applyProgramEdits, type SceneRefusal, type SceneStepResult } from './scenes.ts';
import { above } from './underside.ts';
import { STAND_IN_SIZE_MAX, lightChangeProblems } from './validate.ts';
import { storyAncestor, type Production, type Scene, type SceneId } from './types.ts';

/**
 * The most objects one scene holds: a guard against runaway adding, well above what the device
 * budget lets a scene draw (spec 17 section 4), which is what binds in practice.
 */
export const OBJECT_LIMIT = 100;

const refuse = (refusal: SceneRefusal): SceneStepResult => ({ ok: false, refusal });

/** The scene and the type its script method is in. */
function sceneAndType(p: Production, id: SceneId): { scene: Scene; type: TypeDecl } | null {
  const scene = p.scenes.find((s) => s.id === id);
  if (!scene) return null;
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === scene.method));
  return type ? { scene, type } : null;
}

/**
 * A name for a new object, from `wanted` (a model's display name: "Woolly mammoth skeleton"):
 * a valid field name in the code ("woollyMammothSkeleton", starting with a letter, letters,
 * numbers and _ only), made unique in the scene's type by a number ("owl2"). Another scene's type
 * needn't be free of it, so the same character there can have the same name, and with it the same
 * voice (`manifest.voices`) and the same place in the automatic check. The film's own variables
 * must be, as every scene's menus offer them (spec 14, section 2.8).
 */
export function objectName(p: Production, scene: SceneId, wanted: string): string | null {
  const found = sceneAndType(p, scene);
  if (!found) return null;
  const base = oneWord(wanted);
  const taken = new Set(
    [
      ...found.type.fields,
      ...found.type.methods,
      ...found.type.listeners,
      ...(p.program.variables ?? []),
    ].map((m) => ('name' in m ? (m.name as string).toLowerCase() : '')),
  );
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}${n}`.toLowerCase())) return `${base}${n}`;
}

/**
 * The name in the code for what a learner types ("by the door" is `byTheDoor`), made as an
 * object's is. One the code could have already is kept as typed. `null` with no letter or number.
 */
export function nameInCode(typed: string): string | null {
  const wanted = typed.trim().normalize('NFC');
  if (!/[\p{L}\p{N}]/u.test(wanted)) return null;
  return isCodeName(wanted) ? wanted : oneWord(wanted);
}

/** Words run together as one name: a letter first, then letters and numbers, 40 at most. */
function oneWord(wanted: string): string {
  const words = wanted
    .normalize('NFKD')
    // Accents off ("Café" is "cafe"), and apostrophes out, so "Scott's" stays one word.
    .replace(/\p{M}/gu, '')
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const base = words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase()))
    .join('')
    .slice(0, 40);
  return /^\p{L}/u.test(base) ? base : `thing${base}`;
}

export interface NewObject {
  /** A Backstage item, or a stand-in. */
  readonly model: BackstageId | StandIn;
  /** Its Story API class (`BackstageItem.class`): the field's type in the code. */
  readonly class: StoryClass;
  /** The name wanted, from its display name: made a valid, unique field name (`objectName`). */
  readonly name: string;
  readonly transform: Transform;
  /**
   * The field's type in the code, when it isn't the class itself: a learner's class the model's
   * objects are of (`{ kind: 'user' }`, decision 0074; S6's `fieldTypeFor`), so an object added
   * after the class exists is of it. It must come down from `class`.
   */
  readonly type?: TypeRef;
  /** 3D text's first words. Left out, a stand-in of the shape `text` starts with its label. */
  readonly text?: string;
}

/**
 * Adds an object to scene `scene`: a field of its class in the scene's type (as the example's
 * `penguin: Flyer`), and an entry in the set-up with its model and place, as one step ("Add owl").
 * The step's production names it; `objectName` says what name it will get.
 */
export function addObject(
  p: Production,
  scene: SceneId,
  object: NewObject,
  label: string,
  random: () => number = Math.random,
): SceneStepResult {
  const found = sceneAndType(p, scene);
  if (!found) return refuse({ code: 'noSuchScene' });
  if (found.scene.setup.objects.length >= OBJECT_LIMIT)
    return refuse({ code: 'tooManyObjects', limit: OBJECT_LIMIT });
  // A class as a type: 3D text's is `TextModel`, as `Text` is words (format 1.10.0).
  const type: TypeRef = object.type ?? { kind: 'story', name: typeOfClass(object.class) };
  const types = new Map(p.program.types.map((t) => [t.id, t] as const));
  // The caller's mistake, not the learner's: `checkReferences` would find the two disagreeing.
  if (storyAncestor(type, types)?.class !== object.class)
    throw new Error(`addObject: the field's type doesn't come down from ${object.class}.`);
  const name = objectName(p, scene, object.name)!;
  const field: FieldDecl = {
    id: idMinter(p.program, random)(),
    kind: 'field',
    name,
    type,
    initial: null,
  };
  const edits: EditOperation[] = [
    { kind: 'declare', label, parent: found.type.id, index: found.type.fields.length, node: field },
  ];
  const applied = applyProgramEdits(p, edits);
  if ('code' in applied) return refuse(applied);
  const { model } = object;
  const labelled = typeof model !== 'string' && shapeOf(model) === 'text' ? model.standIn : null;
  const text = object.text ?? labelled?.slice(0, TEXT_MODEL_LENGTH);
  const entry: SceneObjectSetup = {
    id: name as ObjectId,
    model,
    class: object.class,
    transform: object.transform,
    ...(text === undefined ? {} : { text }),
  };
  return {
    ok: true,
    step: {
      label,
      edits,
      inverses: applied.inverses,
      production: {
        ...p,
        program: applied.program,
        scenes: p.scenes.map((s) =>
          s.id === scene
            ? { ...s, setup: { ...s.setup, objects: [...s.setup.objects, entry] } }
            : s,
        ),
      },
    },
  };
}

/** The blocks that use scene `scene`'s object `name`: every `fieldRef` to its field. */
export function objectUses(p: Production, scene: SceneId, name: string): NodeId[] {
  const field = objectField(p, scene, name);
  if (!field) return [];
  const uses: NodeId[] = [];
  walkProgram(p.program, (node) => {
    if (node.kind === 'fieldRef' && node.field === field.id) uses.push(node.id);
  });
  return uses;
}

/** The field that holds scene `scene`'s object `name`, if there is one. */
function objectField(p: Production, scene: SceneId, name: string): FieldDecl | null {
  const found = sceneAndType(p, scene);
  return found?.type.fields.find((f) => f.name === name) ?? null;
}

/**
 * Removes scene `scene`'s object `name`: its field and its set-up entry, as one step. Anything
 * that rode on it rides on the scene. Refused while code uses it, with the blocks that do
 * (`uses`), so the studio can say where (07-ux section 7.2), as deleting a scene is refused.
 */
export function removeObject(
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
): SceneStepResult {
  const found = sceneAndType(p, scene);
  if (!found) return refuse({ code: 'noSuchScene' });
  if (!found.scene.setup.objects.some((o) => o.id === name))
    return refuse({ code: 'noSuchObject' });
  const uses = objectUses(p, scene, name);
  if (uses.length > 0) return refuse({ code: 'objectInUse', uses });
  const field = objectField(p, scene, name);
  const edits: EditOperation[] = field ? [{ kind: 'remove', label, node: field.id }] : [];
  const applied = applyProgramEdits(p, edits);
  if ('code' in applied) return refuse(applied);
  return {
    ok: true,
    step: {
      label,
      edits,
      inverses: applied.inverses,
      production: {
        ...p,
        program: applied.program,
        scenes: p.scenes.map((s) =>
          s.id === scene
            ? {
                ...s,
                setup: {
                  ...s.setup,
                  objects: s.setup.objects
                    .filter((o) => o.id !== name)
                    .map((o) => (o.vehicle === name ? { ...o, vehicle: null } : o)),
                },
              }
            : s,
        ),
      },
    },
  };
}

/** What `setObject` may change: where an object starts, and how it looks. */
export interface ObjectChange {
  readonly transform?: Transform;
  /** 0 (invisible) to 1. */
  readonly opacity?: number;
  /**
   * A paint name from the Story API's list, or a `#rrggbb` colour. `null` takes the paint off, back
   * to the model's own colours, and leaves nothing in the file.
   */
  readonly paint?: string | null;
  /**
   * The whole pose (spec 03 section 2.2), which replaces the set-up's: each joint's turn from
   * rest, by its name, as a unit quaternion. `{}` puts every joint back at rest. Refused, changing
   * nothing, where opening the file would drop any of it (a stand-in, a class with no joints, a
   * malformed name or turn, more than `POSE_JOINTS_MAX`), so a saved pose always comes back.
   */
  readonly joints?: SceneObjectSetup['joints'];
  /**
   * Where all its joints start (format 1.21.0; spec 25), in place of the set-up's. `{}` puts each
   * back where the model has it. Refused where opening the file would drop any of it, as a pose is.
   * With `joints: {}` too, it's back to rest in one step.
   */
  readonly jointPlaces?: SceneObjectSetup['jointPlaces'];
  /**
   * All of a light's own values, in place of those it had (spec 21 section 5): only where they
   * differ from its Backstage item's. `{}` is the item's own, and leaves nothing in the file.
   */
  readonly light?: LightChange;
  /** 3D text's words, at most `TEXT_MODEL_LENGTH` characters (format 1.21.0). Its label stays. */
  readonly text?: string;
  /**
   * A stand-in's size, as `StandIn.size` is: a simple shape's, or how tall 3D text's lines are (Y).
   * A ball's or a ring's underside stays where it was, as its origin is its centre, unless
   * `transform` is given too.
   */
  readonly size?: Vec3;
  /** The colour of a billboard's back, as `paint` is. `null` takes it off. */
  readonly backPaint?: string | null;
  /** How the picture on a simple shape is lit. `null` is always as bright as its file. */
  readonly pictureLight?: PictureLight | null;
}

/**
 * Changes how scene `scene`'s object `name` starts ("Move owl", "Pose owl"): its set-up only, so
 * the program doesn't change. A step like the others, for `session.step`; `withObject` gives the
 * production alone, for `session.change`.
 */
export function setObject(
  p: Production,
  scene: SceneId,
  name: string,
  change: ObjectChange,
  label: string,
): SceneStepResult {
  const next = withObject(p, scene, name, change);
  if ('code' in next) return refuse(next);
  return { ok: true, step: { label, edits: [], inverses: [], production: next } };
}

/** The production with scene `scene`'s object `name` changed, or why it can't be. */
export function withObject(
  p: Production,
  scene: SceneId,
  name: string,
  change: ObjectChange,
): Production | SceneRefusal {
  const found = p.scenes.find((s) => s.id === scene);
  if (!found) return { code: 'noSuchScene' };
  const object = found.setup.objects.find((o) => o.id === name);
  if (!object) return { code: 'noSuchObject' };
  if (change.opacity !== undefined && !(change.opacity >= 0 && change.opacity <= 1))
    return { code: 'refused', reason: 'Opacity goes from 0 (invisible) to 1.' };
  if (change.light !== undefined) {
    if (object.class !== 'Light') return { code: 'refused', reason: 'It isn’t a light.' };
    const [problem] = lightChangeProblems(change.light);
    if (problem) return { code: 'refused', reason: problem };
  }
  if (change.text !== undefined) {
    if (object.class !== 'Text') return { code: 'refused', reason: 'It isn’t 3D text.' };
    if (change.text.length > TEXT_MODEL_LENGTH)
      return {
        code: 'refused',
        reason: `3D text has at most ${TEXT_MODEL_LENGTH.toLocaleString('en-GB')} characters.`,
      };
  }
  if (change.backPaint != null && object.class !== 'Billboard')
    return { code: 'refused', reason: 'It isn’t a billboard.' };
  if (
    change.pictureLight != null &&
    (object.frontPicture === undefined || object.class === 'Billboard')
  )
    return { code: 'refused', reason: 'It isn’t a shape with a picture.' };
  const { paint, backPaint, pictureLight, size, ...rest } = change;
  let sized: Pick<SceneObjectSetup, 'model' | 'transform'> | null = null;
  if (size !== undefined) {
    if (typeof object.model === 'string')
      return { code: 'refused', reason: 'It’s a model, so its size is its scale.' };
    if (![size.x, size.y, size.z].every((n) => n > 0 && n <= STAND_IN_SIZE_MAX))
      return {
        code: 'refused',
        reason: 'Each side is more than 0 and at most 1,000 metres.',
      };
    const model = { ...object.model, size };
    const taller = originHeight(model) - originHeight(object.model);
    const { transform } = object;
    sized = {
      model,
      transform: { ...transform, position: above(transform, taller * transform.scale.y) },
    };
  }
  let changed: Omit<ObjectChange, 'paint' | 'backPaint' | 'pictureLight' | 'size'> = rest;
  let atRest = false;
  // `{}` is every joint at rest, which any object may be, a stand-in included.
  if (change.joints !== undefined && Object.keys(change.joints).length === 0) atRest = true;
  else if (change.joints !== undefined) {
    const kept = keptJoints({ ...object, joints: change.joints }, 'joints');
    if (kept.dropped.length > 0)
      return {
        code: 'refused',
        reason:
          typeof object.model !== 'string'
            ? 'A stand-in has no joints to pose: it’s waiting for its model.'
            : skeletonOf(object.class) === null
              ? `A ${object.class} has no joints to pose.`
              : 'A pose turns joints by their names, each by a unit quaternion.',
      };
    atRest = kept.joints === undefined;
    changed = { ...rest, joints: kept.joints };
  }
  let unmoved = false;
  if (change.jointPlaces !== undefined) {
    // `{}` is every joint where its model has it, as `joints: {}` is every joint at rest.
    const none = Object.keys(change.jointPlaces).length === 0;
    const kept = none ? null : keptPlaces({ ...object, jointPlaces: change.jointPlaces }, 'places');
    if (kept && kept.dropped.length > 0)
      return {
        code: 'refused',
        reason:
          typeof object.model !== 'string' || skeletonOf(object.class) === null
            ? 'It has no joints to move.'
            : `A joint can start at most ${JOINT_PLACE_MAX} metres from where its model has it.`,
      };
    unmoved = !kept?.places;
    if (kept?.places) changed = { ...changed, jointPlaces: kept.places };
  }
  const apply = (o: SceneObjectSetup): SceneObjectSetup => {
    const next: { -readonly [K in keyof SceneObjectSetup]?: SceneObjectSetup[K] } = {
      ...o,
      ...sized,
      ...changed,
      ...(paint != null ? { paint } : {}),
      ...(backPaint != null ? { backPaint } : {}),
      ...(pictureLight != null ? { pictureLight } : {}),
    };
    if (paint === null) delete next.paint;
    if (backPaint === null) delete next.backPaint;
    if (pictureLight === null) delete next.pictureLight;
    // An empty pose is every joint at rest: the field goes, so a file never holds `joints: {}`.
    if (atRest) delete next.joints;
    if (unmoved) delete next.jointPlaces;
    // Nor `light: {}`: a light with its item's own values says nothing.
    if (next.light && Object.keys(next.light).length === 0) delete next.light;
    return next as SceneObjectSetup;
  };
  return {
    ...p,
    scenes: p.scenes.map((s) =>
      s.id === scene
        ? {
            ...s,
            setup: {
              ...s.setup,
              objects: s.setup.objects.map((o) => (o.id === name ? apply(o) : o)),
            },
          }
        : s,
    ),
  };
}
