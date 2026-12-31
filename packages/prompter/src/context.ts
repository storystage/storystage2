/**
 * What the Prompter reads about the open production (`docs/spec/04-prompter.md` sections 2.1 to
 * 2.3 and 2.6, WP13.3): the production and the storyboard, each as data for its own tag. Both
 * keep to their token budgets, trimming the way section 2.6 says, and neither holds a picture.
 */
import {
  STATEMENT_KINDS,
  indexProgram,
  programText,
  type NodeId,
  type Program,
} from '@storystage/ast';
import {
  isInteractive,
  ownStory,
  plannedSketches,
  straightLength,
  type Frame,
  type PlacedSketch,
  type Production,
  type SceneId,
  type ScriptLine,
} from '@storystage/production';
import type { SceneObjectSetup, SceneSetup, TrackSetup, Transform } from '@storystage/story-api';
import type { Json, JsonObject } from './transport.ts';
import { darkLights } from './lights.ts';
import { pictureSide } from './picture.ts';

/** Section 2.1. Tokens are estimated at three characters each, which overcounts on purpose. */
export const PROGRAM_TOKEN_BUDGET = 20_000;
export const STORYBOARD_TOKEN_BUDGET = 8_000;
export const estimateTokens = (text: string) => Math.ceil(text.length / 3);

const round = (n: number) => Math.round(n * 100) / 100 + 0;

// ---- The program as text, with ids --------------------------------------------------------------

const MARKED: ReadonlySet<string> = new Set([
  'type',
  'field',
  'method',
  'listener',
  ...STATEMENT_KINDS,
]);

/**
 * The program as text (section 2.2), each line that starts a declaration or statement ending
 * with `  # [id]`. Methods not in `full` keep their first line, and their body becomes one line;
 * with `full` left out, every method is shown whole.
 */
export function programWithIds(program: Program, full?: ReadonlySet<NodeId>): string {
  const view = programText(program);
  const index = indexProgram(program);
  const lines = view.text.split('\n');
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  const lineOf = (offset: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };

  const ids: (NodeId | null)[] = lines.map(() => null);
  const hidden = new Map<number, number>();
  // Outermost first, so an inner node starting on the same line wins.
  for (const span of view.spans) {
    const node = index.get(span.node)?.node;
    if (!node || !MARKED.has(node.kind)) continue;
    const first = lineOf(span.start);
    ids[first] = span.node;
    if (node.kind === 'method' && full && !full.has(span.node)) {
      const last = lineOf(Math.max(span.start, span.end - 1));
      if (last > first) hidden.set(first + 1, last);
    }
  }

  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const end = hidden.get(i);
    if (end !== undefined) {
      const indent = /^\s*/.exec(lines[i]!)![0];
      const n = end - i + 1;
      out.push(`${indent}... ${n} ${n === 1 ? 'line' : 'lines'} not shown`);
      i = end;
      continue;
    }
    const id = ids[i];
    out.push(id && lines[i]!.trim() !== '' ? `${lines[i]}  # [${id}]` : lines[i]!);
  }
  return out.join('\n');
}

// ---- The production -------------------------------------------------------------------------

const isIdentity = (t: Transform['rotation']) => t.x === 0 && t.y === 0 && t.z === 0 && t.w === 1;
const isOne = (s: Transform['scale']) => s.x === 1 && s.y === 1 && s.z === 1;

function placement(t: Transform): JsonObject {
  return {
    position: [round(t.position.x), round(t.position.y), round(t.position.z)],
    ...(isIdentity(t.rotation)
      ? {}
      : {
          rotation: [
            round(t.rotation.x),
            round(t.rotation.y),
            round(t.rotation.z),
            round(t.rotation.w),
          ],
        }),
    ...(isOne(t.scale) ? {} : { scale: [round(t.scale.x), round(t.scale.y), round(t.scale.z)] }),
  };
}

/**
 * The parts of `from` named in `parts`, and nothing else it holds. The rule (spec 04, section 2.6):
 * nothing new in a film goes to Claude until it's named in this file.
 */
function only<T extends object>(from: T, parts: readonly (keyof T & string)[]): JsonObject {
  return Object.fromEntries(
    parts.flatMap((part) => (from[part] === undefined ? [] : [[part, from[part] as Json]])),
  );
}

/**
 * A model as it's sent: its Backstage id, or what a stand-in is called, its shape and its size. So
 * nothing the film's file keeps of a billboard's pictures can go along: not a picture, nor its file's
 * name, nor the name a learner gave it (the owner, 30 Dec 2026). Any of them can be a child's name.
 */
function modelSent(model: SceneObjectSetup['model']): Json {
  if (typeof model === 'string') return model;
  const { standIn, shape, size } = model;
  return {
    standIn,
    ...(shape !== undefined ? { shape } : {}),
    ...(size !== undefined
      ? { size: { x: round(size.x), y: round(size.y), z: round(size.z) } }
      : {}),
  };
}

