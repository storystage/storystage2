import { describe, expect, it } from 'vitest';
import { pictureSide } from './picture.ts';

const camera = (
  position: { x: number; y: number; z: number },
  rotation = { x: 0, y: 0, z: 0, w: 1 },
  fieldOfViewDegrees?: number,
) => ({
  transform: { position, rotation, scale: { x: 1, y: 1, z: 1 } },
  ...(fieldOfViewDegrees === undefined ? {} : { fieldOfViewDegrees }),
});

/** A turn about the vertical axis, as the stage's quaternions are. */
const turned = (degrees: number) => {
  const half = (degrees * Math.PI) / 360;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
};

describe("pictureSide: where an object starts in the camera's picture (spec 04 section 2.6)", () => {
  const front = camera({ x: 0, y: 1.6, z: -5 });

  it("gives board-08's scene as the stage draws it: +x on the picture's left", () => {
    expect(pictureSide(front, { x: -2, y: 0, z: 1 })).toBe('right'); // the owl
    expect(pictureSide(front, { x: 2, y: 0, z: 1 })).toBe('left'); // the cat
    expect(pictureSide(front, { x: 0, y: 0, z: 3 })).toBe('middle'); // the tree
  });

  it('splits the picture into thirds, and is out of view past its edges or behind the camera', () => {
    // At 5 m from the camera, the picture's half-width is 5 × tan(0.25) × 16/9, about 2.27 m.
    expect(pictureSide(front, { x: 0.7, y: 0, z: 0 })).toBe('middle');
    expect(pictureSide(front, { x: 0.8, y: 0, z: 0 })).toBe('left');
    expect(pictureSide(front, { x: -0.8, y: 0, z: 0 })).toBe('right');
    expect(pictureSide(front, { x: 2.2, y: 0, z: 0 })).toBe('left');
    expect(pictureSide(front, { x: 2.4, y: 0, z: 0 })).toBe('out of view');
    expect(pictureSide(front, { x: -2.4, y: 0, z: 0 })).toBe('out of view');
    expect(pictureSide(front, { x: 0, y: 0, z: -6 })).toBe('out of view');
    // Above the picture still has a side: only left and right count.
    expect(pictureSide(front, { x: 2, y: 30, z: 0 })).toBe('left');
  });

  it('follows the camera: turned to face -z, +x is on the right', () => {
    const back = camera({ x: 0, y: 1.6, z: 5 }, turned(180));
    expect(pictureSide(back, { x: -1, y: 0, z: 1 })).toBe('left');
    expect(pictureSide(back, { x: 1, y: 0, z: 1 })).toBe('right');
    // Turned to face +x, from the left of the stage: further along z is the picture's right.
    const side = camera({ x: -5, y: 1.6, z: 0 }, turned(90));
    expect(pictureSide(side, { x: 0, y: 0, z: 2 })).toBe('right');
    expect(pictureSide(side, { x: 0, y: 0, z: -2 })).toBe('left');
  });

  it("uses the camera's own field of view where it has one", () => {
    // 2.4 m across at 5 m is past the stage lens's edge, but inside a 60° lens's picture.
    expect(
      pictureSide(camera({ x: 0, y: 1.6, z: -5 }, undefined, 60), { x: 2.4, y: 0, z: 0 }),
    ).toBe('left');
    expect(pictureSide(camera({ x: 0, y: 1.6, z: -5 }, undefined, 60), { x: 1, y: 0, z: 0 })).toBe(
      'middle',
    );
  });
});
