import { applyStep, applyEdits, indexProgram, markAll, type Program } from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import * as Blockly from 'blockly/core';
import * as BlocklyEnglish from 'blockly/msg/en';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AI_MARK_INPUT, markAi } from './aiMark.ts';
import { defineBlocks } from './definitions.ts';
import { editsFor } from './gestures.ts';
import { fromBlocks, toBlocks, type FromBlocks } from './mapping.ts';

// The mark "made with AI" in Blocks (7.22; spec 14, section 3j).

beforeAll(() => {
  // Its word for each kind of block, as the editor sets it.
  Blockly.setLocale(BlocklyEnglish as unknown as Record<string, string>);
  defineBlocks();
});

const mainOf = (p: Program) => p.types[0]!.methods.find((m) => m.name === 'myFirstMethod')!;
const made = markAll(sampleProgram());

let ws: Blockly.Workspace | null = null;
afterEach(() => {
  ws?.dispose();
  ws = null;
});

/** What the blocks say after `change` was made on them. */
function read(p: Program, change: (ws: Blockly.Workspace) => void = () => {}): FromBlocks {
  ws?.dispose();
  ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(toBlocks(p, mainOf(p)), ws);
  change(ws);
  return fromBlocks(Blockly.serialization.workspaces.save(ws) as never);
}

describe('the saved mark, in what the blocks say', () => {
  it('comes back as it was, on every kind of statement', () => {
    expect(read(made).body).toEqual(mainOf(made).body);
    expect(editsFor(made, read(made))).toEqual({ kind: 'none' });
  });

  it('is the program’s, never the block’s, so a second change after the first is made too', () => {
    const say = mainOf(made).body[0]!;
    const off = (on: Blockly.Workspace) =>
      on.getBlockById(say.id)!.setDisabledReason(true, 'MANUALLY_DISABLED');
    // The program has moved on to "changed", and the blocks still say "made".
    const blocks = read(made, off);
    const changed = applyEdits(made, [{ kind: 'setAi', node: say.id, ai: 'changed', label: '' }]);
    const result = editsFor(changed, blocks);
    expect(result.kind === 'edits' && result.edits.map((e) => e.kind)).toEqual(['setEnabled']);
    // The other way about: a block that has no mark takes the program's.
    expect(editsFor(changed, read(sampleProgram()))).toEqual({ kind: 'none' });
  });

  it('stays with a block that’s new to the program, such as a copy', () => {
    const say = mainOf(made).body[0]!;
    const without = applyStep(made, [{ kind: 'remove', node: say.id, label: '' }]).program;
    const result = editsFor(without, read(made));
    if (result.kind !== 'edits') throw new Error(result.kind);
    const back = applyEdits(without, result.edits);
    expect(indexProgram(back).get(say.id)?.node).toEqual(say);
  });
});

describe('the badge', () => {
  const block = () => {
    read(sampleProgram());
    return ws!.getBlockById(mainOf(made).body[0]!.id)!;
  };
  const field = (b: Blockly.Block) => b.getInput(AI_MARK_INPUT)?.fieldRow[0];
  const saved = { words: 'Made with AI', pencil: false };
  const changed = { words: 'Made with AI, then changed', pencil: true };

  it('is first in the row, and heard last, after the block’s kind', () => {
    const b = block();
    const kind = b.getAriaRoleDescription();
    expect(kind).toBe('statement');
    markAi(b, { fresh: false, saved });
    expect(b.inputList[0]!.name).toBe(AI_MARK_INPUT);
    expect(field(b)!.getText()).toBe('AI');
    expect(field(b)!.computeAriaLabel(true)).toBe('');
    expect(field(b)!.getTooltip()).toBe('Made with AI');
    expect(b.getAriaRoleDescription()).toBe(`${kind}, Made with AI`);

    // Changed: the same badge, so focus and place are kept.
    const same = field(b);
    markAi(b, { fresh: false, saved: changed });
    expect(field(b)).toBe(same);
    expect(b.getAriaRoleDescription()).toBe(`${kind}, Made with AI, then changed`);

    markAi(b, { fresh: false, saved: null });
    expect(field(b)).toBeUndefined();
    expect(b.getAriaRoleDescription()).toBe(kind);
  });

  it('is one badge when the Prompter has just made it, which says AI if nothing is saved', () => {
    const b = block();
    markAi(b, { fresh: true, saved: null });
    expect(field(b)!.computeAriaLabel(true)).toContain('AI');
    markAi(b, { fresh: true, saved });
    expect(b.inputList.filter((i) => i.name === AI_MARK_INPUT)).toHaveLength(1);
    expect(field(b)!.computeAriaLabel(true)).toBe('');
  });

  it('isn’t in what the blocks say', () => {
    const b = block();
    const before = fromBlocks(Blockly.serialization.workspaces.save(ws!) as never);
    markAi(b, { fresh: false, saved: changed });
    expect(fromBlocks(Blockly.serialization.workspaces.save(ws!) as never)).toEqual(before);
  });
});
