/**
 * What a paint looks like: a name from the Story API's `Color` list, a `#rrggbb` colour, or a
 * Backstage surface. The named colours are Alice's, from the Story API (`COLOR_BYTES`).
 *
 * A paint tints a surface with a picture, as in Alice, so white leaves it as it was made. On plain
 * colours a tint comes out nearly black (red on a green tree), so there the model's main colour
 * becomes the paint, and its lighter and darker parts stay lighter and darker: a barn painted blue
 * keeps its white trim and dark windows (the owner's choice, 24 December 2026).
 */
import { COLOR_BYTES, type BackstageId } from '@storystage/story-api';
import { groundColour, type Colour } from './backdrops.ts';

const bytes = (r: number, g: number, b: number): Colour => ({ r: r / 255, g: g / 255, b: b / 255 });

/** The colour of a paint, or null if there's no such paint. */
export function paintColour(paint: string): Colour | null {
  if (Object.hasOwn(COLOR_BYTES, paint)) {
    const [r, g, b] = COLOR_BYTES[paint as keyof typeof COLOR_BYTES];
    return bytes(r, g, b);
  }
  if (/^#[0-9a-f]{6}$/i.test(paint)) {
    const n = parseInt(paint.slice(1), 16);
    return bytes((n >> 16) & 255, (n >> 8) & 255, n & 255);
  }
  return groundColour(paint as BackstageId);
}

/** How light a colour looks, from 0 to 1. */
export const lightness = ({ r, g, b }: Colour): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** One of a model's colours: how light it is, and how much of the model it covers. */
export interface Patch {
  readonly lightness: number;
  readonly area: number;
}

/**
 * Colours covering at least this much of what the largest one does could each be called the main
 * one. The rocket's red fins have a little more surface than its white body.
 */
const NEARLY_AS_LARGE = 0.75;

/**
 * How light a model's main colour is: the one covering over half of it, or else the lightest of
 * the largest and those nearly as large.
 */
export function mainLightness(patches: readonly Patch[]): number {
  const all = patches.reduce((sum, p) => sum + p.area, 0);
  const largest = patches.reduce((a, b) => (b.area > a.area ? b : a));
  if (largest.area > all / 2) return largest.lightness;
  const large = patches.filter((p) => p.area >= NEARLY_AS_LARGE * largest.area);
  return Math.max(...large.map((p) => p.lightness));
}

/**
 * A plain colour painted over, on a model whose main colour is `main` light. The main colour
 * becomes the paint, darker ones a darker paint, and lighter ones go towards white.
 */
export function shaded(paint: Colour, own: Colour, main: number): Colour {
  const light = lightness(own);
  if (light <= main) {
    const k = main > 0 ? light / main : 1;
    return { r: paint.r * k, g: paint.g * k, b: paint.b * k };
  }
  const k = Math.min(1, (light - main) / (1 - main));
  const mix = (from: number) => from + (1 - from) * k;
  return { r: mix(paint.r), g: mix(paint.g), b: mix(paint.b) };
}
