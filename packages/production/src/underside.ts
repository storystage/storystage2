/**
 * Where a scene's object touches the ground (format 1.21.0). A model stands on its origin, and a
 * ball or a ring has its own at its centre (`originHeight`).
 */
import {
  originHeight,
  type SceneObjectSetup,
  type Transform,
  type Vec3,
} from '@storystage/story-api';

/** `up` metres from `t`'s place, along its own way up. */
export function above({ position, rotation: q }: Transform, up: number): Vec3 {
  if (up === 0) return position;
  return {
    x: position.x + 2 * (q.x * q.y - q.w * q.z) * up,
    y: position.y + (1 - 2 * (q.x * q.x + q.z * q.z)) * up,
    z: position.z + 2 * (q.y * q.z + q.w * q.x) * up,
  };
}

/** The middle of the underside of a model that's at `transform`: its own underside, however it's turned. */
export const underside = (model: SceneObjectSetup['model'], transform: Transform): Vec3 =>
  above(transform, -originHeight(model) * transform.scale.y);
