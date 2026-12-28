/**
 * What a learner is told when a change to the code isn't made (7.20; words by D): the same in both
 * editors, each of which shows it over the code and says it aloud, once.
 */
import { EditRefused, indexProgram, isStatement, type NodeId, type Program } from '@storystage/ast';
import { checkProgram, type ProgramCheckOptions } from '../catalog/program-check.ts';
import { fill, word } from './words.ts';

/** Reasons that need nothing said before them. */
const alone: ReadonlySet<string> = new Set([
  // It says itself that the change wasn't made.
  new EditRefused('would_break').reason,
  word('copy.itself'),
  word('copy.inside'),
  word('menu.top'),
  word('menu.bottom'),
]);

/** That the change wasn't made, then why. `reason` is a refusal's own, in plain words. */
export const refusedWords = (reason: string): string =>
  alone.has(reason) ? reason : fill(word('change.refused'), { reason });

/**
 * Why a statement can't be copied: it has a problem, or a block inside it has, and a copy would be
 * one problem more. `null` if it can. Duplicate and both editors' copy ask this, so the learner
 * hears it as they copy, not later as they paste.
 */
export function copyProblem(
  program: Program,
  node: NodeId,
  options: ProgramCheckOptions = {},
): string | null {
  const index = indexProgram(program);
  if (!index.has(node)) return null;
  const found = checkProgram(program, options, new Set([node]));
  if (found.length === 0) return null;
  /** The statement a problem is in: a value is part of its block. */
  const block = (at: NodeId | null): NodeId | null => {
    let here = at === null ? undefined : index.get(at);
    while (here && !isStatement(here.node) && here.parent !== null) here = index.get(here.parent);
    return here ? here.node.id : null;
  };
  return word(found.some((p) => block(p.node) === node) ? 'copy.itself' : 'copy.inside');
}
