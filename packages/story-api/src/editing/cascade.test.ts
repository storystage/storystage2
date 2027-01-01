import { nodeId, type Expression, type Program, type Statement } from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { inRange } from '../catalog/catalog.ts';
import { DETAILS } from '../catalog/details.ts';
import { newCall, newControl } from './build.ts';
import {
  answer,
  cascadeFor,
  colourCodeAt,
  detailsToAdd,
  emptySlots,
  rangeAt,
  scopeAt,
  wantedAt,
  type Choice,
} from './cascade.ts';
import { canDrop, type ValuePlace } from './drop.ts';
import { itemChange } from './lists.ts';
import { call, catJoints, field, ID, mint, none, num, scene, self } from './testing.ts';

const words = (choices: readonly Choice[]) => choices.map((c) => c.words);
const suggested = (choices: readonly Choice[]) => choices.find((c) => c.suggested)?.words;

/** The scene with one more statement at the end of `myFirstMethod`, and a place in it. */
function withBlock(block: Statement, slot = 'args', param?: string) {
  const program = scene([block]);
  const place: ValuePlace = { kind: 'value', node: block.id, slot, ...(param ? { param } : {}) };
  return { program, place };
}

describe('what a slot wants', () => {
  const program = scene();
  it('reads the Story API’s parameter types', () => {
    expect(
      wantedAt(program, { kind: 'value', node: ID.move, slot: 'args', param: 'direction' }),
    ).toEqual({
      kind: 'story',
      name: 'MoveDirection',
    });
    expect(
      wantedAt(program, { kind: 'value', node: ID.move, slot: 'details', param: 'duration' }),
    ).toEqual({
      kind: 'story',
      name: 'Number',
    });
  });

  it('reads a limit', () => {
    const { program: p, place } = withBlock(
      call(field(ID.cat), 'setOpacity', { opacity: num(1) }),
      'args',
      'opacity',
    );
    expect(rangeAt(p, place)).toBe('portion');
  });
});

