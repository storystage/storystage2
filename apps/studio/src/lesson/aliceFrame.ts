/**
 * What an Alice world's import needs of Backstage's models once it knows which it uses, and only the
 * page can load: how each is drawn on the first frame (spec 19, section 8; the owner, 28 Dec 2026),
 * and its file, for how its joints rest (section 4.4).
 */
import type { BackstageDrawing } from '@storystage/a3p-import/first-frame';
import type { ModelSource } from '@storystage/stage/babylon';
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

/** A model's file, or `null` if it can't be read now: its poses are left to the report. */
export async function modelFileOf(
  source: ModelSource,
  id: BackstageId,
  fetch: typeof globalThis.fetch = globalThis.fetch,
): Promise<Uint8Array | null> {
  try {
    const found = await source.find(id);
    if (!found) return null;
    // A class's own model comes as its bytes, with no address: fetching '' would give the app's page.
    if (found.bytes) return found.bytes;
    if (!found.url) return null;
    const answer = await fetch(found.url);
    return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
