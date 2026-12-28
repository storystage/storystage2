import { describe, expect, it } from 'vitest';
import {
  aiChanges,
  indexProgram,
  markAll,
  nodeId,
  walk,
  type EditOperation,
} from '@storystage/ast';
import { IDENTITY, backstageId, objectId } from '@storystage/story-api';
import { exampleProduction } from './example.ts';
import { withMarkerFields } from './markers.ts';
import { addObject, objectUses, removeObject, setObject } from './objects.ts';
import { addScene, deleteScene, duplicateScene, moveScene, renameScene } from './scenes.ts';
import { ProductionSession, type CheckResult, type ProductionChange } from './session.ts';
import {
  checkReferences,
  frameId,
  sceneId,
  type FramePlan,
  type PlanStep,
  type Production,
} from './types.ts';

type Source = 'code' | 'stage' | 'storyboard' | 'prompter';

const s1 = sceneId('s1');
const fox1 = nodeId('scene1f'); // scene 1's fox field
const say1 = nodeId('scene1x'); // the text scene 1's penguin says

const setupOf = (p: Production, scene = s1) => p.scenes.find((s) => s.id === scene)!.setup;
const objectIds = (p: Production, scene = s1) => setupOf(p, scene).objects.map((o) => o.id);
const sayText = (p: Production) =>
  JSON.stringify(p.program).match(/"id":"scene1x","kind":"text","value":"([^"]*)"/)?.[1];

/** Moves scene 1's penguin on the stage: a change with no program edits. */
const movePenguin = (p: Production) => ({
  ...p,
  scenes: p.scenes.map((s) =>
    s.id === s1
      ? {
          ...s,
          setup: {
            ...s.setup,
            objects: s.setup.objects.map((o) =>
              o.id === 'penguin'
                ? { ...o, transform: { ...o.transform, position: { x: 9, y: 0, z: 0 } } }
                : o,
            ),
          },
        }
      : s,
  ),
});
const penguinX = (p: Production) =>
  setupOf(p).objects.find((o) => o.id === 'penguin')!.transform.position.x;

const setText = (value: string): EditOperation => ({
  kind: 'setArgument',
  label: `Say ${value}`,
  node: nodeId('scene1b'),
  slot: 'args',
  param: 'text',
  value: { id: say1, kind: 'text', value },
});

/** The same "random" numbers every run, so new node ids are the same every run. */
function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const session = () => new ProductionSession<Source>(exampleProduction());