describe('cascadeFor', () => {
  const numbersAt = (program: Program, place: ValuePlace) =>
    cascadeFor(program, place, mint).flatMap(({ value }) =>
      value?.kind === 'number' ? [value.value] : [],
    );

  it('offers only numbers that work, where only 0 to 1 does', () => {
    const portions = [0, 0.25, 0.5, 0.75, 1];
    const { program: p, place } = withBlock(
      call(field(ID.cat), 'setOpacity', { opacity: none() }),
      'args',
      'opacity',
    );
    expect(numbersAt(p, place)).toEqual(portions);
    // A sum may have any number in it.
    const sum: Expression = {
      id: nodeId('sumsum'),
      kind: 'arithmetic',
      op: 'divide',
      left: num(1),
      right: num(2),
    };
    const { program: maths } = withBlock(call(field(ID.cat), 'setOpacity', { opacity: sum }));
    const inSum = { kind: 'value', node: sum.id, slot: 'left' } as const;
    expect(numbersAt(maths, inSum)).toContain(10);
  });

  it('offers no number outside its limit, for every detail that has one', () => {
    for (const [param, { range }] of Object.entries(DETAILS)) {
      const at = { kind: 'value', node: ID.move, slot: 'details', param } as const;
      if (range)
        for (const n of numbersAt(scene(), at)) expect(inRange(n, range), param).toBe(true);
    }
  });

  it('offers a value type’s values in its words, with a suggestion', () => {
    const choices = cascadeFor(
      scene(),
      { kind: 'value', node: ID.move, slot: 'args', param: 'direction' },
      mint,
    );
    expect(words(choices)).toEqual([
      'left',
      'right',
      'up',
      'down',
      'forward',
      'backward',
      'random item from ???',
    ]);
    expect(suggested(choices)).toBe('forward');
  });

  it('offers Alice’s numbers, then lets the learner type one', () => {
    const choices = cascadeFor(
      scene(),
      { kind: 'value', node: ID.move, slot: 'args', param: 'amount' },
      mint,
    );
    expect(words(choices).slice(0, 7)).toEqual([
      '0.25',
      '0.5',
      '1',
      '2',
      '5',
      '10',
      'Other number…',
    ]);
    expect(suggested(choices)).toBe('1');
    expect(choices[6]).toMatchObject({ ask: 'number' });
  });

  it('suggests a quarter turn for turning', () => {
    const turn = newCall(
      scene(),
      field(ID.cat),
      { kind: 'story', name: 'turn' },
      false,
      mint,
    ) as Statement;
    const { program, place } = withBlock(turn, 'args', 'amount');
    expect(suggested(cascadeFor(program, place, mint))).toBe('0.25');
  });

  it('offers the original colours for a paint, after the others, and for no other colour', () => {
    const offered = (block: Statement, param: string) => {
      const { program, place } = withBlock(block, 'args', param);
      return cascadeFor(program, place, mint);
    };
    const paints = offered(call(field(ID.cat), 'setPaint', { paint: none() }), 'paint');
    expect(words(paints).slice(-4)).toEqual([
      'brown',
      'original colours',
      'Type a colour code…',
      'random item from ???',
    ]);
    expect(paints.at(-3)).toMatchObject({
      value: { kind: 'enum', type: 'ModelPaint', value: 'original' },
    });
    const sky = offered(call(self(), 'setAtmosphereColor', { color: none() }), 'color');
    expect(words(sky)).toContain('brown');
    expect(words(sky)).not.toContain('original colours');
  });

  it('asks for a colour’s code last of the colours, wherever a colour goes', () => {
    const code = { words: 'Type a colour code…', ask: 'colour' };
    const asksAt = (program: Program, place: ValuePlace) =>
      cascadeFor(program, place, mint).filter((c) => c.ask === 'colour');
    const say = call(field(ID.cat), 'say', {});
    for (const { program, place } of [
      withBlock(call(field(ID.cat), 'setPaint', { paint: none() }), 'args', 'paint'),
      withBlock(call(self(), 'setAtmosphereColor', { color: none() }), 'args', 'color'),
      withBlock(
        { ...say, details: { bubbleFillColor: none() } } as Statement,
        'details',
        'bubbleFillColor',
      ),
      withBlock(
        {
          id: nodeId('colvar'),
          kind: 'local',
          name: 'sky',
          type: { kind: 'story', name: 'Color' },
          value: none(),
        } as Statement,
        'value',
      ),
    ])
      expect(asksAt(program, place)).toEqual([code]);
    const turn = { kind: 'value', node: ID.move, slot: 'args', param: 'direction' } as const;
    expect(asksAt(scene(), turn)).toEqual([]);
    // Beside another colour in a test, a code would be only words.
    const red: Expression = { id: nodeId('colred'), kind: 'enum', type: 'Color', value: 'red' };
    const test = {
      id: nodeId('coltst'),
      kind: 'compare',
      op: 'equal',
      left: red,
      right: none(),
    } as unknown as Expression;
    const { program } = withBlock({
      id: nodeId('coliff'),
      kind: 'if',
      condition: test,
      then: [],
      else: [],
    });
    expect(asksAt(program, { kind: 'value', node: test.id, slot: 'right' })).toEqual([]);
  });

  it('offers the scene’s objects that fit, then joints, then the scene', () => {
    const moveTo = newCall(
      scene(),
      field(ID.cat),
      { kind: 'story', name: 'moveTo' },
      false,
      mint,
    ) as Statement;
    const { program, place } = withBlock(moveTo, 'args', 'target');
    const choices = cascadeFor(program, place, mint, { jointsOf: catJoints });
    expect(words(choices)).toEqual([
      'camera',
      'cat',
      'chair',
      'rex',
      'the scene',
      'random item from ???',
    ]);
    expect(words(choices.find((c) => c.words === 'cat')?.choices ?? [])).toEqual([
      'head',
      'left elbow',
    ]);
  });

  it('offers only the objects of the class wanted', () => {
    const shot = newCall(
      scene(),
      field(ID.camera),
      { kind: 'story', name: 'setVehicle' },
      false,
      mint,
    ) as Statement;
    const { program, place } = withBlock(shot, 'args', 'vehicle');
    expect(words(cascadeFor(program, place, mint))).toContain('chair');
    const count = newControl('count', mint);
    const counted = withBlock(count, 'times');
    expect(words(cascadeFor(counted.program, counted.place, mint))).toEqual([
      '1',
      '2',
      '3',
      '5',
      '10',
      'Other whole number…',
      'score',
      'maths',
      'random',
    ]);
  });

  it('offers true, false and each object’s yes-or-no questions for a condition', () => {
    const branch = newControl('if', mint);
    const { program, place } = withBlock(branch, 'condition');
    const choices = cascadeFor(program, place, mint);
    expect(words(choices).slice(0, 2)).toEqual(['true', 'false']);
    expect(words(choices.find((c) => c.words === 'cat')?.choices ?? [])).toContain(
      'cat is touching ???',
    );
    // "If ready? is yes" is asked where it's needed: anything can ask it (spec 22, section 7).
    expect(words(choices.find((c) => c.words === 'cat')?.choices ?? [])).toContain(
      'cat ask yes or no: ???',
    );
  });

  it('offers variables in scope, and not those declared later', () => {
    const local = (name: string, id: string): Statement => ({
      id: id as never,
      kind: 'local',
      name,
      type: { kind: 'story', name: 'Number' },
      value: num(3),
    });
    const move = newCall(
      scene(),
      field(ID.cat),
      { kind: 'story', name: 'move' },
      false,
      mint,
    ) as Statement;
    const program = scene([local('speed', 'speedv'), move, local('later', 'laterv')]);
    const place: ValuePlace = { kind: 'value', node: move.id, slot: 'args', param: 'amount' };
    expect(scopeAt(program, move.id).map((v) => v.name)).toEqual(['speed', 'score']);
    expect(words(cascadeFor(program, place, mint))).toContain('speed');
    expect(words(cascadeFor(program, place, mint))).not.toContain('later');
  });

  it('leaves out variables of another type', () => {
    const named: Statement = {
      id: 'namevr' as never,
      kind: 'local',
      name: 'nickname',
      type: { kind: 'story', name: 'Text' },
      value: { id: mint(), kind: 'text', value: 'Tom' },
    };
    const move = newCall(
      scene(),
      field(ID.cat),
      { kind: 'story', name: 'move' },
      false,
      mint,
    ) as Statement;
    const program = scene([named, move]);
    const place: ValuePlace = { kind: 'value', node: move.id, slot: 'args', param: 'amount' };
    expect(scopeAt(program, move.id).map((v) => v.name)).toEqual(['nickname', 'score']);
    expect(words(cascadeFor(program, place, mint))).not.toContain('nickname');
  });

  it('offers only values that fit: every one can be dropped there', () => {
    const moveTo = newCall(
      scene(),
      field(ID.cat),
      { kind: 'story', name: 'moveTo' },
      false,
      mint,
    ) as Statement;
    const { program, place } = withBlock(moveTo, 'args', 'target');
    const all = cascadeFor(program, place, mint, { jointsOf: catJoints }).flatMap((c) => [
      c,
      ...(c.choices ?? []),
    ]);
    for (const c of all.filter((x) => x.value))
      expect(canDrop(program, place, c.value!).ok, c.words).toBe(true);
  });
});

