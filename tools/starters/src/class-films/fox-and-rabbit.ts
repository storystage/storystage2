/**
 * The Fox and the Rabbit (use case 2, ages 7 to 9): the storyboard every pair codes, the
 * teacher's answer, and Lesson 3's two bugs. D's spec: `docs/curriculum/teacher-pack/class-films.md`.
 * Two characters in every scene, each frame's facing plain from its sketch, so the check's report
 * ("The fox is facing …") is the lesson. `hop` is the rabbit's own procedure, a learner's block,
 * in the `-to-code` film too.
 *
 * Staging: the spec's code has no camera blocks, so the films have none either, and each scene is
 * seen from its own camera, as a learner's is: at z = -5, 1.6 m up, looking along +z. +x is the
 * picture's left; a turn of 180 faces the camera, 90 faces left and -90 faces right. The fox and
 * the rabbit are two and a half times their Backstage size, so they read on a projector, and keep
 * to a line 2.4 m in, so they face each other side on. They walk and run on their own legs (D's
 * spec, 26 Dec), each at its own pace: the rabbit is the quicker, so she's first to the bridge.
 * In scene 1 he comes towards the camera to a low bush, so his turn to the rabbit shows, and the
 * check finds it if it's missing; in `-bug-turn` he turns to the tree beside him, away from her.
 */
