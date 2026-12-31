/**
 * Opens an evaluation start (`docs/eval/productions/*.json`) as a real production, the way a
 * learner's film would be when the request is made (`docs/eval/README.md`, "Running a request").
 * The JSON form came before the `.storystage` format; this builds the same film with the
 * production's own steps (`addScene`, `addObject`), so the Prompter sees what it would in the
 * studio. Ids come from a fixed seed, so every run starts from the same film.
 */
import {
  idMinter,
  indexProgram,
  newProgram,
  type EditOperation,
  type Expression,
  type FieldDecl,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
  type TypeDecl,
} from '@storystage/ast';
import type { BackstageItem } from '@storystage/backstage';
import {
  FORMAT_VERSION,
  addObject,
  addScene,
  applyProgramEdits,
  frameId,
  lineId,
  withFilmKind,
  withMarkerFields,
  type Frame,
  type PackedModel,
  type Production,
  type SceneId,
} from '@storystage/production';
import { toValue, type Json, type SceneObjects } from '@storystage/prompter';
import { modelFields } from '@storystage/staging';
import {
  backstageId,
  findEntry,
  type BackstageId,
  type SceneSetup,
  type TrackSetup,
  type StandIn,
  type StoryClass,
} from '@storystage/story-api';
import { classFor, describer } from '@storystage/story-api/editing';
import type { EvalProcedure, EvalProduction } from '../eval.ts';

/** The film, the scene the request is made in, and each frame's saved check (11.6). */
export interface OpenedStart {
  readonly production: Production;
  /** `""` for a film with no scenes yet, such as a blank story. */
  readonly scene: SceneId;
  readonly checks: ReadonlyMap<string, Json>;
}

type Item = BackstageId | StandIn;
type StartScene = NonNullable<EvalProduction['scenes']>[number] & {
  readonly cast?: readonly Item[];
  readonly arcPart?: string | null;
};
type StartObject = EvalProduction['objects'][number];

/** A fixed sequence, so node ids are the same on every run (mulberry32). */
export function seeded(seed = 13): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const ONE = { x: 1, y: 1, z: 1 };
const same = (a: Item | string, b: Item | string) => JSON.stringify(a) === JSON.stringify(b);

/**
 * A start's backdrop as the stage's built-in template sets it (packages/stage, backdrops.ts):
 * the template's id, its ground and its fog.
 */
const BACKDROPS: Readonly<
  Record<string, readonly [template: string, ground: string, fog: number]>
> = {
  grass: ['grass', 'grass', 0],
  ice: ['ice', 'ice', 0.15],
  forest: ['northwestForest', 'forestFloor', 0.2],
};

function backdropOf(name: string): SceneSetup['backdrop'] {
  const found = BACKDROPS[name];
  if (!found) throw new Error(`No backdrop called ${name}.`);
  const [template, ground, fog] = found;
  return {
    ground: backstageId(`storystage/Ground/${ground}`),
    sky: backstageId(`storystage/Sky/${template}`),
    lighting: backstageId(`storystage/Lighting/${template}`),
    fog,
  };
}

/** A class-imported model, so a name the class chose reaches the Prompter as the studio's would. */
function imported(id: string, cls: StoryClass, displayName: string): PackedModel {
  const item: BackstageItem = {
    id: id as BackstageId,
    section: 'props',
    class: cls,
    displayName,
    themes: [],
    files: { model: 'model.glb', thumbnail: 'thumbnail.webp' },
    joints: 'prop-only',
    defaultSize: { height: 1 },
    budget: { triangles: 1000, textureMaxPx: 0 },
    licence: 'CC0-1.0',
    credit: 'Evaluation start',
    origin: 'imported',
    sketches: [],
  };
  return { folder: id.toLowerCase().replace(/[^a-z0-9]+/g, '-'), item };
}

function emptyFilm(title: string, random: () => number): Production {
  return {
    manifest: {
      format: 'storystage',
      formatVersion: FORMAT_VERSION,
      createdWith: { app: 'StoryStage', version: '0.0.0' },
      title,
      origin: 'storystage',
      filmKind: 'linear',
      runningOrder: [],
      audio: [],
      models: [],
    },
    program: { ...newProgram(random), types: [] },
    scenes: [],
    storyboard: {
      logline: '',
      synopsis: '',
      arc: { template: 'free', parts: [] },
      cards: [],
    },
    script: [],
    frames: [],
  };
}