// The owner's choice of 24 Dec 2026, after S5 found no way in Tiles to put a block on a joint.
describe('the object a block is on', () => {
  const on = (target: Expression, name: string) =>
    withBlock(
      newCall(scene(), target, { kind: 'story', name }, false, mint) as Statement,
      'target',
    );
  const joint = (f = ID.cat): Expression => ({
    id: mint(),
    kind: 'functionCall',
    target: field(f),
    callee: { kind: 'story', name: 'getJoint' },
    args: { joint: { id: mint(), kind: 'enum', type: 'JointId', value: 'head' } },
    details: {},
  });
  const menu = ({ program, place }: ReturnType<typeof on>) =>
    cascadeFor(program, place, mint, { jointsOf: catJoints });

  it('is itself, or one of its joints, whichever it’s on now', () => {
    for (const target of [field(ID.cat), joint()]) {
      const [cat, ...others] = menu(on(target, 'turn'));
      expect(others).toEqual([]);
      expect(cat).toMatchObject({ words: 'cat', value: { kind: 'fieldRef', field: ID.cat } });
      expect(words(cat!.choices ?? [])).toEqual(['head', 'left elbow']);
    }
  });

  it('can be changed to any it offers, as one step', () => {
    const at = on(field(ID.cat), 'makeEffect');
    const [cat] = menu(at);
    for (const c of [cat!, ...cat!.choices!])
      expect(canDrop(at.program, at.place, c.value!).ok, c.words).toBe(true);
    const elbow = canDrop(at.program, at.place, cat!.choices![1]!.value!, {
      jointWord: (j) => (j === 'leftLowerArm' ? 'left elbow' : j),
    });
    expect(elbow.ok && elbow.label).toBe('Change cat to cat’s left elbow in cat make');
  });

  it('is no choice for a block a joint can’t do, an object with none, or waiting', () => {
    expect(menu(on(field(ID.cat), 'move'))).toEqual([]);
    expect(menu(on(field(ID.cat), 'delay'))).toEqual([]);
    expect(menu(on(field(ID.camera), 'turn'))).toEqual([]);
    expect(words(menu(on(field(ID.chair), 'turn')))).toEqual(['chair']);
  });

  it('is a joint and never the whole object, for a joint’s move from Alice (spec 25, section 3)', () => {
    for (const name of ['move', 'moveToward', 'moveAwayFrom']) {
      const at = on(joint(), name);
      const [cat, ...others] = menu(at);
      expect(others).toEqual([]);
      expect(cat!.words).toBe('cat');
      expect(cat!.value).toBeUndefined();
      expect(words(cat!.choices ?? [])).toEqual(['head', 'left elbow']);
      for (const c of cat!.choices!)
        expect(canDrop(at.program, at.place, c.value!).ok, c.words).toBe(true);
      // And no `asSeenBy`, which an object's move has.
      const details = detailsToAdd(at.program, at.place.node).map((d) => d.name);
      expect(details).toEqual(['duration', 'animationStyle']);
    }
  });
});

