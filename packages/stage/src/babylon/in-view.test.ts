import {
  backstageId,
  IDENTITY,
  micros,
  objectId,
  type SceneSetup,
  type StageEvent,
} from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { v } from '../math.ts';
import { cmd } from '../testing/conformance.ts';
import { headlessEngine } from './headless.ts';
import { showsInView, unlikeStanding, type Ball, type Side, type TurnedBox } from './in-view.ts';
import { BabylonStage } from './stage.ts';
import { tinyHumanUrl } from './tiny-model.ts';

/** The camera sees all that's between these, from left to right and from bottom to top. */
const seeing = (x0: number, x1: number, y0: number, y1: number): Side[] => [
  { normal: v(1, 0, 0), d: -x0 },
  { normal: v(-1, 0, 0), d: x1 },
  { normal: v(0, 1, 0), d: -y0 },
  { normal: v(0, -1, 0), d: y1 },
];
const box = (x0: number, x1: number, y0: number, y1: number): TurnedBox => ({
  middle: v((x0 + x1) / 2, (y0 + y1) / 2, 0),
  halves: [v((x1 - x0) / 2, 0, 0), v(0, (y1 - y0) / 2, 0), v(0, 0, 0.1)],
});

/** Somebody 1.6 m tall at 0, whose head goes to 1.6 m along as they lie down. */
const within = (): Ball => ({ middle: v(0, 0.2, 0), radius: 1.7 });
const STANDING = (): Ball[] => [{ middle: v(0, 0.8, 0), radius: 0.8 }];
const upright = { along: 0, lean: 0, tall: 0.8, within };
const lying = { along: 0.3, lean: 0.25, tall: 0.8, within };
/** Part of the way from standing to lying. */
const partly = (k: number) => ({ along: 0.3 * k, lean: 0.25 * k, tall: 0.8, within });
const LAID = [box(0, 0.8, 0, 0.3), box(0.8, 1.6, 0, 0.3)];

const AIR = seeing(-0.3, 0.3, 1, 1.5);
const HEAD = seeing(1.2, 3, 0, 1);

describe('somebody in the picture', () => {
  it('goes by how they stand while they stand, walk or run', () => {
    // The most any walk, run or gesture moved the hips of a dozen of Backstage's people.
    for (const off of [upright, { along: 0.001, lean: 0.034, tall: 0.8, within }]) {
      expect(unlikeStanding(off)).toBe(0);
      expect(showsInView(AIR, STANDING, LAID, off)).toBe(true);
      expect(showsInView(HEAD, STANDING, LAID, off)).toBe(false);
    }
  });

  it('goes by where their body is once they sit or lie', () => {
    // Sitting on a chair, sitting on the ground, and lying, as measured.
    for (const off of [
      { along: 0.978, lean: 0.017, tall: 0.8, within },
      { along: 0.294, lean: 0.056, tall: 0.8, within },
      lying,
    ]) {
      expect(unlikeStanding(off)).toBe(1);
      expect(showsInView(AIR, STANDING, LAID, off)).toBe(false);
      expect(showsInView(HEAD, STANDING, LAID, off)).toBe(true);
    }
  });

  it('is never lost on the way: their body comes in before their standing place goes', () => {
    const steps = Array.from({ length: 101 }, (_, i) => partly(i / 100));
    const air = steps.map((off) => showsInView(AIR, STANDING, LAID, off));
    const head = steps.map((off) => showsInView(HEAD, STANDING, LAID, off));
    const changes = (seen: boolean[]) => seen.filter((s, i) => i > 0 && s !== seen[i - 1]).length;
    expect([changes(air), changes(head)]).toEqual([1, 1]);
    expect(head.indexOf(true)).toBeLessThan(air.indexOf(false));
  });

  it('needs one box for somebody well in it, or well out of it', () => {
    let asked = 0;
    function* boxes() {
      for (const each of LAID) {
        asked++;
        yield each;
      }
    }
    expect(showsInView(seeing(-9, 9, -9, 9), () => [], boxes(), lying)).toBe(true);
    expect(asked).toBe(1);
    expect(showsInView(seeing(3, 9, 0, 1), () => [], boxes(), lying)).toBe(false);
    expect(asked).toBe(2);
  });

  it('stays in it until they are clearly out, for the events', () => {
    const just = [box(0, 1.1, 0, 0.3)];
    const far = [box(0, 0.8, 0, 0.3)];
    expect(showsInView(HEAD, STANDING, just, lying)).toBe(false);
    expect(showsInView(HEAD, STANDING, just, lying, true)).toBe(true);
    expect(showsInView(HEAD, STANDING, far, lying, true)).toBe(false);
    // Standing, there's nothing to wait for.
    expect(showsInView(HEAD, STANDING, just, upright, true)).toBe(false);
  });
});

describe('“comes into view”', () => {
  const ann = objectId('ann');
  const setup: SceneSetup = {
    backdrop: {},
    objects: [
      { id: ann, model: backstageId('test/Biped/ann'), class: 'Biped', transform: IDENTITY },
    ],
    // Only what's more than about 1.2 m up.
    camera: { transform: { ...IDENTITY, position: v(0, 2.2, -2.5) } },
    markers: [],
  };
  const lieThenStand = [
    cmd(0, 1, { object: ann, kind: 'posture', posture: 'lie' }),
    { ...cmd(1.5, 1, { object: ann, kind: 'posture', posture: 'stand' }), seq: 2 },
  ];
  const at = async () => {
    const stage = new BabylonStage(headlessEngine(), {
      models: { find: () => ({ url: tinyHumanUrl(), joints: [] }) },
    });
    await stage.load(setup);
    const heard: StageEvent[] = [];
    stage.onEvent((e) => heard.push(e));
    return { stage, heard };
  };

  it('fires once each way as somebody lies down out of the picture and gets up', async () => {
    const { stage, heard } = await at();
    stage.watch([{ kind: 'view', objects: [ann] }]);
    stage.schedule(lieThenStand);
    expect(stage.inShot()).toEqual([ann]);
    for (let f = 0; f <= 90; f++) stage.seek(micros(f / 30));
    expect(heard.map((e) => e.kind)).toEqual(['viewExit', 'viewEnter']);
  });

  it('says the same about a moment however it is reached', async () => {
    const [played, jumped] = [await at(), await at()];
    for (const { stage } of [played, jumped]) stage.schedule(lieThenStand);
    for (let f = 0; f <= 36; f++) played.stage.seek(micros(f / 30));
    jumped.stage.seek(micros(1.2));
    expect(played.stage.inShot()).toEqual([]);
    expect(jumped.stage.inShot()).toEqual([]);
  });
});
