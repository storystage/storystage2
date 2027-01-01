/**
 * WP0.8 contract: what a running program asks of the stage, what it can ask back, and what the
 * stage tells it. The runtime worker sends these over its messages (`@storystage/runtime`), and
 * a bridge on the main thread hands them to the stage (`@storystage/stage`).
 *
 * The design follows spike 1.4 (`docs/spikes/REPORT.md`):
 * - commands carry a start time and a duration on the scene clock, and are sent ahead of time;
 * - movements are **relative and additive**, so overlapping commands on one object compose in
 *   any order and the scene at any time is a pure function of the commands so far;
 * - anything that depends on where things are when a command starts ("move to", "turn to
 *   face", "forward") is worked out by the stage at that start time, so the runtime doesn't need
 *   its own copy of the scene.
 *
 * Colours are paints: a name from the Story API's `Color` list, or `#rrggbb`. The sky, light and
 * fog belong to the scene, so their commands and questions use the object `SCENE`.
 */
import type { NodeId } from '@storystage/ast';
import type { ENUMS } from './catalog/types.ts';
import type {
  AnimationStyle,
  JointName,
  Micros,
  ObjectId,
  Quat,
  ShotType,
  Transform,
  Vec3,
} from './vocabulary.ts';

type EnumOf<K extends keyof typeof ENUMS> = (typeof ENUMS)[K][number];

/**
 * What a command or question can be about besides a point: an object, a marker (by its id, as
 * `SceneSetup.markers` has it) or one of an object's joints (spec 02, section 5, rule 6).
 */
export type Target = ObjectId | { readonly object: ObjectId; readonly joint: JointName };

/**
 * Which axes a relative command uses: the scene's, the object's own, or another object's or a
 * marker's (Alice's "as seen by"). They're as they are when the command starts, but for a move by
 * the object's own, which follows its turns.
 */
export type Space = 'scene' | 'self' | { readonly asSeenBy: ObjectId };

/** How a speech or thought bubble looks: Alice's details on `say` and `think`. */
export interface BubbleLook {
  readonly position: EnumOf<'BubblePosition'>;
  readonly textScale: number;
  readonly textStyle: EnumOf<'TextStyle'>;
  readonly font: EnumOf<'TextFont'>;
  readonly textColour: string;
  readonly fillColour: string;
  readonly outlineColour: string;
}

/** How the stage chooses an orientation (Alice's `orientToUpright`, `pointAt`, `orientTo`). */
export type Orientation =
  /** Upright, keeping the way it faces. */
  | 'upright'
  /** Facing straight at the target, its top towards `up`. */
  | { readonly pointAt: Target }
  /** The same way round as the target. */
  | { readonly lineUpWith: Target };

/**
 * Where a character walks to (WP4.5): a thing, or out of the picture past one of its edges, as
 * the camera sees it when the walk starts.
 */
export type Destination = Target | { readonly edge: EnumOf<'SceneEdge'> };

/** How a character goes: walking or running. */
export type Gait = 'walk' | 'run';

/** The ways a character's whole body can rest (WP4.5). */
export type Posture = 'sit' | 'stand' | 'lie' | 'fall';

/** The particle effects an object can make (spec 21, section 4.1). */
export const EFFECTS = ['smoke', 'sparkles', 'snow', 'embers', 'splash', 'bubbles'] as const;
export type Effect = (typeof EFFECTS)[number];

/** The weathers a scene can have (spec 21, section 4.2). */
export const WEATHERS = ['clear', 'rain', 'snow', 'embers', 'sparkles', 'bubbles'] as const;
export type WeatherKind = (typeof WEATHERS)[number];

/**
 * How long an effect's last particles drift on after it stops giving them out. It's fixed for each
 * effect, whatever its size and whatever the device, so it never changes how long a scene lasts.
 */
export const EFFECT_LINGERS: Readonly<Record<Effect, Micros>> = {
  smoke: 2_000_000,
  sparkles: 1_200_000,
  snow: 2_000_000,
  embers: 1_500_000,
  splash: 800_000,
  bubbles: 2_000_000,
} as Record<Effect, Micros>;

