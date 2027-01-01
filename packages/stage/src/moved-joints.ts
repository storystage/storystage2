/**
 * Joints out of their usual place (spec 25, section 2): an Alice world can start with somebody's
 * shoulder further out than their model has it. **A joint that has moved is the same as a model
 * made with that joint in another place:** what hangs from it goes with it, and every turn then
 * works as it did. How somebody stands, sits and steps goes by the model's own legs, though: a foot
 * moved down would otherwise lift them off the ground.
 */
import { jointsOf, skeletonOf } from '@storystage/backstage';
import type { JointName, Quat, StoryClass, Vec3 } from '@storystage/story-api';
import { IDENTITY_Q, add, rotate } from './math.ts';

/**
 * How far each joint is from where its model has it: in metres at the model's own size, in the axes
 * the joint has at rest, those its turns go by (`SceneObjectSetup.jointPlaces`).
 */
export type Moved = ReadonlyMap<JointName, Vec3>;
export type Parents = ReadonlyMap<JointName, JointName | null>;

/** What each joint hangs from: as the model has it, or else as its class's joints do. */
export function parentsOf(cls: StoryClass, own: Parents | undefined): Parents {
  if (own) return own;
  const skeleton = skeletonOf(cls);
  return new Map((skeleton ? jointsOf(skeleton) : []).map((d) => [d.id, d.parent]));
}

/** The joints from this one up, itself first. */
export function* upFrom(joint: JointName, parents: Parents): Generator<JointName> {
  const seen = new Set<JointName>();
  for (let j: JointName | null = joint; j && !seen.has(j); j = parents.get(j) ?? null) {
    seen.add(j);
    yield j;
  }
}

/**
 * The hips are beside the spine, not under it, as in Alice's own people: both hang from a root. So
 * the hips' own turn, or move, takes the legs alone.
 */
export const hipsApart = (parents: Parents): boolean =>
  ![...upFrom('spine' as JointName, parents)].includes('hips' as JointName);

/** Where each joint rests once some have moved, in the model's axes at scale 1. */
export function movedRest(
  rest: ReadonlyMap<JointName, Vec3>,
  facing: ReadonlyMap<JointName, Quat>,
  parents: Parents,
  moved: Moved,
): Map<JointName, Vec3> {
  return new Map(
    [...rest].map(([joint, place]) => {
      let at = place;
      for (const j of upFrom(joint, parents)) {
        const by = moved.get(j);
        if (by) at = add(at, rotate(facing.get(j) ?? IDENTITY_Q, by));
      }
      return [joint, at] as const;
    }),
  );
}
