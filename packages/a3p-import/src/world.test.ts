import {
  backstageId,
  type BackstageId,
  type Quat,
  type SceneObjectSetup,
  type StandIn,
  type Vec3,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import type { AliceNode, AliceValue } from './decode.ts';
import { STAND_IN_SIZE_MAX } from '@storystage/production';
import { simsThing } from './sims.ts';
import { clampSize, importSetUp, STAND_IN_SIZE_MIN, turnPosition, turnRotation } from './world.ts';

// Spec 19, sections 3 and 4, on small decoded worlds built in Alice's shapes.

const n = (type: string, props: Record<string, AliceValue> = {}, extra: Partial<AliceNode> = {}) =>
  ({ type, key: null, props, ...extra }) as AliceNode;
const javaType = (name: string) =>
  n('JavaType', {}, { java: { kind: 'type', name: `org.lgna.story.${name}` } });
const userType = (
  name: string,
  superType: AliceNode,
  more: { methods?: AliceNode[]; fields?: AliceNode[]; constructors?: AliceNode[] } = {},
) =>
  n('NamedUserType', {
    name,
    superType,
    methods: more.methods ?? [],
    fields: more.fields ?? [],
    constructors: more.constructors ?? [],
  });
const field = (name: string, valueType: AliceNode, initializer: AliceNode | null = null) =>
  n('UserField', { name, valueType, initializer, managementLevel: 'MANAGED' });
const method = (name: string, statements: AliceNode[], managementLevel = 'NONE') =>
  n('UserMethod', {
    name,
    managementLevel,
    body: n('BlockStatement', { statements }),
    requiredParameters: [],
  });
const arg = (expression: AliceNode) => n('SimpleArgument', { expression });
const javaMethod = (cls: string, name: string) =>
  n(
    'JavaMethod',
    {},
    {
      java: { kind: 'method', name, declaringClass: `org.lgna.story.${cls}`, parameters: [] },
    },
  );
const on = (f: AliceNode) => n('FieldAccess', { expression: n('ThisExpression'), field: f });
const call = (target: AliceNode, cls: string, name: string, ...args: AliceNode[]) =>
  n('ExpressionStatement', {
    expression: n('MethodInvocation', {
      expression: target,
      method: javaMethod(cls, name),
      requiredArguments: args.map(arg),
      keyedArguments: [],
    }),
    isEnabled: true,
  });
const make = (cls: string, ...values: number[]) =>
  n('InstanceCreation', {
    constructor: n(
      'JavaConstructor',
      {},
      {
        java: { kind: 'constructor', declaringClass: `org.lgna.story.${cls}`, parameters: [] },
      },
    ),
    requiredArguments: values.map((value) => arg(n('DoubleLiteral', { value }))),
  });
const propType = userType('Prop', javaType('SProp'));
const resource = (folder: string, name: string, variant = 'DEFAULT') =>
  n('FieldAccess', {
    expression: n('TypeExpression'),
    field: n(
      'JavaField',
      {},
      {
        java: {
          kind: 'field',
          name: variant,
          declaringClass: `org.lgna.story.resources.${folder}.${name}Resource`,
        },
      },
    ),
  });
const constant = (cls: string, name: string) =>
  n('FieldAccess', {
    field: n(
      'JavaField',
      {},
      {
        java: { kind: 'field', name, declaringClass: `org.lgna.story.${cls}` },
      },
    ),
  });
/** `new X(resource)`, Alice before 3.3. */
const create = (_type: AliceNode, ...args: AliceNode[]) =>
  n('InstanceCreation', {
    constructor: n('NamedUserConstructor', {}),
    requiredArguments: args.map(arg),
  });

/** A world: Program holding a scene with these fields and this generated set-up. */
function world(fields: AliceNode[], setUp: AliceNode[], methods: AliceNode[] = []): AliceNode {
  const scene = userType('Scene', javaType('SScene'), {
    fields,
    methods: [method('performGeneratedSetUp', setUp, 'MANAGED'), ...methods],
  });
  return userType('Program', javaType('SProgram'), { fields: [field('myScene', scene)] });
}

const camera = field('camera', javaType('SCamera'));
const ground = field('ground', javaType('SGround'));
const catClass = userType('Cat', javaType('SQuadruped'));
const cat = field('cat', catClass, create(catClass, resource('quadruped', 'AbyssinianCat')));

const near = (a: Vec3 | Quat, b: Vec3 | Quat) =>
  Object.entries(b).forEach(([k, v]) =>
    expect((a as unknown as Record<string, number>)[k]).toBeCloseTo(v as number, 6),
  );

describe('importSetUp: objects and models (spec 19, 4.1–4.3)', () => {
  it('makes each gallery field an object of its Story API class, with Backstage’s model', () => {
    const w = importSetUp(world([camera, ground, cat], []), {
      findModel: (key) =>
        key === 'Quadruped/AbyssinianCat' ? backstageId('Quadruped/Cat/AbyssinianCat') : null,
    });
    expect(w.sceneName).toBe('Scene');
    expect(w.setup.objects).toEqual([
      expect.objectContaining({
        id: 'cat',
        class: 'Quadruped',
        model: 'Quadruped/Cat/AbyssinianCat',
      }),
    ]);
    expect(w.fields.map((f) => [f.name, f.storyClass, f.keptClass])).toEqual([
      ['camera', 'Camera', null],
      ['ground', 'Ground', null],
      ['cat', 'Quadruped', null],
    ]);
    expect(w.gaps).toEqual([]);
  });

  it('gives a model Backstage hasn’t got a labelled stand-in, reported once per model', () => {
    const cat2 = field('cat2', catClass, create(catClass, resource('quadruped', 'AbyssinianCat')));
    const w = importSetUp(world([cat, cat2], []));
    expect(w.setup.objects.map((o) => o.model)).toEqual([
      { standIn: 'Abyssinian cat' },
      { standIn: 'Abyssinian cat' },
    ]);
    expect(w.gaps).toEqual([
      expect.objectContaining({ kind: 'model', what: 'the abyssinian cat' }),
    ]);
  });

  it('brings 3D text in with its words, as tall as its letters were in Alice (format 1.21.0)', () => {
    const score = field('score', javaType('STextModel'));
    const says = (value: string) =>
      call(on(score), 'STextModel', 'setValue', n('StringLiteral', { value }));
    const made = (...calls: AliceNode[]) => {
      const w = importSetUp(world([score], calls));
      expect(w.asCode).toEqual([]);
      return { gaps: w.gaps, ...w.setup.objects[0]! };
    };
    const lineOf = ({ model }: ReturnType<typeof made>) =>
      typeof model === 'string' ? 0 : model.size!.y;
    // Letters 1 metre in size, until the world says.
    const plain = made(says('Score: 0'));
    expect(plain).toMatchObject({
      class: 'Text',
      model: { standIn: 'Score', shape: 'text' },
      text: 'Score: 0',
      gaps: [],
    });
    expect(lineOf(plain)).toBeCloseTo(1.28);
    // Alice's size is its first words' own: the same letters, whatever is in them.
    const tall = (value: string, height: number) =>
      lineOf(made(says(value), call(on(score), 'SModel', 'setSize', make('Size', 2, height, 0.1))));
    expect(tall('CAT', 0.73)).toBeCloseTo(1.28);
    expect(tall('ace', 0.53)).toBeCloseTo(1.28);
    expect(tall('Page', 0.94)).toBeCloseTo(1.28);
    // Its scale is its letters', which are 12 high before it: Alice's own text starts at a twelfth.
    const scale = (by: number) => call(on(score), 'SModel', 'setScale', make('Scale', by, by, by));
    const scaled = (by: number) => made(says('Hi'), scale(by));
    expect(lineOf(scaled(1 / 12))).toBeCloseTo(1.28);
    expect(lineOf(scaled(0.027))).toBeCloseTo(0.415);
    near(scaled(2).transform.scale, { x: 1, y: 1, z: 1 });
    // The last of the two counts.
    const sized = call(on(score), 'SModel', 'setSize', make('Size', 2, 7.3, 0.1));
    expect(lineOf(made(says('CAT'), sized, scale(1 / 12)))).toBeCloseTo(1.28);
    expect(lineOf(made(says('CAT'), scale(1 / 12), sized))).toBeCloseTo(12.8);
    // They're 8% as thick as they are tall, whatever depth Alice says.
    const thick = ({ model }: ReturnType<typeof made>) =>
      typeof model === 'string' ? 0 : model.size!.z;
    expect(thick(plain)).toBeCloseTo(0.08);
    expect(thick(made(says('CAT'), sized))).toBeCloseTo(0.8);
    // One that says nothing yet shows nothing, not a labelled outline.
    expect(made().text).toBe('');
    const long = made(says('🦉'.repeat(1001)));
    expect(long.text).toBe('🦉'.repeat(1000));
    expect(long.gaps).toMatchObject([{ what: 'the words of score', why: /at most 1,000/ }]);
  });

  it('finds the model in the class’s constructor, as Alice 3.3 writes it', () => {
    const superCall = n('SuperConstructorInvocationStatement', {
      constructor: n('NamedUserConstructor', {}),
      requiredArguments: [arg(resource('prop', 'ZumaRock'))],
    });
    const constructor = n('NamedUserConstructor', {
      body: n('ConstructorBlockStatement', { constructorInvocationStatement: superCall }),
    });
    const rockType = userType('ZumaRock', userType('Prop', javaType('SProp')));
    const rock = field(
      'rock',
      rockType,
      n('InstanceCreation', { constructor, requiredArguments: [] }),
    );
    const w = importSetUp(world([rock], []));
    expect(w.setup.objects[0]).toMatchObject({ class: 'Prop', model: { standIn: 'Zuma rock' } });
  });

  it('names a model from its maker’s own gallery, which the file only names, once each', () => {
    const own = (name: string, model: string) => {
      const made = make('resources.DynamicPropResource');
      const called = ['A', 'B'].map(() => arg(n('StringLiteral', { value: model })));
      const superCall = n('SuperConstructorInvocationStatement', {
        constructor: n('NamedUserConstructor', {}),
        requiredArguments: [arg({ ...made, props: { ...made.props, requiredArguments: called } })],
      });
      const constructor = n('NamedUserConstructor', {
        body: n('ConstructorBlockStatement', { constructorInvocationStatement: superCall }),
      });
      return field(
        name,
        userType(model, propType),
        n('InstanceCreation', { constructor, requiredArguments: [] }),
      );
    };
    const w = importSetUp(
      world([own('a', 'RoadBend'), own('b', 'RoadBend'), own('c', 'Bridge')], []),
    );
    expect(w.setup.objects.map((o) => o.model)).toEqual([
      { standIn: 'Road bend' },
      { standIn: 'Road bend' },
      { standIn: 'Bridge' },
    ]);
    expect(w.gaps.map((g) => g.what)).toEqual(['the road bend', 'the bridge']);
    // What to do about them is said once, after the last.
    expect(w.gaps[0]!.why).toMatch(/^This model came from the maker’s own .* takes its place\.$/);
    expect(w.gaps[1]!.why).toMatch(/takes its place\. You can use “Choose another model” .*\.a3w/);
  });

  it('says why a model is a stand-in: one that copies a brand isn’t only missing', () => {
    const why = (cls: string) => {
      const type = userType('Thing', javaType('SProp'));
      const w = importSetUp(world([field('it', type, create(type, resource('prop', cls)))], []));
      expect(w.setup.objects[0]!.model).toHaveProperty('standIn');
      return w.gaps[0]!.why;
    };
    expect(why('ColaBottle')).toMatch(/copies a real brand/);
    // The owner let Alice's weapons in on 25 December 2026, so one is a model like any other.
    for (const cls of ['Spear', 'Boulder'])
      expect(why(cls)).toMatch(/^Backstage doesn’t have this model,/);
  });

  it('puts Backstage’s water bottle in place of the cola bottle, as tall, and says so', () => {
    const water = simsThing('Prop/ColaBottle', 'DEFAULT')!.models[0]!;
    const type = userType('Thing', javaType('SProp'));
    const it_ = field('it', type, create(type, resource('prop', 'ColaBottle')));
    const w = importSetUp(
      world([it_], [call(on(it_), 'SModel', 'setSize', make('Size', 1, 3, 1))]),
      {
        swapModel: (id) => (id === water ? { name: 'Water bottle' } : null),
        modelHeight: (id) => (id === water ? 0.5 : null),
      },
    );
    expect(w.setup.objects[0]).toMatchObject({ model: water, transform: { scale: { y: 6 } } });
    expect(w.swaps).toEqual([{ what: 'cola bottle', model: 'Water bottle' }]);
    expect(w.gaps).toEqual([]);
  });

  it.each([
    ['PirateShip', 'Watercraft/PirateShip'],
    ['FishingBoat', 'Watercraft/FishingBoat'],
    ['Submarine', 'Watercraft/Submarine'],
  ])('finds the %s older Alice kept with its props by its name in Alice 3.9', (name, key) => {
    const type = userType(name, javaType('SProp'));
    const asked: string[] = [];
    importSetUp(world([field('it', type, create(type, resource('prop', `${name}Prop`)))], []), {
      findModel: (k, variant) => {
        asked.push(`${k}/${variant}`);
        return null;
      },
    });
    expect(asked).toEqual([`${key}/DEFAULT`]);
  });

  it('gives an object the model it finds by today’s name', () => {
    const shipType = userType('PirateShip', javaType('SProp'));
    const ship = field(
      'pirateShip',
      shipType,
      create(shipType, resource('prop', 'PirateShipProp')),
    );
    const asked: string[] = [];
    const w = importSetUp(world([ship], []), {
      findModel: (key, variant) => {
        asked.push(`${key}/${variant}`);
        return key === 'Watercraft/PirateShip' ? backstageId('class/Transport/pirate-ship') : null;
      },
    });
    expect(asked).toEqual(['Watercraft/PirateShip/DEFAULT']);
    expect(w.setup.objects[0]).toMatchObject({ model: 'class/Transport/pirate-ship' });
    expect(w.gaps.filter((g) => g.kind === 'model')).toEqual([]);
  });

  describe('The Sims 2’s models (decision 0095, point 3)', () => {
    const prop = (name: string, cls: string, variant?: string) =>
      field(name, propType, create(propType, resource('prop', cls, variant)));
    const sized = (name: string, y: number) =>
      call(on(field(name, propType)), 'SModel', 'setSize', make('Size', 1, y, 1));
    const swapModel = (id: string) => ({ name: `the ${id.split('/').at(-1)}` });

    it('become Backstage’s closest, at Alice’s height, and are listed in order', () => {
      const w = importSetUp(
        world(
          [prop('seat', 'Loveseat', 'PARK_BENCH_GREEN'), prop('sofa', 'Sofa'), prop('two', 'Sofa')],
          [sized('sofa', 0.9)],
        ),
        { swapModel, modelHeight: () => 0.6 },
      );
      expect(w.setup.objects.map((o) => o.model)).toEqual([
        'storystage/Prop/park-bench',
        'polypizza/Prop/sofa',
        'polypizza/Prop/sofa',
      ]);
      expect(w.setup.objects[1]!.transform.scale.y).toBeCloseTo(1.5);
      expect(w.swaps).toEqual([
        { what: 'park bench', model: 'the park-bench' },
        { what: 'sofa', model: 'the sofa' },
        { what: 'sofa', model: 'the sofa' },
      ]);
      expect(w.gaps).toEqual([]);
    });

    it('make a sailing boat as tall as Alice’s', () => {
      const boat = field('boat', propType, create(propType, resource('watercraft', 'Sailboat')));
      const w = importSetUp(world([boat], [sized('boat', 9)]), {
        swapModel,
        modelHeight: () => 6,
      });
      expect(w.setup.objects[0]!.model).toBe('poly-google/Transport/sailing-boat');
      expect(w.setup.objects[0]!.transform.scale).toEqual({ x: 1.5, y: 1.5, z: 1.5 });
      expect(w.gaps).toEqual([]);
    });

    it('are a labelled stand-in where nothing is close, or Backstage hasn’t the model', () => {
      const fields = [prop('gnome', 'GardenGnome'), prop('sofa', 'Sofa')];
      const w = importSetUp(world(fields, []));
      expect(w.setup.objects.map((o) => o.model)).toEqual([
        { standIn: 'Garden gnome' },
        { standIn: 'Sofa' },
      ]);
      expect(w.swaps).toEqual([]);
      expect(w.gaps.map((g) => g.what)).toEqual(['the garden gnome', 'the sofa']);
      expect(w.gaps[0]!.why).toMatch(/can’t use The Sims 2’s models/);
    });

    it('leaves a model of that name that is somebody’s own', () => {
      const own = importSetUp(world([prop('chair', 'Chair')], []), {
        findModel: () => backstageId('class/Prop/chair'),
        swapModel,
      });
      expect(own.setup.objects[0]!.model).toBe('class/Prop/chair');
      const broken = importSetUp(world([prop('chair', 'Chair')], []), {
        whyNoModel: () => 'It’s too big.',
        swapModel,
      });
      expect(broken.setup.objects[0]!.model).toEqual({ standIn: 'Chair' });
      expect([own.swaps, broken.swaps]).toEqual([[], []]);
    });

    it('gives people who are alike the next one in the line, then the first again', () => {
      const personType = userType('AdultPerson', javaType('SBiped'));
      const resourceNode = n('InstanceCreation', {
        constructor: n(
          'JavaConstructor',
          {},
          {
            java: {
              kind: 'constructor',
              declaringClass: 'org.lgna.story.resources.PersonResource',
              parameters: [],
            },
          },
        ),
        requiredArguments: [arg(n('StringLiteral', { value: 'Person/ELDER_MALE_LIGHT_x' }))],
      });
      const people = ['ann', 'bo', 'cy'].map((name) =>
        field(name, personType, create(personType, resourceNode)),
      );
      const w = importSetUp(world(people, []), { swapModel });
      expect(w.setup.objects.map((o) => o.model)).toEqual([
        'makehuman/Biped/p29',
        'makehuman/Biped/p37',
        'makehuman/Biped/p29',
      ]);
      expect(w.swaps[0]).toEqual({ what: 'older man', model: 'the p29' });
      // Their joints' blocks go by Alice's axes, with nobody to take their place too (spec 25).
      const axes = (one: ReturnType<typeof importSetUp>) =>
        one.setup.objects.map((o) => o.jointAxes);
      expect(axes(w)).toEqual(['alice', 'alice', 'alice']);
      // A pose is read for them too, and marked as another model's, for the stage to work out.
      const head = call(on(people[0]!), 'SBiped', 'getHead').props['expression'] as AliceNode;
      const nod = make('Orientation', 0.1, 0, 0, 0.99);
      const turned = call(head, 'SJoint', 'setOrientationRelativeToVehicle', nod);
      const { poses } = importSetUp(world(people, [turned]), { swapModel });
      expect(poses).toMatchObject([{ object: 'ann', own: false }]);
      expect([...poses[0]!.turns.keys()]).toEqual(['HEAD']);
      expect(axes(importSetUp(world(people, []), {}))).toEqual(['alice', 'alice', 'alice']);
      // One of Alice's own has them already.
      const alien = userType('Alien', javaType('SBiped'));
      const own = field('zed', alien, create(alien, resource('biped', 'Alien')));
      const there = { findModel: () => backstageId('alice/Biped/alien') };
      expect(axes(importSetUp(world([own], []), there))).toEqual([undefined]);
    });
  });

  it('keeps a class the learner wrote in, and lets an empty or resource-only one go (0069, 1)', () => {
    const resourceSetter = method('setCatResource', [
      call(
        n('ThisExpression'),
        'SJointedModel',
        'setJointedModelResource',
        resource('quadruped', 'AbyssinianCat'),
      ),
    ]);
    const plain = userType('Cat', javaType('SQuadruped'), { methods: [resourceSetter] });
    const own = userType('Dog', javaType('SQuadruped'), { methods: [method('wagTail', [])] });
    const w = importSetUp(
      world(
        [
          field('cat', plain, create(plain, resource('quadruped', 'AbyssinianCat'))),
          field('dog', own),
        ],
        [],
      ),
    );
    expect(w.fields.map((f) => [f.name, f.keptClass?.props['name'] ?? null])).toEqual([
      ['cat', null],
      ['dog', 'Dog'],
    ]);
  });

  it('leaves out, and reports, an object StoryStage has no kind of', () => {
    const sun = field('sun', javaType('SSun'));
    const w = importSetUp(world([sun], []));
    expect(w.setup.objects).toEqual([]);
    expect(w.gaps).toEqual([expect.objectContaining({ kind: 'class', what: 'sun, Alice’s SSun' })]);
  });
});

describe('models by the names Alice gives them', () => {
  it('finds a marine mammal, and a model by its name in older Alice', () => {
    const asked: string[] = [];
    const [sea, prop] = [javaType('SSwimmer'), javaType('SProp')];
    const seal = field('seal', sea, create(sea, resource('marinemammal', 'Seal')));
    const saucer = field('saucer', prop, create(prop, resource('prop', 'UFOProp')));
    importSetUp(world([camera, seal, saucer], []), {
      findModel: (key) => {
        asked.push(key);
        return null;
      },
    });
    expect(asked).toEqual(['MarineMammal/Seal', 'Aircraft/UFO']);
  });
});

describe('importSetUp: the generated set-up (spec 19, 4.4)', () => {
  const setUp = [
    call(on(cat), 'SModel', 'setVehicle', on(ground)),
    call(on(cat), 'SMovableTurnable', 'setPositionRelativeToVehicle', make('Position', 1, 0, -2)),
    call(
      on(cat),
      'STurnable',
      'setOrientationRelativeToVehicle',
      make('Orientation', 0, 0.7071068, 0, 0.7071068),
    ),
    call(on(cat), 'SModel', 'setPaint', constant('Color', 'RED')),
    call(on(cat), 'SModel', 'setOpacity', n('DoubleLiteral', { value: 0.5 })),
    call(on(cat), 'SThing', 'setName', n('StringLiteral', { value: 'cat' })),
    call(on(camera), 'SMovableTurnable', 'setPositionRelativeToVehicle', make('Position', 0, 1, 8)),
    call(on(ground), 'SGround', 'setPaint', constant('SGround$SurfaceAppearance', 'MOON')),
    call(n('ThisExpression'), 'SScene', 'setAtmosphereColor', constant('Color', 'BLACK')),
    call(on(cat), 'SBiped', 'straightenOutJoints'),
  ];

  it('puts positions, turns, paint, opacity and the camera into the set-up', () => {
    const w = importSetUp(world([camera, ground, cat], setUp), {
      grounds: { MOON: backstageId('Ground/Moon') },
    });
    const [object] = w.setup.objects;
    near(object!.transform.position, { x: -1, y: 0, z: 2 });
    near(object!.transform.rotation, turnRotation({ x: 0, y: 0.7071068, z: 0, w: 0.7071068 }));
    expect(object).toMatchObject({ paint: 'red', opacity: 0.5 });
    // Riding on the ground is riding on the scene.
    expect(object!.vehicle).toBeUndefined();
    near(w.setup.camera.transform.position, { x: 0, y: 1, z: -8 });
    expect(w.setup.backdrop).toEqual({ ground: 'Ground/Moon' });
  });

  it('keeps every colour Alice names, and one mixed exactly, in the set-up', () => {
    const painted = (of: AliceNode) => {
      const w = importSetUp(world([cat], [call(on(cat), 'SModel', 'setPaint', of)]));
      expect(w.gaps.filter((g) => g.kind === 'setUp')).toEqual([]);
      return w.setup.objects[0]!.paint;
    };
    expect(painted(constant('Color', 'DARK_GRAY'))).toBe('darkGray');
    expect(painted(constant('Color', 'LIGHT_BLUE'))).toBe('lightBlue');
    expect(painted(make('Color', 0.3, 0.6, 0.2))).toBe('#4d9933');
  });

  it('leaves a model painted white as it was made, as Alice does', () => {
    const paints = (of: AliceNode, findModel: () => BackstageId | null) =>
      importSetUp(world([cat], [call(on(cat), 'SModel', 'setPaint', of)]), { findModel }).setup
        .objects[0]!.paint;
    const found = () => backstageId('Quadruped/Cat');
    expect(paints(constant('Color', 'WHITE'), found)).toBeUndefined();
    expect(paints(make('Color', 1, 1, 1), found)).toBeUndefined();
    expect(paints(constant('Color', 'RED'), found)).toBe('red');
    // A stand-in has no colours of its own.
    expect(paints(constant('Color', 'WHITE'), () => null)).toBe('white');
  });

  // A quarter turn about Y, and an eighth: Alice writes them in the vehicle's space.
  const QUARTER = [0, Math.SQRT1_2, 0, Math.SQRT1_2] as const;
  const EIGHTH = [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)] as const;
  const at = (o: AliceNode, x: number, y: number, z: number) =>
    call(on(o), 'SMovableTurnable', 'setPositionRelativeToVehicle', make('Position', x, y, z));
  const faces = (o: AliceNode, q: readonly number[]) =>
    call(on(o), 'STurnable', 'setOrientationRelativeToVehicle', make('Orientation', ...q));
  const rides = (o: AliceNode, vehicle: AliceNode) =>
    call(on(o), 'SMovableTurnable', 'setVehicle', vehicle);
  const poster = field('poster', catClass, create(catClass, resource('prop', 'CircusPoster')));

  it('puts a rider where it is in the scene, as the stage reads it, however many it rides on', () => {
    const hat = field('hat', catClass, create(catClass, resource('prop', 'Hat')));
    const w = importSetUp(
      world(
        [camera, hat, cat, poster],
        // The hat is on the cat, which is on the poster: listed first, as Alice may.
        [
          rides(hat, on(cat)),
          at(hat, 0, 1, -1),
          rides(cat, on(poster)),
          at(cat, 0, 0, -2),
          faces(cat, QUARTER),
          at(poster, 5, 0, 0),
          faces(poster, QUARTER),
          rides(camera, on(poster)),
          at(camera, 0, 0, 3),
        ],
      ),
    );
    const place = (id: string) => w.setup.objects.find((o) => o.id === id)!;
    // In Alice's own space: the poster at x 5, turned a quarter to the left, so its forward is -x.
    near(place('poster').transform.position, { x: -5, y: 0, z: 0 });
    // The cat is 2 m in front of it, at x 3, and faces backward along z.
    near(place('cat').transform.position, turnPosition({ x: 3, y: 0, z: 0 }));
    // The hat is 1 m up and 1 m in front of the cat.
    near(place('hat').transform.position, turnPosition({ x: 3, y: 1, z: 1 }));
    near(place('hat').transform.rotation, { x: 0, y: 1, z: 0, w: 0 });
    near(w.setup.camera.transform.position, turnPosition({ x: 8, y: 0, z: 0 }));
    expect([place('hat').vehicle, place('cat').vehicle]).toEqual(['cat', 'poster']);
    // The camera's ride is a block, as a set-up has no place for it (S3's review of #1304).
    expect(w.gaps.filter((g) => g.kind === 'setUp').map((g) => g.what)).toEqual([
      'camera, riding on poster',
    ]);
    expect(w.asCode).toHaveLength(1);
  });

  it('stands a model that faces another way as it stood in Alice, with what rides on it', () => {
    const objects = (turn: number) =>
      importSetUp(
        world(
          [poster, cat],
          [rides(cat, on(poster)), at(poster, 0, 0, -3), faces(poster, EIGHTH), at(cat, 0, 0, -1)],
        ),
        {
          findModel: (key) =>
            backstageId(key === 'Prop/CircusPoster' ? 'alice/Prop/poster' : 'a/b/c'),
          modelTurn: (id) => (id === 'alice/Prop/poster' ? turn : 0),
        },
      ).setup.objects;
    const [plain, rider] = objects(0);
    for (const turn of [90, -90, 180]) {
      const [now, on] = objects(turn);
      // The model is turned by `turn`, so the poster is turned back by it, where it was.
      near(now!.transform.position, plain!.transform.position);
      const half = Math.PI / 8 - (turn * Math.PI) / 360;
      near(now!.transform.rotation, { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) });
      // A set-up's places are the scene's, so nothing changes for what rides on it.
      expect(on).toEqual(rider);
    }
  });

  it('puts a model Backstage stood on the ground back where it was, with what rides on it', () => {
    const grown = call(on(poster), 'SModel', 'setSize', make('Size', 1, 4, 1));
    const objects = (turn: number, modelShift?: () => { x: number; y: number; z: number }) =>
      importSetUp(
        world(
          [poster, cat],
          [
            rides(cat, on(poster)),
            at(poster, 0, 1, -3),
            faces(poster, QUARTER),
            at(cat, 0, 0, -1),
            grown,
          ],
        ),
        {
          findModel: (key) =>
            backstageId(key === 'Prop/CircusPoster' ? 'alice/Prop/poster' : 'a/b/c'),
          modelHeight: (id) => (id === 'alice/Prop/poster' ? 2 : null),
          modelTurn: (id) => (id === 'alice/Prop/poster' ? turn : 0),
          modelShift: (id) => (id === 'alice/Prop/poster' ? (modelShift?.() ?? null) : null),
        },
      ).setup.objects;
    // A point of Backstage's model, where the set-up puts it in the scene.
    const drawn = (o: SceneObjectSetup, p: { x: number; y: number; z: number }) => {
      const { position, rotation, scale } = o.transform;
      const angle = 2 * Math.atan2(rotation.y, rotation.w);
      const [x, z] = [p.x * scale.x, p.z * scale.z];
      return {
        x: position.x + x * Math.cos(angle) + z * Math.sin(angle),
        y: position.y + p.y * scale.y,
        z: position.z - x * Math.sin(angle) + z * Math.cos(angle),
      };
    };
    // Far to one side, so that taking it off in the wrong order from the turn would show.
    const shift = { x: 5, y: 0.75, z: -2.5 };
    for (const turn of [0, 90]) {
      const plain = objects(turn);
      const moved = objects(turn, () => shift);
      // The model's every point is `shift` further on in its file, and lands where it did.
      near(drawn(moved[0]!, { x: 6, y: 2.75, z: 0.5 }), drawn(plain[0]!, { x: 1, y: 2, z: 3 }));
      expect(moved[0]!.transform.position.y).toBeCloseTo(1 - 0.75 * 2, 6);
      expect(moved[1]).toEqual(plain[1]);
    }
  });

  it('has a rider on a part of something ride on the whole, and says so', () => {
    const head = n('MethodInvocation', {
      expression: on(cat),
      method: javaMethod('SQuadruped', 'getHead'),
      requiredArguments: [],
    });
    const w = importSetUp(world([cat, poster], [rides(poster, head), at(cat, 1, 0, 0)]));
    expect(w.setup.objects[1]).toMatchObject({
      vehicle: 'cat',
      transform: { position: { x: -1 } },
    });
    expect(w.gaps.map((g) => g.what)).toContain('poster, on a part of cat');
  });

  it('isn’t caught out by a damaged file where two things ride on each other', () => {
    const w = importSetUp(world([cat, poster], [rides(cat, on(poster)), rides(poster, on(cat))]));
    // The stage refuses a loop, so the first lets go, and the other still rides.
    expect(w.setup.objects.map((o) => o.vehicle)).toEqual([undefined, 'cat']);
    expect(w.gaps.map((g) => g.what)).toContain('cat, riding on poster');
  });

  it('keeps a ride on the camera as a block, and says when a marker’s is left out', () => {
    const marker = field('marker', javaType('SThingMarker'));
    const w = importSetUp(
      world(
        [camera, cat, poster, marker],
        [rides(cat, on(camera)), rides(marker, on(poster)), rides(poster, on(marker))],
      ),
    );
    expect(w.setup.objects.map((o) => o.vehicle)).toEqual([undefined, undefined]);
    expect(w.asCode).toHaveLength(1);
    expect(w.gaps.filter((g) => g.kind === 'setUp').map((g) => g.what)).toEqual([
      'cat, riding on camera',
      'marker, riding on poster',
      'poster, riding on marker',
    ]);
  });

  it('keeps the sky and anything else as code, and reports only what the set-up couldn’t hold', () => {
    const w = importSetUp(world([camera, ground, cat], setUp));
    expect(w.asCode.map((s) => (s.props['expression'] as AliceNode).props['method'])).toHaveLength(
      2,
    );
    const what = w.gaps.map((g) => g.what);
    expect(what).toContain('cat: Alice’s straightenOutJoints');
    expect(what).toContain('the ground, moon');
    expect(what.some((x) => x.includes('setAtmosphereColor'))).toBe(false);
  });

  it('scales by Backstage’s height, gives a stand-in Alice’s size, else keeps it and says so', () => {
    const sized = [call(on(cat), 'SModel', 'setSize', make('Size', 0.5, 0.6, 1.2))];
    const withModel = importSetUp(world([cat], sized), {
      findModel: () => backstageId('Quadruped/Cat/AbyssinianCat'),
      modelHeight: () => 0.3,
    });
    near(withModel.setup.objects[0]!.transform.scale, { x: 2, y: 2, z: 2 });
    expect(withModel.gaps.filter((g) => g.what.includes('size'))).toHaveLength(0);

    // A stand-in carries the size itself, at scale 1, with nothing to report.
    const standIn = importSetUp(world([cat], sized));
    expect(standIn.setup.objects[0]).toMatchObject({
      model: { standIn: 'Abyssinian cat', size: { x: 0.5, y: 0.6, z: 1.2 } },
      transform: { scale: { x: 1, y: 1, z: 1 } },
    });
    expect(standIn.sizes.size).toBe(0);
    expect(standIn.gaps.filter((g) => g.what.includes('size'))).toHaveLength(0);

    // A Backstage model with no height to scale by keeps Alice's size aside, reported once.
    const noHeight = importSetUp(world([cat], sized), {
      findModel: () => backstageId('Quadruped/Cat/AbyssinianCat'),
    });
    expect(noHeight.sizes.get('cat')).toEqual({ x: 0.5, y: 0.6, z: 1.2 });
    expect(noHeight.gaps.filter((g) => g.what.includes('size'))).toHaveLength(1);
  });

  it('takes a size Alice 3.4 and 3.5 write as a scale, and a ball’s radius', () => {
    const cats = { findModel: () => backstageId('Quadruped/Cat/AbyssinianCat') };
    const scaled = (...by: [number, number, number]) => [
      call(on(cat), 'SModel', 'setScale', make('Scale', ...by)),
    ];
    // A scale is of the model's own size, so its height isn't needed.
    const w = importSetUp(world([cat], scaled(7, 7, 7)), cats);
    near(w.setup.objects[0]!.transform.scale, { x: 7, y: 7, z: 7 });
    expect(w.asCode).toEqual([]);
    expect(w.gaps).toEqual([]);
    // One stretched in Alice keeps its shape, by its height, and the report says so.
    const tall = importSetUp(world([cat], scaled(1, 3, 1)), cats);
    near(tall.setup.objects[0]!.transform.scale, { x: 3, y: 3, z: 3 });
    expect(tall.gaps.map((g) => g.what)).toEqual(['cat, stretched in Alice']);
    // A stand-in is that many times its usual size.
    near(importSetUp(world([cat], scaled(2, 3, 4))).setup.objects[0]!.transform.scale, {
      x: 2,
      y: 3,
      z: 4,
    });
    // No model can be nothing across, or less.
    const none = importSetUp(world([cat], scaled(0, 1, 1)), cats);
    near(none.setup.objects[0]!.transform.scale, { x: 1, y: 1, z: 1 });
    expect(none.asCode).toHaveLength(1);

    const ball = field('ball', javaType('SSphere'), create(javaType('SSphere')));
    const radius = call(on(ball), 'SSphere', 'setRadius', n('DoubleLiteral', { value: 0.25 }));
    const size = (...more: AliceNode[]) =>
      importSetUp(world([ball], [radius, ...more])).setup.objects[0]!.model;
    expect(size()).toMatchObject({ size: { x: 0.5, y: 0.5, z: 0.5 } });
    expect(size(call(on(ball), 'SModel', 'setScale', make('Scale', 2, 2, 2)))).toMatchObject({
      size: { x: 1, y: 1, z: 1 },
    });
  });

  it('makes each of Alice’s shapes our own, at its true size and place', () => {
    const shapes: (string | undefined)[] = [];
    const made = (cls: string, ...set: [string, number][]) => {
      const shape = field('shape', javaType(cls), create(javaType(cls)));
      const place = call(on(shape), cls, 'setPositionRelativeToVehicle', make('Position', 0, 2, 0));
      const calls = set.map(([name, r]) =>
        call(on(shape), cls, name, n('DoubleLiteral', { value: r })),
      );
      const { setup, asCode, gaps } = importSetUp(world([shape], [place, ...calls]));
      expect(asCode).toEqual([]);
      expect(gaps).toEqual([]);
      const { model, transform } = setup.objects[0]!;
      const { size, shape: drawn } = model as StandIn;
      shapes.push(drawn);
      return [size?.x, size?.y, size?.z, transform.position.y];
    };
    // As Alice makes them, where the world says nothing.
    expect(made('SBox')).toEqual([1, 1, 1, 2]);
    expect(made('SCylinder')).toEqual([1, 1, 1, 2]);
    expect(made('SBillboard')).toEqual([1, 1, 0.01, 2]);
    expect(made('SCylinder', ['setRadius', 3], ['setLength', 5])).toEqual([6, 5, 6, 2]);
    expect(made('SCone', ['setBaseRadius', 2])).toEqual([4, 1, 4, 2]);
    expect(made('SDisc', ['setOuterRadius', 4], ['setInnerRadius', 1])).toEqual([8, 0.01, 8, 2]);
    // Alice has these two round their own middle, and so have we.
    expect(made('SSphere', ['setRadius', 0.5])).toEqual([1, 1, 1, 2]);
    expect(made('STorus', ['setInnerRadius', 1], ['setOuterRadius', 3])).toEqual([6, 2, 6, 2]);
    expect([...new Set(shapes)]).toEqual([
      'box',
      'cylinder',
      'billboard',
      'cone',
      'disc',
      'ball',
      'ring',
    ]);
  });

  it('keeps the colour of a billboard’s back', () => {
    const sign = field('sign', javaType('SBillboard'), create(javaType('SBillboard')));
    const paint = (name: string, colour: string) =>
      call(on(sign), 'SBillboard', name, constant('Color', colour));
    const { setup, asCode } = importSetUp(
      world([sign], [paint('setPaint', 'WHITE'), paint('setBackPaint', 'BLACK')]),
    );
    expect(asCode).toEqual([]);
    expect(setup.objects[0]).toMatchObject({ paint: 'white', backPaint: 'black' });
    // Alice's is white behind until it's painted. With none in the set-up, ours is as its front.
    const back = (...calls: AliceNode[]) =>
      importSetUp(world([sign], calls)).setup.objects[0]!.backPaint;
    expect(back(paint('setPaint', 'RED'))).toBe('white');
    expect(back(paint('setPaint', 'WHITE'))).toBeUndefined();
    expect(back()).toBeUndefined();
  });

  it('gives a billboard no thickness, whatever its size says, as Alice draws it with none', () => {
    const sign = field('sign', javaType('SBillboard'), create(javaType('SBillboard')));
    const sized = call(on(sign), 'SModel', 'setSize', make('Size', 2, 1, 0.5));
    expect(importSetUp(world([sign], [sized])).setup.objects[0]!.model).toMatchObject({
      size: { x: 2, y: 1, z: 0.01 },
    });
  });

  it('says once that somebody’s pose, or a picture, didn’t come in, with no notes in the script', () => {
    const part = (getter: string) =>
      call(on(cat), 'SQuadruped', getter).props['expression'] as AliceNode;
    const at = (getter: string, x: number) =>
      call(part(getter), 'SJoint', 'setPositionRelativeToVehicle', make('Position', x, 0, 0));
    const says = (...calls: AliceNode[]) => {
      const { asCode, gaps } = importSetUp(world([cat], calls), {
        findModel: () => backstageId('Quadruped/Cat/AbyssinianCat'),
      });
      expect(asCode).toEqual([]);
      return gaps.map((g) => g.what);
    };
    const turned = call(
      part('getHead'),
      'SJoint',
      'setOrientationRelativeToVehicle',
      make('Orientation', 0, 0, 0, 1),
    );
    expect(says(turned, turned, at('getHead', 1))).toEqual(['cat’s pose']);
    // Read for `withPoses`, which has the model's file, by Alice's own names for its joints.
    const pose = (model: boolean, ...calls: AliceNode[]) =>
      importSetUp(
        world([cat], calls),
        model ? { findModel: () => backstageId('Quadruped/Cat/AbyssinianCat') } : {},
      );
    const tail = call(
      part('getTail2'),
      'SJoint',
      'setOrientationRelativeToVehicle',
      make('Orientation', 0.5, -0.5, 0.5, 0.5),
    );
    const read = pose(true, turned, tail);
    expect(read.poses).toEqual([
      {
        object: 'cat',
        own: true,
        turns: new Map([
          ['HEAD', { x: 0, y: 0, z: 0, w: 1 }],
          ['TAIL_1', { x: 0.5, y: -0.5, z: 0.5, w: 0.5 }],
        ]),
        gap: read.gaps[0],
        places: new Map(),
        moved: expect.objectContaining({ what: 'cat’s joints' }) as unknown,
      },
    ]);
    // A labelled stand-in has no joints to pose.
    expect(pose(false, turned).poses).toEqual([]);
    // Alice writes where each joint is when the cat is only made bigger. So it's `withPoses`, which
    // can see where they usually are, that says whether one was moved.
    expect(says(at('getHead', 1), at('getNeck', 1))).toEqual([]);
    expect(pose(true, at('getHead', 1)).poses).toMatchObject([
      { gap: null, places: new Map([['HEAD', { x: 1, y: 0, z: 0 }]]) },
    ]);

    const picture = make('ImageSource');
    const none = n('NullLiteral');
    expect(says(call(on(cat), 'SModel', 'setPaint', picture))).toEqual(['the picture on cat']);
    expect(says(call(on(cat), 'SBillboard', 'setBackPaint', picture))).toEqual([
      'the picture on cat’s back',
    ]);
    expect(says(call(on(cat), 'SBillboard', 'setBackPaint', none))).toEqual([]);
  });

  it('says nothing more of an object that was left out', () => {
    const joystick = field('joystick', javaType('SJoystick'), create(javaType('SJoystick')));
    const { asCode, gaps } = importSetUp(
      world(
        [joystick],
        [call(on(joystick), 'SJoystick', 'setFloorPaint', constant('Color', 'RED'))],
      ),
    );
    expect(asCode).toEqual([]);
    expect(gaps.map((g) => g.what)).toEqual(['joystick, Alice’s SJoystick']);
  });

  describe('Alice’s room', () => {
    const room = field('room', javaType('SRoom'), create(javaType('SRoom')));
    const ground = field('ground', javaType('SGround'), create(javaType('SGround')));
    const set = (name: string, value: AliceNode) => call(on(room), 'SRoom', name, value);
    const paint = (floor: string, wall: string, ceiling: string) => [
      set('setFloorPaint', constant('Color', floor)),
      set('setWallPaint', constant('Color', wall)),
      set('setCeilingPaint', constant('Color', ceiling)),
    ];
    const usual = [
      ...paint('REDWOOD', 'YELLOW', 'WHITE'),
      set('setOpacity', n('IntegerLiteral', { value: 1 })),
      set('setVehicle', n('ThisExpression')),
    ];
    const ROOM = { ground: 'storystage/Ground/room', roomOpen: true };
    const come = (fields: AliceNode[], statements: AliceNode[]) => {
      const got = importSetUp(world(fields, statements), {
        grounds: { GRASS: backstageId('storystage/Ground/grass') },
      });
      expect(got.asCode).toEqual([]);
      return { backdrop: got.setup.backdrop, says: got.gaps.map((g) => g.what) };
    };

    it('is StoryStage’s Room, that a camera outside can see into', () => {
      expect(come([room], usual)).toEqual({ backdrop: ROOM, says: [] });
    });

    it('says what our Room hasn’t got: its colours, how see-through it is, and where', () => {
      const says = (...statements: AliceNode[]) => {
        const got = come([room], [...usual, ...statements]);
        expect(got.backdrop).toEqual(ROOM);
        return got.says;
      };
      const colours = ['the room’s own colours or patterns'];
      expect(says(...paint('BLACK_TILES', 'BLACK', 'BLACK_TILES'))).toEqual(colours);
      expect(says(set('setWallPaint', make('Color', 0.1, 0.2, 0.3)))).toEqual(colours);
      expect(says(set('setOpacity', n('DoubleLiteral', { value: 0.5 })))).toEqual([
        'the room’s opacity',
      ]);
      const at = (x: number) => set('setPositionRelativeToVehicle', make('Position', x, 0, 0));
      expect(says(at(2))).toEqual(['where the room is']);
      expect(says(at(0))).toEqual([]);
      const turn = make('Orientation', 0, 0.707, 0, 0.707);
      expect(says(set('setOrientationRelativeToVehicle', turn))).toEqual(['where the room is']);
      expect(says(set('setVehicle', on(cat)))).toEqual(['where the room is']);
    });

    it('takes the place of the ground outside it, unless nobody could see one of them', () => {
      const grass = (opacity: number) => [
        call(on(ground), 'SGround', 'setPaint', constant('SurfaceAppearance', 'GRASS')),
        call(on(ground), 'SGround', 'setOpacity', n('DoubleLiteral', { value: opacity })),
      ];
      expect(come([room, ground], [...usual, ...grass(0.5)])).toEqual({
        backdrop: ROOM,
        says: ['the ground outside the room'],
      });
      expect(come([room, ground], [...usual, ...grass(0)])).toEqual({ backdrop: ROOM, says: [] });
      const unseen = set('setOpacity', n('DoubleLiteral', { value: 0 }));
      expect(come([room, ground], [...usual, unseen, ...grass(1)])).toEqual({
        backdrop: { ground: 'storystage/Ground/grass' },
        says: [],
      });
      expect(come([room], [...paint('MARBLE', 'BLACK', 'WHITE'), unseen])).toEqual({
        backdrop: {},
        says: [],
      });
    });

    it('is the first one, where a scene has two', () => {
      const other = field('attic', javaType('SRoom'), create(javaType('SRoom')));
      expect(come([room, other], usual)).toEqual({
        backdrop: ROOM,
        says: ['attic, Alice’s SRoom'],
      });
      expect(importSetUp(world([room, other], usual)).gaps.map((g) => g.why)).toEqual([
        'A scene in StoryStage can have only one room, so this one was left out.',
      ]);
    });
  });

  it('gives the backdrop a sky, lighting and fog Backstage has, and keeps others as code', () => {
    const scene = (name: string, value: AliceNode) =>
      call(n('ThisExpression'), 'SScene', name, value);
    const grass = scene('setAtmosphereColor', make('Color', 0.588, 0.886, 0.988));
    const above = scene('setFromAboveLightColor', constant('Color', 'WHITE'));
    const below = scene('setFromBelowLightColor', constant('Color', 'BLACK'));
    const fog = (value: number) => scene('setFogDensity', n('DoubleLiteral', { value }));
    const got = (...statements: AliceNode[]) => {
      const w = importSetUp(world([cat], statements), {
        skies: { '#96e2fc': backstageId('Sky/Grass') },
        lighting: { '#ffffff #000000': backstageId('Lighting/Grass') },
      });
      expect(w.gaps.filter((g) => g.kind === 'setUp')).toEqual([]);
      return [w.setup.backdrop, w.asCode];
    };
    const usual = { sky: 'Sky/Grass', lighting: 'Lighting/Grass' };
    expect(got(grass, above, below, fog(0.25))).toEqual([{ ...usual, fog: 0.25 }, []]);
    // One light alone goes with Alice's usual for the other. No fog is no fog.
    expect(got(grass, below, fog(0))).toEqual([usual, []]);
    // Another colour stays a block, and so do both lights if either is another.
    const red = scene('setAtmosphereColor', constant('Color', 'RED'));
    const redBelow = scene('setFromBelowLightColor', constant('Color', 'RED'));
    expect(got(red, above, redBelow)).toEqual([{}, [red, above, redBelow]]);
    // Two of the same call aren't Alice's own set-up, so they're left as they are.
    expect(got(grass, grass)).toEqual([{}, [grass, grass]]);
  });

  it('has no ground for one nobody could see, or of its own colour or picture, and says which', () => {
    const painted = (paint: AliceNode, opacity = 1) =>
      importSetUp(
        world(
          [ground],
          [
            call(on(ground), 'SGround', 'setPaint', paint),
            call(on(ground), 'SGround', 'setOpacity', n('DoubleLiteral', { value: opacity })),
          ],
        ),
        { grounds: { MOON: backstageId('Ground/Moon') } },
      );
    const moon = constant('SGround$SurfaceAppearance', 'MOON');
    expect(painted(moon).setup.backdrop).toEqual({ ground: 'Ground/Moon' });
    expect(painted(moon, 0)).toMatchObject({ setup: { backdrop: {} }, gaps: [], asCode: [] });
    // One you can see into is as solid as it was in Alice (spec 25).
    expect(painted(moon, 0.3)).toMatchObject({ asCode: [], gaps: [] });
    expect(painted(moon, 0.3).setup.backdrop).toEqual({
      ground: 'Ground/Moon',
      groundOpacity: 0.3,
    });
    // Our swamp is see-through already, so it's said only of one that isn't as ours is.
    const swamp = (...opacities: number[]) =>
      importSetUp(
        world(
          [ground],
          [
            call(on(ground), 'SGround', 'setPaint', constant('SGround$SurfaceAppearance', 'SWAMP')),
            ...opacities.map((value) =>
              call(on(ground), 'SGround', 'setOpacity', n('DoubleLiteral', { value })),
            ),
          ],
        ),
        { grounds: { SWAMP: backstageId('Ground/Swamp') } },
      );
    expect(swamp(0.7)).toMatchObject({ asCode: [], gaps: [] });
    expect(swamp(0.7).setup.backdrop).toEqual({ ground: 'Ground/Swamp' });
    expect(swamp(1).setup.backdrop).toEqual({ ground: 'Ground/Swamp', groundOpacity: 1 });
    // The last one counts.
    expect(swamp(0, 0.7).setup.backdrop).toEqual({ ground: 'Ground/Swamp' });
    expect(swamp(1, 0).setup.backdrop).toEqual({});
    const own = painted(make('Color', 0.1, 0.2, 0.3));
    expect(own.setup.backdrop).toEqual({});
    expect(own.gaps.map((g) => g.what)).toEqual(['the ground’s own colour or picture']);
    // With no ground there's nothing more to say.
    const none = painted(make('Color', 0.1, 0.2, 0.3), 0.3);
    expect(none.gaps).toHaveLength(1);
    expect(none.setup.backdrop).toEqual({});
  });

  it('scales flat terrain by its width, as it has no height, and never to nothing', () => {
    const terrain = (look: string) =>
      field('floor', propType, create(propType, resource('prop', 'Terrain', look)));
    const scaled = (look: string, ...size: [number, number, number]) =>
      importSetUp(
        world(
          [terrain(look)],
          [call(on(terrain(look)), 'SModel', 'setSize', make('Size', ...size))],
        ),
        { findModel: () => backstageId('alice/Prop/terrain'), modelHeight: () => 1 },
      );
    const scale = (...of: Parameters<typeof scaled>) =>
      scaled(...of).setup.objects[0]!.transform.scale.x;
    // As Alice's magic world and its lagoon have them.
    expect(scale('FLAT_BRICK', 5, 0, 5)).toBeCloseTo(0.545, 3);
    expect(scale('FLAT_OVAL_DESERT', 35.4, 0, 44.2)).toBeCloseTo(11.765, 3);
    // Terrain with some height is scaled by it, as anything else is.
    expect(scale('BLOB_SNOW', 10, 3, 19)).toBeCloseTo(3, 5);

    // Anything else with no height keeps its usual size, and the report says so.
    const squashed = scaled('BLOB_SNOW', 10, 0, 19);
    expect(squashed.setup.objects[0]!.transform.scale).toEqual({ x: 1, y: 1, z: 1 });
    expect(squashed.gaps.filter((g) => g.what.includes('size'))).toHaveLength(1);
  });

  it('scales Alice’s blanket by its width when it’s laid flat, and by its height when rolled', () => {
    const scale = (look: string, ...size: [number, number, number]) => {
      const blanket = field(
        'blanket',
        propType,
        create(propType, resource('prop', 'NavajoBlanket', look)),
      );
      const w = importSetUp(
        world([blanket], [call(on(blanket), 'SModel', 'setSize', make('Size', ...size))]),
        { findModel: () => backstageId('alice/Prop/blanket'), modelHeight: () => 0.175 },
      );
      expect(w.gaps).toEqual([]);
      return w.setup.objects[0]!.transform.scale.x;
    };
    for (const look of ['FLAT_BORDERED', 'FLAT_ZIG_ZAGS']) {
      expect(scale(look, 1.162, 0, 0.556)).toBeCloseTo(1, 5);
      expect(scale(look, 3.486, 0, 1.668)).toBeCloseTo(3, 5);
    }
    expect(scale('ROLLED_BORDERED', 2.28, 0.35, 0.584)).toBeCloseTo(2, 5);
  });

  it('keeps a stand-in’s size within what the format takes: flat terrain is 1 cm high', () => {
    const flat = [call(on(cat), 'SModel', 'setSize', make('Size', 40, 0, 2000))];
    const w = importSetUp(world([cat], flat));
    expect(w.setup.objects[0]!.model).toEqual({
      standIn: 'Abyssinian cat',
      size: { x: 40, y: STAND_IN_SIZE_MIN, z: STAND_IN_SIZE_MAX },
    });
    expect(clampSize({ x: -1, y: 0.5, z: 1e9 })).toEqual({ x: 0.01, y: 0.5, z: 1000 });
  });
});

describe('the half turn (spec 19, 4.5)', () => {
  it('keeps in front of the camera what was in front of it in Alice', () => {
    // Alice: the camera at z = 10 looks along -Z, at an object at the origin.
    const camera = turnPosition({ x: 0, y: 0, z: 10 });
    const object = turnPosition({ x: 0, y: 0, z: 0 });
    // StoryStage: the camera, unturned, looks along +Z, so the object must be at a larger z.
    expect(object.z - camera.z).toBeGreaterThan(0);
  });

  it('turns an orientation with the world, keeping its angle', () => {
    // A quarter turn left about Y stays a quarter turn about Y.
    near(turnRotation({ x: 0, y: 0.7071068, z: 0, w: 0.7071068 }), {
      x: 0,
      y: 0.7071068,
      z: 0,
      w: 0.7071068,
    });
    // About X it changes sign, as the X axis does.
    near(turnRotation({ x: 0.7071068, y: 0, z: 0, w: 0.7071068 }), {
      x: -0.7071068,
      y: 0,
      z: 0,
      w: 0.7071068,
    });
  });
});
