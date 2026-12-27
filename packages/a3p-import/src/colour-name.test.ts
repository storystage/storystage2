import { COLOR_BYTES } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { colourNamed } from './colour-name.ts';

describe('the name nearest to a colour Alice mixed (spec 19, 5.3)', () => {
  it('gives each of the Story API’s colours its own name', () => {
    for (const [name, rgb] of Object.entries(COLOR_BYTES)) expect(colourNamed(rgb)).toBe(name);
  });

  it.each([
    ['a leaf green', [77, 153, 51], 'green'],
    ['a dark green', [0, 100, 0], 'green'],
    ['olive', [128, 128, 0], 'green'],
    ['a pale green', [144, 238, 144], 'green'],
    ['teal', [0, 128, 128], 'cyan'],
    ['sky blue', [135, 206, 235], 'lightBlue'],
    ['a pale sky blue', [173, 216, 230], 'lightBlue'],
    ['a clear sky blue', [97, 161, 255], 'lightBlue'],
    ['a strong blue', [30, 90, 255], 'blue'],
    ['navy', [25, 25, 112], 'darkBlue'],
    ['violet', [148, 0, 211], 'purple'],
    ['hot pink', [255, 105, 180], 'pink'],
    ['saddle brown', [139, 69, 19], 'brown'],
    ['tan', [210, 180, 140], 'brown'],
    ['a strong orange', [255, 127, 0], 'orange'],
    ['tomato red', [255, 99, 71], 'red'],
    ['a strong dark red', [190, 0, 0], 'red'],
    ['brick red', [178, 34, 34], 'red'],
    ['a very dark red', [90, 10, 10], 'brown'],
    ['a dull dark red', [150, 60, 55], 'brown'],
    ['khaki', [240, 230, 140], 'yellow'],
    ['beige', [245, 245, 220], 'white'],
    ['slate grey', [112, 128, 144], 'gray'],
    ['nearly black', [10, 12, 8], 'black'],
  ] as const)('keeps %s in its family', (_, rgb, name) => {
    expect(colourNamed(rgb)).toBe(name);
  });
});