describe('after a drop', () => {
  it('asks for each empty value in the block’s order', () => {
    const move = newCall(scene(), field(ID.cat), { kind: 'story', name: 'move' }, false, mint);
    expect(emptySlots(move).map((s) => s.param)).toEqual(['direction', 'amount']);
    expect(emptySlots(newControl('while', mint)).map((s) => s.slot)).toEqual(['condition']);
  });

  it('lists the details a block can still take', () => {
    expect(detailsToAdd(scene(), ID.move).map((d) => d.words)).toEqual([
      'how long',
      'how it starts and ends',
      'as seen by',
    ]);
    expect(detailsToAdd(scene(), ID.say).map((d) => d.name)).not.toContain('animationStyle');
  });

  it('never offers a speak line’s script line, which only the script sets (spec 06, 4.1)', () => {
    const speak = call(field(ID.cat), 'speakLine', {
      text: { id: mint(), kind: 'text', value: 'Hi' },
    });
    const { program } = withBlock(speak);
    expect(detailsToAdd(program, speak.id).map((d) => d.name)).toEqual(['duration']);
  });
});

describe('answer', () => {
  it('takes a number, with a comma or a point', () => {
    expect(answer('number', '2,5', mint)).toMatchObject({
      ok: true,
      value: { kind: 'number', value: 2.5 },
    });
  });

  it('refuses what isn’t a number, a fraction for a whole number, and a value past its limit', () => {
    expect(answer('number', 'far', mint)).toMatchObject({ ok: false });
    expect(answer('wholeNumber', '1.5', mint)).toEqual({
      ok: false,
      reason: 'That needs a whole number, like 3.',
    });
    expect(answer('number', '2', mint, 'portion')).toEqual({
      ok: false,
      reason: 'That needs a number from 0 to 1.',
    });
  });

  it('takes any words', () => {
    expect(answer('text', 'Hello there', mint)).toMatchObject({
      ok: true,
      value: { kind: 'text' },
    });
  });
});