describe('ProductionSession', () => {
  it('makes program edits one step each, undone and redone as EditSession does', () => {
    const s = session();
    expect(s.apply([setText('Hello')], 'Say Hello', 'code')).toEqual({ ok: true });
    expect(sayText(s.production())).toBe('Hello');
    s.undo();
    expect(sayText(s.production())).toBe('Oh no, the ice is moving!');
    expect(s.redoLabel()).toBe('Say Hello');
    s.redo();
    expect(sayText(s.production())).toBe('Hello');
    expect(s.history()).toEqual([{ label: 'Say Hello', source: 'code', done: true }]);
  });

  it('undoes a change on the stage, which has no program edits', () => {
    const s = session();
    s.change('Move penguin', 'stage', movePenguin);
    expect(penguinX(s.production())).toBe(9);
    const program = s.program();
    s.undo();
    expect(penguinX(s.production())).toBe(-1);
    expect(s.program()).toBe(program);
    s.redo();
    expect(penguinX(s.production())).toBe(9);
  });

  it('undoes adding a scene as one step: its type, set-up, card and place together', () => {
    const s = session();
    const before = s.production();
    const added = addScene(before, { heading: 'River, dawn', label: 'Add scene 4' }, seeded());
    if (!added.ok) throw new Error('not added');
    s.step(added.step, 'storyboard');
    expect(s.production().scenes).toHaveLength(4);
    expect(s.program().types).toHaveLength(4);
    expect(checkReferences(s.production())).toEqual([]);
    s.undo();
    expect(s.production().scenes).toEqual(before.scenes);
    expect(s.production().manifest).toEqual(before.manifest);
    expect(s.program()).toEqual(before.program);
    s.redo();
    expect(s.production().storyboard.cards.at(-1)!.heading).toBe('River, dawn');
    expect(checkReferences(s.production())).toEqual([]);
  });

  it('holds a deleted scene and a moved one as steps too', () => {
    const s = session();
    const deleted = deleteScene(s.production(), sceneId('s2'), 'Delete scene 2');
    if (!deleted.ok) throw new Error(JSON.stringify(deleted));
    s.step(deleted.step, 'storyboard');
    const moved = moveScene(s.production(), sceneId('s3'), 0, 'Move scene 3');
    if (!moved.ok) throw new Error('not moved');
    s.step(moved.step, 'storyboard');
    expect(s.production().manifest.runningOrder.map((r) => r.scene)).toEqual(['s3', 's1']);
    s.goTo(0);
    expect(s.production()).toEqual(exampleProduction());
  });

  it('groups program edits, scene steps and stage changes into one step', () => {
    const s = session();
    s.begin('Build it', 'prompter');
    s.apply([setText('Hello')], 'Say Hello', 'prompter');
    s.change('Move penguin', 'prompter', movePenguin);
    const added = addScene(s.production(), { heading: 'Sea', label: 'Add scene' }, seeded());
    if (!added.ok) throw new Error('not added');
    s.step(added.step, 'prompter');
    s.commit();
    expect(s.history()).toEqual([{ label: 'Build it', source: 'prompter', done: true }]);
    s.undo();
    expect(s.production()).toEqual(exampleProduction());
    s.redo();
    expect(sayText(s.production())).toBe('Hello');
    expect(penguinX(s.production())).toBe(9);
    expect(s.production().scenes).toHaveLength(4);
  });

  it('names an open step for its latest change, so a slider’s run of keys reads as where it ended', () => {
    // 07-ux 7.7 (S5): a run of key presses on one slider is one step, "Set Music to 60%".
    const s = session();
    s.begin('Set Music to 75%', 'storyboard');
    s.change('Set Music to 75%', 'storyboard', movePenguin);
    s.relabel('Set Music to 60%');
    s.commit();
    expect(s.history()).toEqual([{ label: 'Set Music to 60%', source: 'storyboard', done: true }]);
    expect(s.undoLabel()).toBe('Set Music to 60%');
    expect(() => s.relabel('Nothing open')).toThrow();
  });

  it('takes a cancelled group back, and leaves no step', () => {
    const s = session();
    s.begin('Build it', 'prompter');
    s.apply([setText('Hello')], 'Say Hello', 'prompter');
    s.change('Move penguin', 'prompter', movePenguin);
    s.cancel();
    expect(s.production()).toEqual(exampleProduction());
    expect(s.history()).toEqual([]);
  });

  it('renames a scene object in its set-up when its field is renamed in code (spec 03, 2.1)', () => {
    const s = session();
    s.change('Fox carries penguin', 'stage', (p) => ({
      ...p,
      scenes: p.scenes.map((sc) =>
        sc.id === s1
          ? {
              ...sc,
              setup: {
                ...sc.setup,
                objects: sc.setup.objects.map((o) =>
                  o.id === 'penguin' ? { ...o, vehicle: objectId('fox') } : o,
                ),
              },
            }
          : sc,
      ),
    }));
    const rename: EditOperation = {
      kind: 'rename',
      label: 'Rename fox',
      node: fox1,
      name: 'rusty',
    };
    expect(s.apply([rename], 'Rename fox', 'code')).toEqual({ ok: true });
    expect(objectIds(s.production())).toEqual(['penguin', 'rusty']);
    expect(setupOf(s.production()).objects[0]!.vehicle).toBe('rusty');
    // The other scenes' foxes are their own fields, so they keep their names.
    expect(objectIds(s.production(), sceneId('s2'))).toEqual(['penguin', 'fox']);
    expect(checkReferences(s.production())).toEqual([]);
    s.undo();
    expect(objectIds(s.production())).toEqual(['penguin', 'fox']);
    expect(setupOf(s.production()).objects[0]!.vehicle).toBe('fox');
  });

  it('takes an object out of its set-up when its field is removed in code', () => {
    const s = session();
    const remove: EditOperation = { kind: 'remove', label: 'Remove fox', node: fox1 };
    expect(s.apply([remove], 'Remove fox', 'code')).toEqual({ ok: true });
    expect(objectIds(s.production())).toEqual(['penguin']);
    expect(checkReferences(s.production())).toEqual([]);
    s.undo();
    expect(s.production()).toEqual(exampleProduction());
  });

  it('renames or takes away a marker with its field, in one step (format 1.20.0)', () => {
    const p = exampleProduction();
    const scenes = p.scenes.map((sc) =>
      sc.id === s1
        ? { ...sc, setup: { ...sc.setup, markers: [{ id: 'marker1', transform: IDENTITY }] } }
        : sc,
    );
    const start = { ...p, ...withMarkerFields(p.program, scenes) };
    const field = start.program.types.flatMap((t) => t.fields).find((f) => f.name === 'marker1')!;
    const s = new ProductionSession<Source>(start);
    const markers = () => setupOf(s.production()).markers.map((m) => m.id);
    const rename: EditOperation = {
      kind: 'rename',
      label: 'Rename marker1',
      node: field.id,
      name: 'landing',
    };
    expect(s.apply([rename], 'Rename marker1', 'code')).toEqual({ ok: true });
    expect(markers()).toEqual(['landing']);
    expect(checkReferences(s.production())).toEqual([]);
    const remove: EditOperation = { kind: 'remove', label: 'Remove landing', node: field.id };
    expect(s.apply([remove], 'Remove landing', 'code')).toEqual({ ok: true });
    expect(markers()).toEqual([]);
    expect(checkReferences(s.production())).toEqual([]);
    s.undo();
    expect(markers()).toEqual(['landing']);
    s.undo();
    expect(s.production()).toEqual(start);
  });

  it("refuses removing a scene's script method, in plain words", () => {
    const s = session();
    const result = s.apply(
      [{ kind: 'remove', label: 'Remove method', node: nodeId('scene1m') }],
      'Remove method',
      'code',
    );
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/first method/) });
    expect(s.history()).toEqual([]);
  });

  it('refuses every change to a read-only production', () => {
    const s = new ProductionSession<Source>(exampleProduction(), {
      readOnly: 'This was made with a newer StoryStage, so it opens read-only.',
    });
    expect(s.apply([setText('x')], 'x', 'code')).toMatchObject({ ok: false });
    expect(s.change('x', 'stage', movePenguin)).toMatchObject({ ok: false });
    expect(s.production()).toEqual(exampleProduction());
  });

  it('tells listeners what changed and where it came from, and loads afresh', () => {
    const s = session();
    const seen: ProductionChange<Source>['source'][] = [];
    s.subscribe((c) => seen.push(c.source));
    s.change('Move penguin', 'stage', movePenguin);
    s.undo();
    s.redo();
    s.load(exampleProduction());
    expect(seen).toEqual(['stage', 'undo', 'redo', 'load']);
    expect(s.history()).toEqual([]);
    expect(s.undoLabel()).toBeNull();
  });
});

