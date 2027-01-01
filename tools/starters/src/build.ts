/**
 * Builds a story starter (16.10, decisions 0080 and 0081) as a learner's film would be built: the
 * production's own steps (`addScene`, `addObject`, `applyProgramEdits`) and the Story API's real
 * blocks. A block the editors don't have can't be written here: every call is checked against the
 * Story API's catalogue, so a starter's code is code a learner could make.
 *
 * Ids come from a fixed seed, so a starter saves to the same bytes every time.
 */
import {
  idMinter,
  indexProgram,
  markAll,
  newProgram,
  type EditOperation,
  type Expression,
  type FieldDecl,
  type ListenerDecl,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
  type TypeDecl,
  type TypeRef,
} from '@storystage/ast';
import {
  FORMAT_VERSION,
  addObject,
  addScene,
  applyProgramEdits,
  checkReferences,
  frameId,
  hasInteractiveBlocks,
  isInteractive,
  lineId,
  withMarkerFields,
  SOUND_LINES,
  withSceneCues,
  withSceneStop,
  type FilmKind,
  type Frame,
  type MusicCue,
  type SoundStop,
  type Production,
  type SceneId,
  type ScriptLine,
} from '@storystage/production';
import { toValue, type SceneObjects } from '@storystage/prompter';
import { castVoices, type Preset } from '@storystage/speech';
import {
  DETAILS,
  backstageId,
  findEntry,
  findEvent,
  type BackstageId,
  type SceneSetup,
  type ShotType,
  type StandIn,
  type StoryClass,
  type TypeName,
} from '@storystage/story-api';
import { classFor, describer, newCall } from '@storystage/story-api/editing';

type Item = BackstageId | StandIn;
type Facing = Frame['sketches'][number]['facing'];

/** A name a block can use in its body: a listener's value, or a local variable declared before it. */
interface Named {
  readonly id: NodeId;
  readonly kind: 'given' | 'local';
  readonly type: TypeName;
}

/** What a block's code is built in: the scene's type (or a class's), and what names refer to. */
export interface Context {
  readonly program: Program;
  readonly type: TypeDecl;
  readonly mint: () => NodeId;
  /** The starter's scene names, as the film's scene ids. */
  readonly scenes: ReadonlyMap<string, SceneId>;
  /** Each block that shows a storyboard frame, by the frame's name. */
  readonly links: Map<string, NodeId[]>;
  /** The scene the code is in, for its script's lines (`speak`); none in a class's procedure. */
  readonly scene?: { readonly spec: SceneSpec; readonly index: number };
  /**
   * The names in scope here: the listener's values, and the locals declared so far in this body
   * and the bodies around it. Each body has its own copy, so a local ends with its block.
   */
  readonly scope: Map<string, Named>;
}

export type Code = (c: Context) => Statement;
export type Expr = (c: Context) => Expression;
/** A value as a learner would type it (`owl`, `2`, `smoothCurve`), `$name` for a scene variable, or an expression. */
export type Value = string | number | boolean | Expr;

export interface ObjectSpec {
  /** The object's name in the scene, as the code calls it: lower case, as the studio names objects. */
  readonly name: string;
  readonly model: Item;
  readonly class: StoryClass;
  /** Metres: x across, y up, z away from the camera. */
  readonly at: readonly [number, number, number];
  /** Degrees about the vertical, turning to the left as seen from above. */
  readonly turn?: number;
  /**
   * Degrees about the object's own across axis, before its turn: 90 stands up a thing that lies
   * flat, so its face, not its edge, is to a level camera.
   */
  readonly tilt?: number;
  readonly scale?: number;
  /** 0 (invisible) to 1, as the object's panel sets it: 0 for a place to move to that isn't seen. */
  readonly opacity?: number;
}

/** A marker of the scene: a place for a block to go to, which the film never shows. */
export interface MarkerSpec {
  /** Its name in the scene, as the code calls it. */
  readonly name: string;
  /** Metres, as an object's. */
  readonly at: readonly [number, number, number];
  /** Degrees about the vertical, as an object's. */
  readonly turn?: number;
}

export interface SketchSpec {
  readonly object: string;
  /** 0 to 1 across and down the frame. */
  readonly x: number;
  readonly y: number;
  readonly facing?: Facing;
  readonly scale?: number;
  readonly flipped?: boolean;
}

export interface FrameSpec {
  readonly name: string;
  readonly caption: string;
  readonly shot: ShotType;
  readonly seconds: number;
  readonly sketches: readonly SketchSpec[];
}

export interface LineSpec {
  readonly character?: string;
  readonly text: string;
  /** The frame the line is pinned to. */
  readonly frame?: string;
  /** The object that says it, where its name isn't the character's: `red` for Red Riding Hood. */
  readonly by?: string;
}

export interface ListenerSpec {
  readonly event: string;
  /** What the event needs, by name: a timer's `seconds`. */
  readonly args?: Readonly<Record<string, Value>>;
  readonly details?: Readonly<Record<string, Value>>;
  readonly body: readonly Code[];
}

