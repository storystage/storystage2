/**
 * Decisions in a plan (`docs/spec/04-prompter.md` section 6.13, part A): an `if` step holds the
 * steps right after it, as a `repeat` does (6.8), and each `otherwise` comes straight after the
 * last step held by the part before it. Together they are a chain: `if`, then any number of
 * "Otherwise, if …", then at most one plain "Otherwise". These are the shape's rules, worked out
 * on the steps alone; what a question may ask is the plan check's (`plans.ts`).
 */
import type { PlanStep } from './plans.ts';

/** An `if` or an `otherwise`: a step that chooses whether the steps it holds happen. */
export const isDecision = (step: PlanStep): boolean =>
  step.kind === 'if' || step.kind === 'otherwise';

/** A step that holds the steps after it: a repeat (6.8), an `if` or an `otherwise`. */
export const holdsSteps = (step: PlanStep): boolean => step.kind === 'repeat' || isDecision(step);

/** Whether a decision asks a question: every `if` does, and an "Otherwise, if …". */
export const asks = (step: PlanStep): boolean =>
  step.kind === 'if' || (step.kind === 'otherwise' && (step.actor !== '' || step.action !== ''));

/** The part of a chain after the one at `i`, by index, or null when that is the last. */
export function nextPart(steps: readonly PlanStep[], i: number): number | null {
  const step = steps[i];
  // A plain otherwise ends the chain.
  if (step === undefined || !asks(step)) return null;
  const at = i + 1 + step.holds;
  return steps[at]?.kind === 'otherwise' ? at : null;
}

/** The parts of the chain from the one at `i` to its end, by index. */
export function partsFrom(steps: readonly PlanStep[], i: number): number[] {
  const parts: number[] = [];
  for (let at: number | null = i; at !== null; at = nextPart(steps, at)) parts.push(at);
  return parts;
}

/** The `if` whose chain an `otherwise` is in, by index, or null for one that follows none. */
export function headOf(steps: readonly PlanStep[], i: number): number | null {
  if (steps[i]?.kind !== 'otherwise') return null;
  for (let h = i - 1; h >= 0; h--)
    if (steps[h]!.kind === 'if') return partsFrom(steps, h).includes(i) ? h : null;
  return null;
}

/** The part of a chain just above the `otherwise` at `i`, by index, or null for one in no chain. */
export function partAbove(steps: readonly PlanStep[], i: number): number | null {
  const head = headOf(steps, i);
  if (head === null) return null;
  const parts = partsFrom(steps, head);
  return parts[parts.indexOf(i) - 1] ?? null;
}

/** How many of the steps after `i` move with it: all a repeat holds, or the rest of an `if`'s chain. */
export function carriedBy(steps: readonly PlanStep[], i: number): number {
  const step = steps[i];
  if (step?.kind === 'repeat') return step.holds;
  if (step?.kind !== 'if') return 0;
  const last = partsFrom(steps, i).at(-1)!;
  return Math.min(last + steps[last]!.holds, steps.length - 1) - i;
}

/**
 * Whether step `i` comes straight after a chain, at its own level. Such a step can't happen at the
 * same time as "the step before it", as that may be one of several, or none.
 */
export function afterDecision(
  steps: readonly PlanStep[],
  held: readonly (number | null)[],
  i: number,
): boolean {
  const before = held[i - 1];
  return (
    before !== null &&
    before !== undefined &&
    before !== held[i] &&
    !isDecision(steps[i]!) &&
    isDecision(steps[before]!)
  );
}

/** What the plan check and the panel say about decisions. */
export const DECISION_WORDS = {
  needsOne:
    'An “If” needs at least one step inside. Move another step in first, or delete the “If”.',
  stays: '“Otherwise” stays with its “If”. To move them both, move the “If”.',
  cantBeTogether: 'A step can’t happen at the same time as an “If”.',
  notTogether: 'A step can’t happen at the same time as an “If”, so now it doesn’t.',
} as const;

/** "Step 7", "Steps 7 and 8" or "Steps 9 to 12", from places counted from 0. */
export function stepsNamed(first: number, last: number): string {
  if (last <= first) return `Step ${first + 1}`;
  return `Steps ${first + 1} ${last === first + 1 ? 'and' : 'to'} ${last + 1}`;
}

/** What a plain "Otherwise" at `at` takes on when the question above it goes. */
export const coversToo = (at: number): string =>
  `Step ${at + 1}, Otherwise, will cover those answers too.`;

/** The question the panel asks before a delete that takes other steps too, or null for none. */
export interface DeleteQuestion {
  readonly title: string;
  readonly words: string;
}

/**
 * What to ask before deleting the step at `index` (D's words, 27 Dec 2026), or null when it can go
 * at once. An `if` with an `otherwise` keeps its own steps and loses the rest; an `otherwise` goes
 * with its steps, as kept ones would always happen.
 */
export function askBeforeDelete(steps: readonly PlanStep[], index: number): DeleteQuestion | null {
  const step = steps[index];
  if (step === undefined || !isDecision(step)) return null;
  const title = `Delete step ${index + 1}?`;
  const cant = 'You can’t undo this.';
  const next = nextPart(steps, index);
  if (step.kind === 'if') {
    if (next === null) return null;
    const own = stepsNamed(index + 1, index + step.holds);
    return {
      title,
      words: [
        `${stepsNamed(next, index + carriedBy(steps, index))} go too.`,
        `${own} ${step.holds > 1 ? 'stay' : 'stays'}, and will always happen.`,
        cant,
      ].join(' '),
    };
  }
  const many = step.holds > 1;
  return {
    title,
    words: [
      `${stepsNamed(index + 1, index + step.holds)} ${many ? 'go' : 'goes'} too.`,
      `To keep ${many ? 'them, move them' : 'it, move it'} out first.`,
      ...(next !== null && !asks(steps[next]!) ? [coversToo(next)] : []),
      cant,
    ].join(' '),
  };
}

/** Whether the step at `i` comes straight after a plain "Otherwise" and all it holds. */
const afterPlain = (steps: readonly PlanStep[], i: number): boolean =>
  steps.some((s, at) => s.kind === 'otherwise' && !asks(s) && at + 1 + s.holds === i);

/** Why the decision at `i` can't stand as it is, or null: its place and shape, not its question. */
export function decisionProblem(steps: readonly PlanStep[], i: number): string | null {
  const step = steps[i]!;
  const name = step.kind === 'if' ? 'An “If”' : 'An “Otherwise”';
  if (step.kind === 'otherwise') {
    // Said on the one that has to be last, not on what follows it.
    if (headOf(steps, i) === null && !afterPlain(steps, i))
      return '“Otherwise” can only go straight after the steps inside an “If”.';
    if (!asks(step) && steps[i + 1 + step.holds]?.kind === 'otherwise')
      return 'An “Otherwise” that asks no question has to come last.';
  }
  if (step.holds < 1) return `${name} needs at least one step inside it.`;
  if (i + step.holds >= steps.length) return `${name} can’t hold more steps than come after it.`;
  if (step.together) return DECISION_WORDS.cantBeTogether;
  if (step.repeat > 1) return `${name} can’t repeat.`;
  if (step.line !== '' || step.sketch !== '')
    return `${name} only asks a question, so it has no script line or sketch.`;
  if (!asks(step) && (step.target !== '' || step.details.length > 0))
    return 'An “Otherwise” like this asks nothing. To ask a question, say who it’s about and what to ask.';
  return null;
}
