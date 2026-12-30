/**
 * What `ndarray-pixels` uses of `ndarray-ops`, written out. The studio's build puts this in its
 * place; `ndarray.ts` says why.
 */
import type { View } from './ndarray.ts';

/** Calls `visit` with each element's place in `out`, and in `from`, which has the same shape. */
function each(out: View, from: View, visit: (to: number, at: number) => void): void {
  const walk = (dimension: number, to: number, at: number): void => {
    if (dimension === out.shape.length) return visit(to, at);
    for (let i = 0; i < out.shape[dimension]!; i++)
      walk(dimension + 1, to + i * out.stride[dimension]!, at + i * from.stride[dimension]!);
  };
  walk(0, out.offset, from.offset);
}

/** Copies every element of `from` to `out`. */
export function assign(out: View, from: View): void {
  if (out.shape.length !== from.shape.length || out.shape.some((n, i) => n !== from.shape[i]))
    throw new Error('Arrays of different shapes can’t be copied.');
  each(out, from, (to, at) => {
    out.data[to] = from.data[at]!;
  });
}

/** Sets every element of `out` to `value`. */
export function assigns(out: View, value: number): void {
  each(out, out, (to) => {
    out.data[to] = value;
  });
}

/** As `ops.assign(…)`. Anything else of `ndarray-ops` says it isn't here, rather than `undefined`. */
export default new Proxy(
  { assign, assigns },
  {
    get(ours, name) {
      if (name in ours) return ours[name as keyof typeof ours];
      throw new Error(
        `StoryStage’s own ndarray-ops has no “${String(name)}”. Add it in apps/studio/build/ndarray-ops.ts.`,
      );
    },
  },
);
