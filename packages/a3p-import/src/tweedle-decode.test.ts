import { validateProgram, type Program } from '@storystage/ast';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { importDecodedWorld } from './import.ts';
import { readA3w } from './read-a3w.ts';
import { modelClass, playerArchive, type PlayerWorld } from './testing-a3w.ts';

/** A world of a cat, an owl and Alice, each a class of the world's own, as Alice exports one. */
const CLASSES = {
  Biped: modelClass(
    'Biped',
    'SBiped',
    `
  Boolean isNear(SThing u_other) {
    return this.getDistanceTo(other: u_other)<2.0;
  }
`,
  ),
  Alice: modelClass(
    'Alice',
    'Biped',
    `
  void hop(DecimalNumber u_height) {
    this.move(direction: MoveDirection.UP, amount: u_height, duration: new Duration(seconds: 0.5));
    this.getLeftKnee().turn(direction: TurnDirection.BACKWARD, amount: new Angle(revolutions: 0.1));
  }
`,
  ),
  Cat: modelClass('Cat', 'SQuadruped'),
  Owl: modelClass('Owl', 'SFlyer'),
};
const FIELDS = `  Alice u_alice <- new Alice(resource: AliceResource.DEFAULT);
  Cat u_cat <- new Cat(resource: CatResource.DEFAULT);
  Owl u_owl <- new Owl(resource: OwlResource.DEFAULT);`;

function imported(scene: PlayerWorld['scene']) {
  const r = readA3w(playerArchive({ scene: { fields: FIELDS, ...scene }, classes: CLASSES }));
  if (!r.ok) throw new Error(r.problem.code);
  const { production, report } = importDecodedWorld(r.file.program);
  // Every world made here must be a program StoryStage can open.
  expect(validateProgram(production.program, { check: (p) => checkProgram(p) })).toEqual([]);
  return { production, report };
}

/** A program without its ids, with each thing's name in place of what points at it. */
function plain(program: Program): unknown {
  const names = new Map<string, string>();
  JSON.stringify(program, (_k, v: unknown) => {
    const n = v as { id?: string; name?: string } | null;
    if (typeof n === 'object' && n && typeof n.id === 'string' && typeof n.name === 'string')
      names.set(n.id, n.name);
    return v;
  });
  return JSON.parse(
    JSON.stringify(program, (k, v: unknown) =>
      k === 'id' ? undefined : typeof v === 'string' && names.has(v) ? `@${names.get(v)}` : v,
    ),
  );
}
type Body = { name: string; body: unknown[] }[];
const methods = (scene: PlayerWorld['scene']) => {
  const { production, report } = imported(scene);
  const types = (plain(production.program) as { types: { name: string; methods: Body }[] }).types;
  const type = (name: string) => types.find((t) => t.name === name)!;
  const main = type('Scene').methods.find((m) => m.name === 'myFirstMethod')!.body;
  return { main, type, gaps: report.gaps };
};
const onlyModels = (gaps: readonly { kind: string }[]) => gaps.filter((g) => g.kind !== 'model');

