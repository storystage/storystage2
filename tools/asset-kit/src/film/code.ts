/**
 * What Claude writes the Production stage with. For each frame of the storyboard it says how the
 * shot comes to be the drawing: where people start, what they do, and how the camera gets there.
 * The drawing is always how the shot *ends*, which is also what the automatic check compares, so
 * the kit does the parts that are easy to get wrong: it cuts to the frame's own camera, puts
 * everyone in place on the cut, clears who isn't in it, and ends every camera move on the drawing.
 */
import type { MusicCue, SoundMix } from '@storystage/production';
import {
  call,
  count,
  inOrder,
  note,
  set,
  together,
  variable,
  when,
  valueOf,
  type Code,
  type Expr,
  type ListenerSpec,
  type Value,
} from '@storystage/starters/build';
import { DETAILS, findEntry, type LightChange, type Transform } from '@storystage/story-api';
import { PLAIN, type CatalogueItem } from './catalogue.ts';
import type { SceneCode, StagedObject, VariableSpec } from './film.ts';
import {
  ROOM_SIZE,
  cameraOf,
  looking,
  outsideRoom,
  point,
  rotationOf,
  transformOf,
} from './layout.ts';
import {
  LIVING,
  objectName,
  type CameraPlan,
  type FramePlan,
  type Place,
  type PlacePlan,
  type PlannedFilm,
  type PlannedFrame,
  type PlannedScene,
  type Thing,
} from './plan.ts';

/** Until StoryStage marks blocks itself, this note says who wrote them. */
export const AI_NOTE = 'Made with AI: Claude wrote the blocks here, from the approved storyboard.';

type V3 = readonly [across: number, back: number, up?: number];
type Move = 'gentle' | 'even' | 'easeOut' | 'easeIn';
const STYLES: Readonly<Record<Move, string>> = {
  gentle: 'beginAndEndGently',
  even: 'beginAndEndAbruptly',
  easeOut: 'beginAbruptlyAndEndGently',
  easeIn: 'beginGentlyAndEndAbruptly',
};
const styleOf = (m: Move | undefined): string => {
  const style = STYLES[m ?? 'gentle'];
  if (!style) throw new Error(`"${m}" isn't one of ${Object.keys(STYLES).join(', ')}.`);
  return style;
};

export interface LightSpec {
  readonly kind: 'firelight' | 'lamplight' | 'spotlight';
  readonly at: readonly [number, number];
  readonly up: number;
  /** Where a spotlight points. */
  readonly to?: V3;
  readonly colour?: string;
  readonly brightness?: number;
  readonly reach?: number;
  readonly cone?: number;
  /** Goes where this one goes: a lantern in a hand. */
  readonly on?: string;
}
export interface SceneScript {
  readonly lights?: Readonly<Record<string, LightSpec>>;
  readonly music?: readonly (Partial<MusicCue> & { readonly sound: string })[];
  /** Long sounds under the whole scene, again and again: rain, the sea, a crowd. */
  readonly ambience?: readonly (
    | string
    | {
        readonly sound: string;
        /** The frame it starts in. Without it, the scene's first. */
        readonly from: string;
      }
  )[];
  readonly variables?: Readonly<Record<string, number | boolean | string>>;
  readonly before?: (s: Shot) => readonly (Code | void)[];
  readonly frames: Readonly<Record<string, (s: Shot) => readonly (Code | void)[]>>;
  /** What each small extra does, by its name in the storyboard. */
  readonly extras?: Readonly<Record<string, (s: Shot) => readonly (Code | void)[]>>;
}
export interface FilmScript {
  readonly mix?: Partial<SoundMix>;
  readonly scenes: Readonly<Record<string, SceneScript>>;
}

/** What one frame has, for the review page's look at how full of life the film is. */
export interface Richness {
  readonly camera: string[];
  readonly moving: Set<string>;
  readonly acting: Set<string>;
  readonly effects: string[];
  readonly sounds: string[];
  /** Who vanishes in it: made wholly see-through, and not brought back. */
  readonly gone: Set<string>;
}

/** Whether a note about somebody out of sight is about somebody who vanishes on purpose. */
export const vanishes = (words: string, gone: ReadonlySet<string> = new Set()): boolean =>
  [...gone].some((name) => words.toLowerCase().startsWith(`${name.toLowerCase()} `));

/** Blocks that leave somebody somewhere else, or turned, or bent. */
const MOVES =
  /^(move|turn|roll|walkTo|runTo|sitOn|standUp|lieDown|fall|enterFrom|exitTo|place|orient|pointAt|setVehicle|pickUp|putDown|doMove)/;
/** Blocks that take as long as the way there. */
const WALKS = /^(walkTo|runTo|enterFrom|exitTo)$/;
/**
 * How long a cut stands before anybody in it walks, in seconds. StoryStage's player asks how long a
 * walk takes before it has sent on the cut that put the walker there (#1444), if both fall in one
 * step of its clock: then the walk is timed from the shot before. A step is one picture, times the
 * speed of play, so this is right down to 4 pictures a second, or 8 at double speed. It can go when
 * #1444's fix is live.
 */
export const SETTLE = 0.25;
const BENDS = /^(lookAt|reachFor|touch|gesture)$/;

/** One scene's staging as its code is written, and the hidden marks people and the camera go to. */
class Maker {
  readonly objects: StagedObject[] = [];
  readonly at = new Map<string, Place | null>();
  readonly bent = new Set<string>();
  /** Whose wings are spread. */
  readonly spread = new Set<string>();
  readonly marks = new Map<string, string>();
  readonly used = new Set<string>();
  readonly rich = new Map<string, Richness>();
  focused = false;
  readonly scene: PlannedScene;
  readonly mark: CatalogueItem;
  readonly sounds: ReadonlyMap<string, number>;
  constructor(scene: PlannedScene, mark: CatalogueItem, sounds: ReadonlyMap<string, number>) {
    this.sounds = sounds;
    this.scene = scene;
    this.mark = mark;
  }
  thing(name: string): Thing {
    const t = this.scene.things.get(objectName(name));
    if (!t) throw new Error(`Scene ${this.scene.plan.name}: there's no ${name} in the storyboard.`);
    return t;
  }
  /** A hidden mark: something tiny and see-through, for the camera or a person to go to. */
  spot(name: string, transform: Transform, size = 0.2): string {
    const key = JSON.stringify([transform.position, transform.rotation, size]);
    const had = this.marks.get(key);
    if (had) return had;
    let free = name;
    for (let n = 2; this.used.has(free) || this.scene.things.has(free); n++) free = `${name}${n}`;
    this.used.add(free);
    this.marks.set(key, free);
    this.objects.push({
      name: free,
      model: this.mark.id,
      class: this.mark.class,
      transform: { ...transform, scale: { x: size, y: size, z: size } },
      opacity: 0,
    });
    return free;
  }
}

