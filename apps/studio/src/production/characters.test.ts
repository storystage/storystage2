import { applyAll, nodeId, serializeProgram, type TypeDecl } from '@storystage/ast';
import { addObject, exampleProduction, type Production } from '@storystage/production';
import { IDENTITY, backstageId } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import {
  characterOf,
  characterOfClass,
  classMethods,
  classWords,
  modelFields,
  modelOf,
  modelOfClass,
  sceneType,
} from './characters.ts';
import { nameProblem, newCharacterMethod, newMethodWithInputs } from './newMethodEdits.ts';

// A character's own moves (decision 0074, workplan 7.14): the example's three scenes each have a
// penguin (a Backstage model) and a fox (a stand-in).

const PENGUIN = backstageId('example/Flyer/penguin');
const named = (id: string) => (id === PENGUIN ? 'Emperor penguin' : null);
const p = exampleProduction();
const [s1, s2, s3] = p.scenes.map((s) => s.id) as [
  (typeof p.scenes)[0]['id'],
  (typeof p.scenes)[0]['id'],
  (typeof p.scenes)[0]['id'],
];
const fieldNamed = (q: Production, scene: typeof s1, name: string) =>
  sceneType(q, scene)!.fields.find((f) => f.name === name)!;

/** `p` with the edits made, as the studio's session makes them. */
const after = (edits: Parameters<typeof applyAll>[1]): Production => ({
  ...p,
  program: applyAll(p.program, edits).program,
});

