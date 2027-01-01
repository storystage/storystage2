import { describe, expect, it } from 'vitest';
import {
  indexProgram,
  nodeId,
  validateProgram,
  type FieldDecl,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import {
  IDENTITY,
  STAND_IN_SHAPES,
  TEXT_MODEL_LENGTH,
  backstageId,
  classOfShape,
  objectId,
  type StandIn,
  type Transform,
} from '@storystage/story-api';
import { exampleProduction } from './example.ts';
import { openProduction, saveProduction } from './file.ts';
import {
  OBJECT_LIMIT,
  addObject,
  objectName,
  objectUses,
  removeObject,
  setObject,
  withObject,
} from './objects.ts';
import { ProductionSession } from './session.ts';
import { underside } from './underside.ts';
import { checkReferences, sceneId, type Production } from './types.ts';

const s1 = sceneId('s1');
const s2 = sceneId('s2');
const owl = backstageId('kenney/Flyer/owl');
const here: Transform = { ...IDENTITY, position: { x: 1, y: 0, z: 2 } };

/** The step's production, or the test fails. */
function done(result: ReturnType<typeof addObject>): Production {
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  return result.step.production;
}

const objectsOf = (p: Production, scene = s1) =>
  p.scenes.find((s) => s.id === scene)!.setup.objects.map((o) => o.id);
const fieldsOf = (p: Production, scene = s1) => {
  const method = p.scenes.find((s) => s.id === scene)!.method;
  return p.program.types.find((t) => t.methods.some((m) => m.id === method))!.fields;
};

describe('objectName (07-ux section 7.2)', () => {
  const p = exampleProduction();

  it("makes a model's display name a field name the code can use", () => {
    expect(objectName(p, s1, 'Owl')).toBe('owl');
    expect(objectName(p, s1, 'Woolly mammoth skeleton')).toBe('woollyMammothSkeleton');
    expect(objectName(p, s1, 'Café table')).toBe('cafeTable');
    expect(objectName(p, s1, "Captain Scott's snow goggles")).toBe('captainScottsSnowGoggles');
    expect(objectName(p, s1, '3D printer')).toBe('thing3dPrinter');
  });

  it("numbers one the scene's type already has, and only that scene's", () => {
    expect(objectName(p, s1, 'Fox')).toBe('fox2');
    const withOwl = done(
      addObject(p, s1, { model: owl, class: 'Flyer', name: 'Owl', transform: here }, 'Add owl'),
    );
    expect(objectName(withOwl, s1, 'Owl')).toBe('owl2');
    // Scene 2 has no owl yet, so the same character there gets the same name, and its voice.
    expect(objectName(withOwl, s2, 'Owl')).toBe('owl');
    expect(objectName(p, sceneId('nowhere'), 'Owl')).toBeNull();
  });

  it('numbers one that a film variable has, in every scene, whatever its capitals (S2)', () => {
    const coins: FieldDecl = {
      id: nodeId('coinsv'),
      kind: 'field',
      name: 'COINS',
      type: { kind: 'story', name: 'WholeNumber' },
      initial: { id: nodeId('coinsn'), kind: 'wholeNumber', value: 0 },
    };
    const film: Production = { ...p, program: { ...p.program, variables: [coins] } };
    for (const scene of [s1, s2]) expect(objectName(film, scene, 'Coins')).toBe('coins2');
    expect(objectName(p, s1, 'Coins')).toBe('coins');
  });
});

describe('addObject', () => {
  it('adds a field of its class and a set-up entry, together', () => {
    const p = done(
      addObject(
        exampleProduction(),
        s1,
        { model: owl, class: 'Flyer', name: 'Owl', transform: here },
        'Add owl',
      ),
    );
    const field = fieldsOf(p).find((f) => f.name === 'owl')!;
    expect(field.type).toEqual({ kind: 'story', name: 'Flyer' });
    expect(field.initial).toBeNull();
    expect(p.scenes[0]!.setup.objects.at(-1)).toEqual({
      id: 'owl',
      model: owl,
      class: 'Flyer',
      transform: here,
    });
    expect(validateProgram(p.program)).toEqual([]);
    expect(checkReferences(p)).toEqual([]);
  });

  // Decision 0074 (S5's ask): an owl added after the learner's `Owl extends Flyer` is an Owl.
  it('gives the field a learner’s class when asked, one that comes down from its class', () => {
    const base = exampleProduction();
    const owlClass: TypeDecl = {
      id: nodeId('owlclass'),
      kind: 'type',
      name: 'Owl',
      extends: { kind: 'story', name: 'Flyer' },
      fields: [],
      methods: [],
      listeners: [],
    };
    const p0: Production = {
      ...base,
      program: { ...base.program, types: [...base.program.types, owlClass] },
    };
    const add = (cls: 'Flyer' | 'Biped', type?: TypeRef) =>
      addObject(p0, s1, { model: owl, class: cls, name: 'Owl', transform: here, type }, 'Add owl');
    const user = { kind: 'user', type: owlClass.id } as const;
    const p = done(add('Flyer', user));
    expect(fieldsOf(p).find((f) => f.name === 'owl')!.type).toEqual(user);
    expect(p.scenes[0]!.setup.objects.at(-1)!.class).toBe('Flyer');
    expect(validateProgram(p.program)).toEqual([]);
    expect(checkReferences(p)).toEqual([]);
    // A story type is the class itself; anything else is the caller's mistake.
    const story = { kind: 'story', name: 'Flyer' } as const;
    expect(fieldsOf(done(add('Flyer', story))).find((f) => f.name === 'owl')!.type).toEqual(story);
    expect(() => add('Biped', user)).toThrow(/doesn't come down from Biped/);
    expect(() => add('Biped', story)).toThrow(/doesn't come down from Biped/);
    expect(() => add('Flyer', { kind: 'user', type: nodeId('nosuchclass') })).toThrow();
  });

  it('takes a stand-in as well as a Backstage item', () => {
    const p = done(
      addObject(
        exampleProduction(),
        s1,
        { model: { standIn: 'dragon' }, class: 'Flyer', name: 'Dragon', transform: here },
        'Add dragon',
      ),
    );
    expect(p.scenes[0]!.setup.objects.at(-1)!.model).toEqual({ standIn: 'dragon' });
  });

  it('is one undo step in the session: undo takes out the field and the entry', () => {
    const s = new ProductionSession<'stage'>(exampleProduction());
    const result = addObject(
      s.production(),
      s1,
      { model: owl, class: 'Flyer', name: 'Owl', transform: here },
      'Add owl',
    );
    if (!result.ok) throw new Error('refused');
    s.step(result.step, 'stage');
    expect(objectsOf(s.production())).toContain('owl');
    expect(s.undoLabel()).toBe('Add owl');
    s.undo();
    expect(s.production()).toEqual(exampleProduction());
    s.redo();
    expect(fieldsOf(s.production()).map((f) => f.name)).toContain('owl');
  });

  it("refuses a scene that isn't there, and one that's full", () => {
    const p = exampleProduction();
    expect(
      addObject(
        p,
        sceneId('nowhere'),
        { model: owl, class: 'Flyer', name: 'Owl', transform: here },
        'Add owl',
      ),
    ).toEqual({
      ok: false,
      refusal: { code: 'noSuchScene' },
    });
    let full = p;
    for (let i = full.scenes[0]!.setup.objects.length; i < OBJECT_LIMIT; i++)
      full = done(
        addObject(
          full,
          s1,
          { model: owl, class: 'Flyer', name: 'Owl', transform: here },
          'Add owl',
        ),
      );
    expect(
      addObject(full, s1, { model: owl, class: 'Flyer', name: 'Owl', transform: here }, 'Add owl'),
    ).toEqual({
      ok: false,
      refusal: { code: 'tooManyObjects', limit: OBJECT_LIMIT },
    });
  });
});

describe('removeObject', () => {
  it('is refused while code uses the object, with the blocks that do', () => {
    const p = exampleProduction();
    const uses = objectUses(p, s1, 'penguin');
    expect(uses.length).toBeGreaterThan(0);
    const index = indexProgram(p.program);
    expect(uses.every((id) => index.get(id)?.node.kind === 'fieldRef')).toBe(true);
    expect(removeObject(p, s1, 'penguin', 'Remove penguin')).toEqual({
      ok: false,
      refusal: { code: 'objectInUse', uses },
    });
  });

  it("takes out an unused object's field and entry, and what rode on it rides on the scene", () => {
    const withOwl = done(
      addObject(
        exampleProduction(),
        s1,
        { model: owl, class: 'Flyer', name: 'Owl', transform: here },
        'Add owl',
      ),
    );
    // The fox rides on the owl.
    const onOwl: Production = {
      ...withOwl,
      scenes: withOwl.scenes.map((s) =>
        s.id === s1
          ? {
              ...s,
              setup: {
                ...s.setup,
                objects: s.setup.objects.map((o) =>
                  o.id === 'fox' ? { ...o, vehicle: objectId('owl') } : o,
                ),
              },
            }
          : s,
      ),
    };
    const p = done(removeObject(onOwl, s1, 'owl', 'Remove owl'));
    expect(objectsOf(p)).not.toContain('owl');
    expect(fieldsOf(p).map((f) => f.name)).not.toContain('owl');
    expect(p.scenes[0]!.setup.objects.find((o) => o.id === 'fox')!.vehicle).toBeNull();
    expect(checkReferences(p)).toEqual([]);
  });

  it("refuses an object the scene doesn't have", () => {
    expect(removeObject(exampleProduction(), s1, 'owl', 'Remove owl')).toEqual({
      ok: false,
      refusal: { code: 'noSuchObject' },
    });
  });
});

describe('setObject and withObject', () => {
  it('change how an object starts, and never the program', () => {
    const p = exampleProduction();
    const moved = done(
      setObject(p, s1, 'fox', { transform: here, opacity: 0.5, paint: 'red' }, 'Move fox'),
    );
    const fox = moved.scenes[0]!.setup.objects.find((o) => o.id === 'fox')!;
    expect(fox).toMatchObject({ transform: here, opacity: 0.5, paint: 'red' });
    // `null` takes the paint off: the field goes, and nothing else changes.
    const own = withObject(moved, s1, 'fox', { paint: null });
    if ('code' in own) throw new Error(own.code);
    const ownFox = own.scenes[0]!.setup.objects.find((o) => o.id === 'fox')!;
    expect('paint' in ownFox).toBe(false);
    expect({ ...ownFox, paint: 'red' }).toEqual(fox);
    expect(moved.program).toBe(p.program);
    expect(withObject(p, s1, 'fox', { opacity: 2 })).toMatchObject({ code: 'refused' });
    expect(withObject(p, s1, 'owl', { opacity: 1 })).toEqual({ code: 'noSuchObject' });
  });

  it('change a light’s own values, and take them out again with {}', () => {
    const p = exampleProduction();
    const lit = done(
      addObject(
        p,
        s1,
        { model: { standIn: 'lamp' }, class: 'Light', name: 'Lamp', transform: here },
        'Add lamp',
      ),
    );
    const lampOf = (q: ReturnType<typeof withObject>) => {
      if ('code' in q) throw new Error(q.code);
      return q.scenes[0]!.setup.objects.find((o) => o.id === 'lamp')!;
    };
    const dim = withObject(lit, s1, 'lamp', { light: { brightness: 0.2, reach: 3 } });
    expect(lampOf(dim).light).toEqual({ brightness: 0.2, reach: 3 });
    // The whole of its own values, so one left out is the item's again.
    const red = withObject(dim as Production, s1, 'lamp', { light: { colour: 'red' } });
    expect(lampOf(red).light).toEqual({ colour: 'red' });
    expect(withObject(red as Production, s1, 'lamp', { light: {} })).toEqual(lit);
    // Moving it leaves them.
    expect(
      lampOf(withObject(red as Production, s1, 'lamp', { transform: IDENTITY })).light,
    ).toEqual({ colour: 'red' });
    for (const light of [{ brightness: 2 }, { reach: 0 }, { coneDegrees: 161 }, { kind: 'spot' }])
      expect(withObject(lit, s1, 'lamp', { light } as never)).toMatchObject({ code: 'refused' });
    expect(withObject(lit, s1, 'fox', { light: {} })).toMatchObject({ code: 'refused' });
  });

  it('pose an object as one undo step, and put it back at rest with {}', () => {
    const nod = { x: 0.2588190451, y: 0, z: 0, w: 0.9659258263 };
    const pose = { head: nod, plumageCenterTip: { x: 0, y: 0, z: 0, w: 1 } };
    const s = new ProductionSession<'stage'>(exampleProduction());
    const result = setObject(s.production(), s1, 'penguin', { joints: pose }, 'Pose penguin');
    if (!result.ok) throw new Error(JSON.stringify(result.refusal));
    s.step(result.step, 'stage');
    const penguin = () => s.production().scenes[0]!.setup.objects.find((o) => o.id === 'penguin')!;
    expect(penguin().joints).toEqual(pose);
    expect(s.production().program).toEqual(exampleProduction().program);
    expect(s.undoLabel()).toBe('Pose penguin');
    s.undo();
    expect(s.production()).toEqual(exampleProduction());
    s.redo();
    expect(penguin().joints).toEqual(pose);
    // The whole pose is replaced; {} is every joint at rest, so the field goes.
    const rested = done(setObject(s.production(), s1, 'penguin', { joints: {} }, 'Straighten'));
    expect(rested.scenes[0]!.setup.objects.find((o) => o.id === 'penguin')).not.toHaveProperty(
      'joints',
    );
  });

  it('refuse a pose that opening the file would drop, and change nothing', () => {
    const p = exampleProduction();
    const nod = { x: 0.2588190451, y: 0, z: 0, w: 0.9659258263 };
    // The fox is a stand-in.
    expect(withObject(p, s1, 'fox', { joints: { head: nod } as never })).toMatchObject({
      code: 'refused',
      reason: expect.stringMatching(/stand-in/),
    });
    // Every joint at rest is fine for any object.
    expect(withObject(p, s1, 'fox', { joints: {} })).not.toHaveProperty('code');
    for (const joints of [
      { head: { ...nod, w: 2 } },
      { 'left arm': nod },
      { constructor: nod },
    ] as never[])
      expect(withObject(p, s1, 'penguin', { joints })).toMatchObject({ code: 'refused' });
  });

  it('say where joints start, and put turns and places back in one undo step (spec 25)', () => {
    const nod = { x: 0.2588190451, y: 0, z: 0, w: 0.9659258263 };
    const up = { x: 0, y: 0.25, z: 0 };
    const penguinOf = (p: Production) =>
      p.scenes[0]!.setup.objects.find((o) => o.id === 'penguin')!;
    const p = exampleProduction();
    const change = { joints: { head: nod }, jointPlaces: { head: up } } as never;
    const moved = withObject(p, s1, 'penguin', change) as Production;
    expect(penguinOf(moved)).toMatchObject({ joints: { head: nod }, jointPlaces: { head: up } });
    // Another change leaves them, and the whole list is replaced by another.
    const red = withObject(moved, s1, 'penguin', { paint: 'red' }) as Production;
    expect(penguinOf(red).jointPlaces).toEqual({ head: up });
    const neck = withObject(moved, s1, 'penguin', { jointPlaces: { neck: up } } as never);
    expect(penguinOf(neck as Production).jointPlaces).toEqual({ neck: up });
    const rested = done(
      setObject(moved, s1, 'penguin', { joints: {}, jointPlaces: {} }, 'Back to rest'),
    );
    expect(rested).toEqual(p);
    const still = { jointPlaces: { head: { x: 0, y: 0, z: 0 } } } as never;
    expect(withObject(moved, s1, 'penguin', still)).toEqual(
      withObject(p, s1, 'penguin', { joints: { head: nod } } as never),
    );
    // What opening the file would drop is refused, and nothing changes.
    for (const [name, places] of [
      ['penguin', { head: { ...up, y: 11 } }],
      ['penguin', { 'left arm': up }],
      ['fox', { head: up }],
    ] as const)
      expect(withObject(p, s1, name, { jointPlaces: places } as never)).toMatchObject({
        code: 'refused',
      });
    expect(withObject(p, s1, 'fox', { jointPlaces: {} })).not.toHaveProperty('code');
  });
});

describe('3D text and simple shapes (format 1.21.0)', () => {
  /** The example with one of `model` in scene 1, called `thing`. */
  const withThing = (model: StandIn, cls: ReturnType<typeof classOfShape>, text?: string) =>
    done(
      addObject(
        exampleProduction(),
        s1,
        {
          name: 'Thing',
          class: cls,
          model,
          transform: here,
          ...(text === undefined ? {} : { text }),
        },
        'Add thing',
      ),
    );
  const thing = (p: Production) => p.scenes[0]!.setup.objects.find((o) => o.id === 'thing')!;
  const change = (p: Production, what: Parameters<typeof withObject>[3]) => {
    const next = withObject(p, s1, 'thing', what);
    if ('code' in next) throw new Error(JSON.stringify(next));
    return next;
  };

  it('adds each to a linear film, which opens again with it', () => {
    for (const shape of STAND_IN_SHAPES) {
      const p = withThing({ standIn: 'Thing', shape }, classOfShape(shape));
      expect(p.manifest.filmKind).toBe('linear');
      expect(checkReferences(p), shape).toEqual([]);
      const opened = openProduction(saveProduction(p));
      expect(opened.status, shape).toBe('ok');
    }
  });

  it('starts 3D text with its label, or with the words given', () => {
    const label = { standIn: 'The end', shape: 'text' };
    expect(thing(withThing(label, 'Text')).text).toBe('The end');
    expect(thing(withThing(label, 'Text', 'Fin')).text).toBe('Fin');
    // One with no shape is an imported world's or an older film's, whose words a block may set.
    expect(thing(withThing({ standIn: 'Sign' }, 'Text'))).not.toHaveProperty('text');
    expect(thing(withThing({ standIn: 'Ball', shape: 'ball' }, 'Prop'))).not.toHaveProperty('text');
  });

  it('changes the words as one undo, and leaves the label', () => {
    const p = withThing({ standIn: 'The end', shape: 'text' }, 'Text');
    const session = new ProductionSession(p);
    const step = setObject(p, s1, 'thing', { text: 'Two\nlines' }, 'Change the words');
    if (!step.ok) throw new Error(step.refusal.code);
    session.step(step.step, 'test');
    expect(thing(session.production()).text).toBe('Two\nlines');
    expect(thing(session.production()).model).toEqual({ standIn: 'The end', shape: 'text' });
    session.undo();
    expect(thing(session.production()).text).toBe('The end');

    const most = 'x'.repeat(TEXT_MODEL_LENGTH);
    expect(thing(change(p, { text: most })).text).toBe(most);
    expect(thing(change(p, { text: '' })).text).toBe('');
    expect(withObject(p, s1, 'thing', { text: `${most}x` })).toEqual({
      code: 'refused',
      reason: '3D text has at most 1,000 characters.',
    });
    expect(withObject(p, s1, 'penguin', { text: 'Hi' })).toMatchObject({ code: 'refused' });
  });

  it('changes a shape’s size, with a ball still standing where it was', () => {
    const size = { x: 1, y: 1, z: 1 };
    const big = { x: 3, y: 3, z: 3 };
    const box = change(withThing({ standIn: 'Box', shape: 'box', size }, 'Prop'), { size: big });
    expect(thing(box).model).toEqual({ standIn: 'Box', shape: 'box', size: big });
    expect(thing(box).transform).toEqual(here);

    const ball = withThing({ standIn: 'Ball', shape: 'ball', size }, 'Prop');
    const was = thing(ball);
    const now = thing(change(ball, { size: big }));
    expect(now.transform.position).toEqual({ x: 1, y: 1, z: 2 });
    expect(underside(now.model, now.transform)).toEqual(underside(was.model, was.transform));
    // Moved in the same change, it goes where it's told.
    expect(thing(change(ball, { size: big, transform: here })).transform).toEqual(here);

    for (const x of [0, -1, 1001, NaN, Infinity])
      expect(withObject(ball, s1, 'thing', { size: { ...size, x } }), `${x}`).toMatchObject({
        code: 'refused',
      });
    const added = done(
      addObject(ball, s1, { model: owl, class: 'Flyer', name: 'Owl', transform: here }, 'Add owl'),
    );
    expect(withObject(added, s1, 'owl', { size })).toMatchObject({ code: 'refused' });
  });

  it('leaves what a ball rides on, and what rides on it, where they are as it grows', () => {
    // A set-up place is the scene's, whatever the thing rides on, so nothing is turned or scaled by it.
    const size = { x: 1, y: 1, z: 1 };
    const base = withThing({ standIn: 'Ball', shape: 'ball', size }, 'Prop');
    const turned = { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 };
    const riding: Production = {
      ...base,
      scenes: base.scenes.map((s) => ({
        ...s,
        setup: {
          ...s.setup,
          objects: s.setup.objects.map((o) =>
            o.id === 'thing'
              ? { ...o, vehicle: objectId('penguin') }
              : o.id === 'penguin'
                ? {
                    ...o,
                    transform: { ...o.transform, rotation: turned, scale: { x: 2, y: 2, z: 2 } },
                  }
                : o.id === 'fox'
                  ? { ...o, vehicle: objectId('thing') }
                  : o,
          ),
        },
      })),
    };
    expect(checkReferences(riding)).toEqual([]);
    const next = change(riding, { size: { x: 3, y: 3, z: 3 } });
    expect(thing(next).vehicle).toBe('penguin');
    expect(thing(next).transform).toEqual({ ...here, position: { x: 1, y: 1, z: 2 } });
    const others = (p: Production) =>
      p.scenes.map((s) => s.setup.objects.filter((o) => o.id !== 'thing'));
    expect(others(next)).toEqual(others(riding));
  });

  it('paints a billboard’s back, and takes it off', () => {
    const p = withThing({ standIn: 'Sign', shape: 'billboard' }, 'Billboard');
    const painted = change(p, { backPaint: 'black' });
    expect(thing(painted).backPaint).toBe('black');
    expect(thing(change(painted, { backPaint: null }))).not.toHaveProperty('backPaint');
    expect(withObject(p, s1, 'penguin', { backPaint: 'black' })).toMatchObject({ code: 'refused' });
  });
});
