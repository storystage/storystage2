/**
 * Splashdown (ages 9 to 13). An astronaut's capsule leaves the Moon with three moon rocks and
 * comes home, splashing down in the sea. Blocks: say, turn to face, move toward, ride on, change
 * opacity, move, resize, count up to, do together, a scene variable with "while" and "set", and
 * follow, medium and wide shots. Learning: repetition (count up to), a countdown (a variable
 * changed in a loop), scale and distance.
 *
 * Apollo came home from the Moon, not past the planets, so the planets are seen far away, not
 * flown past. In space the capsule speaks for the astronaut inside it.
 *
 * Staging: as the Owl's (tools/starters/README.md). Three backdrops: the Moon, space (the Moon's
 * sky and light with no ground) and the sea. Things are their Backstage sizes but for the moon
 * rocks, twice theirs so they read beside the astronaut, and the planets, which are far away.
 */
import { backstageId } from '@storystage/story-api';
import {
  call,
  count,
  greater,
  join,
  minus,
  set,
  together,
  whileTrue,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const ASTRONAUT = backstageId('osa/Biped/astronaut');
const CAPSULE = backstageId('smithsonian/Transport/apollo-11-command-module');
const planet = (name: string) => backstageId(`solar-system/Prop/${name}`);
const rock = (n: number) => backstageId(`polyhaven/Prop/moon-rock-${n}`);

/** The planets, far away across space. */
const planets: readonly ObjectSpec[] = [
  { name: 'mars', model: planet('mars'), class: 'Prop', at: [-14, 4, 45], turn: 180 },
  { name: 'jupiter', model: planet('jupiter'), class: 'Prop', at: [24, 10, 90], turn: 180 },
  { name: 'saturn', model: planet('saturn'), class: 'Prop', at: [-40, 14, 110], turn: 180 },
];

export const splashdown: StarterSpec = {
  id: 'splashdown',
  title: 'Splashdown',
  ages: [9, 13],
  logline: 'An astronaut’s capsule comes home from the Moon and splashes down on Earth.',
  synopsis:
    'An astronaut packs three moon rocks and climbs into the capsule. It lifts off and heads for home, with the planets far away and Earth growing bigger and bigger. After a countdown, the capsule splashes down in the sea, and a boat comes to meet it.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  pictureAt: 21,
  backdrop: { template: 'moon', ground: 'moon' },
  scenes: [
    {
      name: 'moon',
      heading: 'The Moon',
      arcPart: 'beginning',
      objects: [
        { name: 'capsule', model: CAPSULE, class: 'Transport', at: [-2, 0, 6], turn: 180 },
        { name: 'astronaut', model: ASTRONAUT, class: 'Biped', at: [1.2, 0, 3], turn: 180 },
        { name: 'rock', model: rock(1), class: 'Prop', at: [1.7, 0, 2.7], scale: 2 },
        { name: 'rock2', model: rock(2), class: 'Prop', at: [2.1, 0, 3.1], scale: 2 },
        { name: 'rock3', model: rock(5), class: 'Prop', at: [1.9, 0, 2.4], scale: 2 },
        { name: 'earth', model: planet('earth'), class: 'Prop', at: [12, 16, 80] },
      ],
      start: [
        call('camera', 'frameShot', ['medium', 'astronaut'], {}, 'f1-1'),
        call('astronaut', 'say', ['Three moon rocks, packed and safe.'], {}, 'f1-1'),
        call('astronaut', 'say', ['Time to go home!'], {}, 'f1-1'),
        call('astronaut', 'turnToFace', ['capsule'], {}, 'f1-2'),
        call('camera', 'frameShot', ['wide', 'capsule, astronaut'], {}, 'f1-2'),
        together(
          call('astronaut', 'moveToward', ['capsule', 2.5], { duration: 2 }),
          call('rock', 'moveToward', ['capsule', 3], { duration: 2 }),
          call('rock2', 'moveToward', ['capsule', 3], { duration: 2 }),
          call('rock3', 'moveToward', ['capsule', 3], { duration: 2 }),
        ),
        call('astronaut', 'setOpacity', [0], { duration: 0.5 }, 'f1-2'),
        call('capsule', 'move', ['up', 2.5], { duration: 3 }, 'f1-3'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'The astronaut packed the moon rocks.',
          shot: 'medium',
          seconds: 3,
          sketches: [{ object: 'astronaut', x: 0.5, y: 0.5, scale: 1.8, facing: 'front' }],
        },
        {
          name: 'f1-2',
          caption: 'The astronaut climbed into the capsule.',
          shot: 'wide',
          seconds: 3,
          sketches: [{ object: 'capsule', x: 0.65, y: 0.55, scale: 1.4 }],
        },
        {
          name: 'f1-3',
          caption: 'The capsule lifted off.',
          shot: 'wide',
          seconds: 3,
          sketches: [{ object: 'capsule', x: 0.65, y: 0.4, scale: 1.4 }],
        },
      ],
      script: [
        { text: 'On the Moon, an astronaut packs three moon rocks to take home.' },
        { character: 'Astronaut', text: 'Three moon rocks, packed and safe.', frame: 'f1-1' },
        { character: 'Astronaut', text: 'Time to go home!', frame: 'f1-1' },
        { text: 'The astronaut climbs into the capsule, and it lifts off.' },
      ],
    },
    {
      name: 'space',
      heading: 'Space',
      arcPart: 'middle',
      backdrop: { template: 'moon' },
      variables: [{ name: 'seconds', type: 'Number', value: 5 }],
      objects: [
        { name: 'capsule', model: CAPSULE, class: 'Transport', at: [0, 0, 0] },
        ...planets,
        {
          name: 'earth',
          model: planet('earth'),
          class: 'Prop',
          at: [3, -2, 60],
          turn: 180,
          scale: 0.4,
        },
        { name: 'moon', model: planet('moon'), class: 'Prop', at: [-6, -3, -30] },
      ],
      start: [
        call('camera', 'frameShot', ['follow', 'capsule'], {}, 'f2-1'),
        call('capsule', 'say', ['Mars, Jupiter, Saturn: all so far away!'], {}, 'f2-1'),
        call('capsule', 'turn', ['left', 0.02], { duration: 1 }, 'f2-2'),
        count(
          3,
          together(
            call('earth', 'resize', [1.6], { duration: 1.5 }),
            call('capsule', 'move', ['forward', 8], { duration: 1.5 }),
          ),
        ),
        call('camera', 'frameShot', ['medium', 'capsule'], {}, 'f2-3'),
        call('capsule', 'say', ['Splashdown in…'], {}, 'f2-3'),
        whileTrue(
          greater('$seconds', 0),
          call('capsule', 'say', [join('', '$seconds')]),
          set('seconds', minus('$seconds', 1)),
        ),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'Far away, the planets shone.',
          shot: 'follow',
          seconds: 3,
          sketches: [{ object: 'capsule', x: 0.5, y: 0.65, scale: 1.4, facing: 'back' }],
        },
        {
          name: 'f2-2',
          caption: 'Earth grew bigger and bigger.',
          shot: 'follow',
          seconds: 6,
          sketches: [
            { object: 'earth', x: 0.55, y: 0.35, scale: 1.6 },
            { object: 'capsule', x: 0.5, y: 0.7, scale: 1.4, facing: 'back' },
          ],
        },
        {
          name: 'f2-3',
          caption: 'Five seconds to splashdown!',
          shot: 'medium',
          seconds: 6,
          sketches: [{ object: 'capsule', x: 0.5, y: 0.5, scale: 1.8, facing: 'front' }],
        },
      ],
      script: [
        { text: 'The capsule heads home across space.' },
        { character: 'Astronaut', text: 'Mars, Jupiter, Saturn: all so far away!', frame: 'f2-1' },
        { text: 'Earth grows bigger and bigger.', frame: 'f2-2' },
        { character: 'Astronaut', text: 'Splashdown in…', frame: 'f2-3' },
        ...['5', '4', '3', '2', '1'].map((n) => ({
          character: 'Astronaut',
          text: n,
          frame: 'f2-3',
        })),
      ],
    },
    {
      name: 'sea',
      heading: 'The sea',
      arcPart: 'end',
      backdrop: { template: 'seaSurface', ground: 'ocean', fog: 0.16 },
      objects: [
        { name: 'capsule', model: CAPSULE, class: 'Transport', at: [0, 14, 8], turn: 180 },
        {
          name: 'boat',
          model: backstageId('polypizza/Transport/rowing-boat'),
          class: 'Transport',
          at: [9, 0, 12],
          turn: 250,
        },
      ],
      start: [
        call('camera', 'frameShot', ['follow', 'capsule'], {}, 'f3-1'),
        call('capsule', 'move', ['down', 14], { duration: 4 }, 'f3-1'),
        call('capsule', 'say', ['Splashdown!'], {}, 'f3-1'),
        call('boat', 'turnToFace', ['capsule'], {}, 'f3-2'),
        call('camera', 'frameShot', ['wide', 'capsule, boat'], {}, 'f3-2'),
        call('boat', 'moveToward', ['capsule', 6], { duration: 3 }, 'f3-2'),
        call('capsule', 'say', ['Welcome home, moon rocks.'], {}, 'f3-2'),
        call('this', 'fadeToBlack'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'Splashdown!',
          shot: 'follow',
          seconds: 5,
          sketches: [{ object: 'capsule', x: 0.5, y: 0.55, scale: 1.4, facing: 'back' }],
        },
        {
          name: 'f3-2',
          caption: 'A boat came to meet them.',
          shot: 'wide',
          seconds: 5,
          sketches: [
            { object: 'boat', x: 0.25, y: 0.65, facing: 'side', flipped: true },
            { object: 'capsule', x: 0.55, y: 0.55, scale: 1.4 },
          ],
        },
      ],
      script: [
        { text: 'The capsule falls through the sky and splashes down in the sea.' },
        { character: 'Astronaut', text: 'Splashdown!', frame: 'f3-1' },
        { character: 'Astronaut', text: 'Welcome home, moon rocks.', frame: 'f3-2' },
      ],
    },
  ],
};