describe('the turning arrows in the cascade', () => {
  it('marks left and right on a turn, and nothing on a move', () => {
    const turn = withBlock(call(field(ID.cat), 'turn'), 'args', 'direction');
    const arrows = cascadeFor(turn.program, turn.place, mint).map((c) => [c.words, c.arrow]);
    expect(arrows.slice(0, 4)).toEqual([
      ['left', '↺'],
      ['right', '↻'],
      ['forward', undefined],
      ['backward', undefined],
    ]);
    const move = cascadeFor(
      scene(),
      { kind: 'value', node: ID.move, slot: 'args', param: 'direction' },
      mint,
    );
    expect(move.some((c) => c.arrow)).toBe(false);
  });
});

describe('a question with choices (spec 22, section 7.1)', () => {
  const TEXT = { kind: 'story', name: 'Text' } as const;
  const words_ = (value: string): Expression => ({ id: mint(), kind: 'text', value });
  const ask = (...choices: string[]): Expression => ({
    ...{ id: mint(), kind: 'functionCall', target: field(ID.cat), details: {} },
    callee: { kind: 'story', name: 'getChoiceFromUser' },
    args: {
      message: words_('Which door?'),
      choices: { ...{ id: mint(), kind: 'arrayOf', of: TEXT }, items: choices.map(words_) },
    },
  });

  it('starts with two choices to write', () => {
    const asked: Expression = {
      ...(ask() as Extract<Expression, { kind: 'functionCall' }>),
      args: { message: none(), choices: none() },
    };
    expect(emptySlots(asked).map((s) => s.param)).toEqual(['message', 'choices']);
    const { program, place } = withBlock(call(field(ID.cat), 'say', { text: asked }));
    const slot = { ...place, node: asked.id, slot: 'args', param: 'choices' };
    expect(wantedAt(program, slot)).toEqual({ kind: 'array', of: TEXT });
    const made = cascadeFor(program, slot, mint).at(-1)!;
    expect(made.words).toBe('A new list');
    expect(emptySlots(made.value!)).toHaveLength(2);
  });

  it('offers its choices where its answer is compared with words', () => {
    const compared = (left: Expression, ...before: Statement[]) => {
      const test: Expression = {
        ...{ id: mint(), kind: 'compare', op: 'equal' },
        ...{ left, right: none() },
      };
      const branch = { ...(newControl('if', mint) as Statement & { kind: 'if' }), condition: test };
      return words(
        cascadeFor(
          scene([...before, branch]),
          { kind: 'value', node: test.id, slot: 'right' },
          mint,
        ),
      );
    };
    // The question itself, then a variable that starts as its answer, or is set to another's.
    expect(compared(ask('Left', 'Right')).slice(0, 3)).toEqual(['Left', 'Right', 'Other words…']);
    // One nobody has written yet isn't offered.
    expect(compared(ask('Left', '')).slice(0, 2)).toEqual(['Left', 'Other words…']);
    const local: Statement = {
      ...{ id: mint(), kind: 'local', name: 'door', type: TEXT },
      value: ask('Left', 'Right'),
    };
    const read = (): Expression => ({ id: mint(), kind: 'variableRef', variable: local.id });
    expect(compared(read(), local).slice(0, 2)).toEqual(['Left', 'Right']);
    const again: Statement = {
      ...{ id: mint(), kind: 'assign' },
      ...{ target: read(), value: ask('Right', 'Neither') },
    };
    expect(compared(read(), local, again).slice(0, 4)).toEqual([
      'Left',
      'Right',
      'Neither',
      'Other words…',
    ]);
    // Any other words have none.
    expect(compared(words_('Left'))[0]).toBe('Other words…');
  });
});

