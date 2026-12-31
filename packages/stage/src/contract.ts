/**
 * WP0.8 contract: the stage interface. The runtime bridge, the Story API, the studio, export and
 * the self-test talk to the 3D stage only through this, never to Babylon.js directly (WP5.1).
 *
 * Owner: S3. A change here is a `contract` pull request, reviewed before the code that uses it.
 * Every implementation (the Babylon.js stage and `FakeStage`) passes `describeStageContract`.
 *
 * How time works (spike 1.4): commands are scheduled ahead of time with start times on the
 * scene clock, and `seek(t)` puts the scene into its state at `t`. That state is a pure function
 * of the setup and the commands scheduled so far, so live play, fixed-step export and tests all
 * see the same scene at the same time.
 */
import type {
  BackstageId,
  JointName,
  LightChange,
  Micros,
  ObjectId,
  Quat,
  SceneSetup,
  StageCommand,
  StageEvent,
  StageQuery,
  StageQueryResult,
  TrackSetup,
  Transform,
  Vec3,
  Watch,
} from '@storystage/story-api';
import type { Overlap } from './rods.ts';
import type { TrackStop } from './track.ts';

export interface Speech {
  readonly text: string;
  /** A `caption` is a speak line's, which the studio draws and voices (spec 06 section 4.7). */
  readonly bubble: 'say' | 'think' | 'caption';
  /** The script line a caption speaks, if it came from one (the production's `LineId`). */
  readonly line?: string;
}

/** A rendered frame, RGBA, top row first. */
export interface FrameImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** How a scene replaces the one before (WP8.3, spec 03 section 3.1). */
export interface LoadOptions {
  /**
   * Crossfade from the scene before over this much of the new scene's time, in microseconds:
   * the old scene is drawn over the new one, fading out. It keeps moving, as if its clock went on,
   * except that a stage drawing at "low" quality, live, may hold it still; an export always
   * shows it moving. It fires no events and answers nothing. With no scene before, there's
   * nothing to fade.
   */
  readonly crossfade?: Micros;
}

/**
 * Something a scene names that the stage couldn't find (spec 03 sections 1.3 and 2.2): a model,
 * which shows as a stand-in labelled with its name; a backdrop's ground, sky or lighting, which
 * is the default instead; or a posed joint the loaded model hasn't got, which is left out (never
 * reported for an object shown as a stand-in). The scene still loads and plays. A `sound` is one
 * a `sound` command named, scheduled since the load and marked `missing` (an imported clip that's
 * gone, or a shelf sound this Backstage hasn't got): it's silent, and the run goes on.
 */
export type Missing =
  | { readonly kind: 'model'; readonly object: ObjectId; readonly model: BackstageId }
  | { readonly kind: 'backdrop'; readonly id: BackstageId }
  | { readonly kind: 'joint'; readonly object: ObjectId; readonly joint: JointName }
  | { readonly kind: 'sound'; readonly sound: string };

/**
 * One step of an object by the viewer, for the Move things strip (spec 23, section 4).
 * - `left`, `right`, `away`, `nearer`: level, the way that arrow points in the picture as the
 *   camera sees it now (`away` is the up arrow). 10 cm, or 1 m for a big step.
 * - `up`, `down`: 10 cm, or 1 m.
 * - `turnLeft`, `turnRight`: an eighth of a turn, to the object's own left or right as Alice has
 *   it. In the scene view, `]` is the left one and `[` the right.
 */
export type ViewerStep =
  'left' | 'right' | 'away' | 'nearer' | 'up' | 'down' | 'turnLeft' | 'turnRight';

/** Which way one thing is from another, as the camera sees it. */
export type Way = 'left' | 'right' | 'inFront' | 'behind' | 'above' | 'below';

/** Something the viewer can move now, for its badge and its button. */
export interface Movable {
  readonly object: ObjectId;
  /** Whether its middle is in the picture. */
  readonly inPicture: boolean;
  /**
   * Where its badge goes, over the top of it: fractions of the picture from its left and its top,
   * as a page places things (a click's `y` is from the bottom, as Alice's is). If its top is
   * past an edge but its middle is in the picture, as in a close-up, it's at that edge. Null if
   * neither is in the picture.
   */
  readonly badge: { readonly x: number; readonly y: number } | null;
  readonly held: boolean;
  /** Whether it's held by a drag on the picture, rather than by the calls below. */
  readonly dragged: boolean;
  /**
   * Whether something is in front of its middle, by their boxes, so whoever is dragging it can't
   * see it. Only ever true of what's being dragged: it isn't worked out for anything else.
   */
  readonly outOfSight: boolean;
}

