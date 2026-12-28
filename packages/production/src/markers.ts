/**
 * A scene's markers in its code (format 1.20.0, WP7.21; issue 1393). Each marker of the set-up is
 * a field of the scene's type, of type `Marker`, with the marker's name, so a block can go to it
 * or face it as it can an object.
 */
import {
  idMinter,
  type FieldDecl,
  type Program,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import type { SceneSetup } from '@storystage/story-api';
import type { Scene } from './types.ts';

type Marker = SceneSetup['markers'][number];

/** A marker's type in the code. */
export const MARKER_TYPE: TypeRef = { kind: 'story', name: 'Marker' };

/** Whether a scene's field is one of its markers. */
export const isMarkerField = (field: FieldDecl): boolean =>
  field.initial === null && field.type.kind === 'story' && field.type.name === 'Marker';

/** What a name in the code may be (`docs/spec/01-ast.md`), and how long. */
const NAME = /^\p{L}[\p{L}\p{N}_]*$/u;
const NAME_MAX = 60;

/** Whether the code could have `name` as it is. */
export const isCodeName = (name: string): boolean =>
  NAME.test(name) && [...name].length <= NAME_MAX;

/**
 * Numbers for new ids that are the same each time, so an older film opened twice, or on two
 * devices, gets the same fields with the same ids (mulberry32).
 */
function sameEachTime(): () => number {
  let a = 0x6d61726b;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The next free name after `wanted`, whatever its capitals: `marker2` where something else is
 * `marker1`, and `spot2` where something else is `spot`.
 */
function freeName(wanted: string, taken: ReadonlySet<string>): string {
  const letters = wanted
    .replace(/[^\p{L}\p{N}_]/gu, '')
    .replace(/^[^\p{L}]+/u, '')
    .replace(/\p{N}+$/u, '');
  const base = [...(letters || 'marker')].slice(0, NAME_MAX - 10).join('');
  const lower = new Set([...taken].map((t) => t.toLowerCase()));
  const start = letters === wanted ? 2 : 1;
  for (let n = start; ; n++) if (!lower.has(`${base}${n}`.toLowerCase())) return `${base}${n}`;
}

/** One scene's type and markers, with a field for each marker that hadn't one. */
function sceneWithFields(
  type: TypeDecl,
  markers: readonly Marker[],
  mint: () => FieldDecl['id'],
): { type: TypeDecl; markers: readonly Marker[] } {
  const free = new Set(type.fields.filter(isMarkerField).map((f) => f.name));
  const members = [...type.fields, ...type.methods].map((m) => m.name);
  const taken = new Set([...members, ...markers.map((m) => m.id)]);
  const used = new Set(members);
  const added: FieldDecl[] = [];
  const named = markers.map((marker) => {
    // It has its field already: the first marker of that name does.
    if (free.delete(marker.id)) return marker;
    // Nothing could name a marker in code before, so one may have a name something else has.
    const good = isCodeName(marker.id) && !used.has(marker.id);
    const name = good ? marker.id : freeName(marker.id, taken);
    taken.add(name);
    used.add(name);
    added.push({ id: mint(), kind: 'field', name, type: MARKER_TYPE, initial: null });
    return good ? marker : { ...marker, id: name };
  });
  return added.length === 0
    ? { type, markers }
    : { type: { ...type, fields: [...type.fields, ...added] }, markers: named };
}

/**
 * The program and scenes with a field for each marker that hasn't one. A marker whose name can't
 * be a field's, as an object, a move or a scene variable has it, gets the next free one
 * (`marker3`), in the set-up and the code: no block could use it before, so none names it. What
 * already has its fields is given back as it is.
 */
export function withMarkerFields(
  program: Program,
  scenes: readonly Scene[],
): { readonly program: Program; readonly scenes: readonly Scene[] } {
  if (scenes.every((s) => s.setup.markers.length === 0)) return { program, scenes };
  const mint = idMinter(program, sameEachTime());
  const changed = new Map<string, { type: TypeDecl; markers: readonly Marker[] }>();
  const next = scenes.map((scene) => {
    const type = program.types.find((t) => t.methods.some((m) => m.id === scene.method));
    if (!type || scene.setup.markers.length === 0) return scene;
    const done = sceneWithFields(type, scene.setup.markers, mint);
    if (done.type === type) return scene;
    changed.set(type.id, done);
    return done.markers.every((m, i) => m === scene.setup.markers[i])
      ? scene
      : { ...scene, setup: { ...scene.setup, markers: done.markers } };
  });
  if (changed.size === 0) return { program, scenes };
  return {
    program: { ...program, types: program.types.map((t) => changed.get(t.id)?.type ?? t) },
    scenes: next,
  };
}
