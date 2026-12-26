/**
 * Whether Look around's view went closer from one place to the next (guided film 6's Zoom in, a
 * wheel or a pinch): on ahead, the way it was looking, without turning. A slide goes across.
 */
import type { Transform } from '@storystage/story-api';

export function movedCloser(from: Transform, to: Transform): boolean {
  const { x, y, z, w } = from.rotation;
  const r = to.rotation;
  // A turn and its negative are the same way round.
  if (Math.abs(x * r.x + y * r.y + z * r.z + w * r.w) < 1 - 1e-6) return false;
  // The way it looks: +Z, turned.
  const ahead = { x: 2 * (x * z + w * y), y: 2 * (y * z - w * x), z: 1 - 2 * (x * x + y * y) };
  const by = (k: 'x' | 'y' | 'z') => to.position[k] - from.position[k];
  return by('x') * ahead.x + by('y') * ahead.y + by('z') * ahead.z > 1e-4;
}
