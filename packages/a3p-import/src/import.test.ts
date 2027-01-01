import { openProduction, saveProduction, writeArchive } from '@storystage/production';
import { backstageId } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import {
  constant,
  create,
  field,
  invoke,
  javaMethod,
  javaType,
  make,
  method,
  n,
  num,
  on,
  resource,
  self,
  statement,
  text,
  userType,
  world,
} from './alice-testing.ts';
import type { AliceNode } from './decode.ts';
import { importAliceWorld, importDecodedWorld } from './import.ts';
import { aliceArchive } from './testing.ts';
import { WHY_NOTE } from './world.ts';

// Spec 19, sections 7 and 8: the production and the report.

const camera = field('camera', javaType('SCamera'));
const ground = field('ground', javaType('SGround'));
const catType = userType('Cat', javaType('SQuadruped'));
const cat = field('cat', catType, create(resource('quadruped', 'AbyssinianCat')));
const cat2 = field('cat2', catType, create(resource('quadruped', 'AbyssinianCat')));
const tree = field(
  'tree',
  userType('MangoTree', javaType('SProp')),
  create(resource('prop', 'MangoTree')),
);

const alice = world(
  [camera, ground, cat, cat2, tree],
  [
    statement(
      invoke(on(ground), javaMethod('SGround', 'setPaint'), [
        constant('SGround$SurfaceAppearance', 'MOON'),
      ]),
    ),
  ],
  [method('myFirstMethod', [statement(invoke(on(cat), javaMethod('SMarker', 'setColorId'), []))])],
);

describe('linear or interactive (decision 0097, point 11)', () => {
  const kind = (...args: Parameters<typeof world>) =>
    importDecodedWorld(world(...args)).production.manifest.filmKind;
  const say = (words: AliceNode) =>
    statement(invoke(on(cat), javaMethod('SModel', 'say'), [words]));
  const listens = (name: string) => {
    const body = n('BlockStatement', { statements: [say(text('Ouch'))] });
    const lambda = n('LambdaExpression', {
      value: n('UserLambda', { requiredParameters: [], body }),
    });
    const given = name === 'addTimeListener' ? [lambda, num(2)] : [lambda];
    const call = statement(invoke(self(), javaMethod('SScene', name), given));
    return method('initializeEventListeners', [call], { level: 'MANAGED' });
  };

  it('is linear for a world to watch, a timer included', () => {
    expect(kind([camera, cat], [], [method('myFirstMethod', [say(text('Hello'))])])).toBe('linear');
    expect(kind([camera, cat], [], [method('myFirstMethod', []), listens('addTimeListener')])).toBe(
      'linear',
    );
  });

  it('is interactive for one with a click, a key or a question', () => {
    for (const name of [
      'addMouseClickOnScreenListener',
      'addMouseClickOnObjectListener',
      'addKeyPressListener',
      'addArrowKeyPressListener',
      'addNumberKeyPressListener',
    ])
      expect(kind([camera, cat], [], [method('myFirstMethod', []), listens(name)]), name).toBe(
        'interactive',
      );
    const asked = invoke(on(cat), javaMethod('SThing', 'getStringFromUser'), [text('Who?')]);
    expect(kind([camera, cat], [], [method('myFirstMethod', [say(asked)])])).toBe('interactive');
  });
});