describe('chance, on no object (spec 22, section 7.3)', () => {
  const group = (choices: readonly Choice[]) =>
    choices.find((c) => c.words === 'random')?.choices ?? [];
  const amount = { kind: 'value', node: ID.move, slot: 'args', param: 'amount' } as const;
  const put = (program: Program, place: ValuePlace, value: Expression): Program => {
    const result = canDrop(program, place, value);
    if (!result.ok) throw new Error(result.reason);
    return result.program;
  };
  const NUMBER = { kind: 'story', name: 'Number' } as const;
  const WHOLE = { kind: 'story', name: 'WholeNumber' } as const;

  it('offers both kinds of number where any goes, and only whole ones where one must be', () => {
    expect(words(group(cascadeFor(scene(), amount, mint)))).toEqual([
      'random whole number from ??? to ???',
      'random number with decimals from ??? to ???',
      'random item from ???',
    ]);
    const { program, place } = withBlock(newControl('count', mint), 'times');
    expect(words(group(cascadeFor(program, place, mint)))).toEqual([
      'random whole number from ??? to ???',
      'random item from ???',
    ]);
  });

  it('asks for the two ends, whole or not as it is', () => {
    const [whole, decimals] = group(cascadeFor(scene(), amount, mint)).map((c) => c.value!);
    for (const [value, type] of [
      [whole!, WHOLE],
      [decimals!, NUMBER],
    ] as const) {
      const ends = emptySlots(value);
      expect(ends.map((e) => e.slot)).toEqual(['from', 'to']);
      const program = put(scene(), amount, value);
      for (const end of ends) expect(wantedAt(program, end)).toEqual(type);
    }
  });

  it('asks for a list of what goes there, then for two things to choose from', () => {
    const say = withBlock(call(field(ID.cat), 'say', { text: none() }), 'args', 'text');
    const item = cascadeFor(say.program, say.place, mint).find(
      (c) => c.words === 'random item from ???',
    )!.value!;
    const [list] = emptySlots(item);
    expect(list).toEqual({ kind: 'value', node: item.id, slot: 'list' });
    const asked = put(say.program, say.place, item);
    expect(wantedAt(asked, list!)).toEqual({ kind: 'array', of: { kind: 'story', name: 'Text' } });
    const made = cascadeFor(asked, list!, mint).at(-1)!;
    expect(made.words).toBe('A new list');
    const items = emptySlots(made.value!);
    expect(items.map((i) => [i.slot, i.param])).toEqual([
      ['items', '0'],
      ['items', '1'],
    ]);
    const filled = put(asked, list!, made.value!);
    expect(wantedAt(filled, items[0]!)).toEqual({ kind: 'story', name: 'Text' });
    expect(words(cascadeFor(filled, items[0]!, mint))).toContain('Other words…');
  });

  it('won’t leave it with nothing to choose from', () => {
    const say = withBlock(call(field(ID.cat), 'say', { text: none() }), 'args', 'text');
    const list: Expression = {
      ...{ id: mint(), kind: 'arrayOf' },
      of: { kind: 'story', name: 'Text' },
      items: [{ id: mint(), kind: 'text', value: 'Hello' }],
    };
    const program = put(say.program, say.place, { id: mint(), kind: 'randomItem', list });
    expect(itemChange(program, list.id, 0, null)).toEqual({
      ok: false,
      reason: 'This list is empty, so there’s nothing to choose from. Add something to it.',
    });
  });

  it('isn’t offered for a sound or a scene, which are read from the blocks themselves', () => {
    const play = withBlock(
      call(field(ID.cat), 'playAudio', { audioSource: none() }),
      ...(['args', 'audioSource'] as const),
    );
    const go = withBlock(call(self(), 'goToScene', { scene: none() }), 'args', 'scene');
    for (const { program, place } of [play, go])
      expect(words(cascadeFor(program, place, mint))).not.toContain('random item from ???');
  });
});

