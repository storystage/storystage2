import { indexProgram, type NodeId } from '@storystage/ast';
import {
  ProductionSession,
  aimedAt,
  exampleProduction,
  isMarkerField,
  nameInCode,
  type Production,
  type SceneId,
} from '@storystage/production';
import { IDENTITY } from '@storystage/story-api';
import { checkProgram } from '@storystage/story-api/program-check';
import { describe, expect, it } from 'vitest';
import { sceneType } from './characters.ts';
import {
  addMarker,
  groundedPlace,
  removeMarker,
  renameMarker,
  type MarkerStep,
} from './markers.ts';

const example = exampleProduction();
const scene = example.scenes[0]!.id;
const at = { ...IDENTITY, position: { x: 1, y: 2, z: 3 } };
const label = (name: string) => `Add ${name}`;

/** The production after a step that must be made. */
function after(made: MarkerStep): Production {
  if (!made.ok) throw new Error(made.refusal.code);
  return made.step.production;
}
const names = (p: Production, s: SceneId = scene) => ({
  markers: p.scenes.find((x) => x.id === s)!.setup.markers.map((m) => m.id),
  fields: sceneType(p, s)!
    .fields.filter(isMarkerField)
    .map((f) => f.name),
});
const both = (...n: string[]) => ({ markers: n, fields: n });

/** The example with marker1, and its first turn to face something made to face the marker. */
function facing(): { p: Production; use: NodeId } {
  const p = after(addMarker(example, scene, at, label));
  const type = sceneType(p, scene)!;
  const [thing, marker] = [type.fields[0]!, type.fields.find(isMarkerField)!];
  const method = type.methods.find((m) => m.id === p.scenes[0]!.method)!;
  const ids = ['mk0001', 'mk0002', 'mk0003', 'mk0004', 'mk0005'] as unknown as NodeId[];
  const self = (id: NodeId) => ({ id, kind: 'this' as const });
  const step = {
    id: ids[0]!,
    kind: 'call' as const,
    callee: { kind: 'story' as const, name: 'turnToFace' },
    target: { id: ids[1]!, kind: 'fieldRef' as const, target: self(ids[2]!), field: thing.id },
    args: {
      target: { id: ids[3]!, kind: 'fieldRef' as const, target: self(ids[4]!), field: marker.id },
    },
    details: {},
  };
  const program = {
    ...p.program,
    types: p.program.types.map((t) =>
      t.id !== type.id
        ? t
        : {
            ...t,
            methods: t.methods.map((m) =>
              m.id === method.id ? { ...m, body: [...m.body, step] } : m,
            ),
          },
    ),
  } as Production['program'];
  return { p: { ...p, program }, use: ids[3]! };
}

