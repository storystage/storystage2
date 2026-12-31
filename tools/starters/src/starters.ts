/** Every story starter, in the order New film offers them (16.10). */
import type { StarterSpec } from './build.ts';
import { balloonOrBoat } from './starters/balloon-or-boat.ts';
import { grannysVisitor } from './starters/grannys-visitor.ts';
import { longship } from './starters/longship.ts';
import { missingLens } from './starters/missing-lens.ts';
import { owlAndTheKey } from './starters/owl-and-the-key.ts';
import { spaceshipTrials } from './starters/spaceship-trials.ts';
import { splashdown } from './starters/splashdown.ts';
import { underTheWaves } from './starters/under-the-waves.ts';
import { whoTookTheApple } from './starters/who-took-the-apple.ts';

export const STARTERS: readonly StarterSpec[] = [
  owlAndTheKey,
  balloonOrBoat,
  grannysVisitor,
  whoTookTheApple,
  splashdown,
  underTheWaves,
  longship,
  missingLens,
  spaceshipTrials,
];
