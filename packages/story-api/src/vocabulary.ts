/**
 * WP0.8 contract: time, space, names and styles shared by every package that talks about a scene.
 * Changing anything here is a `contract` pull request reviewed by S6 (owner) and S3 (stage).
 */

// ---- Time ------------------------------------------------------------------------------------

/**
 * Scene time in whole microseconds. Integer time means sums of durations never drift, so runs
 * repeat exactly (spike 1.4, rule 3).
 */
export type Micros = number;
export const MICROS_PER_SECOND = 1_000_000;
/** Seconds to scene time, rounded to the microsecond. */
export const micros = (seconds: number): Micros => Math.round(seconds * MICROS_PER_SECOND);
/** Alice's default duration for a procedure: one second (WP4.3). */
export const DEFAULT_DURATION: Micros = MICROS_PER_SECOND;

// ---- Space -----------------------------------------------------------------------------------

/** Metres. glTF conventions: right-handed, Y up, a model faces +Z. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
/** A unit quaternion. */
export interface Quat {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}
export interface Transform {
  readonly position: Vec3;
  readonly rotation: Quat;
  readonly scale: Vec3;
}
export const IDENTITY: Transform = {
  position: { x: 0, y: 0, z: 0 },
  rotation: { x: 0, y: 0, z: 0, w: 1 },
  scale: { x: 1, y: 1, z: 1 },
};

// ---- Names -----------------------------------------------------------------------------------

/** An object in a scene, by the name the learner sees in code ("cat", "camera"). */
export type ObjectId = string & { readonly __objectId: true };
/** A model in `backstage.json` (WP3.4), for example `Quadruped/Cat/AbyssinianCat`. */
export type BackstageId = string & { readonly __backstageId: true };
/** A joint from the joint map (WP3.3, `docs/spec/10-crosswalk.md`), for example `head`. */
export type JointName = string & { readonly __jointName: true };

export const objectId = (s: string) => s as ObjectId;
/** The camera is an object like any other in commands and queries, under this name. */
export const CAMERA = 'camera' as ObjectId;
/** The scene itself, for the sky, light and fog. It isn't in a stage's `objects()`. */
export const SCENE = 'scene' as ObjectId;
export const backstageId = (s: string) => s as BackstageId;
export const jointName = (s: string) => s as JointName;

/** A joint of an arm, a leg, a wing, a fin, a tail or a trunk, and none of a head or a body. */
const LIMB = /^(left|right|front|back)(?!.*(Eye|Ear|Horn|Bell|Plumage))|^(tail|trunk)/;
export const inLimb = (joint: JointName): boolean => LIMB.test(joint);

/** The Story API classes (WP4.1), Alice's names without the `S` prefix, and `Light`. */
export const STORY_CLASSES = [
  'Scene',
  'Camera',
  'Biped',
  'Quadruped',
  'Flyer',
  'Swimmer',
  'Slitherer',
  'Prop',
  'Transport',
  'Ground',
  'Billboard',
  'Text',
  // StoryStage's own (spec 21, section 5): a light the learner places.
  'Light',
] as const;
export type StoryClass = (typeof STORY_CLASSES)[number];

// ---- Styles ----------------------------------------------------------------------------------

/** Alice's animation styles. The default is `beginAndEndGently`. */
export const ANIMATION_STYLES = [
  'beginAndEndGently',
  'beginGentlyAndEndAbruptly',
  'beginAbruptlyAndEndGently',
  'beginAndEndAbruptly',
] as const;
export type AnimationStyle = (typeof ANIMATION_STYLES)[number];

/**
 * How far through an animation of the given style we are, for progress `p` from 0 to 1.
 * The runtime, the stage and the fake stage all use this one function, so they agree exactly.
 */
export function ease(style: AnimationStyle, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  switch (style) {
    case 'beginAndEndGently':
      return p * p * (3 - 2 * p);
    case 'beginGentlyAndEndAbruptly':
      return p * p;
    case 'beginAbruptlyAndEndGently':
      return 1 - (1 - p) * (1 - p);
    case 'beginAndEndAbruptly':
      return p;
  }
}