/** Where something is, for the sentence a screen reader hears ("... is to the left of ..."). */
export interface Whereabouts {
  readonly inPicture: boolean;
  /** The nearest other object that isn't riding on it, and which way this one is from it. Null with nothing else there. */
  readonly nearest: { readonly object: ObjectId; readonly way: Way } | null;
  /** Everything it's touching, nearest first, but for what rides on it. */
  readonly touching: readonly ObjectId[];
}

/**
 * Moving things while a film plays (spec 23): what a `viewerMove` watch lists can be picked up,
 * moved, put back and put down, one at a time. These calls are the Move things strip's; a drag on
 * the picture ends in the same places. A move is seen, and answered for, at once.
 *
 * It stays in the picture, on or above ground that isn't seen into, inside a room's walls and
 * within 256 m of the camera. What starts past one of those isn't pulled in, and goes no further out.
 *
 * Held by these calls, an object is moved only at each step: a block that's moving it too carries
 * on from there. A pause, `load`, `reset` and being hidden let go of it, which is never a drop.
 */
export interface ViewerMoves {
  /**
   * Whether the viewer can move things now: the driver turns it off for a pause, Stop and the end,
   * which lets go of what's held. On to begin with, and `load` leaves it as it is.
   */
  allow(on: boolean): void;

  /**
   * What can be moved, in the program's order: not what's hidden, and never the camera, a light,
   * a marker or a name that isn't in the scene, which are left out if they're listed. The same whether or not it's allowed now.
   */
  movable(): readonly Movable[];

  /** Listens to `movable()` after every `seek`. Returns a function that stops listening. */
  onFrame(listener: (movable: readonly Movable[]) => void): () => void;

  /**
   * What an object can be put touching ("Move it to…"), in the scene's order: every other object,
   * but not the camera, a light, what's hidden or what rides on it. Throws `unknown_object`.
   */
  neighbours(object: ObjectId): readonly ObjectId[];

  /**
   * Listens to what the mouse is over that can be moved, or null: only when that changes, by the
   * rule a drag uses, and never for a finger. What's being dragged counts as under the mouse.
   * Returns a function that stops listening.
   */
  onHover(listener: (object: ObjectId | null) => void): () => void;

  /** What's held, if anything. */
  held(): ObjectId | null;

  /**
   * Picks an object up, putting down what's held already. False, and nothing changes, if it can't
   * be moved now. Throws `unknown_object` for something that isn't in the scene.
   */
  pickUp(object: ObjectId): boolean;

  /**
   * Moves what's held one step. True if it went the whole way; false if it was stopped, perhaps
   * part of the way there, or if nothing is held. The first move since it was picked up fires `drag`.
   */
  step(step: ViewerStep, big?: boolean): boolean;

  /**
   * "Move it to…": puts what's held touching another object, standing as high as it does, on the
   * side it's nearest to, and clear of everything else if it can be. False, and nothing moves, if
   * there isn't room, nothing is held, or the other isn't one of its `neighbours`. Throws `unknown_object`.
   */
  putTouching(other: ObjectId): boolean;

  /**
   * Puts what's held back where it was before the viewer first moved it, or first moved it since a
   * block last did, relative to whatever carries it. Letting go then isn't a drop. False if the
   * viewer hasn't moved it since.
   */
  putBack(): boolean;

  /**
   * Done: lets go. If it had been moved, and is on something, this fires `dropped`. So does Done
   * after a pause that let go of it, if it's still where these calls left it.
   */
  putDown(): void;

  /** Where an object is, in facts for a sentence. Throws `unknown_object`. */
  where(object: ObjectId): Whereabouts;
}

export interface Stage {
  /** Moving things while a film plays (spec 23). */
  readonly viewer: ViewerMoves;

  /**
   * Replaces the scene with `setup` and forgets every command. Resolves when every model has
   * loaded **and the scene is ready to draw** (shaders compiled), so the first frame is the same
   * every time (spike 1.4, rule 5). A model or backdrop it can't find doesn't stop it: a model
   * shows as a stand-in, a backdrop's part is the default, and `missing()` says which (spec 03,
   * section 1.3). Rejects with a `StageError` (`bad_argument`) for a set-up it can't make sense of.
   */
  load(setup: SceneSetup, options?: LoadOptions): Promise<void>;

