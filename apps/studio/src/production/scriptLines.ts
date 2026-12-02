/**
 * The palette's "from the script" (spec 06, 4.1; the owner's choices of 2 Dec 2026): a scene's
 * dialogue lines, in script order, each with its character's name as the script writes it. The
 * palette makes each a speak line said by that character where the scene has an object of that
 * name (story-api's `speakerOf`), else by the palette's object. Action lines aren't said.
 */
import type { Production, SceneId } from '@storystage/production';
import type { PaletteLine } from '@storystage/story-api/editing';

export function paletteLines(script: Production['script'], scene: SceneId): PaletteLine[] {
  return script.flatMap((l) =>
    l.scene === scene && l.kind === 'dialogue' && l.character
      ? [{ id: l.id, speaker: l.character, words: l.text }]
      : [],
  );
}