/** Shot types for smart-camera blocks and storyboard frames (WP4.10, WP10.6). */
export const SHOT_TYPES = [
  'wide',
  'medium',
  'closeUp',
  'overTheShoulder',
  'follow',
  'twoShot',
] as const;
export type ShotType = (typeof SHOT_TYPES)[number];

// ---- What a scene starts with ----------------------------------------------------------------

/**
 * The simple shapes a stand-in can be drawn as (format 1.21.0): Alice's six, and its billboard, a
 * flat board. `StandIn.size` is each one's box, so nothing else about it is saved:
 *
 * - `box`: its sides. `ball`: its diameter, the same all three ways.
 * - `cylinder` and `cone`: X and Z the diameter across the base, Y the height, a cone's point at the
 *   top.
 * - `disc`: flat on the ground, X and Z its diameter. `ring`: flat as well, X and Z its whole width,
 *   and Y how thick its tube is, so the hole is X less two Ys.
 * - `billboard`: X its width and Y its height, facing the front.
 *
 * They stand on their origin, as a model does, but a `ball`, a `disc` and a `ring` have it at their
 * centre, as in Alice, so what was placed and turned there lands the same here.
 */
export const STAND_IN_SHAPES = [
  'box',
  'ball',
  'cylinder',
  'cone',
  'disc',
  'ring',
  'billboard',
  'text',
] as const;
export type StandInShape = (typeof STAND_IN_SHAPES)[number];

/**
 * A labelled outline standing in for a model that isn't in Backstage yet (WP10.9), or a simple shape
 * (`shape`).
 */
export interface StandIn {
  readonly standIn: string;
  /**
   * The simple shape it's drawn as, one of `STAND_IN_SHAPES` (format 1.21.0). It's never worked out
   * from the label, as a learner may call a stand-in "Box". Text, not `StandInShape`, as a film from a
   * newer StoryStage may have one this one doesn't know: read it with `shapeOf`.
   */
  readonly shape?: string;
  /**
   * Its box, in metres at scale 1: width (X), height (Y) and depth (Z), each above 0 and at most
   * 1,000. It stands on its origin, centred across and front to back, as a model does: from
   * (-w/2, 0, -d/2) to (w/2, h, d/2). Without it, the stage's usual stand-in box. `transform.scale`
   * multiplies it, as it does a model. An imported Alice world gives each stand-in its object's size in Alice (spec 19).
   */
  readonly size?: Vec3;
}

/** The shape a stand-in is drawn as, or `null` for the labelled outline: no shape, or an unknown one. */
export const shapeOf = ({ shape }: StandIn): StandInShape | null =>
  STAND_IN_SHAPES.find((s) => s === shape) ?? null;

/** The class an object of a shape is, which a scene's cast and its frames don't say themselves. */
export const classOfShape = (shape: StandInShape): 'Text' | 'Billboard' | 'Prop' =>
  shape === 'text' ? 'Text' : shape === 'billboard' ? 'Billboard' : 'Prop';

/**
 * How a picture lies on a simple shape, where that isn't the usual way (format 1.21.0): `net`, as in
 * Alice, which cuts one picture up over the whole shape, like a paper net. The usual way, which
 * nothing names, shows the picture whole, on each face of a box.
 */
export const PICTURE_LAYOUTS = ['net'] as const;
export type PictureLayout = (typeof PICTURE_LAYOUTS)[number];

/**
 * How the picture on a simple shape is lit, where that isn't the usual way (format 1.21.0): `scene`,
 * as bright as its file by day and dim at night. The usual way, which nothing names, is always as
 * bright as its file, as a billboard's is.
 */
export const PICTURE_LIGHTS = ['scene'] as const;
export type PictureLight = (typeof PICTURE_LIGHTS)[number];

/**
 * Whether an object can show a picture there (format 1.21.0): a billboard has a front and a back, and
 * a simple shape has one picture, its `front`. 3D text, a labelled outline and
 * Backstage's models have none.
 */
export function takesPicture(
  { class: cls, model }: { readonly class: string; readonly model: BackstageId | StandIn },
  side: 'front' | 'back',
): boolean {
  if (typeof model === 'string') return false;
  if (cls === 'Billboard') return true;
  const shape = shapeOf(model);
  return side === 'front' && shape !== null && classOfShape(shape) === 'Prop';
}

