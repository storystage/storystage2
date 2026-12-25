import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ALICE_GALLERY,
  ALICE_REPLACED,
  aliceLook,
  isAliceMaker,
} from '@storystage/backstage/alice-gallery';
import { validateSources } from '../../backstage-sources/src/sources.ts';
import type { FinishedModel } from './finish.ts';
import { CMU_PERMISSION, HELD_BACK, PEOPLE, heldBack, planShipped } from './shipped.ts';

const model = (key: string, variant = 'DEFAULT', storyClass = 'Prop'): FinishedModel => ({
  key,
  variant,
  file: `${key}/${key.split('/')[1]}_${variant}.glb`,
  storyClass,
  section: 'props or set',
  triangles: 10,
  textureMaxPx: 64,
  skeleton: 'none',
  missingJoints: [],
  problem: null,
});
const MAKERS = JSON.parse(
  readFileSync(new URL('./makers.json', import.meta.url), 'utf8'),
) as Record<string, [string, string]>;

describe('makers.json', () => {
  it('names a maker for each of the 340, or a blank for the one with none', () => {
    expect(Object.keys(MAKERS).sort()).toEqual([...ALICE_GALLERY].sort());
    const blank = Object.entries(MAKERS).filter(([, [maker]]) => !isAliceMaker(maker));
    expect(blank.map(([key]) => key)).toEqual(['Quadruped/Tiger']);
  });
});