describe('a character in the Code editor (0074)', () => {
  it('finds every object of a model, in every scene, and a stand-in’s by its label', () => {
    expect(modelFields(p, PENGUIN)).toEqual(
      [s1, s2, s3].map((s) => fieldNamed(p, s, 'penguin').id),
    );
    const penguin = characterOf(p, s1, fieldNamed(p, s1, 'penguin').id, named)!;
    expect(penguin.model).toEqual({ name: 'Emperor penguin', storyClass: 'Flyer' });
    expect(penguin.type).toBeNull();
    // The fox is a stand-in: a model by its label, as an Alice world's characters come in.
    expect(characterOf(p, s1, fieldNamed(p, s1, 'fox').id, named)).toEqual({
      model: { name: 'fox', storyClass: 'Quadruped' },
      fields: [s1, s2, s3].map((s) => fieldNamed(p, s, 'fox').id),
      type: null,
    });
    // A model this device hasn't got is named from its id.
    expect(characterOf(p, s1, fieldNamed(p, s1, 'penguin').id, () => null)!.model.name).toBe(
      'penguin',
    );
  });

  it('names 3D text’s class Text, not after its words, and the film still checks', () => {
    const model = { standIn: 'Find the treasure before dark', shape: 'text' } as const;
    const added = addObject(
      p,
      s1,
      { model, class: 'Text', name: 'text', transform: IDENTITY },
      'Add',
    );
    if (!added.ok) throw new Error(added.refusal.code);
    const q = added.step.production;
    const text = characterOf(q, s1, fieldNamed(q, s1, 'text').id, named)!;
    expect(text.model).toEqual({ name: 'text', storyClass: 'Text' });
    const made = newCharacterMethod(q.program, text.model, text.fields, 'grow', null, [], 'Add')!;
    const program = applyAll(q.program, made.edits).program;
    expect(program.types.at(-1)!.name).toBe('Text');
    expect(checkProgram(program)).toEqual(checkProgram(p.program));
  });

  it('names a packed model this device hasn’t checked as the film does', () => {
    const item = { id: PENGUIN, class: 'Flyer', displayName: 'Waddles' };
    const packed = {
      ...p,
      manifest: { ...p.manifest, models: [{ folder: 'waddles', item }] },
    } as unknown as Production;
    const id = fieldNamed(p, s1, 'penguin').id;
    expect(characterOf(packed, s1, id, () => null)!.model.name).toBe('Waddles');
    // Backstage's own name still comes first.
    expect(characterOf(packed, s1, id, named)!.model.name).toBe('Emperor penguin');
  });

  it('makes the class, the move and its inputs as one undo step, for every scene', () => {
    const penguin = characterOf(p, s1, fieldNamed(p, s1, 'penguin').id, named)!;
    const label = 'Add move waddle for Emperor penguin with steps';
    const made = newCharacterMethod(
      p.program,
      penguin.model,
      penguin.fields,
      'waddle',
      null,
      [{ name: 'steps', type: 'WholeNumber' }],
      label,
    )!;
    expect(made.edits.every((e) => e.label === label)).toBe(true);
    const q = after(made.edits);
    expect(checkProgram(q.program)).toEqual([]);
    const cls = q.program.types.find((t) => t.id === made.type)!;
    expect(cls).toMatchObject({ name: 'EmperorPenguin', extends: { name: 'Flyer' } });
    expect(cls.methods.map((m) => [m.name, m.params.map((x) => x.name)])).toEqual([
      ['waddle', ['steps']],
    ]);
    // Every scene's penguin is of it, and has its move as a tab, named for whose it is.
    for (const s of [s1, s2, s3]) {
      expect(fieldNamed(q, s, 'penguin').type).toEqual({ kind: 'user', type: made.type });
      expect(classMethods(q, s).map((c) => c.method.id)).toEqual([made.id]);
    }
    expect(classWords(cls)).toBe('emperor penguin');
    // Undone, the program is as it was.
    const undone = applyAll(q.program, [...applyAll(p.program, made.edits).inverses].reverse());
    expect(serializeProgram(undone.program)).toBe(serializeProgram(p.program));

    // A second move joins the same class; inside it, the character is found from its objects.
    const again = characterOfClass(q, cls, named);
    expect(again).toMatchObject({ type: made.type, model: { name: 'Emperor penguin' } });
    const hop = newCharacterMethod(q.program, again.model, again.fields, 'hop', 'Number', [], '')!;
    expect(hop.type).toBe(made.type);
    expect(hop.edits.map((e) => e.kind)).toEqual(['declare']);
  });

  it('finds the class its objects are of after the model’s name changes (S6, #624)', () => {
    const penguin = characterOf(p, s1, fieldNamed(p, s1, 'penguin').id, () => null)!;
    const made = newCharacterMethod(
      p.program,
      penguin.model,
      penguin.fields,
      'waddle',
      null,
      [],
      '',
    )!;
    const q = after(made.edits);
    // Made as "penguin", from its id; this device now has the model, as "Emperor penguin".
    const now = characterOf(q, s2, fieldNamed(q, s2, 'penguin').id, named)!;
    expect(now.type).toBe(made.type);
    const hop = newCharacterMethod(q.program, now.model, now.fields, 'hop', null, [], '')!;
    expect(hop.type).toBe(made.type);
    expect(hop.edits.map((e) => e.kind)).toEqual(['declare']);
  });

  it('keeps each object’s own class when two of one model are of two classes (S6, #1654)', () => {
    // Choose another model can do this: a taught penguin takes the model of a taught fox.
    const own = (id: string, name: string): TypeDecl => ({
      id: nodeId(id),
      kind: 'type',
      name,
      extends: { kind: 'story', name: 'Flyer' },
      fields: [],
      methods: [],
      listeners: [],
    });
    const [first, second] = [own('ownfirst', 'First'), own('ownsecond', 'Second')];
    const scene = sceneType(p, s1)!;
    const at = (name: string) => fieldNamed(p, s1, name).id;
    const q: Production = {
      ...p,
      scenes: p.scenes.map((s) => ({
        ...s,
        setup: {
          ...s.setup,
          objects: s.setup.objects.map((o) => ({ ...o, model: PENGUIN, class: 'Flyer' as const })),
        },
      })),
      program: {
        ...p.program,
        types: [
          ...p.program.types.map((t) =>
            t.id !== scene.id
              ? t
              : {
                  ...t,
                  fields: t.fields.map((f) => {
                    const cls = { penguin: first, fox: second }[f.name];
                    return cls ? { ...f, type: { kind: 'user' as const, type: cls.id } } : f;
                  }),
                },
          ),
          first,
          second,
        ],
      },
    };
    for (const [name, cls] of [
      ['penguin', first],
      ['fox', second],
    ] as const) {
      const picked = characterOf(q, s1, at(name), named)!;
      expect(picked.type).toBe(cls.id);
      // A new move goes in the class of the object it's for, and in the one that's open.
      for (const c of [picked, characterOfClass(q, cls, named)]) {
        expect(new Set(c.fields)).toEqual(new Set(modelFields(q, PENGUIN)));
        const made = newCharacterMethod(q.program, c.model, c.fields, 'hop', null, [], '')!;
        expect(made.type).toBe(cls.id);
      }
    }
  });

  it('names a class with no objects left after itself', () => {
    const penguin = characterOf(p, s1, fieldNamed(p, s1, 'penguin').id, named)!;
    const made = newCharacterMethod(p.program, penguin.model, [], 'waddle', null, [], '')!;
    const q = after(made.edits);
    const cls = q.program.types.find((t) => t.id === made.type)!;
    expect(characterOfClass(q, cls, named)).toEqual({
      model: { name: 'emperor penguin', storyClass: 'Flyer' },
      fields: [],
      type: made.type,
    });
    // The scene's own methods aren't a character's.
    const own = newMethodWithInputs(p.program, sceneType(p, s1)!.id, 'w', null, [], '')!;
    expect(classMethods(after(own.edits), s1)).toEqual([]);
  });
});