describe('importDecodedWorld', () => {
  it('is titled from the file, saved as a zip or not', () => {
    for (const fileName of ['moon.a3p', 'moon.A3P.zip', 'C:\\worlds\\moon.a3w.zip'])
      expect(importDecodedWorld(alice, { fileName }).production.manifest.title).toBe('moon');
  });

  it('makes a one-scene production marked as Alice’s, titled from the file', () => {
    const result = importDecodedWorld(alice, {
      fileName: 'C:\\worlds\\moon.a3p',
      findModel: (key) => (key === 'Prop/MangoTree' ? backstageId('Prop/Trees/MangoTree') : null),
    });
    const { production } = result;
    expect(production.manifest).toMatchObject({ title: 'moon', origin: 'alice' });
    expect(production.scenes).toHaveLength(1);
    expect(production.manifest.runningOrder).toEqual([
      { scene: production.scenes[0]!.id, transition: { kind: 'cut', duration: 0 } },
    ]);
    // Alice's moon ground is Backstage's, through S4's ALICE_GROUNDS.
    expect(production.scenes[0]!.setup.backdrop.ground).toBe('storystage/Ground/moon');
    // The card lists each model once: the tree's, and the cats' one stand-in.
    expect(production.storyboard.cards[0]).toMatchObject({
      heading: 'Scene',
      cast: [{ standIn: 'Abyssinian cat' }, 'Prop/Trees/MangoTree'],
    });
    // Something to write over, and a blank frame, so the Code editor is open from the start.
    expect(production.storyboard).toMatchObject({
      logline: 'Who wants what and what stands in their way?',
      synopsis: 'What happens, from the beginning to the end?',
    });
    expect(production.frames).toMatchObject([
      { scene: production.scenes[0]!.id, order: 0, caption: '', sketches: [], links: [] },
    ]);
  });

  it('keeps Alice’s ball apart from something else its maker called “Ball” (S1’s review)', () => {
    const shape = field('ball', javaType('SSphere'), create(javaType('SSphere')));
    const other = field(
      'somebody',
      userType('Ball', javaType('SBiped')),
      create(resource('biped', 'Ball')),
    );
    const { production } = importDecodedWorld(world([camera, shape, other], []));
    const opened = openProduction(saveProduction(production));
    if (opened.status !== 'ok') throw new Error('It didn’t open again.');
    const { scenes, storyboard } = opened.production;
    expect(storyboard.cards[0]!.cast).toMatchObject([
      { standIn: 'Ball', shape: 'ball' },
      { standIn: 'Ball' },
    ]);
    expect(storyboard.cards[0]!.cast[1]).not.toHaveProperty('shape');
    expect(scenes[0]!.setup.objects.map((o) => [o.id, o.class])).toEqual([
      ['ball', 'Prop'],
      ['somebody', 'Biped'],
    ]);
  });

  it('takes Backstage’s models as data, for a worker, the variant first', () => {
    const sized = world(
      [camera, cat, tree],
      [statement(invoke(on(tree), javaMethod('SModel', 'setSize'), [make('Size', 2, 6, 2)]))],
    );
    const { production } = importDecodedWorld(sized, {
      models: new Map([
        ['Prop/MangoTree', { id: 'Prop/Trees/MangoTree', height: 3 }],
        ['Quadruped/AbyssinianCat/DEFAULT', { id: 'Quadruped/Cat/AbyssinianCat' }],
        ['Quadruped/AbyssinianCat', { id: 'Quadruped/Cat/Other' }],
      ]),
    });
    const [first, second] = production.scenes[0]!.setup.objects;
    expect(first).toMatchObject({ id: 'cat', model: 'Quadruped/Cat/AbyssinianCat' });
    expect(second).toMatchObject({
      id: 'tree',
      model: 'Prop/Trees/MangoTree',
      transform: { scale: { x: 2, y: 2, z: 2 } },
    });
  });

  it('reports every gap, counted by kind', () => {
    const { report } = importDecodedWorld(alice);
    expect(report.counts).toMatchObject({ model: 2, block: 1, setUp: 0 });
    expect(report.gaps.map((g) => g.kind).sort()).toEqual(['block', 'model', 'model']);
  });

  it('says which of the set-up’s calls are blocks at the start, and which only notes', () => {
    const { production, report } = importDecodedWorld(
      world(
        [camera, cat],
        [
          statement(invoke(on(cat), javaMethod('SJointedModel', 'straightenOutJoints'), [])),
          statement(invoke(on(cat), javaMethod('SMarker', 'setColorId'), [])),
        ],
      ),
    );
    const start = production.program.types
      .flatMap((c) => c.methods)
      .find((m) => m.name === 'myFirstMethod')!;
    expect(start.body.map((s) => s.kind)).toEqual(['call', 'comment']);
    expect(report.gaps.filter((g) => g.kind === 'setUp').map((g) => g.why)).toEqual([
      'The scene’s set-up can’t hold it, so it’s a block at the start of the scene instead.',
      WHY_NOTE,
    ]);
  });

  // Alice sets the scene up before anybody sees it, whatever time a block asks for.
  it('has the set-up’s blocks take no time, and leaves the story’s own as they are', () => {
    const sky = (name: string) =>
      statement(invoke(self(), javaMethod('SScene', name), [constant('Color', 'RED')]));
    const { production } = importDecodedWorld(
      world(
        [camera, cat],
        [sky('setAtmosphereColor'), sky('setFromAboveLightColor')],
        [
          method('performCustomSetup', [sky('setFromBelowLightColor')], { level: 'MANAGED' }),
          method('myFirstMethod', [sky('setAtmosphereColor')]),
        ],
      ),
    );
    const start = production.program.types
      .flatMap((c) => c.methods)
      .find((m) => m.name === 'myFirstMethod')!;
    const none = { duration: { kind: 'number', value: 0 } };
    expect(start.body).toMatchObject([
      { callee: { name: 'setAtmosphereColor' }, details: none },
      { callee: { name: 'setFromAboveLightColor' }, details: none },
      { callee: { name: 'setFromBelowLightColor' }, details: none },
      { callee: { name: 'setAtmosphereColor' } },
    ]);
    expect(start.body[3]).toHaveProperty('details', {});
  });

  it('gives a production that saves and opens again', () => {
    const { production } = importDecodedWorld(alice, { fileName: 'moon.a3p' });
    const opened = openProduction(saveProduction(production));
    expect(opened.status).toBe('ok');
    if (opened.status === 'ok') expect(opened.production).toEqual(production);
  });
});

