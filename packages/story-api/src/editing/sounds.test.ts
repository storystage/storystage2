import { applyEdits, nodeId, type Expression, type Program, type Statement } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { cascadeFor } from './cascade.ts';
import { labelFor } from './labels.ts';
import { changeFor } from './menu.ts';
import { soundUses } from './sounds.ts';
import { call, field, ID, mint, scene, text } from './testing.ts';
import { describer, referenceTypeAt, type WordsOptions } from './words.ts';

// A block's sound (decision 0076, workplan 7.17): written as text holding a clip's id or a
// shelf sound's Backstage id, as a music cue's is, and shown by its label.

const PLAY = nodeId('playsd');
const SPLASH = nodeId('splash');
const SAID = nodeId('saidsn');

/** The cat plays sn1, and says "sn1", which is only words. */
function withSound(): Program {
  return scene([
    call(
      field(ID.cat),
      'playAudio',
      { audioSource: { id: SPLASH, kind: 'text', value: 'sn1' } },
      PLAY,
    ),
    call(field(ID.cat), 'say', { text: { id: SAID, kind: 'text', value: 'sn1' } }),
  ]);
}

const LABELS: Readonly<Record<string, string>> = {
  sn1: 'Splash',
  'kenney-audio/Sound/door-creak': 'Door',
};
const words: WordsOptions = {
  referenceWord: (type, value) => (type === 'Audio' ? LABELS[value] : undefined),
};

describe('a block’s sound (0076, 7.17)', () => {
  it('knows a sound’s place from a text that only reads like one', () => {
    const program = withSound();
    expect(referenceTypeAt(program, SPLASH)).toBe('Audio');
    expect(referenceTypeAt(program, SAID)).toBeNull();
  });

  it('is shown by its label, and other text as it is', () => {
    const describe_ = describer(withSound(), words);
    const body = withSound().types[0]!.methods[0]!.body;
    expect(describe_(body[2]!)).toBe('cat play Splash');
    expect(describe_(body[3]!)).toBe('cat say sn1');
    // Without the studio's words, the id.
    expect(describer(withSound())(body[2]!)).toBe('cat play sn1');
  });

  it('keeps one describer for each program and options object', () => {
    const program = withSound();
    expect(describer(program, words)).toBe(describer(program, words));
    expect(describer(program, words)).not.toBe(describer(program));
  });

  it('finds every block that plays it, and nothing that only says its id', () => {
    expect(soundUses(withSound(), 'sn1')).toEqual([SPLASH]);
    expect(soundUses(withSound(), 'sn2')).toEqual([]);
  });

  it('finds it as a variable’s starting value and as an input’s value too', () => {
    const local: Statement = {
      id: mint(),
      kind: 'local',
      name: 'tune',
      type: { kind: 'story', name: 'Audio' },
      value: { id: nodeId('tunesn'), kind: 'text', value: 'sn1' },
    };
    const withTune = applyEdits(withSound(), [
      { kind: 'insert', parent: ID.main, slot: 'body', index: 0, node: local, label: '' },
      {
        kind: 'declare',
        parent: ID.hop,
        index: 1,
        label: '',
        node: {
          id: nodeId('hopsnd'),
          kind: 'parameter',
          name: 'sound',
          type: { kind: 'story', name: 'Audio' },
          default: text('') as Expression,
        },
      },
    ]);
    const hopRex: Statement = {
      id: mint(),
      kind: 'call',
      target: field(ID.rex),
      callee: { kind: 'user', method: ID.hop },
      args: {
        [ID.height]: { id: mint(), kind: 'number', value: 1 },
        hopsnd: { id: nodeId('hopsn1'), kind: 'text', value: 'sn1' },
      },
      details: {},
    };
    const program = applyEdits(withTune, [
      { kind: 'insert', parent: ID.main, slot: 'body', index: 0, node: hopRex, label: '' },
    ]);
    expect([...soundUses(program, 'sn1')].sort()).toEqual(
      [nodeId('hopsn1'), nodeId('tunesn'), SPLASH].sort(),
    );
  });

  it('finds it in a list of sounds too (S4’s review)', () => {
    const list: Statement = {
      id: mint(),
      kind: 'local',
      name: 'tunes',
      type: { kind: 'array', of: { kind: 'story', name: 'Audio' } },
      value: {
        id: mint(),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Audio' },
        items: [
          { id: nodeId('listsn'), kind: 'text', value: 'sn1' },
          { id: mint(), kind: 'text', value: 'kenney-audio/Sound/door-creak' },
        ],
      },
    };
    const program = applyEdits(withSound(), [
      { kind: 'insert', parent: ID.main, slot: 'body', index: 0, node: list, label: '' },
    ]);
    expect([...soundUses(program, 'sn1')].sort()).toEqual([nodeId('listsn'), SPLASH].sort());
    expect(describer(program, words)(program.types[0]!.methods[0]!.body[0]!)).toContain('Door');
  });

  it('offers the studio’s sounds in the cascade, written as their ids', () => {
    const choices = cascadeFor(
      withSound(),
      { kind: 'value', node: PLAY, slot: 'args', param: 'audioSource' },
      mint,
      { references: (type) => (type === 'Audio' ? [{ value: 'sn1', words: 'Splash' }] : []) },
    );
    expect(choices.map((c) => c.words)).toContain('Splash');
    expect(choices.find((c) => c.words === 'Splash')!.value).toMatchObject({
      kind: 'text',
      value: 'sn1',
    });
  });
});