/** The film's colours (spec 21, section 6). */
export const COLOUR_LOOKS = ['natural', 'blackAndWhite', 'sepia', 'night', 'warm', 'cool'] as const;
export type ColourLook = (typeof COLOUR_LOOKS)[number];

interface Timed {
  /** Unique and increasing per run; ties at the same start time are applied in this order. */
  readonly seq: number;
  readonly object: ObjectId;
  readonly start: Micros;
  /** 0 means instant. */
  readonly duration: Micros;
  readonly style: AnimationStyle;
}

export type StageCommand =
  /**
   * Move by a distance, in metres, along the given axes. Along its own (`self`), it goes the way it
   * faces at each moment, so a turn meanwhile bends its path (spec 02, section 2, rule 3).
   */
  | (Timed & { readonly kind: 'translate'; readonly by: Vec3; readonly space: Space })
  /** Turn about an axis, in turns (Alice's "revolutions": 0.25 is a quarter turn). */
  | (Timed & {
      readonly kind: 'rotate';
      readonly axis: Vec3;
      readonly turns: number;
      readonly space: Space;
    })
  /**
   * Resize by a factor per axis (1 is no change). Keeping the volume (`isVolumePreserved`) is
   * the Story API's sum, not the stage's: it sends the factors that do it.
   */
  | (Timed & { readonly kind: 'resize'; readonly factor: Vec3 })
  /** Set one dimension, in metres, keeping what `policy` says; worked out at `start`. */
  | (Timed & {
      readonly kind: 'setSize';
      readonly dimension: 'width' | 'height' | 'depth';
      readonly to: number;
      readonly policy: EnumOf<'SetDimensionPolicy'>;
    })
  /**
   * Move to a target's position, or a point; the stage works out the distance at `start`. A
   * `smooth` path curves in and out, as Alice's does; the default is a straight line.
   */
  | (Timed & {
      readonly kind: 'moveTo';
      readonly target: Target | Vec3;
      readonly pathStyle?: EnumOf<'PathStyle'>;
    })
  /** Move `amount` metres straight towards a target (away from it if negative); worked out at `start`. */
  | (Timed & { readonly kind: 'moveToward'; readonly target: Target; readonly amount: number })
  /**
   * Take on a target's position and orientation. With `goodView`, the camera instead moves to
   * a place that shows the target well (Alice's `moveAndOrientToAGoodVantagePointOf`).
   */
  | (Timed & {
      readonly kind: 'moveAndOrientTo';
      readonly target: Target;
      readonly goodView?: boolean;
      readonly pathStyle?: EnumOf<'PathStyle'>;
    })
  /**
   * Move beside a target, by both objects' boxes, or the skin a joint moves, leaving `gap` metres;
   * worked out at `start`. Its own is as it will face once any turn that starts with it is done.
   */
  | (Timed & {
      readonly kind: 'place';
      readonly relation: EnumOf<'SpatialRelation'>;
      readonly target: Target;
      readonly gap: number;
      readonly pathStyle?: EnumOf<'PathStyle'>;
    })
  /**
   * Goes along one of the scene's tracks (spec 24, section 3), by its id, as `SceneSetup.tracks`
   * has it. If it isn't on the track already it goes straight to its start first, or its end if
   * it's going backwards. The duration is all of it, the way there too: `naturalDuration` gives
   * it for `speed`, which nothing else reads. `beginAndEndAbruptly` keeps the speed steady.
   */
  | (Timed & {
      readonly kind: 'goAlong';
      readonly track: ObjectId;
      /** Metres a second. Absent is a person's or animal's own walk, or 2 for anything else. */
      readonly speed?: number;
      readonly backwards?: boolean;
      /** Times round a loop: absent is 1. An open track is always gone along once, to its end. */
      readonly laps?: number;
      /** Whether it faces the way the track goes: absent is yes. */
      readonly faceAlong?: boolean;
    })
  /**
   * Where the joystick is pushed (spec 22, section 5.2), each from -1 to 1. It holds until the
   * object's next one, so its `duration` is 0; 0 and 0 stops it at once. It goes on the level, and
   * turns about the scene's upright: all the way across is a quarter turn a second, to its right.
   */
  | (Timed & {
      readonly kind: 'steer';
      readonly forwards: number;
      readonly across: number;
      /** Metres a second, pushed all the way. Absent is as `goAlong` has it. */
      readonly speed?: number;
    })
  /** Turn to face a target; worked out at `start`. */
  | (Timed & { readonly kind: 'turnToFace'; readonly target: Target })
  /** Turn to an orientation; worked out at `start`. `up` is the scene unless it says otherwise. */
  | (Timed & { readonly kind: 'orient'; readonly to: Orientation; readonly up?: Target })
  /** Turn one joint, in turns, about an axis in the joint's own space. */
  | (Timed & {
      readonly kind: 'joint';
      readonly joint: JointName;
      readonly axis: Vec3;
      readonly turns: number;
    })
  /**
   * Move one joint out of its place, and all that hangs from it (spec 25, section 2.4), by `by`
   * metres in the scene: only in films from Alice. `along: 'joint'` goes along the joint's own axes,
   * as the film has turned them at each moment. `'straight'` goes along the scene's axes at `start`,
   * and then it keeps to its line from what it hangs from. Straightening out doesn't put it back.
   */
  | (Timed & {
      readonly kind: 'jointMove';
      readonly joint: JointName;
      readonly by: Vec3;
      readonly along: 'joint' | 'straight';
    })
  /** Put every joint's turn back as the model has it, or fold or spread a flyer's wings. */
  | (Timed & {
      readonly kind: 'pose';
      readonly pose: 'straight' | 'wingsFolded' | 'wingsSpread';
    })
  /** Fade to an opacity, 0 to 1. */
  | (Timed & { readonly kind: 'opacity'; readonly to: number })
  /**
   * Change paint, blending from the old one over the duration, as Alice does. `null` takes the
   * paint off, back to the model's own colours.
   */
  | (Timed & { readonly kind: 'paint'; readonly paint: string | null })
  /** Change a billboard's back paint, blending as `paint` does; `null` is the back as it was made. */
  | (Timed & { readonly kind: 'backPaint'; readonly paint: string | null })
  /** Change a 3D text model's words (instant). */
  | (Timed & { readonly kind: 'text'; readonly text: string })
  /**
   * Show a speech or thought bubble for the duration. Without `look`, Alice's defaults. A
   * `caption` is a speak line's (WP14.3, spec 06 section 4.7): a film subtitle that the studio
   * draws and voices, not a bubble; `line` is the script line's id (the production's `LineId`).
   * `node` is the block that said it, so the Sound view's Speech bars and Rehearse's timing can
   * pair a caption with its block exactly, even when two start at once (asked by S5, 27 Nov).
   */
  | (Timed & {
      readonly kind: 'say';
      readonly text: string;
      readonly bubble: 'say' | 'think' | 'caption';
      readonly look?: BubbleLook;
      readonly line?: string;
      readonly node?: NodeId;
    })
  /** Ride on another object, or on the scene again (instant). */
  | (Timed & { readonly kind: 'vehicle'; readonly vehicle: ObjectId | null })
  /** The camera frames its targets with a shot type (WP4.10); `object` is the camera. */
  | (Timed & {
      readonly kind: 'shot';
      readonly shot: ShotType;
      readonly targets: readonly Target[];
    })
  /** The camera's vertical viewing angle, in turns, as Alice gives it; `object` is the camera. */
  | (Timed & { readonly kind: 'lens'; readonly verticalAngle: number })
  /** The sky's colour, which fog fades to (Alice's atmosphere colour); `object` is `SCENE`. */
  | (Timed & { readonly kind: 'atmosphere'; readonly colour: string })
  /** The colour of the light from above or from below; `object` is `SCENE`. */
  | (Timed & { readonly kind: 'light'; readonly from: 'above' | 'below'; readonly colour: string })
  /** Fog, 0 (none) to 1 (thick), as in `SceneSetup`; `object` is `SCENE`. */
  | (Timed & { readonly kind: 'fog'; readonly density: number })
  /**
   * Fades the whole picture towards black: 0 is clear and 1 is black; `object` is `SCENE`.
   * Loading a scene clears it. Going to another scene, and crossfading to one, are the
   * production's (WP8.3), not the stage's.
   */
  | (Timed & { readonly kind: 'fade'; readonly to: number })
  /**
   * Gives out particles for the duration, from the middle of the object (its foot, for a splash)
   * or from one of its joints: one puff, from where it is as the puff starts, or, with `repeat`, a
   * stream that leaves them behind as it moves (spec 21, section 4). They drift on for `lingers`
   * after it (`EFFECT_LINGERS`), and a scene that ends by itself waits for them. `size` is 1
   * for a size that suits the object. Without a `colour`, the effect has its own.
   */
  | (Timed & {
      readonly kind: 'effect';
      readonly effect: Effect;
      readonly joint?: JointName;
      readonly size: number;
      readonly colour?: string;
      readonly repeat?: boolean;
      readonly lingers: Micros;
    })
  /**
   * Changes the weather, the old thinning out as the new comes in; `object` is `SCENE`.
   * `heaviness` is 0 to 1. `clear` ends it. Loading a scene clears it too.
   */
  | (Timed & {
      readonly kind: 'weather';
      readonly weather: WeatherKind;
      readonly heaviness: number;
    })
  /**
   * Changes a placed light (spec 21, section 5): only what's given, the rest staying as it is.
   * `brightness` is 0 to 1, `colour` a paint name or `#rrggbb`, and `reach` metres above 0.
   */
  | (Timed & {
      readonly kind: 'lamp';
      readonly brightness?: number;
      readonly colour?: string;
      readonly reach?: number;
    })
  /*
   * Camera looks (spec 21, section 6): the finished picture, but not its titles or captions.
   * `object` is the camera. Loading a scene clears them, and in a crossfade each scene keeps its
   * own.
   */
  /**
   * Keeps the target sharp, following it, and blurs what's nearer and further. `blur` is 0 to 1.
   * `null` is everything in focus again. The camera doesn't turn.
   */
  | (Timed & { readonly kind: 'focus'; readonly target: Target | null; readonly blur: number })
  /** Changes the film's colours. */
  | (Timed & { readonly kind: 'colourLook'; readonly look: ColourLook })
  /** Darkens the picture's corners, 0 (not at all) to 1. */
  | (Timed & { readonly kind: 'darkCorners'; readonly amount: number })
  /** Light flaring in the lens, 0 (none) to 1. */
  | (Timed & { readonly kind: 'sunFlare'; readonly amount: number })
  /*
   * Character actions (WP4.5) and faces (WP4.6). Each takes its own time: the Story API asks
   * `naturalDuration` and sends that. Another duration stretches or squeezes the action. On a
   * model without a humanoid skeleton the body moves, but no limb does.
   */
  /**
   * Walks or runs the shortest way round what's in the way when it starts. To a thing, it
   * stops in front of it, facing it; onto a marker, it stops on it. Past an edge, it ends out of
   * the picture.
   */
  | (Timed & {
      readonly kind: 'walk';
      readonly to: Destination;
      readonly gait: Gait;
      /**
       * How (the `way` detail): absent is `usual`. Backwards faces away from where it goes;
       * sideways faces side-on to it, going to its own left or right, and turns as the path bends.
       * Sneaking, crawling, backwards and sideways have one pace, whatever the gait.
       */
      readonly way?: EnumOf<'Way'>;
    })
  /** Starts out of the picture past an edge, and walks or runs in to where it is now. */
  | (Timed & {
      readonly kind: 'enter';
      readonly from: EnumOf<'SceneEdge'>;
      readonly gait: Gait;
      /** How, as for `walk`. */
      readonly way?: EnumOf<'Way'>;
    })
  /**
   * Sits (on `on`, which it moves onto, or on the ground), stands up, lies down, or falls over
   * and lies where it falls. Standing up from sitting on something leaves it in front of it.
   */
  | (Timed & { readonly kind: 'posture'; readonly posture: Posture; readonly on?: Target })
  /**
   * The nearer hand reaches the nearest point of the target, or as near as it gets. `touch`
   * brings the hand back; `stay` leaves it there until the next posture, reach or `pose`.
   */
  | (Timed & { readonly kind: 'reach'; readonly target: Target; readonly then: 'touch' | 'stay' })
  /**
   * Reaches the target and holds it: from then on it moves with the hand, until `putDown`.
   * Its `transform` is still relative to the scene.
   */
  | (Timed & { readonly kind: 'pickUp'; readonly target: ObjectId })
  /** Puts a held thing down on the ground in front. Putting down what isn't held does nothing. */
  | (Timed & { readonly kind: 'putDown'; readonly target: ObjectId })
  /**
   * Plays a clip once: one of the model's own, by its name, or else one from the stage's shared
   * library, which plays on any humanoid. With `repeat`, a clip that loops plays at its own pace,
   * again and again, for the duration, rather than once stretched over it (`doMove`'s
   * `keepGoingFor`).
   */
  | (Timed & { readonly kind: 'clip'; readonly clip: string; readonly repeat?: boolean })
  /** A gesture from the shared library: wave, nod, shrug, clap or point. */
  | (Timed & { readonly kind: 'gesture'; readonly gesture: EnumOf<'Gesture'> })
  /**
   * Changes the face to an expression, which stays until the next one. `blink` closes the eyes
   * and opens them again. A model without that face shows no change.
   */
  | (Timed & { readonly kind: 'expression'; readonly expression: EnumOf<'Expression'> })
  /**
   * Turns the head, and the eyes where the model has them, to follow the target as far as a
   * neck turns, whatever the body is doing, until the next `lookAt`. `null` stops looking.
   */
  | (Timed & { readonly kind: 'lookAt'; readonly target: Target | null })
  /**
   * Plays a sound (`playAudio`; decision 0076, workplan 11.7): `sound` names it exactly as the
   * block does, an imported clip's id (`sn1`) or a shelf sound's Backstage id, and `duration` is
   * the part the film uses, its trim, so the block takes as long as its sound does, as Alice's
   * does. The stage shows nothing for it and doesn't play it: Rehearse's player does
   * (`packages/sound`), and the export mixes it from the measured timeline (spec 08 section 4).
   * A sound the production hasn't got is `missing`, with a `duration` of 0: silent, and listed by
   * the stage's `missing()`. `object` is the thing whose `playAudio` it was, and `node` the block
   * itself (its `NodeId`), so the studio's Sound view can go to it, even when two start at once.
   */
  | (Timed &
      SoundPart & {
        readonly kind: 'sound';
        readonly sound: string;
        readonly missing?: true;
        readonly node?: NodeId;
      });

