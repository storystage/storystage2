/**
 * Spaceship: The Three Trials (ages 9 to 13). Kofi's rocket has no power, and three trials start it:
 * remember a signal, dodge the space rocks, and fill the tank to exactly 10. Blocks: when … is
 * clicked, when an arrow or number key is pressed, when the screen is clicked, the scene's own
 * procedures, scene variables, count up to, if/else, random whole number, join, go to scene.
 * Learning: a variable that remembers where the player is; a lane as a number; tests with <, > and =.
 *
 * Each trial is a scene, so the scene the player is in is the lock: nobody can reach trial 2
 * without passing trial 1, and no variable has to last from scene to scene. An exported film has
 * nobody to play, so each trial shows itself and the film goes on to the next.
 *
 * Every trial works by touch, by mouse and by keys, with nothing to hold or drag. Trials 1 and 3
 * have no clock. Trial 2 moves by itself, so it can't be lost: it counts the bumps and goes on.
 *
 * Staging: as the Owl's (tools/starters/README.md); +x is the camera's left.
 */
import { backstageId } from '@storystage/story-api';
import {
  call,
  count,
  equal,
  given,
  greater,
  join,
  less,
  local,
  localVar,
  play,
  plusWhole,
  random,
  run,
  set,
  inOrder,
  together,
  variable,
  when,
  type Code,
  type ListenerSpec,
  type ObjectSpec,
  type StarterSpec,
} from '../build.ts';

const RIGHT = 'kenney/Effect/a-right-answer';
const WRONG = 'kenney/Effect/a-wrong-answer';
const THUMP = 'kenney/Effect/a-soft-thump-a-fall-a-landing-1';
const PLUCK = 'kenney/Effect/a-pluck-2';
const RUMBLE = 'kenney/Effect/a-low-engine-rumble';

const kofi = (x: number, z: number, turn = 180): ObjectSpec => ({
  name: 'kofi',
  model: backstageId('storystage/Biped/kofi-astronaut'),
  class: 'Biped',
  at: [x, 0, z],
  turn,
});
/** The Saturn V, which took people to the Moon, as a toy of it: 7 m high, not 110. */
const rocket = (x: number, z: number): ObjectSpec => ({
  name: 'rocket',
  model: backstageId('nasa/Transport/saturn-v'),
  class: 'Transport',
  at: [x, 0, z],
  turn: 180,
  scale: 0.065,
});
const crystal = (colour: string, x: number, z: number, scale = 1): ObjectSpec => ({
  name: colour,
  model: backstageId(`polypizza/Prop/${colour}-crystals`),
  class: 'Prop',
  at: [x, 0, z],
  turn: 180,
  scale,
});

const clicked = (object: string, procedure: string): ListenerSpec => ({
  event: 'clickOnObject',
  details: { setOfVisuals: object },
  body: [run(procedure)],
});
/** Once a press: a key held a moment too long would be a second answer, and a wrong one. */
const pressed = (key: string, procedure: string, event = 'numberKeyPress'): ListenerSpec => ({
  event,
  details: { keys: key, heldKeyPolicy: 'fireOnceOnPress' },
  body: [run(procedure)],
});

/** A crystal hops and plays its note: seen and heard, never told by its colour alone. */
const hop = (colour: string, frame?: string): readonly Code[] => [
  play(colour, PLUCK, frame),
  call(colour, 'move', ['up', 0.6], { duration: 0.3 }, frame),
  call(colour, 'move', ['down', 0.6], { duration: 0.3 }, frame),
];

/**
 * Trial 1: this crystal is the signal's number `place`. `after` is what comes next, set before the
 * hop, so a quick tap on the next crystal counts; `then` is what else the right tap does.
 */
const tapped = (
  colour: string,
  place: number,
  after: number,
  then: readonly Code[] = [],
): readonly Code[] => [
  // While the signal plays, and once it's copied, `next` is 0 and a tap does nothing.
  when(greater('$next', 0), [
    when(
      equal('$next', place),
      [set('next', after), ...hop(colour), ...then],
      [
        set('next', 0),
        play('kofi', WRONG),
        call('kofi', 'say', ['Not that one. Watch again!']),
        run('showSignal'),
      ],
    ),
  ]),
];

