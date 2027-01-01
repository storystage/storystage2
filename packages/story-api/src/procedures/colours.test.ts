import { describe, expect, it } from 'vitest';
import { colourFromCode, isMixedColour } from './colours.ts';

describe('a colour’s code, as somebody types it', () => {
  it('is taken with or without the #, in capitals or not, with six characters or three', () => {
    for (const typed of ['#3A7BD5', '3a7bd5', ' #3a7Bd5 '])
      expect(colourFromCode(typed)).toBe('#3a7bd5');
    expect(colourFromCode('#39C')).toBe('#3399cc');
    expect(isMixedColour(colourFromCode('39c')!)).toBe(true);
  });

  it('is nothing else', () => {
    for (const typed of ['', '#', '#12345', '#1234567', '#12345g', 'red', '##123456', '#12 34 56'])
      expect(colourFromCode(typed), typed).toBeNull();
  });
});
