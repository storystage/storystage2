/**
 * Adding, renaming and removing a scene's markers (`07-ux.md` section 7.2; workplan 7.21). A
 * marker is a field in the scene's type and a place in its set-up, so that blocks can go to it, as
 * a scene object is (`objects.ts` in the production package). Each of these changes both as one
 * step, for `studio.step`. Moving one changes only the set-up (`withMarker`).
 */
import { EditRefused, idMinter, type EditOperation, type FieldDecl } from '@storystage/ast';
import {
  MARKER_TYPE,
  applyProgramEdits,
  nameInCode,
  objectName,
  objectUses,
  onTheGround,
  type Production,
  type SceneId,
  type SceneRefusal,
  type SceneStep,
} from '@storystage/production';
import { sceneType, withSetup } from '@storystage/staging';
import type { SceneSetup, Transform } from '@storystage/story-api';

type Marker = SceneSetup['markers'][number];

/** A step, with the marker's name after it, or why it can't be. */
export type MarkerStep =
  | { readonly ok: true; readonly step: SceneStep; readonly name: string }
  | { readonly ok: false; readonly refusal: SceneRefusal };

const refuse = (refusal: SceneRefusal): MarkerStep => ({ ok: false, refusal });
const markersOf = (p: Production, scene: SceneId): readonly Marker[] =>
  p.scenes.find((s) => s.id === scene)?.setup.markers ?? [];
const fieldOf = (p: Production, scene: SceneId, name: string): FieldDecl | undefined =>
  sceneType(p, scene)?.fields.find((f) => f.name === name);

/** The program's edits and the set-up's markers after them, as one step. */
function stepOf(
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
  edits: readonly EditOperation[],
  markers: readonly Marker[],
): MarkerStep {
  const applied = applyProgramEdits(p, edits);
  if ('code' in applied) return refuse(applied);
  const production = withSetup({ ...p, program: applied.program }, scene, (setup) => ({
    ...setup,
    markers,
  }));
  return { ok: true, name, step: { label, edits, inverses: applied.inverses, production } };
}

/** The edit that gives the scene's type a field for a marker called `name`. */
const declared = (p: Production, scene: SceneId, name: string, label: string): EditOperation => {
  const type = sceneType(p, scene)!;
  const id = idMinter(p.program)();
  const node: FieldDecl = { id, kind: 'field', name, type: MARKER_TYPE, initial: null };
  return { kind: 'declare', label, parent: type.id, index: type.fields.length, node };
};

/**
 * Adds a marker where the view is: a camera marker, as it keeps the view's turn too. Named
 * `marker1`, `marker2`, … as the first that nothing in the scene has.
 */
export function addMarker(
  p: Production,
  scene: SceneId,
  transform: Transform,
  label: (name: string) => string,
): MarkerStep {
  if (!sceneType(p, scene)) return refuse({ code: 'noSuchScene' });
  const markers = markersOf(p, scene);
  const free = (name: string) =>
    objectName(p, scene, name) === name && !markers.some((m) => m.id === name);
  let n = 1;
  while (!free(`marker${n}`)) n++;
  const name = `marker${n}`;
  const step = label(name);
  return stepOf(
    p,
    scene,
    name,
    step,
    [declared(p, scene, name, step)],
    [...markers, { id: name, transform }],
  );
}

/** Removes a marker. Refused while code goes to it, saying where, as removing an object is. */
export function removeMarker(
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
): MarkerStep {
  const uses = objectUses(p, scene, name);
  if (uses.length > 0) return refuse({ code: 'objectInUse', uses });
  const field = fieldOf(p, scene, name);
  return stepOf(
    p,
    scene,
    name,
    label,
    field ? [{ kind: 'remove', label, node: field.id }] : [],
    markersOf(p, scene).filter((m) => m.id !== name),
  );
}

/**
 * Renames a marker, and the blocks that go to it follow. What's typed is made a name the code can
 * have, as an object's is ("by the door" is `byTheDoor`), or kept if it's one already. Refused, in
 * the editors' own words, if it's no name or something else in the scene has it. With no edits in
 * the step, that was its name already.
 */
export function renameMarker(
  p: Production,
  scene: SceneId,
  was: string,
  typed: string,
  label: string,
): MarkerStep {
  const refused = (code: 'bad_name' | 'name_taken', name?: string) =>
    refuse({ code: 'refused', reason: new EditRefused(code, name).reason });
  const name = nameInCode(typed);
  if (name === null) return refused('bad_name');
  const same = (other: string) => other !== was && other.toLowerCase() === name.toLowerCase();
  const type = sceneType(p, scene);
  if (!type) return refuse({ code: 'noSuchScene' });
  const markers = markersOf(p, scene);
  if (
    [...type.fields, ...type.methods].some((m) => same(m.name)) ||
    markers.some((m) => same(m.id))
  )
    return refused('name_taken', name);
  const field = fieldOf(p, scene, was);
  const edits: EditOperation[] = !field
    ? // A marker made before markers were in the code gets its field now.
      [declared(p, scene, name, label)]
    : name === was
      ? []
      : [{ kind: 'rename', label, node: field.id, name }];
  return stepOf(
    p,
    scene,
    name,
    label,
    edits,
    markers.map((m) => (m.id === was ? { ...m, id: name } : m)),
  );
}

/** A marker's place on the ground and level, or `null` if it's there already. */
export function groundedPlace(at: Transform): Transform | null {
  const to = onTheGround(at);
  const [a, b] = [at.rotation, to.rotation];
  // A turn and its negative are the same way round.
  const alike = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return Math.abs(at.position.y) < 1e-4 && 1 - alike < 1e-8 ? null : to;
}