/** The stage's built-in backdrop template and its ground (`packages/stage`, backdrops.ts). */
export interface BackdropSpec {
  readonly template: string;
  /** None for space: the template's sky and light with nothing underfoot. */
  readonly ground?: string;
  readonly fog?: number;
}

/**
 * A background sound that repeats quietly from the scene's start, and through the scenes after it
 * until another starts: `length` is the shelf's own, in seconds (`plans.test.ts` checks it).
 * Choose a `volume` that leaves it at least 12 dB(A) under each spoken line, as the app turns it
 * down by 8 dB while anyone speaks. Birdsong is high, where the ear is keenest, so it needs less.
 */
export const allAlong = (sound: string, length: number, volume: number): MusicCue => ({
  sound,
  start: 0,
  from: 0,
  to: length,
  fadeIn: 1,
  fadeOut: 2,
  loop: true,
  volume,
  carriesOn: true,
});

export interface SceneSpec {
  /** A short name for the starter's own references (`goToScene`, frames), not saved. */
  readonly name: string;
  readonly heading: string;
  readonly arcPart?: string | null;
  /** This scene's own backdrop, where it isn't the starter's (as `StarterSpec.backdrop`). */
  readonly backdrop?: BackdropSpec;
  readonly objects: readonly ObjectSpec[];
  readonly markers?: readonly MarkerSpec[];
  /**
   * Objects by name that are the storyboard's but not on the scene's stage yet: the studio
   * then offers "Set up this scene from your storyboard?" when it opens (WP10.10). The scene
   * can't have code, which would name objects it hasn't got.
   */
  readonly unstaged?: readonly string[];
  /** Music on the scene's Sound view timeline, as the Sound view writes it (`withSceneCues`). */
  readonly music?: readonly MusicCue[];
  /** Background sounds, on their own line of the Sound view: see `allAlong`. */
  readonly background?: readonly MusicCue[];
  /** Silences, early in this scene, the background sound that an earlier scene carries on. */
  readonly backgroundStop?: SoundStop;
  readonly variables?: readonly {
    name: string;
    type: 'Number' | 'WholeNumber' | 'Text' | 'Boolean';
    value: Value;
  }[];
  /**
   * The scene's own procedures, as New > Procedure makes them, called with `run`. A procedure may
   * only call ones listed before it.
   */
  readonly procedures?: readonly ProcedureSpec[];
  /** "When the scene starts". */
  readonly start: readonly Code[];
  readonly listeners?: readonly ListenerSpec[];
  readonly frames: readonly FrameSpec[];
  readonly script: readonly LineSpec[];
}

/** A procedure of a character's own class: "rabbit hop". Its blocks are the character's (`this`). */
export interface ProcedureSpec {
  readonly name: string;
  readonly body: readonly Code[];
}

/**
 * A character's own class, as the studio makes one when a learner adds a procedure to it
 * (decision 0074, `classFor`): named after the model, extending its Story API class, with every
 * object of the model, in every scene, of it.
 */
export interface ClassSpec {
  readonly model: Item;
  /** The model's name as learners see it, which names the class: "Rabbit". */
  readonly name: string;
  readonly storyClass: StoryClass;
  readonly procedures: readonly ProcedureSpec[];
}

export interface StarterSpec {
  /** The file's name and New film's id, such as `owl-and-the-key`. */
  readonly id: string;
  readonly title: string;
  readonly ages: readonly [number, number];
  readonly logline: string;
  readonly synopsis: string;
  readonly arc: Production['storyboard']['arc'];
  /** `interactive` for a film whose viewer clicks, presses keys or answers; linear without it. */
  readonly filmKind?: FilmKind;
  /**
   * Seconds into the exported film for New film's picture: a moment that shows the story. Only a
   * list New film offers needs one.
   */
  readonly pictureAt?: number;
  /**
   * The voice of each character who has a speak line, by object name, kept in the film. Left out,
   * the studio gives people a woman's and a man's voice in turn.
   */
  readonly voices?: Readonly<Record<string, Preset>>;
  /** Every scene's backdrop, unless a scene has its own. */
  readonly backdrop: BackdropSpec;
  /** The characters' own classes and procedures. */
  readonly classes?: readonly ClassSpec[];
  /**
   * `none` for a film the class is to code (a class film's `-to-code`): storyboard, script and
   * stage, and no scene code, so its frames link to no block. A film is finished otherwise, and
   * every frame of a finished film links to a block.
   */
  readonly code?: 'finished' | 'none';
  readonly scenes: readonly SceneSpec[];
}

/**
 * `spec` as the film the class is to code: the same storyboard, script, stage and classes, with
 * no scene code, variables or music, saved as `id`. `unstaged` names, for a scene, the objects to
 * leave off its stage, so the studio offers to set them up from the storyboard.
 */
