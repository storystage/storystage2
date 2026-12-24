/**
 * The film every device makes for WP26.7 (spec 21, section 9): about half a minute with every one
 * of the stage's effects in it, built with the story starters' own builder, so its code is code a
 * learner could make. `film.test.ts` fails when the Story API has an effect, a weather or a colour
 * look this film hasn't.
 *
 * - `storm`: night and heavy rain, which stops at a barn's roof; three placed lights that change
 *   and move; the Dragonflame glowing; smoke, embers and a splash; and a light told to flash
 *   faster than the limit allows.
 * - `snow`: snow stopping at a tree; a puff from a hand; dark corners; five colour looks.
 * - `day`: a crossfade in; focus going from one thing to another; the sun flare; black and white;
 *   the glowing Sun; and the weathers that aren't rain or snow.
 */
import { backstageId, type BackstageId } from '@storystage/story-api';
import type { Production } from '@storystage/production';
import {
  buildStarter,
  call,
  count,
  inOrder,
  together,
  type Code,
  type StarterSpec,
} from '../../../../tools/starters/src/build.ts';

const KNIGHT = backstageId('kaykit/Biped/knight');
const MAGE = backstageId('kaykit/Biped/mage');
const BARN = backstageId('polypizza/Prop/barn');
const TREE = backstageId('polypizza/Prop/tree');
const FLAME = backstageId('polypizza/Prop/flame');
const DRAGONFLAME = backstageId('polypizza/Prop/dragonflame');
const SUN = backstageId('solar-system/Prop/sun');
const light = (name: string) => backstageId(`storystage/Light/${name}`);

/** "make …" on one of a character's joints: the block a learner makes with the joint's menu. */
const fromJoint =
  (object: string, joint: string, effect: string, details = {}): Code =>
  (c) => {
    const made = call(object, 'makeEffect', [effect], details)(c);
    if (made.kind !== 'call') throw new Error('makeEffect is a block.');
    return {
      ...made,
      target: {
        id: c.mint(),
        kind: 'functionCall',
        target: made.target,
        callee: { kind: 'story', name: 'getJoint' },
        args: { joint: { id: c.mint(), kind: 'enum', type: 'JointId', value: joint } },
        details: {},
      },
    };
  };

const wait = (seconds: number) => call('this', 'delay', [seconds]);
const now = { duration: 0 };

