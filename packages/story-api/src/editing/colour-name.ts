/**
 * The Story API colour that a colour Alice mixed is closest to, as people name them: its family
 * first, then how light or pale it is. The shortest distance between the red, green and blue numbers
 * made most greens dark grey, as the only green the Story API names is a very bright one (S5, 25 Dec
 * 2026).
 */
import { COLOR_BYTES } from '../procedures/colours.ts';

type ColorName = keyof typeof COLOR_BYTES;

const GREYS = ['black', 'darkGray', 'gray', 'lightGray', 'white'] as const;

/** `rgb` in bytes, 0 to 255. Each of the Story API's own colours gets its own name. */
export function colourNamed([r, g, b]: readonly [number, number, number]): ColorName {
  const most = Math.max(r, g, b);
  const spread = most - Math.min(r, g, b);
  const light = most / 255;
  const strong = most === 0 ? 0 : spread / most;
  // Too dark or too pale to see a colour in it: the grey that's as light.
  if (light < 0.25 || strong < 0.24) {
    const seen = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const off = (name: ColorName) => Math.abs(COLOR_BYTES[name][0] - seen);
    return GREYS.reduce((best, name) => (off(name) < off(best) ? name : best));
  }
  // Its place on the colour wheel, in degrees: red 0, green 120, blue 240.
  const turn =
    most === r ? (g - b) / spread : most === g ? 2 + (b - r) / spread : 4 + (r - g) / spread;
  const hue = (turn * 60 + 360) % 360;

  if (hue < 15 || hue >= 345) {
    // Alice's brown is a dark red with some green and blue in it. With next to none, it's red.
    if (light < 0.75) return strong > 0.78 && light >= 0.5 ? 'red' : 'brown';
    return strong < 0.6 ? 'pink' : 'red';
  }
  if (hue < 50) {
    if (light < 0.85) return 'brown';
    return strong < 0.35 ? 'pink' : 'orange';
  }
  // A dark yellow is olive, which is nearer to green.
  if (hue < 65 && light >= 0.7) return 'yellow';
  if (hue < 165) return 'green';
  if (hue < 190) return 'cyan';
  if (hue < 255) {
    if (light < 0.62) return 'darkBlue';
    // A clear sky's blue is nearer to light blue than to the strongest blue there is.
    return strong < 0.66 ? 'lightBlue' : 'blue';
  }
  if (hue < 290 || light < 0.75) return 'purple';
  return strong < 0.6 ? 'pink' : 'magenta';
}