describe('a scene’s markers (7.21)', () => {
  it('adds one with its field, named as the first that nothing in the scene has', () => {
    const one = after(addMarker(example, scene, at, label));
    expect(names(one)).toEqual(both('marker1'));
    expect(one.scenes[0]!.setup.markers[0]).toEqual({ id: 'marker1', transform: at });
    const two = after(addMarker(one, scene, IDENTITY, label));
    expect(names(two)).toEqual(both('marker1', 'marker2'));
    const gap = after(removeMarker(two, scene, 'marker1', 'Remove marker1'));
    expect(names(gap)).toEqual(both('marker2'));
    expect(names(after(addMarker(gap, scene, at, label))).fields).toContain('marker1');
    // Other scenes keep theirs.
    expect(gap.scenes[1]).toEqual(example.scenes[1]);
    // Something else in the scene has the name.
    const taken = after(renameMarker(two, scene, 'marker2', 'Marker3', 'Rename marker2'));
    expect(names(after(addMarker(taken, scene, at, label)))).toEqual(
      both('marker1', 'Marker3', 'marker2'),
    );
  });

  it('won’t remove one that code goes to, saying where', () => {
    const { p, use } = facing();
    expect(checkProgram(p.program)).toEqual(checkProgram(example.program));
    expect(removeMarker(p, scene, 'marker1', 'Remove marker1')).toEqual({
      ok: false,
      refusal: { code: 'objectInUse', uses: [use] },
    });
  });

  it('renames one, and the blocks that go to it follow, as one step that Undo takes back', () => {
    const { p, use } = facing();
    const session = new ProductionSession(p);
    const made = renameMarker(p, scene, 'marker1', 'by the door', 'Rename marker1');
    if (!made.ok) throw new Error(made.refusal.code);
    expect(session.step(made.step, 'storyboard')).toEqual({ ok: true });
    const now = session.production();
    expect(names(now)).toEqual(both('byTheDoor'));
    const ref = indexProgram(now.program).get(use)!.node;
    const field = sceneType(now, scene)!.fields.find(isMarkerField)!;
    expect(ref).toMatchObject({ kind: 'fieldRef', field: field.id });
    session.undo();
    expect(names(session.production())).toEqual(both('marker1'));
    session.redo();
    expect(names(session.production())).toEqual(both('byTheDoor'));
  });

  it('keeps a name the code can have as typed, and refuses the rest in the editors’ words', () => {
    const p = after(addMarker(after(addMarker(example, scene, at, label)), scene, at, label));
    const renamed = (typed: string) => {
      const made = renameMarker(p, scene, 'marker1', typed, 'Rename marker1');
      return made.ok ? made.name : made.refusal.code === 'refused' && made.refusal.reason;
    };
    expect(renamed('byTheDoor')).toBe('byTheDoor');
    expect(renamed(' café ')).toBe('café');
    expect(renamed('Marker1')).toBe('Marker1');
    expect(renamed('Scott’s bench')).toBe('scottsBench');
    expect(renamed('2nd stop')).toBe('thing2ndStop');
    for (const none of ['', '  ', '!?'])
      expect(renamed(none)).toMatch(/^Names start with a letter/);
    for (const taken of ['marker2', 'MARKER2', 'penguin', 'Penguin', 'myFirstMethod'])
      expect(renamed(taken), taken).toMatch(/already something called/);
  });

  it('keeps a long name as typed, up to the 60 letters the code allows (S4)', () => {
    const long = 'theLongNameOfAMarkerFromAnAliceWorldByTheGate';
    const upTo = (n: number) => long.padEnd(n, 'X');
    expect(nameInCode(long)).toBe(long);
    expect(nameInCode(upTo(60))).toBe(upTo(60));
    expect(nameInCode(upTo(61))).toHaveLength(40);
  });

  it('makes no edit for the name it has already, however it’s typed (S4)', () => {
    const p = after(renameMarker(facing().p, scene, 'marker1', 'byTheDoor', 'Rename marker1'));
    const made = renameMarker(p, scene, 'byTheDoor', 'by the door', 'Rename byTheDoor');
    if (!made.ok) throw new Error(made.refusal.code);
    expect([made.name, made.step.edits]).toEqual(['byTheDoor', []]);
  });

  it('gives a marker from before its field as it’s renamed, and removes one with none', () => {
    const old: Production = {
      ...example,
      scenes: example.scenes.map((s, i) =>
        i === 0 ? { ...s, setup: { ...s.setup, markers: [{ id: 'spot', transform: at }] } } : s,
      ),
    };
    expect(names(old)).toEqual({ markers: ['spot'], fields: [] });
    expect(names(after(renameMarker(old, scene, 'spot', 'door', 'Rename spot')))).toEqual(
      both('door'),
    );
    // Its field, even with its name kept.
    expect(names(after(renameMarker(old, scene, 'spot', 'spot', 'Rename spot')))).toEqual(
      both('spot'),
    );
    expect(names(after(removeMarker(old, scene, 'spot', 'Remove spot')))).toEqual(both());
  });

  it('knows a marker that’s on the ground already, whichever way it faces', () => {
    for (const [turn, tilt] of [
      [0, 0],
      [0.3, 20],
      [0.75, -40],
    ] as const) {
      const down = groundedPlace({ ...at, rotation: aimedAt(turn, tilt) })!;
      expect(down.position).toEqual({ x: 1, y: 0, z: 3 });
      expect(groundedPlace(down)).toBeNull();
      const { x, y, z, w } = down.rotation;
      expect(groundedPlace({ ...down, rotation: { x: -x, y: -y, z: -z, w: -w } })).toBeNull();
    }
    expect(groundedPlace({ ...IDENTITY, rotation: aimedAt(0, 5) })).not.toBeNull();
  });

  it('adds no problem to the code', () => {
    const p = after(addMarker(example, scene, at, label));
    expect(checkProgram(p.program)).toEqual(checkProgram(example.program));
  });
});
