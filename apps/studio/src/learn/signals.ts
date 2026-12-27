/**
 * What a guided film's checks see on the screen that isn't in the film (decision 0077): whose
 * blocks the Code editor shows, Blocks or Tiles, and how often Rehearse and the rough cut have run;
 * and, the other way, where Show me where wants a block dropped (`dropHints`).
 * The Code editor, the scene view and the Screening room report here, and `useGuide` reads it, so
 * Learn needs no props threaded through them. One studio a page, so one store.
 */
import type { NodeId } from '@storystage/ast';
import type { DropHint, EditorId } from '@storystage/editor-contract';
import type { SceneId } from '@storystage/production';
import { useEffect, useSyncExternalStore } from 'react';

export interface Screen {
  /** The Code editor's Blocks for, in its scene: a character's field, or `null` for the scene. */
  readonly blocksFor: { readonly scene: SceneId; readonly field: NodeId | null } | null;
  /** Blocks or Tiles, while the Code editor is showing. */
  readonly editor: EditorId | null;
  /** The scene view, while it's showing: Look around, or Camera view. */
  readonly view: { readonly scene: SceneId; readonly looking: boolean } | null;
  /** How many times Look around's view has been moved, by scene. */
  readonly lookedAround: Readonly<Record<string, number>>;
  /** How many of those moves went closer to what it looks at, by scene. */
  readonly wentCloser: Readonly<Record<string, number>>;
  /** How many times Rehearse has started, by scene. */
  readonly rehearsed: Readonly<Record<string, number>>;
  /** How many times the rough cut has started playing. */
  readonly played: number;
  /** How many times the rough cut has come to wait for the viewer, by scene. */
  readonly waited: Readonly<Record<string, number>>;
  /** How many times its picture was clicked while it waited, by scene. */
  readonly answered: Readonly<Record<string, number>>;
}

export const NO_SCREEN: Screen = {
  blocksFor: null,
  editor: null,
  view: null,
  lookedAround: {},
  wentCloser: {},
  rehearsed: {},
  played: 0,
  waited: {},
  answered: {},
};

const oneMore = (counts: Readonly<Record<string, number>>, scene: SceneId) => ({
  ...counts,
  [scene]: (counts[scene] ?? 0) + 1,
});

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
  /** The scene view's Look around or Camera view, or `null` as it goes. */
  view(shown: Screen['view']): void {
    set({ ...now, view: shown });
  },
  lookedAround(scene: SceneId): void {
    set({ ...now, lookedAround: oneMore(now.lookedAround, scene) });
  },
  wentCloser(scene: SceneId): void {
    set({ ...now, wentCloser: oneMore(now.wentCloser, scene) });
  },
  rehearsed(scene: SceneId): void {
    set({ ...now, rehearsed: oneMore(now.rehearsed, scene) });
  },
  played(): void {
    set({ ...now, played: now.played + 1 });
  },
  waited(scene: SceneId): void {
    set({ ...now, waited: oneMore(now.waited, scene) });
  },
  answered(scene: SceneId): void {
    set({ ...now, answered: oneMore(now.answered, scene) });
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

/**
 * Show me where's drop target (Direction A 13b): where the step's block goes in the code, which
 * the Code editor showing draws (`CodeEditor.dropHint`), Blocks or Tiles, as it opens and as Learn
 * changes it. `null` draws none.
 */
let hint: DropHint | null = null;
const hintListeners = new Set<() => void>();
const sameHint = (a: DropHint | null, b: DropHint | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.words === b.words &&
    a.at.parent === b.at.parent &&
    a.at.slot === b.at.slot &&
    a.at.index === b.at.index);

export const dropHints = {
  get: (): DropHint | null => hint,
  subscribe(listener: () => void): () => void {
    hintListeners.add(listener);
    return () => hintListeners.delete(listener);
  },
  /** Learn's, as Show me where is pressed and as its step moves on; the same place is no change. */
  set(next: DropHint | null): void {
    if (sameHint(hint, next)) return;
    hint = next;
    for (const l of hintListeners) l();
  },
};

export const useDropHint = (): DropHint | null =>
  useSyncExternalStore(dropHints.subscribe, dropHints.get);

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
