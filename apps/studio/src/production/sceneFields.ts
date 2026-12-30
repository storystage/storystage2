/**
 * Adding, renaming and removing what a scene has by name beside its objects: its markers (7.21)
 * and its tracks (27.3). Each is a field in the scene's type and an entry in its set-up, so that
 * blocks can use it, as a scene object is (`objects.ts` in the production package). Each of these
 * changes both as one step, for `studio.step`.
 */
import {
  EditRefused,
  idMinter,
  type EditOperation,
  type FieldDecl,
  type TypeRef,
} from '@storystage/ast';
import {
  applyProgramEdits,
  nameInCode,
  objectName,
  objectUses,
  type Production,
  type SceneId,
  type SceneRefusal,
  type SceneStep,
} from '@storystage/production';
import { sceneType, withSetup } from '@storystage/staging';
import type { SceneSetup } from '@storystage/story-api';

/** What sets one kind apart: its type in the code, and its list in the set-up. */
export interface FieldKind<T extends { readonly id: string }> {
  /** What a new one is called, before its number: `marker1`. */
  readonly called: string;
  readonly type: TypeRef;
  readonly read: (setup: SceneSetup) => readonly T[];
  readonly write: (setup: SceneSetup, list: readonly T[]) => SceneSetup;
}

/** A step, with the thing's name after it, or why it can't be. */
export type NamedStep =
  | { readonly ok: true; readonly step: SceneStep; readonly name: string }
  | { readonly ok: false; readonly refusal: SceneRefusal };

const refuse = (refusal: SceneRefusal): NamedStep => ({ ok: false, refusal });
const fieldOf = (p: Production, scene: SceneId, name: string): FieldDecl | undefined =>
  sceneType(p, scene)?.fields.find((f) => f.name === name);
function listOf<T extends { readonly id: string }>(
  kind: FieldKind<T>,
  p: Production,
  scene: SceneId,
): readonly T[] {
  const setup = p.scenes.find((s) => s.id === scene)?.setup;
  return setup ? kind.read(setup) : [];
}

/** The program's edits and the set-up's list after them, as one step. */
function stepOf<T extends { readonly id: string }>(
  kind: FieldKind<T>,
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
  edits: readonly EditOperation[],
  list: readonly T[],
): NamedStep {
  const applied = applyProgramEdits(p, edits);
  if ('code' in applied) return refuse(applied);
  const production = withSetup({ ...p, program: applied.program }, scene, (setup) =>
    kind.write(setup, list),
  );
  return { ok: true, name, step: { label, edits, inverses: applied.inverses, production } };
}

/** The edit that gives the scene's type a field called `name`. */
function declared(
  { type: of }: { readonly type: TypeRef },
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
): EditOperation {
  const type = sceneType(p, scene)!;
  const id = idMinter(p.program)();
  const node: FieldDecl = { id, kind: 'field', name, type: of, initial: null };
  return { kind: 'declare', label, parent: type.id, index: type.fields.length, node };
}

/** Adds one, named `marker1`, `marker2`, … as the first that nothing in the scene has. */
export function addNamed<T extends { readonly id: string }>(
  kind: FieldKind<T>,
  p: Production,
  scene: SceneId,
  make: (name: string) => T,
  label: (name: string) => string,
): NamedStep {
  if (!sceneType(p, scene)) return refuse({ code: 'noSuchScene' });
  const list = listOf(kind, p, scene);
  const free = (name: string) =>
    objectName(p, scene, name) === name && !list.some((m) => m.id === name);
  let n = 1;
  while (!free(`${kind.called}${n}`)) n++;
  const name = `${kind.called}${n}`;
  const step = label(name);
  const edits = [declared(kind, p, scene, name, step)];
  return stepOf(kind, p, scene, name, step, edits, [...list, make(name)]);
}

/** Removes one. Refused while code uses it, saying where, as removing an object is. */
export function removeNamed<T extends { readonly id: string }>(
  kind: FieldKind<T>,
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
): NamedStep {
  const uses = objectUses(p, scene, name);
  if (uses.length > 0) return refuse({ code: 'objectInUse', uses });
  const field = fieldOf(p, scene, name);
  return stepOf(
    kind,
    p,
    scene,
    name,
    label,
    field ? [{ kind: 'remove', label, node: field.id }] : [],
    listOf(kind, p, scene).filter((m) => m.id !== name),
  );
}

/**
 * Renames one, and the blocks that use it follow. What's typed is made a name the code can have,
 * as an object's is ("by the door" is `byTheDoor`), or kept if it's one already. Refused, in the
 * editors' own words, if it's no name or something else in the scene has it. With no edits in the
 * step, that was its name already.
 */
export function renameNamed<T extends { readonly id: string }>(
  kind: FieldKind<T>,
  p: Production,
  scene: SceneId,
  was: string,
  typed: string,
  label: string,
): NamedStep {
  const refused = (code: 'bad_name' | 'name_taken', name?: string) =>
    refuse({ code: 'refused', reason: new EditRefused(code, name).reason });
  const name = nameInCode(typed);
  if (name === null) return refused('bad_name');
  const same = (other: string) => other !== was && other.toLowerCase() === name.toLowerCase();
  const type = sceneType(p, scene);
  if (!type) return refuse({ code: 'noSuchScene' });
  const list = listOf(kind, p, scene);
  if ([...type.fields, ...type.methods].some((m) => same(m.name)) || list.some((m) => same(m.id)))
    return refused('name_taken', name);
  const field = fieldOf(p, scene, was);
  const edits: EditOperation[] = !field
    ? // A marker made before markers were in the code gets its field now.
      [declared(kind, p, scene, name, label)]
    : name === was
      ? []
      : [{ kind: 'rename', label, node: field.id, name }];
  return stepOf(
    kind,
    p,
    scene,
    name,
    label,
    edits,
    list.map((m) => (m.id === was ? { ...m, id: name } : m)),
  );
}
