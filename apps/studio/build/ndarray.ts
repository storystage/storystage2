/**
 * What glTF Transform uses of `ndarray`, written out: a view of some numbers with several
 * dimensions, such as a picture's width, height and colours. The studio's build puts this in its
 * place (`vite.config.ts`), and `ndarray-ops.ts` in place of `ndarray-ops`.
 *
 * Both libraries make their code from text with `Function(...)`: `ndarray-ops` as it loads, and
 * `ndarray` at the first array. The app's security policy refuses that (`script-src 'self'
 * 'wasm-unsafe-eval'`; spec 15), so the import and Alice workers stopped as they started: no model
 * could be imported, and a film's own models showed as outlines (S4, 28 Dec 2026).
 * `no-eval-check.ts` keeps any other such code out of the build.
 */

type Numbers =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array;

/** `uint8_clamped`, `float32` and so on, as `ndarray` names a view's kind of numbers. */
const kindOf = (data: Numbers): string =>
  data instanceof Uint8ClampedArray
    ? 'uint8_clamped'
    : data.constructor.name.replace(/Array$/, '').toLowerCase();

function unwritten(name: string): never {
  throw new Error(
    `StoryStage’s own ndarray has no “${name}”. Add it in apps/studio/build/ndarray.ts.`,
  );
}

export class View {
  readonly data: Numbers;
  readonly shape: readonly number[];
  /** How far apart neighbours are in `data`, for each dimension. */
  readonly stride: readonly number[];
  /** Where the first element is in `data`. */
  readonly offset: number;

  constructor(data: Numbers, shape: readonly number[], stride: readonly number[], offset: number) {
    this.data = data;
    this.shape = shape;
    this.stride = stride;
    this.offset = offset;
  }

  get dtype(): string {
    return kindOf(this.data);
  }

  private place(at: readonly number[]): number {
    let place = this.offset;
    for (let d = 0; d < this.stride.length; d++) place += at[d]! * this.stride[d]!;
    return place;
  }

  get(...at: number[]): number {
    return this.data[this.place(at)]!;
  }

  /** Its place, dimension by dimension, then the value. */
  set(...atAndValue: number[]): number {
    const value = atAndValue[this.stride.length]!;
    this.data[this.place(atAndValue)] = value;
    return value;
  }

  /** The same numbers with the dimensions in another order; any not named stay as they are. */
  transpose(...order: number[]): View {
    const full = this.shape.map((_, d) => order[d] ?? d);
    return new View(
      this.data,
      full.map((d) => this.shape[d]!),
      full.map((d) => this.stride[d]!),
      this.offset,
    );
  }

  /** The part at these places. A dimension given a number goes; one with none, or below 0, stays. */
  pick(...at: (number | null | undefined)[]): View {
    const fixed = (d: number) => typeof at[d] === 'number' && at[d]! >= 0;
    const kept = this.shape.map((_, d) => d).filter((d) => !fixed(d));
    return new View(
      this.data,
      kept.map((d) => this.shape[d]!),
      kept.map((d) => this.stride[d]!),
      this.stride.reduce((sum, s, d) => (fixed(d) ? sum + at[d]! * s : sum), this.offset),
    );
  }

  /** The rest of `ndarray`'s own, which nothing we ship uses: each says so if that changes. */
  get size(): never {
    return unwritten('size');
  }
  get order(): never {
    return unwritten('order');
  }
  index(): never {
    return unwritten('index');
  }
  hi(): never {
    return unwritten('hi');
  }
  lo(): never {
    return unwritten('lo');
  }
  step(): never {
    return unwritten('step');
  }
}

/** A view of `data`. Without `stride`, the last dimension's neighbours are next to each other. */
export default function ndarray(
  data: Numbers,
  shape: readonly number[] = [data.length],
  stride?: readonly number[],
  offset = 0,
): View {
  let step = 1;
  const packed = shape.map(() => 0);
  for (let d = shape.length - 1; d >= 0; d--) {
    packed[d] = step;
    step *= shape[d]!;
  }
  return new View(data, shape, stride ?? packed, offset);
}
