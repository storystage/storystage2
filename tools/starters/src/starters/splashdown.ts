/**
 * Splashdown (ages 9 to 13). An astronaut leaves the Moon in the lunar module with three moon
 * rocks, meets the command module in space, climbs across and comes home in it, splashing down in
 * the sea. Blocks: speak line, say, turn to face, walk to, move toward, ride on, change opacity,
 * move, resize, count up to, do together, a scene variable with "while" and "set", and follow,
 * medium, wide and two-shots. Learning: the Apollo missions (a lunar module to and from the Moon's
 * surface, a command module there and back); repetition (count up to); a countdown (a variable
 * changed in a loop); scale and distance.
 *
 * Apollo came home from the Moon, not past the planets, so the planets are seen far away, not
 * flown past. The lunar module was left behind in space. A craft with the astronaut inside it
 * speaks for the astronaut.
 *
 * Staging: as the Owl's (tools/starters/README.md). Three backdrops: the Moon, space (the Moon's
 * sky and light with no ground) and the sea. Things are their Backstage sizes but for the moon
 * rocks, twice theirs so they read beside the astronaut, and the planets, which are far away.
 */
import { backstageId } from '@storystage/story-api';
import {
  allAlong,
  call,
  count,
  greater,
  join,
  minus,
  set,
  together,
  whileTrue,
  voiced,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const ASTRONAUT = backstageId('osa/Biped/astronaut');
const CAPSULE = backstageId('smithsonian/Transport/apollo-11-command-module');
const LANDER = backstageId('nasa/Transport/apollo-lunar-module');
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
    'An astronaut packs three moon rocks and climbs into the lunar module. After a countdown it lifts off, and in space it meets the command module. The astronaut climbs across, and the command module heads for home, with the planets far away and Earth growing bigger and bigger. It splashes down in the sea, and a boat comes to meet it.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  pictureAt: 30,
  backdrop: { template: 'moon', ground: 'moon' },
  voices: { 'astronaut, lander, capsule': 'woman' },
  scenes: [
    {
      name: 'moon',
      heading: 'The Moon',
      // The astronaut's own breathing, from climbing in until the sea. There's no air on the Moon or
      // in space to carry a rocket's roar, so this is what the astronaut hears.
      background: [
        { ...allAlong('freesound/Effect/breathing-in-a-spacesuit', 15.812, 0.175), start: 12.3 },
      ],
      arcPart: 'beginning',
      variables: [{ name: 'seconds', type: 'Number', value: 5 }],
      objects: [
        { name: 'lander', model: LANDER, class: 'Transport', at: [-2.5, 0, 7], turn: 180 },
        { name: 'astronaut', model: ASTRONAUT, class: 'Biped', at: [1.2, 0, 3], turn: 180 },
        { name: 'rock', model: rock(1), class: 'Prop', at: [1.7, 0, 2.7], scale: 2 },
        { name: 'rock2', model: rock(2), class: 'Prop', at: [2.1, 0, 3.1], scale: 2 },
        { name: 'rock3', model: rock(5), class: 'Prop', at: [1.9, 0, 2.4], scale: 2 },
        { name: 'earth', model: planet('earth'), class: 'Prop', at: [12, 16, 80] },
      ],
      markers: [{ name: 'byTheLander', at: [-0.74, 0, 5.09] }],
      start: [
        call('camera', 'frameShot', ['medium', 'astronaut'], {}, 'f1-1'),
        voiced('astronaut', 'Three moon rocks, packed and safe.', 'f1-1'),
        voiced('astronaut', 'Time to go home!', 'f1-1'),
        call('astronaut', 'turnToFace', ['lander'], { duration: 0.75 }, 'f1-2'),
        together(
          call('rock', 'setVehicle', ['astronaut']),
          call('rock2', 'setVehicle', ['astronaut']),
          call('rock3', 'setVehicle', ['astronaut']),
        ),
        together(
          call('camera', 'frameShot', ['wide', 'lander, astronaut'], {}, 'f1-2'),
          call('astronaut', 'walkTo', ['byTheLander'], {}, 'f1-2'),
        ),
        call('astronaut', 'setVehicle', ['lander'], {}, 'f1-2'),
        together(
          call('astronaut', 'setOpacity', [0], { duration: 0.5 }),
          call('rock', 'setOpacity', [0], { duration: 0.5 }),
          call('rock2', 'setOpacity', [0], { duration: 0.5 }),
          call('rock3', 'setOpacity', [0], { duration: 0.5 }),
        ),
        call('camera', 'frameShot', ['medium', 'lander'], {}, 'f1-3'),
        voiced('lander', 'Lift-off in…', 'f1-3'),
        whileTrue(
          greater('$seconds', 0),
          call('lander', 'say', [join('', '$seconds')]),
          set('seconds', minus('$seconds', 1)),
        ),
        call('camera', 'frameShot', ['wide', 'lander'], {}, 'f1-4'),
        call('lander', 'move', ['up', 6], { duration: 4 }, 'f1-4'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'The astronaut packed the moon rocks.',
          shot: 'medium',
          seconds: 6,
          sketches: [{ object: 'astronaut', x: 0.5, y: 0.5, scale: 1.8, facing: 'front' }],
        },
        {
          name: 'f1-2',
          caption: 'The astronaut climbed into the lunar module.',
          shot: 'wide',
          seconds: 5,
          sketches: [{ object: 'lander', x: 0.65, y: 0.5, scale: 1.4 }],
        },
        {
          name: 'f1-3',
          caption: 'Five seconds to lift-off!',
          shot: 'medium',
          seconds: 8,
          sketches: [{ object: 'lander', x: 0.5, y: 0.5, scale: 1.8, facing: 'front' }],
        },
        {
          name: 'f1-4',
          caption: 'Lift-off!',
          shot: 'wide',
          seconds: 5,
          sketches: [{ object: 'lander', x: 0.5, y: 0.3, scale: 1.2, facing: 'front' }],
        },
      ],
      script: [
        { text: 'On the Moon, an astronaut packs three moon rocks to take home.' },
        { character: 'Astronaut', text: 'Three moon rocks, packed and safe.', frame: 'f1-1' },
        { character: 'Astronaut', text: 'Time to go home!', frame: 'f1-1' },
        { text: 'The astronaut climbs into the lunar module with the rocks.' },
        { character: 'Astronaut', by: 'lander', text: 'Lift-off in…', frame: 'f1-3' },
        ...['5', '4', '3', '2', '1'].map((n) => ({
          character: 'Astronaut',
          text: n,
          frame: 'f1-3',
        })),
        {
          text: 'The top half of the lunar module lifts off. Its legs and lower half stay behind on the Moon, where they still are today.',
          frame: 'f1-4',
        },
      ],
    },
    {
      name: 'space',
      heading: 'Space',
      arcPart: 'middle',
      backdrop: { template: 'moon' },
      objects: [
        { name: 'lander', model: LANDER, class: 'Transport', at: [-6, 0, 8], turn: 180 },
        { name: 'capsule', model: CAPSULE, class: 'Transport', at: [6, 1.5, 8], turn: 180 },
        { name: 'astronaut', model: ASTRONAUT, class: 'Biped', at: [-1, 1.5, 7], turn: 90 },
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
        call('astronaut', 'setOpacity', [0], { duration: 0 }, 'f2-1'),
        call('camera', 'frameShot', ['twoShot', 'lander, capsule'], {}, 'f2-1'),
        together(
          call('lander', 'moveToward', ['capsule', 3], { duration: 3 }),
          call('capsule', 'moveToward', ['lander', 3], { duration: 3 }),
        ),
        voiced('lander', 'The command module! Time to climb across.', 'f2-1'),
        call('astronaut', 'setOpacity', [1], { duration: 0.5 }, 'f2-2'),
        call('astronaut', 'moveToward', ['capsule', 1.5], { duration: 1.5 }, 'f2-2'),
        call('astronaut', 'setVehicle', ['capsule'], {}, 'f2-2'),
        call('astronaut', 'setOpacity', [0], { duration: 0.5 }, 'f2-2'),
        call('capsule', 'turnToFace', ['earth'], { duration: 1 }, 'f2-3'),
        call('camera', 'frameShot', ['follow', 'capsule'], {}, 'f2-3'),
        voiced('capsule', 'Mars, Jupiter, Saturn: all so far away!', 'f2-3'),
        count(
          3,
          together(
            call('earth', 'resize', [1.6], { duration: 1.5 }),
            call('capsule', 'move', ['forward', 8], { duration: 1.5 }),
          ),
        ),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'In space, the lunar module met the command module.',
          shot: 'twoShot',
          seconds: 8,
          sketches: [
            { object: 'capsule', x: 0.3, y: 0.5, scale: 1.2 },
            { object: 'lander', x: 0.65, y: 0.5, scale: 1.4 },
          ],
        },
        {
          name: 'f2-2',
          caption: 'The astronaut climbed across.',
          shot: 'twoShot',
          seconds: 2,
          sketches: [
            { object: 'capsule', x: 0.3, y: 0.5, scale: 1.2 },
            { object: 'lander', x: 0.65, y: 0.5, scale: 1.4 },
          ],
        },
        {
          name: 'f2-3',
          caption: 'Earth grew bigger and bigger.',
          shot: 'follow',
          seconds: 10,
          sketches: [
            { object: 'earth', x: 0.55, y: 0.35, scale: 1.6 },
            { object: 'capsule', x: 0.5, y: 0.7, scale: 1.4, facing: 'back' },
          ],
        },
      ],
      script: [
        { text: 'In space, the lunar module meets the command module.' },
        {
          character: 'Astronaut',
          by: 'lander',
          text: 'The command module! Time to climb across.',
          frame: 'f2-1',
        },
        {
          text: 'The astronaut climbs across with the rocks. The lunar module stays behind, and the command module heads for home.',
        },
        {
          character: 'Astronaut',
          by: 'capsule',
          text: 'Mars, Jupiter, Saturn: all so far away!',
          frame: 'f2-3',
        },
        { text: 'Earth grows bigger and bigger.', frame: 'f2-3' },
      ],
    },
    {
      name: 'sea',
      heading: 'The sea',
      backgroundStop: { at: 1, fadeOut: 1 },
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
        voiced('capsule', 'Splashdown!', 'f3-1'),
        call('boat', 'turnToFace', ['capsule'], {}, 'f3-2'),
        call('camera', 'frameShot', ['wide', 'capsule, boat'], {}, 'f3-2'),
        call('boat', 'moveToward', ['capsule', 6], { duration: 3 }, 'f3-2'),
        voiced('capsule', 'Welcome home, moon rocks.', 'f3-2', 2.5),
        call('this', 'fadeToBlack'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'Splashdown!',
          shot: 'follow',
          seconds: 7,
          sketches: [{ object: 'capsule', x: 0.5, y: 0.55, scale: 1.4, facing: 'back' }],
        },
        {
          name: 'f3-2',
          caption: 'A boat came to meet them.',
          shot: 'wide',
          seconds: 8,
          sketches: [
            { object: 'boat', x: 0.25, y: 0.65, facing: 'side', flipped: true },
            { object: 'capsule', x: 0.55, y: 0.55, scale: 1.4 },
          ],
        },
      ],
      script: [
        { text: 'The capsule falls through the sky and splashes down in the sea.' },
        { character: 'Astronaut', by: 'capsule', text: 'Splashdown!', frame: 'f3-1' },
        { character: 'Astronaut', by: 'capsule', text: 'Welcome home, moon rocks.', frame: 'f3-2' },
      ],
    },
  ],
};
