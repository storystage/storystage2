import { nodeId, type Expression, type ListenerDecl, type Statement } from '@storystage/ast';
import { objectId } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { exampleProduction } from './example.ts';
import { rideOf } from './riding.ts';
import type { Production } from './types.ts';

const example = exampleProduction();
const scene = example.manifest.runningOrder[0]!.scene;
const held = example.scenes.find((s) => s.id === scene)!;
const type = example.program.types.find((t) => t.methods.some((m) => m.id === held.method))!;
const [first, second] = held.setup.objects
  .map((o) => o.id as string)
  .filter((name) => type.fields.some((f) => f.name === name && f.initial === null)) as [
  string,
  string,
];

let n = 0;
const id = () => nodeId(`riding${++n}`);
const the = (name: string): Expression => ({
  id: id(),
  kind: 'fieldRef',
  target: { id: id(), kind: 'this' },
  field: type.fields.find((f) => f.name === name)!.id,
});
const ridesOn = (rider: string, vehicle: Expression): Statement => ({
  id: id(),
  kind: 'call',
  target: the(rider),
  callee: { kind: 'story', name: 'setVehicle' },
  args: { vehicle },
  details: {},
});

/** The example, with `first` on `second` from the start, or these blocks in an event. */
function film({ start = false, blocks = [] as Statement[] }): Production {
  const listener: ListenerDecl = {
    id: id(),
    kind: 'listener',
    event: 'keyPress',
    args: {},
    details: {},
    params: [],
    body: blocks,
  };
  const objects = held.setup.objects.map((o) =>
    start && o.id === first ? { ...o, vehicle: objectId(second) } : o,
  );
  return {
    ...example,
    program: {
      ...example.program,
      types: example.program.types.map((t) =>
        t.id === type.id ? { ...t, listeners: [listener] } : t,
      ),
    },
    scenes: example.scenes.map((s) =>
      s.id === scene ? { ...s, setup: { ...s.setup, objects } } : s,
    ),
  };
}

describe('what somebody rides on (spec 22, 5.2)', () => {
  const both = { rider: first, vehicle: second };

  it('is the set-up’s, or the first the code puts them on', () => {
    expect(rideOf(film({ start: true }), scene, the(first))).toEqual(both);
    expect(rideOf(film({ blocks: [ridesOn(first, the(second))] }), scene, the(first))).toEqual(
      both,
    );
  });

  it('is nothing for the vehicle, for somebody on none, or for what isn’t plain', () => {
    expect(rideOf(film({ start: true }), scene, the(second))).toBeNull();
    expect(rideOf(film({}), scene, the(first))).toBeNull();
    // Off everything: on the scene itself.
    const off = ridesOn(first, { id: id(), kind: 'this' });
    expect(rideOf(film({ blocks: [off] }), scene, the(first))).toBeNull();
    expect(rideOf(film({ start: true }), scene, undefined)).toBeNull();
    expect(rideOf(film({ start: true }), scene, { id: id(), kind: 'this' })).toBeNull();
  });
});
