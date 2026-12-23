/**
 * A choice block's ▾ when its choices have pictures (`14-editors.md` section 2.3 item 7; the
 * owner's choice of 18 Dec 2026): a character's moves, ways of walking and gestures. Blockly's own
 * drop-down draws an option as words or as a picture, not both, so for these the ▾ opens the
 * shared menu that Tiles has, with each picture beside its words. Every other ▾ stays Blockly's.
 */
import * as Blockly from 'blockly/core';
import { indexProgram, type NodeId, type Program } from '@storystage/ast';
import { ENUMS } from '@storystage/story-api';
import { word, type CascadeOptions, type ValuePlace } from '@storystage/story-api/editing';

/** Opens the shared menu for `block`; false when its choices have no pictures. */
export type OpenPictured = (block: Blockly.Block) => boolean;

const OPENERS = new WeakMap<Blockly.Workspace, OpenPictured>();

/** Gives `workspace`'s choice blocks the menu with pictures. */
export function picturesFor(workspace: Blockly.Workspace, open: OpenPictured): void {
  OPENERS.set(workspace, open);
}

/** A choice block's ▾: the shared menu when its choices have pictures, or else Blockly's. */
export class ChoiceField extends Blockly.FieldDropdown {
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
 * The shared menu's question for the enumeration value `id`, or null when none of its choices has
 * a picture, as in a build without them.
 */
export function picturedChoice(
  program: Program,
  id: NodeId,
  pictureOf: CascadeOptions['pictureOf'],
): PicturedChoice | null {
  const at = indexProgram(program).get(id);
  const node = at?.node;
  if (!pictureOf || !at?.parent || !at.slot || node?.kind !== 'enum') return null;
  const values: readonly string[] | undefined = (
    ENUMS as Readonly<Record<string, readonly string[]>>
  )[node.type];
  if (!values?.some((v) => pictureOf(node.type as keyof typeof ENUMS, v))) return null;
  return {
    place: {
      kind: 'value',
      node: at.parent,
      slot: at.slot,
      ...(typeof at.key === 'string' ? { param: at.key } : {}),
    },
    current: word(`value.${node.type}.${node.value}`),
  };
}