/**
 * How a block plays its sound, where that isn't the whole of the part the film uses at full
 * loudness (workplan 11.13): what every player of a `sound` command needs beside its `duration`.
 */
export interface SoundPart {
  /** Where it plays from, inside the part the film uses. */
  readonly playFrom?: Micros;
  /**
   * Its loudness as `[time, level]` points, from the sound's start, to ramp between in straight
   * lines: the block's volume and fades, from 0 to 1. Full loudness without it.
   */
  readonly level?: readonly (readonly [Micros, number])[];
}

/** The `SoundPart` of a command or of a sound measured from one, each only if it's there. */
export const soundPart = ({ playFrom, level }: SoundPart): SoundPart => ({
  ...(playFrom === undefined ? {} : { playFrom }),
  ...(level === undefined ? {} : { level }),
});

export type StageCommandKind = StageCommand['kind'];

/** A command without its timing: what `naturalDuration` asks about. */
export type StageAction = StageCommand extends infer C
  ? C extends StageCommand
    ? Omit<C, 'seq' | 'start' | 'duration' | 'style'>
    : never
  : never;

/** Questions a running program can ask (the Story API's functions). Answered on the main thread. */
export type StageQuery =
  | { readonly kind: 'transform'; readonly object: Target; readonly at: Micros }
  /** Where a thing is and which way it points, as it's drawn: a joint with all that moves it. */
  | { readonly kind: 'drawn'; readonly object: Target; readonly at: Micros }
  /** Between two things as they're drawn, in metres. */
  | {
      readonly kind: 'distance';
      readonly from: Target;
      readonly to: Target;
      readonly at: Micros;
    }
  | {
      readonly kind: 'isColliding';
      readonly a: ObjectId;
      readonly b: ObjectId;
      readonly at: Micros;
    }
  | { readonly kind: 'isVisible'; readonly object: ObjectId; readonly at: Micros }
  /** Width (x), height (y) and depth (z) in metres, in its own axes, as it is now. */
  | { readonly kind: 'size'; readonly object: Target; readonly at: Micros }
  | { readonly kind: 'look'; readonly object: ObjectId; readonly at: Micros }
  | { readonly kind: 'vehicle'; readonly object: ObjectId; readonly at: Micros }
  | { readonly kind: 'sceneLook'; readonly at: Micros }
  /** What a placed light is giving out, as the set-up and program have it. */
  | { readonly kind: 'lamp'; readonly object: ObjectId; readonly at: Micros }
  /** The camera's vertical viewing angle, in turns. */
  | { readonly kind: 'lens'; readonly at: Micros }
  /**
   * How long an action takes at its own pace if it starts at `at`: a walk by the length of its
   * way, a clip or gesture by its length on that model, a puff of an effect half a second, going
   * along a track by its speed. Any other command is instant, 0.
   */
  | { readonly kind: 'naturalDuration'; readonly action: StageAction; readonly at: Micros }
  /**
   * An object's joints in a chain (`getJointChain`), from the root out: `neck` is its neck,
   * `tail` its tail joints and then the tip. Empty if its model has none.
   */
  | {
      readonly kind: 'jointChain';
      readonly object: ObjectId;
      readonly chain: EnumOf<'JointChain'>;
      readonly at: Micros;
    };

