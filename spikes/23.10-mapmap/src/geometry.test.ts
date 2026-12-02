import { describe, expect, test } from 'vitest';
import { facesProjector, project, texturePixels, type Projector } from './geometry.ts';

// Spike 23.1's box and its projector, with a 16:9 picture.
const projector: Projector = {
  position: [-0.5, 2.0, -2.8],
  target: [0, 0.5, 0],
  fov: 0.7,
  width: 1920,
  height: 1080,
};
const front = [
  [-0.5, 0, -0.5],
  [0.5, 0, -0.5],
  [0.5, 1, -0.5],
  [-0.5, 1, -0.5],
] as const;
const back = [
  [0.5, 0, 0.5],
  [-0.5, 0, 0.5],
  [-0.5, 1, 0.5],
  [0.5, 1, 0.5],
] as const;

describe('a face in the projector picture', () => {
  test('the point aimed at is the middle of the picture', () => {
    const [x, y] = project(projector, projector.target)!;
    expect(x).toBeCloseTo(960, 6);
    expect(y).toBeCloseTo(540, 6);
  });
  test('left stays left and up stays up', () => {
    const [x0, y0] = project(projector, front[0])!;
    const [x1] = project(projector, front[1])!;
    const [, y3] = project(projector, front[3])!;
    expect(x0).toBeLessThan(x1);
    expect(y3).toBeLessThan(y0);
  });
  test('a point behind the projector has no place', () => {
    expect(project(projector, [-0.5, 2.0, -4])).toBeNull();
  });
  test('the front faces the projector and the back does not', () => {
    expect(facesProjector(projector, front)).toBe(true);
    expect(facesProjector(projector, back)).toBe(false);
  });
  test("a face's corners in the texture: the picture's top row is v = 1", () => {
    expect(texturePixels([0, 0, 0.5, 0.25], 1024)).toEqual([
      [0, 1024],
      [512, 1024],
      [512, 768],
      [0, 768],
    ]);
  });
});