/** Below the ground and behind the scene, for whoever isn't in the shot. */
const AWAY: Place = { across: -40, back: -40, up: -30, turn: 0, pose: null };
const same = (a: Place, b: Place) =>
  Math.hypot(a.across - b.across, a.back - b.back, a.up - b.up) < 1e-3 &&
  Math.abs(((((a.turn - b.turn) % 360) + 540) % 360) - 180) < 0.1 &&
  Math.abs((a.lean ?? 0) - (b.lean ?? 0)) < 0.1;

/** How far short of a thing a walk stops (`packages/stage`, actions.ts). */
const STEP = 0.35;
/** Lower than this, in metres, a bird is on the ground. */
const LOW = 0.05;

export interface CameraMove {
  /** Metres nearer (or, with a minus, further away) by the end. */
  readonly push?: number;
  /** Metres it travels to the picture's right (minus: left). */
  readonly slide?: number;
  /** Metres it rises (minus: sinks). */
  readonly crane?: number;
  /** Degrees it swings round to the subject's left side as seen in the picture (minus: the other way). */
  readonly orbit?: number;
  /** Starts from another view altogether, as a frame's camera is planned. */
  readonly from?: CameraPlan & {
    readonly on?: readonly string[];
    readonly shot?: FramePlan['shot'];
  };
  readonly seconds?: number;
  readonly after?: number;
  readonly style?: Move;
}

/** Everything a frame's function is given. Every method that gives a block gives one block. */
export class Shot {
  /** How long the storyboard plans for this frame. */
  readonly seconds: number;
  private readonly m: Maker;
  private readonly frame: PlannedFrame | null;
  private readonly rich: Richness;
  /** Whether anybody walks in this shot. */
  walks = false;
  readonly starts = new Map<string, Place>();
  readonly onCut: Code[] = [];
  move: CameraMove | null = null;
  still = false;
  carriesOn = false;
  focuses = false;

  private readonly before: ReadonlyMap<string, Place | null>;

  constructor(
    m: Maker,
    frame: PlannedFrame | null,
    seconds: number,
    before: ReadonlyMap<string, Place | null> = new Map(),
  ) {
    this.before = before;
    this.m = m;
    this.frame = frame;
    this.seconds = seconds;
    this.rich = {
      camera: [],
      moving: new Set(),
      acting: new Set(),
      effects: [],
      sounds: [],
      gone: new Set(),
    };
    if (frame) m.rich.set(frame.plan.name, this.rich);
  }

  // ---- Any block, and putting blocks together --------------------------------------------------

  /** Any block of the Story API: `s.do('ana', 'move', ['up', 1], { duration: 2 })`. */
  do(
    object: string,
    block: string,
    values: readonly Value[] = [],
    details: Readonly<Record<string, Value>> = {},
  ): Code {
    const name = object === 'scene' ? 'this' : object === 'camera' ? 'camera' : this.name(object);
    const thing = this.m.scene.things.get(name);
    if (thing && !findEntry(thing.item.class, block)) {
      const instead: Record<string, string> = {
        lookAt: 'Turn it with s.turn, or bend its neck and head with s.pose.',
        gesture: 'Move its joints with s.pose.',
        showExpression: 'Bend its head, or move its tail, with s.pose.',
        reachFor: 'Move its joints with s.pose.',
      };
      throw new Error(
        `${this.here()}: ${object} is a ${thing.item.class}, which has no "${block}". ${instead[block] ?? ''}`.trim(),
      );
    }
    if (block === 'showExpression' && thing && !thing.item.faces?.length)
      throw new Error(
        `${this.here()}: ${object}'s face doesn't move. Act it with s.gesture and s.pose.`,
      );
    if (name !== 'this' && name !== 'camera') {
      if (WALKS.test(block)) this.walks = true;
      if (block === 'setOpacity') this.rich.gone[values[0] === 0 ? 'add' : 'delete'](name);
      if (MOVES.test(block)) {
        this.m.at.set(name, null);
        this.rich.moving.add(name);
      }
      if (BENDS.test(block)) this.m.bent.add(name);
      if (
        /^(lookAt|reachFor|touch|gesture|showExpression|doMove|sitOn|pickUp|say|think)/.test(block)
      )
        this.rich.acting.add(name);
    } else if (name === 'camera' && /^(move|turn|roll|frameShot|point|orient)/.test(block))
      this.rich.camera.push(block);
    return call(name, block, values, details);
  }
  together(...code: (Code | void)[]): Code {
    return together(...some(code));
  }
  inOrder(...code: (Code | void)[]): Code {
    return inOrder(...some(code));
  }
  repeat(times: number, ...code: (Code | void)[]): Code {
    return count(times, ...some(code));
  }
  wait(seconds: number): Code {
    return call('this', 'delay', [round(seconds)]);
  }
  /** So many seconds into the shot: `s.at(1.2, s.face('ana', 'happy'))`. */
  at(seconds: number, ...code: (Code | void)[]): Code {
    return inOrder(this.wait(seconds), ...some(code));
  }
  note(text: string): Code {
    return note(text);
  }
  /** A scene variable of `variables`. */
  set(name: string, value: Value): Code {
    return set(name, value);
  }
  value(name: string): Expr {
    return variable(name);
  }
  when(
    condition: Expr,
    then: readonly (Code | void)[],
    otherwise: readonly (Code | void)[] = [],
  ): Code {
    return when(condition, some(then), some(otherwise));
  }
  /** On the cut itself, before anything is seen. */
  now(...code: (Code | void)[]): void {
    this.onCut.push(...some(code));
  }

  // ---- People, animals and things ---------------------------------------------------------------

