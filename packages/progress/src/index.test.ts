import {
  nodeId,
  openProgram,
  type Expression,
  type FieldDecl,
  type FilmValues,
  type NodeId,
  type Program,
  type Statement,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import { isProgress, progressBytes, progressIn, type Progress } from '@storystage/host';
import type { Production, SceneId } from '@storystage/production';
import { describe, expect, it, vi } from 'vitest';
import type * as maySave from '@storystage/story-api/may-save';
import { filmPlaces } from './index.ts';

let next = 0;
const id = () => nodeId(`n${(next++).toString(36).padStart(5, '0')}`);
const story = (name: string): TypeRef => ({ kind: 'story', name });
const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const whole = (value: number): Expression => ({ id: id(), kind: 'wholeNumber', value });
const text = (value: string): Expression => ({ id: id(), kind: 'text', value });
const yesNo = (value: boolean): Expression => ({ id: id(), kind: 'boolean', value });
const variable = (name: string, type: string, initial: Expression | null, as = id()) =>
  ({ id: as, kind: 'field', name, type: story(type), initial }) as const satisfies FieldDecl;

const CAT = variable('cat', 'Biped', null);
const SCORE = variable('score', 'Number', num(0));
const LIVES = variable('lives', 'WholeNumber', whole(3));
const KEY = variable('hasKey', 'Boolean', yesNo(false));
/** Set from words the maker wrote. Its id is a word that every object in JavaScript has. */
const DOOR = variable('door', 'Text', text('shut'), nodeId('constructor'));
/** What somebody typed. */
const NAME = variable('name', 'Text', text('nobody'));

const set = (to: FieldDecl, value: Expression): Statement => ({
  id: id(),
  kind: 'assign',
  target: { id: id(), kind: 'filmRef', field: to.id },
  value,
});
const askName = (): Expression => ({
  id: id(),
  kind: 'functionCall',
  target: { id: id(), kind: 'fieldRef', target: { id: id(), kind: 'this' }, field: CAT.id },
  callee: { kind: 'story', name: 'getStringFromUser' },
  args: { message: text('What’s your name?') },
  details: {},
});

const scene = (n: number, fields: readonly FieldDecl[], body: readonly Statement[]) => {
  const method = { id: id(), kind: 'method', name: 'myFirstMethod', returns: null } as const;
  const type: TypeDecl = {
    id: id(),
    kind: 'type',
    name: `Scene${n}`,
    extends: story('Scene'),
    fields,
    methods: [{ ...method, params: [], body }],
    listeners: [],
  };
  return { type, scene: { id: `s${n}` as SceneId, method: method.id } };
};
const one = scene(1, [CAT], [set(NAME, askName()), set(DOOR, text('open'))]);
const two = scene(2, [], [set(SCORE, num(5)), set(KEY, yesNo(true)), set(LIVES, whole(2))]);
const three = scene(3, [], [set(DOOR, text('ajar'))]);

/** Only what `filmPlaces` reads of a film. The scenes are kept in another order than they play. */
function film(
  order: readonly number[] = [1, 2, 3],
  change: (program: Program) => Program = (p) => p,
) {
  const all = [three, one, two];
  return {
    manifest: { runningOrder: order.map((n) => ({ scene: `s${n}` })) },
    scenes: all.map((s) => s.scene),
    program: change({
      types: all.map((s) => s.type),
      variables: [SCORE, LIVES, KEY, DOOR, NAME],
    } as unknown as Program),
  } as unknown as Production;
}
const S2 = 's2' as SceneId;
const held = (over: Record<string, unknown> = {}) =>
  ({
    [SCORE.id]: 7.5,
    [LIVES.id]: 2,
    [KEY.id]: true,
    [DOOR.id]: 'open',
    [NAME.id]: 'Ava Smith',
    ...over,
  }) as FilmValues;

describe('a place in a film', () => {
  it('carries on with the values it had, and typed words start again', async () => {
    const places = await filmPlaces(film());
    const place = places.place(S2, held())!;
    expect(isProgress(place)).toBe(true);
    expect(place).toMatchObject({
      scene: 1,
      values: { [SCORE.id]: 7.5, [LIVES.id]: 2, [KEY.id]: true },
    });
    expect(Object.keys(place.places)).toEqual([DOOR.id]);

    // Through the file, and a film opened again.
    const file = progressBytes(place);
    expect(new TextDecoder().decode(file)).not.toMatch(/Ava|open/);
    const again = await filmPlaces(film());
    expect(again.read(progressIn(file)!)).toEqual({
      scene: S2,
      // No name in it, so the playback gives that one its first value.
      variables: {
        [SCORE.id]: 7.5,
        [LIVES.id]: 2,
        [KEY.id]: true,
        [DOOR.id]: 'open',
      },
    });
  });

  it('is still there after an update that raises the version of films, and changes nothing else', async () => {
    const made = film([1, 2, 3], (p) => ({ ...p, schemaVersion: '1.0.0' }));
    const place = (await filmPlaces(made)).place(S2, held())!;
    for (const current of ['1.1.0', '1.9.0']) {
      const opened = openProgram(made.program, { current, validate: () => [] });
      if (opened.status !== 'migrated') throw new Error(opened.status);
      expect(opened.program.schemaVersion).toBe(current);
      const after = await filmPlaces({ ...made, program: opened.program });
      expect(after.read(place)).toMatchObject({ scene: S2 });
      expect(after.place(S2, held())).toEqual(place);
    }
  });

  it('leaves out one value that can’t be kept, and saves the rest', async () => {
    const places = await filmPlaces(film());
    for (const [variable, value] of [
      [SCORE, Infinity],
      [SCORE, NaN],
      [SCORE, 'seven'],
      [LIVES, 2.5],
      [KEY, 1],
      [DOOR, 'on fire'],
      [DOOR, 3],
    ] as const) {
      const place = places.place(S2, held({ [variable.id]: value }))!;
      const kept = [...Object.keys(place.values), ...Object.keys(place.places)];
      expect(kept, `${variable.name} ${value}`).toHaveLength(3);
      expect(kept).not.toContain(variable.id);
      expect(isProgress(place)).toBe(true);
    }
    // "constructor" is a good id, and every object has something by that name.
    expect(places.place(S2, { [SCORE.id]: 1 } as FilmValues)!.places).toEqual({});
  });

  it('saves no number, and reads none back, in a film that does sums with a typed one', async () => {
    const ask = { ...askName(), callee: { kind: 'story', name: 'getDoubleFromUser' } };
    const added = set(SCORE, {
      id: id(),
      kind: 'arithmetic',
      op: 'add',
      left: num(1),
      right: ask as Expression,
    });
    const adds = film([1, 2, 3], (p) => ({
      ...p,
      types: p.types.map((t) =>
        t.id === one.type.id
          ? { ...t, methods: t.methods.map((m) => ({ ...m, body: [...m.body, added] })) }
          : t,
      ),
    }));
    const places = await filmPlaces(adds);
    const place = places.place(S2, held({ [SCORE.id]: 38 }))!;
    expect(place.values).toEqual({});
    expect(Object.keys(place.places)).toEqual([DOOR.id]);
    expect(places.read(place)).toEqual({ scene: S2, variables: { [DOOR.id]: 'open' } });
    // A file that has one was made by something else.
    expect(places.read({ ...place, values: { [SCORE.id]: 38 } })).toBe('changed');
  });

  it('is null for a scene the film hasn’t got', async () => {
    expect((await filmPlaces(film())).place('s9' as SceneId, held())).toBeNull();
  });

  it('saves the scene alone where the check isn’t told of every scene', async () => {
    const broken = film();
    const scenes = broken.scenes.filter((s) => s.id !== 's3');
    const places = await filmPlaces({ ...broken, scenes });
    const place = places.place(S2, held())!;
    expect(place).toEqual({ film: place.film, scene: 1, values: {}, places: {} });
  });
});

describe('a place that no longer fits', () => {
  const changedBy = async (other: Production) => {
    const place = (await filmPlaces(film())).place(S2, held())!;
    return (await filmPlaces(other)).read(place) === 'changed';
  };

  it('starts again when anything in the program, or the running order, has changed', async () => {
    expect(await changedBy(film())).toBe(false);
    expect(await changedBy(film([1, 3, 2]))).toBe(true);
    expect(await changedBy(film([1, 2]))).toBe(true);
    // One word that's said, and one variable's name.
    const reworded = (p: Program) =>
      JSON.parse(JSON.stringify(p).replace('What’s your name?', 'Who are you?')) as Program;
    expect(await changedBy(film([1, 2, 3], reworded))).toBe(true);
    const renamed = (p: Program) =>
      JSON.parse(JSON.stringify(p).replace('"score"', '"points"')) as Program;
    expect(await changedBy(film([1, 2, 3], renamed))).toBe(true);
  });

  it('starts again when StoryStage counts the places of words another way', async () => {
    const place = (await filmPlaces(film())).place(S2, held())!;
    vi.resetModules();
    vi.doMock('@storystage/story-api/may-save', async (real) => {
      const all = await real<typeof maySave>();
      return { ...all, WORDS_ORDER: all.WORDS_ORDER + 1 };
    });
    const later = await import('./index.ts');
    expect((await later.filmPlaces(film())).read(place)).toBe('changed');
    vi.doUnmock('@storystage/story-api/may-save');
  });

  it('is the same film however its file is written, its scenes stored or its details dated', async () => {
    const turned = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(turned)
        : typeof value === 'object' && value !== null
          ? Object.fromEntries(
              Object.entries(value)
                .reverse()
                .map(([k, v]) => [k, turned(v)]),
            )
          : value;
    const same = film([1, 2, 3], (p) => turned(p) as Program);
    expect(await changedBy(same)).toBe(false);
    expect(await changedBy({ ...same, scenes: [...same.scenes].reverse() })).toBe(false);
    const manifest = { ...same.manifest, title: 'Another', modified: '2027-01-01' };
    expect(await changedBy({ ...same, manifest } as Production)).toBe(false);
  });

  it('starts again when the file was changed by hand', async () => {
    const places = await filmPlaces(film());
    const place = places.place(S2, held())!;
    const bad: readonly [string, Partial<Progress>][] = [
      ['a scene past the end', { scene: 3 }],
      ['a value of another kind', { values: { ...place.values, [KEY.id]: 1 } }],
      ['half a life', { values: { ...place.values, [LIVES.id]: 1.5 } }],
      ['a variable the film hasn’t got', { values: { ...place.values, nothere1: 1 } }],
      ['a value for typed words', { values: { ...place.values, [NAME.id]: 1 } }],
      ['a place for typed words', { places: { [NAME.id]: 0 } }],
      ['a value for the maker’s words', { values: { ...place.values, [DOOR.id]: 1 } }],
      ['a place for a number', { places: { ...place.places, [SCORE.id]: 0 } }],
      ['a word past the last', { places: { [DOOR.id]: 99 } }],
    ];
    for (const [what, part] of bad) {
      const changed = { ...place, ...part };
      expect(isProgress(changed), what).toBe(true);
      expect(places.read(changed), what).toBe('changed');
    }
    expect(places.read(place)).not.toBe('changed');
  });

  it('fits with fewer variables, as those start at their first values', async () => {
    const places = await filmPlaces(film());
    const place = places.place(S2, {} as Readonly<Record<NodeId, never>>)!;
    expect(places.read(place)).toEqual({ scene: S2, variables: {} });
  });
});