/** Splits `a, "b, c", 2` at the commas outside quotes. */
function splitArgs(text: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (ch === ',' && !quoted) {
      out.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/**
 * One line of a start's program, or of a procedure's: `// a comment`, or
 * `object.procedure(arg, …)`, where the object may be `this` and an argument one of `inputs`.
 */
function statementFor(
  line: string,
  type: TypeDecl,
  program: Program,
  mint: () => NodeId,
  inputs: ReadonlyMap<string, NodeId> = new Map(),
): Statement {
  const comment = /^\/\/\s?(.*)$/.exec(line);
  if (comment) return { id: mint(), kind: 'comment', text: comment[1]! };
  const call = /^(\w+)\.(\w+)\((.*)\)$/.exec(line);
  if (!call) throw new Error(`Can't read this start's line: ${line}`);
  const [, target, procedure, rest] = call as unknown as [string, string, string, string];
  const { types } = describer(program);
  const field = type.fields.find((f) => f.name === target);
  const cls = types.classOf(
    target === 'this' ? { kind: 'user', type: type.id } : (field?.type ?? null),
  );
  const entry = cls ? findEntry(cls, procedure) : undefined;
  if (!cls || !entry || entry.kind !== 'procedure')
    throw new Error(`${target}.${procedure} isn't in the Story API.`);
  const scene: SceneObjects = { type, classOf: (f) => types.classOf(f.type) };
  const args: Record<string, Expression> = {};
  splitArgs(rest).forEach((raw, i) => {
    const param = entry.params[i];
    if (!param) throw new Error(`${line}: too many arguments.`);
    const text = /^"(.*)"$/.exec(raw)?.[1] ?? raw;
    // Enum constants are written as Alice wrote them (`LEFT`); the Story API's are lower case.
    const value = /^[A-Z_]+$/.test(text) ? text.toLowerCase() : text;
    const variable = inputs.get(raw);
    if (variable) {
      args[param.name] = { id: mint(), kind: 'variableRef', variable };
      return;
    }
    const converted = toValue(value, param.type, scene, mint);
    if (!converted.ok) throw new Error(`${line}: ${converted.message}`);
    args[param.name] = converted.expression;
  });
  return {
    id: mint(),
    kind: 'call',
    target: field
      ? { id: mint(), kind: 'fieldRef', target: { id: mint(), kind: 'this' }, field: field.id }
      : { id: mint(), kind: 'this' },
    callee: { kind: 'story', name: procedure },
    args,
    details: {},
  };
}

/**
 * Declares a start's procedures (spec 04, section 6.9): the scene's own, or a move of an object's
 * character, whose class every object of that model becomes, as the editors make it (0074).
 */
function withProcedures(
  production: Production,
  scene: SceneId,
  procedures: readonly EvalProcedure[],
  random: () => number,
): Production {
  let p = production;
  for (const { of, name, inputs = [], body } of procedures) {
    const setUp = p.scenes.find((s) => s.id === scene)!;
    let owner = indexProgram(p.program).get(setUp.method)!.parent!;
    if (of !== 'this') {
      const object = setUp.setup.objects.find((o) => o.id === of);
      if (!object || typeof object.model !== 'string')
        throw new Error(`${name}: no model called ${of}.`);
      const made = classFor(
        p.program,
        { name: object.model.split('/').at(-1)!, storyClass: object.class },
        modelFields(p, object.model),
        'Start',
        idMinter(p.program, random),
      );
      if (!made) throw new Error(`${name}: ${of} can't have a class.`);
      owner = made.type;
      const applied = applyProgramEdits(p, [...made.edits]);
      if ('code' in applied) throw new Error(`${name}: no class: ${applied.code}.`);
      p = { ...p, program: applied.program };
    }
    const mint = idMinter(p.program, random);
    const type = indexProgram(p.program).get(owner)!.node as TypeDecl;
    const params = inputs.map((i) => ({
      id: mint(),
      kind: 'parameter' as const,
      name: i.name,
      type: { kind: 'story' as const, name: i.type },
      default: null,
    }));
    const named = new Map(params.map((i) => [i.name, i.id] as const));
    const node: MethodDecl = {
      id: mint(),
      kind: 'method',
      name,
      returns: null,
      params,
      body: body.map((line) => statementFor(line, type, p.program, mint, named)),
    };
    const applied = applyProgramEdits(p, [
      { kind: 'declare', label: 'Start', parent: owner, index: type.methods.length, node },
    ]);
    if ('code' in applied) throw new Error(`${name} can't be declared: ${applied.code}.`);
    p = { ...p, program: applied.program };
  }
  return p;
}

/** The scene a request is made in: the scene of a frame it names, else the first with frames. */
function sceneFor(start: EvalProduction, request: string): string | undefined {
  const named = /\bf\d+-\d+\b/.exec(request)?.[0];
  const frame = start.frames?.find((f) => f.id === named) ?? start.frames?.[0];
  return frame?.scene ?? start.scenes?.[0]?.id;
}

export function openStart(start: EvalProduction, request = ''): OpenedStart {
  const random = seeded();
  let p = emptyFilm(start.title, random);
  if (start.filmKind === 'interactive') p = withFilmKind(p, 'interactive');
  const story = start.storyboard as
    (EvalProduction['storyboard'] & { arc?: Production['storyboard']['arc'] }) | undefined;

  // Scenes need a logline and synopsis first (10.1): give them for the steps, then the start's own.
  const scenes: readonly StartScene[] = (start.scenes as readonly StartScene[] | undefined) ?? [
    { id: 's1', heading: start.title },
  ];
  const ids = new Map<string, SceneId>();
  for (const scene of scenes) {
    const ready = { ...p, storyboard: { ...p.storyboard, logline: 'x', synopsis: 'x' } };
    const added = addScene(ready, { heading: scene.heading, label: 'Add scene' }, random);
    if (!added.ok) throw new Error(`Can't add scene ${scene.id}.`);
    p = { ...added.step.production, storyboard: { ...added.step.production.storyboard } };
    ids.set(scene.id, p.scenes.at(-1)!.id);
  }
  p = {
    ...p,
    storyboard: {
      ...p.storyboard,
      logline: story?.logline ?? '',
      synopsis: story?.synopsis ?? '',
      arc: story?.arc ?? p.storyboard.arc,
      cards: p.storyboard.cards.map((card) => {
        const own = scenes.find((s) => ids.get(s.id) === card.id);
        return { ...card, cast: [...(own?.cast ?? [])], arcPart: own?.arcPart ?? null };
      }),
    },
  };

  const backdrop = backdropOf(start.backdrop);
  p = { ...p, scenes: p.scenes.map((s) => ({ ...s, setup: { ...s.setup, backdrop } })) };

  // Objects go in each scene whose cast has them, or in every scene if no cast names them.
  const named = (
    start as { imported?: readonly { id: string; class: StoryClass; displayName: string }[] }
  ).imported;
  const models: PackedModel[] = (named ?? []).map((m) => imported(m.id, m.class, m.displayName));
  const inCast = (o: StartObject) => scenes.some((s) => s.cast?.some((c) => same(c, o.item)));
  for (const object of start.objects) {
    let model: Item =
      object.says === undefined ? (object.item as BackstageId) : { standIn: object.item };
    if (object.displayName) {
      const packed = imported(
        `class/${object.class}/${object.name}`,
        object.class,
        object.displayName,
      );
      models.push(packed);
      model = packed.item.id;
    }
    for (const scene of scenes) {
      if (inCast(object) && !scene.cast?.some((c) => same(c, object.item))) continue;
      const added = addObject(
        p,
        ids.get(scene.id)!,
        {
          model,
          class: object.class,
          name: object.name,
          transform: { position: object.position, rotation: IDENTITY, scale: ONE },
        },
        `Add ${object.name}`,
        random,
      );
      if (!added.ok) throw new Error(`Can't add ${object.name}.`);
      p = added.step.production;
    }
    const { says } = object;
    if (says !== undefined)
      p = {
        ...p,
        scenes: p.scenes.map((s) => ({
          ...s,
          setup: {
            ...s.setup,
            objects: s.setup.objects.map((o) => (o.id === object.name ? { ...o, text: says } : o)),
          },
        })),
      };
  }
  p = { ...p, manifest: { ...p.manifest, models } };

  // Markers go in every scene, each with its field in the code (spec 04, section 6.12).
  if (start.markers) {
    const markers = start.markers.map(({ name, position, turn_degrees = 0 }) => {
      const half = (turn_degrees * Math.PI) / 360;
      const rotation = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
      return { id: name, transform: { position, rotation, scale: ONE } };
    });
    const marked = p.scenes.map((s) => ({ ...s, setup: { ...s.setup, markers } }));
    p = { ...p, ...withMarkerFields(p.program, marked) };
  }

  // Tracks too (spec 24), as the studio's "Add a track" leaves them.
  for (const { name, looped, points, gauge } of start.tracks ?? []) {
    const track: TrackSetup = {
      id: name,
      points: points.map((position) => ({ position })),
      looped,
      ...(gauge === undefined ? {} : { rails: { gauge } }),
    };
    for (const scene of p.scenes) {
      const owner = indexProgram(p.program).get(scene.method)!.parent!;
      const type = indexProgram(p.program).get(owner)!.node as TypeDecl;
      const id = idMinter(p.program, random)();
      const field = { kind: 'story', name: 'Track' } as const;
      const node: FieldDecl = { id, kind: 'field', name, type: field, initial: null };
      const applied = applyProgramEdits(p, [
        { kind: 'declare', label: 'Start', parent: owner, index: type.fields.length, node },
      ]);
      if ('code' in applied) throw new Error(`${name} can't be declared: ${applied.code}.`);
      const scenes = p.scenes.map((s) =>
        s.id === scene.id
          ? { ...s, setup: { ...s.setup, tracks: [...(s.setup.tracks ?? []), track] } }
          : s,
      );
      p = { ...p, program: applied.program, scenes };
    }
  }

  // The program's lines go in the request's scene's method.
  const current = ids.get(sceneFor(start, request) ?? '') ?? p.scenes[0]?.id ?? ('' as SceneId);
  if (start.procedures?.length) p = withProcedures(p, current, start.procedures, random);
  if (start.program.length > 0) {
    const scene = p.scenes.find((s) => s.id === current)!;
    const index = indexProgram(p.program);
    const type = index.get(index.get(scene.method)!.parent!)!.node as TypeDecl;
    const mint = idMinter(p.program, random);
    const edits: EditOperation[] = start.program.map((line, i) => ({
      kind: 'insert',
      label: 'Start',
      parent: scene.method,
      slot: 'body',
      index: i,
      node: statementFor(line, type, p.program, mint),
    }));
    const applied = applyProgramEdits(p, edits);
    if ('code' in applied) throw new Error(`The start's program can't be built: ${applied.code}.`);
    p = { ...p, program: applied.program };
  }

  // The script and the frames, with the scenes' new ids.
  const frames: Frame[] = (start.frames ?? []).map((f) => {
    const full = f as typeof f & {
      order?: number;
      lengthSeconds?: number;
      sketches?: readonly { id: string; item: Item; facing: string; x: number; y: number }[];
    };
    return {
      id: frameId(f.id),
      scene: ids.get(f.scene)!,
      order: full.order ?? 0,
      caption: f.caption,
      shot: f.shot,
      lengthSeconds: full.lengthSeconds ?? 3,
      sketches: (full.sketches ?? []).map((k) => ({
        id: k.id,
        item: k.item,
        facing: k.facing as Frame['sketches'][number]['facing'],
        pose: null,
        x: k.x,
        y: k.y,
        scale: 1,
        flipped: false,
        layer: 0,
      })),
      links: [],
    };
  });
  const script = (start.script ?? []).map((l) => {
    const full = l as typeof l & { kind?: 'action' | 'dialogue'; character?: string | null };
    return {
      id: lineId(l.id),
      scene: ids.get(l.scene)!,
      kind: full.kind ?? 'action',
      character: full.character ?? null,
      text: l.text,
      pinnedFrame: l.pinnedFrame === null ? null : frameId(l.pinnedFrame),
    };
  });
  p = { ...p, frames, script };

  const saved = (start as { checkResults?: Readonly<Record<string, readonly string[]>> })
    .checkResults;
  const checks = new Map<string, Json>(
    Object.entries(saved ?? {}).map(([frame, flags]) => [frame, { flags: [...flags] }]),
  );
  return { production: p, scene: current, checks };
}
