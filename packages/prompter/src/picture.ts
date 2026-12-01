/**
 * Where an object starts in the camera's picture (spec 04 section 2.6): the third of the picture
 * it's in, worked out by code so the model needn't work it out from x. In the owner's routed rerun
 * of 30 Nov 2026, Haiku 5.5 told a learner the owl was on the left when it stood on the right.
 */
import type { SceneSetup } from '@storystage/story-api';

export type PictureSide = 'left' | 'middle' | 'right' | 'out of view';

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface Quat extends Vec3 {
  readonly w: number;
}

/**
 * The stage's own lens and picture (`packages/stage`, `ALICE_LENS` and `ASPECT`): a camera with no
 * field of view set is 0.5 / 2π turns tall, and the picture is 16:9. The Prompter doesn't depend on
 * the stage, so they're repeated here.
 */
const STAGE_LENS_TURNS = 0.5 / (2 * Math.PI);
const ASPECT = 16 / 9;

/** `q` applied to `p`, as the stage's `rotate` does. */
function rotate(q: Quat, p: Vec3): Vec3 {
  const ix = q.w * p.x + q.y * p.z - q.z * p.y;
  const iy = q.w * p.y + q.z * p.x - q.x * p.z;
  const iz = q.w * p.z + q.x * p.y - q.y * p.x;
  const iw = -q.x * p.x - q.y * p.y - q.z * p.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
}

/**
 * Which third of `camera`'s picture `point` is in, as the stage draws it. A camera looks along its
 * own +z, and its own +x is the picture's left. Only left and right count: a point above or below
 * the picture still has a side. A point behind the camera, or beyond the picture's left or right
 * edge, is out of view.
 */
export function pictureSide(camera: SceneSetup['camera'], point: Vec3): PictureSide {
  const { position, rotation } = camera.transform;
  const inverse = { x: -rotation.x, y: -rotation.y, z: -rotation.z, w: rotation.w };
  const p = rotate(inverse, {
    x: point.x - position.x,
    y: point.y - position.y,
    z: point.z - position.z,
  });
  if (p.z <= 0) return 'out of view';
  const turns =
    camera.fieldOfViewDegrees === undefined ? STAGE_LENS_TURNS : camera.fieldOfViewDegrees / 360;
  // From +1 at the picture's left edge to -1 at its right.
  const across = p.x / (p.z * Math.tan(turns * Math.PI) * ASPECT);
  if (Math.abs(across) > 1) return 'out of view';
  return across > 1 / 3 ? 'left' : across < -1 / 3 ? 'right' : 'middle';
}
