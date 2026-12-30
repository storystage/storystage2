import { exampleProduction } from '@storystage/production';
import { SHIPPED_CATALOGUE } from '@storystage/prompter';
import { GROUND_TYPES, PICTURE_SKY_TYPES } from '@storystage/stage';
import { FakeStage } from '@storystage/stage/testing';
import { partOfBackdrop, withChosenBackdrop } from '@storystage/staging';
import { backstageId } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';

// The real list, as Backstage ships it: a made-up sky of a class of our own hid this fault (S6).
const shipped = SHIPPED_CATALOGUE.items.filter((i) => i.section === 'backdrops');
const example = exampleProduction();
const scene = example.scenes[0]!.id;

describe('choosing a backdrop', () => {
  it('sets a ground or a sky for every backdrop Backstage ships', () => {
    const parts = Object.fromEntries(shipped.map((i) => [i.id, partOfBackdrop(i)]));
    expect(shipped.length).toBeGreaterThan(20);
    expect(Object.values(parts)).not.toContain(null);
    // Each is one the stage can draw.
    for (const [id, part] of Object.entries(parts))
      expect((part === 'sky' ? PICTURE_SKY_TYPES : GROUND_TYPES).map(String)).toContain(id);
    expect(
      Object.keys(parts)
        .filter((id) => parts[id] === 'sky')
        .sort(),
    ).toEqual(PICTURE_SKY_TYPES.map(String).sort());
  });

  it('gives the stage nothing it hasn’t got', async () => {
    for (const { id, ...item } of shipped) {
      const part = partOfBackdrop(item)!;
      const { setup } = withChosenBackdrop(example, scene, part, backstageId(id)).scenes[0]!;
      const stage = new FakeStage({ knownModels: [backstageId(id)] });
      // Only what was chosen: the example's own backdrop isn't one the stage has.
      const chosen = Object.entries(setup.backdrop).filter(([, v]) =>
        String(v).startsWith('storystage/'),
      );
      expect(chosen.map(([k]) => k)).toEqual(part === 'sky' ? ['sky', 'lighting'] : ['ground']);
      await stage.load({ ...setup, objects: [], backdrop: Object.fromEntries(chosen) });
      expect([id, stage.missing()]).toEqual([id, []]);
    }
  });

  it('takes nothing but a backdrop, whatever its class', () => {
    for (const section of ['cast', 'props', 'set'] as const)
      expect(partOfBackdrop({ ...shipped[0]!, class: 'Scene', section })).toBeNull();
  });

  it('brings a picture sky’s own lighting, and leaves the fog and everything else', () => {
    const foggy = {
      ...example,
      scenes: example.scenes.map((s) => ({
        ...s,
        setup: { ...s.setup, backdrop: { ...s.setup.backdrop, fog: 0.3 } },
      })),
    };
    const before = foggy.scenes[0]!.setup;
    const after = withChosenBackdrop(foggy, scene, 'sky', PICTURE_SKY_TYPES[3]!);
    expect(after.scenes[0]!.setup).toEqual({
      ...before,
      backdrop: {
        ...before.backdrop,
        sky: 'storystage/Sky/night',
        lighting: 'storystage/Lighting/night',
      },
    });
    expect(after.scenes[1]).toBe(foggy.scenes[1]);
    // A sky the stage has no lighting for keeps the scene's.
    const own = withChosenBackdrop(foggy, scene, 'sky', 'imported/Sky/ours' as never);
    expect(own.scenes[0]!.setup.backdrop.lighting).toBe(before.backdrop.lighting);
    const ground = withChosenBackdrop(foggy, scene, 'ground', GROUND_TYPES[0]!);
    expect(ground.scenes[0]!.setup.backdrop).toEqual({
      ...before.backdrop,
      ground: GROUND_TYPES[0],
    });
  });
});
