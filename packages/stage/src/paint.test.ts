import { ENUMS } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { GROUND_TYPES } from './backdrops.ts';
import { lightness, mainLightness, paintColour, shaded } from './paint.ts';

describe('paint', () => {
  it('has a colour for every name in the Story API', () => {
    for (const name of ENUMS.Color) expect(paintColour(name), name).not.toBeNull();
  });

  it("uses Alice's colours", () => {
    expect(paintColour('orange')).toEqual({ r: 1, g: 200 / 255, b: 0 });
    expect(paintColour('brown')).toEqual({ r: 162 / 255, g: 42 / 255, b: 42 / 255 });
  });

  it('reads a #rrggbb colour', () => {
    expect(paintColour('#336699')).toEqual({ r: 0.2, g: 0.4, b: 0.6 });
    expect(paintColour('#FFFFFF')).toEqual({ r: 1, g: 1, b: 1 });
  });

  it('can be a Backstage surface', () => {
    expect(paintColour(GROUND_TYPES[0]!)).not.toBeNull();
  });

  it('refuses anything else', () => {
    for (const bad of ['', 'rainbow', '#12', '#gggggg', 'toString', 'constructor'])
      expect(paintColour(bad), bad).toBeNull();
  });
});

describe('painting plain colours', () => {
  const [blue, red, white] = [paintColour('blue')!, paintColour('red')!, paintColour('white')!];
  const wall = { r: 0.96, g: 0.26, b: 0.21 };
  const main = lightness(wall);

  it('paints the main colour as asked, and keeps lighter and darker parts so', () => {
    const [walls, trim, windows] = [wall, white, { r: 0.1, g: 0.1, b: 0.1 }].map((own) =>
      shaded(blue, own, main),
    );
    expect(walls).toEqual(blue);
    expect(trim).toEqual(white);
    expect(lightness(windows!)).toBeLessThan(lightness(blue) / 2);
    expect(lightness(windows!)).toBeGreaterThan(0);
  });

  it('is white where the main colour is painted white, not back to its own colour', () => {
    expect(shaded(white, wall, main)).toEqual(white);
    expect(shaded(white, { r: 0, g: 0, b: 0 }, main)).toEqual({ r: 0, g: 0, b: 0 });
  });

  it('keeps every colour within bounds, on a black or white model too', () => {
    const black = { r: 0, g: 0, b: 0 };
    for (const paint of [blue, red, white, black])
      for (const own of [black, wall, white])
        for (const light of [0, main, 1])
          for (const part of Object.values(shaded(paint, own, light))) {
            expect(part).toBeGreaterThanOrEqual(0);
            expect(part).toBeLessThanOrEqual(1);
          }
    expect(shaded(red, black, 0)).toEqual(red);
    expect(shaded(red, white, 1)).toEqual(red);
  });

  it('takes the largest colour as the main one, or the lightest of those nearly as large', () => {
    // The black and white cat is black; the rocket is white, though its fins have more surface.
    expect(
      mainLightness([
        { lightness: 0.02, area: 63 },
        { lightness: 0.64, area: 30 },
      ]),
    ).toBe(0.02);
    expect(
      mainLightness([
        { lightness: 0.23, area: 41 },
        { lightness: 1, area: 33 },
      ]),
    ).toBe(1);
  });
});
