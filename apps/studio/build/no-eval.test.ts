import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ndarray from './ndarray.ts';
import ops, { assign, assigns } from './ndarray-ops.ts';
import { makesCodeFromText } from './no-eval.ts';

describe('the build’s own ndarray and ndarray-ops', () => {
  /** The red, green and blue of a picture 2 across and 2 down, kept with a fourth number. */
  const picture = () =>
    ndarray(
      Uint8Array.from({ length: 16 }, (_, i) => i),
      [2, 2, 3],
      [4, 8, 1],
    );

  it('reads and writes by place, and packs the last dimension closest', () => {
    expect(picture().get(1, 1, 2)).toBe(14);
    const v = ndarray(new Uint8ClampedArray(24), [2, 3, 4]);
    expect(v.stride).toEqual([12, 4, 1]);
    v.set(1, 2, 3, 300);
    expect(v.data[23]).toBe(255);
    expect([v.dtype, ndarray(new Uint8Array(1)).dtype]).toEqual(['uint8_clamped', 'uint8']);
  });

  it('turns a view on its side, and picks a part, over the same numbers', () => {
    const side = picture().transpose(1, 0);
    expect([side.shape, side.get(1, 0, 2)]).toEqual([[2, 2, 3], picture().get(0, 1, 2)]);
    const column = picture().pick(1);
    expect([column.shape, column.get(1, 2)]).toEqual([[2, 3], 14]);
  });

  it('copies between arrays laid out differently', () => {
    const out = ndarray(new Uint8Array(12), [2, 2, 3]);
    assign(out, picture());
    expect([...out.data]).toEqual([0, 1, 2, 8, 9, 10, 4, 5, 6, 12, 13, 14]);
    expect(() => assign(ndarray(new Uint8Array(3), [1, 1, 3]), picture())).toThrow(/shapes/);
  });

  it('sets only the elements in view, such as every fourth', () => {
    const data = new Uint8Array(8);
    assigns(ndarray(data, [2], [4], 3), 255);
    expect([...data]).toEqual([0, 0, 0, 255, 0, 0, 0, 255]);
  });
});

describe('the same as the libraries they stand in for', () => {
  // The real ones, as glTF Transform finds them. Node has no security policy, so they run here.
  const from = (file: string, name: string) => createRequire(file).resolve(name);
  const backstage = join(import.meta.dirname, '../../../packages/backstage/package.json');
  const pixels = from(from(backstage, '@gltf-transform/functions'), 'ndarray-pixels');
  const load = (name: string): unknown => createRequire(pixels)(name);
  const real = {
    ndarray: load('ndarray') as typeof ndarray,
    ops: load('ndarray-ops') as { assign: typeof assign; assigns: typeof assigns },
  };
  const ours = { ndarray, ops };

  /** A picture's bytes: every value differs from its neighbours, see-through parts included. */
  const picture = (width: number, height: number, channels: number) =>
    Uint8Array.from({ length: width * height * channels }, (_, i) =>
      i % channels === 3 ? (i * 37) % 256 : (i * 7 + (i >> 5)) % 256,
    );

  /**
   * What `ndarray-pixels` does with them, both ways: a picture's bytes to a view, on its side or
   * not, and back to four bytes a pixel, with a picture of three made solid.
   */
  function there(
    lib: typeof real,
    [w, h, channels]: readonly [number, number, number],
    turned: boolean,
  ) {
    const bytes = picture(w, h, channels);
    let view = lib.ndarray(bytes, [w, h, channels], [channels, w * channels, 1], 0);
    if (turned) {
      const packed = lib.ndarray(new Uint8Array(bytes.length), [h, w, channels]);
      lib.ops.assign(packed, view.transpose(1, 0));
      view = packed.transpose(1, 0);
    }
    const out = new Uint8ClampedArray(w * h * 4);
    const four = lib.ndarray(out, [w, h, channels], [4, 4 * w, 1], 0);
    lib.ops.assign(four, view);
    if (channels === 3) lib.ops.assigns(lib.ndarray(out, [w * h], [4], 3), 255);
    const column = view.pick(w - 1);
    return {
      out: [...out],
      kinds: [view.dtype, four.dtype],
      shape: [...column.shape],
      last: column.get(h - 1, channels - 1),
    };
  }

  it.each([
    [1, 1, 4],
    [7, 3, 4],
    [16, 16, 4],
    [5, 9, 3],
    [64, 33, 3],
  ] as const)('gives the same pixels for %i by %i with %i colours', (...size) => {
    for (const turned of [false, true])
      expect(there(ours as unknown as typeof real, size, turned)).toEqual(
        there(real, size, turned),
      );
  });

  it('packs, reads and writes as the real one does', () => {
    for (const shape of [[4], [2, 3], [3, 2, 4]]) {
      const n = shape.reduce((a, b) => a * b, 1);
      const [a, b] = [ndarray(new Uint8Array(n), shape), real.ndarray(new Uint8Array(n), shape)];
      expect([...a.stride]).toEqual([...b.stride]);
      const at = shape.map((d) => d - 1);
      expect(a.set(...at, 300)).toBe(b.set(...at, 300));
      expect([...a.data]).toEqual([...b.data]);
    }
  });

  it('says what’s missing if anything else is ever used', () => {
    expect(() => (ops as unknown as { mulseq(): void }).mulseq()).toThrow(
      'StoryStage’s own ndarray-ops has no “mulseq”.',
    );
    const view = ndarray(new Uint8Array(4), [2, 2]);
    for (const name of ['hi', 'lo', 'step', 'index'] as const)
      expect(() => view[name]()).toThrow(`has no “${name}”`);
    for (const name of ['size', 'order'] as const)
      expect(() => view[name]).toThrow(`has no “${name}”`);
  });
});

describe('code made from text', () => {
  it.each([
    'Function(`P`,x)',
    "new Function('return 1')",
    'a=eval(b)',
    'return Function("a")',
    'new Function(code)',
  ])('finds %s', (code) => expect(makesCodeFromText(code)).toBe(true));
  it.each([
    'isFunction("a")',
    'x.eval(b)',
    'typeof f=="function"&&f(`a`)',
    'medieval(1)',
    'Function(e).apply(null)',
  ])('leaves %s', (code) => expect(makesCodeFromText(code)).toBe(false));
});
