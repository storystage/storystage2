/**
 * Items the stage draws a soft glow round (the owner, 22 Dec 2026; decision 0093, WP26.2): the
 * manifest's `glows`, from a source list's own `glows` or a globe that lights itself (the Sun).
 */
import type { Document } from '@gltf-transform/core';
import type { SourceItem } from './sources.ts';

export function isGlowing(item: Pick<SourceItem, 'glows' | 'globe'>): boolean {
  return item.glows === true || item.globe?.glow === true;
}

/** What's wrong with a model marked to glow, or null: some surface must light itself. */
export function glowProblem(doc: Document): string | null {
  const lit = doc
    .getRoot()
    .listMaterials()
    .some((m) => m.getEmissiveFactor().some((c) => c > 0));
  return lit ? null : 'glows, but no surface of its model lights itself.';
}