describe('renameScene', () => {
  it("changes the card's heading only", () => {
    const p = exampleProduction();
    const r = renameScene(p, s1, 'Ice shelf, dawn', 'Rename scene 1');
    expect(r.ok && r.step.production.storyboard.cards[0]!.heading).toBe('Ice shelf, dawn');
    expect(r.ok && r.step.edits).toEqual([]);
    expect(renameScene(p, sceneId('s9'), 'x', 'x')).toMatchObject({ ok: false });
  });
});

describe('duplicateScene', () => {
  const p = exampleProduction();
  const result = duplicateScene(
    p,
    s1,
    { heading: 'Ice shelf, again', label: 'Duplicate scene 1' },
    seeded(),
  );
  if (!result.ok) throw new Error(JSON.stringify(result));
  const d = result.step.production;
  const copyId = sceneId('s4');

  it('copies the type, set-up and card, placed straight after the original', () => {
    expect(d.manifest.runningOrder.map((r) => r.scene)).toEqual(['s1', 's4', 's2', 's3']);
    expect(d.manifest.runningOrder[1]!.transition).toEqual(p.manifest.runningOrder[0]!.transition);
    expect(d.program.types.map((t) => t.name)).toEqual(['Scene1', 'Scene2', 'Scene3', 'Scene4']);
    expect(setupOf(d, copyId)).toEqual(setupOf(p));
    expect(d.storyboard.cards.at(-1)).toMatchObject({ id: 's4', heading: 'Ice shelf, again' });
    expect(checkReferences(d)).toEqual([]);
  });

  it('gives the copy new ids everywhere, with links and pins following the copies', () => {
    const copy = d.program.types.at(-1)!;
    const original = p.program.types[0]!;
    expect(copy.id).not.toBe(original.id);
    expect(copy.methods[0]!.id).not.toBe(original.methods[0]!.id);
    const frames = d.frames.filter((f) => f.scene === copyId);
    expect(frames.map((f) => f.id)).toEqual(['f4']);
    expect(frames[0]!.links).toEqual([copy.methods[0]!.body[0]!.id]);
    const lines = d.script.filter((l) => l.scene === copyId);
    expect(lines.map((l) => l.id)).toEqual(['l5', 'l6']);
    expect(lines.map((l) => l.pinnedFrame)).toEqual(['f4', null]);
  });

  it('is one undo step in the session, and leaves the original alone', () => {
    const s = session();
    s.step(result.step, 'storyboard');
    expect(s.production().scenes).toHaveLength(4);
    s.undo();
    expect(s.production()).toEqual(exampleProduction());
    expect(duplicateScene(p, sceneId('s9'), { heading: 'x', label: 'x' })).toMatchObject({
      ok: false,
      refusal: { code: 'noSuchScene' },
    });
  });
});

