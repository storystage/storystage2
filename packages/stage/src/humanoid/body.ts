/**
 * WP4c: a humanoid's body, from where its joints rest (`Shape.jointPlaces`): where each joint is
 * in a pose, and the pose changed to keep it on the ground, reach for a point, or look at one.
 * All in the model's axes and units, with no graphics, so both stages agree.
 */
import type { JointName, Quat, Vec3 } from '@storystage/story-api';
import { localAfter, lookTurn, reachTurns, turnBetween } from '../ik.ts';
import {
  add,
  axisTurns,
  conjugate,
  cross,
  dot,
  IDENTITY_Q,
  length,
  mul,
  rotate,
  scale,
  sub,
  unit,
  v,
} from '../math.ts';
import { HUMAN_BONES, modelTurns, slerp, type HumanPose } from './pose.ts';
import { restCorrections, tPosePlaces } from './rest.ts';

export type Hand = 'left' | 'right';

const PARENT = new Map(HUMAN_BONES.map((b) => [b.joint, b.parent]));
const J = (name: string) => name as JointName;
const HIPS = J('hips');
const FORWARD = v(0, 0, 1);
const EYES = [J('leftEye'), J('rightEye')];
/**
 * How low KayKit's clips hold the arms, in radians below level: about 29 degrees, as their idle
 * does. Out from the body, as KayKit's wide, short-armed characters need (S3, 24 Nov).
 */
export const ARMS_HELD = (29 * Math.PI) / 180;
/** An arm is lowered fully once it's this far below level, and not at all once raised this high. */
const DOWN = (10 * Math.PI) / 180;
const RAISED = (-20 * Math.PI) / 180;

/** How far forward a foot goes on a low seat, for each metre it's raised. */
const FEET_FORWARD = 0.4;
/** How far a foot is below the ground, in hips' heights, when it's raised the whole way. */
const FEET_EASE = 0.06;

/** How far eyes turn in their head, in turns: about 25 degrees. */
const EYE_LIMIT = 0.07;

/** The joints a humanoid needs for the stage to pose it. */
const NEEDED = [
  'hips',
  'spine',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftFoot',
  'rightUpperLeg',
  'rightFoot',
].map(J);

/** Where a model's joints rest once some of them have moved (`moved-joints.ts`). */
export interface MovedBody {
  readonly rest: ReadonlyMap<JointName, Vec3>;
  /** The spine hangs beside the hips, not from them, as in Alice's own people. */
  readonly hipsApart: boolean;
}

export class Body {
  readonly hipsHeight: number;
  /** How high the lowest joint rests: about an ankle's height. */
  readonly clearance: number;
  /** The lowest its arms can hang beside its body, in radians below level (`Shape.armHang`). */
  readonly armHang: number;
  /** Where its joints are in a T-pose: those that have moved, where they are now. */
  private readonly rest: ReadonlyMap<JointName, Vec3>;
  /** The same, as the model was made: what it stands, sits and steps by. */
  private readonly own: ReadonlyMap<JointName, Vec3>;
  /** Set when the hips have moved: how far, and whether that turns as the hips do. */
  private readonly hipsMoved: { readonly by: Vec3; readonly turns: boolean } | null;

  private constructor(rest: ReadonlyMap<JointName, Vec3>, armHang: number, moved?: MovedBody) {
    this.armHang = armHang;
    // Posed from a T-pose, as the rig poses it, whatever pose the model rests in (`rest.ts`).
    const straight = restCorrections(rest);
    this.own = tPosePlaces(rest, straight);
    this.rest = moved ? tPosePlaces(moved.rest, straight) : this.own;
    const by = moved && sub(moved.rest.get(HIPS)!, rest.get(HIPS)!);
    this.hipsMoved = by && length(by) > 0 ? { by, turns: moved.hipsApart } : null;
    this.hipsHeight = rest.get(HIPS)!.y;
    this.clearance = Math.min(...[...rest.values()].map((p) => p.y));
  }