describe('From the shelf… (the owner, 29 Nov 2026)', () => {
  const place = { kind: 'value', node: PLAY, slot: 'args', param: 'audioSource' } as const;
  const references = (type: string) =>
    type === 'Audio' ? [{ value: 'sn1', words: 'Splash' }] : [];

  it('ends a sound’s choices, after the film’s sounds, when the studio has a picker', () => {
    const choices = cascadeFor(withSound(), place, mint, {
      references,
      pickReference: () => Promise.resolve(null),
    });
    expect(choices.map((c) => c.words)).toEqual(['Splash', 'From the shelf…']);
    expect(choices[1]).toEqual({ words: 'From the shelf…', pick: 'Audio' });
  });

  it('isn’t offered without a picker, nor for a value that isn’t a sound', () => {
    expect(cascadeFor(withSound(), place, mint, { references }).some((c) => c.pick)).toBe(false);
    const program = withSound();
    const say = program.types[0]!.methods[0]!.body[3]!.id;
    const said = cascadeFor(
      program,
      { kind: 'value', node: say, slot: 'args', param: 'text' },
      mint,
      { references, pickReference: () => Promise.resolve(null) },
    );
    expect(said.some((c) => c.pick)).toBe(false);
  });

  it('is offered with no sounds in the film yet, so the menu isn’t empty', () => {
    const choices = cascadeFor(withSound(), place, mint, {
      pickReference: () => Promise.resolve(null),
    });
    expect(choices).toEqual([{ words: 'From the shelf…', pick: 'Audio' }]);
  });
});

describe('a sound in a block that isn’t in the film yet (S7’s #642)', () => {
  const door = 'kenney-audio/Sound/door-creak';

  it('is shown by its label, from the block’s own input', () => {
    const play = call(field(ID.cat), 'playAudio', { audioSource: text(door) as Expression });
    expect(describer(withSound(), words).inside(play, ID.scene)).toBe('cat play Door');
  });

  it('is shown by its label in a variable’s value and in a list', () => {
    const local: Statement = {
      id: mint(),
      kind: 'local',
      name: 'tunes',
      type: { kind: 'array', of: { kind: 'story', name: 'Audio' } },
      value: {
        id: mint(),
        kind: 'arrayOf',
        of: { kind: 'story', name: 'Audio' },
        items: [text(door) as Expression],
      },
    };
    expect(describer(withSound(), words).inside(local, ID.scene)).toContain('Door');
    const one: Statement = {
      id: mint(),
      kind: 'local',
      name: 'tune',
      type: { kind: 'story', name: 'Audio' },
      value: text(door) as Expression,
    };
    expect(describer(withSound(), words).inside(one, ID.scene)).toContain('Door');
  });

  it('leaves words that only read like a sound, even with a sound’s node id', () => {
    const say = call(field(ID.cat), 'say', { text: { id: SPLASH, kind: 'text', value: 'sn1' } });
    expect(describer(withSound(), words).inside(say, ID.scene)).toBe('cat say sn1');
  });

  it('names the sound in a row menu’s labels, given the words (S6’s check of #787)', () => {
    for (const action of [{ kind: 'delete' }, { kind: 'switch' }, { kind: 'duplicate' }] as const) {
      const change = changeFor(withSound(), PLAY, action, undefined, words);
      expect(change.ok && change.label).toContain('Splash');
      expect(change.ok && change.label).not.toContain('sn1');
    }
  });

  it('names the sound being chosen in the undo label', () => {
    const label = labelFor(
      withSound(),
      {
        kind: 'setArgument',
        node: PLAY,
        slot: 'args',
        param: 'audioSource',
        value: text(door) as Expression,
        label: '',
      },
      words,
    );
    expect(label).toContain('Splash');
    expect(label).toContain('Door');
    expect(label).not.toContain(door);
  });
});