/** The size a new one of each shape starts at, as `StandIn.size`: 1 metre across, as in Alice. */
export const STARTING_SIZE: Readonly<Record<StandInShape, Vec3>> = {
  box: { x: 1, y: 1, z: 1 },
  ball: { x: 1, y: 1, z: 1 },
  cylinder: { x: 1, y: 1, z: 1 },
  cone: { x: 1, y: 1, z: 1 },
  disc: { x: 1, y: 0.01, z: 1 },
  ring: { x: 1, y: 0.25, z: 1 },
  billboard: { x: 1, y: 1, z: 0.01 },
  // Its lines are 1 metre tall, and its letters 8% as thick as they are tall (the owner, 31 Dec
  // 2026): `TEXT_LETTERS` × 0.08. Its width means nothing.
  text: { x: 0.01, y: 1, z: 0.0625 },
};

/**
 * How far a stand-in's origin is above its underside, in metres at scale 1. A ball and a ring have
 * theirs at the centre, as in Alice, so one placed at 0 is half in the ground. A disc is measured as
 * 1 cm thick.
 */
export function originHeight(model: BackstageId | StandIn): number {
  const shape = typeof model === 'string' ? null : shapeOf(model);
  if (shape === 'disc') return 0.005;
  if (shape !== 'ball' && shape !== 'ring') return 0;
  return ((model as StandIn).size ?? STARTING_SIZE[shape]).y / 2;
}

/**
 * Whether two are the same thing: the same Backstage id, or stand-ins with the same label and shape.
 * So a learner's own stand-in called "Ball" isn't the simple shape. Their sizes may differ.
 */
export const sameModel = (a: BackstageId | StandIn, b: BackstageId | StandIn): boolean =>
  typeof a === 'string' || typeof b === 'string'
    ? a === b
    : a.standIn === b.standIn && a.shape === b.shape;

/** One name for each thing `sameModel` tells apart, to use as a key. */
export const modelKeyOf = (model: BackstageId | StandIn): string =>
  typeof model === 'string'
    ? model
    : model.shape === undefined
      ? `standIn:${model.standIn}`
      : `shape:${model.shape}:${model.standIn}`;

/**
 * The most characters of 3D text that are kept in a set-up, and drawn. A block's words can be far
 * longer (`setValue`), so the stage draws this many of them.
 */
export const TEXT_MODEL_LENGTH = 1000;

/**
 * How big 3D text's letters are, as a share of a line's height (`StandIn.size`'s Y): the size a font
 * goes by. The rest is the room under them, for the tail of a "g". Alice gives the letters' size.
 */
export const TEXT_LETTERS = 100 / 128;

/** How a placed light shines (spec 21, section 5): all round, or in a cone the way it faces. */
export type LightKind = 'point' | 'spot';

/** What a placed light gives out, from its Backstage item. */
export interface LightLook {
  readonly kind: LightKind;
  /** A paint name from the Story API's list, or a `#rrggbb` colour. */
  readonly colour: string;
  /** 0 to 1. */
  readonly brightness: number;
  /** How far its light reaches, in metres, above 0. It fades to nothing there. */
  readonly reach: number;
  /** A spotlight's whole cone, side to side, in degrees: from 1 to 160. Default 40. */
  readonly coneDegrees?: number;
}

/** What a set-up can change of a light: everything but its kind, which its name and picture say. */
export type LightChange = Partial<Omit<LightLook, 'kind'>>;