  /** Where somebody is as the shot opens, when it isn't where the drawing has them at the end. */
  from(who: string, place: Omit<PlacePlan, 'at'> & Partial<Pick<PlacePlan, 'at'>>): void {
    const name = this.m.thing(who).name;
    const drawn = this.frame?.places.get(name);
    if (typeof place.turn === 'string')
      throw new Error(`${this.here()}: s.from needs its turn in degrees.`);
    const at = place.at ?? (drawn && ([drawn.across, drawn.back] as const));
    if (!at) throw new Error(`${this.here()}: ${who} isn't in the drawing, so s.from needs "at".`);
    this.starts.set(name, read({ ...place, at }, drawn));
  }
  /** Walks, with real steps, to where the drawing has them, or to `to`. Then faces that way. */
  walk(
    who: string,
    o: { to?: V3 | string; way?: string; run?: boolean; turn?: number; settle?: number } = {},
  ): Code {
    const t = this.m.thing(who);
    const block = o.run ? 'runTo' : 'walkTo';
    const how = way(o.way);
    if (typeof o.to === 'string') return this.do(t.name, block, [this.name(o.to)], how);
    const start = this.where(t.name);
    const drawn = this.frame?.places.get(t.name);
    if (!start)
      throw new Error(`${this.here()}: say where ${who} starts, with s.from, before s.walk.`);
    if (!o.to && !drawn)
      throw new Error(`${this.here()}: ${who} isn't in the drawing, so s.walk needs "to".`);
    const end: Place = o.to
      ? { across: o.to[0], back: o.to[1], up: start.up, turn: o.turn ?? start.turn, pose: null }
      : { ...drawn!, turn: o.turn ?? drawn!.turn };
    // A walk stops a step short of its mark, on each axis, so the mark goes a step beyond.
    const ahead =
      LIVING.includes(t.item.class) && t.item.class !== 'Biped'
        ? (t.item.size.depth * t.scale) / 2
        : 0;
    const step = Math.max(STEP, ahead + Math.min(0.15, ahead / 4)) + 0.02;
    const beyond = (d: number) => (Math.abs(d) < 0.02 ? 0 : Math.sign(d) * step);
    if (Math.hypot(end.across - start.across, end.back - start.back) < 0.05)
      throw new Error(
        `${this.here()}: ${who} is there already. Say where they start, with s.from.`,
      );
    const mark = this.m.spot(
      `${t.name}Mark`,
      transformOf(
        { ...t, scale: 1 },
        {
          ...end,
          across: end.across + beyond(end.across - start.across),
          back: end.back + beyond(end.back - start.back),
          turn: 0,
        },
      ),
    );
    this.rich.moving.add(t.name);
    this.walks = true;
    this.m.at.set(t.name, end);
    return inOrder(
      call(t.name, block, [mark], how),
      call(t.name, 'orientTo', [this.m.spot(`${t.name}Spot`, bare(end))], {
        duration: o.settle ?? 0.4,
      }),
    );
  }
  enter(who: string, edge: string, o: { way?: string } = {}): Code {
    return this.do(this.m.thing(who).name, 'enterFrom', [edge], way(o.way));
  }
  exit(who: string, edge: string, o: { way?: string } = {}): Code {
    return this.do(this.m.thing(who).name, 'exitTo', [edge], way(o.way));
  }
  /**
   * Glides or flies to where the drawing has them, or to `to`: for the air, water and things. A bird
   * in the air has its wings spread, and folds them as it lands.
   */
  glide(
    who: string,
    o: {
      to?: V3;
      turn?: number;
      seconds?: number;
      style?: Move;
      bob?: number;
      smooth?: boolean;
      wings?: boolean;
    } = {},
  ): Code {
    const t = this.m.thing(who);
    const start = this.where(t.name);
    const drawn = this.frame?.places.get(t.name);
    if (!o.to && !drawn)
      throw new Error(`${this.here()}: ${who} isn't in the drawing, so s.glide needs "to".`);
    const end: Place = o.to
      ? {
          across: o.to[0],
          back: o.to[1],
          up: o.to[2] ?? start?.up ?? 0,
          turn: o.turn ?? start?.turn ?? 0,
          pose: null,
        }
      : { ...drawn!, turn: o.turn ?? drawn!.turn };
    const seconds = o.seconds ?? this.seconds;
    this.rich.moving.add(t.name);
    this.m.at.set(t.name, end);
    const go = call(t.name, 'moveAndOrientTo', [this.m.spot(`${t.name}Spot`, bare(end))], {
      duration: round(seconds),
      animationStyle: styleOf(o.style),
      ...(o.smooth ? { pathStyle: 'smooth' } : {}),
    });
    const all = [
      go,
      ...(o.bob ? [this.hover(who, { seconds, bob: o.bob })] : []),
      ...(o.wings === false ? [] : this.wingsFor(t, start, end, seconds)),
    ];
    return all.length > 1 ? together(...all) : go;
  }
  private wingsFor(t: Thing, start: Place | null | undefined, end: Place, seconds: number): Code[] {
    const { joints } = t.item;
    if (t.item.class !== 'Flyer' || !Array.isArray(joints)) return [];
    if (!joints.some((j) => /Wing/.test(j))) return [];
    const [from, to] = [(start?.up ?? 0) > LOW, end.up > LOW];
    if (!from && !to) return [];
    const out: Code[] = [];
    if (!this.m.spread.has(t.name)) {
      // Already in the air as the shot opens: spread on the cut, and nobody sees it happen.
      if (from) this.now(call(t.name, 'spreadWings', [], { duration: 0 }));
      else out.push(call(t.name, 'spreadWings', [], { duration: round(Math.min(0.5, seconds)) }));
    }
    this.m.spread.add(t.name);
    if (!to) {
      const fold = Math.min(0.6, seconds / 2);
      out.push(
        inOrder(
          this.wait(seconds - fold),
          call(t.name, 'foldWings', [], { duration: round(fold) }),
        ),
      );
      this.m.spread.delete(t.name);
    }
    return out;
  }
  /** Hangs in the air, rising and falling. */
  hover(who: string, o: { seconds?: number; bob?: number } = {}): Code {
    const t = this.m.thing(who);
    const seconds = o.seconds ?? this.seconds;
    const beats = Math.max(1, Math.round(seconds / 1.8));
    const d = { duration: round(seconds / beats / 2) };
    this.rich.moving.add(t.name);
    return count(
      beats,
      call(t.name, 'move', ['up', o.bob ?? 0.06], d),
      call(t.name, 'move', ['down', o.bob ?? 0.06], d),
    );
  }
  /** Turns to face a way (0 the audience, 90 the picture's right), or somebody. */
  turn(who: string, to: number | string, seconds = 0.6): Code {
    const t = this.m.thing(who);
    this.rich.moving.add(t.name);
    if (typeof to === 'string') {
      this.m.at.set(t.name, null);
      return call(t.name, 'turnToFace', [this.name(to)], { duration: seconds });
    }
    const was = this.where(t.name);
    if (was) this.m.at.set(t.name, { ...was, turn: to });
    return call(
      t.name,
      'orientTo',
      [this.m.spot(`${t.name}Spot`, bare({ ...(was ?? AWAY), turn: to }))],
      { duration: seconds },
    );
  }
  /** Says a line of the script, by its number in the scene. Who says it comes from the script. */
  say(line: number): Code {
    const l = this.m.scene.lines[line - 1];
    if (!l?.character)
      throw new Error(`${this.here()}: line ${line} of this scene isn't somebody's speech.`);
    if (this.frame && !this.frame.plan.lines?.includes(line))
      throw new Error(`${this.here()}: line ${line} is on another frame of the storyboard.`);
    const who = objectName(l.character);
    this.rich.acting.add(who);
    return (c) =>
      call(who, 'speakLine', [(k) => ({ id: k.mint(), kind: 'text', value: l.text })], {
        line: l.id,
      })(c);
  }
  think(who: string, text: string): Code {
    return this.do(who, 'think', [text]);
  }
  face(who: string, expression: string): Code {
    return this.do(who, 'showExpression', [expression]);
  }
  gesture(who: string, gesture: string): Code {
    return this.do(who, 'gesture', [gesture]);
  }
  /** A move of the whole body, on the spot: jump, dig, throw. */
  act(who: string, move: string, seconds?: number): Code {
    return this.do(who, 'doMove', [move], seconds ? { keepGoingFor: seconds } : {});
  }
  /** Looks at somebody's face, at a thing, or at the camera. */
  look(who: string, at: string): Code {
    return this.do(who, 'lookAt', [this.target(at, 'head')]);
  }
  reach(who: string, at: string, joint?: string): Code {
    return this.do(who, 'reachFor', [joint ? this.joint(at, joint) : this.name(at)]);
  }
  /** Back to standing plainly, after looking, reaching or posing. */
  relax(who: string, seconds = 0.5): Code {
    const { name } = this.m.thing(who);
    this.m.bent.delete(name);
    return call(name, 'straightenOutJoints', [], { duration: seconds });
  }
  /**
   * Bends joints, in degrees from where they are: `forward` (minus: backward), `right` (a tilt to
   * its right; minus: left), `turn` (to its left; minus: right). It's the top of the part that goes
   * that way, so a leg bent `forward` swings back.
   */
  pose(
    who: string,
    joints: Readonly<Record<string, { forward?: number; right?: number; turn?: number }>>,
    seconds = 0.6,
  ): Code {
    const t = this.m.thing(who);
    this.m.bent.add(t.name);
    this.rich.acting.add(t.name);
    const d = { duration: seconds };
    const part = (joint: string, word: number, degrees = 0): Code[] => {
      if (degrees === 0) return [];
      const [block, plus, minus] = WORDS[Math.abs(word)]!;
      const way = degrees * word > 0 ? plus : minus;
      return [this.jointDo(t.name, joint, block, [way, turns(degrees)], d)];
    };
    return together(
      ...Object.entries(joints).flatMap(([j, a]) => {
        // Each maker's joints turn their own way (`bending.ts`).
        const [forward, right, left] = t.item.words?.[j] ?? PLAIN;
        return [
          ...part(j, forward, a.forward),
          ...part(j, left, a.turn),
          ...part(j, right, a.right),
        ];
      }),
    );
  }
  /**
   * Lifts a person's arms, in degrees from hanging: `out` to the side (90 is level, 160 is up) or
   * `ahead`. Both arms, or `only` one. An arm hangs, so its hand goes the other way from its top.
   */
  arms(
    who: string,
    lift: { out?: number; ahead?: number; only?: 'left' | 'right' },
    seconds = 0.6,
  ): Code {
    const { out, ahead } = lift;
    const joints: Record<string, { forward?: number; right?: number }> = {};
    for (const side of ['left', 'right'] as const) {
      if (lift.only && lift.only !== side) continue;
      joints[`${side}UpperArm`] = {
        ...(out ? { right: side === 'left' ? out : -out } : {}),
        ...(ahead ? { forward: -ahead } : {}),
      };
    }
    return this.pose(who, joints, seconds);
  }
  /** Arms out and legs trailing, for a person who flies or falls. Their `lean` is on the plan. */
  flying(who: string, seconds = 0): Code {
    return this.pose(
      who,
      {
        leftUpperArm: { right: 40 },
        rightUpperArm: { right: -40 },
        leftUpperLeg: { forward: 12 },
        rightUpperLeg: { forward: 4 },
        leftLowerLeg: { forward: 40 },
        rightLowerLeg: { forward: 25 },
      },
      seconds,
    );
  }
  /** Tips the whole body, in degrees: forward, or back with a minus. */
  tip(who: string, degrees: number, seconds = 0.6): Code {
    const { name } = this.m.thing(who);
    return this.do(name, 'turn', [degrees > 0 ? 'forward' : 'backward', turns(degrees)], {
      duration: seconds,
    });
  }
  /** Fades in or out of sight: 0 can't be seen, 1 can. */
  show(who: string, opacity: number, seconds = 0.6): Code {
    return this.do(who, 'setOpacity', [opacity], { duration: seconds });
  }

