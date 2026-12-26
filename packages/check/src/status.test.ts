import { nodeId, type ListenerDecl } from '@storystage/ast';
import {
  exampleProduction,
  openProduction,
  saveProduction,
  withFilmKind,
  type CheckItem,
  type Frame,
  type Production,
} from '@storystage/production';
import { describe, expect, it } from 'vitest';
import { basisFor, checkState, frameStatus, keepFlag } from './status.ts';

const flag = (id: string) => ({
  id,
  kind: 'onScreen' as const,
  outcome: 'flag' as const,
  words: id,
});
const passed = (id: string) => ({
  id,
  kind: 'length' as const,
  outcome: 'passed' as const,
  words: id,
});

/** The example with its first frame's result saved as checked now. */
function checked(items: CheckItem[] = [passed('length')], kept: string[] = []): Production {
  const p = exampleProduction();
  const f1 = p.frames[0]!;
  const frame: Frame = { ...f1, check: { basis: basisFor(p, f1), items, kept } };
  return { ...p, frames: [frame, ...p.frames.slice(1)] };
}

describe('frame status', () => {
  it('is null with no result', () => {
    const p = exampleProduction();
    expect(frameStatus(p.frames[0]!, p)).toBeNull();
    expect(checkState(p.frames[0]!, p)).toBeNull();
  });

  it('is Checked with a current result and no flags', () => {
    const p = checked();
    expect(frameStatus(p.frames[0]!, p)).toBe('checked');
    expect(checkState(p.frames[0]!, p)).toEqual({ stale: false, flags: 0, kept: 0 });
  });

  it('is Look at with a flag not kept, and Checked once it is kept', () => {
    const p = checked([flag('onScreen:k1'), passed('length')]);
    expect(frameStatus(p.frames[0]!, p)).toBe('lookAt');
    const kept = keepFlag(p, p.frames[0]!.id, 'onScreen:k1', true);
    expect(frameStatus(kept.frames[0]!, kept)).toBe('checked');
    expect(checkState(kept.frames[0]!, kept)).toEqual({ stale: false, flags: 0, kept: 1 });
    const letGo = keepFlag(kept, p.frames[0]!.id, 'onScreen:k1', false);
    expect(frameStatus(letGo.frames[0]!, letGo)).toBe('lookAt');
  });

  it('is stale, and so null, after the program or the frame changes', () => {
    const p = checked();
    const program = { ...p.program, types: [...p.program.types] };
    const changed: Production = { ...p, program };
    // The same program, but a changed copy: stale only if its content differs.
    expect(frameStatus(changed.frames[0]!, changed)).toBe('checked');
    const edited: Production = {
      ...p,
      frames: p.frames.map((f, i) => (i === 0 ? { ...f, lengthSeconds: f.lengthSeconds + 1 } : f)),
    };
    expect(checkState(edited.frames[0]!, edited)?.stale).toBe(true);
    expect(frameStatus(edited.frames[0]!, edited)).toBeNull();
  });

  it('is stale once the film’s kind changes what plays, and only then (0097)', () => {
    const switched = (p: Production) => {
      const basis = basisFor(p, p.frames[0]!);
      const other = withFilmKind(p, 'interactive');
      return basisFor(other, other.frames[0]!) !== basis;
    };
    const p = exampleProduction();
    expect(switched(p)).toBe(false);
    const click: ListenerDecl = {
      id: nodeId('clickone'),
      kind: 'listener',
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
    };
    const [first, ...rest] = p.program.types;
    const types = [{ ...first!, listeners: [click] }, ...rest];
    expect(switched({ ...p, program: { ...p.program, types } })).toBe(true);
  });

  it('stays Checked when the film is saved and opened again', () => {
    const p = checked();
    // Pinned lines and lines a result names are part of what it depends on too.
    const line = p.script.find((l) => l.pinnedFrame !== p.frames[0]!.id)!;
    const items = [{ ...passed('words'), line: line.id }];
    const named: Production = {
      ...p,
      frames: p.frames.map((f) => ({
        ...f,
        check: { basis: basisFor(p, f, items), items, kept: [] },
      })),
    };
    const opened = openProduction(saveProduction(named));
    if (opened.status === 'broken') throw new Error(opened.message);
    const again = opened.production;
    expect(again.frames.map((f) => frameStatus(f, again))).toEqual(
      named.frames.map(() => 'checked'),
    );
  });

  it("doesn't count the result itself in the basis", () => {
    const p = checked([flag('a')]);
    const again = checked([passed('b')]);
    expect(basisFor(p, p.frames[0]!)).toBe(basisFor(again, again.frames[0]!));
  });
});
