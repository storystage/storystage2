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

/**
 * A joint's turn as Alice saves it: within the joint above it, both in Alice's axes, so it says which
 * way the joint goes and not how far it was turned. The hips and the spine both hang from the whole
 * person. With `onItself`, it's a turn of the joint from where it is instead.
 */
export interface AliceTurn {
  readonly turn: Quat;
  readonly onItself?: boolean;
}

/**
 * Somebody's saved pose, for one of our models in their place: `SceneObjectSetup.joints`. Alice saves
 * only the joints that were turned, so the rest stay as the stage stands people. `back` takes each
 * joint from there to its rest (`turnsToRest`). A joint the model hasn't got is left out, and the next
 * one is read as if it hung from the joint above: wrong for a model with no collar bones or neck, which
 * the import never picks.
 */
export function posedAsAlice(
  saved: ReadonlyMap<JointName, AliceTurn>,
  alices: ReadonlyMap<JointName, Quat>,
  turns: ReadonlyMap<JointName, Quat>,
  parents: Parents,
  back: ReadonlyMap<JointName, Quat> | null,
): ReadonlyMap<JointName, Quat> {
  const [hips, spine] = [jointName('hips'), jointName('spine')];
  const out = new Map<JointName, Quat>();
  const own = (joint: JointName) => turns.get(joint) ?? IDENTITY_Q;
  /** How a joint stands within the one above it. */
  const stands = (joint: JointName, above: JointName | null): Quat =>
    mul(
      mul(above ? conjugate(own(above)) : IDENTITY_Q, own(joint)),
      conjugate(back?.get(joint) ?? IDENTITY_Q),
    );
  // First, as the spine hangs from them on our models.
  for (const joint of [hips, ...[...saved.keys()].filter((j) => j !== hips)]) {
    const alice = alices.get(joint);
    const to = saved.get(joint);
    if (!alice || !to || !turns.has(joint)) continue;
    const above = parents.get(joint) ?? null;
    const undone = conjugate(alice);
    if (to.onItself) {
      out.set(joint, mul(mul(alice, to.turn), undone));
      continue;
    }
    let within = above && alices.get(above);
    if (joint === hips || joint === spine)
      within = above && conjugate(mul(stands(above, null), out.get(above) ?? IDENTITY_Q));
    const now = mul(mul(within ?? IDENTITY_Q, to.turn), undone);
    out.set(joint, mul(conjugate(stands(joint, above)), now));
  }
  // In Alice, turning the hips leaves the back where it was.
  const turned = out.get(hips);
  if (turned && turns.has(spine) && !out.has(spine) && parents.get(spine) === hips) {
    const held = stands(spine, hips);
    out.set(spine, mul(mul(conjugate(held), conjugate(turned)), held));
  }
  return out;
}