  // ---- The camera --------------------------------------------------------------------------------

  /** The camera's move through the shot. It always ends on the drawing. */
  camera(move: CameraMove): void {
    if (this.move)
      throw new Error(
        `${this.here()}: has two camera moves. Give s.camera one, with every part of it.`,
      );
    this.move = move;
    const { push, slide, crane, orbit, from } = move;
    for (const [k, v] of Object.entries({ push, slide, crane, orbit, from }))
      if (v) this.rich.camera.push(k);
  }
  /** A shot held still on purpose. */
  hold(): void {
    this.still = true;
  }
  /** No cut: the camera glides here from the frame before, and everybody stays where they were. */
  carryOn(seconds?: number): void {
    this.carriesOn = true;
    for (const [name, place] of this.before) this.m.at.set(name, place);
    this.rich.camera.push('carries on');
    if (seconds) this.move = { ...this.move, seconds };
  }
  /** A knock: the camera shakes, and comes back to where it was. */
  shake(amount = 0.05, times = 3): Code {
    this.rich.camera.push('shake');
    const go = (way: string, m: number) => call('camera', 'move', [way, m], { duration: 0.05 });
    return count(times, go('left', amount), go('right', amount * 2), go('left', amount));
  }
  /** Blurs what isn't as far away as this. It's cleared on the next cut. */
  focus(on: string, blur = 0.5, seconds = 0.8): Code {
    this.focuses = true;
    this.rich.effects.push('focus');
    return call('camera', 'focusOn', [this.target(on, 'head')], { blur, duration: seconds });
  }
  colours(look: string, seconds = 0): Code {
    this.rich.effects.push(`${look} colours`);
    return call('camera', 'setColorLook', [look], { duration: seconds });
  }
  darkCorners(amount: number, seconds = 0): Code {
    share(`${this.here()}: dark corners`, amount);
    this.rich.effects.push('dark corners');
    return call('camera', 'setDarkCorners', [amount], { duration: seconds });
  }
  sunFlare(amount: number, seconds = 0): Code {
    share(`${this.here()}: sun flare`, amount);
    this.rich.effects.push('sun flare');
    return call('camera', 'setSunFlare', [amount], { duration: seconds });
  }

