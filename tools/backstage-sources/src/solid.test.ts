import { expect, it } from 'vitest';
import { solidOutside } from './solid.ts';

it('stops at a solid part outside its model, and lets one a hair over pass', () => {
  const positions = new Float32Array([-0.14, 0, -0.11, 1.06, 2.2, 0.11, 0.5, 1, 0]);
  const at = (x: number, y: number, z: number) => ({ x, y, z });
  const post = { min: at(-0.14, 0, -0.11), max: at(0.01, 2.205, 0.11) };
  expect(solidOutside([post], positions)).toBeNull();
  expect(solidOutside([post, { ...post, max: at(0.01, 220, 0.11) }], positions)).toBe(
    'solid part 2 is outside the model.',
  );
  expect(solidOutside([{ ...post, min: at(-0.3, 0, -0.11) }], positions)).toMatch(/part 1/);
});
