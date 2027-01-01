/**
 * WP4.2: the shape of the Story API metadata. `docs/spec/02-story-api.md` is the readable form;
 * its tables are generated from this data, so the two can't disagree.
 *
 * Owner: S6. Blocks, Tiles, the Prompter, the `.a3p` import and the program check all read it.
 * The display words are kept apart, in `strings/en-GB.json`, so they can be translated.
 */
import {
  EFFECTS,
  COLOUR_LOOKS,
  WEATHERS,
  type StageCommandKind,
  type StageEvent,
  type StageQuery,
} from '../stage-commands.ts';
import { SHOT_TYPES, ANIMATION_STYLES, type StoryClass } from '../vocabulary.ts';

// ---- Classes ---------------------------------------------------------------------------------

/** Classes nothing is made from directly. They hold what several classes share. */
export const ABSTRACT_CLASSES = [
  'Thing',
  'Turnable',
  'MovableTurnable',
  'Model',
  'JointedModel',
] as const;
export type AbstractClass = (typeof ABSTRACT_CLASSES)[number];

/** Not gallery classes, but a program can hold one. */
export const PART_CLASSES = ['Joint', 'Marker', 'Track'] as const;
export type PartClass = (typeof PART_CLASSES)[number];

export type ApiClass = StoryClass | AbstractClass | PartClass;

/** Every class's parent, or null. A class has its own entries and those of its parents. */
export const CLASS_PARENTS: Readonly<Record<ApiClass, ApiClass | null>> = {
  Thing: null,
  Scene: 'Thing',
  Ground: 'Thing',
  Turnable: 'Thing',
  Joint: 'Turnable',
  MovableTurnable: 'Turnable',
  Camera: 'MovableTurnable',
  Marker: 'MovableTurnable',
  // Not from Alice (spec 21, section 5). No size, paint or say: it isn't a model.
  Light: 'MovableTurnable',
  Model: 'MovableTurnable',
  Billboard: 'Model',
  Text: 'Model',
  JointedModel: 'Model',
  Prop: 'JointedModel',
  Transport: 'JointedModel',
  Biped: 'JointedModel',
  Quadruped: 'JointedModel',
  Flyer: 'JointedModel',
  Swimmer: 'JointedModel',
  Slitherer: 'JointedModel',
  // Not from Alice (spec 24): a line things go along. It isn't a `Thing`, so nothing runs on it and
  // nothing takes it but `goAlong`.
  Track: null,
};

// ---- Value types -----------------------------------------------------------------------------

export const BASIC_TYPES = ['Number', 'WholeNumber', 'Text', 'Boolean'] as const;
export type BasicType = (typeof BASIC_TYPES)[number];

/**
 * Values that name something outside the program. `Paint` is a `Color`, a `#rrggbb` colour, a
 * Backstage surface or `ModelPaint.original`; `JointId` is a joint from the joint map; `SceneId` is a production's scene;
 * `Audio` and `AnimationClip` are a production's sound or a model's clip.
 */
export const REFERENCE_TYPES = [
  'Paint',
  'Audio',
  'JointId',
  'SceneId',
  'AnimationClip',
  'LineId',
] as const;
export type ReferenceType = (typeof REFERENCE_TYPES)[number];

/**
 * References written as text in a program, because a colour or a Backstage id isn't a name the
 * AST's `enum` node allows. Whether one exists is for the production's check. `JointId` is an
 * `enum` node (spec 02, section 5).
 */
export const TEXT_REFERENCES: readonly TypeName[] = [
  'Paint',
  'Audio',
  'SceneId',
  'AnimationClip',
  'LineId',
];