  // ---- Effects, light and sound -------------------------------------------------------------------

  /** Smoke, sparkles, snow, embers, splash or bubbles, from somebody, something or a joint. */
  effect(
    on: string,
    effect: string,
    o: { size?: number; colour?: string; seconds?: number; joint?: string } = {},
  ): Code {
    const name = this.name(on);
    this.rich.effects.push(effect);
    const d: Record<string, Value> = {
      ...(o.size ? { effectSize: o.size } : {}),
      ...(o.colour ? { effectColor: o.colour } : {}),
      ...(o.seconds ? { keepGoingFor: o.seconds } : {}),
    };
    return o.joint
      ? this.jointDo(name, o.joint, 'makeEffect', [effect], d)
      : call(name, 'makeEffect', [effect], d);
  }
  weather(weather: string, o: { heaviness?: number; seconds?: number } = {}): Code {
    this.rich.effects.push(weather);
    return call('this', 'setWeather', [weather], {
      duration: o.seconds ?? 0,
      ...(o.heaviness !== undefined ? { heaviness: o.heaviness } : {}),
    });
  }
  /** Changes one of the scene's `lights`. */
  light(
    name: string,
    o: { brightness?: number; colour?: string; reach?: number; seconds?: number },
  ): Code {
    this.rich.effects.push('light');
    share(`${this.here()}, the light ${name}: brightness`, o.brightness);
    const d = { duration: o.seconds ?? 0.6 };
    return together(
      ...(o.brightness !== undefined
        ? [call(this.name(name), 'setBrightness', [o.brightness], d)]
        : []),
      ...(o.colour ? [call(this.name(name), 'setColor', [o.colour], d)] : []),
      ...(o.reach !== undefined ? [call(this.name(name), 'setReach', [o.reach], d)] : []),
    );
  }
  /** Flames and embers aren't steady: small changes of a light's brightness. */
  flicker(name: string, seconds: number, bright = 0.8): Code {
    this.rich.effects.push('flicker');
    share(`${this.here()}, the light ${name}: brightness`, bright);
    const d = { duration: 0.35 };
    return count(
      Math.max(1, Math.round(seconds / 0.7)),
      call(this.name(name), 'setBrightness', [round(bright * 0.8)], d),
      call(this.name(name), 'setBrightness', [bright], d),
    );
  }
  fog(amount: number, seconds = 1): Code {
    this.rich.effects.push('fog');
    return call('this', 'setFogDensity', [amount], { duration: seconds });
  }
  /** Plays a sound from StoryStage's shelf, by its id. */
  sound(id: string, on = 'scene'): Code {
    const length = this.m.sounds.get(id);
    if (length === undefined)
      throw new Error(`${this.here()}: there's no sound "${id}" on the shelf. Look with "sounds".`);
    // A shot waits for its sounds to finish, so a long one would hold the picture.
    if (this.frame && length > this.seconds + 1)
      throw new Error(
        `${this.here()}: ${id} lasts ${Math.round(length)} seconds, and would hold up the shot. Put it in the scene's "ambience".`,
      );
    this.rich.sounds.push(id.split('/').at(-1)!);
    return call(on === 'scene' ? 'this' : this.name(on), 'playAudio', [id]);
  }
  fadeOut(seconds = 1): Code {
    return call('this', 'fadeToBlack', [], { duration: seconds });
  }

  /** The film's own name for somebody, something or a light in this scene. */
  private name(of: string): string {
    const name = objectName(of);
    if (!this.m.scene.things.has(name) && !this.m.used.has(name))
      throw new Error(`${this.here()}: there's no ${of} in the storyboard's scene.`);
    return name;
  }

  // ---- What they're made of -----------------------------------------------------------------------

  private here(): string {
    return this.frame ? `Frame ${this.frame.plan.name}` : `Scene ${this.m.scene.plan.name}`;
  }
  /** Where they are as the shot opens, or now, once they've moved in it. */
  private where(name: string): Place | null {
    const now = this.m.at.get(name);
    return this.touched(name) ? (now ?? null) : (this.starts.get(name) ?? now ?? null);
  }
  /** Whether this shot has moved or turned them. */
  touched(name: string): boolean {
    return this.rich.moving.has(name);
  }
  private target(at: string, joint: string): Value {
    if (at === 'camera') return 'camera';
    const t = this.m.scene.things.get(this.name(at));
    return t &&
      LIVING.includes(t.item.class) &&
      Array.isArray(t.item.joints) &&
      t.item.joints.includes(joint as never)
      ? this.joint(at, joint)
      : this.name(at);
  }
  private joint(of: string, joint: string): Expr {
    const t = this.m.thing(of);
    if (!Array.isArray(t.item.joints) || !t.item.joints.includes(joint as never))
      throw new Error(`${this.here()}: ${of} has no joint "${joint}". It has: ${jointsOf(t)}.`);
    return (c) => {
      const field = c.type.fields.find((f) => f.name === t.name)!;
      return {
        id: c.mint(),
        kind: 'functionCall',
        target: {
          id: c.mint(),
          kind: 'fieldRef',
          target: { id: c.mint(), kind: 'this' },
          field: field.id,
        },
        callee: { kind: 'story', name: 'getJoint' },
        args: { joint: { id: c.mint(), kind: 'enum', type: 'JointId', value: joint } },
        details: {},
      };
    };
  }
  /** A block on a joint: "ana's right upper arm turn …". */
  private jointDo(
    of: string,
    joint: string,
    block: string,
    values: readonly Value[],
    details: Readonly<Record<string, Value>>,
  ): Code {
    const entry = findEntry('Joint', block)!;
    const target = this.joint(of, joint);
    return (c) => ({
      id: c.mint(),
      kind: 'call',
      target: target(c),
      callee: { kind: 'story', name: block },
      args: Object.fromEntries(
        entry.params.map((p, i) => [p.name, valueOf(c, values[i]!, p.type, block)]),
      ),
      details: Object.fromEntries(
        Object.entries(details).map(([k, v]) => [k, valueOf(c, v, DETAILS[k]!.type, k)]),
      ),
    });
  }
}

/** A joint's blocks, by the numbers in `bending.ts`: the block, its word, and the opposite one. */
const WORDS: Readonly<Record<number, readonly [string, string, string]>> = {
  1: ['turn', 'forward', 'backward'],
  2: ['turn', 'left', 'right'],
  3: ['roll', 'right', 'left'],
};
const share = (what: string, n: number | undefined) => {
  if (n !== undefined && !(n >= 0 && n <= 1)) throw new Error(`${what} goes from 0 to 1.`);
};
const some = (code: readonly (Code | void)[]): Code[] =>
  code.filter((c): c is Code => typeof c === 'function');