import { backstageId } from '@storystage/story-api';
import {
  call,
  count,
  own,
  play,
  speak,
  together,
  toCode,
  type Code,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const FOX = backstageId('vuena/Quadruped/fox');
const RABBIT = backstageId('sketchfab/Quadruped/rabbit');
const CARROT = backstageId('poly-google/Prop/carrot');
const BUSH = backstageId('poly-google/Prop/bush');
const TREE = backstageId('polypizza/Prop/tree');
const BRIDGE = backstageId('polypizza/Prop/footbridge');
const THUMP = 'kenney/Effect/a-soft-thump-a-fall-a-landing-1';

const [FRONT, LEFT, RIGHT] = [180, 90, -90];
const SIZE = 2.5;
/** How far in the fox and the rabbit stand, in metres from the middle of the stage. */
const LINE = 2.4;
const fox = (x: number, turn: number, z = LINE): ObjectSpec => ({
  name: 'fox',
  model: FOX,
  class: 'Quadruped',
  at: [x, 0, z],
  turn,
  scale: SIZE,
});
const rabbit = (x: number, turn: number, z = LINE): ObjectSpec => ({
  name: 'rabbit',
  model: RABBIT,
  class: 'Quadruped',
  at: [x, 0, z],
  turn,
  scale: SIZE,
});
const prop = (name: string, model: typeof TREE, x: number, z: number, scale: number, turn = 0) =>
  ({ name, model, class: 'Prop', at: [x, 0, z], turn, scale }) as ObjectSpec;

/** Which film: the teacher's answer, or one of Lesson 3's bugs. */
type Version = 'finished' | 'bug-turn' | 'bug-sound';

/** Scene 2's loop: a hop, then the thump as she lands (or, in `bug-sound`, as she takes off). */
const hops = (version: Version): Code =>
  version === 'bug-sound'
    ? count(3, play('rabbit', THUMP), own('rabbit', 'hop'))
    : count(3, own('rabbit', 'hop'), play('rabbit', THUMP));

function foxAndRabbitFilm(version: Version): StarterSpec {
  const id = version === 'finished' ? 'fox-and-rabbit' : `fox-and-rabbit-${version}`;
  return {
    id,
    title: 'The Fox and the Rabbit',
    ages: [7, 9],
    logline: 'A hungry fox wants the rabbit’s carrot, but the rabbit is too quick for him.',
    synopsis:
      'A fox finds a rabbit with a fine carrot. The rabbit hops away. They both run to the bridge, but the rabbit gets there first. The fox admits the rabbit is too quick, and they share the carrot.',
    arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
    backdrop: { template: 'grass', ground: 'grass' },
    classes: [
      {
        model: RABBIT,
        name: 'Rabbit',
        storyClass: 'Quadruped',
        procedures: [
          {
            // Up and forward, then down (the spec), with move blocks.
            name: 'hop',
            body: [
              together(
                call('this', 'move', ['up', 0.3], { duration: 0.25 }),
                call('this', 'move', ['forward', 0.6], { duration: 0.25 }),
              ),
              call('this', 'move', ['down', 0.3], { duration: 0.2 }),
            ],
          },
        ],
      },
    ],
    scenes: [
      {
        name: 'meadow',
        heading: 'The meadow, morning',
        arcPart: 'beginning',
        objects: [
          // Its leaves are well clear of the fox's way, so he never has to go round them.
          prop('tree', TREE, 3.2, 3.2, 0.5, FRONT),
          // Nearer the camera than the fox, and low: he comes towards us to it, so he must turn to
          // the rabbit before he speaks, and the check finds it if he doesn't.
          prop('bush', BUSH, 0.8, 1.8, 0.4, FRONT),
          prop('carrot', CARROT, -2.45, LINE, SIZE, FRONT),
          rabbit(-1.7, FRONT),
          fox(1.55, RIGHT, 4.4),
        ],
        start: [
          call('rabbit', 'delay', [3], {}, 'f1-1'),
          call('fox', 'walkTo', ['bush'], {}, 'f1-2'),
          call('fox', 'turnToFace', [version === 'bug-turn' ? 'tree' : 'rabbit'], {
            duration: 0.5,
          }),
          speak('fox', 1, 'f1-2'),
          call('rabbit', 'turnToFace', ['fox'], { duration: 0.75 }, 'f1-3'),
          speak('rabbit', 2, 'f1-3'),
        ],
        frames: [
          {
            name: 'f1-1',
            caption: 'A rabbit has found a fine carrot.',
            shot: 'wide',
            seconds: 3,
            sketches: [
              { object: 'bush', x: 0.35, y: 0.86, scale: 0.6 },
              { object: 'fox', x: 0.31, y: 0.68, facing: 'side', flipped: true },
              { object: 'rabbit', x: 0.75, y: 0.75, facing: 'front' },
              { object: 'carrot', x: 0.87, y: 0.8, scale: 0.5 },
            ],
          },
          {
            name: 'f1-2',
            caption: 'The fox comes to the bush and sees it.',
            shot: 'medium',
            seconds: 9,
            sketches: [
              { object: 'bush', x: 0.35, y: 0.86, scale: 0.6 },
              { object: 'fox', x: 0.28, y: 0.72, facing: 'side', flipped: true },
            ],
          },
          {
            name: 'f1-3',
            caption: 'The rabbit turns round.',
            shot: 'medium',
            seconds: 3,
            sketches: [
              { object: 'rabbit', x: 0.75, y: 0.75, facing: 'side' },
              { object: 'carrot', x: 0.87, y: 0.8, scale: 0.5 },
            ],
          },
        ],
        script: [
          { character: 'Fox', text: 'What a fine carrot, Rabbit.', frame: 'f1-2' },
          { character: 'Rabbit', text: "It's mine, Fox!", frame: 'f1-3' },
        ],
      },
      {
        name: 'chase',
        heading: 'The meadow, midday',
        arcPart: 'middle',
        objects: [
          prop('tree', TREE, 2, 10, 0.6, FRONT),
          // At the right edge, behind the way they run, so they stop short of it.
          prop('bridge', BRIDGE, -3.6, 3.5, 0.8, FRONT),
          rabbit(0.75, LEFT, 2.1),
          fox(2.7, RIGHT, 4.9),
        ],
        start: [
          speak('rabbit', 1, 'f2-1'),
          call('rabbit', 'turnToFace', ['bridge'], { duration: 0.5 }),
          hops(version),
          speak('fox', 2, 'f2-2'),
          together(call('fox', 'runTo', ['bridge']), call('rabbit', 'runTo', ['bridge'])),
        ],
        frames: [
          {
            name: 'f2-1',
            caption: 'The rabbit hops away, three hops.',
            shot: 'wide',
            seconds: 6,
            sketches: [
              { object: 'fox', x: 0.08, y: 0.78, facing: 'side', flipped: true },
              { object: 'rabbit', x: 0.58, y: 0.75, facing: 'side', flipped: true },
              { object: 'bridge', x: 0.89, y: 0.65 },
            ],
          },
          {
            name: 'f2-2',
            caption: 'They both run to the bridge. The rabbit gets there first.',
            shot: 'wide',
            seconds: 8,
            sketches: [
              { object: 'fox', x: 0.47, y: 0.78, facing: 'side', flipped: true },
              { object: 'rabbit', x: 0.64, y: 0.75, facing: 'side', flipped: true },
              { object: 'bridge', x: 0.89, y: 0.65 },
            ],
          },
        ],
        script: [
          { character: 'Rabbit', text: 'Catch me if you can!', frame: 'f2-1' },
          { character: 'Fox', text: 'Wait for me!', frame: 'f2-2' },
        ],
      },
      {
        name: 'bridge',
        heading: 'The bridge, afternoon',
        arcPart: 'end',
        objects: [
          prop('bridge', BRIDGE, 0, 5.5, 1.2, FRONT),
          prop('tree', TREE, -5, 10, 0.6),
          fox(1.3, FRONT),
          rabbit(-1.3, FRONT),
          // In front of the rabbit, so it passes her on its way to the middle.
          prop('carrot', CARROT, -2.2, 1.8, SIZE, FRONT),
        ],
        start: [
          together(
            call('fox', 'turnToFace', ['rabbit'], { duration: 0.75 }, 'f3-1'),
            call('rabbit', 'turnToFace', ['fox'], { duration: 0.75 }),
          ),
          speak('fox', 1, 'f3-1'),
          speak('rabbit', 2, 'f3-1'),
          call('carrot', 'moveToward', ['fox', 2.2], { duration: 1.5 }, 'f3-2'),
          together(
            call('fox', 'turnToFace', ['camera'], { duration: 0.75 }),
            call('rabbit', 'turnToFace', ['camera'], { duration: 0.75 }),
          ),
          call('this', 'fadeToBlack'),
        ],
        frames: [
          {
            name: 'f3-1',
            caption: 'The fox and the rabbit face each other.',
            shot: 'medium',
            seconds: 6,
            sketches: [
              { object: 'fox', x: 0.31, y: 0.75, facing: 'side', flipped: true },
              { object: 'rabbit', x: 0.69, y: 0.75, facing: 'side' },
            ],
          },
          {
            name: 'f3-2',
            caption: 'They share the carrot.',
            shot: 'wide',
            seconds: 3,
            sketches: [
              { object: 'fox', x: 0.31, y: 0.75, facing: 'front' },
              { object: 'carrot', x: 0.5, y: 0.82, scale: 0.5 },
              { object: 'rabbit', x: 0.69, y: 0.75, facing: 'front' },
            ],
          },
        ],
        script: [
          { character: 'Fox', text: "You're too quick for me, Rabbit.", frame: 'f3-1' },
          { character: 'Rabbit', text: "Then let's share the carrot.", frame: 'f3-1' },
        ],
      },
    ],
  };
}

export const foxAndRabbit = foxAndRabbitFilm('finished');
export const foxAndRabbitToCode = toCode(foxAndRabbit, 'fox-and-rabbit-to-code');
export const foxAndRabbitBugTurn = foxAndRabbitFilm('bug-turn');
export const foxAndRabbitBugSound = foxAndRabbitFilm('bug-sound');
