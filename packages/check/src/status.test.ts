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
import { basisBefore, basisFor, checkState, frameStatus, keepFlag } from './status.ts';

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

  describe('saved and opened again', () => {
    const reopened = (p: Production): Production => {
      const opened = openProduction(saveProduction(p));
      if (opened.status === 'broken') throw new Error(opened.message);
      return opened.production;
    };
    /** Every frame checked by `rule`, each result naming a line of the script. */
    const allChecked = (p: Production, rule: typeof basisFor): Production => {
      const line = p.script.find((l) => l.pinnedFrame !== p.frames[0]!.id)!;
      const items = [{ ...passed('words'), line: line.id }];
      const check = (f: Frame) => ({ basis: rule(p, f, items), items, kept: [] });
      return { ...p, frames: p.frames.map((f) => ({ ...f, check: check(f) })) };
    };
    /** Built just now, with lines pinned: its keys are in the order they were written. */
    const built = (): Production => {
      const p = exampleProduction();
      expect(p.script.some((l) => l.pinnedFrame !== null)).toBe(true);
      return p;
    };
    const statuses = (p: Production) => p.frames.map((f) => frameStatus(f, p));
    const all = (p: Production, status: 'checked' | null) => p.frames.map(() => status);

    it('stays Checked after something was built or changed', () => {
      const p = built();
      expect(statuses(reopened(allChecked(p, basisFor)))).toEqual(all(p, 'checked'));
    });

    it('stays Checked if it was checked before the keys were sorted (S1, on #1433)', () => {
      const p = reopened(built());
      const before = allChecked(p, basisBefore);
      // The two rules differ here, as the script's lines are made afresh when a film opens.
      expect(before.frames.some((f) => f.check!.basis !== basisFor(before, f))).toBe(true);
      expect(statuses(before)).toEqual(all(p, 'checked'));
      expect(statuses(reopened(before))).toEqual(all(p, 'checked'));
    });

    it('is still stale once the code or a pinned line has changed, by either rule', () => {
      for (const rule of [basisFor, basisBefore]) {
        const p = reopened(allChecked(reopened(built()), rule));
        const [type, ...rest] = p.program.types;
        const types = [{ ...type!, methods: [{ ...type!.methods[0]!, body: [] }] }, ...rest];
        const coded = { ...p, program: { ...p.program, types } };
        expect(statuses(coded)).toEqual(all(p, null));
        const line = p.script.find((l) => l.pinnedFrame !== null)!;
        const said = {
          ...p,
          script: p.script.map((l) => (l === line ? { ...l, text: `${l.text}!` } : l)),
        };
        const frame = said.frames.find((f) => f.id === line.pinnedFrame)!;
        expect(frameStatus(frame, said)).toBeNull();
      }
    });
  });

  it("doesn't count the result itself in the basis", () => {
    const p = checked([flag('a')]);
    const again = checked([passed('b')]);
    expect(basisFor(p, p.frames[0]!)).toBe(basisFor(again, again.frames[0]!));
  });
});
