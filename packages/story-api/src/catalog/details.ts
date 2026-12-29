/**
 * WP4.1: the details (Alice's optional keyword arguments), with Alice's defaults as her source
 * sets them: `Duration.DEFAULT_VALUE`, `AnimationStyle.DEFAULT_VALUE` and so on.
 */
import type { DetailDef } from './types.ts';

export const DETAILS: Readonly<Record<string, DetailDef>> = {
  duration: { type: 'Number', default: 1, range: 'positiveOrZero' },
  animationStyle: { type: 'AnimationStyle', default: 'beginAndEndGently' },
  asSeenBy: { type: 'Thing', default: null, defaultMeans: 'the object itself' },
  pathStyle: { type: 'PathStyle', default: 'beeLine' },
  alongAxisOffset: { type: 'Number', default: 0 },
  upAsSeenBy: { type: 'Thing', default: null, defaultMeans: 'the scene' },
  isVolumePreserved: { type: 'Boolean', default: true },
  policy: { type: 'SetDimensionPolicy', default: 'preserveAspectRatio' },
  textScale: { type: 'Number', default: 1, range: 'positive' },
  textStyle: { type: 'TextStyle', default: 'plain' },
  fontType: { type: 'TextFont', default: 'default' },
  fontColor: { type: 'Color', default: 'black' },
  bubbleFillColor: { type: 'Color', default: 'white' },
  bubbleOutlineColor: { type: 'Color', default: 'white' },
  bubblePosition: { type: 'BubblePosition', default: 'automatic' },
  heldKeyPolicy: { type: 'HeldKeyPolicy', default: 'fireMultiple' },
  // Spec 02, 6a (the owner approved it in #659): which keys a key listener is for.
  keys: {
    type: 'Key[]',
    default: null,
    defaultMeans: 'every key the event is for',
    storystage: true,
  },
  multipleEventPolicy: { type: 'MultipleEventPolicy', default: 'ignore' },
  // The owner's KayKit moves of 17 Dec 2026: how a character walks, runs, enters or leaves.
  way: { type: 'Way', default: 'usual', storystage: true },
  // A move that can keep going (chopping, reeling in) does, for this many seconds.
  keepGoingFor: {
    type: 'Number',
    default: null,
    defaultMeans: 'once',
    range: 'positive',
    storystage: true,
  },
  // Spec 21, section 4: `makeEffect`'s size and colour, and how heavy the weather is.
  effectSize: { type: 'Number', default: 1, range: 'positive', storystage: true },
  effectColor: {
    type: 'Color',
    default: null,
    defaultMeans: 'the effect’s own',
    storystage: true,
  },
  heaviness: { type: 'Number', default: 0.5, range: 'portion', storystage: true },
  // Spec 21, section 6: how far `focusOn` blurs the rest.
  blur: { type: 'Number', default: 0.5, range: 'portion', storystage: true },
  // Workplan 11.13: how loud a `playAudio` sound is, its fades, and the part of it that plays.
  volume: { type: 'Number', default: 1, range: 'portion', storystage: true },
  fadeIn: { type: 'Number', default: 0, range: 'positiveOrZero', storystage: true },
  fadeOut: { type: 'Number', default: 0, range: 'positiveOrZero', storystage: true },
  playFrom: { type: 'Number', default: 0, range: 'positiveOrZero', storystage: true },
  playTo: {
    type: 'Number',
    default: null,
    defaultMeans: 'the sound’s end',
    range: 'positive',
    storystage: true,
  },
  // Spec 24: how `goAlong` goes. Its speed or how long it takes, never both.
  speed: {
    type: 'Number',
    default: null,
    defaultMeans: 'its own walk, or 2 metres a second for anything that has none',
    range: 'positive',
    storystage: true,
    notWith: 'duration',
  },
  trackDirection: { type: 'TrackDirection', default: 'forwards', storystage: true },
  laps: { type: 'Number', default: 1, range: 'positive', storystage: true },
  faceAlong: { type: 'Boolean', default: true, storystage: true },
  // Spec 22, section 5.2: written words only, as the button is there before the scene runs.
  buttonWords: {
    type: 'Text',
    default: null,
    defaultMeans: 'its number',
    storystage: true,
  },
  setOfVisuals: { type: 'Thing[]', default: null, defaultMeans: 'every object' },
  // Spec 06, 4.1: the script line a speak line came from, as the production's `LineId`.
  line: {
    type: 'LineId',
    default: null,
    defaultMeans: 'words the script doesn’t have',
    fromScript: true,
  },
};

/** The detail among `given` that a block can't have as well as `name`, if there is one. */
export const clashOf = (name: string, given: readonly string[]): string | undefined =>
  given.find((g) => g !== name && (DETAILS[g]?.notWith === name || DETAILS[name]?.notWith === g));

/** Alice accepts these but ignores them, so they aren't offered: `member.detail`. */
export const IGNORED_DETAILS: readonly string[] = [
  'SMovableTurnable.moveToward.asSeenBy',
  'SMovableTurnable.moveAwayFrom.asSeenBy',
];

/** The two details almost every procedure has. */
export const TIMED = ['duration', 'animationStyle'] as const;
