/**
 * `doMove`'s moves (the owner's KayKit picks and cards of 17 Dec 2026): each move's group in its
 * menu, and the stage's shared clips it plays, by the names `make-clips` gives them (S3, #1129).
 *
 * `once` plays one time through. `loop` keeps going, again and again, for `keepGoingFor`. A move
 * with both (chop, then chopping) plays `once` with no `keepGoingFor`, and `loop` with one. A move
 * with only a `loop` plays it one time through when it isn't kept going. A move with only `once`
 * plays it over `keepGoingFor`, if given, as other blocks stretch to their duration.
 */
import type { ENUMS } from './types.ts';

export type BodyMove = (typeof ENUMS)['BodyMove'][number];
export type BodyMoveGroup = 'jumps' | 'dodges' | 'exercise' | 'tools' | 'fishing' | 'other';

export interface BodyMoveDef {
  readonly group: BodyMoveGroup;
  readonly once?: string;
  readonly loop?: string;
  /** Turns the character fully visible before the clip plays: appearing from the air or ground. */
  readonly appears?: true;
}

export const BODY_MOVE_GROUPS: readonly BodyMoveGroup[] = [
  'jumps',
  'dodges',
  'exercise',
  'tools',
  'fishing',
  'other',
];

export const BODY_MOVES: Readonly<Record<BodyMove, BodyMoveDef>> = {
  jump: { group: 'jumps', once: 'jump' },
  longJump: { group: 'jumps', once: 'jumpLong' },
  dodgeForward: { group: 'dodges', once: 'dodgeForward' },
  dodgeBackward: { group: 'dodges', once: 'dodgeBackward' },
  dodgeLeft: { group: 'dodges', once: 'dodgeLeft' },
  dodgeRight: { group: 'dodges', once: 'dodgeRight' },
  pushUps: { group: 'exercise', loop: 'pushUps' },
  sitUps: { group: 'exercise', loop: 'sitUps' },
  chop: { group: 'tools', once: 'chop', loop: 'chopping' },
  dig: { group: 'tools', once: 'dig', loop: 'digging' },
  hammer: { group: 'tools', once: 'hammer', loop: 'hammering' },
  pickaxe: { group: 'tools', once: 'pickaxe', loop: 'pickaxing' },
  saw: { group: 'tools', once: 'saw', loop: 'sawing' },
  workA: { group: 'tools', once: 'workA', loop: 'workingA' },
  workB: { group: 'tools', once: 'workB', loop: 'workingB' },
  workC: { group: 'tools', once: 'workC', loop: 'workingC' },
  fishingCast: { group: 'fishing', once: 'fishingCast' },
  fishingWait: { group: 'fishing', loop: 'fishingWait' },
  fishingBite: { group: 'fishing', once: 'fishingBite' },
  fishingTug: { group: 'fishing', once: 'fishingTug' },
  fishingReel: { group: 'fishing', loop: 'fishingReel' },
  fishingStruggle: { group: 'fishing', loop: 'fishingStruggle' },
  fishingCatch: { group: 'fishing', once: 'fishingCatch' },
  appearFromAir: { group: 'other', once: 'appearFromAir', appears: true },
  appearFromGround: { group: 'other', once: 'appearFromGround', appears: true },
  throw: { group: 'other', once: 'throw' },
  useItem: { group: 'other', once: 'useItem' },
  holdA: { group: 'other', loop: 'holdA' },
  holdB: { group: 'other', loop: 'holdB' },
  holdC: { group: 'other', loop: 'holdC' },
};

/** The clip a move plays, and whether it repeats, with or without `keepGoingFor`. */
export function moveClip(move: BodyMove, keptGoing: boolean): { clip: string; repeat: boolean } {
  const def = BODY_MOVES[move];
  if (keptGoing && def.loop) return { clip: def.loop, repeat: true };
  return { clip: (def.once ?? def.loop)!, repeat: false };
}
