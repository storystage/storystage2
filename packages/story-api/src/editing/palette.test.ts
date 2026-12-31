import { describe, expect, it } from 'vitest';
import { isBuilt } from '../catalog/catalog.ts';
import { ENTRIES } from '../catalog/entries.ts';
import { STORY_LIBRARY } from '../procedures/library.ts';
import strings from '../strings/en-GB.json' with { type: 'json' };
import { emptySlots } from './cascade.ts';
import { nodeId, type Program } from '@storystage/ast';
import { CATEGORIES, palette, paletteKey, speakerOf } from './palette.ts';
import { describer } from './words.ts';
import { field, ID, scene, self } from './testing.ts';

const program = scene();
const keys = (groups: ReturnType<typeof palette>) => groups.map((g) => g.key);
const words = (groups: ReturnType<typeof palette>, key: string) =>
  groups.find((g) => g.key === key)?.items.map((i) => i.words) ?? [];

describe('categories', () => {
  it('put every block in exactly one, on the right tab (spec 14, 2.1)', () => {
    const placed = CATEGORIES.flatMap((c) => c.blocks);
    expect(placed.length).toBe(new Set(placed).size);
    const names = [...new Set(ENTRIES.map((e) => e.name))];
    expect(names.filter((n) => !placed.includes(n))).toEqual([]);
    expect(placed.filter((n) => !names.includes(n))).toEqual([]);
    for (const c of CATEGORIES)
      for (const name of c.blocks) {
        const kinds = new Set(ENTRIES.filter((e) => e.name === name).map((e) => e.kind));
        expect([...kinds], name).toEqual([c.tab === 'actions' ? 'procedure' : 'function']);
      }
  });

  it('all have words', () => {
    const all = strings as Record<string, string>;
    for (const c of CATEGORIES) expect(all[`category.${c.key}`], c.key).toBeTruthy();
    expect(all['category.yours']).toBeTruthy();
    expect(all['category.fromScript']).toBeTruthy();
  });
});