describe('maths and tests, as Alice offers them (the owner’s choice of 2 Dec 2026; 7.18)', () => {
  const group = (choices: readonly Choice[], name: string) =>
    choices.find((c) => c.words === name)?.choices ?? [];
  const amount = { kind: 'value', node: ID.move, slot: 'args', param: 'amount' } as const;

  it('offers a number’s maths, each with two empty sides to ask for', () => {
    const maths = group(cascadeFor(scene(), amount, mint), 'maths');
    expect(words(maths)).toEqual([
      '??? + ???',
      '??? − ???',
      '??? × ???',
      '??? ÷ ???',
      'remainder of ??? ÷ ???',
    ]);
    const plus = maths[0]!.value!;
    expect(plus).toMatchObject({ kind: 'arithmetic', op: 'add' });
    expect(emptySlots(plus)).toEqual([
      { kind: 'value', node: plus.id, slot: 'left' },
      { kind: 'value', node: plus.id, slot: 'right' },
    ]);
    // Put in, it fits the move's amount, and its sides want numbers.
    const result = canDrop(scene(), amount, plus);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(wantedAt(result.program, { kind: 'value', node: plus.id, slot: 'left' })).toEqual({
      kind: 'story',
      name: 'Number',
    });
  });

  it('keeps a whole number whole: no ÷, and whole numbers on each side', () => {
    const count = newControl('count', mint);
    const { program, place } = withBlock(count, 'times');
    const maths = group(cascadeFor(program, place, mint), 'maths');
    expect(words(maths)).toEqual(['??? + ???', '??? − ???', '??? × ???', 'remainder of ??? ÷ ???']);
    const result = canDrop(program, place, maths[0]!.value!);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const left = { kind: 'value', node: maths[0]!.value!.id, slot: 'left' } as const;
    expect(wantedAt(result.program, left)).toEqual({ kind: 'story', name: 'WholeNumber' });
    expect(words(cascadeFor(result.program, left, mint))).not.toContain('0.5');
  });

  it('offers compare, and and, or, not, for a condition', () => {
    const branch = newControl('if', mint);
    const { program, place } = withBlock(branch, 'condition');
    const choices = cascadeFor(program, place, mint);
    expect(words(group(choices, 'compare'))).toEqual([
      '??? = ???',
      '??? = ???, ignoring capitals',
      '??? ≠ ???',
      '??? < ???',
      '??? ≤ ???',
      '??? > ???',
      '??? ≥ ???',
    ]);
    const logic = group(choices, 'and, or, not');
    expect(words(logic)).toEqual(['??? and ???', '??? or ???', 'not ???']);
    expect(emptySlots(logic[2]!.value!)).toEqual([
      { kind: 'value', node: logic[2]!.value!.id, slot: 'value' },
    ]);
  });

  it('lets = take any value until one side is chosen, then the other side’s kind', () => {
    const branch = newControl('if', mint);
    const { program, place } = withBlock(branch, 'condition');
    const equal = group(cascadeFor(program, place, mint), 'compare')[0]!.value!;
    const result = canDrop(program, place, equal);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const left = { kind: 'value', node: equal.id, slot: 'left' } as const;
    const any = words(cascadeFor(result.program, left, mint));
    expect(any).toEqual(expect.arrayContaining(['1', 'Other words…', 'true', 'false']));
    // With 7 on the left, the right wants a number.
    const seven = canDrop(program, place, { ...equal, left: num(7) } as typeof equal);
    expect(seven.ok).toBe(true);
    if (!seven.ok) return;
    const right = { kind: 'value', node: equal.id, slot: 'right' } as const;
    expect(words(cascadeFor(seven.program, right, mint))).not.toContain('Other words…');
  });

  it('offers only words for either side of "=, ignoring capitals"', () => {
    const { program, place } = withBlock(newControl('if', mint), 'condition');
    const same = group(cascadeFor(program, place, mint), 'compare')[1]!.value!;
    expect(same).toMatchObject({ kind: 'compare', op: 'sameWord' });
    const result = canDrop(program, place, same);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const slot of ['left', 'right'] as const) {
      const side = { kind: 'value', node: same.id, slot } as const;
      const offered = words(cascadeFor(result.program, side, mint));
      expect(offered).toContain('Other words…');
      expect(offered).not.toContain('true');
      expect(offered).not.toContain('1');
    }
    const seven = canDrop(program, place, { ...same, left: num(7) } as typeof same);
    expect(seven.ok).toBe(false);
  });

  it('offers "joined to" for words, which takes any value: a number in a variable too', () => {
    const say = newCall(scene(), field(ID.cat), { kind: 'story', name: 'say' }, false, mint);
    const { program, place } = withBlock(say as Statement, 'args', 'text');
    const join = cascadeFor(program, place, mint).find((c) => c.words === '??? joined to ???');
    expect(join?.value).toMatchObject({ kind: 'join' });
    const result = canDrop(program, place, join!.value!);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const right = { kind: 'value', node: join!.value!.id, slot: 'right' } as const;
    expect(words(cascadeFor(result.program, right, mint))).toEqual(
      expect.arrayContaining(['Other words…', 'true', 'false']),
    );
  });
});

