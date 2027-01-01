import {
  nodeId,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
  type TypeDecl,
} from '@storystage/ast';
import type { BackstageItem } from '@storystage/backstage';
import {
  backstageId,
  jointName,
  objectId,
  type SceneObjectSetup,
  type StandIn,
  type StoryClass,
  type Transform,
} from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { changeModel, type AnotherModel, type ModelChange } from './another-model.ts';
import { usedPictures, withPicture } from './picture.ts';
import { exampleProduction } from './example.ts';
import { openProduction, saveProduction } from './file.ts';
import { addObject } from './objects.ts';
import { ProductionSession } from './session.ts';
import { checkReferences, sceneId, type Production, type FilmPicture } from './types.ts';

// "Choose another model": what an object keeps, what goes, and what's said first.

const s1 = sceneId('s1');
const s2 = sceneId('s2');
const penguin = backstageId('example/Flyer/penguin');

let n = 0;
const id = (): NodeId => nodeId(`model${String(++n).padStart(3, '0')}`);

const item = (
  cls: StoryClass,
  more: Partial<Pick<BackstageItem, 'joints' | 'glows' | 'light' | 'section'>> & {
    height?: number;
  } = {},
): AnotherModel['item'] => ({
  id: backstageId(`test/${cls}/new`),
  section: 'cast',
  class: cls,
  joints: ['head', 'neck', 'rightShoulder'].map(jointName),
  defaultSize: { height: more.height ?? 2 },
  ...(more.joints ? { joints: more.joints } : {}),
  ...(more.glows ? { glows: true } : {}),
  ...(more.light ? { light: more.light } : {}),
  ...(more.section ? { section: more.section } : {}),
});

const now = { defaultSize: { height: 1 } };
const to = (next: AnotherModel['item'], more: Partial<AnotherModel> = {}): AnotherModel => ({
  item: next,
  now,
  ...more,
});

function done(p: Production, scene = s1, name = 'penguin', next = to(item('Flyer'))): ModelChange {
  const r = changeModel(p, scene, name, next, 'Change penguin’s model');
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  expect(checkReferences(r.change.step.production)).toEqual([]);
  return r.change;
}
const refusal = (p: Production, name: string, next: AnotherModel, scene = s1) => {
  const r = changeModel(p, scene, name, next, 'Change it');
  return r.ok ? null : r.refusal;
};

const objectOf = (p: Production, scene = s1, name = 'penguin') =>
  p.scenes.find((s) => s.id === scene)!.setup.objects.find((o) => o.id === name)!;
const withSetup = (p: Production, change: Partial<SceneObjectSetup>, name = 'penguin') => ({
  ...p,
  scenes: p.scenes.map((s) => ({
    ...s,
    setup: {
      ...s.setup,
      objects: s.setup.objects.map((o) => (o.id === name ? { ...o, ...change } : o)),
    },
  })),
});

const typeOf = (p: Production, scene = s1): TypeDecl => {
  const method = p.scenes.find((s) => s.id === scene)!.method;
  return p.program.types.find((t) => t.methods.some((m) => m.id === method))!;
};
const fieldOf = (p: Production, scene = s1, name = 'penguin') =>
  typeOf(p, scene).fields.find((f) => f.name === name)!;
const it1 = (p: Production): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: { id: id(), kind: 'this' },
  field: fieldOf(p).id,
});
const call = (target: Expression, name: string, args: Record<string, Expression>): Statement => ({
  id: id(),
  kind: 'call',
  target,
  callee: { kind: 'story', name },
  args,
  details: {},
});
const joint = (target: Expression, value: string): Expression => ({
  id: id(),
  kind: 'functionCall',
  target,
  callee: { kind: 'story', name: 'getJoint' },
  args: { joint: { id: id(), kind: 'enum', type: 'JointName', value } },
  details: {},
});
const words = (value: string): Expression => ({ id: id(), kind: 'text', value });
const amount = (value: number): Expression => ({ id: id(), kind: 'number', value });