describe('planShipped (decision 0096)', () => {
  it('writes a source list the build takes, with the permission, the credit and `alice`', () => {
    const { items, files } = planShipped(
      [
        model('Biped/Alice', 'WONDERLAND', 'Biped'),
        model('Biped/Alice', 'CARNEGIE_MELLON', 'Biped'),
      ],
      MAKERS,
      new Set(),
    );
    expect(validateSources({ source: 'alice', items })).toMatchObject({ ok: true });
    expect(items[1]).toEqual({
      id: 'alice/Biped/alice-wonderland',
      displayName: 'Alice, Wonderland',
      class: 'Biped',
      section: 'cast',
      themes: ['alice', 'people'],
      licence: 'permission',
      permission: CMU_PERMISSION,
      alice: { key: 'Biped/Alice', variant: 'WONDERLAND' },
      credit:
        'Alice by Laura Paoletti, 2013, from Alice 3, Carnegie Mellon University, changed for StoryStage',
      page: 'https://www.alice.org/',
      fetch: { generated: 'alice/Biped/alice-wonderland.glb' },
    });
    expect(files.get('alice/Biped/alice-wonderland.glb')).toBe('Biped/Alice/Alice_WONDERLAND.glb');
  });

  // Alice's exporter leaves this out of a .glb, so half a bush was missing (24 Dec 2026).
  it('draws from both sides the looks Alice does', () => {
    const both = JSON.parse(
      readFileSync(new URL('./both-sides.json', import.meta.url), 'utf8'),
    ) as string[];
    expect(both).toHaveLength(195);
    expect(both.every((look) => ALICE_GALLERY.has(look.split('/').slice(0, 2).join('/')))).toBe(
      true,
    );
    const { items } = planShipped(
      [
        model('Prop/FishingNet'),
        model('Biped/Skeleton', 'DEFAULT', 'Biped'),
        model('Biped/Skeleton', 'WITH_COAT', 'Biped'),
      ],
      MAKERS,
      new Set(),
      new Set(both),
    );
    expect(validateSources({ source: 'alice', items })).toMatchObject({ ok: true });
    expect(items.filter((i) => i.bothSides).map((i) => i.id)).toEqual([
      'alice/Biped/skeleton-with-coat',
      'alice/Prop/fishing-net',
    ]);
  });

  it('names every look so that `aliceLook` gives its model and its look', () => {
    const { items } = planShipped(
      [...ALICE_GALLERY].flatMap((key) => [model(key, 'DEFAULT'), model(key, 'GREEN')]),
      MAKERS,
      new Set(['props/teapot, green']),
    );
    const names = new Map<string, Set<string>>();
    for (const { alice, displayName } of items) {
      const { model: own, look } = aliceLook(displayName);
      expect(look, displayName).toMatch(/^(plain|green)( \(Alice\))?$/);
      names.set(alice.key, (names.get(alice.key) ?? new Set()).add(own));
    }
    expect([...names.values()].every((n) => n.size === 1)).toBe(true);
    expect(aliceLook('Camel (Alice)')).toEqual({ model: 'Camel (Alice)', look: null });
  });

  it('leaves the maker and year out where Alice’s file gives none', () => {
    const { items } = planShipped(
      [model('Quadruped/Tiger', 'DEFAULT', 'Quadruped')],
      MAKERS,
      new Set(),
    );
    expect(items[0]!.credit).toBe(
      'Tiger, from Alice 3, Carnegie Mellon University, changed for StoryStage',
    );
  });

  it('holds back only what never ships, which is what an Alice world’s import replaces', () => {
    expect(Object.keys(HELD_BACK)).toEqual(Object.keys(ALICE_REPLACED));
    const { items, held } = planShipped(
      [
        model('Prop/Spear'),
        model('Prop/RedRover'),
        model('Prop/ColaBottle'),
        model('Aircraft/Biplane', 'PLANE3', 'Transport'),
        model('Aircraft/Biplane', 'PLANE1', 'Transport'),
      ],
      MAKERS,
      new Set(),
    );
    expect(items.map((i) => i.id)).toEqual([
      'alice/Transport/biplane-plane-1',
      'alice/Transport/biplane-plane-3',
      'alice/Prop/red-rover',
      'alice/Prop/spear',
    ]);
    expect(held.map((h) => h.alice.key)).toEqual(['Prop/ColaBottle']);
    expect(heldBack({ key: 'Prop/Mjolnir', variant: 'DEFAULT' })).toBeNull();
  });

  it('refuses one of The Sims 2’s models', () => {
    expect(() => planShipped([model('Prop/Armoire')], MAKERS, new Set())).toThrow(/own models/);
    // Alice's own bamboo has two looks that are The Sims 2's.
    for (const look of ['THICKET_DARK_GREEN', 'THICKET_LIGHT_GREEN'])
      expect(() => planShipped([model('Prop/Bamboo', look)], MAKERS, new Set())).toThrow(/Sims 2/);
  });

  it('turns the circus posters to show their picture, and tells the Alice import', () => {
    const { items } = planShipped(
      [model('Prop/CircusPoster', 'ADELAIDE'), model('Prop/Teapot')],
      MAKERS,
      new Set(),
    );
    expect(items.map((i) => i.alice.turn)).toEqual([90, undefined]);
    // Not the source list's `turn`, which a build from the shipped model would do again.
    expect(items[0]).not.toHaveProperty('turn');
  });

  it('says which are people', () => {
    for (const key of PEOPLE) expect(ALICE_GALLERY.has(key)).toBe(true);
    const { items } = planShipped(
      [model('Biped/Witch', 'DEFAULT', 'Biped'), model('Biped/Panda', 'DEFAULT', 'Biped')],
      MAKERS,
      new Set(),
    );
    expect(items.map((i) => i.themes)).toEqual([['alice'], ['alice', 'people']]);
  });

  it('gives every look a name of its own in its section, in plain words', () => {
    const { items } = planShipped(
      [
        model('Prop/LeatherBook', 'LIME'),
        model('Prop/LeatherBook', 'LEATHER_BOOK_LIME'),
        model('Prop/Arm', 'ARM_L'),
        model('Prop/Arm', 'ARM_R'),
        model('Prop/Teapot'),
      ],
      MAKERS,
      new Set(['props/teapot']),
    );
    expect(new Set(items.map((i) => i.displayName)).size).toBe(5);
    expect(items.map((i) => i.displayName)).toEqual(
      expect.arrayContaining(['Arm, left', 'Leather book, lime', 'Teapot (Alice)']),
    );
  });
});
