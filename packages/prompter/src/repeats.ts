/**
 * Repeating several steps (`docs/spec/04-prompter.md` section 6.8): a `repeat` step holds the
 * `holds` steps right after it, as a count block holds the blocks under it. These are the rules
 * every edit keeps, worked out on the steps alone, so the panel (S5 draws it) and its tests read
 * the same answers: which repeat holds a step, how far a repeat can reach, and what a move or a
 * delete does to `holds`. An `if` and an `otherwise` hold steps by the same rules (section 6.13;
 * `decisions.ts` has their chains).
 */
import { PLAN_LIMITS } from '@storystage/production';
import {
  DECISION_WORDS,
  afterDecision,
  asks,
  carriedBy,
  coversToo,
  holdsSteps,
  isDecision,
  nextPart,
  partsFrom,
} from './decisions.ts';
import type { PlanStep } from './plans.ts';

/** The words the panel says when an edit is refused, or changes more than it was asked to. */
export const PLAN_EDIT_WORDS = {
  cantHold: 'A repeat can only hold steps that are blocks.',
  repeatGone: 'The repeat had no steps left, so it’s gone too.',
  cantRepeat: 'A step inside a repeat can’t repeat on its own as well.',
  cantBeFirst:
    'The first step inside a repeat can’t happen at the same time as the step before it.',
  notTogether:
    'The first step inside a repeat can’t happen at the same time as the step before it, so now it doesn’t.',
} as const;

/** What an edit or the plan check says about a step inside `holder`, by what kind of step it is. */
export function holderWords(holder: PlanStep) {
  const nest = (s: PlanStep) => (s.kind === 'repeat' ? 'A repeat' : 'An “If”');
  if (holder.kind === 'repeat')
    return {
      cantHold: PLAN_EDIT_WORDS.cantHold,
      gone: PLAN_EDIT_WORDS.repeatGone,
      cantRepeat: PLAN_EDIT_WORDS.cantRepeat,
      cantBeFirst: PLAN_EDIT_WORDS.cantBeFirst,
      notTogether: PLAN_EDIT_WORDS.notTogether,
      cantNest: (s: PlanStep) =>
        `${nest(s)} can’t go inside ${s.kind === 'repeat' ? 'another' : 'a'} repeat yet.`,
    };
  const name = holder.kind === 'if' ? '“If”' : '“Otherwise”';
  const first = `The first step inside an ${name} can’t happen at the same time as the step before it`;
  return {
    cantHold: `This step doesn’t use a block, so it can’t go inside an ${name}.`,
    gone: `The ${name} had no steps left, so it’s gone too.`,
    cantRepeat: `A step inside an ${name} can’t repeat on its own as well.`,
    cantBeFirst: `${first}.`,
    notTogether: `${first}, so now it doesn’t.`,
    cantNest: (s: PlanStep) =>
      `${nest(s)} can’t go inside ${s.kind === 'repeat' ? `an ${name}` : 'another “If”'} yet.`,
  };
}

/** What a plan edit did: whether it changed the plan, and any words to announce. */
export interface PlanEdit {
  readonly ok: boolean;
  readonly words?: string;
}

/** `addRepeat`'s answer: also where the new repeat step is, to open Change step on it. */
export type AddRepeat = PlanEdit & { readonly index?: number };

/** What an edit gives back: the new steps, or none when it's refused. */
export interface StepsEdit {
  readonly steps: PlanStep[] | null;
  readonly words?: string;
  /** The places of steps whose values the edit changed, so their words are written again. */
  readonly rewrite?: readonly number[];
}

/** A step that can go inside a repeat, an `if` or an `otherwise`: a block step. */
export const holdable = (step: PlanStep): boolean => step.kind === 'do' || step.kind === 'set';

/** A step Steps inside can take in as it is: a block step that doesn't repeat on its own. */
const fitsInside = (step: PlanStep): boolean => holdable(step) && step.repeat <= 1;

/** For each step, the index of the step that holds it (a repeat, an `if` or an `otherwise`), or null. */
export function heldBy(steps: readonly PlanStep[]): (number | null)[] {
  const held: (number | null)[] = steps.map(() => null);
  steps.forEach((s, i) => {
    if (!holdsSteps(s)) return;
    for (let j = i + 1; j <= i + s.holds && j < steps.length; j++) held[j] ??= i;
  });
  return held;
}

/**
 * For a step that holds others, the most its Steps inside can be: the run of block steps right
 * after it, up to one that repeats on its own. An `if` with an `otherwise` after it can only be as
 * it is, as nothing stands between a chain's parts (`repeatFits`).
 * Null for any other step.
 */
export function stepsInsideMax(steps: readonly PlanStep[]): (number | null)[] {
  return steps.map((s, i) => {
    if (!holdsSteps(s)) return null;
    let n = 0;
    while (i + 1 + n < steps.length && fitsInside(steps[i + 1 + n]!)) n++;
    return n;
  });
}

