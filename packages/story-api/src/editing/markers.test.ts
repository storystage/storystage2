import {
  nodeId,
  validateProgram,
  type Args,
  type Expression,
  type FieldDecl,
  type MethodDecl,
  type Program,
  type Statement,
  type TypeRef,
} from '@storystage/ast';
import { describe, expect, it } from 'vitest';
import { ENTRIES, entriesOf, findEvent } from '../catalog/index.ts';
import { DETAILS } from '../catalog/details.ts';
import { canAct, takesMarker } from '../catalog/markers.ts';
import { checkProgram } from '../catalog/program-check.ts';
import { cascadeFor, type Choice } from './cascade.ts';
import { palette } from './palette.ts';
import { call, field, ID, mint, none, scene, self } from './testing.ts';

// Spec 02, section 2a: a marker is a place to go to or face, and nothing else. The check and the
// menus are asked about every block there is, so they can't disagree with the rule.

const MARKER = nodeId('markfl');
const TYPE: TypeRef = { kind: 'story', name: 'Marker' };
const spot: FieldDecl = { id: MARKER, kind: 'field', name: 'spot', type: TYPE, initial: null };
const marker = () => field(MARKER);

/** The scene with a marker called `spot`, these statements, and the learner's own `methods`. */
function marked(body: Statement[], methods: MethodDecl[] = []): Program {
  const made = scene(body);
  return {
    ...made,
    types: made.types.map((t) =>
      t.id === ID.scene
        ? { ...t, fields: [...t.fields, spot], methods: [...t.methods, ...methods] }
        : t,
    ),
  };
}

/** What the check says about markers, by the rule it broke. */
const refused = (program: Program) =>
  checkProgram(program)
    .map((p) => p.key)
    .filter((key) => /marker/i.test(key));

const names = (choices: readonly Choice[]): string[] =>
  choices.flatMap((c) => [c.words, ...names(c.choices ?? [])]);

const using = (name: string, isFunction: boolean, args: Args, details: Args = {}): Statement => {
  const target = field(ENTRIES.find((e) => e.name === name)!.on === 'Camera' ? ID.camera : ID.cat);
  if (!isFunction) return { ...call(target, name, args), details };
  const asked: Expression = {
    id: mint(),
    kind: 'functionCall',
    target,
    callee: { kind: 'story', name },
    args,
    details,
  };
  return { id: mint(), kind: 'local', name: 'answer', type: numberType, value: asked };
};
const numberType: TypeRef = { kind: 'story', name: 'Number' };

/** Every block and question the cat or the camera has with a thing in it, and where. */
const PLACES = [...entriesOf('Biped'), ...entriesOf('Camera').filter((e) => e.on === 'Camera')]
  .flatMap((e) => [
    ...e.params
      .filter((p) => /^Thing/.test(p.type))
      .map((p) => ({ entry: e, param: p.name, isDetail: false, isList: p.type === 'Thing[]' })),
    ...e.details
      .filter((d) => DETAILS[d]!.type === 'Thing')
      .map((d) => ({ entry: e, param: d, isDetail: true, isList: false })),
  ])
  .map((p) => ({ ...p, name: `${p.entry.name}, ${p.param}` }));

describe('a marker as the thing a block is about', () => {
  it('is tried everywhere there is', () => {
    expect(PLACES.length).toBeGreaterThan(45);
    expect(new Set(PLACES.filter((p) => p.isDetail).map((p) => p.param))).toEqual(
      new Set(['asSeenBy', 'upAsSeenBy']),
    );
  });

  it.each(PLACES)('$name: the check and the menu agree with the rule', (place) => {
    const { entry, param, isDetail, isList } = place;
    const empty = Object.fromEntries(entry.params.map((p) => [p.name, none()]));
    const value: Expression = isList
      ? { id: mint(), kind: 'arrayOf', of: TYPE, items: [marker()] }
      : marker();
    const block = isDetail
      ? using(entry.name, entry.kind === 'function', empty, { [param]: value })
      : using(entry.name, entry.kind === 'function', { ...empty, [param]: value });
    const program = marked([block]);
    const takes = !isList && takesMarker(entry.name, param);
    expect(refused(program)).toEqual(takes ? [] : ['noMarkerHere']);

    const node = block.kind === 'local' ? block.value.id : block.id;
    const at = { kind: 'value', node, slot: isDetail ? 'details' : 'args', param } as const;
    expect(names(cascadeFor(program, at, mint)).includes('spot')).toBe(takes);
  });

  it('isn’t one of a list of things, nor in an event', () => {
    const things: TypeRef = { kind: 'story', name: 'Thing' };
    const list = (of: TypeRef): Expression => ({
      id: mint(),
      kind: 'arrayOf',
      of,
      items: [marker()],
    });
    expect(refused(marked([call(field(ID.camera), 'frameShot', { shot: none(), targets: list(things) })]))).toEqual(['noMarkerHere']); // prettier-ignore
    const made = marked([]);
    const listening = (event: string, args: Args): Program => ({
      ...made,
      types: made.types.map((t) =>
        t.id === ID.scene
          ? {
              ...t,
              listeners: [
                { id: mint(), kind: 'listener', event, args, details: {}, params: [], body: [] },
              ],
            }
          : t,
      ),
    });
    expect(findEvent('moveWithArrowKeys')).toBeDefined();
    expect(refused(listening('moveWithArrowKeys', { object: marker() }))).toEqual(['noMarkerHere']);
    expect(refused(listening('collisionStart', { setA: list(TYPE), setB: none() }))).toEqual([
      'noMarkerHere',
    ]);
  });
});