/** The most characters of a 3D text's words that are sent: a scene can have many, of 1,000 each. */
const WORDS_SENT = 200;

/** Words as they're sent, whole or cut with "…". Counted by character, so an emoji isn't halved. */
function cutWords(words: string): string {
  const all = [...words];
  return all.length <= WORDS_SENT ? words : `${all.slice(0, WORDS_SENT).join('')}…`;
}

/**
 * Which sides of a billboard have a picture, or that a shape from an Alice world has one, and nothing
 * else about it: not even its id, which is made from its bytes (the owner, 30 Dec 2026). Anything
 * more needs asking D first.
 */
function picturesOn({ class: cls, frontPicture, backPicture }: SceneObjectSetup): JsonObject {
  // A ball has no front.
  if (cls !== 'Billboard')
    return frontPicture === undefined && backPicture === undefined ? {} : { picture: true };
  const sides = [
    ...(frontPicture === undefined ? [] : ['front']),
    ...(backPicture === undefined ? [] : ['back']),
  ];
  return sides.length > 0 ? { pictures: sides } : {};
}

function object(
  o: SceneObjectSetup,
  camera: SceneSetup['camera'],
  dark: ReadonlySet<string>,
): JsonObject {
  return {
    id: o.id,
    model: modelSent(o.model),
    class: o.class,
    // What a 3D text says as the scene starts. Empty, it shows nothing.
    ...(o.text !== undefined ? { text: cutWords(o.text) } : {}),
    ...placement(o.transform),
    side: pictureSide(camera, o.transform.position),
    ...(o.opacity !== undefined && o.opacity !== 1 ? { opacity: round(o.opacity) } : {}),
    ...only(o, ['paint', 'backPaint']),
    ...picturesOn(o),
    ...(o.vehicle ? { vehicle: o.vehicle } : {}),
    // A light's own values, where its set-up changes its item's; and whether it gives any light.
    ...(o.light && Object.keys(o.light).length > 0
      ? { light: only(o.light, ['colour', 'brightness', 'reach', 'coneDegrees']) }
      : {}),
    ...(dark.has(String(o.id)) ? { shines: false } : {}),
  };
}

/**
 * A track (spec 24): its name, its two ends and how long it is, to choose a speed and laps by.
 * Not its points, as a scene can have hundreds of them.
 */
function track(t: TrackSetup): JsonObject {
  const at = (i: number) => {
    const p = t.points.at(i)?.position;
    return p ? [round(p.x), round(p.y), round(p.z)] : null;
  };
  return {
    id: t.id,
    start: at(0),
    ...(t.looped ? { looped: true } : { end: at(-1) }),
    metres: round(straightLength(t)),
    ...(t.rails ? { rails: true } : {}),
  };
}

function setupData(setup: SceneSetup): JsonObject {
  const { camera } = setup;
  const dark = darkLights(setup.objects);
  return {
    backdrop: only(setup.backdrop, ['ground', 'sky', 'lighting', 'fog']),
    objects: setup.objects.map((o) => object(o, camera, dark)),
    camera: {
      ...placement(camera.transform),
      ...(camera.fieldOfViewDegrees !== undefined
        ? { fieldOfView: round(camera.fieldOfViewDegrees) }
        : {}),
    },
    markers: setup.markers.map((m) => ({ id: m.id, ...placement(m.transform) })),
    ...(setup.tracks?.length ? { tracks: setup.tracks.map(track) } : {}),
  };
}

export interface ContextPlace {
  /** The scene the learner is in. */
  readonly scene: SceneId;
  /** The method open in the editor, if any. */
  readonly open?: NodeId | null;
}

/**
 * The words beside each of the film's and this scene's variables that the viewer sees (spec 22,
 * section 2.1). Never a value anybody's play gave one: those aren't in the production.
 */
function shownToViewer(p: Production, scene: Production['scenes'][number] | undefined): JsonObject {
  const type = p.program.types.find((t) => t.methods.some((m) => m.id === scene?.method));
  const shown = [...(p.program.variables ?? []), ...(type?.fields ?? [])].flatMap((f) =>
    f.shown === undefined ? [] : [[f.name, f.shown] as const],
  );
  return shown.length > 0 ? { shownToViewer: Object.fromEntries(shown) } : {};
}