  /**
   * WP8.2: gets a scene that will probably come next ready to load, while this one plays: its
   * models are fetched and read, and nothing changes on screen or in this scene. The `load`
   * that follows uses what's ready, whether or not it's this scene, so a scene that shares
   * models with it loads faster too. Never rejects; a model that can't be had is `load`'s to
   * report.
   */
  preload(setup: SceneSetup): Promise<void>;

  /**
   * Ends a crossfade that's still going: the scene before goes now, and the new one is seen whole.
   * Going back in the scene doesn't bring it back. With none going, it does nothing.
   */
  endCrossfade(): void;

  /**
   * Draws the scene as it is at this moment, and settles once the picture is really made: a graphics
   * card can take seconds over the first one of a big scene. For the player to wait for before its
   * clock starts, or the film's opening goes by unseen. Never rejects, and gives up after 10 seconds.
   */
  drawn(): Promise<void>;

  /**
   * What the last `load` couldn't find, in set-up order: the backdrop's parts, then each object's
   * model, or the posed joints its model hasn't got; then each missing sound that commands
   * scheduled since have named, once, in the order of their first start (`reset` forgets them).
   */
  missing(): readonly Missing[];

  /** The objects in the scene, the camera included, in setup order. */
  objects(): readonly ObjectId[];

  /** The joints an object has (empty for props), from its Backstage entry. */
  joints(object: ObjectId): readonly JointName[];

  /**
   * Adds commands. They may arrive in any order and before their start time. Throws a
   * `StageError` (`unknown_object`, `unknown_joint`, `bad_argument`) and adds none of them if
   * any one is invalid.
   */
  schedule(commands: readonly StageCommand[]): void;

  /** Forgets every command: the scene goes back to its setup (Rehearse's restart). */
  reset(): void;

  /** Puts the scene into its state at time `t`. Pure: seeking back and forth gives the same scene. */
  seek(t: Micros): void;

  /** The scene time of the last `seek`. */
  time(): Micros;

  /** An object's transform after the last `seek`, relative to the scene. */
  transform(object: ObjectId): Transform;

  /** What an object is saying after the last `seek`, if anything. */
  speech(object: ObjectId): Speech | null;

  /** Answers a question at `query.at`, without moving the scene from its last `seek`. */
  answer(query: StageQuery): StageQueryResult;

  /**
   * How far two characters are in each other after the last `seek`, by the head, neck and trunk of
   * each: a hand held, or an arm round somebody, doesn't count. Null if they aren't, if either has
   * no joints of its own to go by, such as a prop or a stand-in, or if either has faded out, as
   * nobody can see it. For the automatic check's
   * note; the scene isn't changed, and no program can ask it. Working out a model's shape is left
   * until the first time it's asked for, so ask only about two that are touching.
   */
  overlap(a: ObjectId, b: ObjectId): Overlap | null;

  /** Listens for clicks, keys, collisions and proximity. Returns a function that stops listening. */
  onEvent(listener: (event: StageEvent) => void): () => void;

  /**
   * What to keep an eye on for proximity and view events, from the program's listeners. Each
   * call replaces the last; `load` forgets them. Nothing fires for a pair or an object that's
   * already within reach or in view when watching starts.
   */
  watch(watches: readonly Watch[]): void;

  /**
   * A hash of every object's transform, joints, opacity, paint, speech and vehicle after the
   * last `seek`, rounded to a micrometre. Equal scenes give equal hashes on every renderer
   * (determinism checks, WP18.2).
   */
  stateHash(): number;

  /** Draws the scene as it is after the last `seek`. Used offscreen for export (WP11.3). */
  renderFrame(): Promise<FrameImage>;

  /**
   * A picture of the scene as it is at time `at`, `width` × `height` pixels (up to 4096 each
   * way), for the Screening room's compare with the storyboard (WP5.7, WP11.6). It leaves the
   * scene where its last `seek` put it, and fires no events. Pictures never go to the Prompter
   * (CLAUDE.md rule 3). Rejects with `bad_argument` for a size it can't draw.
   */
  picture(at: Micros, width: number, height: number): Promise<FrameImage>;

  dispose(): void;
}