describe('a character’s moves (17 Dec 2026)', () => {
  it('come in a submenu for each group', () => {
    const doMove = withBlock(call(field(ID.cat), 'doMove'), 'args', 'move');
    const choices = cascadeFor(doMove.program, doMove.place, mint);
    expect(words(choices)).toEqual([
      'jumps',
      'dodges',
      'exercise',
      'work and tools',
      'fishing',
      'other moves',
      'random item from ???',
    ]);
    expect(words(choices[0]!.choices!)).toEqual(['jump', 'do a long jump']);
    expect(words(choices[4]!.choices!)).toContain('reel in');
    expect(choices[3]!.choices![0]!.value).toMatchObject({
      kind: 'enum',
      type: 'BodyMove',
      value: 'chop',
    });
  });

  it('carry the pictures the editor has, in submenus too, and none it hasn’t', () => {
    const doMove = withBlock(call(field(ID.cat), 'doMove'), 'args', 'move');
    const asked: string[] = [];
    const choices = cascadeFor(doMove.program, doMove.place, mint, {
      pictureOf: (type, value) => {
        asked.push(`${type}.${value}`);
        return value === 'chop' ? { moving: 'chop.webp', still: 'chop.still.webp' } : null;
      },
    });
    const tools = choices[3]!.choices!;
    expect(tools[0]!.picture).toEqual({ moving: 'chop.webp', still: 'chop.still.webp' });
    expect(tools[1]).not.toHaveProperty('picture');
    expect(asked).toContain('BodyMove.fishingReel');
  });
});

describe('a colour’s code', () => {
  const skyOf = (color: Expression) =>
    withBlock(call(self(), 'setAtmosphereColor', { color }), 'args', 'color');

  it('is the colour, by its name if it has one, and anything else gets a reason', () => {
    expect(answer('colour', ' 3A7BD5 ', mint)).toMatchObject({
      ok: true,
      value: { kind: 'text', value: '#3a7bd5' },
    });
    expect(answer('colour', '#ff0000', mint)).toMatchObject({
      ok: true,
      value: { kind: 'enum', type: 'Color', value: 'red' },
    });
    for (const typed of ['', 'red', '#12345'])
      expect(answer('colour', typed, mint)).toEqual({
        ok: false,
        reason:
          'That isn’t a colour code. Type # and six characters, using only 0 to 9 and A to F.',
      });
  });

  it('goes into the block, which then starts the box with it', () => {
    const { program, place } = skyOf(none());
    expect(colourCodeAt(program, place)).toBe('');
    const typed = answer('colour', '#3a7bd5', mint);
    if (!typed.ok) throw new Error(typed.reason);
    const put = canDrop(program, place, typed.value);
    if (!put.ok) throw new Error(put.reason);
    expect(put.label).toContain('mixed blue (#3A7BD5)');
    expect(colourCodeAt(put.program, place)).toBe('#3A7BD5');
    // Undo tells one mixed blue from another, as no patch of the colour is beside the words.
    const other = answer('colour', '#3a7bd6', mint);
    const again = other.ok && canDrop(put.program, place, other.value);
    expect(again && again.ok && again.label).toContain(
      'Change mixed blue (#3A7BD5) to mixed blue (#3A7BD6)',
    );
    const red = skyOf({ id: mint(), kind: 'enum', type: 'Color', value: 'red' });
    expect(colourCodeAt(red.program, red.place)).toBe('#FF0000');
  });
});