/** Whether Repeat…, beside Add a step, is offered: the last step is a block that no repeat holds. */
export function canRepeat(steps: readonly PlanStep[]): boolean {
  const last = steps.length - 1;
  return (
    last >= 0 &&
    holdable(steps[last]!) &&
    heldBy(steps)[last] === null &&
    steps.length < PLAN_LIMITS.steps
  );
}

/** A `repeat` step holding the given number of steps, with no words yet. */
export function repeatStep(times = 2, holds = 1): PlanStep {
  return {
    words: '',
    kind: 'repeat',
    actor: '',
    action: '',
    target: '',
    details: [],
    line: '',
    sketch: '',
    together: false,
    repeat: times,
    holds,
    why: '',
  };
}

/**
 * Repeat…: "Repeat 2 times:" put before the last step, holding it. A last step that repeats on
 * its own hands its times to the repeat, so it still runs as often. One that was together no
 * longer is, as the first inside.
 */
export function addRepeat(steps: readonly PlanStep[]): StepsEdit {
  if (!canRepeat(steps)) return { steps: null };
  const next = [...steps];
  const last = next.length - 1;
  const own = next[last]!.repeat;
  if (own > 1) next[last] = { ...next[last]!, repeat: 1 };
  next.splice(last, 0, repeatStep(own > 1 ? own : 2));
  const edit = freeFirst(next);
  return own > 1 ? { ...edit, rewrite: [...new Set([last + 1, ...(edit.rewrite ?? [])])] } : edit;
}

/**
 * An edit's steps with none together that can't be, saying so if one was: the first inside a
 * repeat or a decision, or one straight after a decision.
 */
function freeFirst(steps: PlanStep[], said?: string): StepsEdit {
  const rewrite: number[] = [];
  const freed = new Set<string>();
  const held = heldBy(steps);
  held.forEach((holder, i) => {
    if (!steps[i]!.together) return;
    if (holder !== null && holder === i - 1) freed.add(holderWords(steps[holder]!).notTogether);
    else if (afterDecision(steps, held, i)) freed.add(DECISION_WORDS.notTogether);
    else return;
    steps[i] = { ...steps[i]!, together: false };
    rewrite.push(i);
  });
  const words = [said, ...freed].filter(Boolean).join(' ');
  return { steps, ...(words ? { words } : {}), ...(rewrite.length > 0 ? { rewrite } : {}) };
}

/**
 * The step whose held steps sit at `at` in `steps` (between it and its last), or null. Nothing can
 * stand between a chain's parts, so just above an `otherwise` is inside the part before it.
 */
function rangeAt(steps: readonly PlanStep[], at: number): number | null {
  for (let r = 0; r < steps.length; r++) {
    const s = steps[r]!;
    if (holdsSteps(s) && r < at && (at <= r + s.holds || nextPart(steps, r) === at)) return r;
  }
  return null;
}

const withHolds = (steps: PlanStep[], at: number, holds: number) => {
  steps[at] = { ...steps[at]!, holds };
};

/**
 * Moves a step to `to`, its place in the plan after the move. A repeat moves with the steps it
 * holds. A block step dropped between a repeat and its last held step goes inside; a held step
 * moved out leaves. A step that can't be held, or a repeat, can't be dropped inside a repeat,
 * nor can one that repeats on its own, nor a together one as the first inside. A step left first
 * inside by the move is no longer together. An `if` moves with its whole chain, and an `otherwise`
 * doesn't move by itself (section 6.13).
 */
export function moveStep(steps: readonly PlanStep[], from: number, to: number): StepsEdit {
  const edit = moved(steps, from, to);
  if (edit.steps === null) return edit;
  const step = steps[from]!;
  const at = edit.steps.indexOf(step);
  const holder = heldBy(edit.steps)[at];
  // The moved step itself is refused, rather than changed: it's the one the learner is holding.
  if (holder !== null && holder !== undefined) {
    const words = holderWords(edit.steps[holder]!);
    if (step.repeat > 1) return { steps: null, words: words.cantRepeat };
    if (step.together && holder === at - 1) return { steps: null, words: words.cantBeFirst };
  } else if (step.together && afterDecision(edit.steps, heldBy(edit.steps), at))
    return { steps: null, words: DECISION_WORDS.cantBeTogether };
  return freeFirst(edit.steps, edit.words);
}