export const EFFECTS_FILM: StarterSpec = {
  id: 'every-effect',
  title: 'Every effect',
  ages: [9, 14],
  logline: 'A test film with every one of the stage’s effects in it.',
  synopsis: 'A stormy night, a snowy wood and a sunny day, for comparing two devices.',
  arc: { template: 'threePart', parts: ['beginning', 'middle', 'end'] },
  backdrop: { template: 'night', ground: 'grass' },
  scenes: [
    {
      name: 'storm',
      heading: 'A stormy night',
      objects: [
        { name: 'knight', model: KNIGHT, class: 'Biped', at: [-1.6, 0, 1.5], turn: 180 },
        { name: 'mage', model: MAGE, class: 'Biped', at: [1.4, 0, 2.5], turn: 200 },
        { name: 'barn', model: BARN, class: 'Prop', at: [4, 0, 11], turn: 160 },
        { name: 'flame', model: FLAME, class: 'Prop', at: [0, 0, 1], scale: 2 },
        { name: 'dragonflame', model: DRAGONFLAME, class: 'Prop', at: [-4, 1.6, 7], turn: 150 },
        { name: 'firelight', model: light('firelight'), class: 'Light', at: [0, 0.8, 0.8] },
        { name: 'lamplight', model: light('lamplight'), class: 'Light', at: [3.4, 2, 5] },
        // Above and in front, tipped down at the knight.
        { name: 'spotlight', model: light('spotlight'), class: 'Light', at: [-3, 5, -2] },
      ],
      start: [
        call('this', 'setWeather', ['rain'], { duration: 0, heaviness: 0.9 }),
        call('spotlight', 'pointAt', ['knight'], now),
        together(
          call('knight', 'walkTo', ['flame']),
          call('flame', 'makeEffect', ['smoke'], {
            keepGoingFor: 3,
            effectSize: 2.5,
            effectColor: 'white',
          }),
          call('flame', 'makeEffect', ['embers'], { keepGoingFor: 3, effectSize: 2.5 }),
          call('dragonflame', 'turn', ['left', 0.15], { duration: 3 }),
          call('lamplight', 'setColor', ['cyan'], { duration: 2 }),
        ),
        together(
          call('knight', 'makeEffect', ['splash']),
          call('spotlight', 'pointAt', ['mage'], { duration: 1.5 }),
          call('firelight', 'setReach', [12], { duration: 1.5 }),
          call('dragonflame', 'move', ['up', 1], { duration: 1.5 }),
        ),
        // Twenty changes in two seconds: the limit shows three flashes in any second.
        count(
          10,
          inOrder(
            call('lamplight', 'setBrightness', [0], now),
            wait(0.1),
            call('lamplight', 'setBrightness', [1], now),
            wait(0.1),
          ),
        ),
        call('this', 'setWeather', ['clear'], { duration: 1 }),
      ],
      frames: [],
      script: [],
    },
    {
      name: 'snow',
      heading: 'A snowy wood',
      backdrop: { template: 'snow', ground: 'snow', fog: 0.1 },
      objects: [
        { name: 'mage', model: MAGE, class: 'Biped', at: [-1.2, 0, 1.5], turn: 180 },
        { name: 'knight', model: KNIGHT, class: 'Biped', at: [1.6, 0, 3], turn: 190 },
        { name: 'tree', model: TREE, class: 'Prop', at: [2.4, 0, 4.2] },
      ],
      start: [
        call('this', 'setWeather', ['snow'], { duration: 0, heaviness: 1 }),
        call('camera', 'setDarkCorners', [0.8], { duration: 1 }),
        together(
          fromJoint('mage', 'rightHand', 'sparkles', { keepGoingFor: 2 }),
          call('camera', 'setColorLook', ['cool'], { duration: 1 }),
          call('knight', 'makeEffect', ['snow']),
        ),
        together(
          call('camera', 'setColorLook', ['night'], { duration: 1 }),
          call('mage', 'makeEffect', ['bubbles'], { keepGoingFor: 1, effectColor: 'pink' }),
          call('mage', 'turn', ['right', 0.25], { duration: 2 }),
        ),
        call('camera', 'setColorLook', ['warm'], { duration: 1 }),
        wait(0.5),
        call('camera', 'setColorLook', ['sepia'], { duration: 1 }),
        wait(0.5),
        call('this', 'crossfade', ['day'], { duration: 1.5 }),
      ],
      frames: [],
      script: [],
    },
    {
      name: 'day',
      heading: 'A sunny day',
      backdrop: { template: 'clearDay', ground: 'grass' },
      objects: [
        { name: 'knight', model: KNIGHT, class: 'Biped', at: [-1, 0, -1], turn: 180 },
        { name: 'mage', model: MAGE, class: 'Biped', at: [1.4, 0, 4], turn: 180 },
        { name: 'barn', model: BARN, class: 'Prop', at: [-4, 0, 18], turn: 180 },
        { name: 'sun', model: SUN, class: 'Prop', at: [10, 9, 30] },
      ],
      start: [
        call('this', 'setWeather', ['sparkles'], { duration: 0, heaviness: 0.6 }),
        call('camera', 'setSunFlare', [1], { duration: 1.5 }),
        call('camera', 'focusOn', ['knight'], { duration: 1, blur: 1 }),
        together(
          call('camera', 'focusOn', ['mage'], { duration: 1.5, blur: 1 }),
          call('this', 'setWeather', ['bubbles'], { duration: 1.5 }),
        ),
        call('camera', 'setColorLook', ['blackAndWhite'], { duration: 1 }),
        wait(0.5),
        together(
          call('camera', 'focusOnEverything', [], { duration: 1 }),
          call('camera', 'setColorLook', ['natural'], { duration: 1 }),
          call('this', 'setWeather', ['embers'], { duration: 1 }),
        ),
        call('camera', 'move', ['backward', 1.5], { duration: 2 }),
        call('this', 'fadeToBlack', [], { duration: 1 }),
      ],
      frames: [],
      script: [],
    },
  ],
};

export const effectsFilm = (): Production => buildStarter(EFFECTS_FILM);

/** The seed every device plays it with: the Screening room's. */
export const FILM_SEED = 1;

/** Every Backstage item the film shows, its backdrops' too: the page's files (`fetch-models.ts`). */
export function filmItems(film: Production): BackstageId[] {
  const ids = film.scenes.flatMap(({ setup }) => [
    ...setup.objects.flatMap((o) => (typeof o.model === 'string' ? [o.model] : [])),
    ...[setup.backdrop.ground, setup.backdrop.sky].flatMap((id) => (id ? [id] : [])),
  ]);
  return [...new Set(ids)].sort();
}
