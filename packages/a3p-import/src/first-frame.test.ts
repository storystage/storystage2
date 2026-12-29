import type { PackedModel, PlacedSketch, Production } from '@storystage/production';
import { exampleProduction, sceneId } from '@storystage/production';
import type { BackstageId, StandIn } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { drawFirstFrame, firstFrame, type BackstageDrawing } from './first-frame.ts';

// Spec 19, section 8: what an imported world's storyboard starts with.

/** So many models of the world's own, each with a front drawing this wide and tall. */
function models(count: number, width = 100, height = 100) {
  const files = new Map<string, Uint8Array>();
  const packed = Array.from({ length: count }, (_, i) => {
    const folder = `m${i}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"></svg>`;
    files.set(`models/${folder}/sketches/front.svg`, new TextEncoder().encode(svg));
    const item = {
      id: `class/Prop/m${i}`,
      section: 'props',
      sketches: [
        { facing: 'side', file: 'sketches/side.svg' },
        { facing: 'front', pose: 'walk', file: 'sketches/front-walk.svg' },
        { facing: 'front', file: 'sketches/front.svg' },
      ],
    };
    return { folder, item } as unknown as PackedModel;
  });
  return { packed, files };
}

/** A world just in: its frame blank, with these models of its own and these in its cast. */
function world(packed: readonly PackedModel[], cast: readonly (string | StandIn)[]): Production {
  const made = exampleProduction();
  const [card] = made.storyboard.cards;
  return {
    ...made,
    manifest: { ...made.manifest, models: packed },
    storyboard: { ...made.storyboard, cards: [{ ...card!, cast: cast as BackstageId[] }] },
    frames: [firstFrame(sceneId('s1'))],
  };
}
const nothing = async () => null;
const from = (list: Readonly<Record<string, BackstageDrawing>>) => async (id: BackstageId) =>
  list[id] ?? null;
const sketched = async (...args: Parameters<typeof drawFirstFrame>) =>
  (await drawFirstFrame(...args)).frames[0]!.sketches;
const own = (packed: readonly PackedModel[]) =>
  world(
    packed,
    packed.map((m) => m.item.id),
  );

/** Where each drawing's edges are, as shares of the frame. */
const boxes = (placed: readonly PlacedSketch[], aspect: (item: string) => number) =>
  placed.map(({ item, x, y, scale }) => {
    const h = 0.3 * scale;
    const w = (h * aspect(item as string) * 9) / 16;
    return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
  });
function expectApart(at: ReturnType<typeof boxes>) {
  for (const [i, a] of at.entries()) {
    expect(Math.min(a.left, a.top)).toBeGreaterThanOrEqual(0);
    expect(Math.max(a.right, a.bottom)).toBeLessThanOrEqual(1);
    for (const b of at.slice(i + 1))
      expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(
        true,
      );
  }
}

describe('drawFirstFrame', () => {
  it('leaves the frame blank for a world with no models, or only stand-ins', async () => {
    const none = world([], [{ standIn: 'Abyssinian cat', size: null } as unknown as StandIn]);
    expect(await drawFirstFrame(none, new Map(), nothing)).toBe(none);
  });

  it('draws one model big, standing, in the middle', async () => {
    const { packed, files } = models(1);
    expect(await sketched(own(packed), files, nothing)).toEqual([
      {
        id: 'k1',
        item: 'class/Prop/m0',
        facing: 'front',
        pose: null,
        x: 0.5,
        y: 0.5,
        scale: 2.6667,
        flipped: false,
        layer: 0,
      },
    ]);
  });

  it('draws Backstage’s models too, after the world’s own: cast, props, then the set', async () => {
    const { packed, files } = models(1, 200, 100);
    const backstage = {
      'alice/Prop/tree': { section: 'set', aspect: 0.8 },
      'alice/Prop/chair': { section: 'props', aspect: 0.5 },
      'alice/Biped/alice': { section: 'cast', aspect: 0.4 },
    } as const;
    const cast = ['alice/Prop/tree', 'alice/Prop/chair', 'class/Prop/m0', 'alice/Biped/alice'];
    const placed = await sketched(world(packed, cast), files, from(backstage));
    expect(placed.map((s) => s.item)).toEqual([
      'class/Prop/m0',
      'alice/Biped/alice',
      'alice/Prop/chair',
      'alice/Prop/tree',
    ]);
    const aspects: Readonly<Record<string, BackstageDrawing>> = backstage;
    expectApart(boxes(placed, (id) => aspects[id]?.aspect ?? 2));
  });

  it('leaves out Backstage’s ground laid flat, and what has no sketch, but nothing else', async () => {
    const { packed, files } = models(1, 400, 10);
    const placed = await sketched(
      world(packed, [
        'class/Prop/m0',
        'alice/Prop/pond',
        'alice/Prop/new',
        'alice/Prop/river',
        'alice/Prop/tree',
        'alice/Prop/wand',
      ]),
      files,
      from({
        'alice/Prop/pond': { section: 'set', aspect: 23 },
        'alice/Prop/river': { section: 'set', aspect: 9 },
        'alice/Prop/tree': { section: 'set', aspect: 1 },
        'alice/Prop/wand': { section: 'props', aspect: 40 },
      }),
    );
    // The river has a little to see, so it's there, after what has more.
    expect(placed.map((s) => s.item)).toEqual([
      'class/Prop/m0',
      'alice/Prop/wand',
      'alice/Prop/tree',
      'alice/Prop/river',
    ]);
  });

  it.each([
    ['square', 100, 100],
    ['tall', 40, 320],
    ['long', 320, 20],
  ])('keeps %s ones on the frame and off each other, however many', async (_, width, height) => {
    for (let count = 1; count <= 30; count++) {
      const { packed, files } = models(count, width, height);
      const placed = await sketched(own(packed), files, nothing);
      expect(placed).toHaveLength(count);
      expectApart(boxes(placed, () => width / height));
    }
  });

  it('stops at the most a frame holds, and it’s the set that’s left out', async () => {
    const trees = Array.from({ length: 31 }, (_, i) => `alice/Prop/tree${i}`);
    const placed = await sketched(
      world([], [...trees, 'alice/Biped/alice']),
      new Map(),
      async (id) => ({
        section: id.includes('tree') ? 'set' : 'cast',
        aspect: 1,
      }),
    );
    expect(placed).toHaveLength(30);
    expect(placed[0]!.item).toBe('alice/Biped/alice');
  });

  it('leaves out a model whose drawing isn’t in the film', async () => {
    const { packed, files } = models(2);
    files.delete('models/m0/sketches/front.svg');
    const placed = await sketched(own(packed), files, nothing);
    expect(placed.map((s) => s.item)).toEqual(['class/Prop/m1']);
  });
});