/** Something in one place: an object (the camera included) or a marker. */
export type PlacedTarget = { readonly object: ObjectId } | { readonly marker: string };

/** A track (spec 24), or one of its points, counted from 0. */
export interface TrackTarget {
  readonly track: string;
  readonly point?: number;
}

/** What the scene view can choose and move. */
export type EditTarget = PlacedTarget | TrackTarget;

/**
 * A change to a track on the picture: live while a drag moves, then once more with `final` when
 * it's let go. The stage shows it at once, and the studio writes the final one.
 */
export interface TrackEvent {
  /**
   * - `movedPoint`: a point's handle was dragged.
   * - `movedTrack`: its line was dragged, so all of it moved.
   * - `addedPoint`: a plus was pressed. Always final.
   */
  readonly did: 'movedPoint' | 'movedTrack' | 'addedPoint';
  /** With the point that moved, or the new one. */
  readonly target: TrackTarget;
  /** The whole track, as the set-up has it. */
  readonly track: TrackSetup;
  /** The limit that stopped it, to say aloud. If a point couldn't be added, the track is as it was. */
  readonly stopped: TrackStop | null;
  readonly final: boolean;
}

/**
 * One step of Look around's camera, for the scene view's buttons (owner, 24 Nov; 07-ux section
 * 7.2). Each is the same size as its key: circling and tilting a 24th of a turn (arrows),
 * zooming 1.25 times nearer or further (+ and -), and panning a sixth of the way to what it
 * looks at (Shift and an arrow).
 * - `circleLeft`, `circleRight`: the camera goes round what it looks at, to its left or right.
 * - `riseAndLookDown`, `dropAndLookUp`: it tilts round what it looks at.
 * - `zoomIn`, `zoomOut`: nearer to it or further away.
 * - `panLeft`, `panRight`, `panUp`, `panDown`: it slides without turning, so the scene moves the
 *   other way in the picture.
 */
export type ViewStep =
  | 'circleLeft'
  | 'circleRight'
  | 'riseAndLookDown'
  | 'dropAndLookUp'
  | 'zoomIn'
  | 'zoomOut'
  | 'panLeft'
  | 'panRight'
  | 'panUp'
  | 'panDown';

/** A hand or foot a character can be posed by (5.9, decision 0073). */
export type PoseHandle = 'leftHand' | 'rightHand' | 'leftFoot' | 'rightFoot';

/** A pose handle dragged: live while it moves, then once more with `final` when it's let go. */
export interface PoseEvent {
  readonly object: ObjectId;
  readonly handle: PoseHandle;
  /** Its whole pose, as `ObjectChange.joints` and `SceneObjectSetup.joints` have it. */
  readonly joints: { readonly [joint: JointName]: Quat };
  readonly final: boolean;
}

/** What's at a point of the view. */
export interface Picked {
  /**
   * What's there, by what's drawn: while editing, a handle of the chosen track or a marker, which
   * show through everything, then the nearest object, or a track's line with nothing in front of
   * it; null for the ground, the sky or nothing.
   */
  readonly target: EditTarget | null;
  /** Where the point meets the ground (y = 0, or a room's floor) within 256 m; null above it. */
  readonly ground: Vec3 | null;
  /**
   * The pose handle there, while `showPoseHandles` shows them (its object is `target`): a tap on
   * one reports it, so the Pose panel can choose that hand's or foot's joint (S5).
   */
  readonly pose?: PoseHandle;
}

/** A handle being dragged: live while it moves, then once more with `final` when it's let go. */
export interface EditEvent {
  readonly target: PlacedTarget;
  /** The whole transform, relative to the scene, as the set-up has it. */
  readonly transform: Transform;
  readonly final: boolean;
}

/** A change to one object's set-up, made without reloading. Fields left out stay as they are. */
export interface ObjectChange {
  readonly transform?: Transform;
  /** 0 to 1. */
  readonly opacity?: number;
  /** A paint name or `#rrggbb`; `null` takes the paint off, back to the model's own colours. */
  readonly paint?: string | null;
  /**
   * Its whole pose, which replaces the set-up's: each joint's turn from rest, as
   * `SceneObjectSetup.joints` has it. Refused for a joint the object doesn't have (`joints`).
   */
  readonly joints?: { readonly [joint: JointName]: Quat };
  /**
   * All its joints that are out of their usual place, which replaces the set-up's: how far each is
   * from where its model has it, as `SceneObjectSetup.jointPlaces` has it. None puts them all back.
   * Refused for a joint the object doesn't have.
   */
  readonly jointPlaces?: { readonly [joint: JointName]: Vec3 };
  /** A placed light's own values: those left out stay as the set-up has them. Refused for anything else. */
  readonly light?: LightChange;
}

