/**
 * How Backstage's models are drawn on an Alice world's first frame (spec 19, section 8; the owner,
 * 28 Dec 2026). The import knows which models the world uses. Only the page can load their sketches
 * to see what shape they are.
 */
import type { BackstageDrawing } from '@storystage/a3p-import/first-frame';
import type { BackstageId } from '@storystage/story-api';
import { sketchAspect } from '../storyboard/sketchItems.ts';
import { sketchShape, type SketchSource } from '../storyboard/sketchSource.tsx';

/** One model's front sketch, or `null` if Backstage has none for it. */
export async function drawingOf(
  source: SketchSource,
  id: BackstageId,
): Promise<BackstageDrawing | null> {
  const item = source.item(id);
  if (item && !item.sketches.some((s) => s.facing === 'front' && !s.pose)) return null;
  const url = source.sketch(id, 'front', null);
  // One that can't be loaded now is still put on the frame, the size of its outline.
  const aspect = (url && (await sketchShape(url))) ?? null;
  return { section: item?.section ?? 'props', aspect: aspect || sketchAspect(id) };
}