/** How a model looks. A paint the model was made with, not one set since, is `null`. */
export interface Look {
  readonly paint: string | null;
  readonly opacity: number;
  /** A billboard's back paint. */
  readonly backPaint: string | null;
  /** A 3D text model's words. */
  readonly text: string | null;
}

/** The sky, light and fog. Colours are `#rrggbb`. */
export interface SceneLook {
  readonly atmosphere: string;
  readonly fromAbove: string;
  readonly fromBelow: string;
  readonly fog: number;
}

/** A placed light's values. The colour is `#rrggbb`, and the reach metres. */
export interface LampLook {
  readonly brightness: number;
  readonly colour: string;
  readonly reach: number;
}

/** Where a thing is as it's drawn, in the scene's axes. */
export interface DrawnPlace {
  readonly position: Vec3;
  /**
   * Its turn: +Z is the way it points, and +Y its top. A joint of an arm, a leg, a wing or a tail
   * points along it, and any other joint, such as a head, the way its model faces at rest. Alice's
   * models have joints made to point, and theirs point as they were made.
   */
  readonly rotation: Quat;
  /** The turn of the axes that a `joint` command turns it in: `rotation`, for anything else. */
  readonly axes: Quat;
}

export type StageQueryResult =
  | { readonly kind: 'transform'; readonly value: Transform }
  | { readonly kind: 'drawn'; readonly value: DrawnPlace }
  | { readonly kind: 'distance' | 'lens'; readonly value: number }
  | { readonly kind: 'naturalDuration'; readonly value: Micros }
  | { readonly kind: 'jointChain'; readonly value: readonly JointName[] }
  | { readonly kind: 'isColliding' | 'isVisible'; readonly value: boolean }
  /**
   * `centre` is the middle of its box from its origin, in metres along its own axes, as it is now.
   * Most models stand on their origin, so theirs is half their height up; a light's is 0.
   */
  | { readonly kind: 'size'; readonly value: Vec3; readonly centre: Vec3 }
  | { readonly kind: 'look'; readonly value: Look }
  | { readonly kind: 'vehicle'; readonly value: ObjectId | null }
  | { readonly kind: 'sceneLook'; readonly value: SceneLook }
  | { readonly kind: 'lamp'; readonly value: LampLook };