/**
 * The scene view's stage (07-ux section 7.2, agreed with S5): choosing, moving and looking round
 * a scene's set-up. The Babylon.js stage is one, and `FakeStage` is one for tests. The runtime,
 * export and the self-test use `Stage` alone. Points of the view are CSS pixels from the
 * canvas's top left.
 *
 * A `load` keeps the scene view as it was (S5's ask): edit mode, what's chosen while it's still
 * in the scene, and Look around's camera. The studio loads the set-up again after each change it
 * writes, so a drag's object stays chosen without choosing it again.
 */
export interface EditableStage extends Stage {
  /**
   * Edit mode. On, the scene goes back to its set-up (as `reset` does) and the chosen object's
   * outline and handles, and the markers, are drawn; taps are reported. Off for Rehearse and for
   * playing in Camera view. Handles and markers are drawn on the live canvas only, never in
   * `renderFrame` or `picture`.
   */
  editing(on: boolean): void;

  /**
   * What's at a point of the view: the object (or, while editing, the marker) there, and where it
   * meets the ground. For a drop from Backstage. Picking is by ray, against what's drawn.
   */
  pick(x: number, y: number): Picked;

  /**
   * What an empty billboard shows while editing: a cross from corner to corner on both its sides,
   * with `words` over it where there's room to read them. Null, as a stage starts, shows none. Empty
   * is with no colour and no picture on either side. It's on the live canvas only, as handles are,
   * and a click there is on the board. A `load` keeps the words.
   */
  emptyBoards(words: string | null): void;

  /**
   * Chooses what has the amber outline and handles: move along the ground (with Shift, up and
   * down), turn about the vertical, and resize evenly. A chosen track has its line in amber, a
   * handle on each point, the chosen point's the largest, and a small plus between two points that
   * adds one there. Dragging a handle moves that point, and dragging the line moves the whole
   * track, with Shift as for an object. Null chooses nothing. Throws a
   * `StageError` (`unknown_object`) for something that isn't in the scene.
   */
  choose(target: EditTarget | null): void;

  /** Listens for handle drags. Returns a function that stops listening. */
  onEdit(listener: (event: EditEvent) => void): () => void;

  /** Listens for changes to a track on the picture. Returns a function that stops listening. */
  onTrack(listener: (event: TrackEvent) => void): () => void;

  /**
   * Listens for a click or tap on the view while editing that didn't start a handle drag, with
   * what was there, as `pick` gives it. A press on the turning ring or the resizing knob that never
   * moves is one only if something other than the chosen thing shows there. Returns a function that
   * stops listening.
   */
  onTap(listener: (picked: Picked) => void): () => void;

  /**
   * Drag posing (5.9, decision 0073): the hands and feet an object can be posed by, those whose
   * arm or leg has all three joints (upper, lower and the hand or foot). Empty for a prop or a
   * stand-in.
   */
  poseHandles(object: ObjectId): readonly PoseHandle[];

  /**
   * The joints a pose handle turns, and the hand or foot itself: [upper, lower, end] (an upper
   * arm, a lower arm and a hand). A drag's `joints` differ from the set-up's only in the first
   * two. Throws `unknown_joint` for one the object can't be posed by.
   */
  poseHandleJoints(object: ObjectId, handle: PoseHandle): readonly JointName[];

  /**
   * Shows an object's pose handles (`poseHandles`) while editing, for the Pose panel, or none
   * with null; its move, turn and resize handles hide meanwhile. Dragging one bends its arm or
   * leg so the hand or foot follows the pointer, in the plane facing the view, by inverse
   * kinematics: joints only turn (0051), the shoulder or hip stays put, an elbow bends out and
   * back and a knee forwards, and past its reach the limb points at the pointer. It's reported
   * to `onPose`, and the set-up follows it at once, as an object handle's drag does. A press on
   * one that never moves is a tap, reported to `onTap` with `Picked.pose`. Each is a small amber
   * ball edged in ink, taken hold of within 22 CSS px (a 44 px target), drawn as the object
   * handles are: on the live canvas only, never in a frame. Throws `unknown_object` for
   * something not in the scene. A `load` keeps them shown while the object is still in the scene,
   * as it keeps edit mode and what's chosen: the studio loads the set-up again after writing each
   * final pose (S5).
   *
   * A pose's turns are any turn from rest, so each reads back within the Pose panel's fields
   * (heading and roll within half a turn, tilt within a quarter) without being clamped.
   */
  showPoseHandles(object: ObjectId | null): void;