describe('palette', () => {
  it('lists a biped’s actions in Alice’s order, with ??? for each value', () => {
    const groups = palette(program, field(ID.cat), ID.scene, 'actions');
    expect(keys(groups).slice(0, 3)).toEqual(['sayThink', 'position', 'orientation']);
    expect(words(groups, 'sayThink')).toEqual([
      'cat say ???',
      'cat think ???',
      'cat speak line ???',
    ]);
    expect(words(groups, 'position')[0]).toBe('cat move ??? ???');
    expect(keys(groups)).toContain('movingAbout');
  });

  it('leaves out a block nothing runs yet, so no film stops at one', () => {
    expect(ENTRIES.filter((e) => !isBuilt(e)).map((e) => e.name)).toEqual([]);
    // How the next one that waits is told apart.
    expect(isBuilt({ ...ENTRIES[0]!, runs: 'needs:something' })).toBe(false);
    // Everything else is run: by the story library, or by the runtime itself.
    for (const e of ENTRIES.filter(isBuilt))
      expect(e.runs === 'runtime' || Object.hasOwn(STORY_LIBRARY, e.name), e.name).toBe(true);
  });

  it('offers the questions to the viewer on anything that can act (spec 22, section 7)', () => {
    for (const target of [field(ID.cat), field(ID.camera), self()]) {
      const asks = words(palette(program, target, ID.scene, 'questions'), 'askTheAudience');
      expect(asks).toHaveLength(5);
      // Choosing needs no typing, so it comes first (section 7.1).
      expect(asks[0]).toMatch(/ask to choose: \?\?\? from \?\?\?$/);
      expect(asks[1]).toMatch(/ask yes or no: \?\?\?$/);
    }
  });

  it('offers only what the class has', () => {
    const chair = keys(palette(program, field(ID.chair), ID.scene, 'actions'));
    expect(chair).not.toContain('movingAbout');
    expect(chair).not.toContain('scenes');
    expect(keys(palette(program, self(), ID.scene, 'actions'))).toContain('scenes');
    expect(words(palette(program, field(ID.camera), ID.scene, 'actions'), 'camera')).toContain(
      'camera frame a ??? of ???',
    );
  });

  it('keeps the camera’s looks with its other blocks, and off everything else (spec 21, section 6)', () => {
    expect(words(palette(program, field(ID.camera), ID.scene, 'actions'), 'camera')).toEqual([
      'camera change the viewing angle to ???',
      'camera frame a ??? of ???',
      'camera focus on ???',
      'camera focus on everything',
      'camera change the film colours to ???',
      'camera change the dark corners to ???',
      'camera change the sun flare to ???',
    ]);
    expect(keys(palette(program, field(ID.cat), ID.scene, 'actions'))).not.toContain('camera');
  });

  it('gives a light its own group on each tab, and nothing a model has (spec 21, section 5)', () => {
    const lit: Program = {
      ...program,
      types: program.types.map((t) => ({
        ...t,
        fields: t.fields.map((f) =>
          f.id === ID.chair ? { ...f, type: { kind: 'story', name: 'Light' } } : f,
        ),
      })),
    };
    const actions = palette(lit, field(ID.chair), ID.scene, 'actions');
    expect(words(actions, 'light')).toEqual([
      'chair change brightness to ???',
      'chair change colour to ???',
      'chair change reach to ???',
    ]);
    expect(keys(actions)).toEqual(expect.arrayContaining(['position', 'orientation', 'rideOn']));
    for (const key of ['sayThink', 'size', 'appearance', 'specialEffects'])
      expect(keys(actions), key).not.toContain(key);
    const questions = palette(lit, field(ID.chair), ID.scene, 'questions');
    expect(words(questions, 'light')).toEqual(['chair brightness', 'chair colour', 'chair reach']);
  });

  it('doesn’t offer the scene’s script as a block: it runs when the scene starts (14, 3a)', () => {
    const yours = words(palette(program, self(), ID.scene, 'actions'), 'yours');
    expect(yours.filter((w) => /myFirstMethod|scene starts/.test(w))).toEqual([]);
  });

  it('puts the learner’s own procedures first', () => {
    const groups = palette(program, field(ID.rex), ID.scene, 'actions');
    expect(groups[0]).toMatchObject({ key: 'yours', words: 'your own' });
    expect(words(groups, 'yours')).toEqual(['rex hop height ???']);
    expect(keys(groups)).toContain('position');
  });

  it('lists questions on their own tab', () => {
    const groups = palette(program, field(ID.cat), ID.scene, 'questions');
    expect(keys(groups)).toContain('whereThingsAre');
    expect(keys(groups)).not.toContain('sayThink');
    expect(words(groups, 'whereThingsAre')).toContain('cat is touching ???');
  });

  it('returns a callee each editor can build from', () => {
    const [first] = palette(program, field(ID.cat), ID.scene, 'actions');
    expect(first?.items[0]).toMatchObject({ kind: 'call', callee: { kind: 'story', name: 'say' } });
    expect(paletteKey(first!.items[0]!)).toBe('story:say');
  });

  it('ends the Questions tab with maths, chance and tests, for any object (7.18)', () => {
    for (const target of [field(ID.cat), field(ID.chair), self()]) {
      const groups = palette(program, target, ID.scene, 'questions');
      expect(keys(groups).slice(-5)).toEqual(['maths', 'random', 'compare', 'logic', 'joining']);
      // The scene's own is only for films that have it (spec 22, section 7.3).
      expect(keys(groups)).not.toContain('chance');
    }
    const groups = palette(program, field(ID.cat), ID.scene, 'questions');
    expect(groups.slice(-5).map((g) => g.words)).toEqual([
      'maths',
      'random',
      'compare',
      'and, or, not',
      'words',
    ]);
    expect(words(groups, 'maths')).toEqual([
      '??? + ???',
      '??? − ???',
      '??? × ???',
      '??? ÷ ???',
      'remainder of ??? ÷ ???',
    ]);
    expect(words(groups, 'random')).toEqual([
      'random whole number from ??? to ???',
      'random number with decimals from ??? to ???',
      'random item from ???',
    ]);
    expect(words(groups, 'logic')).toEqual(['??? and ???', '??? or ???', 'not ???']);
    expect(words(groups, 'joining')).toEqual(['??? joined to ???']);
    // Each is the whole value, sides empty, with a key of its own.
    const plus = groups.find((g) => g.key === 'maths')!.items[0]!;
    expect(plus.kind).toBe('value');
    if (plus.kind !== 'value') return;
    expect(plus.value).toMatchObject({ kind: 'arithmetic', op: 'add' });
    expect(emptySlots(plus.value)).toHaveLength(2);
    expect(paletteKey(plus)).toBe('value:add');
    const all = groups.slice(-5).flatMap((g) => g.items.map(paletteKey));
    expect(all).toContain('value:not');
    expect(all).toContain('value:join');
    expect(all).toContain('value:randomWholeNumber');
    expect(all).toContain('value:randomItem');
    expect(new Set(all).size).toBe(all.length);
  });

  it('doesn’t put maths and tests on the Actions tab', () => {
    expect(keys(palette(program, field(ID.cat), ID.scene, 'actions'))).not.toContain('maths');
  });
});

