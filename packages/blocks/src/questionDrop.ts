/**
 * A question dragged from the palette in Blocks (the owner's choice of 30 Nov; spec 14, 3i.4), as
 * in Tiles (3c.1): every input it fits is marked while it's dragged, from story-api's
 * `questionPlaces`, and dropped anywhere else it goes back and says why.
 */
import { idMinter, type Expression, type NodeId, type Program } from '@storystage/ast';
import {
  questionPlaces,
  word,
  type DropOptions,
  type ValuePlace,
} from '@storystage/story-api/editing';
import { BlocksMismatch, expressionOf, type BlockState } from './mapping.ts';
import { argInput, detailInput, itemInput } from './shapes.ts';
import { withNewIds } from './toolbox.ts';

/** The input on a block that holds a value place: as `toBlocks` names it. */
export function inputOfPlace(place: ValuePlace): string {
  if (place.slot === 'args') return argInput(place.param!);
  if (place.slot === 'details') return detailInput(place.param!);
  // A list's items are one input each; a loop's items are one value.
  if (place.slot === 'items' && place.param !== undefined) return itemInput(Number(place.param));
  return place.slot.toUpperCase();
}

/**
 * The values in `method` that a question dragged from the palette fits (its block as saved). It's
 * given the program's own ids first, as a drop gives it: the palette's are short ("pal11"), and
 * no program may hold those, so every value would be refused.
 */
export function questionFits(
  program: Program,
  method: NodeId,
  block: BlockState,
  options: DropOptions = {},
): ValuePlace[] {
  let question: Expression;
  try {
    question = withNewIds(expressionOf(block), idMinter(program));
  } catch (e) {
    if (e instanceof BlocksMismatch) return [];
    throw e;
  }
  return questionPlaces(program, method, question, options);
}

/** Why a question went back, given how many values in the method it fits. */
export const missedQuestion = (fits: number): string =>
  word(fits > 0 ? 'drop.questionHere' : 'drop.questionNowhere');
