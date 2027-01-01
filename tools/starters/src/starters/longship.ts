/**
 * The Longship Comes Home (ages 8 to 11). A Viking crew rows home with news of a new land.
 * Blocks: count up to (the oars' strokes), move, move to along a smooth curve, do together, a
 * follow shot, speak line, wide and medium shots, fade to black. Learning: Vikings and Anglo-Saxons;
 * repetition.
 *
 * Two places: at sea, where the longship rows home and turns for the shore along a smooth curve
 * while a log boat comes out to meet it; and the beach by the longhouse, where the crew's news and
 * the gift they bring back, a tortoise brooch, come out. The crew are aboard (Backstage has no
 * Viking people), so the longship speaks for them.
 *
 * Staging: as the Owl's (tools/starters/README.md). `landing` is an invisible stand-in, a place to
 * move to on open water.
 */
import { backstageId } from '@storystage/story-api';
import {
  allAlong,
  call,
  count,
  together,
  voiced,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const LONGSHIP = backstageId('sketchfab-history/Transport/viking-longship');
const LOG_BOAT = backstageId('sketchfab-history/Transport/log-boat');
const BROOCH = backstageId('sketchfab-history/Prop/tortoise-brooch');
const rock = (n: string) => backstageId(`kaykit-forest/Prop/rock-3-${n}`);

/** The coast, seen from the sea. */
const coast: readonly ObjectSpec[] = [
  {
    name: 'cliff',
    model: backstageId('polyhaven/Prop/mossy-rock'),
    class: 'Prop',
    at: [-14, 0, 40],
    scale: 6,
  },
  { name: 'rocks', model: rock('a'), class: 'Prop', at: [4, 0, 36], scale: 6 },
  { name: 'rocks2', model: rock('f'), class: 'Prop', at: [16, 0, 42], scale: 7 },
  { name: 'rocks3', model: rock('k'), class: 'Prop', at: [-4, 0, 44], scale: 5 },
];

/** The beach by the longhouse. */
const home: readonly ObjectSpec[] = [
  {
    name: 'longhouse',
    model: backstageId('sketchfab-history/Prop/viking-longhouse'),
    class: 'Prop',
    at: [2, 0, 14],
    turn: 180,
  },
  {
    name: 'runestone',
    model: backstageId('sketchfab-history/Prop/rune-stone'),
    class: 'Prop',
    at: [-2.5, 0, 6],
    turn: 180,
  },
  { name: 'rocks', model: rock('c'), class: 'Prop', at: [-8, 0, 10], scale: 2 },
  { name: 'rocks2', model: rock('h'), class: 'Prop', at: [9, 0, 9], scale: 2.5 },
  { name: 'boulder', model: backstageId('polyhaven/Prop/boulder'), class: 'Prop', at: [-6, 0, 16] },
];

export const longship: StarterSpec = {
  id: 'longship',
  title: 'The Longship Comes Home',
  ages: [8, 11],
  logline: 'A Viking crew rows home with news of a new land.',
  synopsis:
    'A Viking longship rows home across the sea. As it turns for the shore, a log boat comes out to meet it. On the beach by the longhouse, the crew tell of a new land across the sea, and of the gift they have brought home: a tortoise brooch.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  pictureAt: 8,
  backdrop: { template: 'northwestIsland', ground: 'islandOcean', fog: 0.12 },
  voices: { longship: 'man', logboat: 'woman' },
  scenes: [
    {
      name: 'sea',
      heading: 'At sea',
      arcPart: 'beginning',
      // Wind in the sail until the ship lands. Its level is the birdsong's in Granny's Visitor, or a
      // little under: the recording is quieter than the birds', so it plays at its full volume.
      background: [{ ...allAlong('freesound/Effect/sails-flapping', 23.034, 1), carriesOn: false }],
      objects: [
        ...coast,
        {
          name: 'longship',
          model: LONGSHIP,
          class: 'Transport',
          at: [12, 0, 12],
          turn: -90,
          scale: 0.6,
        },
        {
          name: 'logboat',
          model: LOG_BOAT,
          class: 'Transport',
          // Off the longship's side as it lands: clear of its oars, not through its hull.
          at: [-22, 0, 13],
          turn: 30,
          scale: 1.5,
        },
        {
          name: 'landing',
          model: { standIn: 'landing' },
          class: 'Prop',
          at: [-4, 0, 26],
          opacity: 0,
        },
      ],
      start: [
        call('camera', 'frameShot', ['wide', 'longship'], {}, 'f1-1'),
        count(3, call('longship', 'move', ['forward', 3], { duration: 1.2 }, 'f1-1')),
        voiced('longship', 'Land ahoy! Home at last!', 'f1-1'),
        // A cut, not a move: the camera goes from the bow to the stern, and would pass through the sail.
        call('camera', 'frameShot', ['follow', 'longship'], { duration: 0 }, 'f1-2'),
        together(
          call('longship', 'moveTo', ['landing'], { duration: 5, pathStyle: 'smooth' }, 'f1-2'),
          call('logboat', 'moveToward', ['landing', 2], { duration: 5 }, 'f1-2'),
        ),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'The longship rows home: one, two, three strokes.',
          shot: 'wide',
          seconds: 7,
          // A wide shot looks at the longship's front: it rows towards us.
          sketches: [{ object: 'longship', x: 0.5, y: 0.55 }],
        },
        {
          name: 'f1-2',
          caption: 'It turns for the shore, and a log boat comes out to meet it.',
          shot: 'follow',
          seconds: 6,
          sketches: [
            { object: 'longship', x: 0.5, y: 0.6, facing: 'back' },
            { object: 'logboat', x: 0.8, y: 0.6, scale: 0.2, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: 'A Viking longship rows home across the sea.' },
        { character: 'Crew', by: 'longship', text: 'Land ahoy! Home at last!', frame: 'f1-1' },
        { text: 'The longship turns for the shore. A log boat comes out to meet it.' },
      ],
    },
    {
      name: 'home',
      heading: 'The beach by the longhouse',
      backdrop: { template: 'northwestIsland', ground: 'rockySand', fog: 0.12 },
      arcPart: 'middle',
      objects: [
        ...home,
        {
          name: 'longship',
          model: LONGSHIP,
          class: 'Transport',
          at: [7, 0, 4],
          turn: 160,
          scale: 0.6,
        },
        {
          name: 'logboat',
          model: LOG_BOAT,
          class: 'Transport',
          at: [-5, 0, 3],
          turn: 200,
          scale: 1.5,
        },
      ],
      start: [
        call('camera', 'frameShot', ['wide', 'longhouse, longship'], {}, 'f2-1'),
        voiced('longship', 'We sailed west for many days, and we found a new land!', 'f2-1'),
        voiced('logboat', 'A new land? What is it like?', 'f2-2'),
        voiced('longship', 'Green and wide, with tall trees and rivers full of fish.', 'f2-2'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'Home by the longhouse, the crew have news.',
          shot: 'wide',
          seconds: 7,
          sketches: [
            { object: 'longhouse', x: 0.45, y: 0.45, scale: 1.4 },
            { object: 'longship', x: 0.2, y: 0.7, facing: 'side' },
          ],
        },
        {
          name: 'f2-2',
          caption: 'They tell of a new land across the sea.',
          shot: 'wide',
          seconds: 9,
          sketches: [
            { object: 'longhouse', x: 0.45, y: 0.45, scale: 1.4 },
            { object: 'longship', x: 0.2, y: 0.7, facing: 'side' },
          ],
        },
      ],
      script: [
        { text: 'The longship is pulled up on the beach by the longhouse.' },
        {
          character: 'Crew',
          by: 'longship',
          text: 'We sailed west for many days, and we found a new land!',
          frame: 'f2-1',
        },
        { character: 'Fisher', by: 'logboat', text: 'A new land? What is it like?', frame: 'f2-2' },
        {
          character: 'Crew',
          by: 'longship',
          text: 'Green and wide, with tall trees and rivers full of fish.',
          frame: 'f2-2',
        },
      ],
    },
    {
      name: 'gift',
      heading: 'The rune stone',
      backdrop: { template: 'northwestIsland', ground: 'rockySand', fog: 0.12 },
      arcPart: 'end',
      objects: [
        ...home,
        {
          name: 'longship',
          model: LONGSHIP,
          class: 'Transport',
          at: [7, 0, 4],
          turn: 160,
          scale: 0.6,
        },
        { name: 'brooch', model: BROOCH, class: 'Prop', at: [-2.5, 1.1, 5.6], turn: 180, scale: 3 },
      ],
      start: [
        call('camera', 'frameShot', ['medium', 'runestone'], {}, 'f3-1'),
        voiced('longship', 'And we brought this home for the chief: a tortoise brooch.', 'f3-1'),
        call('camera', 'frameShot', ['medium', 'brooch'], {}, 'f3-2'),
        call('brooch', 'turn', ['left', 1], { duration: 3 }, 'f3-2'),
        call('this', 'fadeToBlack'),
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'A gift for the chief, by the rune stone.',
          shot: 'medium',
          seconds: 7,
          sketches: [{ object: 'runestone', x: 0.5, y: 0.5, scale: 1.6 }],
        },
        {
          name: 'f3-2',
          caption: 'A tortoise brooch, to fasten a cloak.',
          shot: 'medium',
          seconds: 4,
          sketches: [{ object: 'brooch', x: 0.5, y: 0.5, scale: 2 }],
        },
      ],
      script: [
        {
          character: 'Crew',
          by: 'longship',
          text: 'And we brought this home for the chief: a tortoise brooch.',
          frame: 'f3-1',
        },
        {
          text: 'A tortoise brooch: Vikings wore a pair of them to fasten their clothes.',
          frame: 'f3-2',
        },
      ],
    },
  ],
};
