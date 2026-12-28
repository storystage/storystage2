/** A storyboard frame drawn as the studio draws it, as one SVG, from Backstage's drawings. */
import type { PlacedSketch } from '@storystage/production';
import { BACKDROP_SKETCHES, MARKS, sketchFile, type Pose } from '@storystage/sketches';
import { STANDARD_HEIGHT } from '@storystage/staging';

export const drawingFile = (s: PlacedSketch): string | null =>
  typeof s.item !== 'string' || s.item.startsWith('backdrop/')
    ? null
    : sketchFile(s.item, s.facing, s.pose as Pose | null);

interface Shape {
  readonly width: number;
  readonly height: number;
  readonly inside: string;
}
const DRAWN: Readonly<Record<string, string>> = {
  fill: 'fill="#fff" fill-rule="evenodd"',
  detail:
    'fill="none" stroke="#000" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"',
  outline:
    'fill="none" stroke="#000" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"',
};

/** Only a drawing's lines are kept, to a whole number, so nothing else a file holds gets on a page. */
export function shapeOf(svg: string): Shape {
  const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [null, '320', '320'];
  const inside = [...svg.matchAll(/<path class="(\w+)" d="([MmLlHhVvCcSsQqTtAaZz0-9 ,.-]+)"/g)]
    .map(([, kind, d]) => {
      const short = d!.replace(/-?\d*\.\d+/g, (n) => String(Math.round(+n)));
      return `<path d="${short}" ${DRAWN[kind!] ?? DRAWN.detail}/>`;
    })
    .join('');
  return { width: +w!, height: +h!, inside };
}
const handDrawn = (id: string): Shape | null => {
  const mark = [...BACKDROP_SKETCHES, ...MARKS].find((m) => m.id === id);
  if (!mark) return null;
  const { width, height } = shapeOf(mark.svg);
  return {
    width,
    height,
    inside: (/<\/title>(.*)<\/svg>$/s.exec(mark.svg)?.[1] ?? '').replaceAll(
      'stroke-width="3"',
      'stroke-width="2" vector-effect="non-scaling-stroke"',
    ),
  };
};

const [W, H] = [1600, 900];

/** Every frame's picture, sharing each drawing between them. */
export class Drawings {
  private readonly shapes = new Map<string, { id: string; shape: Shape }>();
  /** `read` gives a drawing's file, or the drawing to use in place of one it hasn't got. */
  private readonly read: (s: PlacedSketch) => string | null;
  constructor(read: (s: PlacedSketch) => string | null) {
    this.read = read;
  }

  private shape(s: PlacedSketch): { id: string; shape: Shape } | null {
    const key = drawingFile(s) ?? String(s.item);
    const had = this.shapes.get(key);
    if (had) return had;
    const svg = drawingFile(s) ? this.read(s) : null;
    const shape = svg ? shapeOf(svg) : handDrawn(String(s.item));
    if (!shape) return null;
    const made = { id: `d${this.shapes.size + 1}`, shape };
    this.shapes.set(key, made);
    return made;
  }

  frame(sketches: readonly PlacedSketch[], label: string): string {
    const parts = [...sketches]
      .sort((a, b) => a.layer - b.layer)
      .map((s) => {
        const made = this.shape(s);
        if (!made) return '';
        const h = STANDARD_HEIGHT * s.scale * H;
        const w = (h * made.shape.width) / made.shape.height;
        const [x, y] = [s.x * W, s.y * H];
        const box = `width="${w.toFixed(0)}" height="${h.toFixed(0)}"`;
        return s.flipped
          ? `<use href="#${made.id}" ${box} transform="translate(${(x + w / 2).toFixed(0)} ${(y - h / 2).toFixed(0)}) scale(-1 1)"/>`
          : `<use href="#${made.id}" ${box} x="${(x - w / 2).toFixed(0)}" y="${(y - h / 2).toFixed(0)}"/>`;
      });
    return `<svg class="drawing" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${parts.join('')}</svg>`;
  }

  /** One drawing on its own, for the cast. */
  one(s: PlacedSketch): string {
    const made = this.shape(s);
    return made
      ? `<svg class="one" viewBox="0 0 ${made.shape.width} ${made.shape.height}" aria-hidden="true"><use href="#${made.id}" width="${made.shape.width}" height="${made.shape.height}"/></svg>`
      : '';
  }

  /** The drawings themselves, once each, for the top of the page. */
  shared(): string {
    return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${[
      ...this.shapes.values(),
    ]
      .map(
        ({ id, shape }) =>
          `<symbol id="${id}" viewBox="0 0 ${shape.width} ${shape.height}">${shape.inside}</symbol>`,
      )
      .join('')}</defs></svg>`;
  }
}
