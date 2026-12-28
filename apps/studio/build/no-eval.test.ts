import { describe, expect, it } from 'vitest';
import ndarray from './ndarray.ts';
import { assign, assigns } from './ndarray-ops.ts';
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