/** Enumerations, with Alice's constants in camel case. Added ones are in `ADDED_ENUMS`. */
export const ENUMS = {
  AnimationStyle: ANIMATION_STYLES,
  BubblePosition: ['automatic', 'left', 'center', 'right'],
  Color: [
    'black',
    'blue',
    'cyan',
    'darkGray',
    'gray',
    'green',
    'lightGray',
    'magenta',
    'orange',
    'pink',
    'red',
    'white',
    'yellow',
    'lightBlue',
    'darkBlue',
    'purple',
    'brown',
  ],
  HeldKeyPolicy: ['fireMultiple', 'fireOnceOnPress', 'fireOnceOnRelease'],
  MoveDirection: ['left', 'right', 'up', 'down', 'forward', 'backward'],
  MultipleEventPolicy: ['enqueue', 'ignore', 'combine'],
  PathStyle: ['beeLine', 'smooth'],
  RollDirection: ['left', 'right'],
  SetDimensionPolicy: ['preserveVolume', 'preserveAspectRatio', 'preserveNothing'],
  SpatialRelation: ['leftOf', 'rightOf', 'above', 'below', 'inFrontOf', 'behind'],
  TextFont: ['default', 'serif', 'sansSerif', 'monospaced'],
  TextStyle: ['plain', 'bold', 'italic'],
  TurnDirection: ['left', 'right', 'forward', 'backward'],
  Key: [
    ...'abcdefghijklmnopqrstuvwxyz',
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `digit${n}`),
    'left',
    'right',
    'up',
    'down',
    'space',
    'enter',
    'tab',
    'backSpace',
    'escape',
    'shift',
    'control',
    'alt',
    'comma',
    'period',
    'minus',
    'equals',
    'slash',
    'semicolon',
    'quote',
  ],
  // Not from Alice.
  ShotType: SHOT_TYPES,
  Gesture: ['wave', 'nod', 'shrug', 'clap', 'point'],
  // `neutral` takes a face back to plain: every expression off (S3, #188).
  Expression: ['neutral', 'happy', 'sad', 'angry', 'surprised', 'relaxed', 'blink'],
  SceneEdge: ['left', 'right', 'back', 'front'],
  JointChain: ['neck', 'tail'],
  // The owner's KayKit moves of 17 Dec 2026: how a character walks or runs (the `way` detail).
  Way: [
    'usual',
    'briskly',
    'slowly',
    'sneaking',
    'crawling',
    'backwards',
    'sidewaysLeft',
    'sidewaysRight',
  ],
  // `doMove`'s moves, in the order of their menu's groups (`BODY_MOVES`).
  BodyMove: [
    'jump',
    'longJump',
    'dodgeForward',
    'dodgeBackward',
    'dodgeLeft',
    'dodgeRight',
    'pushUps',
    'sitUps',
    'chop',
    'dig',
    'hammer',
    'pickaxe',
    'saw',
    'workA',
    'workB',
    'workC',
    'fishingCast',
    'fishingWait',
    'fishingBite',
    'fishingTug',
    'fishingReel',
    'fishingStruggle',
    'fishingCatch',
    'appearFromAir',
    'appearFromGround',
    'throw',
    'useItem',
    'holdA',
    'holdB',
    'holdC',
  ],
  // Spec 24: which way along a track.
  TrackDirection: ['forwards', 'backwards'],
  // Spec 22, section 5.2: the two buttons beside the joystick.
  JoystickButton: ['button1', 'button2'],
  // Spec 21, sections 4.1, 4.2 and 6: what an object gives out, the scene's weather, and the
  // film's colours.
  ParticleEffect: EFFECTS,
  Weather: WEATHERS,
  ColorLook: COLOUR_LOOKS,
  // The colours a model was made with, which takes its paint off (the owner, 24 Dec 2026). Its own
  // type, so that only paint offers it, not the sky, a light or a bubble.
  ModelPaint: ['original'],
} as const satisfies Readonly<Record<string, readonly string[]>>;
export type EnumName = keyof typeof ENUMS;

/** Enumerations StoryStage adds; every other one comes from Alice. */
export const ADDED_ENUMS: readonly EnumName[] = [
  'ShotType',
  'Gesture',
  'Expression',
  'SceneEdge',
  'JointChain',
  'Way',
  'BodyMove',
  'TrackDirection',
  'JoystickButton',
  'ParticleEffect',
  'Weather',
  'ColorLook',
  'ModelPaint',
];

/**
 * A class as a type. `Text` is already the type of words (spec 01), so a variable holding the
 * `Text` class's 3D text is a `TextModel`.
 */
export type ClassType = Exclude<ApiClass, 'Text'> | 'TextModel';

type OneValue = BasicType | ReferenceType | EnumName | ClassType;
/** A type a parameter takes or a function returns. `[]` is a list. */
export type TypeName = OneValue | `${OneValue}[]`;

