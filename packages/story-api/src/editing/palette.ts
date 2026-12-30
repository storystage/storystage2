/**
 * Spec 14, section 2.1: the blocks an object offers, in two tabs and Alice's categories, with
 * the learner's own procedures and functions first. Both editors draw their palette from this.
 */
import { copyNode, nodeId } from '@storystage/ast';
import type { Callee, Expression, FieldDecl, NodeId, Program, Statement } from '@storystage/ast';
import { entriesOf, findEntry, isBuilt } from '../catalog/catalog.ts';
import { canAct } from '../catalog/markers.ts';
import { newCall } from './build.ts';
import { indexOf, typesOf } from './cache.ts';
import { joinChoice, mathsGroup, operatorKey, randomGroup, testGroups } from './operators.ts';
import { isSceneScriptIn } from './scene-script.ts';
import { describer, fill, word, type WordsOptions } from './words.ts';

export const PALETTE_TABS = ['actions', 'questions'] as const;
export type PaletteTab = (typeof PALETTE_TABS)[number];

export interface Category {
  readonly tab: PaletteTab;
  /** The key of its words, `category.<key>`. */
  readonly key: string;
  readonly blocks: readonly string[];
}

const where = ['isAbove', 'isBelow', 'isToTheRightOf', 'isToTheLeftOf', 'isInFrontOf', 'isBehind'];
const distances = where.map((n) => `getDistance${n.slice(2)}`);

/** Alice's methods-panel categories, then StoryStage's, in the order the palette shows them. */
export const CATEGORIES: readonly Category[] = [
  { tab: 'actions', key: 'sayThink', blocks: ['say', 'think', 'speakLine'] },
  {
    tab: 'actions',
    key: 'position',
    blocks: ['move', 'moveToward', 'moveAwayFrom', 'moveTo', 'place', 'goAlong'],
  },
  {
    tab: 'actions',
    key: 'orientation',
    blocks: ['turn', 'roll', 'turnToFace', 'orientTo', 'orientToUpright', 'pointAt'],
  },
  {
    tab: 'actions',
    key: 'positionAndOrientation',
    blocks: ['moveAndOrientTo', 'moveAndOrientToAGoodVantagePointOf'],
  },
  {
    tab: 'actions',
    key: 'size',
    blocks: [
      'setWidth',
      'setHeight',
      'setDepth',
      'resize',
      'resizeWidth',
      'resizeHeight',
      'resizeDepth',
    ],
  },
  { tab: 'actions', key: 'appearance', blocks: ['setPaint', 'setBackPaint', 'setOpacity'] },
  { tab: 'actions', key: 'rideOn', blocks: ['setVehicle'] },
  { tab: 'actions', key: 'timing', blocks: ['delay'] },
  { tab: 'actions', key: 'sound', blocks: ['playAudio'] },
  {
    tab: 'actions',
    key: 'skyAndLight',
    blocks: [
      'setAtmosphereColor',
      'setFromAboveLightColor',
      'setFromBelowLightColor',
      'setFogDensity',
      'setWeather',
    ],
  },
  { tab: 'actions', key: 'light', blocks: ['setBrightness', 'setColor', 'setReach'] },
  { tab: 'actions', key: 'specialEffects', blocks: ['makeEffect'] },
  {
    tab: 'actions',
    key: 'camera',
    blocks: [
      'setVerticalViewingAngle',
      'frameShot',
      'focusOn',
      'focusOnEverything',
      'setColorLook',
      'setDarkCorners',
      'setSunFlare',
    ],
  },
  { tab: 'actions', key: 'words', blocks: ['setValue'] },
  { tab: 'actions', key: 'scenes', blocks: ['goToScene', 'fadeToBlack', 'crossfade'] },
  {
    tab: 'actions',
    key: 'body',
    blocks: [
      'straightenOutJoints',
      'foldWings',
      'spreadWings',
      'playAnimation',
      'doMove',
      'gesture',
      'showExpression',
      'lookAt',
    ],
  },
  {
    tab: 'actions',
    key: 'movingAbout',
    blocks: ['walkTo', 'runTo', 'sitOn', 'standUp', 'lieDown', 'fall', 'enterFrom', 'exitTo'],
  },
  { tab: 'actions', key: 'hands', blocks: ['touch', 'reachFor', 'pickUp', 'putDown'] },
  { tab: 'questions', key: 'joints', blocks: ['getJoint', 'getJointChain'] },
  { tab: 'questions', key: 'size', blocks: ['getWidth', 'getHeight', 'getDepth'] },
  {
    tab: 'questions',
    key: 'appearance',
    blocks: ['getPaint', 'getBackPaint', 'getOpacity', 'getValue'],
  },
  {
    tab: 'questions',
    key: 'whereThingsAre',
    blocks: ['getDistanceTo', 'isFacing', 'isCollidingWith', 'getVehicle', ...where, ...distances],
  },
  {
    tab: 'questions',
    key: 'askTheAudience',
    // The one to choose from comes first: it needs no typing (spec 22, section 7.1).
    blocks: [
      'getChoiceFromUser',
      'getBooleanFromUser',
      'getStringFromUser',
      'getDoubleFromUser',
      'getIntegerFromUser',
    ],
  },
  { tab: 'questions', key: 'chance', blocks: ['getRandomWholeNumber'] },
  {
    tab: 'questions',
    key: 'skyAndLight',
    blocks: [
      'getAtmosphereColor',
      'getFromAboveLightColor',
      'getFromBelowLightColor',
      'getFogDensity',
    ],
  },
  { tab: 'questions', key: 'light', blocks: ['getBrightness', 'getColor', 'getReach'] },
  { tab: 'questions', key: 'camera', blocks: ['getVerticalViewingAngle'] },
];