const way = (w?: string): Record<string, Value> => (w ? { way: w } : {});
const round = (n: number) => Math.round(n * 1000) / 1000;
const turns = (degrees: number) => Math.round((Math.abs(degrees) / 360) * 1e4) / 1e4;
const bare = (p: Place): Transform => ({
  position: point(p.across, p.back, p.up),
  rotation: rotationOf(p.turn, p.lean),
  scale: { x: 1, y: 1, z: 1 },
});
const read = (p: PlacePlan, was?: Place): Place => ({
  across: p.at[0],
  back: p.at[1],
  up: p.up ?? was?.up ?? 0,
  turn: (typeof p.turn === 'number' ? p.turn : undefined) ?? was?.turn ?? 0,
  ...(p.lean ? { lean: p.lean } : {}),
  pose: null,
});
const jointsOf = (t: Thing) => (Array.isArray(t.item.joints) ? t.item.joints.join(', ') : 'none');

/** Where the camera starts, so that `move` ends at `end`. */
export function cameraStart(
  end: Transform,
  move: CameraMove,
  aim: { x: number; y: number; z: number },
): Transform {
  const { push = 0, slide = 0, crane = 0, orbit = 0 } = move;
  const q = end.rotation;
  const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q.w * q.x - q.y * q.z))));
  const ahead = {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: -Math.sin(pitch),
    z: Math.cos(yaw) * Math.cos(pitch),
  };
  // The camera's +x is the picture's left.
  const right = { x: -Math.cos(yaw), z: Math.sin(yaw) };
  let from = {
    x: end.position.x - ahead.x * push - right.x * slide,
    y: Math.max(0.08, end.position.y - ahead.y * push - crane),
    z: end.position.z - ahead.z * push - right.z * slide,
  };
  if (!orbit) return { ...end, position: from };
  const a = (orbit * Math.PI) / 180;
  const [dx, dz] = [from.x - aim.x, from.z - aim.z];
  from = {
    x: aim.x + dx * Math.cos(a) + dz * Math.sin(a),
    y: from.y,
    z: aim.z - dx * Math.sin(a) + dz * Math.cos(a),
  };
  return looking(from, aim);
}

export interface Coded {
  readonly scenes: ReadonlyMap<string, SceneCode>;
  readonly rich: ReadonlyMap<string, Richness>;
  readonly mix?: SoundMix;
  readonly problems: readonly string[];
}

const CHOOSING = 'waitingForViewer';

/** The code of the whole film, from what Claude wrote for each frame. */
export function codeFilm(
  film: PlannedFilm,
  script: FilmScript,
  find: (id: string) => CatalogueItem | string,
  /** How long each of the shelf's sounds is, in seconds. */
  sounds: ReadonlyMap<string, number>,
  /** Only this scene, to try it. The others are staged, with no code. */
  only?: string,
): Coded {
  const mark = find('poly-google/binoculars');
  if (typeof mark === 'string') throw new Error(mark);
  const problems: string[] = [];
  const scenes = new Map<string, SceneCode>();
  const rich = new Map<string, Richness>();
  for (const name of Object.keys(script.scenes ?? {}))
    if (!film.scenes.some((s) => s.plan.name === name))
      problems.push(`The storyboard has no scene ${name}.`);
  film.scenes.forEach((scene, n) => {
    if (only && scene.plan.name !== only) return;
    const own = script.scenes?.[scene.plan.name];
    if (!own) {
      problems.push(`Scene ${scene.plan.name} has no code.`);
      return;
    }
    const names = new Set(scene.frames.map((f) => f.plan.name));
    for (const f of Object.keys(own.frames ?? {}))
      if (!names.has(f)) problems.push(`Scene ${scene.plan.name} has no frame ${f}.`);
    try {
      const m = new Maker(scene, mark, sounds);
      scenes.set(scene.plan.name, codeScene(film, n, own, m, find, problems));
      for (const [f, r] of m.rich) rich.set(f, r);
    } catch (e) {
      problems.push((e as Error).message);
    }
  });
  const mix = script.mix ? { speech: 1, music: 0.7, effects: 0.7, ...script.mix } : undefined;
  return { scenes, rich, problems, ...(mix ? { mix } : {}) };
}