/** `<production_data>` (section 2.6). */
export function productionData(p: Production, { scene, open = null }: ContextPlace): JsonObject {
  const current = p.scenes.find((s) => s.id === scene);
  const whole = programWithIds(p.program);
  const program =
    estimateTokens(whole) <= PROGRAM_TOKEN_BUDGET
      ? whole
      : programWithIds(
          p.program,
          new Set([open, current?.method].filter((id): id is NodeId => id != null)),
        );
  const methods = new Map(p.scenes.map((s) => [s.id, s.method]));
  return {
    // Linear or interactive (decision 0097): a linear film offers no click or key event.
    filmKind: isInteractive(p) ? 'interactive' : 'linear',
    scene,
    scenes: p.manifest.runningOrder.map(({ scene: id }) => ({
      id,
      method: methods.get(id) ?? null,
    })),
    setup: current ? setupData(current.setup) : null,
    imported: p.manifest.models.map(({ item }) => ({
      id: item.id,
      name: item.displayName,
      section: item.section,
      class: item.class,
      ...(item.description ? { description: item.description } : {}),
      ...(Array.isArray(item.joints) ? { joints: item.joints } : {}),
    })),
    program,
    // What the viewer sees beside each variable shown to them: the program's text leaves it out.
    ...shownToViewer(p, current),
    ...(open ? { open } : {}),
  };
}

// ---- The storyboard -------------------------------------------------------------------------

function line(l: ScriptLine): JsonObject {
  return {
    id: l.id,
    scene: l.scene,
    kind: l.kind,
    ...(l.kind === 'dialogue' && l.character !== null ? { character: l.character } : {}),
    text: l.text,
    ...(l.pinnedFrame ? { frame: l.pinnedFrame } : {}),
  };
}

function sketch(s: PlacedSketch): JsonObject {
  return {
    id: s.id,
    item: modelSent(s.item),
    facing: s.facing,
    x: round(s.x),
    y: round(s.y),
    ...(s.pose !== null ? { pose: s.pose } : {}),
    ...(s.scale !== 1 ? { scale: round(s.scale) } : {}),
    ...(s.flipped ? { flipped: true } : {}),
    ...(s.layer !== 0 ? { layer: s.layer } : {}),
  };
}

/**
 * A frame's sketches. An Alice import's own rows of models are left out until the learner changes
 * one, as they aren't a plan (#1635). They're counted, as the learner can see them: without that,
 * Claude would call a full frame blank.
 */
function sketches(p: Production, f: Frame): JsonObject {
  const planned = plannedSketches(p, f);
  const left = f.sketches.length - planned.length;
  return { sketches: planned.map(sketch), ...(left > 0 ? { drawnByImport: left } : {}) };
}

function frame(p: Production, f: Frame, number: string | null, withSketches: boolean): JsonObject {
  return {
    id: f.id,
    ...(number !== null ? { number } : {}),
    scene: f.scene,
    order: f.order,
    caption: f.caption,
    shot: f.shot,
    seconds: round(f.lengthSeconds),
    links: [...f.links],
    ...(withSketches ? sketches(p, f) : {}),
  };
}

function storyboard(p: Production, keep: (scene: SceneId) => boolean): JsonObject {
  const position = new Map(p.manifest.runningOrder.map((r, i) => [r.scene, i]));
  const frames = [...p.frames].sort(
    (a, b) =>
      (position.get(a.scene) ?? Infinity) - (position.get(b.scene) ?? Infinity) ||
      a.order - b.order,
  );
  // The number the studio shows on a frame's card: "2.3" is the second scene's third frame.
  const inScene = new Map<SceneId, number>();
  const numbers = new Map<Frame, string>();
  for (const f of frames) {
    const n = (inScene.get(f.scene) ?? 0) + 1;
    inScene.set(f.scene, n);
    const scene = position.get(f.scene);
    if (scene !== undefined) numbers.set(f, `${scene + 1}.${n}`);
  }
  const numberOf = (f: Frame) => numbers.get(f) ?? null;
  const { arc, cards } = p.storyboard;
  return {
    // Empty while they're still what an Alice import put there: nobody's story yet (#1609).
    ...ownStory(p.storyboard),
    arc: {
      template:
        typeof arc.template === 'string' ? arc.template : only(arc.template, ['curriculum']),
      parts: [...arc.parts],
    },
    cards: cards.map((c) => ({
      // Not its retake notes: learners write those to each other, about a performance (S1, 30 Dec).
      ...only(c, ['id', 'heading', 'arcPart']),
      cast: c.cast.map(modelSent),
    })),
    script: p.script.filter((l) => keep(l.scene)).map(line),
    frames: frames.map((f) => frame(p, f, numberOf(f), keep(f.scene))),
  };
}

/** `<storyboard_data>` (section 2.6). Each frame carries the number its card shows, "2.3". */
export function storyboardData(p: Production, { scene }: ContextPlace): JsonObject {
  const whole = storyboard(p, () => true);
  return estimateTokens(JSON.stringify(whole)) <= STORYBOARD_TOKEN_BUDGET
    ? whole
    : storyboard(p, (s) => s === scene);
}
