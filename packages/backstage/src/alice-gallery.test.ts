import { describe, expect, it } from 'vitest';
import {
  ALICE_GALLERY,
  ALICE_REPLACED,
  aliceSection,
  aliceStoryClass,
  aliceWords,
  isAliceGallery,
} from './alice-gallery.ts';

describe("Alice's gallery (decision 0095)", () => {
  it('knows a gallery model by its key and its maker together', () => {
    expect(isAliceGallery('Biped/Alice', 'Laura Paoletti')).toBe(true);
    // Somebody's own model that shares a name.
    expect(isAliceGallery('Biped/Alice', 'Pip')).toBe(false);
    // Tiger's file names nobody; and a blanked maker doesn't make a gallery model anybody's own.
    expect(isAliceGallery('Quadruped/Tiger', '')).toBe(true);
    expect(isAliceGallery('Biped/Alice', '')).toBe(true);
    expect(isAliceGallery('Biped/MyRobot', '')).toBe(false);
    expect(isAliceGallery('Biped/MyRobot', 'Laura Paoletti')).toBe(false);
  });

  it('replaces only models that are in the gallery', () => {
    expect(Object.keys(ALICE_REPLACED).every((key) => ALICE_GALLERY.has(key))).toBe(true);
  });

  it('gives each folder its class, and each model its section', () => {
    expect(aliceStoryClass('MarineMammal')).toBe('Swimmer');
    expect(aliceStoryClass('Watercraft')).toBe('Transport');
    expect(aliceStoryClass('constructor')).toBe('Prop');
    expect(aliceSection('Biped', 'Alice')).toBe('cast');
    expect(aliceSection('Transport', 'Submarine')).toBe('props');
    expect(aliceSection('Prop', 'JungleTree')).toBe('set');
    expect(aliceSection('Prop', 'Treasure')).toBe('props');
  });

  it('puts its names in words', () => {
    expect(aliceWords('BigBadWolf')).toBe('big bad wolf');
    expect(aliceWords('SHORT_BROWN')).toBe('short brown');
  });
});
