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
  newProgram,
  type EditOperation,
  type Expression,
  type FieldDecl,
  type ListenerDecl,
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
  lineId,
  type Frame,
  type Production,
  type SceneId,
  type ScriptLine,
} from '@storystage/production';
import { toValue, type SceneObjects } from '@storystage/prompter';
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
import { describer } from '@storystage/story-api/editing';

type Item = BackstageId | StandIn;
type Facing = Frame['sketches'][number]['facing'];

/** What a block's code is built in: the scene's type, and what names refer to. */
export interface Context {
  readonly program: Program;
  readonly type: TypeDecl;
  readonly mint: () => NodeId;
  /** The starter's scene names, as the film's scene ids. */
  readonly scenes: ReadonlyMap<string, SceneId>;
  /** Each block that shows a storyboard frame, by the frame's name. */
  readonly links: Map<string, NodeId[]>;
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
}

export interface ListenerSpec {
  readonly event: string;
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

export interface SceneSpec {
  /** A short name for the starter's own references (`goToScene`, frames), not saved. */
  readonly name: string;
  readonly heading: string;
  readonly arcPart?: string | null;
  /** This scene's own backdrop, where it isn't the starter's (as `StarterSpec.backdrop`). */
  readonly backdrop?: BackdropSpec;
  readonly objects: readonly ObjectSpec[];
  readonly variables?: readonly {
    name: string;
    type: 'Number' | 'WholeNumber' | 'Text' | 'Boolean';
    value: Value;
  }[];
  /** "When the scene starts". */
  readonly start: readonly Code[];
  readonly listeners?: readonly ListenerSpec[];
  readonly frames: readonly FrameSpec[];
  readonly script: readonly LineSpec[];
}

export interface StarterSpec {
  /** The file's name and New film's id, such as `owl-and-the-key`. */
  readonly id: string;
  readonly title: string;
  readonly ages: readonly [number, number];
  readonly logline: string;
  readonly synopsis: string;
  readonly arc: Production['storyboard']['arc'];
  /** Seconds into the exported film for New film's picture: a moment that shows the story. */
  readonly pictureAt: number;
  /** Every scene's backdrop, unless a scene has its own. */
  readonly backdrop: BackdropSpec;
  readonly scenes: readonly SceneSpec[];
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
export const greater = pair('compare', 'greater', 'Number');
export const equal = pair('compare', 'equal', 'Number');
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

const body = (c: Context, code: readonly Code[]) => code.map((k) => k(c));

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

function emptyFilm(spec: StarterSpec, random: () => number): Production {
  return {
    manifest: {
      format: 'storystage',
      formatVersion: FORMAT_VERSION,
      createdWith: { app: 'StoryStage', version: '0.0.0' },
      title: typeset(spec.title),
      origin: 'storystage',
      runningOrder: [],
      audio: [],
      models: [],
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
    for (const o of scene.objects) {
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

  // Each scene's variables, code and listeners.
  const links = new Map<string, NodeId[]>();
  for (const scene of spec.scenes) {
    const id = ids.get(scene.name)!;
    const at = () => typeOf(p, id);
    for (const v of scene.variables ?? []) {
      const mint = idMinter(p.program, random);
      const type: TypeRef = { kind: 'story', name: v.type };
      const c: Context = { program: p.program, type: at(), mint, scenes: ids, links };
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
    if (scene.start.length) {
      const mint = idMinter(p.program, random);
      const c: Context = { program: p.program, type: at(), mint, scenes: ids, links };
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
      const event = findEvent(l.event);
      if (!event) throw new Error(`${scene.name}: no event ${l.event}.`);
      const mint = idMinter(p.program, random);
      const c: Context = { program: p.program, type: at(), mint, scenes: ids, links };
      const details: Record<string, Expression> = {};
      for (const [name, value] of Object.entries(l.details ?? {})) {
        const def = DETAILS[name];
        if (!def || !event.details.includes(name))
          throw new Error(`${l.event} has no detail ${name}.`);
        details[name] = valueOf(c, value, def.type, `${l.event} ${name}`);
      }
      const node: ListenerDecl = {
        id: mint(),
        kind: 'listener',
        event: l.event,
        args: Object.fromEntries(
          event.args.map((a) => [a.name, { id: mint(), kind: 'none' } as Expression]),
        ),
        details,
        params: event.gives.map((g) => ({
          id: mint(),
          kind: 'parameter',
          name: g.name,
          type: g.type.endsWith('[]')
            ? { kind: 'array', of: { kind: 'story', name: g.type.slice(0, -2) } }
            : { kind: 'story', name: g.type },
          default: null,
        })),
        body: body(c, l.body),
      };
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

  const problems = checkReferences(p);
  if (problems.length) throw new Error(`${spec.id}: ${JSON.stringify(problems)}`);
  return p;
}