describe('from the script (spec 06, 4.1; the owner’s choice of 2 Dec 2026)', () => {
  const lines = [
    { id: 'l1', speaker: 'PIP', words: 'Oh no, the ice is moving!' },
    { id: 'l2', speaker: 'GULL', words: 'Hold on, Pip.' },
  ];

  it('offers each of the scene’s lines, in order, after say and think', () => {
    const groups = palette(program, field(ID.cat), ID.scene, 'actions', { lines });
    expect(keys(groups).slice(0, 3)).toEqual(['sayThink', 'fromScript', 'position']);
    expect(groups[1]!.words).toBe('from the script');
    expect(words(groups, 'fromScript')).toEqual([
      'PIP: Oh no, the ice is moving!',
      'GULL: Hold on, Pip.',
    ]);
    expect(groups[1]!.items.map(paletteKey)).toEqual(['line:l1', 'line:l2']);
  });

  it('makes a whole speak line: the line’s words, and its id as the line detail', () => {
    const groups = palette(program, field(ID.cat), ID.scene, 'actions', { lines });
    const item = groups.find((g) => g.key === 'fromScript')!.items[1]!;
    expect(item.kind).toBe('line');
    if (item.kind !== 'line') return;
    expect(item.line).toEqual(lines[1]);
    expect(item.call).toMatchObject({
      kind: 'call',
      target: { kind: 'fieldRef', field: ID.cat },
      callee: { kind: 'story', name: 'speakLine' },
      args: { text: { kind: 'text', value: 'Hold on, Pip.' } },
      details: { line: { kind: 'text', value: 'l2' } },
    });
    expect(emptySlots(item.call)).toEqual([]);
    expect(describer(program).inside(item.call, ID.scene)).toBe('cat speak line Hold on, Pip.');
  });

  it('is said by the object its speaker names, from any palette (the owner, 2 Dec 2026)', () => {
    const named = [{ id: 'l3', speaker: 'CAT', words: 'Mine.' }];
    const groups = palette(program, field(ID.chair), ID.scene, 'actions', { lines: named });
    const item = groups.find((g) => g.key === 'fromScript')?.items[0];
    expect(item?.kind === 'line' && item.call.target).toMatchObject({
      kind: 'fieldRef',
      target: { kind: 'this' },
      field: ID.cat,
    });
  });

  it('matches a speaker ignoring case, spaces and marks, and only an object that can speak', () => {
    expect(speakerOf(program, ID.scene, 'Cat')?.id).toBe(ID.cat);
    expect(speakerOf(program, ID.scene, ' c-a t ')?.id).toBe(ID.cat);
    expect(speakerOf(program, ID.scene, 'camera')).toBeUndefined();
    expect(speakerOf(program, ID.scene, 'score')).toBeUndefined();
    expect(speakerOf(program, ID.scene, 'DOG')).toBeUndefined();
    expect(speakerOf(program, ID.scene, '')).toBeUndefined();
  });

  it('matches a speaker without accents, as objectName names an object (“Zoë” is zoe)', () => {
    const [scene, ...rest] = program.types;
    const cat = scene!.fields.find((f) => f.id === ID.cat)!;
    const zoe = { ...cat, id: nodeId('zoefld'), name: 'zoe' };
    const cafe = { ...cat, id: nodeId('cafefd'), name: 'cafe' };
    const more = {
      ...program,
      types: [{ ...scene!, fields: [...scene!.fields, zoe, cafe] }, ...rest],
    };
    expect(speakerOf(more, ID.scene, 'ZOË')?.id).toBe(zoe.id);
    expect(speakerOf(more, ID.scene, 'Café')?.id).toBe(cafe.id);
  });

  it('isn’t matched when two objects fit the name: the palette’s object says it', () => {
    const [scene, ...rest] = program.types;
    const twin = {
      ...scene!.fields.find((f) => f.id === ID.cat)!,
      id: nodeId('cattwn'),
      name: 'CAT',
    };
    const twins = { ...program, types: [{ ...scene!, fields: [...scene!.fields, twin] }, ...rest] };
    expect(speakerOf(twins, ID.scene, 'cat')).toBeUndefined();
  });

  it('is said by the palette’s object when no object is named so; the scene itself has none', () => {
    const groups = palette(program, field(ID.chair), ID.scene, 'actions', { lines });
    const item = groups.find((g) => g.key === 'fromScript')?.items[0];
    expect(item?.kind === 'line' && item.call.target).toMatchObject({ field: ID.chair });
    expect(keys(palette(program, self(), ID.scene, 'actions', { lines }))).not.toContain(
      'fromScript',
    );
  });

  it('isn’t there without lines, on the Questions tab, or for what can’t speak a line', () => {
    expect(keys(palette(program, field(ID.cat), ID.scene, 'actions'))).not.toContain('fromScript');
    expect(keys(palette(program, field(ID.cat), ID.scene, 'actions', { lines: [] }))).not.toContain(
      'fromScript',
    );
    expect(keys(palette(program, field(ID.cat), ID.scene, 'questions', { lines }))).not.toContain(
      'fromScript',
    );
    expect(keys(palette(program, field(ID.camera), ID.scene, 'actions', { lines }))).not.toContain(
      'fromScript',
    );
  });
});