describe('importAliceWorld', () => {
  const zip = (parts: Record<string, string>) =>
    writeArchive(
      Object.entries(parts).map(([name, text]) => ({
        name,
        bytes: new TextEncoder().encode(text),
      })),
    );

  it('passes on the reader’s plain-words refusals', () => {
    const result = importAliceWorld(new TextEncoder().encode('not a zip'));
    expect(result).toMatchObject({ ok: false, problem: { code: 'notAnArchive' } });
  });

  it('refuses a class on its own, which has no scene', () => {
    const result = importAliceWorld(
      zip({
        'version.txt': '3.3',
        'type.xml': '<node key="1" type="org.lgna.project.ast.NamedUserType"/>',
      }),
    );
    expect(result).toMatchObject({ ok: false, problem: { code: 'notAWorld' } });
  });

  it('refuses a damaged world whose class extends itself, however far round', () => {
    for (const length of [1, 2]) {
      const classes = Array.from({ length }, (_, i) =>
        userType(`Loop${i}`, javaType('SBiped'), { methods: [method(`hop${i}`, [])] }),
      );
      classes.forEach((c, i) => {
        (c.props as Record<string, unknown>)['superType'] = classes[(i + 1) % length];
      });
      const loop = field('loop', classes[0]!, create(resource('biped', 'Alice')));
      const root = world(
        [field('camera', javaType('SCamera')), loop],
        [],
        [method('myFirstMethod', [])],
      );
      expect(importAliceWorld(aliceArchive(root))).toMatchObject({
        ok: false,
        problem: { code: 'badXml' },
      });
    }
  });

  it('refuses a world whose XML refers to a node never written', () => {
    const result = importAliceWorld(
      zip({
        'version.txt': '3.3',
        'programType.xml':
          '<node key="1" type="org.lgna.project.ast.NamedUserType"><property name="superType"><node key="9"/></property></node>',
      }),
    );
    expect(result).toMatchObject({ ok: false, problem: { code: 'badXml' } });
    if (!result.ok)
      expect(result.problem.message).toBe('This Alice world is damaged, so it wasn’t opened.');
  });
});