  /**
   * A body for a model with humanoid joints where they should be, or null (a stand-in has none).
   * `moved` is where they are once some of them have moved.
   */
  static of(
    rest: ReadonlyMap<JointName, Vec3>,
    armHang = ARMS_HELD,
    moved?: MovedBody,
  ): Body | null {
    if (!NEEDED.every((j) => rest.has(j))) return null;
    const hips = rest.get(HIPS)!;
    const head = rest.get(J('head'))!;
    // A stand-in puts every joint in one place.
    if (!(head.y - hips.y > 0.05 && hips.y > 0.05)) return null;
    return new Body(rest, Math.max(armHang, ARMS_HELD), moved);
  }

  /** Each joint the model has, where it is in a pose. */
  places(pose: HumanPose): Map<JointName, Vec3> {
    return this.placesFrom(this.rest, pose, this.hipsMoved);
  }

  /** The same, as if none had moved: what somebody stands and sits by. */
  ownPlaces(pose: HumanPose): Map<JointName, Vec3> {
    return this.placesFrom(this.own, pose, null);
  }

  private placesFrom(
    rest: ReadonlyMap<JointName, Vec3>,
    pose: HumanPose,
    moved: Body['hipsMoved'],
  ): Map<JointName, Vec3> {
    const turns = modelTurns(pose);
    const out = new Map<JointName, Vec3>();
    const h = this.hipsHeight;
    const hips = add(this.own.get(HIPS)!, v(pose.hips.x * h, pose.hips.y * h, pose.hips.z * h));
    out.set(
      HIPS,
      moved ? add(hips, moved.turns ? rotate(turns.get(HIPS)!, moved.by) : moved.by) : hips,
    );
    for (const { joint } of HUMAN_BONES) {
      if (joint === HIPS || !rest.has(joint)) continue;
      // The nearest joint above it that the model has.
      let above = PARENT.get(joint) ?? null;
      while (above && !rest.has(above)) above = PARENT.get(above) ?? null;
      if (!above) continue;
      const offset = sub(rest.get(joint)!, rest.get(above)!);
      out.set(joint, add(out.get(above)!, rotate(turns.get(PARENT.get(joint)!)!, offset)));
    }
    return out;
  }

  /**
   * A KayKit clip's pose with the arms let hang as low as this body has room for (owner's choice,
   * 24 Nov): each arm lowered, about its shoulder's forward axis, by the room there is below where
   * KayKit holds them, but no lower than `armHang`. An arm the clip raises (a cheer) stays raised.
   */
  settleArms(pose: HumanPose): HumanPose {
    const room = this.armHang - ARMS_HELD;
    if (!(room > 0)) return pose;
    const turns = modelTurns(pose);
    const next = new Map(pose.turns);
    for (const side of ['left', 'right'] as const) {
      const upper = J(`${side}UpperArm`);
      const above = turns.get(PARENT.get(upper)!) ?? IDENTITY_Q;
      // Which way the arm points in its shoulder's axes; in a T-pose, straight out.
      const out = v(side === 'left' ? 1 : -1, 0, 0);
      const way = rotate(conjugate(above), rotate(turns.get(upper)!, out));
      const drop = Math.asin(Math.max(-1, Math.min(1, -way.y)));
      const t = Math.max(0, Math.min(1, (drop - RAISED) / (DOWN - RAISED)));
      const by = Math.min(room * t * t * (3 - 2 * t), Math.max(0, this.armHang - drop));
      if (by <= 0) continue;
      // A model faces +Z with +X on its left: the left arm hangs by a negative turn about Z.
      const lower = axisTurns(v(0, 0, 1), ((side === 'left' ? -1 : 1) * by) / (2 * Math.PI));
      next.set(upper, mul(lower, pose.turns.get(upper) ?? IDENTITY_Q));
    }
    return { turns: next, hips: pose.hips };
  }

  /** The pose lowered until its lowest joint is no higher than the lowest rests, as on the ground. */
  ground(pose: HumanPose): HumanPose {
    const lowest = Math.min(...[...this.ownPlaces(pose).values()].map((p) => p.y));
    if (lowest <= this.clearance + 1e-6) return pose;
    const drop = (lowest - this.clearance) / this.hipsHeight;
    return { turns: pose.turns, hips: v(pose.hips.x, pose.hips.y - drop, pose.hips.z) };
  }