  /** A pose handle's drag, live and then `final` when it's let go: the studio writes the final. */
  onPose(listener: (event: PoseEvent) => void): () => void;

  /**
   * Esc: ends a drag in progress, a pose handle's or an object handle's, and puts what it moved
   * back as it was when the drag began. It reports nothing. True if there was a drag to put back;
   * false, and nothing happens, without one, so the studio can use the Esc for something else.
   */
  cancelDrag(): boolean;

  /**
   * For the keyboard: where a pose handle (the hand or foot itself) is in the scene now. Throws
   * `unknown_joint` for one the object can't be posed by.
   */
  handlePlace(object: ObjectId, handle: PoseHandle): Vec3;

  /**
   * For the keyboard: the object's whole pose with that arm or leg bent so the hand or foot
   * reaches `target` (a point in the scene), as a drag to it would. It changes nothing: the studio
   * writes it, as one undo step, with `setObject`. Throws as `handlePlace` does.
   */
  posedReaching(
    object: ObjectId,
    handle: PoseHandle,
    target: Vec3,
  ): { readonly [joint: JointName]: Quat };

  /**
   * Changes one object's set-up, or the camera's (`CAMERA`, its transform only), without
   * reloading. Scheduled commands stay, and the scene is shown again at its time. Everything that
   * asks about the scene, `inShot` included, answers for the change at once. Throws a
   * `StageError` (`unknown_object`, `bad_argument`) and changes nothing if the change can't be
   * made.
   */
  setObject(object: ObjectId, change: ObjectChange): void;

  /** Moves a marker in the set-up, as `setObject` moves an object. */
  setMarker(id: string, transform: Transform): void;

  /**
   * Changes a track in the set-up, as `setObject` changes an object: its points, whether it's a
   * loop, and its rails. If the chosen point has gone, the track stays chosen without one. The
   * first rails in a scene, and no rails after the last, show at the next `load`.
   */
  setTrack(id: string, track: Omit<TrackSetup, 'id'>): void;

  /**
   * Look around: on, the view is an orbit camera of its own (the pointer, touch, and the arrow
   * keys while the canvas has focus), starting where the scene's camera is; it never changes the
   * set-up. Dragging circles and tilts it; a Shift-drag, a right-drag or a two-finger drag pans
   * it; the wheel or a pinch zooms. Off is Camera view again. It never takes focus.
   */
  lookAround(on: boolean): void;

  /**
   * Moves Look around's camera one step (`ViewStep`), as its key does; the scene view's buttons
   * call it. False, and nothing moves, while Look around is off.
   */
  viewStep(step: ViewStep): boolean;

  /**
   * Where one step (`ViewStep`) would put the scene's own camera, for the scene view's buttons in
   * Camera view (owner, 24 Nov): moved as the same step moves Look around's camera, round the
   * same point (as far ahead as what's in its shot, or where its line of sight meets the ground,
   * or a few metres ahead). It changes nothing: the studio writes it, as one undo step, with
   * `setObject`. The camera keeps its size. Zooming and panning keep its turn, roll and all;
   * circling and tilting straighten a roll, as Look around has none.
   *
   * `around` is the point to turn round, as the last step gave it back: the studio carries it
   * through steps one after another, so a held Circle round keeps going round the same point when
   * something leaves the shot (S5, 24 Nov). Without it, or if it's behind the camera, the point
   * is found again. It gives back the point it used, moved with the camera by a pan.
   */
  steppedCamera(step: ViewStep, around?: Vec3): { transform: Transform; around: Vec3 };

  /** Where the view is: Look around's camera while it's on, otherwise the scene's camera. */
  viewTransform(): Transform;

  /**
   * The objects the scene's camera sees (not Look around's), in set-up order, the camera not
   * among them: anything with some part of its box in view, nearer than 256 m and not faded to
   * nothing. For "In this shot:".
   */
  inShot(): readonly ObjectId[];
}