export function toCode(
  spec: StarterSpec,
  id: string,
  unstaged: Readonly<Record<string, readonly string[]>> = {},
): StarterSpec {
  for (const [name, objects] of Object.entries(unstaged)) {
    const scene = spec.scenes.find((s) => s.name === name);
    if (!scene) throw new Error(`${id}: no scene ${name}.`);
    for (const object of objects)
      if (!scene.objects.some((o) => o.name === object))
        throw new Error(`${id}: scene ${name} has no ${object}.`);
  }
  // Without New film's picture, which only an offered list has, or the scenes' music and
  // background sounds.
  const film: StarterSpec = {
    ...spec,
    id,
    code: 'none',
    scenes: spec.scenes.map((scene) => {
      const bare: SceneSpec = {
        ...scene,
        ...(unstaged[scene.name] ? { unstaged: unstaged[scene.name] } : {}),
        variables: [],
        procedures: [],
        start: [],
        listeners: [],
      };
      delete (bare as { music?: unknown }).music;
      delete (bare as { background?: unknown }).background;
      delete (bare as { backgroundStop?: unknown }).backgroundStop;
      return bare;
    }),
  };
  delete (film as { pictureAt?: number }).pictureAt;
  return film;
}

/**
 * A starter's words as the studio and the website write them: an apostrophe is the curly one
 * (Granny’s), so a starter can be written with the plain one.
 */
