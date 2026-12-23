import { describe, expect, it } from 'vitest';
import { exampleProduction } from './example.ts';
import {
  checkFrameShape,
  checkManifestShape,
  checkSceneShape,
  checkStoryboardShape,
} from './validate.ts';

const p = exampleProduction();
/** As it comes out of a file: plain JSON, no `undefined` fields. */
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('the shape checks', () => {
  it('pass every part of the example production', () => {
    expect(checkManifestShape(json(p.manifest))).toEqual([]);
    for (const s of p.scenes) expect(checkSceneShape(json(s), `scenes/${s.id}.json`)).toEqual([]);
    expect(checkStoryboardShape(json(p.storyboard))).toEqual([]);
    for (const f of p.frames) expect(checkFrameShape(json(f), `frames/${f.id}.json`)).toEqual([]);
  });

  it('name the file and the path of each problem', () => {
    const frame = { ...json(p.frames[0]!), lengthSeconds: -1 };
    expect(checkFrameShape(frame, 'frames/f1.json')).toEqual([
      'frames/f1.json: lengthSeconds: should be a number from 0',
    ]);
  });

  it("refuse fields this version doesn't know, unless the file is newer", () => {
    const manifest = { ...json(p.manifest), extra: 1 };
    expect(checkManifestShape(manifest)).toEqual([
      'manifest.json: (top): has an unknown field extra',
    ]);
    expect(checkManifestShape(manifest, { allowExtra: true })).toEqual([]);
  });

  it("check a packed model's record by Backstage's own rules", () => {
    const manifest = {
      ...json(p.manifest),
      models: [{ folder: 'class-cat', item: { id: 'class/Quadruped/cat' } }],
    };
    expect(checkManifestShape(manifest).join('\n')).toMatch(/models\[0\]\.item: .*section/);
  });

  it('check numbers are finite and in range', () => {
    const scene = json(p.scenes[0]!);
    const odd = {
      ...scene,
      setup: { ...scene.setup, backdrop: { ...scene.setup.backdrop, fog: 2 } },
    };
    expect(checkSceneShape(odd, 'scenes/s1.json')).toEqual([
      'scenes/s1.json: setup.backdrop.fog: should be a number from 0 to 1',
    ]);
  });

  it('a scene’s shadows are on or off (format 1.12.0)', () => {
    const scene = json(p.scenes[0]!);
    const withShadows = (shadows: unknown) =>
      checkSceneShape({ ...scene, setup: { ...scene.setup, shadows } }, 'scenes/s1.json');
    expect(withShadows(false)).toEqual([]);
    expect(withShadows(true)).toEqual([]);
    expect(withShadows('off')).toEqual([expect.stringMatching(/setup\.shadows/)]);
  });

  it('a light’s own values are in range, and only on a light (format 1.14.0)', () => {
    const scene = json(p.scenes[0]!);
    const [first] = scene.setup.objects;
    const withLight = (light: unknown, cls = 'Light') =>
      checkSceneShape(
        { ...scene, setup: { ...scene.setup, objects: [{ ...first, class: cls, light }] } },
        'scenes/s1.json',
      );
    expect(withLight(undefined)).toEqual([]);
    expect(withLight({})).toEqual([]);
    expect(withLight({ colour: 'red', brightness: 0, reach: 0.1, coneDegrees: 160 })).toEqual([]);
    for (const [light, why] of [
      [{ brightness: 1.1 }, /light\.brightness: should be a number from 0 to 1/],
      [{ reach: 0 }, /light\.reach: should be more than 0/],
      [{ reach: -1 }, /light\.reach/],
      [{ coneDegrees: 0 }, /light\.coneDegrees: should be a number from 1 to 160/],
      [{ colour: 7 }, /light\.colour/],
      // Its kind is its item's.
      [{ kind: 'spot' }, /light/],
      ['bright', /light/],
    ] as const)
      expect(withLight(light), JSON.stringify(light)).toEqual([expect.stringMatching(why)]);
    expect(withLight({ brightness: 1 }, 'Prop')).toEqual([
      expect.stringMatching(/light: should be only on a light/),
    ]);
  });
});