/**
 * Blocks that films already made have, and that aren't offered any more: chance is on no object now
 * (`randomGroup`; spec 22, section 7.3).
 */
const REPLACED: ReadonlySet<string> = new Set(['getRandomWholeNumber']);

/** A block that calls a procedure or a function: "cat move ??? ???". */
export interface CallItem {
  readonly kind: 'call';
  readonly callee: Callee;
  readonly tab: PaletteTab;
  /** The block's words, `???` for each value to choose: "cat move ??? ???". A default shows. */
  readonly words: string;
}

/**
 * One of the maths and tests, "??? + ???" (the owner's choice of 2 Dec 2026; 7.18): the whole
 * value, its sides empty, to copy with the program's own ids when it's put in.
 */
export interface ValueItem {
  readonly kind: 'value';
  readonly tab: 'questions';
  readonly words: string;
  readonly value: Expression;
}

/** A dialogue line of the scene's script, as the studio gives it to the palette. */
export interface PaletteLine {
  /** The line's id in the production (`LineId`, spec 03). */
  readonly id: string;
  /** The character's name as the script has it: "PIP". */
  readonly speaker: string;
  /** What the character says. */
  readonly words: string;
}

/**
 * A speak line made from a script line (spec 06, 4.1; the owner's choice of 2 Dec 2026): its
 * words copied from the line and the line's id in its `line` detail. Whichever object's palette
 * it's in says it.
 */
export interface LineItem {
  readonly kind: 'line';
  readonly tab: 'actions';
  readonly line: PaletteLine;
  /** "PIP: Oh no, the ice is moving!" */
  readonly words: string;
  /**
   * The whole block for the palette's object, to copy with the program's own ids, as a value
   * item's is; or an editor builds it for its own object with `lineCall`, as Tiles does.
   */
  readonly call: Statement & { kind: 'call' };
}

export type PaletteItem = CallItem | ValueItem | LineItem;

/**
 * What an editor names an item by in its palette: `story:move`, `user:<id>`, `value:add`,
 * `line:<id>`.
 */
export function paletteKey(item: PaletteItem): string {
  if (item.kind === 'value') return operatorKey(item.value);
  if (item.kind === 'line') return `line:${item.line.id}`;
  return item.callee.kind === 'story' ? `story:${item.callee.name}` : `user:${item.callee.method}`;
}

export interface PaletteGroup {
  /** `yours` for the learner's own, otherwise a category key. */
  readonly key: string;
  readonly words: string;
  readonly items: readonly PaletteItem[];
}

/** Ids for nodes made only to be read, never put in the program. */
const scratch = () => {
  let n = 0;
  return () => nodeId(`zz${(n++).toString(36).padStart(4, '0')}`);
};

export interface PaletteOptions extends WordsOptions {
  /**
   * The scene's dialogue lines in script order, from the studio: each is offered as a ready-made
   * speak line under "from the script", after "say, think" (spec 06, 4.1).
   */
  readonly lines?: readonly PaletteLine[];
}

/**
 * A name as a speaker and an object are matched: its letters and digits, in lower case, without
 * accents, as `objectName` drops them ("Zoë" is `zoe`; S5's review of #929).
 */
const spoken = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The object of the type `scene` that a script line's speaker names (the owner's choice of 2 Dec
 * 2026): an object that can speak a line, whose name is the speaker's, ignoring case, spaces,
 * marks and accents, so "PIP" is `pip`, "MR FOX" is `mrFox` and "ZOË" is `zoe` (`objectName` makes "Mr Fox" `mrFox`).
 * `undefined` if no object or more than one is named so: then the palette's object says it.
 */
