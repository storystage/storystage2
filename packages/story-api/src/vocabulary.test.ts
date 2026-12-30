import { describe, expect, it } from 'vitest';
import {
  ANIMATION_STYLES,
  MICROS_PER_SECOND,
  backstageId,
  ease,
  micros,
  modelKeyOf,
  originHeight,
  sameModel,
  type BackstageId,
  type StandIn,
} from './index.ts';

describe('micros', () => {
  it('rounds to whole microseconds, so sums of durations never drift', () => {
    expect(micros(0.1) + micros(0.2)).toBe(micros(0.3));
    expect(micros(1)).toBe(MICROS_PER_SECOND);
    expect(Number.isInteger(micros(1 / 3))).toBe(true);
  });
});

describe('ease', () => {
  it.each(ANIMATION_STYLES)('%s starts at 0, ends at 1 and never goes backwards', (style) => {
    expect(ease(style, 0)).toBe(0);
    expect(ease(style, 1)).toBe(1);
    expect(ease(style, -1)).toBe(0);
    expect(ease(style, 2)).toBe(1);
    let last = 0;
    for (let i = 1; i <= 100; i++) {
      const v = ease(style, i / 100);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });

  it('matches the names: gentle ends are slow, abrupt ends are not', () => {
    expect(ease('beginAndEndGently', 0.5)).toBe(0.5);
    expect(ease('beginAndEndGently', 0.1)).toBeLessThan(0.1);
    expect(ease('beginGentlyAndEndAbruptly', 0.1)).toBeLessThan(0.1);
    expect(ease('beginAbruptlyAndEndGently', 0.1)).toBeGreaterThan(0.1);
    expect(ease('beginAndEndAbruptly', 0.1)).toBeCloseTo(0.1);
  });
});

describe('simple shapes and 3D text as stand-ins (format 1.21.0)', () => {
  it('tells a shape from a learner’s own stand-in with its label, whatever their sizes', () => {
    const own = { standIn: 'Ball' };
    const ball = { standIn: 'Ball', shape: 'ball' };
    const size = { x: 2, y: 2, z: 2 };
    const same: [BackstageId | StandIn, BackstageId | StandIn, boolean][] = [
      [own, own, true],
      [own, ball, false],
      [ball, { ...ball, size }, true],
      [ball, { standIn: 'Moon', shape: 'ball' }, false],
      [backstageId('a/Prop/ball'), ball, false],
      [backstageId('a/Prop/ball'), backstageId('a/Prop/ball'), true],
      [{ standIn: 'ball:Ball' }, ball, false],
    ];
    for (const [a, b, alike] of same) {
      expect(sameModel(a, b)).toBe(alike);
      expect(modelKeyOf(a) === modelKeyOf(b)).toBe(alike);
    }
  });

  it('knows how far a shape’s origin is above its underside', () => {
    const size = { x: 4, y: 3, z: 4 };
    expect(originHeight({ standIn: 'Ball', shape: 'ball', size })).toBe(1.5);
    expect(originHeight({ standIn: 'Ball', shape: 'ball' })).toBe(0.5);
    expect(originHeight({ standIn: 'Hoop', shape: 'ring', size })).toBe(1.5);
    expect(originHeight({ standIn: 'Plate', shape: 'disc', size })).toBe(0.005);
    for (const shape of ['box', 'cylinder', 'cone', 'billboard', 'text', 'pyramid', undefined])
      expect(originHeight({ standIn: 'Thing', size, ...(shape ? { shape } : {}) })).toBe(0);
    expect(originHeight(backstageId('a/Prop/ball'))).toBe(0);
  });
});
