import type { BackstageItem } from '@storystage/backstage';
import type { BackstageId } from '@storystage/story-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SketchSource } from '../storyboard/sketchSource.tsx';
import { drawingOf, modelFileOf } from './aliceFrame.ts';

/** A picture that loads at this size, or fails with none. */
const pictures = (size: { width: number; height: number } | null) =>
  vi.stubGlobal(
    'Image',
    class {
      onload = () => {};
      onerror = () => {};
      naturalWidth = size?.width ?? 0;
      naturalHeight = size?.height ?? 0;
      set src(_: string) {
        queueMicrotask(() => (size ? this.onload() : this.onerror()));
      }
    },
  );
const source = (item: Partial<BackstageItem> | undefined, url: string | null): SketchSource => ({
  item: () => item as BackstageItem | undefined,
  sketch: () => url,
});
const FRONT = [{ facing: 'front', file: 'front.svg' }] as const;
const id = 'alice/Prop/boat' as BackstageId;

describe('drawingOf', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the model’s section, and its front sketch’s shape', async () => {
    pictures({ width: 320, height: 160 });
    const boat = source({ section: 'set', sketches: FRONT }, 'boat.svg');
    expect(await drawingOf(boat, id)).toEqual({ section: 'set', aspect: 2 });
    // The second time, it's known already.
    expect(await drawingOf(boat, id)).toEqual({ section: 'set', aspect: 2 });
  });

  it('is an outline’s shape when the sketch can’t be loaded', async () => {
    pictures(null);
    const lost = source({ section: 'cast', sketches: FRONT }, 'lost.svg');
    expect(await drawingOf(lost, id)).toEqual({ section: 'cast', aspect: 0.6 });
    expect(await drawingOf(source(undefined, null), id)).toEqual({ section: 'props', aspect: 0.6 });
  });

  it('is nothing for a model with no sketch from the front', async () => {
    const side = source({ section: 'set', sketches: [{ facing: 'side', file: 's.svg' }] }, null);
    expect(await drawingOf(side, id)).toBeNull();
  });
});

describe('modelFileOf', () => {
  const find = (url: string | null) => ({
    find: () => (url ? { url, joints: 'prop-only' as const } : null),
  });
  const answers = (status: number) =>
    vi.fn(() => Promise.resolve(new Response(status === 200 ? 'glTF' : null, { status })));

  it('is the model’s file, from where the stage would load it', async () => {
    const fetch = answers(200);
    const bytes = await modelFileOf(find('/backstage/boat.glb'), id, fetch);
    expect(new TextDecoder().decode(bytes!)).toBe('glTF');
    expect(fetch).toHaveBeenCalledWith('/backstage/boat.glb');
  });

  it('is a class’s own model’s bytes, with nothing fetched', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const own = (file: { bytes?: Uint8Array }) => ({
      find: () => ({ url: '', joints: 'prop-only' as const, ...file }),
    });
    const fetch = answers(200);
    expect(await modelFileOf(own({ bytes }), id, fetch)).toBe(bytes);
    expect(await modelFileOf(own({}), id, fetch)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is nothing for one that isn’t there, or can’t be read', async () => {
    expect(await modelFileOf(find(null), id, answers(200))).toBeNull();
    expect(await modelFileOf(find('/boat.glb'), id, answers(404))).toBeNull();
    expect(
      await modelFileOf(find('/boat.glb'), id, () => Promise.reject(new TypeError('offline'))),
    ).toBeNull();
  });
});