/** The film with `blocks` at the end of scene 1's script. */
const withBlocks = (p: Production, blocks: readonly Statement[]): Production => {
  const type = typeOf(p);
  const script = p.scenes[0]!.method;
  return withTypes(
    p,
    p.program.types.map((t) =>
      t !== type
        ? t
        : {
            ...t,
            methods: t.methods.map((m) =>
              m.id === script ? { ...m, body: [...m.body, ...blocks] } : m,
            ),
          },
    ),
  );
};
const withTypes = (p: Production, types: Program['types']): Production => ({
  ...p,
  program: { ...p.program, types },
});
const point = (p: Production, name: string): Statement =>
  call(joint(it1(p), name), 'turn', {
    direction: { id: id(), kind: 'enum', type: 'TurnDirection', value: 'left' },
    amount: amount(0.1),
  });

describe('changeModel', () => {
  it('keeps the name, the blocks, the place and the height, in this scene only', () => {
    const p = exampleProduction();
    const was = objectOf(p);
    const change = done(p);
    const next = change.step.production;
    expect(objectOf(next)).toMatchObject({
      id: 'penguin',
      class: 'Flyer',
      model: 'test/Flyer/new',
    });
    // A model twice as tall, at half the size.
    expect(objectOf(next).transform).toEqual({
      ...was.transform,
      scale: {
        x: was.transform.scale.x / 2,
        y: was.transform.scale.y / 2,
        z: was.transform.scale.z / 2,
      },
    });
    expect(next.program).toBe(p.program);
    expect(change.step.edits).toEqual([]);
    expect(objectOf(next, s2)).toBe(objectOf(p, s2));
  });

  it('gives a stand-in the model’s own size, unless it has a size or has been made bigger', () => {
    const p = exampleProduction();
    const fox = item('Quadruped', { height: 0.5 });
    const size = (q: Production) =>
      objectOf(done(q, s1, 'fox', to(fox, { now: null })).step.production, s1, 'fox').transform
        .scale;
    const { transform } = objectOf(p, s1, 'fox');
    expect(size(p)).toEqual(transform.scale);
    const big = { ...transform, scale: { x: 2, y: 2, z: 2 } };
    expect(size(withSetup(p, { transform: big }, 'fox'))).toEqual({ x: 2, y: 2, z: 2 });
    const sized = { standIn: 'fox', size: { x: 1, y: 2, z: 1 } };
    expect(size(withSetup(p, { transform: big, model: sized }, 'fox'))).toEqual({
      x: 8,
      y: 8,
      z: 8,
    });
  });

  it('gives the model’s own size where the old height would make it tiny or huge (S4)', () => {
    const sizedAt = (by: number) => {
      const p = exampleProduction();
      const { transform } = objectOf(p);
      return withSetup(p, { transform: { ...transform, scale: { x: by, y: by, z: by } } });
    };
    const after = (by: number, was: number, height: number) => {
      const change = done(
        sizedAt(by),
        s1,
        'penguin',
        to(item('Flyer', { height }), { now: { defaultSize: { height: was } } }),
      );
      return [objectOf(change.step.production).transform.scale.y, change.keepsHeight];
    };
    // A person where a brass key was, and a key where a person was.
    expect(after(1, 0.01, 1.8)).toEqual([1, false]);
    expect(after(2, 1.8, 0.01)).toEqual([2, false]);
    // Just inside what the Size box takes, the height stays.
    expect(after(1, 0.2, 2)).toEqual([0.1, true]);
    expect(after(1, 2, 0.2)).toEqual([10, true]);
    // Already past it, as an Alice world's can be, and no further out now: the height stays.
    expect(after(20, 1, 2)).toEqual([10, true]);
    expect(after(40, 1, 2)).toEqual([20, true]);
    expect(after(20, 2, 1)).toEqual([20, false]);
    // A stand-in with no size has no height to keep.
    const fox = done(exampleProduction(), s1, 'fox', to(item('Quadruped'), { now: null }));
    expect(fox.keepsHeight).toBe(false);
  });

  it('refuses another class where it’s handed on as a parameter of its own (S4)', () => {
    const q = withoutBlocks(exampleProduction());
    const takes = (name: 'Flyer' | 'JointedModel') => {
      const param = id();
      const handed: Statement = {
        id: id(),
        kind: 'call',
        target: { id: id(), kind: 'this' },
        callee: { kind: 'user', method: nodeId('takesone') },
        args: { [param]: it1(q) },
        details: {},
      };
      const p = withBlocks(q, [handed]);
      const type = typeOf(p);
      const method = {
        id: nodeId('takesone'),
        kind: 'method' as const,
        name: 'greet',
        returns: null,
        params: [
          {
            id: param,
            kind: 'parameter' as const,
            name: 'who',
            type: { kind: 'story' as const, name },
            default: null,
          },
        ],
        body: [],
      };
      return {
        handed,
        p: withTypes(
          p,
          p.program.types.map((t) => (t === type ? { ...t, methods: [...t.methods, method] } : t)),
        ),
      };
    };
    const own = takes('Flyer');
    expect(checkProgram(own.p.program)).toEqual(checkProgram(q.program));
    expect(refusal(own.p, 'penguin', to(item('Biped')))).toMatchObject({ code: 'blocksDontFit' });
    expect(refusal(own.p, 'penguin', to(item('Flyer')))).toBeNull();
    // A wider class takes both.
    expect(refusal(takes('JointedModel').p, 'penguin', to(item('Biped')))).toBeNull();
  });

  it('keeps what it rides on, what rides on it, and how see-through it is', () => {
    const p = withSetup(withSetup(exampleProduction(), { vehicle: objectId('penguin') }, 'fox'), {
      opacity: 0.4,
    });
    const next = done(p).step.production;
    expect(objectOf(next).opacity).toBe(0.4);
    expect(objectOf(next, s1, 'fox')).toBe(objectOf(p, s1, 'fox'));
  });

  it('takes the paint off only for a model that glows, and says so', () => {
    const p = withSetup(exampleProduction(), { paint: 'red' });
    const plain = done(p);
    expect([objectOf(plain.step.production).paint, plain.losesPaint]).toEqual(['red', false]);
    const glowing = done(p, s1, 'penguin', to(item('Flyer', { glows: true })));
    expect([objectOf(glowing.step.production).paint, glowing.losesPaint]).toEqual([
      undefined,
      true,
    ]);
    expect(
      done(exampleProduction(), s1, 'penguin', to(item('Flyer', { glows: true }))),
    ).toHaveProperty('losesPaint', false);
  });

  /** The example with one more thing in scene 1, called `thing`, added as the studio does. */
  const withThing = (cls: StoryClass, model: StandIn, transform: Transform): Production => {
    const added = addObject(
      exampleProduction(),
      s1,
      { name: 'Thing', class: cls, model, transform },
      'Add thing',
    );
    if (!added.ok) throw new Error(added.refusal.code);
    return added.step.production;
  };
  const aProp = to(item('Prop', { joints: [] }), { now: null });

  it('stands on the ground where a ball was, whose origin is its centre (format 1.21.0)', () => {
    const at = (shape: string, rotation = { x: 0, y: 0, z: 0, w: 1 }) => {
      const p = withThing(
        'Prop',
        { standIn: 'Ball', shape, size: { x: 0.5, y: 0.5, z: 0.5 } },
        { position: { x: 1, y: 0.5, z: 2 }, rotation, scale: { x: 2, y: 2, z: 2 } },
      );
      return objectOf(done(p, s1, 'thing', aProp).step.production, s1, 'thing').transform.position;
    };
    // 1 metre across with its centre 0.5 up: it rests on the ground, and so does the model.
    expect(at('ball')).toEqual({ x: 1, y: 0, z: 2 });
    expect(at('ring')).toEqual({ x: 1, y: 0, z: 2 });
    // A box stands on its origin, as a model does.
    expect(at('box')).toEqual({ x: 1, y: 0.5, z: 2 });
    // On its side, the model lies as the ball did: a quarter turn about X takes down to -Z.
    const side = at('ball', { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 });
    expect(side.x).toBeCloseTo(1);
    expect(side.y).toBeCloseTo(0.5);
    expect(side.z).toBeCloseTo(1.5);
  });

  it('leaves a ball alone when the learner’s own stand-in called Ball gets a model, and back', () => {
    const { transform } = objectOf(exampleProduction());
    const own: StandIn = { standIn: 'Ball' };
    const ball: StandIn = { standIn: 'Ball', shape: 'ball' };
    const one = withThing('Prop', own, transform);
    const both = addObject(
      one,
      s1,
      { name: 'Ball', class: 'Prop', model: ball, transform },
      'Add ball',
    );
    if (!both.ok) throw new Error(both.refusal.code);
    const base = both.step.production;
    const frame = base.frames.find((f) => f.scene === s1)!;
    const p: Production = {
      ...base,
      storyboard: {
        ...base.storyboard,
        cards: base.storyboard.cards.map((c) => (c.id === s1 ? { ...c, cast: [own, ball] } : c)),
      },
      frames: base.frames.map((f) =>
        f === frame
          ? {
              ...f,
              sketches: [own, ball].map((o, i) => ({ ...f.sketches[0]!, id: `ball${i}`, item: o })),
            }
          : f,
      ),
    };
    const seen = (q: Production) => [
      q.storyboard.cards.find((c) => c.id === s1)!.cast,
      q.frames.find((f) => f.id === frame.id)!.sketches.map((k) => k.item),
    ];
    const next = aProp.item.id;
    expect(seen(done(p, s1, 'thing', aProp).step.production)).toEqual([
      [next, ball],
      [next, ball],
    ]);
    expect(seen(done(p, s1, 'ball', aProp).step.production)).toEqual([
      [own, next],
      [own, next],
    ]);
  });

  it('leaves a billboard’s back colour behind, and the film still opens (format 1.21.0)', () => {
    const { transform } = objectOf(exampleProduction());
    const plain = withThing('Billboard', { standIn: 'Sign', shape: 'billboard' }, transform);
    const p = withSetup(plain, { paint: 'red', backPaint: 'black' }, 'thing');
    expect(openProduction(saveProduction(p)).status).toBe('ok');
    const next = done(p, s1, 'thing', aProp).step.production;
    expect(objectOf(next, s1, 'thing')).toMatchObject({ class: 'Prop', paint: 'red' });
    expect(objectOf(next, s1, 'thing')).not.toHaveProperty('backPaint');
    expect(openProduction(saveProduction(next)).status).toBe('ok');
    // Its pictures too, which were drawn on its board. They're left in no file.
    const picture: FilmPicture = {
      id: 'p1',
      file: 'p1.png',
      label: 'Picture',
      width: 4,
      height: 2,
      bytes: 9,
      licence: 'own-work',
      credit: 'Picture, made by our class',
    };
    const shown = withPicture(p, s1, 'thing', 'back', picture);
    if ('code' in shown) throw new Error(shown.code);
    const without = done(shown, s1, 'thing', aProp).step.production;
    expect(objectOf(without, s1, 'thing')).not.toHaveProperty('backPicture');
    expect(openProduction(saveProduction(without)).status).toBe('ok');
  });

  it('leaves a shape’s picture behind, and one undo brings it back (format 1.21.0)', () => {
    const { transform } = objectOf(exampleProduction());
    const box = withThing('Prop', { standIn: 'Crate', shape: 'box' }, transform);
    const shown = withPicture(
      box,
      s1,
      'thing',
      'front',
      {
        id: 'p1',
        file: 'p1.png',
        label: 'A picture',
        width: 4,
        height: 2,
        bytes: 9,
        licence: 'not-sure',
        credit: 'Picture, source not checked',
      },
      'net',
    );
    if ('code' in shown) throw new Error(shown.code);
    const lit = withSetup(shown, { pictureLight: 'scene' }, 'thing');
    const session = new ProductionSession(lit);
    session.step(done(lit, s1, 'thing', aProp).step, 'stage');
    const chair = session.production();
    expect(objectOf(chair, s1, 'thing')).not.toHaveProperty('frontPicture');
    expect(objectOf(chair, s1, 'thing')).not.toHaveProperty('pictureLayout');
    expect(objectOf(chair, s1, 'thing')).not.toHaveProperty('pictureLight');
    // It's in no file, and the film opens.
    expect(usedPictures(chair)).toEqual([]);
    expect(openProduction(saveProduction(chair)).status).toBe('ok');
    session.undo();
    expect(session.production().scenes).toEqual(lit.scenes);
    expect(usedPictures(session.production())).toHaveLength(1);
  });

  it('keeps the joints of its pose that the model has, and none of it in another class', () => {
    const turn = { x: 0, y: 1, z: 0, w: 0 };
    const p = withSetup(exampleProduction(), {
      joints: { [jointName('head')]: turn, [jointName('leftWing')]: turn },
    });
    const same = done(p);
    expect(objectOf(same.step.production).joints).toEqual({ head: turn });
    expect(same.losesPose).toEqual(['leftWing']);
    const other = done(withoutBlocks(p), s1, 'penguin', to(item('Biped')));
    expect(objectOf(other.step.production)).not.toHaveProperty('joints');
    expect(other.losesPose).toBe('all');
    expect(done(exampleProduction()).losesPose).toEqual([]);
  });

  it('puts joints back where the new model has them, and says so (spec 25)', () => {
    const up = { x: 0, y: 0.25, z: 0 };
    const turn = { x: 0, y: 1, z: 0, w: 0 };
    const p = withSetup(exampleProduction(), {
      joints: { [jointName('head')]: turn },
      jointPlaces: { [jointName('head')]: up },
    });
    const same = done(p);
    expect(same.losesPlaces).toBe(true);
    expect(same.losesPose).toEqual([]);
    expect(objectOf(same.step.production).joints).toEqual({ head: turn });
    expect(objectOf(same.step.production)).not.toHaveProperty('jointPlaces');
    expect(done(exampleProduction()).losesPlaces).toBe(false);
  });

  it('keeps whose axes the joints’ blocks go by, as the blocks stay (spec 25)', () => {
    const p = withSetup(exampleProduction(), { jointAxes: 'alice' });
    expect(objectOf(done(p).step.production).jointAxes).toBe('alice');
    expect(objectOf(done(exampleProduction()).step.production)).not.toHaveProperty('jointAxes');
  });

  it('names a block that moves a joint the new model hasn’t got, as one that turns it', () => {
    const p = exampleProduction();
    const move = (name: string) =>
      call(joint(it1(p), name), 'move', {
        direction: { id: id(), kind: 'enum', type: 'MoveDirection', value: 'left' },
        amount: amount(0.1),
      });
    const change = done(withBlocks(p, [move('head'), move('beak')]));
    expect(change.joints.map((j) => j.joint)).toEqual(['beak']);
  });

  it('changes the class in the code and the set-up together, in one step that undoes', () => {
    const p = withoutBlocks(exampleProduction());
    const change = done(p, s1, 'penguin', to(item('Biped')));
    expect(fieldOf(change.step.production).type).toEqual({ kind: 'story', name: 'Biped' });
    expect(objectOf(change.step.production).class).toBe('Biped');
    expect(checkProgram(change.step.production.program)).toEqual(checkProgram(p.program));
    const session = new ProductionSession(p);
    expect(session.step(change.step, 'blocks').ok).toBe(true);
    const after = session.production();
    session.undo();
    expect(session.production()).toEqual(p);
    session.redo();
    expect(session.production()).toEqual(after);
  });

  it('refuses a class its blocks don’t work on, and says which blocks', () => {
    const fold = call(it1(exampleProduction()), 'foldWings', {});
    const p = withBlocks(exampleProduction(), [fold]);
    expect(refusal(p, 'penguin', to(item('Biped')))).toEqual({
      code: 'blocksDontFit',
      uses: [fold.id],
    });
    // The same block on the same class is fine.
    expect(refusal(p, 'penguin', to(item('Flyer')))).toBeNull();
  });

  it('leaves the learner’s class alone in the same class, and leaves it for another', () => {
    const { p, cls } = taught();
    expect(fieldOf(done(p).step.production).type).toEqual({ kind: 'user', type: cls });
    expect(fieldOf(done(p, s1, 'penguin', to(item('Biped'))).step.production).type).toEqual({
      kind: 'story',
      name: 'Biped',
    });
  });

  it('takes the learner’s class for the new model when it had none of its own (S6)', () => {
    const { p, cls } = taught();
    const type = { kind: 'user', type: cls } as const;
    // The fox's place is taken by a second Flyer that was never taught.
    const plain = withSetup(withoutBlocks(p), { class: 'Flyer' }, 'fox');
    const flyer = withTypes(
      plain,
      plain.program.types.map((t) => ({
        ...t,
        fields: t.fields.map((f) =>
          f.name === 'fox' ? { ...f, type: { kind: 'story' as const, name: 'Flyer' as const } } : f,
        ),
      })),
    );
    const change = done(flyer, s1, 'fox', to(item('Flyer'), { type }));
    expect(fieldOf(change.step.production, s1, 'fox').type).toEqual(type);
    expect(change.step.edits.map((e) => e.kind)).toEqual(['retype']);
  });

  it('names the blocks that ask for a joint it hasn’t got, on it and in its own moves', () => {
    const q = exampleProduction();
    const [has, hasnt, off] = [point(q, 'head'), point(q, 'leftWing'), point(q, 'tail')];
    const { p, own } = taught(withBlocks(q, [has, hasnt, { ...off, enabled: false } as Statement]));
    const change = done(p);
    expect(change.joints.map((j) => j.joint)).toEqual(['leftWing', 'beak']);
    expect(change.joints[1]!.node).toBe(own);
    // A thing with no joints has none of them.
    const prop = done(p, s1, 'penguin', to(item('Flyer', { joints: 'prop-only' })));
    expect(prop.joints.map((j) => j.joint)).toEqual(['head', 'leftWing', 'beak']);
  });

  it('names the blocks that play a model’s own animation', () => {
    const q = exampleProduction();
    const play = call(it1(q), 'playAnimation', { clip: words('Wave') });
    expect(done(withBlocks(q, [play])).animations).toEqual([play.id]);
  });

  it('draws it again on the scene’s card and frames, and no other scene’s', () => {
    const p = exampleProduction();
    const change = done(p, s2);
    const next = change.step.production;
    const castOf = (s: string) => next.storyboard.cards.find((c) => c.id === s)!.cast;
    expect(castOf('s2')).toEqual(['test/Flyer/new', { standIn: 'fox' }]);
    expect(castOf('s3')).toEqual([penguin, { standIn: 'fox' }]);
    expect(next.frames.map((f) => f.sketches.map((k) => k.item))).toEqual([
      [penguin],
      ['test/Flyer/new', { standIn: 'fox' }],
      [penguin],
    ]);
    expect([change.frames, change.keepsDrawings]).toEqual([1, false]);
  });

  it('leaves the drawings while another object is still the old model', () => {
    const p = exampleProduction();
    const two = { ...withSetup(p, { model: penguin }, 'fox') };
    const change = done(two, s2);
    expect(change.step.production.frames).toBe(two.frames);
    expect(change.step.production.storyboard.cards[1]!.cast).toEqual([
      penguin,
      { standIn: 'fox' },
      'test/Flyer/new',
    ]);
    expect([change.frames, change.keepsDrawings]).toEqual([0, true]);
  });

  it('draws a thing with no poses as it is', () => {
    const p = exampleProduction();
    const posed = {
      ...p,
      frames: p.frames.map((f) => ({
        ...f,
        sketches: f.sketches.map((k) => ({ ...k, pose: 'walking' })),
      })),
    };
    const pose = (next: AnotherModel['item']) =>
      done(posed, s1, 'penguin', to(next)).step.production.frames[0]!.sketches[0]!.pose;
    expect(pose(item('Flyer'))).toBe('walking');
    expect(pose(item('Flyer', { joints: 'prop-only' }))).toBeNull();
    expect(pose(item('Flyer', { section: 'props' }))).toBeNull();
  });

  it('isn’t for lights, 3D text, backdrops or the model it has', () => {
    const p = exampleProduction();
    const no = { code: 'notThisModel' };
    const light = item('Light', {
      light: { kind: 'point', colour: '#ffffff', brightness: 1, reach: 5 },
    });
    expect(refusal(p, 'penguin', to(light))).toEqual(no);
    expect(refusal(p, 'penguin', to(item('Prop', { section: 'backdrops' })))).toEqual(no);
    expect(refusal(p, 'penguin', to({ ...item('Flyer'), id: penguin }))).toEqual(no);
    expect(refusal(withSetup(p, { class: 'Text' }), 'penguin', to(item('Flyer')))).toEqual(no);
    expect(refusal(p, 'nobody', to(item('Flyer')))).toEqual({ code: 'noSuchObject' });
    expect(refusal(p, 'penguin', to(item('Flyer')), sceneId('s9'))).toEqual({
      code: 'noSuchScene',
    });
  });

  it('opens again as it was saved', async () => {
    const p = done(withSetup(exampleProduction(), { paint: 'red' })).step.production;
    const opened = await openProduction(saveProduction(p));
    if (opened.status === 'broken') throw new Error('It didn’t open.');
    expect(objectOf(opened.production)).toEqual(objectOf(p));
  });
});

