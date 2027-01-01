/**
 * How each joint's own axes are turned in Alice, on a model that wasn't made for it (spec 25).
 *
 * The import gives The Sims 2's people one of our models. Alice's blocks still turn their joints by
 * the axes Alice has: along a limb is forward there, and up on ours, so that "turn left" bends an
 * elbow in Alice and only twists ours. With `SceneObjectSetup.jointAxes` at `'alice'`, a joint's
 * blocks go by Alice's axes, worked out here from where the model's own joints rest.
 */
import { jointName, type JointName, type Quat, type Vec3 } from '@storystage/story-api';
import {
  IDENTITY_Q,
  add,
  conjugate,
  cross,
  dot,
  length,
  lookRotation,
  mul,
  rotate,
  scale,
  sub,
  v,
} from './math.ts';
import type { Parents } from './moved-joints.ts';

const [UP, DOWN, AHEAD, BACK] = [v(0, 1, 0), v(0, -1, 0), v(0, 0, 1), v(0, 0, -1)];

/** Joints closer than this, in metres, are in one place. */
const SAME_PLACE = 1e-4;

type Rest = ReadonlyMap<JointName, Vec3>;

/**
 * Which way a joint's forward goes as the model rests, if not along its bone, and which way its up
 * leans, both in the model's axes. They're as Alice's own people have them, as S3 measured.
 */
interface Made {
  readonly forward?: Vec3;
  readonly up: Vec3;
}

/** An arm's up is square to it, seen from the front: upwards on an arm held out to the side. */
function armUp(side: string, rest: Rest): Vec3 {
  const [from, to] = [rest.get(jointName(`${side}UpperArm`)), rest.get(jointName(`${side}Hand`))];
  if (!from || !to) return UP;
  const { x, y } = sub(to, from);
  return Math.hypot(x, y) < SAME_PLACE ? UP : side === 'left' ? v(-y, x, 0) : v(y, -x, 0);
}

/** Out of the back of a hand, square to its palm; as its arm's, if it has no fingers to tell by. */
function handUp(side: string, rest: Rest): Vec3 {
  const [hand, index, little] = ['Hand', 'IndexProximal', 'LittleProximal'].map((part) =>
    rest.get(jointName(side + part)),
  );
  if (!hand || !index || !little) return armUp(side, rest);
  const out = cross(sub(index, hand), sub(little, hand));
  if (length(out) < SAME_PLACE ** 2) return armUp(side, rest);
  return side === 'left' ? out : scale(out, -1);
}

function madeFor(joint: JointName, rest: Rest): Made | null {
  const [, side = '', part = ''] = /^(left|right)(.+)$/.exec(joint) ?? [];
  if (/^(Shoulder|Foot)$/.test(part)) return { up: UP };
  if (/^(Upper|Lower)Arm$/.test(part)) return { up: armUp(side, rest) };
  if (/^(Hand|(Thumb|Index|Middle|Ring|Little).+)$/.test(part)) return { up: handUp(side, rest) };
  if (/^(Upper|Lower)Leg$/.test(part)) return { up: AHEAD };
  if (part === 'Toes' || joint === 'head') return { forward: AHEAD, up: UP };
  if (joint === 'hips') return { forward: DOWN, up: AHEAD };
  return /^(spine|chest|upperChest|neck)$/.test(joint) ? { up: BACK } : null;
}

/** Which way a joint's bone goes: to the joints that hang from it, or on from the one above. */
function boneOf(joint: JointName, rest: Rest, parents: Parents): Vec3 | null {
  const here = rest.get(joint)!;
  const on = [...rest]
    .filter(([j]) => parents.get(j) === joint)
    .reduce((sum, [, at]) => add(sum, sub(at, here)), v(0, 0, 0));
  if (length(on) > SAME_PLACE) return on;
  const above = rest.get(parents.get(joint) ?? ('' as JointName));
  const along = above && sub(here, above);
  return along && length(along) > SAME_PLACE ? along : null;
}

/** An elbow and a knee on each side: if these go along their bones, the model is made as Alice's. */
const TOLD_BY = ['leftLowerArm', 'rightLowerArm', 'leftLowerLeg', 'rightLowerLeg'].map(jointName);
/** About 35 degrees. Alice's own are within 15 or so, and everybody else's are square to it. */
const ALONG = 0.82;

/**
 * For each joint, the turn from its own axes to those Alice would have there: what's `q` in Alice's
 * axes is this, `q` and this undone in the model's. Null for a model whose joints already go as
 * Alice's do, and for one that isn't a person; a joint Alice's people don't have isn't there.
 */
export function aliceJoints(
  rest: Rest,
  turns: ReadonlyMap<JointName, Quat>,
  parents: Parents,
): ReadonlyMap<JointName, Quat> | null {
  const told = TOLD_BY.flatMap((joint) => {
    const bone = rest.has(joint) ? boneOf(joint, rest, parents) : null;
    if (!bone) return [];
    const ahead = rotate(turns.get(joint) ?? IDENTITY_Q, AHEAD);
    return [dot(ahead, bone) / length(bone)];
  });
  if (told.length === 0 || told.every((along) => along > ALONG)) return null;
  const out = new Map<JointName, Quat>();
  for (const joint of rest.keys()) {
    const made = madeFor(joint, rest);
    const forward = made && (made.forward ?? boneOf(joint, rest, parents));
    const alice = forward && lookRotation(forward, made.up);
    if (alice) out.set(joint, mul(conjugate(turns.get(joint) ?? IDENTITY_Q), alice));
  }
  return out;
}