// ---- Entries ---------------------------------------------------------------------------------

/**
 * What runs an entry: a stage command or query from the contract (`stage-commands.ts`), the
 * runtime on its own, or `needs:`, something the contract doesn't have yet (`STAGE_NEEDS`).
 */
export type Runs =
  `command:${StageCommandKind}` | `query:${StageQuery['kind']}` | `needs:${string}` | 'runtime';

/** Alice's limits on a number: 0 to 1, above zero, or zero and above. */
export type NumberRange = 'portion' | 'positive' | 'positiveOrZero';

export interface ParamDef {
  readonly name: string;
  readonly type: TypeName;
  readonly range?: NumberRange;
}

export interface DetailDef {
  readonly type: TypeName;
  /** `null` when it depends on the block; `defaultMeans` says what it is. */
  readonly default: number | boolean | string | null;
  readonly defaultMeans?: string;
  readonly range?: NumberRange;
  /**
   * Set when the block is made from a script line, never by the learner, so it isn't offered
   * under "add detail" (the speak line's `line`, spec 06 section 4.1).
   */
  readonly fromScript?: true;
  /** StoryStage's own, which Alice hasn't got (`keys`, spec 02 section 6a). */
  readonly storystage?: true;
  /**
   * The detail a block can't have as well as this one: how fast, and how long (spec 24). It works
   * both ways, so ask `clashOf`.
   */
  readonly notWith?: string;
}

/** Workplan tasks that implement entries. 4.3 is Alice's own; the others are additions. */
export type Task =
  '4.3' | '4.4' | '4.5' | '4.6' | '4.10' | '26.4' | '26.5' | '26.6' | '27.3' | '27.6';

export interface EntryBase {
  readonly on: ApiClass;
  readonly name: string;
  readonly params: readonly ParamDef[];
  /** Names in `DETAILS`. */
  readonly details: readonly string[];
  /**
   * More that only a film imported from Alice has: her scene is set up in no time, and a light's
   * block here takes a second. One that's there counts, and an editor shows it, but nothing offers it.
   */
  readonly importedDetails?: readonly string[];
  /** What a detail left out means on this block, where it isn't what `DETAILS` says. */
  readonly leftOut?: Readonly<Record<string, string>>;
  /**
   * Only a film imported from Alice has it (spec 25, section 2.4). It works as any block does, but
   * neither the editors nor Claude is offered it (`isOffered`).
   */
  readonly importedOnly?: true;
  readonly runs: Runs;
  readonly task: Task;
  /** The palette members (`palette.json`) this entry replaces: `SMovableTurnable.move`. */
  readonly alice: readonly string[];
  /** WP4.7: the BML 1.0 behaviour, where there is one. */
  readonly bml?: string;
  /** WP4.7: the Unreal Engine concept, the "under the hood" name. */
  readonly unreal: string;
}

export interface Procedure extends EntryBase {
  readonly kind: 'procedure';
}

export interface FunctionEntry extends EntryBase {
  readonly kind: 'function';
  readonly returns: TypeName;
}

export type ApiEntry = Procedure | FunctionEntry;

/** A value an event gives its handler, and the Alice accessors it replaces. */
export interface EventValue extends ParamDef {
  readonly alice?: readonly string[];
}

export interface EventDef {
  readonly name: string;
  /** What the listener needs: which objects, how many seconds. */
  readonly args: readonly ParamDef[];
  /** What the handler receives. */
  readonly gives: readonly EventValue[];
  readonly details: readonly string[];
  /** What a detail left out means here, where it isn't what `DETAILS` says (`eventDefault`). */
  readonly defaults?: Readonly<Record<string, string>>;
  /** The keys its `keys` detail takes, when not every `Key` (spec 02, section 6a, rule 2). */
  readonly keys?: readonly string[];
  /** The stage event that fires it, or what the contract doesn't have yet. */
  readonly from: StageEvent['kind'] | 'runtime' | `needs:${string}`;
  /** It does what it says by itself: blocks inside it never run, so none can be put there. */
  readonly alone?: true;
  readonly alice: readonly string[];
  readonly unreal: string;
}
