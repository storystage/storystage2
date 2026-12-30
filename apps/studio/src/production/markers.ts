/**
 * Adding, renaming and removing a scene's markers (`07-ux.md` section 7.2; workplan 7.21), each as
 * one step (`sceneFields.ts`). Moving one changes only the set-up (`withMarker`).
 */
import { MARKER_TYPE, onTheGround, type Production, type SceneId } from '@storystage/production';
import type { SceneSetup, Transform } from '@storystage/story-api';
import {
  addNamed,
  removeNamed,
  renameNamed,
  type FieldKind,
  type NamedStep,
} from './sceneFields.ts';

/** A step, with the marker's name after it, or why it can't be. */
export type MarkerStep = NamedStep;

const MARKERS: FieldKind<SceneSetup['markers'][number]> = {
  called: 'marker',
  type: MARKER_TYPE,
  read: (setup) => setup.markers,
  write: (setup, markers) => ({ ...setup, markers }),
};

/** Adds a marker where the view is: a camera marker, as it keeps the view's turn too. */
export const addMarker = (
  p: Production,
  scene: SceneId,
  transform: Transform,
  label: (name: string) => string,
): MarkerStep => addNamed(MARKERS, p, scene, (id) => ({ id, transform }), label);

/** Removes a marker. Refused while code goes to it. */
export const removeMarker = (
  p: Production,
  scene: SceneId,
  name: string,
  label: string,
): MarkerStep => removeNamed(MARKERS, p, scene, name, label);

/** Renames a marker, and the blocks that go to it follow. */
export const renameMarker = (
  p: Production,
  scene: SceneId,
  was: string,
  typed: string,
  label: string,
): MarkerStep => renameNamed(MARKERS, p, scene, was, typed, label);

/** A marker's place on the ground and level, or `null` if it's there already. */
export function groundedPlace(at: Transform): Transform | null {
  const to = onTheGround(at);
  const [a, b] = [at.rotation, to.rotation];
  // A turn and its negative are the same way round.
  const alike = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return Math.abs(at.position.y) < 1e-4 && 1 - alike < 1e-8 ? null : to;
}