/**
 * What a program wants the stage to keep an eye on, from its listeners. Collisions and keys
 * need nothing: the stage always reports them. Proximity needs its distance, and view events
 * cost something on every frame (decision 0051), so the stage tests only what's asked for.
 */
export type Watch =
  | {
      readonly kind: 'proximity';
      readonly a: readonly ObjectId[];
      readonly b: readonly ObjectId[];
      readonly distance: number;
    }
  | { readonly kind: 'view'; readonly objects: readonly ObjectId[] }
  /** What the viewer may move while the scene plays (spec 23): two of these add up. */
  | { readonly kind: 'viewerMove'; readonly objects: readonly ObjectId[] };

/** What the stage and the learner do that a program's events listen for (WP6.2). */
export type StageEvent =
  /**
   * A click on the picture. `x` and `y` are fractions of it, from its left and its bottom edge,
   * as Alice gives them, so they don't depend on the window's size.
   */
  | {
      readonly kind: 'click';
      readonly object: ObjectId | null;
      readonly x: number;
      readonly y: number;
      readonly at: Micros;
    }
  | { readonly kind: 'key'; readonly key: string; readonly at: Micros }
  /** A key let go, for `heldKeyPolicy`. */
  | { readonly kind: 'keyRelease'; readonly key: string; readonly at: Micros }
  /**
   * Where the scene's joystick is now, sent as it changes (spec 22, section 5.2): `across` from -1,
   * left, to 1, right, and `forwards` from -1, backwards, to 1. It stays there until the next one.
   */
  | {
      readonly kind: 'steer';
      readonly across: number;
      readonly forwards: number;
      readonly at: Micros;
    }
  /** One of the joystick's two buttons, pressed and again while it's held, or let go. */
  | { readonly kind: 'button' | 'buttonRelease'; readonly button: 1 | 2; readonly at: Micros }
  | {
      readonly kind: 'collisionStart' | 'collisionEnd';
      readonly a: ObjectId;
      readonly b: ObjectId;
      readonly at: Micros;
    }
  /** For a `proximity` watch: `a` and `b` came within, or went beyond, its `distance`. */
  | {
      readonly kind: 'proximityEnter' | 'proximityExit';
      readonly a: ObjectId;
      readonly b: ObjectId;
      readonly distance: number;
      readonly at: Micros;
    }
  /** For a `view` watch: an object came into, or left, the camera's picture. */
  | {
      readonly kind: 'viewEnter' | 'viewExit';
      readonly object: ObjectId;
      readonly at: Micros;
    }
  /**
   * For a `viewerMove` watch: the viewer has moved something for the first time since picking it
   * up, by dragging it or by a step. A press alone isn't one.
   */
  | { readonly kind: 'drag'; readonly object: ObjectId; readonly at: Micros }
  /**
   * The viewer let go of something they had moved, on something else (spec 23, section 9): `onto`
   * is what it touches, the most overlapped first, then what its middle is lined up with in the
   * picture, in front or behind, nearest first, but never what rides on it. It's never empty: let go on nothing, it isn't sent.
   */
  | {
      readonly kind: 'dropped';
      readonly object: ObjectId;
      readonly onto: readonly ObjectId[];
      readonly at: Micros;
    };

/** Error codes the stage reports. The words the learner sees are chosen from the code elsewhere. */
export const STAGE_ERROR_CODES = [
  'unknown_object',
  'unknown_joint',
  'unknown_model',
  'bad_argument',
] as const;
export type StageErrorCode = (typeof STAGE_ERROR_CODES)[number];

export class StageError extends Error {
  readonly code: StageErrorCode;
  constructor(code: StageErrorCode, message: string) {
    super(message);
    this.name = 'StageError';
    this.code = code;
  }
}