export const typeset = (words: string): string => words.replace(/'/g, '\u2019');

/** A fixed sequence, so node ids are the same on every build (mulberry32). */
export function seeded(seed = 16_10): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Values ----------------------------------------------------------------------------------

const objectsOf = (c: Context): SceneObjects => {
  const { types } = describer(c.program);
  return { type: c.type, classOf: (f) => types.classOf(f.type) };
};

const sceneField = (c: Context, name: string): FieldDecl => {
  const field = c.type.fields.find((f) => f.name === name);
  if (!field) throw new Error(`No ${name} in scene ${c.type.name}.`);
  return field;
};

const ref = (c: Context, field: FieldDecl): Expression => ({
  id: c.mint(),
  kind: 'fieldRef',
  target: { id: c.mint(), kind: 'this' },
  field: field.id,
});

/** `value` as an expression of `type`, as a learner would choose it in the block. */
export function valueOf(c: Context, value: Value, type: TypeName, where: string): Expression {
  if (typeof value === 'function') return value(c);
  const text = String(value);
  if (text.startsWith('$')) return ref(c, sceneField(c, text.slice(1)));
  const scene = type === 'SceneId' ? c.scenes.get(text) : undefined;
  if (type === 'SceneId' && !scene) throw new Error(`${where}: no scene called ${text}.`);
  const converted = toValue(
    scene ?? (type === 'Text' ? typeset(text) : text),
    type,
    objectsOf(c),
    c.mint,
  );
  if (!converted.ok) throw new Error(`${where}: ${converted.message}`);
  return converted.expression;
}

const pair =
  <K extends string>(kind: 'arithmetic' | 'compare' | 'logic', op: K, type: TypeName) =>
  (left: Value, right: Value): Expr =>
  (c) =>
    ({
      id: c.mint(),
      kind,
      op,
      left: valueOf(c, left, type, op),
      right: valueOf(c, right, type, op),
    }) as Expression;

export const minus = pair('arithmetic', 'subtract', 'Number');
export const plus = pair('arithmetic', 'add', 'Number');
/** "+" for whole numbers: a count, such as `guesses + 1`, stays a whole number. */
export const plusWhole = pair('arithmetic', 'add', 'WholeNumber');
export const greater = pair('compare', 'greater', 'Number');
export const less = pair('compare', 'less', 'Number');
export const equal = pair('compare', 'equal', 'Number');
/** "both … and …": two tests that must both be true. */
export const both = pair('logic', 'and', 'Boolean');

/**
 * "random whole number from `a` to `b`" (the owner's choice of 2 Dec 2026), the scene's function,
 * made as the editors' palette makes it (`newCall`).
 */
export const random =
  (a: Value, b: Value): Expr =>
  (c) => {
    const made = newCall(
      c.program,
      { id: c.mint(), kind: 'this' },
      { kind: 'story', name: 'getRandomWholeNumber' },
      true,
      c.mint,
      undefined,
      c.type.id,
    );
    if (made.kind !== 'functionCall') throw new Error('getRandomWholeNumber is a function.');
    return {
      ...made,
      args: {
        a: valueOf(c, a, 'WholeNumber', 'random from'),
        b: valueOf(c, b, 'WholeNumber', 'random to'),
      },
    };
  };

const named = (c: Context, name: string, kind: Named['kind']): Named => {
  const found = c.scope.get(name);
  if (!found || found.kind !== kind)
    throw new Error(
      kind === 'given'
        ? `${c.type.name}: the listener here gives no ${name}.`
        : `${c.type.name}: no local ${name} here (a local ends with the block it's declared in).`,
    );
  return found;
};

/** A value the listener gives its body, such as the number key's `number`. */
export const given =
  (name: string): Expr =>
  (c) => ({ id: c.mint(), kind: 'variableRef', variable: named(c, name, 'given').id });

/** A local variable's value, declared before it in this body or one around it. */
export const localVar =
  (name: string): Expr =>
  (c) => ({ id: c.mint(), kind: 'variableRef', variable: named(c, name, 'local').id });
/** "join": words and a value as one piece of text. */
export const join =
  (left: Value, right: Value): Expr =>
  (c) => ({
    id: c.mint(),
    kind: 'join',
    left: valueOf(
      c,
      left,
      typeof left === 'string' && !left.startsWith('$') ? 'Text' : 'Number',
      'join',
    ),
    right: valueOf(
      c,
      right,
      typeof right === 'string' && !right.startsWith('$') ? 'Text' : 'Number',
      'join',
    ),
  });

// ---- Blocks ----------------------------------------------------------------------------------

/**
 * Blocks the editors offer that the stage refuses so far (`notYet` in packages/stage, timeline.ts):
 * a starter using one would stop its film, and the automatic check with it. Take one out of here
 * when the stage plays it. None now: the stage plays every block.
 */
const NOT_ON_STAGE: Readonly<Record<string, string>> = {};

const linked = (c: Context, frame: string | undefined, s: Statement): Statement => {
  if (frame) c.links.set(frame, [...(c.links.get(frame) ?? []), s.id]);
  return s;
};

/**
 * How long a line of words stays up, in seconds, for a young reader (D, 4 Dec): 2 s, and half a
 * second for each word over four, about 120 words a minute.
 */
export const readingTime = (text: string) =>
  2 + 0.5 * Math.max(0, text.split(/\s+/).filter(Boolean).length - 4);

/** Blocks whose words are read on the picture, given time to read them unless they say otherwise. */
const READ = new Set(['say', 'think']);

/**
 * A Story API block: `object.procedure(args…)` with its details (`duration`, `pathStyle`, …).
 * `object` is an object's name, `camera`, or `this` for the scene. `frame` links it to a frame.
 * A say or think of written words lasts its `readingTime`, unless its details give a duration;
 * words worked out as the film plays (a countdown) keep the block's own length.
 */
export const call =
  (
    object: string,
    procedure: string,
    args: readonly Value[] = [],
    details: Readonly<Record<string, Value>> = {},
    frame?: string,
  ): Code =>
  (c) => {
    const where = `${c.type.name}: ${object}.${procedure}`;
    const field = object === 'this' ? null : sceneField(c, object);
    const { types } = describer(c.program);
    const cls = types.classOf(field ? field.type : { kind: 'user', type: c.type.id });
    const entry = cls ? findEntry(cls, procedure) : undefined;
    if (!cls || !entry || entry.kind !== 'procedure')
      throw new Error(`${where} isn't a block for a ${cls ?? 'thing without a class'}.`);
    const refused = NOT_ON_STAGE[procedure];
    if (refused)
      throw new Error(
        `${where}: the stage can't play ${refused} yet (packages/stage, timeline.ts).`,
      );
    if (args.length !== entry.params.length)
      throw new Error(`${where} takes ${entry.params.length} values, not ${args.length}.`);
    const built: Record<string, Expression> = {};
    entry.params.forEach((p, i) => (built[p.name] = valueOf(c, args[i]!, p.type, where)));
    const shown: Record<string, Expression> = {};
    const words = args[0];
    if (
      READ.has(procedure) &&
      typeof words === 'string' &&
      !words.startsWith('$') &&
      !('duration' in details)
    )
      details = { ...details, duration: readingTime(words) };
    for (const [name, value] of Object.entries(details)) {
      const def = DETAILS[name];
      if (!def || !entry.details.includes(name)) throw new Error(`${where} has no detail ${name}.`);
      shown[name] = valueOf(c, value, def.type, `${where} ${name}`);
    }
    return linked(c, frame, {
      id: c.mint(),
      kind: 'call',
      target: field ? ref(c, field) : { id: c.mint(), kind: 'this' },
      callee: { kind: 'story', name: procedure },
      args: built,
      details: shown,
    });
  };

/** A body of blocks, with its own scope: a local declared in it ends with it. */
const body = (c: Context, code: readonly Code[]) => {
  const inner: Context = { ...c, scope: new Map(c.scope) };
  return code.map((k) => k(inner));
};

/**
 * "speak line": line `n` (from 1) of this scene's script, said by its character's object, with
 * the line's id as its `line` detail, as the palette's "from the script" group makes it (spec 06,
 * 4.1). It lasts as long as its voice, so it gets no reading time.
 */
export const speak =
  (
    object: string,
    n: number,
    frame?: string,
    details: Readonly<Record<string, Value>> = {},
  ): Code =>
  (c) => {
    if (!c.scene) throw new Error(`${c.type.name}: a speak line needs a scene's script.`);
    const line = c.scene.spec.script[n - 1];
    const where = `${c.scene.spec.name}: ${object} speaks line ${n}`;
    if (!line?.character) throw new Error(`${where}, which isn't a character's line.`);
    if ((line.by ?? line.character.toLowerCase()) !== object)
      throw new Error(`${where}, which is ${line.character}'s.`);
    return call(
      object,
      'speakLine',
      [line.text],
      { line: lineId(`l${c.scene.index + 1}-${n}`), ...details },
      frame,
    )(c);
  };

/**
 * "speak line" that lasts as long as a say of its words would (`readingTime`), so a young reader
 * has time for the caption, and a frame keeps its time. That's longer than the block's own rule at
 * every length (spec 06, 4.2); a slow voice that still needs more is sped up a little to fit, or
 * has `seconds` of its own where that's too much (S7's measurements, 1 Jan 2027). Words that are
 * the character's line in this scene's script are linked to it, as `speak` links them; the rest,
 * such as an answer to a click, stand alone.
 */
export const voiced =
  (object: string, words: string, frame?: string, seconds = readingTime(words)): Code =>
  (c) => {
    const details = { duration: seconds };
    const n = c.scene?.spec.script.findIndex((l) => l.character && l.text === words) ?? -1;
    return n < 0
      ? call(object, 'speakLine', [words], details, frame)(c)
      : speak(object, n + 1, frame, details)(c);
  };

/**
 * A sound's Backstage id on the shelf: a copy of `SHELF_SOUND_ID`, `packages/backstage/src/manifest.ts`
 * line 101 (this package doesn't depend on `@storystage/backstage`).
 */
const SHELF_SOUND = /^[a-z0-9-]+\/(Music|Effect)\/[a-z0-9-]+$/;

/** "play": a sound from the shelf, by its Backstage id, so the credits and licences find it. */
export const play =
  (object: string, sound: string, frame?: string): Code =>
  (c) => {
    if (!SHELF_SOUND.test(sound)) throw new Error(`${object} plays ${sound}, not a shelf sound.`);
    return call(object, 'playAudio', [sound], {}, frame)(c);
  };

/**
 * A procedure of the object's own class (`ClassSpec`): "rabbit hop". It takes no values here.
 */
export const own =
  (object: string, procedure: string, frame?: string): Code =>
  (c) => {
    const field = sceneField(c, object);
    const cls =
      field.type.kind === 'user'
        ? c.program.types.find((t) => t.id === (field.type as { type: NodeId }).type)
        : undefined;
    const method = cls?.methods.find((m) => m.name === procedure);
    if (!method || method.returns !== null || method.params.length)
      throw new Error(`${c.type.name}: ${object} has no procedure ${procedure} of its own.`);
    return linked(c, frame, {
      id: c.mint(),
      kind: 'call',
      target: ref(c, field),
      callee: { kind: 'user', method: method.id },
      args: {},
      details: {},
    });
  };

/** A procedure of the scene's own (`SceneSpec.procedures`): "ask cat". It takes no values here. */
export const run =
  (procedure: string, frame?: string): Code =>
  (c) => {
    const method = c.type.methods.find((m) => m.name === procedure);
    if (!method || method.returns !== null || method.params.length)
      throw new Error(`${c.type.name} has no procedure ${procedure} of its own.`);
    return linked(c, frame, {
      id: c.mint(),
      kind: 'call',
      target: { id: c.mint(), kind: 'this' },
      callee: { kind: 'user', method: method.id },
      args: {},
      details: {},
    });
  };

/** "local … ←": a variable in this body from here on, ended with its block. */
export const local =
  (name: string, type: 'Number' | 'WholeNumber' | 'Text' | 'Boolean', value: Value): Code =>
  (c) => {
    if (c.scope.has(name)) throw new Error(`${c.type.name}: ${name} is declared already.`);
    const id = c.mint();
    const statement: Statement = {
      id,
      kind: 'local',
      name,
      type: { kind: 'story', name: type },
      value: valueOf(c, value, type, `local ${name}`),
    };
    c.scope.set(name, { id, kind: 'local', type });
    return statement;
  };

/** "set … to" for a local variable. */
export const setLocal =
  (name: string, value: Value): Code =>
  (c) => {
    const found = named(c, name, 'local');
    return {
      id: c.mint(),
      kind: 'assign',
      target: { id: c.mint(), kind: 'variableRef', variable: found.id },
      value: valueOf(c, value, found.type, `set ${name}`),
    };
  };

export const together =
  (...code: Code[]): Code =>
  (c) => ({ id: c.mint(), kind: 'doTogether', body: body(c, code) });
export const inOrder =
  (...code: Code[]): Code =>
  (c) => ({ id: c.mint(), kind: 'doInOrder', body: body(c, code) });
/** "count up to": the block a learner uses to repeat. */
export const count =
  (times: Value, ...code: Code[]): Code =>
  (c) => ({
    id: c.mint(),
    kind: 'count',
    times: valueOf(c, times, 'WholeNumber', 'count'),
    body: body(c, code),
  });
export const whileTrue =
  (condition: Expr, ...code: Code[]): Code =>
  (c) => ({ id: c.mint(), kind: 'while', condition: condition(c), body: body(c, code) });
export const when =
  (condition: Expr, then: readonly Code[], otherwise: readonly Code[] = []): Code =>
  (c) => ({
    id: c.mint(),
    kind: 'if',
    condition: condition(c),
    then: body(c, then),
    else: body(c, otherwise),
  });
/** "set … to": a scene variable's new value. */
export const set =
  (variable: string, value: Value): Code =>
  (c) => {
    const field = sceneField(c, variable);
    const type = field.type.kind === 'story' ? (field.type.name as TypeName) : 'Number';
    return {
      id: c.mint(),
      kind: 'assign',
      target: ref(c, field),
      value: valueOf(c, value, type, `set ${variable}`),
    };
  };
/** A scene variable's value, as a condition or a value: `when(variable('sorry'), …)`. */
export const variable =
  (name: string): Expr =>
  (c) =>
    ref(c, sceneField(c, name));

export const note =
  (text: string): Code =>
  (c) => ({ id: c.mint(), kind: 'comment', text });

/** One of a scene's listeners, with its body: "when an object is clicked". */
export const listener =
  (l: ListenerSpec) =>
  (c: Context): ListenerDecl => {
    const event = findEvent(l.event);
    if (!event) throw new Error(`${c.type.name}: no event ${l.event}.`);
    const { mint } = c;
    const details: Record<string, Expression> = {};
    for (const [name, value] of Object.entries(l.details ?? {})) {
      const def = DETAILS[name];
      if (!def || !event.details.includes(name))
        throw new Error(`${l.event} has no detail ${name}.`);
      details[name] = valueOf(c, value, def.type, `${l.event} ${name}`);
    }
    const id = mint();
    const args = Object.fromEntries(
      event.args.map((a) => [
        a.name,
        l.args && a.name in l.args
          ? valueOf(c, l.args[a.name]!, a.type, `${l.event} ${a.name}`)
          : ({ id: mint(), kind: 'none' } as Expression),
      ]),
    );
    const params: ListenerDecl['params'] = event.gives.map((g) => ({
      id: mint(),
      kind: 'parameter',
      name: g.name,
      type: g.type.endsWith('[]')
        ? { kind: 'array', of: { kind: 'story', name: g.type.slice(0, -2) } }
        : { kind: 'story', name: g.type },
      default: null,
    }));
    // The values the event gives (the number key's `number`), for its body's blocks.
    const scope = new Map(
      params.map((g, i) => [
        g.name,
        { id: g.id, kind: 'given', type: event.gives[i]!.type as TypeName } as Named,
      ]),
    );
    return {
      id,
      kind: 'listener',
      event: l.event,
      args,
      details,
      params,
      body: body({ ...c, scope }, l.body),
    };
  };

// ---- The film --------------------------------------------------------------------------------

const ONE = { x: 1, y: 1, z: 1 };
/** The turn about the vertical after the tilt about the across axis, as one rotation. */
export const turned = (degrees = 0, tilt = 0) => {
  const [y, x] = [degrees, tilt].map((d) => (d * Math.PI) / 360);
  return {
    x: Math.cos(y!) * Math.sin(x!),
    y: Math.sin(y!) * Math.cos(x!),
    z: 0 - Math.sin(y!) * Math.sin(x!), // not -0, when either is 0
    w: Math.cos(y!) * Math.cos(x!),
  };
};

/** The film's voices, British as a new film's are, no two the same while there are some to spare. */
function voicesOf({ id, voices = {}, scenes }: StarterSpec) {
  const objects = scenes.flatMap((s) => s.objects);
  const cast = Object.entries(voices).map(([names, preset]) => {
    for (const name of names.split(', '))
      if (!objects.some((o) => o.name === name))
        throw new Error(`${id}: a voice for ${name}, who isn't in the film.`);
    return { id: names, storyClass: 'Prop' as const, preset };
  });
  return Object.fromEntries(
    [...castVoices(cast)].flatMap(([names, voice]) => names.split(', ').map((n) => [n, voice])),
  );
}

function emptyFilm(spec: StarterSpec, random: () => number): Production {
  return {
    manifest: {
      format: 'storystage',
      formatVersion: FORMAT_VERSION,
      createdWith: { app: 'StoryStage', version: '0.0.0' },
      title: typeset(spec.title),
      origin: 'storystage',
      filmKind: spec.filmKind ?? 'linear',
      runningOrder: [],
      audio: [],
      models: [],
      ...(spec.voices ? { voices: voicesOf(spec) } : {}),
    },
    program: { ...newProgram(random), types: [] },
    scenes: [],
    // Scenes need a logline and synopsis first (10.1).
    storyboard: {
      logline: typeset(spec.logline),
      synopsis: typeset(spec.synopsis),
      arc: spec.arc,
      cards: [],
    },
    script: [],
    frames: [],
  };
}

function edit(p: Production, edits: EditOperation[], what: string): Production {
  const applied = applyProgramEdits(p, edits);
  if ('code' in applied) throw new Error(`${what}: ${applied.code}.`);
  return { ...p, program: applied.program };
}

const typeOf = (p: Production, scene: SceneId): TypeDecl => {
  const index = indexProgram(p.program);
  const method = p.scenes.find((s) => s.id === scene)!.method;
  return index.get(index.get(method)!.parent!)!.node as TypeDecl;
};

/** The starter as a production, ready to save. */
export function buildStarter(spec: StarterSpec): Production {
  for (const scene of spec.scenes) {
    const coded =
      scene.start.length +
        (scene.listeners?.length ?? 0) +
        (scene.variables?.length ?? 0) +
        (scene.procedures?.length ?? 0) >
      0;
    if (coded && spec.code === 'none')
      throw new Error(`${spec.id} has no code, but scene ${scene.name} has some.`);
    if (coded && scene.unstaged?.length)
      throw new Error(`${spec.id}: scene ${scene.name} isn't all staged, so it can't have code.`);
  }
  const random = seeded();
  let p = emptyFilm(spec, random);
  const backdropOf = (b: BackdropSpec): SceneSetup['backdrop'] => ({
    ...(b.ground ? { ground: backstageId(`storystage/Ground/${b.ground}`) } : {}),
    sky: backstageId(`storystage/Sky/${b.template}`),
    lighting: backstageId(`storystage/Lighting/${b.template}`),
    fog: b.fog ?? 0,
  });

  const ids = new Map<string, SceneId>();
  for (const scene of spec.scenes) {
    const added = addScene(p, { heading: typeset(scene.heading), label: 'Add scene' }, random);
    if (!added.ok) throw new Error(`Can't add scene ${scene.name}.`);
    p = added.step.production;
    const id = p.scenes.at(-1)!.id;
    ids.set(scene.name, id);
    const backdrop = backdropOf(scene.backdrop ?? spec.backdrop);
    p = {
      ...p,
      scenes: p.scenes.map((s) => (s.id === id ? { ...s, setup: { ...s.setup, backdrop } } : s)),
    };
    for (const o of scene.objects.filter((x) => !scene.unstaged?.includes(x.name))) {
      const made = addObject(
        p,
        id,
        {
          model: o.model,
          class: o.class,
          name: o.name,
          transform: {
            position: { x: o.at[0], y: o.at[1], z: o.at[2] },
            rotation: turned(o.turn, o.tilt),
            scale: o.scale ? { x: o.scale, y: o.scale, z: o.scale } : ONE,
          },
        },
        `Add ${o.name}`,
        random,
      );
      if (!made.ok) throw new Error(`Can't add ${o.name} to ${scene.name}.`);
      p = made.step.production;
      // addObject renames a clash ("owl2"); a starter names each object once per scene.
      const field = typeOf(p, id).fields.at(-1)!;
      if (field.name !== o.name)
        throw new Error(`${o.name} in ${scene.name} became ${field.name}.`);
      if (o.opacity !== undefined) {
        const opacity = o.opacity;
        p = {
          ...p,
          scenes: p.scenes.map((s) =>
            s.id !== id
              ? s
              : {
                  ...s,
                  setup: {
                    ...s.setup,
                    objects: s.setup.objects.map((x, i, all) =>
                      i === all.length - 1 ? { ...x, opacity } : x,
                    ),
                  },
                },
          ),
        };
      }
    }
    if (scene.markers?.length) {
      const markers = scene.markers.map((m) => ({
        id: m.name,
        transform: {
          position: { x: m.at[0], y: m.at[1], z: m.at[2] },
          rotation: turned(m.turn),
          scale: ONE,
        },
      }));
      const scenes = p.scenes.map((s) =>
        s.id === id ? { ...s, setup: { ...s.setup, markers } } : s,
      );
      p = { ...p, ...withMarkerFields(p.program, scenes) };
      const { setup } = p.scenes.find((s) => s.id === id)!;
      for (const [i, m] of markers.entries())
        if (setup.markers[i]!.id !== m.id)
          throw new Error(`${m.id} in ${scene.name} became ${setup.markers[i]!.id}.`);
    }
  }

  // The storyboard's cards: the cast each scene shows.
  p = {
    ...p,
    storyboard: {
      ...p.storyboard,
      cards: p.storyboard.cards.map((card) => {
        const scene = spec.scenes.find((s) => ids.get(s.name) === card.id)!;
        const cast = [
          ...new Map(scene.objects.map((o) => [JSON.stringify(o.model), o.model])).values(),
        ];
        return { ...card, cast, arcPart: scene.arcPart ?? null };
      }),
    },
  };

  // The characters' own classes, each with every object of its model in every scene, and their
  // procedures, before the scenes' code that calls them.
  const links = new Map<string, NodeId[]>();
  for (const k of spec.classes ?? []) {
    const fields = spec.scenes.flatMap((scene) => {
      const fieldsHere = typeOf(p, ids.get(scene.name)!).fields;
      return scene.objects
        .filter(
          (o) =>
            !scene.unstaged?.includes(o.name) &&
            JSON.stringify(o.model) === JSON.stringify(k.model),
        )
        .map((o) => fieldsHere.find((f) => f.name === o.name)!.id);
    });
    if (!fields.length) throw new Error(`${spec.id}: no object is a ${k.name}.`);
    const made = classFor(
      p.program,
      { name: k.name, storyClass: k.storyClass },
      fields,
      'Starter',
      idMinter(p.program, random),
    );
    if (!made) throw new Error(`${spec.id}: can't make the class for ${k.name}.`);
    p = edit(p, [...made.edits], k.name);
    for (const procedure of k.procedures) {
      const cls = p.program.types.find((t) => t.id === made.type)!;
      const mint = idMinter(p.program, random);
      const c: Context = {
        program: p.program,
        type: cls,
        mint,
        scenes: ids,
        links,
        scope: new Map(),
      };
      const node: MethodDecl = {
        id: mint(),
        kind: 'method',
        name: procedure.name,
        returns: null,
        params: [],
        body: body(c, procedure.body),
      };
      p = edit(
        p,
        [{ kind: 'declare', label: 'Starter', parent: cls.id, index: cls.methods.length, node }],
        `${k.name}.${procedure.name}`,
      );
    }
  }

  // Each scene's variables, code and listeners.
  for (const [index, scene] of spec.scenes.entries()) {
    const id = ids.get(scene.name)!;
    const at = () => typeOf(p, id);
    const context = (program: Program, mint: () => NodeId): Context => ({
      program,
      type: at(),
      mint,
      scenes: ids,
      links,
      scene: { spec: scene, index },
      scope: new Map(),
    });
    for (const v of scene.variables ?? []) {
      const mint = idMinter(p.program, random);
      const type: TypeRef = { kind: 'story', name: v.type };
      const c = context(p.program, mint);
      const node: FieldDecl = {
        id: mint(),
        kind: 'field',
        name: v.name,
        type,
        initial: valueOf(c, v.value, v.type, v.name),
      };
      p = edit(
        p,
        [{ kind: 'declare', label: 'Starter', parent: at().id, index: at().fields.length, node }],
        v.name,
      );
    }
    for (const procedure of scene.procedures ?? []) {
      const c = context(p.program, idMinter(p.program, random));
      const node: MethodDecl = {
        id: c.mint(),
        kind: 'method',
        name: procedure.name,
        returns: null,
        params: [],
        body: body(c, procedure.body),
      };
      const index = at().methods.length;
      p = edit(
        p,
        [{ kind: 'declare', label: 'Starter', parent: at().id, index, node }],
        `${scene.name}.${procedure.name}`,
      );
    }
    if (scene.start.length) {
      const mint = idMinter(p.program, random);
      const c = context(p.program, mint);
      const method = p.scenes.find((s) => s.id === id)!.method;
      p = edit(
        p,
        scene.start.map((code, index) => ({
          kind: 'insert',
          label: 'Starter',
          parent: method,
          slot: 'body',
          index,
          node: code(c),
        })),
        `${scene.name}'s code`,
      );
    }
    for (const l of scene.listeners ?? []) {
      const node = listener(l)(context(p.program, idMinter(p.program, random)));
      p = edit(
        p,
        [
          {
            kind: 'declare',
            label: 'Starter',
            parent: at().id,
            index: at().listeners.length,
            node,
          },
        ],
        l.event,
      );
    }
  }

  // Frames, with their sketches and the blocks that show them; then the script.
  const frames: Frame[] = [];
  for (const scene of spec.scenes) {
    const objects = new Map(scene.objects.map((o) => [o.name, o.model] as const));
    scene.frames.forEach((f, order) => {
      frames.push({
        id: frameId(f.name),
        scene: ids.get(scene.name)!,
        order,
        caption: typeset(f.caption),
        shot: f.shot,
        lengthSeconds: f.seconds,
        sketches: f.sketches.map((k, layer) => {
          const item = objects.get(k.object);
          if (!item) throw new Error(`Frame ${f.name}: no ${k.object} in ${scene.name}.`);
          return {
            id: `${f.name}-${k.object}`,
            item,
            facing: k.facing ?? 'front',
            pose: null,
            x: k.x,
            y: k.y,
            scale: k.scale ?? 1,
            flipped: k.flipped ?? false,
            layer,
          };
        }),
        links: links.get(f.name) ?? [],
      });
    });
  }
  const script: ScriptLine[] = spec.scenes.flatMap((scene, s) =>
    scene.script.map((l, i) => ({
      id: lineId(`l${s + 1}-${i + 1}`),
      scene: ids.get(scene.name)!,
      kind: l.character ? ('dialogue' as const) : ('action' as const),
      character: l.character ? typeset(l.character) : null,
      text: typeset(l.text),
      pinnedFrame: l.frame ? frameId(l.frame) : null,
    })),
  );
  p = { ...p, frames, script };
  for (const scene of spec.scenes)
    for (const line of SOUND_LINES)
      if (scene[line]?.length) p = withSceneCues(p, ids.get(scene.name)!, line, scene[line]);
  for (const { name, backgroundStop } of spec.scenes)
    if (backgroundStop) p = withSceneStop(p, ids.get(name)!, 'background', backgroundStop);

  // An event for the viewer does nothing in a linear film (0097).
  if (!isInteractive(p) && hasInteractiveBlocks(p.program))
    throw new Error(`${spec.id} waits for its viewer, so its filmKind must be interactive.`);
  const problems = checkReferences(p);
  if (problems.length) throw new Error(`${spec.id}: ${JSON.stringify(problems)}`);
  // AI wrote the code of every film made here, so each block says so (spec 01, section 4.7). A
  // scene's own script method is where the learner's code goes too, so it has no mark.
  return { ...p, program: markAll(p.program, new Set(p.scenes.map((s) => s.method))) };
}
