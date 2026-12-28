import { describe, expect, it } from 'vitest';
import { ALICE_LIGHTING, ALICE_SKIES } from '@storystage/backstage';
import { BACKDROP_TEMPLATES, resolveBackdrop } from './backdrops.ts';

type Colour = ReturnType<typeof resolveBackdrop>['sky']['atmosphere'];
const hex = ({ r, g, b }: Colour) =>
  `#${[r, g, b]
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** What the stage shows for a table's ids, by the colours they're filed under. */
const shown = (table: Readonly<Record<string, string>>, part: 'sky' | 'lighting') =>
  Object.values(table).map((id) => {
    const backdrop = resolveBackdrop({ [part]: id });
    return part === 'sky'
      ? hex(backdrop.sky.atmosphere)
      : `${hex(backdrop.lighting.above)} ${hex(backdrop.lighting.below)}`;
  });

describe('ALICE_SKIES and ALICE_LIGHTING (S6, spec 19, 4.4)', () => {
  it('names only skies and lighting that look exactly as they’re filed', () => {
    expect(shown(ALICE_SKIES, 'sky')).toEqual(Object.keys(ALICE_SKIES));
    expect(shown(ALICE_LIGHTING, 'lighting')).toEqual(Object.keys(ALICE_LIGHTING));
  });

  it('has the sky and lighting of every one of Alice’s starting scenes', () => {
    for (const { name, backdrop } of BACKDROP_TEMPLATES) {
      const { sky, lighting } = resolveBackdrop(backdrop);
      expect(ALICE_SKIES[hex(sky.atmosphere)], name).toBeDefined();
      expect(ALICE_LIGHTING[`${hex(lighting.above)} ${hex(lighting.below)}`], name).toBeDefined();
    }
  });
});