/** A move on the places and `holds` alone. */
function moved(steps: readonly PlanStep[], from: number, to: number): StepsEdit {
  const moving = steps[from];
  if (moving === undefined || to < 0) return { steps: null };
  if (moving.kind === 'otherwise') return { steps: null, words: DECISION_WORDS.stays };
  const held = heldBy(steps);
  const size = 1 + carriedBy(steps, from);
  const group = steps.slice(from, from + size);
  const rest = [...steps.slice(0, from), ...steps.slice(from + size)];
  let words: string | undefined;

  // A held step's holder comes before it, so it keeps its place in `rest`.
  const holder = holdsSteps(moving) ? null : held[from]!;
  let emptied: number | null = null;
  if (holder !== null) {
    const left = rest[holder]!.holds - 1;
    // Moved within its own holder, to anywhere from its first place to its last: still inside.
    if (to > holder && to <= holder + left + 1) {
      rest.splice(to, 0, ...group);
      return changed(steps, rest) ? { steps: rest } : { steps: null };
    }
    withHolds(rest, holder, left);
    if (left === 0) {
      if (rest[holder]!.kind === 'if' && nextPart(steps, holder) !== null)
        return { steps: null, words: DECISION_WORDS.needsOne };
      emptied = holder;
    }
  }
  if (to > rest.length) return { steps: null };

  // Worked out before an emptied holder goes, as it can be what the place is measured by.
  const inside = rangeAt(rest, to);
  if (inside !== null) {
    if (holdsSteps(moving) || !holdable(moving))
      return { steps: null, words: holderWords(rest[inside]!).cantHold };
    withHolds(rest, inside, rest[inside]!.holds + 1);
  }
  // Moved out: a holder with nothing left goes.
  if (emptied !== null) {
    if (emptied < to) to--;
    // The steps going in above it move what follows it down.
    words = removeEmptied(rest, emptied, to <= emptied ? group.length : 0);
  }
  rest.splice(to, 0, ...group);
  if (!changed(steps, rest)) return { steps: null };
  return words ? { steps: rest, words } : { steps: rest };
}

/**
 * Takes out a holder with nothing left inside, and says so. When a question goes from above a
 * plain "Otherwise", that covers its answers too: it's named by its number once `above` more steps
 * have gone in before it.
 */
function removeEmptied(steps: PlanStep[], at: number, above = 0): string {
  const step = steps[at]!;
  const next = nextPart(steps, at);
  const covers = step.kind === 'otherwise' && next !== null && !asks(steps[next]!);
  steps.splice(at, 1);
  return [holderWords(step).gone, ...(covers ? [coversToo(at + above)] : [])].join(' ');
}

/** Whether an edit changed anything: another length, or any step in another place or form. */
const changed = (before: readonly PlanStep[], after: readonly PlanStep[]) =>
  before.length !== after.length || after.some((s, i) => s !== before[i]);

/**
 * Deletes a step. A repeat's held steps stay, no longer held. A held step leaves its holder one
 * fewer, and the holder goes too when it holds nothing then.
 *
 * An `if` on its own goes as a repeat does. With an `otherwise`, its own steps stay and the rest of
 * the chain goes; an `otherwise` goes with its steps (section 6.13). `askBeforeDelete` has what to
 * ask first.
 */
export function deleteStep(steps: readonly PlanStep[], index: number): StepsEdit {
  const step = steps[index];
  if (step === undefined) return { steps: null };
  if (step.kind === 'otherwise')
    return freeFirst(steps.filter((_, i) => i < index || i > index + step.holds));
  if (step.kind === 'if') {
    const own = index + step.holds;
    if (partsFrom(steps, index).length > 1) {
      const last = index + carriedBy(steps, index);
      return freeFirst(steps.filter((_, i) => i !== index && (i <= own || i > last)));
    }
    return freeFirst(
      steps.filter((_, i) => i !== index),
      `Step ${index + 1} deleted. The ${step.holds > 1 ? 'steps' : 'step'} inside it will always happen.`,
    );
  }
  const holder = step.kind === 'repeat' ? null : heldBy(steps)[index]!;
  const next = steps.filter((_, i) => i !== index);
  if (holder === null) return freeFirst(next);
  const left = next[holder]!.holds - 1;
  if (left === 0 && steps[holder]!.kind === 'if' && nextPart(steps, holder) !== null)
    return { steps: null, words: DECISION_WORDS.needsOne };
  withHolds(next, holder, left);
  return freeFirst(next, left > 0 ? undefined : removeEmptied(next, holder));
}

/**
 * The place a new step goes, asked to go at `at`: after a repeat or a chain, not inside one.
 */
export function placeToAdd(steps: readonly PlanStep[], at: number): number {
  const place = Math.min(at, steps.length);
  for (let i = 0; i < place; i++) {
    const end = i + carriedBy(steps, i);
    if (place <= end) return end + 1;
  }
  return place;
}

/** Whether a repeat's How many times, or a holder's Steps inside, are within their limits. */
export function repeatFits(steps: readonly PlanStep[], index: number, step: PlanStep): boolean {
  if (!holdsSteps(step)) return true;
  const most = stepsInsideMax(steps)[index] ?? 0;
  if (isDecision(step))
    return (
      Number.isInteger(step.holds) &&
      step.holds >= 1 &&
      step.holds <= most &&
      (nextPart(steps, index) === null || step.holds === steps[index]!.holds)
    );
  return (
    Number.isInteger(step.repeat) &&
    step.repeat >= 2 &&
    step.repeat <= PLAN_LIMITS.repeat &&
    Number.isInteger(step.holds) &&
    step.holds >= 1 &&
    step.holds <= most
  );
}