function codeScene(
  film: PlannedFilm,
  n: number,
  own: SceneScript,
  m: Maker,
  find: (id: string) => CatalogueItem | string,
  problems: string[],
): SceneCode {
  const { scene } = m;
  const { plan } = scene;
  // A voice nobody sees still needs something to speak it: a hidden mark, by the audience.
  for (const [i, name] of scene.unseen.entries()) {
    m.used.add(name);
    m.objects.push({
      name,
      model: m.mark.id,
      class: m.mark.class,
      transform: {
        position: point(i, -4, 2.6),
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 0.2, y: 0.2, z: 0.2 },
      },
      opacity: 0,
    });
  }
  for (const [name, l] of Object.entries(own.lights ?? {})) {
    const item = find(`storystage/${l.kind}`);
    if (typeof item === 'string') throw new Error(`Scene ${plan.name}, the light ${name}: ${item}`);
    share(`Scene ${plan.name}, the light ${name}: brightness`, l.brightness);
    const at = point(l.at[0], l.at[1], l.up);
    const pointing = l.to ? looking(at, point(l.to[0], l.to[1], l.to[2] ?? 0)) : null;
    const change: LightChange = {
      ...(l.colour ? { colour: l.colour } : {}),
      ...(l.brightness !== undefined ? { brightness: l.brightness } : {}),
      ...(l.reach !== undefined ? { reach: l.reach } : {}),
      ...(l.cone !== undefined ? { coneDegrees: l.cone } : {}),
    };
    m.used.add(name);
    m.objects.push({
      name,
      model: item.id,
      class: item.class,
      transform: pointing ?? {
        position: at,
        rotation: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 1, y: 1, z: 1 },
      },
      ...(l.on ? { vehicle: m.thing(l.on).name } : {}),
      ...(Object.keys(change).length ? { light: change } : {}),
    });
  }
  if (Object.keys(own.lights ?? {}).length > 3)
    problems.push(`Scene ${plan.name} has more than three lights, and only the first three shine.`);

  const choices = (plan.viewer ?? []).filter((v) => v.kind === 'choice');
  const extras = (plan.viewer ?? []).filter((v) => v.kind === 'extra');
  const variables: VariableSpec[] = Object.entries(own.variables ?? {}).map(([name, value]) => ({
    name,
    type: typeof value === 'number' ? 'Number' : typeof value === 'boolean' ? 'Boolean' : 'Text',
    value,
  }));
  if (choices.length) variables.push({ name: CHOOSING, type: 'Boolean', value: false });

  /** Everyone's place as the scene opens is where the first shot needs them. */
  const main = scene.frames.filter((f) => !f.plan.after);
  let camera: Transform | null = null;
  const placed = new Map<string, Place>();
  for (const t of scene.things.values())
    placed.set(t.name, scene.frames[0]!.places.get(t.name) ?? AWAY);

  // Sounds under the scene wait for their frame, then play for as long as the scene lasts.
  const ambience = (own.ambience ?? []).map((a, i) => ({
    ...(typeof a === 'string' ? { sound: a, from: undefined } : a),
    heard: `ambience${i + 1}`,
  }));
  // A scene that waits goes on until its sounds have finished, so StoryStage counts them in it.
  const planned = plan.frames.reduce((n, f) => n + (f.after ? 0 : f.seconds), 0);
  for (const a of choices.length ? ambience : [])
    if ((m.sounds.get(a.sound) ?? 0) > planned)
      throw new Error(
        `Scene ${plan.name}: it waits for the viewer, and ${a.sound} lasts ${Math.round(m.sounds.get(a.sound)!)} seconds, so StoryStage would say the scene is that long. Use a sound shorter than ${planned} seconds, or play it as the music, with "loop": true.`,
      );
  for (const a of ambience) {
    if (!m.sounds.has(a.sound))
      problems.push(`Scene ${plan.name}: there's no sound "${a.sound}" on the shelf.`);
    if (!a.from) continue;
    if (!main.some((f) => f.plan.name === a.from))
      problems.push(
        `Scene ${plan.name}: its ambience starts in ${a.from}, which isn't one of its frames.`,
      );
    variables.push({ name: a.heard, type: 'Boolean', value: false });
  }

  const shot = (f: PlannedFrame): Code[] => {
    const write = own.frames?.[f.plan.name];
    if (!write) {
      problems.push(`Frame ${f.plan.name} has no code.`);
      return [];
    }
    const known = new Map(m.at);
    const bent = new Set(m.bent);
    m.bent.clear();
    const folds = new Set(m.spread);
    m.spread.clear();
    // Until the shot moves them, people are where the drawing has them.
    for (const t of scene.things.values()) m.at.set(t.name, f.places.get(t.name) ?? AWAY);
    const s = new Shot(m, f, f.plan.seconds, known);
    const code = some(write(s) ?? []);
    const end = cameraOf(f.plan, f.places, scene);
    const aim = aimOf(f, scene, end);
    const move = s.move ?? {};
    const start = move.from
      ? cameraOf(
          {
            ...f.plan,
            shot: move.from.shot ?? f.plan.shot,
            on: move.from.on ?? f.plan.on,
            camera: { ...f.plan.camera, ...move.from },
          },
          f.places,
          scene,
        )
      : cameraStart(end, move, aim);
    if (outsideRoom(scene, start) && !outsideRoom(scene, end))
      problems.push(
        `Frame ${f.plan.name}: the camera starts outside the room (${ROOM_SIZE}), and sees only a wall. Use less push or crane.`,
      );
    const id = f.plan.name.replace('.', 'x');
    const moves =
      !!s.move && (!!move.from || !!move.push || !!move.slide || !!move.crane || !!move.orbit);
    const endMark = m.spot(`view${id}`, end, 0.5);
    if (!moves && !s.still && !s.carriesOn)
      problems.push(
        `Frame ${f.plan.name}: the camera never moves. Give it s.camera, or s.hold() if it's still on purpose.`,
      );
    const out: Code[] = [note(`${f.plan.name} ${f.plan.caption}`)];
    for (const a of ambience) {
      if ((a.from ?? main[0]?.plan.name) !== f.plan.name) continue;
      m.rich.get(f.plan.name)?.sounds.push(a.sound.split('/').at(-1)!);
      if (a.from) out.push(set(a.heard, true));
    }
    const seconds = move.seconds ?? f.plan.seconds;
    if (s.carriesOn) {
      for (const b of bent) m.bent.add(b);
      out.push(
        together(
          call(
            'camera',
            'moveAndOrientTo',
            [endMark],
            { duration: seconds, animationStyle: styleOf(move.style) },
            f.plan.name,
          ),
          ...s.onCut,
          ...code,
          s.wait(f.plan.seconds),
        ),
      );
    } else {
      const startMark = moves ? m.spot(`view${id}Start`, start, 0.5) : endMark;
      camera ??= moves ? start : end;
      const puts: Code[] = [];
      for (const t of scene.things.values()) {
        if (t.on) continue;
        const want = s.starts.get(t.name) ?? f.places.get(t.name) ?? AWAY;
        const has = known.get(t.name);
        if (!known.has(t.name)) {
          placed.set(t.name, want);
          continue;
        }
        if (bent.has(t.name) && Array.isArray(t.item.joints))
          puts.push(call(t.name, 'straightenOutJoints', [], { duration: 0 }));
        if (folds.has(t.name)) {
          if (want.up <= LOW) puts.push(call(t.name, 'foldWings', [], { duration: 0 }));
          else if (!s.touched(t.name)) m.spread.add(t.name);
        }
        if (!has || !same(has, want))
          puts.push(
            call(
              t.name,
              'moveAndOrientTo',
              [m.spot(want === AWAY ? 'offstage' : `${t.name}Spot`, bare(want))],
              {
                duration: 0,
              },
            ),
          );
      }
      if (m.focused && !s.focuses)
        puts.push(call('camera', 'focusOnEverything', [], { duration: 0 }));
      out.push(call('camera', 'moveAndOrientTo', [startMark], { duration: 0 }, f.plan.name));
      const cut = [...puts, ...s.onCut];
      if (cut.length) out.push(cut.length === 1 ? cut[0]! : together(...cut));
      if (cut.length && s.walks) out.push(s.wait(SETTLE));
      out.push(
        together(
          ...(moves ? glide(m, f, move, end, endMark, seconds, s) : []),
          ...code,
          s.wait(f.plan.seconds),
        ),
      );
      m.focused = s.focuses;
    }
    if (!s.carriesOn)
      for (const t of scene.things.values())
        if (!s.touched(t.name))
          m.at.set(t.name, s.starts.get(t.name) ?? f.places.get(t.name) ?? AWAY);
    return out;
  };

  const start: Code[] = [note(AI_NOTE)];
  if (own.before) start.push(...some(own.before(new Shot(m, null, 0)) ?? []));
  for (const f of main) start.push(...shot(f));
  if (choices.length) start.push(set(CHOOSING, true));
  else if (plan.next && plan.next !== 'end' && plan.next !== film.scenes[n + 1]?.plan.name)
    start.push(call('this', 'goToScene', [plan.next]));

  // A timer doesn't hold a scene up, and while its sound plays it waits, so the sound goes round.
  const listeners: ListenerSpec[] = ambience.map((a) => {
    const play = call('this', 'playAudio', [a.sound]);
    return {
      event: 'timer',
      args: { seconds: 0.1 },
      body: [
        note(`${AI_NOTE} A sound under the whole scene.`),
        a.from ? when(variable(a.heard), [play]) : play,
      ],
    };
  });
  // Each choice's own frames straight after the scene's, to time them and photograph them.
  const before = start.slice(0, choices.length ? -1 : undefined);
  const paths = new Map<string, readonly Code[]>();
  const after = {
    at: new Map(m.at),
    bent: new Set(m.bent),
    spread: new Set(m.spread),
    focused: m.focused,
  };
  const back = () => {
    m.at.clear();
    for (const [k, v] of after.at) m.at.set(k, v);
    m.bent.clear();
    for (const b of after.bent) m.bent.add(b);
    m.spread.clear();
    for (const w of after.spread) m.spread.add(w);
    m.focused = after.focused;
  };
  for (const v of choices) {
    back();
    const frames = scene.frames.filter((f) => f.plan.after === v.name).flatMap(shot);
    paths.set(v.name, [...before, ...frames]);
    listeners.push({
      ...eventOf(v.event),
      body: [
        note(`${AI_NOTE} The viewer: ${v.does}`),
        when(variable(CHOOSING), [
          set(CHOOSING, false),
          ...frames,
          call('this', 'goToScene', [v.goes!]),
        ]),
      ],
    });
  }
  for (const v of extras) {
    back();
    const write = own.extras?.[v.name];
    if (!write) {
      problems.push(`Scene ${plan.name}: the extra ${v.name} has no code.`);
      continue;
    }
    listeners.push({
      ...eventOf(v.event),
      body: [note(`${AI_NOTE} The viewer: ${v.does}`), ...some(write(new Shot(m, null, 0)) ?? [])],
    });
  }

  const things = [...scene.things.values()].map((t): StagedObject => {
    const wearer = t.on ? placed.get(t.on) : undefined;
    const drawnUp = t.on ? (t.lift ?? 0.6 * scene.things.get(t.on)!.height) : 0;
    const place = wearer ? { ...wearer, up: wearer.up + drawnUp } : placed.get(t.name)!;
    return {
      name: t.name,
      model: t.item.id,
      class: t.item.class,
      transform: transformOf(t, place),
      ...(t.paint ? { paint: t.paint } : {}),
      ...(t.on ? { vehicle: t.on } : {}),
    };
  });
  const parts = [
    'sound',
    'start',
    'from',
    'to',
    'fadeIn',
    'fadeOut',
    'loop',
    'volume',
    'carriesOn',
  ];
  for (const c of own.music ?? [])
    for (const k of Object.keys(c))
      if (!parts.includes(k))
        problems.push(`Scene ${plan.name}'s music has no "${k}". It has: ${parts.join(', ')}.`);
  for (const c of own.music ?? [])
    if (!m.sounds.has(c.sound))
      problems.push(`Scene ${plan.name}: there's no music "${c.sound}" on the shelf.`);
  const music = (own.music ?? []).map((c): MusicCue => ({
    start: 0,
    from: 0,
    to: 600,
    fadeIn: 0,
    fadeOut: 1,
    loop: false,
    volume: 1,
    carriesOn: false,
    ...c,
    sound: c.sound as MusicCue['sound'],
  }));
  return {
    objects: [...m.objects, ...things],
    camera: camera ?? cameraOf(scene.frames[0]!.plan, scene.frames[0]!.places, scene),
    variables,
    start,
    listeners,
    music,
    paths,
  };
}

