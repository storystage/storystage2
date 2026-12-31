import {
  applyEdits,
  nodeId,
  type Expression,
  type ListenerDecl,
  type Program,
} from '@storystage/ast';
import { sampleProgram } from '@storystage/ast/testing';
import * as Blockly from 'blockly/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defineBlocks } from './definitions.ts';
import { toBlocks } from './mapping.ts';
import { limitsFor, NumberField, valueProblem, WordsField } from './numberField.ts';

// A number typed into a block is checked against its place's limit, and one a film already holds
// is left as it is (S6, 28 Dec 2026).

beforeAll(() => defineBlocks());

const OPACITY = nodeId('nfopac');
const SECONDS = nodeId('nfsecs');
const LOOSE = nodeId('nfsaid');

const number = (id: string, value: number): Expression => ({
  id: nodeId(id),
  kind: 'number',
  value,
});

/** The sample with a fade to `opacity` over `seconds`, and a turn, whose amount has no limit. */
function program(opacity: number): Program {
  const p = sampleProgram();
  const target = (letter: string): Expression => ({
    id: nodeId(`nfref${letter}`),
    kind: 'fieldRef',
    target: { id: nodeId(`nfthi${letter}`), kind: 'this' },
    field: p.types[0]!.fields[1]!.id,
  });
  const nodes = [
    {
      id: nodeId('nffade'),
      kind: 'call',
      target: target('a'),
      callee: { kind: 'story', name: 'setOpacity' },
      args: { opacity: number(OPACITY, opacity) },
      details: { duration: number(SECONDS, 2) },
    },
    {
      id: nodeId('nfturn'),
      kind: 'call',
      target: target('b'),
      callee: { kind: 'story', name: 'turn' },
      args: {
        direction: { id: nodeId('nfleft'), kind: 'enum', type: 'TurnDirection', value: 'left' },
        amount: number(LOOSE, 1),
      },
      details: {},
    },
  ];
  return applyEdits(
    p,
    nodes.map((node, index) => ({
      kind: 'insert' as const,
      parent: p.types[0]!.methods[0]!.id,
      slot: 'body' as const,
      index,
      node: node as never,
      label: '',
    })),
  );
}

describe('valueProblem', () => {
  it('is the limit of the number’s own place, in the shared words', () => {
    const p = program(1);
    expect(valueProblem(p, OPACITY, 0.5)).toBeNull();
    expect(valueProblem(p, OPACITY, 5)).toBe('That needs a number from 0 to 1.');
    expect(valueProblem(p, SECONDS, 0)).toBeNull();
    expect(valueProblem(p, SECONDS, -1)).toBe('That needs 0 or more.');
    expect(valueProblem(p, LOOSE, -200)).toBeNull();
    expect(valueProblem(p, nodeId('nothere'), 5)).toBeNull();
  });
});

/**
 * The box without a page to draw it on: opened, typed in and left as Blockly does each. The browser
 * test (`blocks-values.e2e.ts`) does the same with the real one.
 */
class Box extends NumberField {
  open() {
    this.isBeingEdited_ = true;
    this.valueWhenEditorWasOpened_ = this.getValue();
  }
  leave() {
    this.isBeingEdited_ = false;
    this.onFinishEditing_(this.getValue());
  }
}

