import { Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.js';
import { Scene } from '@babylonjs/core/scene.js';
import { describe, expect, it } from 'vitest';
import { v } from '../math.ts';
import { headlessEngine } from './headless.ts';
import { ModelTops } from './tops.ts';

describe('what’s on top of a model', () => {
  it('is its highest surface at each place, or nothing in a gap', () => {
    const scene = new Scene(headlessEngine());
    const seat = CreateBox('seat', { width: 1, height: 0.1, depth: 1 }, scene);
    seat.position.y = 0.45;
    const back = CreateBox('back', { width: 1, height: 1, depth: 0.1 }, scene);
    back.position.set(0, 0.5, -0.45);
    // Turned about the way up, it covers the same places.
    seat.rotationQuaternion = Quaternion.RotationYawPitchRoll(Math.PI / 2, 0, 0);
    const places = [v(0.1, 0, 0.2), v(0, 0, 0), v(0, 0, -0.45), v(0, 0, 0.7)];
    const tops = new ModelTops([seat, back], places);
    // Where it's moved to later doesn't matter.
    for (const mesh of [seat, back]) mesh.position.y += 3;
    const [front, middle, behind, beyond] = tops.heights();
    expect(front).toBeCloseTo(0.5, 6);
    expect(middle).toBeCloseTo(0.5, 6);
    expect(behind).toBeCloseTo(1, 6);
    expect(beyond).toBeNull();
    expect(tops.heights()).toBe(tops.heights());
  });

  it('follows a slope', () => {
    const scene = new Scene(headlessEngine());
    const slope = CreateGround('slope', { width: 2, height: 2 }, scene);
    slope.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, 0, Math.PI / 4);
    const [low, high] = new ModelTops([slope], [v(-0.5, 0, 0), v(0.5, 0, 0)]).heights();
    expect(high! - low!).toBeCloseTo(1, 5);
  });
});