/** Trial 2: the three lanes, from the camera's left. */
const LANES = [2, 0, -2] as const;
const ROCK = backstageId('polyhaven/Prop/moon-rock-2');
const ROCKS = ['rock1', 'rock2', 'rock3'] as const;

/** One rock drops into its lane, and Kofi is bumped if he's in it. */
const drop = (rock: string, lane: number, frame: string): readonly Code[] => [
  call(
    rock,
    'move',
    ['down', 3.2],
    { duration: 1.6, animationStyle: 'beginAndEndAbruptly' },
    frame,
  ),
  when(equal('$lane', lane), [
    set('bumps', plusWhole('$bumps', 1)),
    play('kofi', THUMP),
    call('kofi', 'say', ['Bump!']),
  ]),
  call(rock, 'move', ['up', 3.2], { duration: 0.4 }, frame),
];

/**
 * Trial 3: `amount` more in the tank, then the test for exactly 10. A tap counts only when `ready`,
 * so two quick taps can't both go past 10 before the test.
 */
const add = (crystalName: string, amount: number): readonly Code[] => [
  when(variable('ready'), [
    set('ready', false),
    set('fuel', plusWhole('$fuel', amount)),
    when(
      equal('$fuel', 10),
      [
        ...hop(crystalName),
        play('kofi', RIGHT),
        call('kofi', 'say', ['Exactly 10! Full power!']),
        call('this', 'goToScene', ['launch']),
      ],
      [
        when(
          greater('$fuel', 10),
          [
            ...hop(crystalName),
            play('kofi', WRONG),
            call('kofi', 'say', [join('Too much! That made ', '$fuel')], { duration: 2.5 }),
            set('fuel', 0),
            call('kofi', 'say', ['The tank is empty again.']),
          ],
          // Together, so the next tap has only a second to wait.
          [
            together(
              inOrder(...hop(crystalName)),
              call('kofi', 'say', [join('Fuel: ', '$fuel')], { duration: 1 }),
            ),
          ],
        ),
      ],
    ),
    set('ready', true),
  ]),
];

