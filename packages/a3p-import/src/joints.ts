/**
 * Alice's own joint getters (spec 19, section 5.2): `getRightShoulder()` is a method of Alice's
 * `SBiped`, not one a world's file writes out, so it's read by its name.
 */
import { jointsOf, skeletonOf, type Skeleton } from '@storystage/backstage';
import { CLASS_MAP, type StoryClass } from '@storystage/story-api';

export type AliceJointGetter =
  /** One joint, by Alice's name for it: `RIGHT_SHOULDER`. */
  | { readonly kind: 'joint'; readonly skeleton: Skeleton; readonly alice: string }
  | { readonly kind: 'chain'; readonly chain: 'tail' | 'neck' };

/** "LeftFlap" as Alice's joint name, "LEFT_FLAP". */
export const upperSnake = (name: string) =>
  name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();

/** The joint one of Alice's classes gives for `getRightShoulder`, or null if it isn't a joint. */
export function jointGetter(aliceClass: string, method: string): AliceJointGetter | null {
  const cls = Object.hasOwn(CLASS_MAP, aliceClass) ? CLASS_MAP[aliceClass] : null;
  const skeleton = cls ? skeletonOf(cls as StoryClass) : null;
  if (!skeleton || !/^get[A-Z]/.test(method)) return null;
  if (method === 'getTailArray') return { kind: 'chain', chain: 'tail' };
  if (method === 'getNeckArray') return { kind: 'chain', chain: 'neck' };
  const name = upperSnake(method.slice(3));
  // `getTail` and `getTail1` are both the tail's first joint, TAIL_0; `getTail2` is TAIL_1.
  const numbered = /^([A-Z_]+?)(\d+)$/.exec(name);
  const tries = numbered
    ? [`${numbered[1]}_${Math.max(0, Number(numbered[2]) - 1)}`]
    : [name, `${name}_0`, `${name}_LOWER_BODY`];
  const known = new Set(jointsOf(skeleton).flatMap((j) => j.alice));
  const alice = tries.find((t) => known.has(t));
  return alice === undefined ? null : { kind: 'joint', skeleton, alice };
}
