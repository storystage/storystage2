import { nodeId, type ListenerDecl } from '@storystage/ast';
import {
  exampleProduction,
  withFilmKind,
  type FrameId,
  type Production,
} from '@storystage/production';
import { micros } from '@storystage/story-api';
import type { MeasuredBlock, MeasuredScene } from '@storystage/playback';
import { describe, expect, it } from 'vitest';
import { sceneFrames } from '../storyboard/frames.ts';
import { lengthsOf, NO_LENGTHS, planToNow, withLength } from './sceneLengths.ts';

// Planned and now (10.11; decision 0097): "Planned 3 s, now 7 s", and the button "Plan 7 s".

const base = exampleProduction();
const scene = base.manifest.runningOrder[0]!.scene;

/** The example with scene 1's frames as given: each its planned seconds, linked to `block<i>` or not. */
function film(frames: readonly (readonly [seconds: number, linked: boolean])[]): Production {
  const like = base.frames[0]!;
  return {
    ...base,
    frames: [
      ...base.frames.filter((f) => f.scene !== scene),
      ...frames.map(([lengthSeconds, linked], order) => ({
        ...like,
        id: `t${order}` as FrameId,
        scene,
        order,
        lengthSeconds,
        links: linked ? ([`block${order}`] as never) : [],
      })),
    ],
  };
}
const played = (own: number, waits = false): MeasuredScene => ({
  scene,
  transition: null,
  start: 0,
  length: micros(own + (waits ? 5 : 0)),
  own: micros(own),
  waits,
});
/** Block `i` starts at `at[i]` seconds. */
const starts = (...at: readonly (number | null)[]) =>
  at.flatMap((s, i) =>
    s === null ? [] : [{ scene, node: `block${i}`, at: micros(s) } as unknown as MeasuredBlock],
  );

describe('planned and now', () => {
  it('has the plan alone until the scene has been measured', () => {
    expect(lengthsOf(NO_LENGTHS, film([[3, false]]), scene)).toEqual({ planned: 3, now: null });
  });

  it('has now in whole seconds, rounded up, and says when it waits for the viewer', () => {
    const p = film([[3, false]]);
    const at = (own: number, waits = false) => {
      const { now } = lengthsOf(
        withLength(NO_LENGTHS, { film: p, scene: played(own, waits), blocks: starts(0) }),
        p,
        scene,
      );
      return [now!.seconds, now!.waits];
    };
    expect(at(6.2)).toEqual([7, false]);
    expect(at(3)).toEqual([3, false]);
    expect(at(6.2, true)).toEqual([7, true]);
  });

  it('has no plan for a scene with no frames', () => {
    const p = film([]);
    const { planned, now } = lengthsOf(
      withLength(NO_LENGTHS, { film: p, scene: played(7), blocks: starts(0) }),
      p,
      scene,
    );
    expect([planned, now!.seconds]).toEqual([null, 7]);
  });

  it('forgets now once the blocks or the set-up change, but not the storyboard', () => {
    const p = film([[3, false]]);
    const kept = withLength(NO_LENGTHS, { film: p, scene: played(7), blocks: starts(0) });
    const renamed = { ...p, storyboard: { ...p.storyboard, logline: 'Another' } };
    expect(lengthsOf(kept, renamed, scene).now).not.toBeNull();
    expect(lengthsOf(kept, { ...p, program: { ...p.program } }, scene).now).toBeNull();
    const scenes = p.scenes.map((s) => (s.id === scene ? { ...s, setup: { ...s.setup } } : s));
    expect(lengthsOf(kept, { ...p, scenes }, scene).now).toBeNull();
  });

  it('forgets now when linear or interactive changes what plays, and only then', () => {
    const click: ListenerDecl = {
      id: nodeId('lengthcl'),
      kind: 'listener',
      event: 'clickOnScreen',
      args: {},
      details: {},
      params: [],
      body: [],
    };
    const plain = film([[3, false]]);
    const [first, ...rest] = plain.program.types;
    const types = [{ ...first!, listeners: [click] }, ...rest];
    const clicked = { ...plain, program: { ...plain.program, types } };
    const nowAfter = (p: Production) => {
      const was = withFilmKind(p, 'interactive');
      const kept = withLength(NO_LENGTHS, { film: was, scene: played(7, true), blocks: starts(0) });
      expect(lengthsOf(kept, was, scene).now).not.toBeNull();
      return lengthsOf(kept, withFilmKind(was, 'linear'), scene).now;
    };
    expect(nowAfter(clicked)).toBeNull();
    expect(nowAfter(plain)).not.toBeNull();
  });
});

describe('Plan 7 s', () => {
  it('changes nothing the second time', () => {
    const p = film([[3, true], [3, true], [3, true]]); // prettier-ignore
    const { now } = lengthsOf(
      withLength(NO_LENGTHS, { film: p, scene: played(6.9), blocks: starts(0, 2.3, 4.6) }),
      p,
      scene,
    );
    const once = planToNow(p, scene, now!);
    const again = planToNow(once.production, scene, now!);
    expect(sceneFrames(once.production, scene).map((f) => f.lengthSeconds)).toEqual([2, 3, 2]);
    expect(once.changed).toBe(2);
    expect(again.changed).toBe(0);
  });
});