describe('a world’s code in Tweedle (spec 19, section 10)', () => {
  it('gives Alice’s blocks their values and details', () => {
    const { main, gaps } = methods({
      code: `    this.u_cat.turn(direction: TurnDirection.LEFT, amount: new Angle(revolutions: 0.25), duration: new Duration(seconds: 1.5), asSeenBy: this.u_owl);
    this.u_cat.say(text: "Hi, \\"Owl\\" \\u2014 ready?", bubbleFillColor: Color.YELLOW);
    this.setFogDensity(density: new Portion(portion: 0.25));`,
    });
    expect(main).toMatchObject([
      {
        callee: { name: 'turn' },
        args: { direction: { value: 'left' }, amount: { value: 0.25 } },
        details: { duration: { value: 1.5 }, asSeenBy: { kind: 'fieldRef', field: '@owl' } },
      },
      { callee: { name: 'say' }, args: { text: { value: 'Hi, "Owl" — ready?' } } },
      { target: { kind: 'this' }, args: { density: { value: 0.25 } } },
    ]);
    expect(onlyModels(gaps)).toEqual([]);
  });

  it('finds Alice’s own joints, and the learner’s own procedures and functions', () => {
    const { main, type, gaps } = methods({
      code: `    this.u_alice.getRightShoulder().turn(direction: TurnDirection.LEFT, amount: new Angle(revolutions: 0.25));
    this.u_alice.hop(u_height: 0.75);
    if(this.u_alice.isNear(u_other: this.u_cat)) {
    } else {
    }`,
    });
    expect(main[0]).toMatchObject({
      target: { callee: { name: 'getJoint' }, args: { joint: { value: 'rightUpperArm' } } },
    });
    expect(main[1]).toMatchObject({ callee: { kind: 'user', method: '@hop' } });
    expect(main[2]).toMatchObject({ kind: 'if' });
    expect(type('Alice').methods.map((m) => m.name)).toEqual(['hop']);
    expect(type('Biped').methods.map((m) => m.name)).toEqual(['isNear']);
    expect(onlyModels(gaps)).toEqual([]);
  });

  it('keeps the number a loop counts with, where something uses it', () => {
    const { main, gaps } = methods({
      code: `    countUpTo( indexA < 3 ) {
      this.u_cat.delay(duration: new Duration(seconds: indexA));
    }
`,
    });
    expect(main).toMatchObject([
      { kind: 'doInOrder', body: [{ kind: 'local', name: 'indexA' }, { kind: 'count' }] },
    ]);
    expect(onlyModels(gaps)).toEqual([]);
  });

  it('keeps loops, lists, variables and what’s turned off', () => {
    const { main, gaps } = methods({
      code: `    WholeNumber u_count <- 3;
    countUpTo( indexA < u_count ) {
      this.u_cat.delay(duration: new Duration(seconds: 0.5));
    }
    while (!this.u_cat.isFacing(other: this.u_owl)) {
      u_count <- (u_count--1)%5;
      this.u_cat.delay(duration: new Duration(seconds: 0.5));
    }
    forEach(SThing u_item in new SThing[]{this.u_alice, this.u_cat}) {
      this.u_owl.turnToFace(target: u_item);
    }
    eachTogether(Biped u_pal in new Biped[]{this.u_alice}) {
      u_pal.straightenOutJoints();
    }
*<    this.u_cat.straightenOutJoints(); >*
`,
    });
    expect(main.map((s) => (s as { kind: string }).kind)).toEqual([
      'local',
      'count',
      'while',
      'forEach',
      'eachTogether',
      'call',
    ]);
    expect(main[2]).toMatchObject({ body: [{ value: { op: 'remainder' } }, { kind: 'call' }] });
    expect(main[5]).toMatchObject({ enabled: false });
    expect(onlyModels(gaps)).toEqual([]);
  });

  it('reads each event, with its own values', () => {
    const { production, report } = imported({
      listeners: `    this.addSceneActivationListener(listener: (SceneActivationEvent event) -> {
      this.myFirstMethod();
    });
    this.addKeyPressListener(listener: (KeyEvent event) -> {
      if(event.getKey()==Key.SPACE) {
        this.u_alice.hop(u_height: 1.0);
      } else {
      }
    }, heldKeyPolicy: HeldKeyPolicy.FIRE_ONCE_ON_PRESS);
    this.addTimeListener(listener: (TimeEvent event) -> {
      this.u_cat.straightenOutJoints();
    }, frequency: new Duration(seconds: 3.0));
    this.addMouseClickOnObjectListener(listener: (MouseClickOnObjectEvent event) -> {
      this.u_cat.straightenOutJoints();
    }, setOfVisuals: new Visual[] {this.u_cat}, overlappingEventPolicy: OverlappingEventPolicy.COMBINE);
    this.addObjectMoverFor(movableTurnable: this.u_cat);`,
    });
    expect(onlyModels(report.gaps)).toEqual([]);
    const text = JSON.stringify(plain(production.program));
    expect(text).toContain('@hop');
    expect(text).toMatch(/space/i);
    const { listeners } = production.program.types[0]!;
    expect(listeners).toMatchObject([
      { event: 'keyPress', details: { heldKeyPolicy: { value: 'fireOnceOnPress' } } },
      { event: 'timer', details: {} },
      {
        event: 'clickOnObject',
        details: {
          setOfVisuals: { kind: 'arrayOf', items: [{ kind: 'fieldRef' }] },
          multipleEventPolicy: { value: 'combine' },
        },
      },
      { event: 'moveWithArrowKeys', args: { object: { kind: 'fieldRef' } }, body: [] },
    ]);
  });

  it('lets the viewer move what they could drag, as in an .a3p', () => {
    const { production, report } = imported({
      listeners: '    this.addDefaultModelManipulation();',
    });
    const [listener] = production.program.types[0]!.listeners;
    expect(listener).toMatchObject({ event: 'letViewerMove', body: [] });
    const objects = listener!.args['objects']!;
    expect(objects.kind === 'arrayOf' && objects.items.length).toBeGreaterThan(0);
    expect(onlyModels(report.gaps)).toMatchObject([
      { kind: 'event', what: 'moving the camera by dragging the background' },
    ]);
    expect(production.manifest.filmKind).toBe('interactive');
  });

  it('sets the scene as Alice had it', () => {
    const { production } = imported({
      setUp: `    this.u_cat.setVehicle(vehicle: this);
    this.u_cat.setPositionRelativeToVehicle(position: new Position(x: 2.0, y: 0.0, z: -3.5));
    this.u_cat.setOpacity(opacity: new Portion(portion: 0.5));`,
    });
    const cat = production.scenes[0]!.setup.objects.find((o) => String(o.id) === 'cat')!;
    expect(cat.transform.position).toMatchObject({ x: -2, z: 3.5 });
    expect(cat.opacity).toBe(0.5);
  });

  it('reports a block StoryStage doesn’t know, and leaves a note', () => {
    const { main, gaps } = methods({ code: '    this.u_cat.doSomethingNew(speed: 2.0);' });
    expect(main).toMatchObject([{ kind: 'comment' }]);
    expect(onlyModels(gaps)).toHaveLength(1);
  });
});
