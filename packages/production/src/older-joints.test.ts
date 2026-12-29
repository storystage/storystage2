// Older films' blocks on joints: turned the other way where they went the wrong way (issue 1441),
// and what may look different (issue 1488).
import {
  nodeId,
  type Args,
  type Call,
  type Expression,
  type FieldDecl,
  type MethodDecl,
  type NodeId,
  type ParameterDecl,
  type Program,
  type Statement,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import {
  backstageId,
  ENTRIES,
  IDENTITY,
  objectId,
  type Quat,
  type StoryClass,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { AIMED_BLOCKS, NEVER_TURNS, TURNS_LEVEL, jointBlocksTheOtherWay } from './older-joints.ts';
import type { TurnedRound } from './turned-round.ts';
import type { Scene } from './types.ts';

let n = 0;
const id = () => nodeId(`n${(n++).toString(36).padStart(5, '0')}`);
const story = (name: string): TypeRef => ({ kind: 'story', name });

// ---- Values
const self = (): Expression => ({ id: id(), kind: 'this' });
const num = (value: number): Expression => ({ id: id(), kind: 'number', value });
const choice = (type: string, value: string): Expression => ({
  id: id(),
  kind: 'enum',
  type,
  value,
});
const tip = (value: string) => choice('TurnDirection', value);
const lean = (value: string) => choice('RollDirection', value);
const ref = (variable: NodeId): Expression => ({ id: id(), kind: 'variableRef', variable });
const get = (name: string, target: Expression, args: Args = {}): Expression => ({
  ...{ id: id(), kind: 'functionCall', target, args, details: {} },
  callee: { kind: 'story', name },
});
const joint = (of: Expression, name = 'head') =>
  get('getJoint', of, { joint: choice('JointId', name) });

// ---- Blocks
const call = (target: Expression, name: string, args: Args = {}, details: Args = {}): Call => ({
  ...{ id: id(), kind: 'call', target, args, details },
  callee: { kind: 'story', name },
});
const own = (method: NodeId, args: Args = {}, target = self()): Call => ({
  ...{ id: id(), kind: 'call', target, args, details: {} },
  callee: { kind: 'user', method },
});
const turn = (on: Expression, direction: Expression, amount = num(0.25)) =>
  call(on, 'turn', { direction, amount });
const roll = (on: Expression, direction: Expression, amount = num(0.25)) =>
  call(on, 'roll', { direction, amount });
const local = (type: string, value: Expression): Extract<Statement, { kind: 'local' }> => ({
  ...{ id: id(), kind: 'local', name: 'it', value },
  type: story(type),
});
const input = (name: string, type: string): ParameterDecl => ({
  ...{ id: id(), kind: 'parameter', name, default: null },
  type: story(type),
});
const method = (body: readonly Statement[], more: Partial<MethodDecl> = {}): MethodDecl => ({
  ...{ id: id(), kind: 'method', name: 'm', returns: null, params: [], body },
  ...more,
});

// ---- A film: Agnes and Osa were turned round, Pat wasn't, and nobody can tell about Lost.
const TURNED: TurnedRound = (model) =>
  model === 'class/Biped/lost' ? null : String(model).startsWith('osa/');
interface Thing {
  readonly name: string;
  readonly model: string;
  readonly class?: StoryClass;
  readonly rotation?: Quat;
  readonly type?: TypeRef;
  /** What its set-up has it riding. */
  readonly on?: string;
}
const agnes: Thing = { name: 'agnes', model: 'osa/Biped/agnes' };
const osa: Thing = { name: 'osa', model: 'osa/Biped/osa' };
const pat: Thing = { name: 'pat', model: 'makehuman/Biped/p01' };
const lost: Thing = { name: 'lost', model: 'class/Biped/lost' };
const bench: Thing = { name: 'bench', model: 'quaternius/Prop/bench', class: 'Prop' };
const sofa: Thing = { name: 'sofa', model: 'quaternius/Prop/sofa', class: 'Prop' };
const markA: Thing = { name: 'spot', model: 'marker' };
const camera: Thing = { name: 'camera', model: 'camera' };

interface Made {
  readonly fields: Readonly<Record<string, FieldDecl>>;
  readonly the: (name: string) => Expression;
}
const NOT_OBJECTS: Readonly<Record<string, string>> = { marker: 'Marker', camera: 'Camera' };

/** One scene with these things in it, its code made from them. */
function film(
  things: readonly Thing[],
  body: (made: Made) => readonly Statement[],
  more: (made: Made) => {
    methods?: readonly MethodDecl[];
    types?: readonly TypeDecl[];
  } = () => ({}),
  scene = 'one',
): { program: Program; scenes: readonly Scene[] } {
  const fields = Object.fromEntries(
    things.map((t): [string, FieldDecl] => [
      t.name,
      {
        ...{ id: id(), kind: 'field', name: t.name, initial: null },
        type: t.type ?? story(NOT_OBJECTS[t.model] ?? t.class ?? 'Biped'),
      },
    ]),
  );
  const the = (name: string): Expression => ({
    ...{ id: id(), kind: 'fieldRef', target: self() },
    field: fields[name]!.id,
  });
  const made = { fields, the };
  const { methods = [], types = [] } = more(made);
  const main = method(body(made), { name: 'main' });
  const at = (t: Thing) => ({ ...IDENTITY, rotation: t.rotation ?? IDENTITY.rotation });
  return {
    program: {
      schemaVersion: '1.0.0',
      types: [
        {
          ...{ id: id(), kind: 'type', name: 'Scene1', extends: story('Scene'), listeners: [] },
          fields: Object.values(fields),
          methods: [main, ...methods],
        },
        ...types,
      ],
    },
    scenes: [
      {
        id: scene,
        method: main.id,
        setup: {
          backdrop: {},
          camera: { transform: at(things.find((t) => t.model === 'camera') ?? camera) },
          objects: things
            .filter((t) => !(t.model in NOT_OBJECTS))
            .map((t) => ({
              ...{ id: objectId(t.name), model: backstageId(t.model), class: t.class ?? 'Biped' },
              transform: at(t),
              ...(t.on === undefined ? {} : { vehicle: objectId(t.on) }),
            })),
          markers: things
            .filter((t) => t.model === 'marker')
            .map((t) => ({ id: t.name, transform: at(t) })),
        },
      } as unknown as Scene,
    ],
  };
}
const run = (f: { program: Program; scenes: readonly Scene[] }) =>
  jointBlocksTheOtherWay(f.program, f.scenes, TURNED);
/** Every turn and roll in a program, in words. */
function turns(program: Program): string[] {
  const words: string[] = [];
  JSON.stringify(program, (_, v) => {
    if (v?.kind === 'call' && ['turn', 'roll'].includes(v.callee.name)) {
      const { direction, amount } = v.args;
      const by = amount.kind === 'arithmetic' ? `${amount.left.value} - …` : amount.value;
      words.push(`${v.callee.name} ${direction.value ?? '?'} ${by}`);
    }
    return v;
  });
  return words;
}
const whys = (left: ReturnType<typeof run>['left']) => left.map((l) => `${l.object}: ${l.why}`);

describe('a joint that went the wrong way', () => {
  it('turns forwards for backwards, and rolls left for right; left and right turns stay', () => {
    const f = film([agnes], ({ the }) => {
      const head = () => joint(the('agnes'));
      return [
        ...['forward', 'backward', 'left', 'right'].map((d) => turn(head(), tip(d))),
        ...['left', 'right'].map((d) => roll(head(), lean(d))),
      ];
    });
    const before = structuredClone(f.program);
    const { program, left } = run(f);
    expect(turns(program)).toEqual([
      ...['turn backward 0.25', 'turn forward 0.25', 'turn left 0.25', 'turn right 0.25'],
      ...['roll right 0.25', 'roll left 0.25'],
    ]);
    expect(left).toEqual([]);
    // Nothing it was given is changed, and twice is as it was.
    expect(f.program).toEqual(before);
    expect(run({ ...f, program }).program).toEqual(before);
  });

  it('is swapped in every block, wherever it is, and nothing else in the program is', () => {
    const f = film([agnes], ({ the }) => {
      const go = turn(joint(the('agnes')), tip('forward'));
      return [
        { ...{ id: id(), kind: 'comment', text: 'forward' } },
        { ...{ id: id(), kind: 'doTogether', body: [turn(the('agnes'), tip('forward')), go] } },
        { ...turn(joint(the('agnes')), tip('forward')), enabled: false, copiedFrom: go.id },
      ];
    });
    const { program } = run(f);
    expect(turns(program)).toEqual([
      'turn forward 0.25',
      'turn backward 0.25',
      'turn backward 0.25',
    ]);
    const same = JSON.stringify(program).replaceAll('backward', 'forward');
    expect(same).toBe(JSON.stringify(f.program));
  });

  it('isn’t on anybody else, or a whole character', () => {
    const f = film([agnes, pat], ({ the }) => [
      turn(the('agnes'), tip('forward')),
      turn(joint(the('pat')), tip('forward')),
    ]);
    const { program, left } = run(f);
    expect(program).toBe(f.program);
    expect(left).toEqual([]);
  });

  it('is found through a variable, a list, a loop, an input and an answer', () => {
    const arm = method([], { returns: story('Joint'), name: 'arm' });
    const which = input('which', 'Joint');
    const nod = method([turn(ref(which.id), tip('forward'))], { params: [which], name: 'nod' });
    const f = film(
      [agnes, osa],
      ({ the }) => {
        const head = local('Joint', joint(the('agnes')));
        const item = { id: id(), kind: 'loopItem' as const, name: 'each', type: story('Joint') };
        const chain = get('getJointChain', the('osa'), { chain: choice('JointChain', 'leftArm') });
        const answer: Expression = {
          ...{ id: id(), kind: 'functionCall', target: self(), args: {}, details: {} },
          callee: { kind: 'user', method: arm.id },
        };
        return [
          head,
          turn(ref(head.id), tip('forward')),
          {
            ...{ id: id(), kind: 'forEach', item, items: chain },
            body: [roll(ref(item.id), lean('left'))],
          },
          own(nod.id, { [which.id]: joint(the('osa')) }),
          turn(answer, tip('backward')),
        ];
      },
      ({ the }) => {
        const back: Statement = { id: id(), kind: 'return', value: joint(the('osa'), 'neck') };
        return { methods: [{ ...arm, body: [back] }, nod] };
      },
    );
    const { program, left } = run(f);
    expect(turns(program)).toEqual([
      ...['turn backward 0.25', 'roll right 0.25', 'turn forward 0.25', 'turn backward 0.25'],
    ]);
    expect(left).toEqual([]);
  });

  it('is found in a class of the learner’s own, by who is of that class', () => {
    const nod = () => method([turn(joint(self()), tip('forward'))], { name: 'nod' });
    const cls = (extend: TypeRef, m: MethodDecl): TypeDecl => ({
      ...{ id: id(), kind: 'type', name: 'Nodder', extends: extend },
      ...{ fields: [], methods: [m], listeners: [] },
    });
    const base = cls(story('Biped'), nod());
    const child = cls({ kind: 'user', type: base.id }, nod());
    const of = (t: Thing, type: TypeDecl): Thing => ({
      ...t,
      type: { kind: 'user', type: type.id },
    });
    const types = () => ({ types: [base, child] });
    // Both are of the base class, one of them through the other.
    const all = film([of(agnes, child), of(osa, base)], () => [], types);
    expect(turns(run(all).program)).toEqual(['turn backward 0.25', 'turn backward 0.25']);
    // Pat is only of the base class, whose block is for both kinds.
    const mixed = run(film([of(agnes, child), of(pat, base)], () => [], types));
    expect(turns(mixed.program)).toEqual(['turn forward 0.25', 'turn backward 0.25']);
    expect(whys(mixed.left)).toEqual(['agnes: twoKinds']);
  });

  it('rolls by the amount turned about, where the way is worked out', () => {
    const f = film([agnes], ({ the }) => {
      const way = local('RollDirection', lean('left'));
      const far = local('Number', num(0.1));
      const head = () => joint(the('agnes'));
      return [
        ...[way, far],
        roll(head(), ref(way.id), num(0.25)),
        roll(head(), ref(way.id), num(0)),
        roll(head(), ref(way.id), ref(far.id)),
      ];
    });
    const { program, left } = run(f);
    expect(turns(program)).toEqual(['roll ? -0.25', 'roll ? 0', 'roll ? 0 - …']);
    expect(left).toEqual([]);
    // The new nodes have ids of their own, the same ones each time.
    const ids = JSON.stringify(program).match(/"id":"[^"]+"/g)!;
    expect(new Set(ids).size).toBe(ids.length);
    expect(run(f).program).toEqual(program);
  });
});

describe('a joint’s turn that can’t be swapped is left, and said', () => {
  it('where the way is worked out, as it may be to the left', () => {
    const f = film([agnes, pat], ({ the }) => {
      const way = local('TurnDirection', tip('forward'));
      return [way, ...['agnes', 'pat'].map((who) => turn(joint(the(who)), ref(way.id)))];
    });
    const { program, left } = run(f);
    expect(program).toBe(f.program);
    expect(left).toEqual([{ scene: 'one', object: 'agnes', why: 'workedOut' }]);
  });

  it('where one block turns both kinds, or nobody can tell which kind it is', () => {
    const who = input('who', 'Biped');
    const nod = method([turn(joint(ref(who.id)), tip('forward'))], { params: [who] });
    const both = (...names: string[]) =>
      run(
        film(
          [agnes, pat, lost],
          ({ the }) => names.map((name) => own(nod.id, { [who.id]: the(name) })),
          () => ({ methods: [nod] }),
        ),
      );
    expect(whys(both('agnes', 'pat').left)).toEqual(['agnes: twoKinds']);
    expect(whys(both('agnes', 'lost').left)).toEqual(['lost: unknownModel']);
    expect(whys(both('pat').left)).toEqual([]);
    expect(turns(both('agnes', 'pat').program)).toEqual(['turn forward 0.25']);
    expect(turns(both('agnes').program)).toEqual(['turn backward 0.25']);
    // Nobody ever uses it, so there's no telling, and nothing to see.
    expect(both().left).toEqual([]);
  });

  it('but not if it’s switched off, or inside something that is', () => {
    const f = film([lost], ({ the }) => {
      const go = () => turn(joint(the('lost')), tip('forward'));
      return [
        { ...go(), enabled: false },
        { ...{ id: id(), kind: 'doInOrder', body: [go()] }, enabled: false },
      ];
    });
    expect(run(f).left).toEqual([]);
  });

  it('with what a click gives counted as anything it could be', () => {
    const model = input('model', 'Biped');
    const f = film([agnes, pat], () => []);
    const [type] = f.program.types;
    const listener = {
      ...{ id: id(), kind: 'listener' as const, event: 'clickOnObject', args: {}, details: {} },
      ...{ params: [model], body: [turn(joint(ref(model.id)), tip('forward'))] },
    };
    const click = (details: Args) =>
      run({
        ...f,
        program: {
          ...f.program,
          types: [{ ...type!, listeners: [{ ...listener, details }] }],
        },
      });
    expect(whys(click({}).left)).toEqual(['agnes: twoKinds']);
    const only: Expression = {
      ...{ id: id(), kind: 'arrayOf', of: story('Model') },
      items: [{ ...{ id: id(), kind: 'fieldRef', target: self() }, field: type!.fields[0]!.id }],
    };
    const told = click({ setOfVisuals: only });
    expect(turns(told.program)).toEqual(['turn backward 0.25']);
    expect(told.left).toEqual([]);
  });
});

describe('what may look different, by the owner’s choice, is said', () => {
  const AIMED = ['lookAt', 'moveTo', 'moveAndOrientTo', 'pointAt', 'turnToFace', 'orientTo'].concat(
    ...['moveToward', 'moveAwayFrom', 'walkTo', 'runTo', 'touch', 'reachFor'],
  );

  it.each(AIMED)('%s, aimed at a joint but not at a whole character', (name) => {
    const at = (target: (made: Made) => Expression) =>
      whys(
        run(film([agnes, pat], (m) => [call(m.the('agnes'), name, { target: target(m) })])).left,
      );
    expect(at(({ the }) => joint(the('pat')))).toEqual(['agnes: aimedAtJoint']);
    expect(at(({ the }) => the('pat'))).toEqual([]);
  });

  it('a joint that points, on a model that was turned round', () => {
    const f = film([agnes, pat, bench], ({ the }) => [
      ...['agnes', 'pat'].map((who) => call(joint(the(who)), 'pointAt', { target: the('bench') })),
      call(the('agnes'), 'pointAt', { target: the('bench') }),
    ]);
    const { program, left } = run(f);
    expect(program).toBe(f.program);
    expect(whys(left)).toEqual(['agnes: jointPoints']);
  });

  it('once for each scene, character and reason', () => {
    const f = film([agnes, pat], ({ the }) =>
      [1, 2].map(() => call(the('agnes'), 'lookAt', { target: joint(the('pat')) })),
    );
    expect(run(f).left).toEqual([{ scene: 'one', object: 'agnes', why: 'aimedAtJoint' }]);
  });

  it('the joint’s owner, if nobody can tell who aims at it', () => {
    const f = film([agnes, pat], ({ the }) => [
      call({ id: id(), kind: 'none' }, 'lookAt', { target: joint(the('pat')) }),
    ]);
    expect(run(f).left).toEqual([{ scene: 'one', object: 'pat', why: 'aimedAtJoint' }]);
  });
});

describe('a thing placed at an angle to another', () => {
  const half = Math.SQRT1_2;
  const SIDE_ON: Quat = { x: 0, y: half, z: 0, w: half };
  const TIPPED: Quat = { x: half, y: 0, z: 0, w: half };
  const put = (
    things: readonly Thing[],
    relation = 'inFrontOf',
    first: (made: Made) => readonly Statement[] = () => [],
    target = 'sofa',
  ) =>
    whys(
      run(
        film(things, (m) => [
          ...first(m),
          call(m.the('bench'), 'place', {
            spatialRelation: choice('SpatialRelation', relation),
            target: m.the(target),
          }),
        ]),
      ).left,
    );
  const said = ['bench: placedAtAngle'];

  it('is said, and not one that faces the same way', () => {
    expect(put([bench, sofa])).toEqual([]);
    expect(put([{ ...bench, rotation: SIDE_ON }, sofa])).toEqual(said);
    // Side on to the scene, and square on to each other, one written with the other sign.
    const { x, y, z, w } = SIDE_ON;
    const again = { x: -x, y: -y, z: -z, w: -w };
    expect(
      put([
        { ...bench, rotation: SIDE_ON },
        { ...sofa, rotation: again },
      ]),
    ).toEqual([]);
  });

  it('goes by the side that’s beside the other, so rolled about that side is the same', () => {
    const rolled: Quat = { x: 0, y: 0, z: half, w: half };
    expect(put([{ ...bench, rotation: rolled }, sofa], 'inFrontOf')).toEqual([]);
    expect(put([{ ...bench, rotation: rolled }, sofa], 'leftOf')).toEqual(said);
    // The two ways round of one axis, seen from a target that's turned itself.
    const over: Quat = { x: half, y: 0, z: half, w: 0 };
    expect(
      put(
        [
          { ...bench, rotation: over },
          { ...sofa, rotation: over },
        ],
        'leftOf',
      ),
    ).toEqual([]);
  });

  it('is said if it’s back to front, as few models have their middle on their own spot', () => {
    const back: Quat = { x: 0, y: 1, z: 0, w: 0 };
    expect(put([{ ...bench, rotation: back }, sofa])).toEqual(said);
    // The Owl and the Key's own key is one that has.
    const key = 'sketchfab-history/Prop/brass-key';
    expect(put([{ ...bench, model: key, rotation: back }, sofa])).toEqual([]);
    expect(put([{ ...bench, model: key, rotation: SIDE_ON }, sofa])).toEqual(said);
  });

  it('is said if either is ever turned, but not if it only moves or speaks', () => {
    const does = (who: string, name: string, args: Args = {}) =>
      put([bench, sofa], 'inFrontOf', ({ the }) => [call(the(who), name, args)]);
    expect(does('bench', 'turn', { direction: tip('left'), amount: num(0.25) })).toEqual(said);
    expect(does('sofa', 'turn', { direction: tip('left'), amount: num(0.25) })).toEqual(said);
    expect(does('sofa', 'somethingNew')).toEqual(said);
    expect(
      does('bench', 'move', { direction: choice('MoveDirection', 'up'), amount: num(1) }),
    ).toEqual([]);
    expect(does('bench', 'setOpacity', { opacity: num(0.5) })).toEqual([]);
    const carried = put([bench, sofa, pat], 'inFrontOf', ({ the }) => [
      call(the('pat'), 'pickUp', { target: the('bench') }),
    ]);
    expect(carried).toEqual(said);
  });

  it('goes round with what it rides, at any depth, however it got on (S3)', () => {
    const go =
      (who: string, way = 'left') =>
      ({ the }: Made) => [turn(the(who), tip(way))];
    const board =
      (rider: string, carrier: string) =>
      ({ the }: Made) => [call(the(rider), 'setVehicle', { vehicle: the(carrier) })];
    const cart: Thing = { ...sofa, name: 'cart' };
    const horse: Thing = { ...sofa, name: 'horse' };
    const riding = { ...bench, on: 'cart' };
    expect(put([riding, sofa, cart])).toEqual([]);
    expect(put([riding, sofa, cart], 'inFrontOf', go('cart'))).toEqual(said);
    // The one it's put beside may be the rider, and a rider's rider goes round too.
    const things = [bench, { ...sofa, on: 'cart' }, { ...cart, on: 'horse' }, horse];
    expect(put(things, 'inFrontOf', go('horse'))).toEqual(said);
    // By a block, wherever that is; and one that's never on it doesn't.
    const both = (m: Made) => [...board('bench', 'cart')(m), ...go('cart')(m)];
    expect(put([bench, sofa, cart], 'inFrontOf', both)).toEqual(said);
    expect(put([bench, sofa, cart], 'inFrontOf', board('bench', 'cart'))).toEqual([]);
    expect(put([bench, sofa, cart], 'inFrontOf', go('cart'))).toEqual([]);
    // Turned to the left, a cart that's level changes no height. One on its side does.
    expect(put([riding, sofa, cart], 'above', go('cart'))).toEqual([]);
    expect(put([riding, sofa, { ...cart, rotation: TIPPED }], 'above', go('cart'))).toEqual(said);
    // Two that ride each other, as only a file changed by hand could have, end all the same.
    const ring = [{ ...bench, on: 'cart' }, sofa, { ...cart, on: 'bench' }];
    expect(put(ring, 'inFrontOf', go('cart'))).toEqual(said);
  });

  it('goes by the camera’s own way round, but says nothing of the camera itself (S3)', () => {
    expect(put([bench, camera], 'inFrontOf', undefined, 'camera')).toEqual([]);
    const aside = { ...camera, rotation: SIDE_ON };
    expect(put([bench, aside], 'inFrontOf', undefined, 'camera')).toEqual(said);
    const pan = ({ the }: Made) => [turn(the('camera'), tip('left'))];
    expect(put([bench, camera], 'inFrontOf', pan, 'camera')).toEqual(said);
    // It has no size to be measured, so it goes where it did.
    const f = film([aside, sofa], ({ the }) => [
      call(the('camera'), 'place', {
        spatialRelation: choice('SpatialRelation', 'behind'),
        target: the('sofa'),
      }),
    ]);
    expect(run(f).left).toEqual([]);
  });

  it('knows its blocks by the names the Story API has', () => {
    const names = new Set(ENTRIES.map((e) => e.name));
    expect([...NEVER_TURNS, ...TURNS_LEVEL, ...AIMED_BLOCKS].filter((b) => !names.has(b))).toEqual(
      [],
    );
  });

  it('goes only by what can turn it first', () => {
    const go = (the: Made['the']) => turn(the('bench'), tip('left'));
    const place = (the: Made['the']) =>
      call(the('bench'), 'place', {
        spatialRelation: choice('SpatialRelation', 'behind'),
        target: the('sofa'),
      });
    const at = (
      body: (the: Made['the']) => readonly Statement[],
      more?: (made: Made) => { methods: readonly MethodDecl[] },
    ) => whys(run(film([bench, sofa], ({ the }) => body(the), more)).left);
    const block = (kind: 'doInOrder' | 'doTogether', ...body: Statement[]): Statement => ({
      ...{ id: id(), kind, body },
    });
    const twice = (...body: Statement[]): Statement => ({
      ...{ id: id(), kind: 'count', times: num(2), body },
    });
    expect(at((the) => [place(the), go(the)])).toEqual([]);
    expect(at((the) => [place(the), block('doTogether', go(the))])).toEqual([]);
    expect(at((the) => [twice(place(the)), go(the)])).toEqual([]);
    expect(at((the) => [block('doInOrder', place(the), go(the))])).toEqual([]);
    expect(at((the) => [go(the), place(the)])).toEqual(said);
    // At the same moment, or the second time round, or whenever another block calls it.
    expect(at((the) => [block('doTogether', place(the), go(the))])).toEqual(said);
    expect(at((the) => [twice(place(the), go(the))])).toEqual(said);
    expect(at((the) => [twice(block('doInOrder', place(the), go(the)))])).toEqual(said);
    const both = ({ the }: Made) => ({ methods: [method([place(the), go(the)])] });
    expect(at(() => [], both)).toEqual(said);
    const spin = ({ the }: Made) => ({ methods: [method([go(the)])] });
    expect(at((the) => [place(the)], spin)).toEqual(said);
  });

  it('above or below is said only if one is tipped, as turning round changes no height', () => {
    for (const relation of ['above', 'below']) {
      expect(put([{ ...bench, rotation: SIDE_ON }, sofa], relation)).toEqual([]);
      expect(put([{ ...bench, rotation: TIPPED }, sofa], relation)).toEqual(said);
      const after = (way: string) =>
        put([bench, sofa], relation, ({ the }) => [turn(the('bench'), tip(way))]);
      expect(after('left')).toEqual([]);
      expect(after('forward')).toEqual(said);
    }
  });

  it('goes by a marker’s own way round, and beside a joint is said as a joint', () => {
    expect(put([bench, markA], 'inFrontOf', undefined, 'spot')).toEqual([]);
    expect(put([bench, { ...markA, rotation: SIDE_ON }], 'inFrontOf', undefined, 'spot')).toEqual(
      said,
    );
    const f = film([bench, pat], ({ the }) => [
      call(the('bench'), 'place', {
        spatialRelation: choice('SpatialRelation', 'above'),
        target: joint(the('pat')),
      }),
    ]);
    expect(whys(run(f).left)).toEqual(['bench: aimedAtJoint']);
  });
});

describe('a film made to be slow', () => {
  /** This many variables, each set from the next, the last set first to give. */
  const chain = (length: number, last: (the: Made['the']) => Expression) =>
    film([agnes, bench], ({ the }) => {
      const all = Array.from({ length }, () => local('Biped', { id: id(), kind: 'none' }));
      const set = (to: number, value: Expression): Statement => ({
        ...{ id: id(), kind: 'assign', target: ref(all[to]!.id), value },
      });
      return [
        ...all,
        ...all.slice(1).map((next, i) => set(i, ref(next.id))),
        set(length - 1, last(the)),
        turn(joint(ref(all[0]!.id)), tip('forward')),
      ];
    });

  it('is worked out by going over only what changed', () => {
    // Going over everything until nothing changed took four times as long for twice the length,
    // and more than the work allowed at this one.
    const now = run(chain(3000, (the) => the('agnes')));
    expect(turns(now.program)).toEqual(['turn backward 0.25']);
    expect(now.left).toEqual([]);
  });

  it('is left as it is once it’s too much work, and says who may bend another way', () => {
    const crowd = Array.from({ length: 300 }, (_, i): Thing => ({ ...agnes, name: `a${i}` }));
    const things = [...crowd, pat, lost, bench];
    const f = film(things, ({ the }) => {
      const ring = Array.from({ length: 300 }, () => local('Biped', { id: id(), kind: 'none' }));
      return [
        ...ring,
        ...ring.map((it): Statement => ({
          ...{ id: id(), kind: 'assign', target: ref(it.id) },
          value: {
            id: id(),
            kind: 'arrayOf',
            of: story('Biped'),
            items: ring.map((r) => ref(r.id)),
          },
        })),
        ...crowd.map((c, i) => ({
          ...{ id: id(), kind: 'assign' as const, target: ref(ring[i]!.id), value: the(c.name) },
        })),
        turn(joint(ref(ring[0]!.id)), tip('forward')),
      ];
    });
    const now = run(f);
    expect(now.program).toBe(f.program);
    expect(now.left).toHaveLength(301);
    expect(whys(now.left).slice(-2)).toEqual(['a299: workedOut', 'lost: unknownModel']);
  });

  // Copying counts as work, too (S4's review). Each of these took seconds.
  const crowd = Array.from({ length: 500 }, (_, i): Thing => ({ ...agnes, name: `a${i}` }));
  const list = (...items: Expression[]): Expression => ({
    ...{ id: id(), kind: 'arrayOf', of: story('Biped'), items },
  });

  it('is left when its lists are inside each other, many deep', () => {
    const f = film(crowd, ({ the }) => {
      const deep = () => {
        let all = list(...crowd.map((c) => the(c.name)));
        for (let i = 0; i < 60; i++) all = list(all);
        return all;
      };
      const them = Array.from({ length: 40 }, () => local('Biped', deep()));
      return [...them, turn(joint(ref(them[0]!.id)), tip('forward'))];
    });
    const now = run(f);
    expect(now.program).toBe(f.program);
    expect(now.left).toHaveLength(500);
  });

  it('is left when it asks what everybody rides, many times', () => {
    const f = film(crowd, ({ the }) =>
      Array.from({ length: 2000 }, () => turn(joint(get('getVehicle', the('a0'))), tip('left'))),
    );
    const now = run(f);
    expect(now.program).toBe(f.program);
    expect(now.left).toHaveLength(500);
  });

  it('is left when a long line of things ride one another', () => {
    const line = Array.from({ length: 2000 }, (_, i): Thing => {
      return { ...agnes, name: `a${i}`, on: `a${i + 1}` };
    });
    const f = film(line, ({ the }) =>
      line.map((c) =>
        call(the(c.name), 'place', {
          spatialRelation: choice('SpatialRelation', 'behind'),
          target: the('a1999'),
        }),
      ),
    );
    expect(run(f).left).toHaveLength(2000);
  });

  it('is left when it has a great many events that could be about anybody', () => {
    const f = film(crowd, ({ the }) => [turn(joint(the('a0')), tip('forward'))]);
    const [type] = f.program.types;
    const click = () => ({
      ...{ id: id(), kind: 'listener' as const, event: 'clickOnObject', args: {}, details: {} },
      ...{ params: [input('model', 'Biped')], body: [] },
    });
    const listeners = Array.from({ length: 2100 }, click);
    const program = { ...f.program, types: [{ ...type!, listeners }] };
    const now = run({ ...f, program });
    expect(now.program).toBe(program);
    expect(now.left).toHaveLength(500);
  });
});

describe('a film whose parts don’t fit together', () => {
  // The step runs before the references are checked, on a file from anywhere: the checks refuse it.
  it('never stops the step, whatever its blocks name', () => {
    const nod = input('who', 'Biped');
    const nods = method([turn(joint(ref(nod.id)), tip('forward'))], { name: 'nod', params: [nod] });
    const kind: TypeDecl = {
      ...{ id: id(), kind: 'type', name: 'Friend', extends: story('Biped'), listeners: [] },
      ...{ fields: [], methods: [method([turn(joint(self()), tip('backward'))])] },
    };
    const f = film(
      [agnes, { ...osa, type: { kind: 'user', type: kind.id } }, bench],
      ({ the }) => {
        const who = local('Biped', the('agnes'));
        return [
          who,
          own(nods.id, { [nod.id]: ref(who.id) }),
          call(the('bench'), 'place', {
            spatialRelation: choice('SpatialRelation', 'behind'),
            target: the('osa'),
          }),
          roll(joint(the('osa')), lean('left')),
        ];
      },
      () => ({ methods: [nods], types: [kind] }),
    );
    const text = JSON.stringify(f.program);
    const names = [...new Set(text.match(/n[0-9a-z]{5}(?=")/g))];
    expect(names.length).toBeGreaterThan(30);
    const spoiled = names.flatMap((name) =>
      // It names nothing, or something of another kind.
      ['gone', names[0]!, kind.id].map((other) =>
        text.replace(
          new RegExp(`("(?:field|variable|method|type)":)"${name}"`, 'g'),
          `$1"${other}"`,
        ),
      ),
    );
    const words = ['forward', 'backward', 'left', 'behind', 'getJoint', 'turn', 'place', 'Biped'];
    for (const word of words)
      for (const other of ['constructor', '__proto__', ''])
        spoiled.push(text.replaceAll(`"${word}"`, `"${other}"`));
    for (const one of [text, ...spoiled]) {
      const program = JSON.parse(one) as Program;
      expect(() => run({ program, scenes: f.scenes })).not.toThrow();
      expect(() => run({ program, scenes: [] })).not.toThrow();
      // And what it gives back can be saved as it is.
      const now = run({ program, scenes: f.scenes }).program;
      expect(JSON.parse(JSON.stringify(now))).toEqual(now);
    }
  });

  it('isn’t stopped by a class that extends itself', () => {
    const [a, b] = [id(), id()];
    const loop = (own: NodeId, up: NodeId, name: string): TypeDecl => ({
      ...{ id: own, kind: 'type', name, extends: { kind: 'user', type: up } },
      ...{ listeners: [], fields: [], methods: [method([turn(joint(self()), tip('forward'))])] },
    });
    const f = film(
      [{ ...agnes, type: { kind: 'user', type: a } }],
      () => [],
      () => ({ types: [loop(a, b, 'A'), loop(b, a, 'B')] }),
    );
    expect(turns(run(f).program)).toEqual(['turn backward 0.25', 'turn backward 0.25']);
  });
});