export interface SceneObjectSetup {
  readonly id: ObjectId;
  readonly model: BackstageId | StandIn;
  readonly class: StoryClass;
  /** Where it is in the scene's space, whatever it rides on. */
  readonly transform: Transform;
  /** 0 (invisible) to 1. Default 1. */
  readonly opacity?: number;
  /** A paint name from the Story API's list, or a `#rrggbb` colour. */
  readonly paint?: string;
  /**
   * The colour of a billboard's back, as `paint` is (format 1.21.0). Only on a `Billboard`. Left out,
   * its back is as its front.
   */
  readonly backPaint?: string;
  /**
   * The pictures on a billboard's front and back (format 1.21.0): each the id of one the film holds
   * (`manifest.pictures`). A side with none shows its colour. A simple shape's one picture is its
   * `frontPicture` (`takesPicture`). Nothing else has either.
   */
  readonly frontPicture?: string;
  readonly backPicture?: string;
  /**
   * How the picture on a simple shape lies (format 1.21.0). Only beside its `frontPicture`. Left out,
   * it's shown whole. Only the Alice import sets it, and it goes when the picture does.
   */
  readonly pictureLayout?: PictureLayout;
  /**
   * How the picture on a simple shape is lit (format 1.21.0), a learner's choice about the shape. Only
   * beside its `frontPicture`. Left out, it's always as bright as its file. Another picture put there
   * keeps it, and it goes when the picture is taken off.
   */
  readonly pictureLight?: PictureLight;
  /** The object this one rides on (Alice's vehicle). Default: the scene. */
  readonly vehicle?: ObjectId | null;
  /**
   * Its pose (07-ux section 7.2): each joint's turn from its rest pose, in the joint's own axes,
   * as a unit quaternion. Joints only turn (decision 0051; but see `jointPlaces`, 0109). A joint
   * left out stays at rest.
   */
  readonly joints?: { readonly [joint: JointName]: Quat };
  /**
   * How far a joint is from where its model has it, before any turn (format 1.21.0; spec 25), with
   * all that hangs from it. In metres at the model's own size, along the axes the joint has at
   * rest. A joint left out is where the model has it. Only an Alice world sets it, for now.
   */
  readonly jointPlaces?: { readonly [joint: JointName]: Vec3 };
  /**
   * Whose axes its joints' blocks go by (format 1.21.0). `'alice'` is for one of our models in the
   * place of one of Alice's, whose limbs point another way: "turn left" bends an elbow as it did in
   * Alice. It changes no pose (`joints`). Left out, they go by the model's own. Only the Alice import
   * sets it, and it means nothing on a model that has Alice's axes already.
   */
  readonly jointAxes?: 'alice';
  /**
   * A light's own values where the set-up changes them, over its Backstage item's (spec 21,
   * section 5). A stand-in with this is a light too. It means nothing on anything else.
   */
  readonly light?: LightChange;
  /**
   * The words a 3D text starts with, at most `TEXT_MODEL_LENGTH` characters, on as many lines as it
   * has line breaks (format 1.21.0). Only on a `Text`. Empty, it draws nothing. Left out,
   * it's a labelled outline until a block sets its words, as before.
   */
  readonly text?: string;
}

/** A place a track goes through, in the scene's space. */
export interface TrackPoint {
  readonly position: Vec3;
  /** Which way the track points here, in turns to the left from the front. Left out: worked out. */
  readonly heading?: number;
}

/** A line that things go along: rails, or a hidden one (spec 24). */
export interface TrackSetup {
  readonly id: string;
  readonly points: readonly TrackPoint[];
  /** Whether it goes on from the last point to the first. */
  readonly looped: boolean;
  /** Rails, `gauge` metres apart. Left out, the line shows only while editing. */
  readonly rails?: { readonly gauge: number };
}

export interface SceneSetup {
  /** Backstage's Backdrops section: ground, sky, lighting and fog. */
  readonly backdrop: {
    readonly ground?: BackstageId;
    /**
     * How solid the ground is all through the scene, 0 (can't be seen) to 1 (format 1.21.0). Left
     * out, it's the ground's own. Only beside a `ground`.
     */
    readonly groundOpacity?: number;
    /**
     * Whether a camera outside the Room sees into it, as in Alice (format 1.21.0). Left out, its
     * walls are solid from both sides. Only beside a `ground`, and it means nothing but in the Room.
     */
    readonly roomOpen?: boolean;
    readonly sky?: BackstageId;
    readonly lighting?: BackstageId;
    /** 0 (none) to 1 (thick). */
    readonly fog?: number;
  };
  readonly objects: readonly SceneObjectSetup[];
  readonly camera: { readonly transform: Transform; readonly fieldOfViewDegrees?: number };
  /** Camera and object markers (WP5.4). */
  readonly markers: readonly { readonly id: string; readonly transform: Transform }[];
  /** Whether everything casts a shadow (WP26.3). They're on unless this is false. */
  readonly shadows?: boolean;
  /** The scene's tracks (spec 24, format 1.21.0). Left out when there are none. */
  readonly tracks?: readonly TrackSetup[];
}
