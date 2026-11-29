/**
 * What a guided film's checks see on the screen that isn't in the film (decision 0077): whose
 * blocks the Code editor shows, Blocks or Tiles, and how often Rehearse and the rough cut have run.
 * The Code editor, the scene view and the Screening room report here, and `useGuide` reads it, so
 * Learn needs no props threaded through them. One studio a page, so one store.
 */
import type { NodeId } from '@storystage/ast';
import type { EditorId } from '@storystage/editor-contract';
import type { SceneId } from '@storystage/production';
import { useEffect, useSyncExternalStore } from 'react';

export interface Screen {
  /** The Code editor's Blocks for, in its scene: a character's field, or `null` for the scene. */
  readonly blocksFor: { readonly scene: SceneId; readonly field: NodeId | null } | null;
  /** Blocks or Tiles, while the Code editor is showing. */
  readonly editor: EditorId | null;
  /** How many times Rehearse has started, by scene. */
  readonly rehearsed: Readonly<Record<string, number>>;
  /** How many times the rough cut has started playing. */
  readonly played: number;
}

export const NO_SCREEN: Screen = { blocksFor: null, editor: null, rehearsed: {}, played: 0 };

let now: Screen = NO_SCREEN;
const listeners = new Set<() => void>();
const set = (next: Screen) => {
  now = next;
  for (const l of listeners) l();
};

export const screenSignals = {
  get: (): Screen => now,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** The Code editor's Blocks for and editor, or `null` as it closes. */
  editor(shown: Pick<Screen, 'blocksFor' | 'editor'> | null): void {
    set({ ...now, blocksFor: shown?.blocksFor ?? null, editor: shown?.editor ?? null });
  },
  rehearsed(scene: SceneId): void {
    set({ ...now, rehearsed: { ...now.rehearsed, [scene]: (now.rehearsed[scene] ?? 0) + 1 } });
  },
  played(): void {
    set({ ...now, played: now.played + 1 });
  },
  /** For tests. */
  reset(): void {
    set(NO_SCREEN);
  },
};

export const useScreen = (): Screen =>
  useSyncExternalStore(screenSignals.subscribe, screenSignals.get);

/**
 * Show me where's way into a palette the page can't scroll: Blocks draws its palette in Blockly's
 * flyout, which scrolls by Blockly, so the Code editor offers its `revealInPalette` here while it
 * shows Blocks. It says whether it brought `el` into view.
 */
type Revealer = (el: Element) => boolean;
let revealer: Revealer | null = null;

export const palettes = {
  /** The Code editor's, while it shows Blocks. */
  set(next: Revealer): void {
    revealer = next;
  },
  /** As that editor goes: only its own, since the next may already be in. */
  unset(was: Revealer): void {
    if (revealer === was) revealer = null;
  },
  /** Brings `el` into its palette's view, if a palette has it. */
  reveal(el: Element): boolean {
    return revealer?.(el) ?? false;
  },
};

/** The Code editor's report: what it shows while it's open, nothing once it closes. */
export function useReportEditor(
  scene: SceneId | null,
  field: NodeId | null,
  editor: EditorId | null,
): void {
  useEffect(() => {
    if (scene === null || editor === null) return;
    screenSignals.editor({ blocksFor: { scene, field }, editor });
    return () => screenSignals.editor(null);
  }, [scene, field, editor]);
}
