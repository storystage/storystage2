/**
 * Rain and snow in the Room backdrop (issue #1242; spec 21 section 4.2): they stay outside, and the
 * room has no windows, so a scene that uses them there says why none is seen.
 */
import { childrenOf, type AstNode } from '@storystage/ast';
import type { Production, SceneId } from '@storystage/production';
import { inRoom } from '@storystage/stage';

export type WeatherOutside = 'rain' | 'snow' | 'both';

/**
 * The weather a scene's blocks use that its room keeps out, or null when there's none, or it can be
 * seen: from outside the room, it falls round it. Goes by where the scene's camera starts.
 */
export function weatherOutside(p: Production, scene: SceneId): WeatherOutside | null {
  const s = p.scenes.find((x) => x.id === scene);
  if (!s || !inRoom(s.setup.backdrop, s.setup.camera.transform.position)) return null;
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === s.method));
  if (!type) return null;
  const used = new Set<string>();
  const look = (n: AstNode): void => {
    // A block that's switched off changes nothing.
    if ('enabled' in n && n.enabled === false) return;
    if (n.kind === 'enum' && n.type === 'Weather') used.add(n.value);
    for (const child of childrenOf(n)) look(child.node);
  };
  look(type);
  if (used.has('rain')) return used.has('snow') ? 'both' : 'rain';
  return used.has('snow') ? 'snow' : null;
}