  /**
   * The pose with both legs leaning to one side by `turns`, the feet flat and where they were, and
   * the body carried across above them: its weight on one leg, then the other.
   */
  lean(pose: HumanPose, turns: number): HumanPose {
    const model = modelTurns(pose);
    const by = axisTurns(v(0, 0, 1), turns);
    const at = this.ownPlaces(pose);
    const next = new Map(pose.turns);
    let back = v(0, 0, 0);
    for (const side of ['left', 'right'] as const) {
      const upper = J(`${side}UpperLeg`);
      const lower = J(`${side}LowerLeg`);
      const foot = J(`${side}Foot`);
      next.set(upper, localAfter(by, model.get(upper)!, model.get(HIPS)!));
      next.set(foot, mul(conjugate(mul(by, model.get(lower)!)), model.get(foot)!));
      // How far the lean takes this foot, which the hips then make up.
      const leg = sub(at.get(foot)!, at.get(upper)!);
      back = add(back, sub(leg, rotate(by, leg)));
    }
    const h = 2 * this.hipsHeight;
    return { turns: next, hips: add(pose.hips, v(back.x / h, back.y / h, back.z / h)) };
  }

  /**
   * The pose with any foot that's below the ground, at height `floor`, raised to stand on it: the
   * knees come up, and the feet go a little forward, as on a low stool. For somebody on a seat, as
   * the clip for sitting on a chair needs one as high as their own knees.
   */
  feetUp(pose: HumanPose, floor: number): HumanPose {
    const at = this.ownPlaces(pose);
    const model = modelTurns(pose);
    const next = new Map(pose.turns);
    let raised = false;
    for (const side of ['left', 'right'] as const) {
      const [upper, lower, foot, toes] = ['UpperLeg', 'LowerLeg', 'Foot', 'Toes'].map((part) =>
        J(side + part),
      ) as [JointName, JointName, JointName, JointName];
      const middle = at.get(lower);
      if (!middle) continue;
      // Each rests as high above its sole as it is above the ground when standing.
      const under = (j: JointName) =>
        at.has(j) ? floor + this.own.get(j)!.y - at.get(j)!.y : -Infinity;
      const below = Math.max(under(foot), under(toes));
      if (below <= 0) continue;
      // Standing has them a centimetre or two low, so it comes in gently as somebody sits down.
      const k = Math.min(1, below / (FEET_EASE * this.hipsHeight));
      const up = below * k * k * (3 - 2 * k);
      const limb = { root: at.get(upper)!, middle, end: at.get(foot)! };
      const target = add(limb.end, v(0, up, FEET_FORWARD * up));
      const bend = reachTurns(limb, target, add(middle, v(0, up, 0)));
      const upperNow = mul(bend.root, model.get(upper)!);
      const lowerNow = mul(bend.middle, mul(bend.root, model.get(lower)!));
      next.set(upper, mul(conjugate(model.get(PARENT.get(upper)!)!), upperNow));
      next.set(lower, mul(conjugate(upperNow), lowerNow));
      // The foot stays as flat as it was.
      next.set(foot, mul(conjugate(lowerNow), model.get(foot)!));
      raised = true;
    }
    return raised ? { turns: next, hips: pose.hips } : pose;
  }