describe('a number block’s box', () => {
  let ws: Blockly.Workspace | null = null;
  const refuse = vi.fn();
  afterEach(() => {
    ws?.dispose();
    ws = null;
    refuse.mockClear();
  });

  /** The film's opacity block, with its box one a test can type in. */
  function draw(opacity: number) {
    const p = program(opacity);
    ws = new Blockly.Workspace();
    limitsFor(ws, {
      problem: (block, typed) => valueProblem(p, nodeId(block.id), typed),
      refuse,
    });
    const method = p.types[0]!.methods[0]!;
    Blockly.serialization.workspaces.load(toBlocks(p, method) as never, ws);
    const block = ws.getBlockById(OPACITY)!;
    expect(block.getField('NUM')).toBeInstanceOf(NumberField);
    expect(block.getFieldValue('NUM')).toBe(opacity);
    const box = new Box(opacity);
    block.appendDummyInput().appendField(box as Blockly.Field, 'BOX');
    return box;
  }

  it('takes a number inside the limit, and says nothing', () => {
    const box = draw(1);
    box.open();
    box.setValue('0.25');
    box.leave();
    expect(box.getValue()).toBe(0.25);
    expect(refuse).not.toHaveBeenCalled();
  });

  it('puts back the number before one past the limit, and says why once', () => {
    const box = draw(1);
    box.open();
    box.setValue('5');
    expect(refuse).not.toHaveBeenCalled();
    box.leave();
    box.leave();
    expect(box.getValue()).toBe(1);
    expect(refuse.mock.calls).toEqual([['That needs a number from 0 to 1.']]);
  });

  it('says nothing when a wrong number was put right before leaving', () => {
    const box = draw(1);
    box.open();
    box.setValue('5');
    box.setValue('0.5');
    box.leave();
    expect(box.getValue()).toBe(0.5);
    expect(refuse).not.toHaveBeenCalled();
  });

  it('keeps a number a film already holds past its limit, until another is typed', () => {
    const box = draw(5);
    box.open();
    box.setValue('0.5');
    // Escape puts back what was there.
    box.setValue(5);
    box.leave();
    expect(box.getValue()).toBe(5);
    expect(refuse).not.toHaveBeenCalled();
    // And one that isn't being typed, as when the film's drawn again, is never checked.
    box.setValue(7);
    expect(box.getValue()).toBe(7);
  });
});

describe('a box for the words on a joystick’s button', () => {
  const WORDS = nodeId('nfwords');
  const named = (words: string): Program => {
    const p = sampleProgram();
    const listener: ListenerDecl = {
      id: nodeId('nfpress'),
      kind: 'listener',
      event: 'buttonPress',
      args: {
        button: { id: nodeId('nfbutn'), kind: 'enum', type: 'JoystickButton', value: 'button1' },
      },
      details: { buttonWords: { id: WORDS, kind: 'text', value: words } },
      params: [],
      body: [],
    };
    return { ...p, types: p.types.map((t, i) => (i > 0 ? t : { ...t, listeners: [listener] })) };
  };
  class Words extends WordsField {
    open() {
      this.isBeingEdited_ = true;
      this.valueWhenEditorWasOpened_ = this.getValue();
    }
    leave() {
      this.isBeingEdited_ = false;
      this.onFinishEditing_(this.getValue());
    }
  }

  it('takes 12 characters and no more, and says why once it’s left', () => {
    const p = named('Jump');
    expect(valueProblem(p, WORDS, 'Pick it up!!')).toBeNull();
    expect(valueProblem(p, WORDS, 'Pick it up now')).toBe('Keep it to 12 characters or fewer.');
    const ws = new Blockly.Workspace();
    const refuse = vi.fn();
    limitsFor(ws, { problem: (b, typed) => valueProblem(p, nodeId(b.id), typed), refuse });
    const listener = p.types[0]!.listeners.find((l) => l.id === nodeId('nfpress'))!;
    Blockly.serialization.workspaces.load(toBlocks(p, listener) as never, ws);
    const block = ws.getBlockById(WORDS)!;
    expect(block.getField('TEXT')).toBeInstanceOf(WordsField);
    const box = new Words('Jump');
    block.appendDummyInput().appendField(box as Blockly.Field, 'BOX');
    box.open();
    box.setValue('Pick it up now');
    box.leave();
    expect(box.getValue()).toBe('Jump');
    expect(refuse).toHaveBeenCalledExactlyOnceWith('Keep it to 12 characters or fewer.');
    ws.dispose();
  });
});