describe('a marker as what acts', () => {
  it('has no block and no question, whatever the catalogue gives it', () => {
    expect(canAct('Marker')).toBe(false);
    expect(canAct('Camera')).toBe(true);
    for (const e of entriesOf('Marker').filter((x) => x.kind === 'procedure')) {
      const args = Object.fromEntries(e.params.map((p) => [p.name, none()]));
      expect(refused(marked([call(marker(), e.name, args)])), e.name).toEqual(['markerActs']);
    }
    const program = marked([]);
    expect(palette(program, marker(), ID.scene, 'actions')).toEqual([]);
    // Maths and tests aren't any object's own.
    const calls = palette(program, marker(), ID.scene, 'questions')
      .flatMap((g) => g.items)
      .filter((i) => i.kind === 'call');
    expect(calls).toEqual([]);
  });

  it('isn’t asked anything in the menu of tests', () => {
    const test: Statement = {
      id: mint(),
      kind: 'if',
      condition: none(),
      then: [],
      else: [],
    };
    const menu = cascadeFor(
      marked([test]),
      { kind: 'value', node: test.id, slot: 'condition' },
      mint,
    );
    expect(menu.map((c) => c.words)).toContain('cat');
    expect(menu.map((c) => c.words)).not.toContain('spot');
  });

  it('says why in plain words', () => {
    const [acts] = checkProgram(marked([call(marker(), 'move', { direction: none(), amount: none() })])); // prettier-ignore
    expect(acts!.reason).toBe(
      'A marker only marks a place, so it can’t do anything. Choose something else.',
    );
    const [here] = checkProgram(marked([call(field(ID.cat), 'setVehicle', { vehicle: marker() })]));
    expect(here!.reason).toBe('A marker can’t go here. Choose something else.');
  });
});

describe('a marker in a learner’s own block', () => {
  const input = (type: string) => ({
    id: nodeId('wherep'),
    kind: 'parameter' as const,
    name: 'where',
    type: { kind: 'story' as const, name: type },
    default: null,
  });
  const where = (): Expression => ({ id: mint(), kind: 'variableRef', variable: nodeId('wherep') });
  const visit = (type: string, ...body: Statement[]): MethodDecl => ({
    id: nodeId('visitm'),
    kind: 'method',
    name: 'visit',
    params: [input(type)],
    returns: null,
    body,
  });
  const starting = (value: Expression): Statement => ({
    ...call(self(), 'delay', { wherep: value }),
    callee: { kind: 'user', method: nodeId('visitm') },
  });

  it('goes only in an input for a marker, which can be gone to but can’t act', () => {
    const goes = call(field(ID.cat), 'moveTo', { target: where() });
    const good = marked([starting(marker())], [visit('Marker', goes)]);
    expect(validateProgram(good, { check: (p) => checkProgram(p) })).toEqual([]);
    const inside = { kind: 'value', node: goes.id, slot: 'args', param: 'target' } as const;
    expect(names(cascadeFor(good, inside, mint))).toContain('where');

    expect(refused(marked([starting(marker())], [visit('Thing')]))).toEqual(['noMarkerHere']);
    const acts = call(where(), 'move', { direction: none(), amount: none() });
    expect(refused(marked([], [visit('Marker', acts)]))).toEqual(['markerActs']);
  });

  it('isn’t kept in a variable for something else', () => {
    const kept = (name: string): Statement => ({
      id: mint(),
      kind: 'local',
      name: 'thing',
      type: { kind: 'story', name },
      value: marker(),
    });
    expect(refused(marked([kept('Marker')]))).toEqual([]);
    expect(refused(marked([kept('Thing')]))).toEqual(['noMarkerHere']);
  });
});