export function speakerOf(program: Program, scene: NodeId, speaker: string): FieldDecl | undefined {
  const type = indexOf(program).get(scene)?.node;
  const name = spoken(speaker);
  if (type?.kind !== 'type' || name === '') return undefined;
  const types = typesOf(program);
  const named = type.fields.filter((f) => {
    if (f.initial !== null || spoken(f.name) !== name) return false;
    const cls = types.classOf(f.type);
    return cls !== null && findEntry(cls, 'speakLine') !== undefined;
  });
  return named.length === 1 ? named[0] : undefined;
}

/**
 * The `speakLine` call for a script line: its words, and the line's id as its `line` detail.
 * Said by the speaker's object where the type `self` has one (`speakerOf`; the owner's choice
 * of 2 Dec 2026), else by `target`, the palette's object, which the learner can change.
 */
export function lineCall(
  program: Program,
  target: Expression,
  line: PaletteLine,
  mint: () => NodeId,
  self?: NodeId,
): Statement & { kind: 'call' } {
  const speaker = self === undefined ? undefined : speakerOf(program, self, line.speaker);
  const said: Expression = speaker
    ? { id: mint(), kind: 'fieldRef', target: { id: mint(), kind: 'this' }, field: speaker.id }
    : target;
  const call = newCall(
    program,
    said,
    { kind: 'story', name: 'speakLine' },
    false,
    mint,
    undefined,
    self,
  );
  if (call.kind !== 'call') throw new Error('speakLine is a procedure');
  return {
    ...call,
    args: { ...call.args, text: { id: mint(), kind: 'text', value: line.words } },
    details: { line: { id: mint(), kind: 'text', value: line.id } },
  };
}

/**
 * The palette for `target` (a scene object, a joint, or `this`), as seen from a method of the
 * type `self`, on one tab.
 */
export function palette(
  program: Program,
  target: Expression,
  self: NodeId,
  tab: PaletteTab,
  options: PaletteOptions = {},
): readonly PaletteGroup[] {
  const describe = describer(program, options);
  const { types } = describe;
  const selfType = { kind: 'user', type: self } as const;
  const targetType = types.typeOf(target, selfType);
  const cls = types.classOf(targetType);
  const mint = scratch();
  const item = (callee: Callee, isFunction: boolean): PaletteItem => {
    const node = newCall(program, copyNode(target, mint), callee, isFunction, mint, types, self);
    return { kind: 'call', callee, tab, words: describe.inside(node, self) };
  };

  const groups: PaletteGroup[] = [];
  // Not the scene's script: it runs when the scene starts, and a call to it from inside it would
  // never end (spec 14, 3a).
  const own =
    targetType?.kind === 'user'
      ? types
          .parentsOf(targetType.type)
          .flatMap((t) => t.methods.filter((m) => !isSceneScriptIn(t, m)))
      : [];
  const yours = own
    .filter((m) => (m.returns === null) === (tab === 'actions'))
    .map((m) => item({ kind: 'user', method: m.id }, m.returns !== null));
  if (yours.length > 0) groups.push({ key: 'yours', words: word('category.yours'), items: yours });

  if (cls && canAct(cls)) {
    const offered = new Set(
      entriesOf(cls)
        .filter((e) => isBuilt(e) && !REPLACED.has(e.name))
        .map((e) => e.name),
    );
    for (const category of CATEGORIES.filter((c) => c.tab === tab)) {
      const items = category.blocks
        .filter((name) => offered.has(name))
        .map((name) => item({ kind: 'story', name }, tab === 'questions'));
      if (items.length > 0)
        groups.push({ key: category.key, words: word(`category.${category.key}`), items });
      // The scene's script lines, as speak lines, after "say, think" (spec 06, 4.1).
      if (category.key === 'sayThink' && offered.has('speakLine') && options.lines?.length) {
        const lines = options.lines.map((line): LineItem => ({
          kind: 'line',
          tab: 'actions',
          line,
          words: fill(word('palette.line'), { speaker: line.speaker, words: line.words }),
          call: lineCall(program, copyNode(target, mint), line, mint, self),
        }));
        groups.push({ key: 'fromScript', words: word('category.fromScript'), items: lines });
      }
    }
  }
  if (tab === 'questions') {
    // Maths, chance and tests, for any object: they ask nothing of it (7.18; spec 14, 2.1).
    const values = (choices: readonly { words: string; value: Expression }[]): ValueItem[] =>
      choices.map((c) => ({ kind: 'value', tab: 'questions', words: c.words, value: c.value }));
    const chance = randomGroup(mint, ['WholeNumber', 'Number']);
    for (const g of [mathsGroup(mint), chance, ...testGroups(mint)])
      groups.push({ key: g.key, words: g.words, items: values(g.choices) });
    groups.push({
      key: 'joining',
      words: word('category.words'),
      items: values([joinChoice(mint)]),
    });
  }
  return groups;
}