describe('ProductionSession.annotate (spec 08 section 9.6)', () => {
  const f1 = frameId('f1');
  const result = (basis: string): CheckResult => ({
    basis,
    items: [{ id: 'length', kind: 'length', outcome: 'flag', words: 'This frame lasts 6 seconds' }],
  });
  const checkOf = (s: ProductionSession<Source>) =>
    s.production().frames.find((f) => f.id === f1)!.check;
  const keepLength = (p: Production) => ({
    ...p,
    frames: p.frames.map((f) =>
      f.id === f1 && f.check ? { ...f, check: { ...f.check, kept: ['length'] } } : f,
    ),
  });

  it('saves a result on its frame with no undo step, and tells listeners it was a check', () => {
    const s = session();
    const seen: string[] = [];
    s.subscribe((c) => seen.push(c.source));
    expect(s.annotate(new Map([[f1, result('b1')]]))).toEqual({ ok: true });
    expect(checkOf(s)).toEqual({ ...result('b1'), kept: [] });
    expect(s.history()).toEqual([]);
    expect(seen).toEqual(['check']);
  });

  it('keeps the latest result through undo and redo', () => {
    const s = session();
    s.change('Move penguin', 'stage', movePenguin);
    s.annotate(new Map([[f1, result('b2')]]));
    s.undo();
    expect(penguinX(s.production())).not.toBe(9);
    expect(checkOf(s)?.basis).toBe('b2');
    s.redo();
    expect(penguinX(s.production())).toBe(9);
    expect(checkOf(s)?.basis).toBe('b2');
  });

  it("leaves the flags kept to the history: keeping one is the learner's own step", () => {
    const s = session();
    s.annotate(new Map([[f1, result('b1')]]));
    s.change('Keep a flag', 'storyboard', keepLength);
    expect(checkOf(s)?.kept).toEqual(['length']);
    // A new run keeps what was kept.
    s.annotate(new Map([[f1, result('b3')]]));
    expect(checkOf(s)).toEqual({ ...result('b3'), kept: ['length'] });
    s.undo();
    expect(checkOf(s)).toEqual({ ...result('b3'), kept: [] });
    s.redo();
    expect(checkOf(s)?.kept).toEqual(['length']);
  });

  it('removes a result with null, skips frames that are gone, and forgets them all on load', () => {
    const s = session();
    s.annotate(
      new Map([
        [f1, result('b1')],
        [frameId('nowhere'), result('b1')],
      ]),
    );
    expect(s.production().frames.some((f) => f.id === 'nowhere')).toBe(false);
    s.annotate(new Map([[f1, null]]));
    expect(checkOf(s)).toBeUndefined();
    s.annotate(new Map([[f1, result('b1')]]));
    s.load(exampleProduction());
    expect(checkOf(s)).toBeUndefined();
    s.change('Move penguin', 'stage', movePenguin);
    s.undo();
    expect(checkOf(s)).toBeUndefined();
  });

  it('is refused for a read-only production', () => {
    const s = new ProductionSession<Source>(exampleProduction(), { readOnly: 'Read-only.' });
    expect(s.annotate(new Map([[f1, result('b1')]]))).toEqual({ ok: false, reason: 'Read-only.' });
    expect(checkOf(s)).toBeUndefined();
  });
});

