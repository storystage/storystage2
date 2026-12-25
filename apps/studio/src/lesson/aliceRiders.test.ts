import { importAliceWorld } from '@storystage/a3p-import';
import { ridingAliceWorld } from '@storystage/a3p-import/testing';
import { FakeStage } from '@storystage/stage/testing';
import { objectId, type Vec3 } from '@storystage/story-api';
import { expect, it } from 'vitest';

// The Alice import and the stage, together (S1's review of #1304). The import's own tests agreed
// with its own idea of a set-up, and the stage's with the stage's, while everything that rode on
// something came in at the wrong place. `FakeStage` keeps its places with the real stage's timeline.

/** Alice's place in the scene as StoryStage has it: half a turn about Y. */
const inAlice = (x: number, y: number, z: number): Vec3 => ({ x: -x, y, z: -z });

it('stands riders in an Alice world where Alice has them, on the stage itself', async () => {
  const result = importAliceWorld(ridingAliceWorld());
  if (!result.ok) throw new Error('The world should open.');
  const { setup } = result.production.scenes[0]!;
  const stage = new FakeStage();
  await stage.load(setup);
  const stands = (id: string, place: Vec3) => {
    const { position } = stage.transform(objectId(id));
    for (const axis of ['x', 'y', 'z'] as const) expect(position[axis]).toBeCloseTo(place[axis], 5);
  };
  stands('cart', inAlice(5, 0, 0));
  stands('cat', inAlice(3, 0, 0));
  stands('hat', inAlice(3, 1, 1));
  stands('camera', inAlice(8, 0, 0));
  // The camera's ride is a block, so it goes with the cart from the start of the scene.
  expect(JSON.stringify(result.production.program)).toContain('"setVehicle"');
  expect(result.report.gaps.map((g) => g.what)).toContain('camera, riding on cart');
});
