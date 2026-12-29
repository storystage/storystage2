import { describe, expect, it } from 'vitest';
import {
  isProgress,
  PROGRESS_LIMIT,
  progressBytes,
  progressIn,
  type Progress,
} from './progress.ts';

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const place: Progress = {
  film: '0123456789abcdef0123456789abcdef',
  scene: 3,
  values: { scorevar: 12.5, haskeyvar: true },
  places: { doorvar1: 1 },
};

describe('where somebody had got to (spec 05 section 6.8)', () => {
  it('reads back what it wrote', () => {
    expect(progressIn(progressBytes(place))).toEqual(place);
  });

  // No words anybody typed can be in one, whatever hands it over.
  it.each<[string, unknown]>([
    ['words as a value', { ...place, values: { namevar1: 'Ava' } }],
    ['words as a place', { ...place, places: { namevar1: 'Ava' } }],
    ['words as a variable', { ...place, values: { 'Ava Smith': 1 } }],
    ['a list as a value', { ...place, values: { namevar1: ['Ava'] } }],
    ['words as the scene', { ...place, scene: 'The cave' }],
    ['words as the film', { ...place, film: 'Ava and the cave' }],
    ['anything more', { ...place, name: 'Ava' }],
    ['nothing for a value', { ...place, values: { namevar1: null } }],
    ['a value past counting', { ...place, values: { scorevar: Infinity } }],
    ['a value that isn’t a number', { ...place, values: { scorevar: NaN } }],
    ['a scene before the first', { ...place, scene: -1 }],
    ['half a scene', { ...place, scene: 0.5 }],
    ['half a place', { ...place, places: { doorvar1: 0.5 } }],
    ['a missing part', { film: place.film, scene: 0, values: {} }],
    ['a list', [place]],
    ['nothing', null],
  ])('refuses %s', (_name, value) => {
    expect(isProgress(value)).toBe(false);
    expect(() => progressBytes(value as Progress)).toThrow(
      expect.objectContaining({ code: 'invalid' }),
    );
    if (value && !Array.isArray(value))
      expect(progressIn(bytes({ version: 1, ...value }))).toBeNull();
  });

  it.each<[string, Uint8Array]>([
    ['cut short', progressBytes(place).slice(0, 40)],
    ['empty', new Uint8Array()],
    ['nothing in it', bytes(null)],
    ['a list', bytes([])],
    ['of a later version', bytes({ version: 2, ...place })],
    ['with no version', bytes(place)],
  ])('is as if there were none when the file is %s', (_name, file) => {
    expect(progressIn(file)).toBeNull();
  });

  it('holds no more than its limit', () => {
    const values = Object.fromEntries(
      Array.from({ length: 4000 }, (_, i) => [`v${String(i).padStart(9, '0')}`, 1 / 3]),
    );
    expect(() => progressBytes({ ...place, values })).toThrow(
      expect.objectContaining({ code: 'too_big' }),
    );
    const padded = new Uint8Array(PROGRESS_LIMIT + 1).fill(0x20);
    padded.set(progressBytes(place));
    expect(progressIn(padded)).toBeNull();
  });
});
