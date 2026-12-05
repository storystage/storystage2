/**
 * The teacher pack's class films (16.9, decision 0077), in the order of the use cases: ready-made
 * films a teacher opens with Open a film… and shares with the class. New film doesn't offer them.
 * D specifies each (`docs/curriculum/teacher-pack/class-films.md`) and checks it in the app.
 */
import type { StarterSpec } from './build.ts';
import {
  foxAndRabbit,
  foxAndRabbitBugSound,
  foxAndRabbitBugTurn,
  foxAndRabbitToCode,
} from './class-films/fox-and-rabbit.ts';
import { answerBackDemo, theGate, theGateLocalCount } from './class-films/the-gate.ts';
import { threeLittlePigs, threeLittlePigsToCode } from './class-films/three-little-pigs.ts';

export const CLASS_FILMS: readonly StarterSpec[] = [
  threeLittlePigsToCode,
  threeLittlePigs,
  foxAndRabbitToCode,
  foxAndRabbit,
  foxAndRabbitBugTurn,
  foxAndRabbitBugSound,
  answerBackDemo,
  theGateLocalCount,
  theGate,
];
