/**
 * Each guided film step's check (decision 0077): what D's `check` says in plain words, read from
 * the film and the screen. A check is true now (`now`), or of a value that has changed since the
 * step began (`changed`): film 1's shot is already Medium on a new frame, so its step looks for a
 * change, and the step card remembers one it saw, even if the learner changed it back.
 */
import type { Frame, Production, SceneCard, SceneId } from '@storystage/production';
import type { Mode } from '@storystage/ui';

/** What a check can look at: the film, and which mode is showing. */
export interface LearnView {
  readonly production: Production;
  readonly mode: Mode;
}

export type StepCheck =
  | { readonly kind: 'now'; readonly test: (v: LearnView) => boolean }
  | { readonly kind: 'changed'; readonly value: (v: LearnView) => unknown };

/** Whether `check` passes now; `seen` is a change the card saw while the step was open. */
export function passes(check: StepCheck, now: LearnView, start: LearnView, seen = false): boolean {
  if (check.kind === 'now') return check.test(now);
  return seen || changedFrom(check, now, start);
}

/** Whether a `changed` check's value differs now from the step's start. */
export const changedFrom = (check: StepCheck, now: LearnView, start: LearnView): boolean =>
  check.kind === 'changed' &&
  JSON.stringify(check.value(now)) !== JSON.stringify(check.value(start));

const filled = (s: string | undefined) => (s ?? '').trim() !== '';

/** Scene 1: the first in the running order. */
const sceneOne = (p: Production): SceneId | null => p.manifest.runningOrder[0]?.scene ?? null;
const cardOf = (p: Production, scene: SceneId | null): SceneCard | undefined =>
  p.storyboard.cards.find((c) => c.id === scene);
const firstFrame = (p: Production, scene: SceneId | null): Frame | undefined =>
  p.frames.filter((f) => f.scene === scene).sort((a, b) => a.order - b.order)[0];

const now = (test: (v: LearnView) => boolean): StepCheck => ({ kind: 'now', test });
const inScene1 = (test: (p: Production, scene: SceneId) => boolean) =>
  now(({ production: p }) => {
    const scene = sceneOne(p);
    return scene !== null && test(p, scene);
  });

/** Each film's checks, by step id, as D's `check` words them. */
export const CHECKS: Readonly<Record<string, Readonly<Record<string, StepCheck>>>> = {
  'first-frame': {
    'open-storyboard': now((v) => v.mode === 'storyboard'),
    title: now((v) => filled(v.production.manifest.title)),
    logline: now((v) => filled(v.production.storyboard.logline)),
    synopsis: now((v) => filled(v.production.storyboard.synopsis)),
    'add-scene': now((v) => v.production.storyboard.cards.length > 0),
    heading: inScene1((p, s) => filled(cardOf(p, s)?.heading)),
    cast: inScene1((p, s) => (cardOf(p, s)?.cast.length ?? 0) > 0),
    'add-frame': inScene1((p, s) => firstFrame(p, s) !== undefined),
    sketch: inScene1((p, s) => {
      const cast = cardOf(p, s)?.cast ?? [];
      return (firstFrame(p, s)?.sketches ?? []).some((k) => cast.includes(k.item));
    }),
    shot: {
      kind: 'changed',
      value: ({ production: p }) => firstFrame(p, sceneOne(p))?.shot ?? null,
    },
    caption: inScene1((p, s) => filled(firstFrame(p, s)?.caption)),
  },
};