  /**
   * The pose with any foot that's just above the ground, at height `floor`, lowered to stand on it:
   * the shins go down as straight as they need to. For somebody on a seat. Feet that couldn't reach
   * it so, as a child's on a chair, hang as they were.
   */
  feetDown(pose: HumanPose, floor: number): HumanPose {
    const at = this.ownPlaces(pose);
    const model = modelTurns(pose);
    const next = new Map(pose.turns);
    let lowered = false;
    for (const side of ['left', 'right'] as const) {
      const [lower, foot, toes] = ['LowerLeg', 'Foot', 'Toes'].map((part) => J(side + part)) as [
        JointName,
        JointName,
        JointName,
      ];
      const knee = at.get(lower);
      if (!knee) continue;
      const over = (j: JointName) =>
        at.has(j) ? at.get(j)!.y - this.own.get(j)!.y - floor : Infinity;
      const gap = Math.min(over(foot), over(toes));
      const shin = sub(at.get(foot)!, knee);
      const level = Math.hypot(shin.x, shin.z);
      // How much lower it could be: straight down from the knee.
      const most = Math.hypot(level, shin.y) + shin.y;
      if (!(gap > 0 && most > 0 && shin.y < 0)) continue;
      // Well beyond that, less and less, so that a seat a little higher never makes a jump.
      const share = Math.max(0, Math.min(1, 2 - gap / (2 * most)));
      const by = Math.min(gap, most) * share * share * (3 - 2 * share);
      if (by <= 0) continue;
      const down = shin.y - by;
      const out = Math.sqrt(Math.max(0, level * level + shin.y * shin.y - down * down)) / level;
      const turn = turnBetween(shin, v(shin.x * out, down, shin.z * out));
      const lowerNow = mul(turn, model.get(lower)!);
      next.set(lower, mul(conjugate(model.get(PARENT.get(lower)!)!), lowerNow));
      // The foot stays as flat as it was.
      next.set(foot, mul(conjugate(lowerNow), model.get(foot)!));
      lowered = true;
    }
    return lowered ? { turns: next, hips: pose.hips } : pose;
  }

  /** Where a hand is in a pose. */
  hand(pose: HumanPose, hand: Hand): Vec3 {
    return this.places(pose).get(J(`${hand}Hand`))!;
  }

  /** Where an arm hangs from in a pose. */
  shoulder(pose: HumanPose, hand: Hand): Vec3 {
    return this.places(pose).get(J(`${hand}UpperArm`))!;
  }

  /** How far an arm reaches, from its shoulder to its wrist. */
  armLength(hand: Hand): number {
    const at = (part: string) => this.rest.get(J(`${hand}${part}`))!;
    const elbow = at('LowerArm');
    return length(sub(elbow, at('UpperArm'))) + length(sub(at('Hand'), elbow));
  }

  /** The hand nearer a point, at rest. */
  nearerHand(target: Vec3): Hand {
    const d = (hand: Hand) => {
      const p = sub(this.rest.get(J(`${hand}Hand`))!, target);
      return p.x * p.x + p.y * p.y + p.z * p.z;
    };
    return d('left') <= d('right') ? 'left' : 'right';
  }

  /**
   * The pose with an arm bent to put its hand on `target`, `weight` of the way. On somebody's body,
   * the hand lies `flat`, or partly: its palm `into` them, its fingers on the way the arm goes, up and
   * across.
   */
  reach(
    pose: HumanPose,
    hand: Hand,
    target: Vec3,
    weight: number,
    on?: { readonly into: Vec3; readonly flat: number; readonly pole?: Vec3 },
  ): HumanPose {
    if (weight <= 0) return pose;
    const upper = J(`${hand}UpperArm`);
    const lower = J(`${hand}LowerArm`);
    const places = this.places(pose);
    const turns = modelTurns(pose);
    const root = places.get(upper)!;
    // The elbow bends out, down and back, as an arm does, unless it's told.
    const side = hand === 'left' ? 1 : -1;
    const h = this.hipsHeight;
    const pole = on?.pole ?? add(root, v(side * 0.4 * h, -0.6 * h, -0.5 * h));
    const limb = { root, middle: places.get(lower)!, end: places.get(J(`${hand}Hand`))! };
    const bend = reachTurns(limb, target, pole);
    const upperNow = mul(bend.root, turns.get(upper)!);
    const lowerNow = mul(bend.middle, mul(bend.root, turns.get(lower)!));
    const above = turns.get(PARENT.get(upper)!)!;
    const next = new Map(pose.turns);
    next.set(
      upper,
      slerp(pose.turns.get(upper) ?? IDENTITY_Q, mul(conjugate(above), upperNow), weight),
    );
    next.set(
      lower,
      slerp(pose.turns.get(lower) ?? IDENTITY_Q, mul(conjugate(upperNow), lowerNow), weight),
    );
    if (on) {
      // In a T-pose the fingers point straight out, and the palm faces down.
      const out = v(side, 0, 0);
      const palm = unit(on.into);
      const along = rotate(lowerNow, out);
      const flat = palm && add(along, v(-0.35 * side, 0.6, 0));
      const fingers = flat && unit(sub(flat, scale(palm, dot(flat, palm))));
      if (palm && fingers) {
        const first = turnBetween(out, fingers);
        const down = rotate(first, v(0, -1, 0));
        // The palm is square to the fingers already, so only the roll about them is left.
        const roll = Math.atan2(dot(cross(down, palm), fingers), dot(down, palm)) / (2 * Math.PI);
        const flatNow = mul(axisTurns(fingers, roll), first);
        const name = J(`${hand}Hand`);
        const own = pose.turns.get(name) ?? IDENTITY_Q;
        const to = mul(conjugate(lowerNow), flatNow);
        next.set(name, slerp(own, to, weight * on.flat));
      }
    }
    return { turns: next, hips: pose.hips };
  }