/** The camera's own blocks through a shot: one glide, or for a wide swing, an arc in short ones. */
function glide(
  m: Maker,
  f: PlannedFrame,
  move: CameraMove,
  end: Transform,
  endMark: string,
  seconds: number,
  s: Shot,
): Code[] {
  const parts = Math.ceil(Math.abs(move.orbit ?? 0) / 25);
  let code: Code;
  if (parts > 1) {
    const { scene } = m;
    const aim = aimOf(f, scene, end);
    const id = f.plan.name.replace('.', 'x');
    const steps = Array.from({ length: parts }, (_, i) => {
      const k = 1 - (i + 1) / parts;
      if (i === parts - 1) return endMark;
      const part = (v?: number) => (v ?? 0) * k;
      return m.spot(
        `view${id}Arc`,
        cameraStart(
          end,
          {
            push: part(move.push),
            slide: part(move.slide),
            crane: part(move.crane),
            orbit: part(move.orbit),
          },
          aim,
        ),
        0.5,
      );
    });
    code = inOrder(
      ...steps.map((mark, i) =>
        call('camera', 'moveAndOrientTo', [mark], {
          duration: round(seconds / parts),
          animationStyle: styleOf(i === 0 ? 'easeIn' : i === parts - 1 ? 'easeOut' : 'even'),
        }),
      ),
    );
  } else
    code = call('camera', 'moveAndOrientTo', [endMark], {
      duration: round(seconds),
      animationStyle: styleOf(move.style),
    });
  return [move.after ? s.at(move.after, code) : code];
}

/** What the camera looks at in this frame: the point ahead of it nearest its subjects. */
function aimOf(f: PlannedFrame, scene: PlannedScene, camera: Transform) {
  const on = f.plan.on.flatMap((n) => {
    const p = f.places.get(objectName(n));
    const t = scene.things.get(objectName(n));
    return p && t ? [point(p.across, p.back, p.up + t.height / 2)] : [];
  });
  const q = camera.rotation;
  const yaw = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q.w * q.x - q.y * q.z))));
  const ahead = {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: -Math.sin(pitch),
    z: Math.cos(yaw) * Math.cos(pitch),
  };
  const d = on.length
    ? on.reduce(
        (sum, p) =>
          sum +
          (p.x - camera.position.x) * ahead.x +
          (p.y - camera.position.y) * ahead.y +
          (p.z - camera.position.z) * ahead.z,
        0,
      ) / on.length
    : 3;
  return {
    x: camera.position.x + ahead.x * d,
    y: camera.position.y + ahead.y * d,
    z: camera.position.z + ahead.z * d,
  };
}

function eventOf(
  e: NonNullable<PlannedScene['plan']['viewer']>[number]['event'],
): Omit<ListenerSpec, 'body'> {
  if ('click' in e)
    return {
      event: 'clickOnObject',
      details: { setOfVisuals: e.click.map(objectName).join(', ') },
    };
  if ('arrow' in e) return { event: 'arrowKeyPress', details: { keys: e.arrow } };
  return { event: 'keyPress', details: { keys: e.key } };
}