/** The film with nothing in its scripts, so any class fits. */
function withoutBlocks(p: Production): Production {
  return withTypes(
    p,
    p.program.types.map((t) => ({ ...t, methods: t.methods.map((m) => ({ ...m, body: [] })) })),
  );
}

/** The penguin as the learner's own class, with a move that asks for its beak. */
function taught(p: Production = withoutBlocks(exampleProduction())) {
  const cls = id();
  const beak = joint({ id: id(), kind: 'this' }, 'beak');
  const type: TypeDecl = {
    id: cls,
    kind: 'type',
    name: 'Penguin',
    extends: { kind: 'story', name: 'Flyer' },
    fields: [],
    listeners: [],
    methods: [
      {
        id: id(),
        kind: 'method',
        name: 'peck',
        returns: null,
        params: [],
        body: [
          call(beak, 'turn', {
            direction: { id: id(), kind: 'enum', type: 'TurnDirection', value: 'left' },
            amount: amount(0.1),
          }),
        ],
      },
    ],
  };
  const field = fieldOf(p).id;
  const types = p.program.types.map((t) => ({
    ...t,
    fields: t.fields.map((f) =>
      f.id === field ? { ...f, type: { kind: 'user' as const, type: cls } } : f,
    ),
  }));
  return { p: withTypes(p, [...types, type]), cls, own: beak.id };
}