describe('classes that extend another of the learner’s, as an Alice world has them (spec 19)', () => {
  /** The penguin's class extends "Bird", which has the only move, "flap". */
  const flock = () => {
    const penguin = characterOf(p, s1, fieldNamed(p, s1, 'penguin').id, named)!;
    const made = newCharacterMethod(
      p.program,
      penguin.model,
      penguin.fields,
      'flap',
      null,
      [],
      '',
    )!;
    const q = after(made.edits);
    const cls = q.program.types.find((t) => t.id === made.type)!;
    const bird = { ...cls, id: nodeId('bird'), name: 'Bird' };
    const own = { ...cls, extends: { kind: 'user' as const, type: bird.id }, methods: [] };
    const film: Production = {
      ...q,
      program: {
        ...q.program,
        types: [...q.program.types.filter((t) => t.id !== cls.id), bird, own],
      },
    };
    return { film, bird, own };
  };

  it('gives the moves a character has from the class it extends, under that class’s name', () => {
    const { film, bird } = flock();
    expect(classMethods(film, s1).map((c) => [c.method.name, c.type.id])).toEqual([
      ['flap', bird.id],
    ]);
  });

  it('gives them once when two characters share that class, and stops at a class that extends itself', () => {
    const { film, bird, own } = flock();
    const fox = fieldNamed(film, s1, 'fox').id;
    const types = film.program.types.map((t) => ({
      ...t,
      fields: t.fields.map((f) =>
        f.id === fox ? { ...f, type: { kind: 'user' as const, type: bird.id } } : f,
      ),
    }));
    const withTypes = (all: typeof types): Production => ({
      ...film,
      program: { ...film.program, types: all },
    });
    expect(classMethods(withTypes(types), s1).map((c) => c.method.name)).toEqual(['flap']);
    // A damaged program: each extends the other.
    const loop = types.map((t) =>
      t.id === bird.id ? { ...t, extends: { kind: 'user' as const, type: own.id } } : t,
    );
    expect(classMethods(withTypes(loop), s1).map((c) => c.method.name)).toEqual(['flap']);
  });

  it('keeps a new move from taking the name of one the character has already', () => {
    const { film, own } = flock();
    expect(nameProblem(film.program, own.id, 'flap')).toBe('taken');
    expect(nameProblem(film.program, own.id, 'glide')).toBeNull();
  });

  it('knows the Story API class of one with no object of its own, for a new move in it', () => {
    const { film, bird, own } = flock();
    expect(characterOfClass(film, bird, named)).toEqual({
      model: { name: 'bird', storyClass: 'Flyer' },
      fields: [],
      type: bird.id,
    });
    const none = { ...own, id: nodeId('none') };
    expect(characterOfClass(film, none, named).model.storyClass).toBe('Flyer');
  });
});

describe('an object’s model, for its picture in Blocks for (spec 14 3a.1)', () => {
  it('is the Backstage model the object is, and none for a stand-in', () => {
    expect(modelOf(p, s2, fieldNamed(p, s2, 'penguin').id)).toBe(PENGUIN);
    expect(modelOf(p, s2, fieldNamed(p, s2, 'fox').id)).toBeNull();
  });

  it('is a class’s model, from an object of it in any scene', () => {
    const penguin = characterOf(p, s1, fieldNamed(p, s1, 'penguin').id, named)!;
    const move = newCharacterMethod(
      p.program,
      penguin.model,
      penguin.fields,
      'waddle',
      null,
      [],
      '',
    )!;
    const q = after(move.edits);
    const cls = q.program.types.find((t) => t.id === move.type)!;
    expect(modelOfClass(q, cls)).toBe(PENGUIN);
    // A class no object is of has no model to show.
    expect(modelOfClass(q, { ...cls, id: 'nobody' as typeof cls.id })).toBeNull();
  });
});