export const spaceshipTrials: StarterSpec = {
  id: 'spaceship-trials',
  title: 'Spaceship: The Three Trials',
  ages: [9, 13],
  logline:
    'Kofi’s rocket has no power. The viewer must pass three trials to start it and take him home.',
  synopsis:
    'Kofi is on the Moon, and his rocket won’t start. Three trials will wake it up. First the viewer copies a signal. Next they help Kofi dodge the falling space rocks. Last, they fill the tank to exactly 10. Then the rocket roars, and Kofi flies home.',
  arc: {
    template: 'fivePart',
    parts: ['setup', 'conflict', 'challenge', 'climax', 'resolution'],
  },
  filmKind: 'interactive',
  pictureAt: 66,
  backdrop: { template: 'moon', ground: 'moon' },
  scenes: [
    {
      name: 'stuck',
      heading: 'The Moon',
      arcPart: 'setup',
      objects: [kofi(1.1, 4), rocket(-3.6, 20)],
      start: [
        // No shot: a wide shot takes in all of the rocket, and Kofi is then too small to see.
        call('kofi', 'delay', [1.5], {}, 'f1-1'),
        call('kofi', 'say', ['My rocket has no power!'], {}, 'f1-1'),
        call('camera', 'frameShot', ['medium', 'kofi'], { duration: 0 }, 'f1-2'),
        call('kofi', 'say', ['Three trials will start it. Will you help me?'], {}, 'f1-2'),
      ],
      frames: [
        {
          name: 'f1-1',
          caption: 'The rocket has no power.',
          shot: 'wide',
          seconds: 4,
          sketches: [
            { object: 'kofi', x: 0.36, y: 0.7, scale: 0.8 },
            { object: 'rocket', x: 0.62, y: 0.45, scale: 1.8 },
          ],
        },
        {
          name: 'f1-2',
          caption: 'Kofi needs the viewer’s help.',
          shot: 'medium',
          seconds: 5,
          sketches: [{ object: 'kofi', x: 0.5, y: 0.6, scale: 1.8 }],
        },
      ],
      script: [
        { text: 'Kofi stands beside his silent rocket.' },
        { character: 'Kofi', text: 'My rocket has no power!', frame: 'f1-1' },
        { character: 'Kofi', text: 'Three trials will start it. Will you help me?', frame: 'f1-2' },
      ],
    },
    {
      name: 'signal',
      heading: 'Trial 1: the signal',
      arcPart: 'conflict',
      objects: [
        crystal('gold', 1.5, 4.6, 1.4),
        crystal('blue', -0.7, 4.6, 1.4),
        crystal('green', -2.9, 4.6, 1.4),
        kofi(3.3, 5, 180),
      ],
      variables: [{ name: 'next', type: 'WholeNumber', value: 0 }],
      procedures: [
        {
          name: 'showSignal',
          body: [
            set('next', 0),
            ...hop('blue', 'f2-1'),
            ...hop('green', 'f2-1'),
            ...hop('gold', 'f2-1'),
            set('next', 1),
          ],
        },
        { name: 'tapBlue', body: tapped('blue', 1, 2) },
        { name: 'tapGreen', body: tapped('green', 2, 3) },
        {
          name: 'tapGold',
          body: tapped('gold', 3, 0, [
            play('kofi', RIGHT),
            call('kofi', 'say', ['The signal works! Trial 1 is done.']),
            call('this', 'goToScene', ['rocks']),
          ]),
        },
      ],
      start: [
        call('camera', 'turn', ['forward', 0.022], { duration: 0 }, 'f2-1'),
        call('kofi', 'say', ['Trial 1. Watch the crystals.'], {}, 'f2-1'),
        run('showSignal', 'f2-1'),
        call('kofi', 'say', ['Now copy them. Click or tap, or use keys 1 to 3.'], {}, 'f2-2'),
      ],
      listeners: [
        clicked('gold', 'tapGold'),
        pressed('digit1', 'tapGold'),
        clicked('blue', 'tapBlue'),
        pressed('digit2', 'tapBlue'),
        clicked('green', 'tapGreen'),
        pressed('digit3', 'tapGreen'),
      ],
      frames: [
        {
          name: 'f2-1',
          caption: 'The crystals hop in order.',
          shot: 'wide',
          seconds: 5,
          sketches: [
            { object: 'kofi', x: 0.14, y: 0.58, scale: 1.1 },
            { object: 'gold', x: 0.34, y: 0.66, scale: 0.9 },
            { object: 'blue', x: 0.58, y: 0.66, scale: 0.9 },
            { object: 'green', x: 0.82, y: 0.66, scale: 0.9 },
          ],
        },
        {
          name: 'f2-2',
          caption: 'The viewer copies the signal.',
          shot: 'wide',
          seconds: 8,
          sketches: [
            { object: 'kofi', x: 0.14, y: 0.58, scale: 1.1 },
            { object: 'gold', x: 0.34, y: 0.66, scale: 0.9 },
            { object: 'blue', x: 0.58, y: 0.66, scale: 0.9 },
            { object: 'green', x: 0.82, y: 0.66, scale: 0.9 },
          ],
        },
      ],
      script: [
        { text: 'Three crystals hop, one after another.' },
        { character: 'Kofi', text: 'Trial 1. Watch the crystals.', frame: 'f2-1' },
        {
          character: 'Kofi',
          text: 'Now copy them. Click or tap, or use keys 1 to 3.',
          frame: 'f2-2',
        },
      ],
    },
    {
      name: 'rocks',
      heading: 'Trial 2: the space rocks',
      arcPart: 'challenge',
      objects: [
        kofi(0, 5),
        ...ROCKS.map((name, i): ObjectSpec => ({
          name,
          model: ROCK,
          class: 'Prop',
          at: [LANES[i]!, 3.25, 4.2],
          turn: 180,
          scale: 3,
        })),
      ],
      variables: [
        { name: 'lane', type: 'WholeNumber', value: 2 },
        { name: 'bumps', type: 'WholeNumber', value: 0 },
      ],
      procedures: [
        {
          name: 'goLeft',
          body: [
            when(greater('$lane', 1), [
              set('lane', plusWhole('$lane', -1)),
              call('kofi', 'move', ['left', 2], { duration: 0.25, asSeenBy: 'camera' }),
            ]),
          ],
        },
        {
          name: 'goRight',
          body: [
            when(less('$lane', 3), [
              set('lane', plusWhole('$lane', 1)),
              call('kofi', 'move', ['right', 2], { duration: 0.25, asSeenBy: 'camera' }),
            ]),
          ],
        },
      ],
      start: [
        call('kofi', 'say', ['Trial 2. Dodge the rocks!'], {}, 'f3-1'),
        call('kofi', 'say', ['Use the arrow keys, or tap left or right.'], {}, 'f3-1'),
        count(
          5,
          local('rock', 'WholeNumber', random(1, 3)),
          when(equal(localVar('rock'), 1), drop('rock1', 1, 'f3-2')),
          when(equal(localVar('rock'), 2), drop('rock2', 2, 'f3-2')),
          when(equal(localVar('rock'), 3), drop('rock3', 3, 'f3-2')),
        ),
        call('kofi', 'say', [join('Phew! Bumps: ', '$bumps')], { duration: 2.5 }, 'f3-2'),
        call('this', 'goToScene', ['fuel'], {}, 'f3-2'),
      ],
      listeners: [
        pressed('left', 'goLeft', 'arrowKeyPress'),
        pressed('right', 'goRight', 'arrowKeyPress'),
        {
          event: 'clickOnScreen',
          body: [when(less(given('x'), 0.5), [run('goLeft')], [run('goRight')])],
        },
      ],
      frames: [
        {
          name: 'f3-1',
          caption: 'Space rocks hang over three lanes.',
          shot: 'wide',
          seconds: 7,
          sketches: [
            { object: 'rock1', x: 0.26, y: 0.2, scale: 0.5 },
            { object: 'rock2', x: 0.5, y: 0.2, scale: 0.5 },
            { object: 'rock3', x: 0.74, y: 0.2, scale: 0.5 },
            { object: 'kofi', x: 0.5, y: 0.66, scale: 1.1 },
          ],
        },
        {
          name: 'f3-2',
          caption: 'Five rocks fall. The viewer moves Kofi out of the way.',
          shot: 'wide',
          seconds: 14,
          sketches: [
            { object: 'rock1', x: 0.26, y: 0.2, scale: 0.5 },
            { object: 'rock2', x: 0.5, y: 0.2, scale: 0.5 },
            { object: 'rock3', x: 0.74, y: 0.2, scale: 0.5 },
            { object: 'kofi', x: 0.5, y: 0.66, scale: 1.1 },
          ],
        },
      ],
      script: [
        { text: 'Rocks fall, one at a time, into three lanes.' },
        { character: 'Kofi', text: 'Trial 2. Dodge the rocks!', frame: 'f3-1' },
        { character: 'Kofi', text: 'Use the arrow keys, or tap left or right.', frame: 'f3-1' },
      ],
    },
    {
      name: 'fuel',
      heading: 'Trial 3: the fuel',
      arcPart: 'climax',
      objects: [
        // 3 is left of 4, as their keys and the buttons under the picture are.
        crystal('green', 1.2, 4.6, 1.1),
        crystal('purple', -1.5, 4.6, 1.8),
        kofi(3.3, 5, 180),
        rocket(-19, 60),
      ],
      variables: [
        { name: 'fuel', type: 'WholeNumber', value: 0 },
        { name: 'ready', type: 'Boolean', value: true },
      ],
      procedures: [
        { name: 'addFour', body: add('purple', 4) },
        { name: 'addThree', body: add('green', 3) },
      ],
      start: [
        call('camera', 'turn', ['forward', 0.022], { duration: 0 }, 'f4-1'),
        call('kofi', 'say', ['Trial 3. The tank needs exactly 10.'], {}, 'f4-1'),
        call('kofi', 'say', ['The big crystal gives 4. The small one gives 3.'], {}, 'f4-2'),
        call('kofi', 'say', ['Click or tap them, or press 4 or 3.'], {}, 'f4-2'),
      ],
      listeners: [
        clicked('purple', 'addFour'),
        pressed('digit4', 'addFour'),
        clicked('green', 'addThree'),
        pressed('digit3', 'addThree'),
      ],
      frames: [
        {
          name: 'f4-1',
          caption: 'The tank needs exactly 10.',
          shot: 'wide',
          seconds: 4,
          sketches: [
            { object: 'kofi', x: 0.15, y: 0.58, scale: 1.1 },
            { object: 'green', x: 0.45, y: 0.68, scale: 0.8 },
            { object: 'purple', x: 0.75, y: 0.6, scale: 1.2 },
          ],
        },
        {
          name: 'f4-2',
          caption: 'The viewer adds fours and threes.',
          shot: 'wide',
          seconds: 10,
          sketches: [
            { object: 'kofi', x: 0.15, y: 0.58, scale: 1.1 },
            { object: 'green', x: 0.45, y: 0.68, scale: 0.8 },
            { object: 'purple', x: 0.75, y: 0.6, scale: 1.2 },
          ],
        },
      ],
      script: [
        { text: 'Two fuel crystals glow beside the rocket.' },
        { character: 'Kofi', text: 'Trial 3. The tank needs exactly 10.', frame: 'f4-1' },
        {
          character: 'Kofi',
          text: 'The big crystal gives 4. The small one gives 3.',
          frame: 'f4-2',
        },
        { character: 'Kofi', text: 'Click or tap them, or press 4 or 3.', frame: 'f4-2' },
      ],
    },
    {
      name: 'launch',
      heading: 'The Moon, launch time',
      arcPart: 'resolution',
      objects: [
        kofi(1.6, 5),
        rocket(-1.4, 9),
        // An effect comes from a thing's middle and is sized by it, so the launch's smoke is made by
        // this stone, on the ground, and much bigger than it.
        {
          name: 'stone',
          model: ROCK,
          class: 'Prop',
          at: [-1.4, 0, 8],
          turn: 180,
          scale: 1.5,
        },
      ],
      start: [
        call('camera', 'frameShot', ['medium', 'kofi'], { duration: 0 }, 'f5-1'),
        call('kofi', 'say', ['Full power! Thank you. Time to go home!'], {}, 'f5-1'),
        // He fades away: he's climbed aboard.
        call('kofi', 'setOpacity', [0], { duration: 0.5 }, 'f5-1'),
        call('camera', 'frameShot', ['wide', 'rocket'], { duration: 0 }, 'f5-2'),
        together(
          play('rocket', RUMBLE, 'f5-2'),
          call('stone', 'makeEffect', ['smoke'], { effectSize: 16, keepGoingFor: 3 }, 'f5-2'),
          call(
            'rocket',
            'move',
            ['up', 12],
            { duration: 5, animationStyle: 'beginGentlyAndEndAbruptly' },
            'f5-2',
          ),
        ),
        call('this', 'fadeToBlack', [], {}, 'f5-2'),
      ],
      frames: [
        {
          name: 'f5-1',
          caption: 'Kofi says thank you and climbs aboard.',
          shot: 'medium',
          seconds: 5,
          sketches: [],
        },
        {
          name: 'f5-2',
          caption: 'The rocket takes off.',
          shot: 'wide',
          seconds: 5,
          sketches: [],
        },
      ],
      script: [
        { text: 'The engines rumble. Kofi climbs aboard, and the rocket takes off.' },
        { character: 'Kofi', text: 'Full power! Thank you. Time to go home!', frame: 'f5-1' },
      ],
    },
  ],
};