// Format 1.7.0, spec 04 section 6.6; the owner's choice of 20 Nov 2026 (S5, S7).
describe('ProductionSession.keepPlans: Plan only’s plan, outside undo', () => {
  const f1 = frameId('f1');
  const step: PlanStep = {
    words: 'The penguin waves',
    kind: 'do',
    actor: 'penguin',
    action: 'wave',
    target: '',
    details: [],
    line: '',
    sketch: '',
    together: false,
    repeat: 1,
    holds: 0,
    why: 'To say hello.',
  };
  const plan = (done: number[]): FramePlan => ({
    agreedAt: '2026-11-20T10:00:00.000Z',
    shown: [step, step],
    agreed: [step, step],
    done,
  });
  const planOf = (s: ProductionSession<Source>) =>
    s.production().frames.find((f) => f.id === f1)!.plan;

  it('keeps a plan with no undo step, so Undo takes back the learner’s block, not the keep', () => {
    const s = session();
    s.change('Move penguin', 'stage', movePenguin);
    expect(s.keepPlans(new Map([[f1, plan([1])]]))).toEqual({ ok: true });
    expect(s.history().map((h) => h.label)).toEqual(['Move penguin']);
    s.undo();
    expect(penguinX(s.production())).not.toBe(9);
    expect(planOf(s)?.done).toEqual([1]);
    s.redo();
    expect(planOf(s)?.done).toEqual([1]);
  });

  it('follows the code: a later keep with fewer ticks replaces it, even none', () => {
    const s = session();
    s.keepPlans(new Map([[f1, plan([1, 2])]]));
    s.keepPlans(new Map([[f1, plan([])]]));
    expect(planOf(s)?.done).toEqual([]);
    s.keepPlans(new Map([[f1, null]]));
    expect(planOf(s)).toBeUndefined();
  });

  it('gives way to a learner’s own step that changes the plan, which undo can take back', () => {
    const s = session();
    s.keepPlans(new Map([[f1, plan([1])]]));
    // A plan the Prompter built, in another mode: no ticks.
    const built: FramePlan = {
      agreedAt: '2026-11-20T11:00:00.000Z',
      shown: [step],
      agreed: [step],
    };
    s.change('Build these steps', 'prompter', (p) => ({
      ...p,
      frames: p.frames.map((f) => (f.id === f1 ? { ...f, plan: built } : f)),
    }));
    expect(planOf(s)).toEqual(built);
    s.undo();
    expect(planOf(s)?.done).toEqual([1]);
    s.redo();
    expect(planOf(s)).toEqual(built);
  });

  it('skips frames that are gone, forgets its plans on load, and is refused read-only', () => {
    const s = session();
    s.keepPlans(new Map([[frameId('nowhere'), plan([1])]]));
    expect(s.production().frames.some((f) => f.id === 'nowhere')).toBe(false);
    s.keepPlans(new Map([[f1, plan([1])]]));
    s.load(exampleProduction());
    expect(planOf(s)).toBeUndefined();
    const r = new ProductionSession<Source>(exampleProduction(), { readOnly: 'Read-only.' });
    expect(r.keepPlans(new Map([[f1, plan([1])]]))).toEqual({ ok: false, reason: 'Read-only.' });
  });

  // S7's review: saved, it would be dropped when the file next opened, with nobody told.
  it('refuses the whole call, keeping none, if any plan is one the format wouldn’t keep', () => {
    const s = session();
    const seen: string[] = [];
    s.subscribe((c) => seen.push(c.label));
    const f2 = s.production().frames[1]!.id;
    const result = s.keepPlans(
      new Map([
        [f1, plan([1])],
        [f2, plan([3])],
      ]),
    );
    expect(result).toEqual({ ok: false, reason: `Not a plan the format keeps, for frame ${f2}.` });
    expect(planOf(s)).toBeUndefined();
    expect(seen).toEqual([]);
    s.keepPlans(new Map([[f1, plan([1])]]));
    expect(seen).toEqual(['Keep the plan']);
  });

  // S5's review: a panel that works the ticks out on every change mustn't loop.
  it('tells no listener when the plan kept is the one its frame has, written afresh', () => {
    const s = session();
    const seen: string[] = [];
    s.subscribe((c) => seen.push(c.label));
    s.keepPlans(new Map([[f1, plan([1])]]));
    const kept = planOf(s);
    s.keepPlans(new Map([[f1, plan([1])]]));
    expect(seen).toEqual(['Keep the plan']);
    expect(planOf(s)).toBe(kept);
    s.keepPlans(new Map([[f1, plan([1, 2])]]));
    expect(seen).toEqual(['Keep the plan', 'Keep the plan']);
  });
});

