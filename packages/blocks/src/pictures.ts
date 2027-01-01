/**
 * A choice block's ▾ when its choices have pictures (`14-editors.md` section 2.3 item 7; the
 * owner's choice of 18 Dec 2026): a character's moves, ways of walking and gestures. Blockly's own
 * drop-down draws an option as words or as a picture, not both, so for these the ▾ opens the
 * shared menu that Tiles has, with each picture beside its words. A paint's ▾ opens it too, as its
 * choices are of two types, the colours and the original colours (24 Dec 2026), and Blockly's
 * lists one. Every other ▾ stays Blockly's.
 */
import * as Blockly from 'blockly/core';
import { indexProgram, type NodeId, type Program } from '@storystage/ast';
import { ENUMS, isMixedColour } from '@storystage/story-api';
import {
  mixedColourInFull,
  splitWords,
  wantedAt,
  word,
  type CascadeOptions,
  type ValuePlace,
} from '@storystage/story-api/editing';

/** Opens the shared menu for `block`; false when Blockly's own does. */
export type OpenPictured = (block: Blockly.Block) => boolean;

const OPENERS = new WeakMap<Blockly.Workspace, OpenPictured>();

/** Gives `workspace`'s choice blocks the menu with pictures. */
export function picturesFor(workspace: Blockly.Workspace, open: OpenPictured): void {
  OPENERS.set(workspace, open);
}

/**
 * A choice block's ▾: the shared menu when its choices need it, or else Blockly's.
 *
 * A film can hold a choice StoryStage hasn't got (issue 1394). Blockly would show its first choice
 * in that one's place, and the next edit would write it to the film. So it's kept and listed, shown
 * as it's written, as a joint its model hasn't got is, until the learner chooses another.
 */
export class ChoiceField extends Blockly.FieldDropdown {
  override getOptions(useCache?: boolean): Blockly.MenuOption[] {
    const all = super.getOptions(useCache);
    const held = this.getValue();
    return typeof held !== 'string' || all.some((o) => Array.isArray(o) && o[1] === held)
      ? all
      : [...all, [isMixedColour(held) ? mixedColourInFull(held) : splitWords(held), held]];
  }

  protected override doClassValidation_(value?: string): string | null {
    return typeof value === 'string' ? value : null;
  }

  protected override showEditor_(e?: MouseEvent) {
    const block = this.getSourceBlock();
    if (block && OPENERS.get(block.workspace)?.(block)) return;
    super.showEditor_(e);
  }
}

/** What the shared menu asks for the value `id`: where it is, and the words of the one it holds. */
export interface PicturedChoice {
  readonly place: ValuePlace;
  readonly current: string;
}

/**
 * The shared menu's question for the enumeration value `id`, or null when Blockly's own drop-down
 * can list its choices: none has a picture, as in a build without them, and it isn't a paint. A
 * paint may also be a colour Alice mixed, which is words in the code.
 */
export function picturedChoice(
  program: Program,
  id: NodeId,
  pictureOf: CascadeOptions['pictureOf'],
): PicturedChoice | null {
  const at = indexProgram(program).get(id);
  const node = at?.node;
  if (!at?.parent || !at.slot || !node) return null;
  let current: string;
  if (node.kind === 'enum') current = word(`value.${node.type}.${node.value}`);
  else if (node.kind === 'text' && isMixedColour(node.value))
    current = mixedColourInFull(node.value);
  else return null;
  const place: ValuePlace = {
    kind: 'value',
    node: at.parent,
    slot: at.slot,
    ...(typeof at.key === 'string' ? { param: at.key } : {}),
  };
  const wanted = wantedAt(program, place);
  // A colour's too, as Blockly's own list can't ask for a colour's code (1 Jan 2027).
  if (wanted?.kind === 'story' && (wanted.name === 'Paint' || wanted.name === 'Color'))
    return { place, current };
  if (!pictureOf || node.kind !== 'enum') return null;
  const values: readonly string[] | undefined = (
    ENUMS as Readonly<Record<string, readonly string[]>>
  )[node.type];
  if (!values?.some((v) => pictureOf(node.type as keyof typeof ENUMS, v))) return null;
  return { place, current };
}
