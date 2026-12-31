/**
 * Running the check (spec 08 sections 9.1, 9.2 and 9.7): each scene is played offscreen on the
 * caller's hidden stage, in fixed steps, deterministic and with the runtime's `trace`, as a
 * rehearsal of that scene (a scene that waits on the viewer goes on after 5 seconds, as the export
 * does). At every step it notes where each character is, and the camera; afterwards it works out
 * each frame's span, takes the state at the frame's end, and compares (`compareFrame`). Then it goes
 * back to each frame's end once, for who's in whom there (`overlapsAt`).
 *
 * The caller makes, prepares and disposes of the hidden stage; the runner never disposes of it.
 * No picture is taken, and nothing is sent anywhere.
 *
 * A scene that uses the film's own variables is played with the values the film brings to it, so
 * the scenes before it are run through first (`filmStarts`).
 */
import { indexProgram, type FilmValues, type NodeId, type Program } from '@storystage/ast';
import {
  FILM_CAP,
  Playback,
  type MeasuredBlock,
  type MeasuredScene,
  type Missing,
  type PlaybackOptions,
  type RuntimeWorker,
} from '@storystage/playback';
import {
  asksViewer,
  VIEWER_WAIT,
  plannedSketches,
  waitsForViewer,
  underside,
  type CheckItem,
  type CheckResult,
  type Frame,
  type FrameId,
  type LineId,
  type Production,
  type SceneId,
} from '@storystage/production';
import type { Stage } from '@storystage/stage';
import {
  CAMERA,
  type Micros,
  type ObjectId,
  type StageEvent,
  type StageQuery,
  type StageQueryResult,
  type StoryClass,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import {
  type NoItemNote,
  compareFrame,
  type NumberedLine,
  type Seen,
  type SilentSound,
  type Spoken,
} from './compare.ts';
import { figureOnPicture } from './geometry.ts';
import { isMove, lastMover, overlapsAt, type Move, type Overlapping } from './overlaps.ts';
import { frameSpans, type FrameSpan } from './spans.ts';
import { basisFor, usesFilmVariables } from './status.ts';

const FPS = 30;
/** Every run of a film plays the same way (WP6.5), as the Screening room's does. */
const SEED = 1;

export interface CheckRun {
  readonly production: Production;
  /** Hidden: the caller's, prepared with the film's models. Not disposed here. */
  readonly stage: Stage;
  readonly startWorker: () => RuntimeWorker;
  /** Backstage's sound shelf (`Backstage.sounds`): a shelf sound isn't noted as missing. */
  readonly shelf?: PlaybackOptions['shelf'];
  /** The learner leaves, or the code changes: the run stops with an `AbortError`. */
  readonly signal?: AbortSignal;
  /**
   * Asked before each step: while something else needs the computer, such as a film playing, a
   * promise that resolves once the check may go on. The results are the same either way.
   */
  readonly giveWay?: () => Promise<void> | undefined;
  /** Frames done of frames to do: "Checking frame 2 of 5…". */
  readonly onProgress?: (done: number, total: number) => void;
  /**
   * Each scene as it played, for its length now (0097; `ownSpans`), so nothing plays it again just
   * for that. Not for a scene that stopped with an error or never finished.
   */
  readonly onPlayed?: (scene: MeasuredScene, blocks: readonly MeasuredBlock[]) => void;
}

/** One step of the run: where each character and the camera were. */
export interface Sample {
  readonly at: Micros;
  readonly camera: Transform;
  readonly lens: number;
  readonly characters: ReadonlyMap<
    string,
    { readonly transform: Transform; readonly showing: boolean }
  >;
}

/**
 * What the scene's run did: `traceScene` gives it, for the study's success tests (spec 14,
 * 6.4), and the frame check compares it with the storyboard.
 */
export interface SceneRun {
  readonly length: Micros;
  /** How long its own blocks took (`MeasuredScene.own`), or `null` if they never finished. */
  readonly own: Micros | null;
  readonly samples: readonly Sample[];
  readonly blocks: readonly MeasuredBlock[];
  /** Every `say` and speak line (not `think`), with who said it and when. */
  readonly said: readonly {
    readonly object: string;
    readonly text: string;
    readonly start: Micros;
  }[];
  /** The speak lines' captions, before they're matched with their blocks. */
  readonly captions: readonly Omit<Spoken, 'node' | 'name'>[];
  readonly error: {
    readonly at: Micros;
    readonly node: NodeId | null;
    readonly words: string;
  } | null;
  readonly missing: readonly Missing[];
  /** The sounds the run played silent, because the film hasn't got them (decision 0076). */
  readonly silent: readonly SilentSound[];
  /** The sounds with no part to play: their block stops them before they start (11.13). */
  readonly empty: readonly SilentSound[];
  /** The list items its blocks wanted that aren't there, unless an answer may be why. */
  readonly noItems: readonly NoItemNote[];
  /**
   * The events `traceScene` was given that never played, because the scene ended before their
   * `at`: so a caller can tell "the code didn't react" from "the click came too late".
   */
  readonly unplayed: readonly StageEvent[];
  readonly heights: ReadonlyMap<string, number>;
  /** Every command that moved something, for the block an overlap is linked to. */
  readonly moves: readonly Move[];
}

/** The stage's answer, if it's of this kind; `null` for an object it doesn't know. */
function ask(stage: Stage, query: StageQuery, kind: StageQueryResult['kind']): unknown {
  try {
    const answer = stage.answer(query);
    return answer.kind === kind ? answer.value : null;
  } catch {
    // An object the stage doesn't know (a stand-in it couldn't make): nothing to say about it.
    return null;
  }
}

/**
 * Plays one scene on the hidden stage, noting everything the comparison needs. `events` are
 * played in as the learner's would be (a click, a key): each goes to the runtime just after the
 * first step at or after its `at`, once the runtime has started and its listeners are there, so
 * it takes effect within about a tenth of a second after `at`, as a click in Rehearse does.
 */
/** Stands aside if asked to, and throws an `AbortError` once the run is stopped. */
async function turn({ giveWay, signal }: Pick<CheckRun, 'giveWay' | 'signal'>): Promise<void> {
  await giveWay?.();
  signal?.throwIfAborted();
}

async function runScene(
  run: CheckRun,
  scene: SceneId,
  events: readonly StageEvent[] = [],
  variables?: FilmValues,
): Promise<SceneRun> {
  const { production, stage, signal } = run;
  const setup = production.scenes.find((s) => s.id === scene)?.setup;
  const objects = (setup?.objects ?? []).map((o) => o.id as string);
  const worker = run.startWorker();
  const playback = new Playback({
    production,
    stage,
    port: worker.port,
    terminate: worker.terminate,
    mode: 'rehearse',
    seed: SEED,
    from: scene,
    trace: true,
    // Nobody's watching, so a scene that waits on the viewer ends as it does in the export (spec
    // 03 rule 11), unless clicks are played in.
    viewerWait: VIEWER_WAIT,
    watched: events.length > 0,
    ...(run.shelf ? { shelf: run.shelf } : {}),
    ...(variables ? { variables } : {}),
  });
  const blocks: MeasuredBlock[] = [];
  const said: { object: string; text: string; start: Micros }[] = [];
  const captions: Omit<Spoken, 'node' | 'name'>[] = [];
  let error: SceneRun['error'] = null;
  let missing: readonly Missing[] = [];
  const silent: SilentSound[] = [];
  const empty: SilentSound[] = [];
  const noItems: NoItemNote[] = [];
  // Nobody answers a question here, so a film variable may hold what no viewer would have said. The
  // runtime sees to the questions of the scene itself.
  const guessed = usesFilmVariables(production, scene) && asksViewer(production);
  const moves: Move[] = [];
  let now: Micros = 0;
  let own: Micros | null = null;
  playback.on((e) => {
    switch (e.kind) {
      case 'own':
        own = e.at;
        break;
      case 'ran':
        for (const b of e.blocks) blocks.push({ scene, node: b.node, at: b.at });
        break;
      case 'commands':
        for (const c of e.commands) {
          if (isMove(c)) moves.push({ kind: c.kind, object: c.object, start: c.start });
          if (c.kind === 'sound' && (c.missing || c.duration === 0))
            (c.missing ? silent : empty).push({
              node: (c.node ?? null) as NodeId | null,
              sound: c.sound,
              start: c.start,
            });
          if (c.kind !== 'say' || c.bubble === 'think') continue;
          said.push({ object: c.object, text: c.text, start: c.start });
          if (c.bubble === 'caption')
            captions.push({
              object: c.object,
              text: c.text,
              line: (c.line ?? null) as LineId | null,
              start: c.start,
            });
        }
        break;
      case 'error':
        error = { at: now, node: e.error.node, words: e.words };
        break;
      case 'missing':
        missing = e.missing;
        break;
      case 'noItem':
        if (!guessed) noItems.push({ node: e.noItem.node, words: e.words, at: e.noItem.at });
        break;
      default:
        break;
    }
  });

  const samples: Sample[] = [];
  const heights = new Map<string, number>();
  const sample = (at: Micros) => {
    const camera = ask(
      stage,
      { kind: 'transform', object: CAMERA, at },
      'transform',
    ) as Transform | null;
    const lens = ask(stage, { kind: 'lens', at }, 'lens') as number | null;
    if (!camera || lens === null) return;
    const characters = new Map<string, { transform: Transform; showing: boolean }>();
    for (const id of objects) {
      const object = id as ObjectId;
      const transform = ask(
        stage,
        { kind: 'transform', object, at },
        'transform',
      ) as Transform | null;
      if (!transform) continue;
      const showing =
        (ask(stage, { kind: 'isVisible', object, at }, 'isVisible') as boolean | null) ?? false;
      characters.set(id, { transform, showing });
      if (!heights.has(id)) {
        const size = ask(stage, { kind: 'size', object, at }, 'size') as Vec3 | null;
        if (size) heights.set(id, size.y);
      }
    }
    samples.push({ at, camera, lens, characters });
  };

  const waiting = [...events].sort((a, b) => a.at - b.at);
  try {
    signal?.throwIfAborted();
    await playback.start();
    sample(0);
    for (let frame = 1; !playback.ended(); frame++) {
      await turn(run);
      now = Math.min(FILM_CAP, Math.round((frame * 1_000_000) / FPS));
      await playback.frame(now);
      // After the step, not before: on the first step the runtime hasn't started its listeners.
      while (waiting.length > 0 && waiting[0]!.at <= now) playback.event(waiting.shift()!);
      sample(now);
      if (now >= FILM_CAP) break;
    }
  } finally {
    playback.dispose();
  }
  return {
    length: now,
    own,
    samples,
    blocks,
    said,
    captions,
    error,
    missing,
    silent,
    empty,
    noItems,
    heights,
    moves,
    unplayed: waiting,
  };
}

/**
 * What the film's own variables hold as each of `scenes` that uses them first begins, in the film the
 * export makes: it's run through on the hidden stage until all of them have. A scene the film never
 * gets to isn't here, so it's checked with the start values.
 */
async function filmStarts(
  run: CheckRun,
  scenes: readonly SceneId[],
): Promise<ReadonlyMap<SceneId, FilmValues>> {
  const { production, stage, signal, shelf } = run;
  const starts = new Map<SceneId, FilmValues>();
  const wanted = scenes.filter((s) => usesFilmVariables(production, s));
  if (wanted.length === 0) return starts;
  const worker = run.startWorker();
  const playback = new Playback({
    production,
    stage,
    port: worker.port,
    terminate: worker.terminate,
    mode: 'production',
    seed: SEED,
    viewerWait: VIEWER_WAIT,
    ...(shelf ? { shelf } : {}),
  });
  playback.on((e) => {
    if (e.kind === 'scene' && !starts.has(e.scene)) starts.set(e.scene, e.variables);
  });
  try {
    signal?.throwIfAborted();
    await playback.start();
    for (let frame = 1; !playback.ended() && wanted.some((s) => !starts.has(s)); frame++) {
      await turn(run);
      const now = Math.round((frame * 1_000_000) / FPS);
      if (now >= FILM_CAP) break;
      await playback.frame(now);
    }
  } finally {
    playback.dispose();
  }
  return starts;
}

const apart = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The sample at or just before `t`. */
function sampleAt(samples: readonly Sample[], t: Micros): Sample | null {
  let found: Sample | null = null;
  for (const s of samples) {
    if (s.at > t) break;
    found = s;
  }
  return found;
}

/** The classes of people and animals; anything else in a set-up is a thing (`Seen.thing`). */
const ALIVE: readonly StoryClass[] = ['Biped', 'Quadruped', 'Flyer', 'Swimmer', 'Slitherer'];
/** Moved less than this, in metres, an object stayed where it was. */
const STILL = 0.05;

/** A character's name for the learner: its object id, with dashes as spaces, first letter up. */
const nameOf = (id: string) => {
  const words = id.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The program's `speakLine` blocks, found once for each program. */
const speakBlocks = new WeakMap<Program, ReadonlySet<NodeId>>();
function speakLinesOf(program: Program): ReadonlySet<NodeId> {
  let found = speakBlocks.get(program);
  if (!found) {
    const ids = new Set<NodeId>();
    for (const [id, { node }] of indexProgram(program))
      if (node.kind === 'call' && node.callee.kind === 'story' && node.callee.name === 'speakLine')
        ids.add(id);
    speakBlocks.set(program, (found = ids));
  }
  return found;
}

/**
 * Each caption with the `speakLine` block that spoke it: the block whose run started at the
 * caption's start, taken in order, so a block run twice is matched twice.
 */
function withBlocks(production: Production, done: SceneRun): Spoken[] {
  const speakers = speakLinesOf(production.program);
  const runs = done.blocks.filter((b) => speakers.has(b.node));
  const used = new Set<number>();
  return done.captions.map((c) => {
    const at = runs.findIndex((b, i) => !used.has(i) && b.at === c.start);
    if (at >= 0) used.add(at);
    return { ...c, node: at >= 0 ? runs[at]!.node : null, name: nameOf(c.object) };
  });
}

/** Every script line of the film by id, numbered as "2.3": its scene's place, then its own. */
export function numberedLines(production: Production): ReadonlyMap<LineId, NumberedLine> {
  const lines = new Map<LineId, NumberedLine>();
  production.manifest.runningOrder.forEach((r, s) => {
    production.script
      .filter((l) => l.scene === r.scene)
      .forEach((l, i) => lines.set(l.id, { number: `${s + 1}.${i + 1}`, text: l.text }));
  });
  return lines;
}

/**
 * The frame something happened in, such as the error that stopped the run: the one it was within,
 * or else the last that had any time before it; the first frame when none had. `null` with no
 * frames.
 */
function frameAt(
  frames: readonly Frame[],
  spans: ReadonlyMap<FrameId, FrameSpan>,
  at: Micros,
): FrameId | null {
  if (frames.length === 0) return null;
  const span = (f: Frame) => spans.get(f.id)!;
  const within = frames.find((f) => span(f).start <= at && at < span(f).end);
  const before = [...frames]
    .reverse()
    .find((f) => span(f).end > span(f).start && span(f).end <= at);
  return (within ?? before ?? frames[0]!).id;
}

const nextTurn = () => new Promise<void>((done) => setTimeout(done));

/** Compares every frame of one scene with what its run did, on the stage it was just played on. */
async function judge(
  run: CheckRun,
  scene: SceneId,
  done: SceneRun,
): Promise<Map<FrameId, CheckResult>> {
  const { production } = run;
  const sceneNumber = production.manifest.runningOrder.findIndex((r) => r.scene === scene) + 1;
  const frames = production.frames
    .filter((f) => f.scene === scene)
    .sort((a, b) => a.order - b.order);
  const measured: MeasuredScene = {
    scene,
    transition: null,
    start: 0,
    length: done.length,
    own: Math.min(done.own ?? done.length, done.length),
    waits: waitsForViewer(production.program, production, scene),
  };
  if (done.own !== null && !done.error) run.onPlayed?.(measured, done.blocks);
  const spans = frameSpans(measured, frames, done.blocks);
  const setup = production.scenes.find((s) => s.id === scene)?.setup;
  const card = production.storyboard.cards.find((c) => c.id === scene);
  const script = production.script.filter((l) => l.scene === scene);
  const numberOf = (f: Frame) => `${sceneNumber}.${f.order + 1}`;
  const spoken = withBlocks(production, done);
  const lines = numberedLines(production);
  const results = new Map<FrameId, CheckResult>();
  const stopped = done.error && frameAt(frames, spans, done.error.at);
  const fitted = new Set<string>();

  for (const frame of frames) {
    const span: FrameSpan = spans.get(frame.id)!;
    // The state just before the frame ends: the last moment that's still this frame's.
    const end = sampleAt(done.samples, Math.max(span.start, span.end - 1));
    const during = done.samples.filter((s) => s.at >= span.start && s.at < span.end);
    let items: CheckItem[];
    if (!end) {
      items = [];
    } else {
      const characters: Seen[] = (setup?.objects ?? []).flatMap((o) => {
        const at = end.characters.get(o.id);
        if (!at) return [];
        const height = done.heights.get(o.id) ?? 1;
        const seenDuring = during.some((s) => {
          const c = s.characters.get(o.id);
          return (
            !!c &&
            c.showing &&
            figureOnPicture(s.camera, s.lens, c.transform.position, height).onScreen
          );
        });
        const from = during.find((s) => s.characters.has(o.id))?.characters.get(o.id)?.transform;
        const still = during.every((s) => {
          const now = s.characters.get(o.id)?.transform;
          return !from || !now || apart(from.position, now.position) < STILL;
        });
        return [
          {
            object: o.id,
            name: nameOf(o.id),
            model: o.model,
            // The check measures from the ground up, and a ball's origin is its centre.
            transform: { ...at.transform, position: underside(o.model, at.transform) },
            height,
            showing: at.showing,
            seenDuring,
            still,
            thing: !ALIVE.includes(o.class),
            light: o.class === 'Light',
          },
        ];
      });
      const overlapping: Overlapping[] = [];
      // A frame with no time of its own ends where another does, which says it.
      if (span.end > span.start) {
        const pairs = await overlapsAt({
          stage: run.stage,
          at: end.at,
          camera: end.camera,
          lens: end.lens,
          characters: characters.filter((c) => c.showing && !c.thing).map((c) => c.object),
          pause: async () => {
            await nextTurn();
            await turn(run);
          },
          fitted,
        });
        run.signal?.throwIfAborted();
        for (const [a, b] of pairs) {
          const node = lastMover(production, done.blocks, done.moves, [a, b], end.at);
          overlapping.push({ a, b, node });
        }
      }
      const planned = plannedSketches(production, frame);
      items = compareFrame({
        frame: { ...frame, sketches: planned },
        importDrew: planned.length < frame.sketches.length,
        sceneNumber,
        frameNumber: numberOf(frame),
        span,
        camera: end.camera,
        lens: end.lens,
        characters,
        script,
        said: done.said,
        spoken,
        lines,
        otherFrames: frames
          .filter((f) => f.id !== frame.id)
          .map((f) => ({ frameNumber: numberOf(f), span: spans.get(f.id)! })),
        error: done.error,
        ...(stopped ? { stoppedHere: stopped === frame.id } : {}),
        missing: done.missing,
        silent: done.silent,
        empty: done.empty,
        noItems: done.noItems.filter((n) => frameAt(frames, spans, n.at) === frame.id),
        overlapping,
        cast: card?.cast ?? [],
      });
    }
    results.set(frame.id, { basis: basisFor(production, frame, items), items });
  }
  return results;
}

/**
 * Plays one scene on the hidden stage and gives what it did, without comparing anything: for the
 * study's Check my step (spec 14, 6.4), which tests a task's end state against the run. `events`
 * are played in at their times, so a task can click on a character.
 */
export function traceScene(
  run: CheckRun & {
    readonly scene: SceneId;
    readonly events?: readonly StageEvent[];
    /** What the film's own variables hold as it begins. Unset, their start values. */
    readonly variables?: FilmValues;
  },
): Promise<SceneRun> {
  return runScene(run, run.scene, run.events, run.variables);
}

/**
 * Checks every frame of one scene: plays it on the hidden stage and compares. The results are
 * ready for the production session's `annotate` (S4): no undo step.
 */
export async function checkScene(
  run: CheckRun & { readonly scene: SceneId },
): Promise<Map<FrameId, CheckResult>> {
  const frames = run.production.frames.filter((f) => f.scene === run.scene).length;
  run.onProgress?.(0, frames);
  const starts = await filmStarts(run, [run.scene]);
  const done = await runScene(run, run.scene, [], starts.get(run.scene));
  const results = await judge(run, run.scene, done);
  run.onProgress?.(frames, frames);
  return results;
}

/** Checks one frame: plays its scene, and gives that frame's result. */
export async function checkFrame(
  run: CheckRun & { readonly frame: FrameId },
): Promise<CheckResult> {
  const frame = run.production.frames.find((f) => f.id === run.frame);
  if (!frame) throw new Error(`No frame ${run.frame}.`);
  const results = await checkScene({ ...run, scene: frame.scene });
  return results.get(frame.id)!;
}

/** Checks the whole film, scene after scene in running order, on the one hidden stage. */
export async function checkFilm(run: CheckRun): Promise<Map<FrameId, CheckResult>> {
  const { production } = run;
  const order = production.manifest.runningOrder.map((r) => r.scene);
  const total = production.frames.filter((f) => order.includes(f.scene)).length;
  const all = new Map<FrameId, CheckResult>();
  let done = 0;
  run.onProgress?.(0, total);
  const starts = await filmStarts(run, order);
  for (const scene of order) {
    const played = await runScene(run, scene, [], starts.get(scene));
    const results = await judge(run, scene, played);
    for (const [id, result] of results) all.set(id, result);
    done += results.size;
    run.onProgress?.(done, total);
  }
  return all;
}

/**
 * The result to hand `annotate`: the previous one, unchanged, when nothing in it changed, so the
 * frame card isn't drawn again for nothing (S4 and S5).
 */
export function sameOrNew(previous: Frame['check'], next: CheckResult): CheckResult {
  if (
    previous &&
    previous.basis === next.basis &&
    JSON.stringify(previous.items) === JSON.stringify(next.items)
  )
    return { basis: previous.basis, items: previous.items };
  return next;
}