describe('made with AI (spec 01, section 4.7)', () => {
  const marked = (): Production => {
    const p = exampleProduction();
    return { ...p, program: markAll(p.program, new Set(p.scenes.map((x) => x.method))) };
  };
  /** Each mark in the program, by its node. */
  const marks = (p: Production) => {
    const found = new Map<string, string>();
    for (const type of p.program.types)
      walk(type, (node) => {
        if ('ai' in node && node.ai) found.set(node.id, node.ai);
      });
    return found;
  };

  it('says a block was changed in the step that changed it, and undo and redo follow', () => {
    const start = marked();
    const s = new ProductionSession<Source>(start);
    const heard: ProductionChange<Source>[] = [];
    s.subscribe((change) => heard.push(change));
    s.apply([setText('Hello')], 'Say Hello', 'code');
    const after = s.production();
    expect(marks(after)).toEqual(new Map([...marks(start), ['scene1b', 'changed']]));
    expect(s.history()).toHaveLength(1);
    // Everyone who follows the program hears of the mark with the change, last.
    expect(heard[0]!.edits.map((e) => e.kind)).toEqual(['setArgument', 'setAi']);
    s.undo();
    expect(JSON.stringify(s.program())).toBe(JSON.stringify(start.program));
    s.redo();
    expect(JSON.stringify(s.program())).toBe(JSON.stringify(after.program));
  });

  it('changes no mark in a refused step, or in a film AI had no part in', () => {
    const start = marked();
    const refusing = new ProductionSession<Source>(start);
    const gone: EditOperation = { kind: 'remove', label: 'Remove', node: nodeId('nobody') };
    expect(refusing.apply([setText('Hello'), gone], 'Two', 'code').ok).toBe(false);
    expect(refusing.production()).toBe(start);
    const plain = session();
    plain.apply([setText('Hello')], 'Say Hello', 'code');
    expect(marks(plain.production()).size).toBe(0);
  });

  it('needs nothing from the steps on scenes and objects, which change no block', () => {
    const start = marked();
    const added = addObject(
      start,
      s1,
      { name: 'crate', class: 'Prop', model: backstageId('kenney/crate'), transform: IDENTITY },
      'Add crate',
      seeded(),
    );
    if (!added.ok) throw new Error(added.refusal.code);
    const withCrate = added.step.production;
    expect(objectUses(withCrate, s1, 'crate')).toEqual([]);
    const copy = { heading: 'INT. COPY - DAY', label: 'Copy' };
    const steps = {
      addObject: [start, added],
      removeObject: [withCrate, removeObject(withCrate, s1, 'crate', 'Remove')],
      setObject: [start, setObject(start, s1, 'penguin', { opacity: 0.5 }, 'Fade')],
      addScene: [start, addScene(start, { heading: 'EXT. HILL - DAY', label: 'Add' }, seeded())],
      moveScene: [start, moveScene(start, s1, 1, 'Move')],
      renameScene: [start, renameScene(start, s1, 'INT. CAVE - DAY', 'Rename')],
      duplicateScene: [start, duplicateScene(start, s1, copy, seeded())],
      deleteScene: [start, deleteScene(start, s1, 'Delete')],
    } as const;
    for (const [name, [from, r]] of Object.entries(steps)) {
      if (!r.ok) throw new Error(`${name}: ${r.refusal.code}`);
      const { production, edits } = r.step;
      expect(aiChanges(from.program, production.program, edits), name).toEqual([]);
      const was = marks(from);
      for (const [id, mark] of marks(production))
        if (was.has(id)) expect(mark, name).toBe(was.get(id));
    }
  });

  it('gives a copied scene the marks of the scene it copies, and takes away only a removed one’s', () => {
    const start = marked();
    const before = marks(start);
    const copied = duplicateScene(
      start,
      s1,
      { heading: 'INT. COPY - DAY', label: 'Copy' },
      seeded(),
    );
    if (!copied.ok) throw new Error(copied.refusal.code);
    const { program } = copied.step.production;
    let pairs = 0;
    for (const { node } of indexProgram(program).values()) {
      if (!node.copiedFrom) continue;
      const from = before.get(node.copiedFrom);
      expect(marks(copied.step.production).get(node.id)).toBe(from);
      if (from) pairs++;
    }
    expect(pairs).toBeGreaterThan(0);

    const removed = deleteScene(start, s1, 'Delete');
    if (!removed.ok) throw new Error(removed.refusal.code);
    for (const [id, mark] of marks(removed.step.production)) expect(mark, id).toBe(before.get(id));
  });
});