  /**
   * The pose with the head turned to face `target`, `weight` of the way, by at most `limit`
   * turns: half at the neck and half at the head. Then the eyes, if the model has them, turn the
   * rest of the way, as far as eyes go (4.6).
   */
  look(pose: HumanPose, target: Vec3, weight: number, limit: number): HumanPose {
    if (weight <= 0) return pose;
    const head = J('head');
    const neck = J('neck');
    const turns = modelTurns(pose);
    const at = this.places(pose).get(head)!;
    const facing = rotate(turns.get(head)!, FORWARD);
    const turn = slerp(IDENTITY_Q, lookTurn(at, facing, target, limit), weight);
    const half = slerp(IDENTITY_Q, turn, 0.5);
    const neckNow = mul(half, turns.get(neck)!);
    const headNow = mul(turn, turns.get(head)!);
    const next = new Map(pose.turns);
    next.set(neck, localAfter(half, turns.get(neck)!, turns.get(PARENT.get(neck)!)!));
    next.set(head, mul(conjugate(neckNow), headNow));
    return this.lookWithEyes({ turns: next, hips: pose.hips }, target, weight);
  }

  /**
   * The head tipped back `turns` (a surprise), about the model's own left-right axis, the rest
   * of the body as it was. A camera with no turn looks along +Z, so tipping back turns about -X.
   * So a surprise reads on 100Avatars' small mouths (S3's decision, as S4 suggested, 19 Nov).
   */
  tipBack(pose: HumanPose, turns: number): HumanPose {
    if (turns === 0) return pose;
    const head = J('head');
    const model = modelTurns(pose);
    const headNow = mul(axisTurns(v(1, 0, 0), -turns), model.get(head)!);
    const parent = model.get(PARENT.get(head)!) ?? IDENTITY_Q;
    const next = new Map(pose.turns);
    next.set(head, mul(conjugate(parent), headNow));
    return { turns: next, hips: pose.hips };
  }

  /** Each eye the model has turned towards `target`, `weight` of the way, within its limit. */
  private lookWithEyes(pose: HumanPose, target: Vec3, weight: number): HumanPose {
    const eyes = EYES.filter((eye) => this.rest.has(eye));
    if (eyes.length === 0) return pose;
    const turns = modelTurns(pose);
    const places = this.places(pose);
    const next = new Map(pose.turns);
    for (const eye of eyes) {
      const now = turns.get(eye)!;
      const turn = slerp(
        IDENTITY_Q,
        lookTurn(places.get(eye)!, rotate(now, FORWARD), target, EYE_LIMIT),
        weight,
      );
      next.set(eye, mul(conjugate(turns.get(PARENT.get(eye)!)!), mul(turn, now)));
    }
    return { turns: next, hips: pose.hips };
  }
}

export type { Quat };
