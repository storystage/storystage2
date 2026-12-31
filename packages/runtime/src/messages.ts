/**
 * WP0.8 contract: the messages between the runtime worker and the main thread.
 *
 * Owner: S2. A change here is a `contract` pull request, reviewed before the code that uses it.
 * The protocol follows spike 1.4 (`docs/spikes/REPORT.md`):
 * 1. The worker posts `ready` as soon as it has loaded; the main thread starts the clock only then.
 * 2. In live mode the worker runs ahead of the clock by `lookahead` and posts stage commands
 *    before they are due; the main thread's bridge hands them to `Stage.schedule` and calls
 *    `Stage.seek(now)` every frame. In fixed-step mode the main thread asks the worker to
 *    `advance` to each frame's time, so export and tests never depend on the wall clock.
 * 3. A Story API function that reads the scene ("distance to") sends `ask`; the worker waits
 *    for the matching `answer` before going on. The main thread answers with `Stage.answer`.
 * 4. Messages are plain data (structured-clone safe), so the same contract works in tests
 *    without a worker (`inMemoryPorts`).
 */
import type { FilmValue, NodeId, Program } from '@storystage/ast';
import type {
  Micros,
  SceneSetup,
  StageCommand,
  StageErrorCode,
  StageEvent,
  StageQuery,
  StageQueryResult,
  Watch,
} from '@storystage/story-api';
import type { ChanceSeed } from './chance.ts';
import type { Answer, Question } from './questions.ts';

/** Bumped on any change that an older main thread or worker couldn't read. */
export const RUNTIME_PROTOCOL = 10;

export type RunMode =
  /**
   * Paced by the wall clock. `t0` is when scene time 0 is, in milliseconds on the shared clock
   * (`performance.timeOrigin + performance.now()`, which the worker and the page agree on).
   */
  | {
      readonly kind: 'live';
      readonly t0: number;
      readonly lookahead: Micros;
      readonly speed: number;
    }
  /**
   * Not paced: the main thread calls `advance` for each frame (export, tests, the self-test).
   * With `trace`, the worker also says when each block starts (`ran`), for measuring.
   */
  | { readonly kind: 'fixed'; readonly trace?: boolean };

/** Main thread to worker. */
export type ToRuntime =
  | {
      readonly type: 'load';
      readonly protocol: typeof RUNTIME_PROTOCOL;
      readonly program: Program;
      readonly scene: SceneSetup;
      /** The method that "when the scene starts" runs (a scene's script method, WP8.2). */
      readonly entry: NodeId;
      /** Seed for the program's random numbers, so deterministic runs repeat (WP6.5). */
      readonly seed: number;
      /** Blocks the learner has switched off (WP6.4). */
      readonly disabled: readonly NodeId[];
      /** The production's scene ids, which `goToScene` and `crossfade` may name (WP8.3). */
      readonly scenes: readonly string[];
      /**
       * Each sound the film can play, by the name a `playAudio` block gives it, with the length
       * of the part it uses, in seconds (decision 0076): the blocks' `StoryContext.sounds`. A
       * sound not in it plays as missing. Protocol 3.
       */
      readonly sounds?: Readonly<Record<string, number>>;
      /**
       * What the film's own variables hold as this scene begins, by their ids (spec 18, section
       * 3.1): what the scene before left them with. One not in it has its start value. Protocol 5.
       */
      readonly variables?: Readonly<Record<string, FilmValue>>;
      /**
       * For chance on no object (spec 18, section 3.3): the run's own seed, the same in every scene,
       * and which time the film has come to this one. Without it, `seed` on a first visit. Protocol 7.
       */
      readonly chance?: ChanceSeed;
    }
  | { readonly type: 'start'; readonly mode: RunMode }
  /** Fixed-step mode: run everything due up to and including `until`, then send `commands`. */
  | { readonly type: 'advance'; readonly until: Micros }
  | { readonly type: 'pause' }
  /** Carry on from where it paused; `t0` re-anchors scene time to the wall clock. */
  | { readonly type: 'resume'; readonly t0: number }
  | { readonly type: 'speed'; readonly speed: number; readonly t0: number }
  | { readonly type: 'stop' }
  | { readonly type: 'event'; readonly event: StageEvent }
  /**
   * What the viewer was already holding down as the scene began, sent at `loaded`: the next of each
   * is a repeat, not a new press. Protocol 9.
   */
  | {
      readonly type: 'held';
      readonly keys: readonly string[];
      readonly buttons: readonly (1 | 2)[];
    }
  | {
      readonly type: 'answer';
      readonly id: number;
      readonly result: StageQueryResult | { readonly kind: 'error'; readonly code: StageErrorCode };
    }
  /**
   * Whether somebody can answer the program's questions from now on, whatever is loaded: until this
   * says so, nobody can, and each gets its empty answer. With `from`, nobody can until that block
   * starts, which is how Rehearse to here stops at a question and passes the ones before it.
   */
  | { readonly type: 'viewer'; readonly there: boolean; readonly from?: NodeId }
  /** The viewer's answer to the `question` with the same `id`. One that doesn't fit is ignored. */
  | { readonly type: 'reply'; readonly id: number; readonly value: Answer };

/** Worker to main thread. */
export type FromRuntime =
  /** The worker has loaded and speaks this protocol. Sent once, before anything else. */
  | { readonly type: 'ready'; readonly protocol: typeof RUNTIME_PROTOCOL }
  /** `load` was accepted and checked. */
  | { readonly type: 'loaded' }
  /**
   * Stage commands, in `seq` order. `until` is how far the worker has run: every command
   * starting at or before `until` has been sent. `sentAt` is on the shared clock (milliseconds).
   * An advance can send several: those made before an `ask` come before it, so the stage's answer
   * knows of them, with `until` just before the moment asked about.
   */
  | {
      readonly type: 'commands';
      readonly commands: readonly StageCommand[];
      readonly until: Micros;
      readonly sentAt: number;
    }
  /** A function needs the scene; the worker waits for `answer` with the same `id`. */
  | { readonly type: 'ask'; readonly id: number; readonly query: StageQuery }
  /**
   * The program asks the viewer something at scene time `at`, and nothing more runs until `reply`,
   * so don't send `advance`: everything before that moment has been sent. The page plays up to it,
   * and holds the scene's clock there until there's an answer (spec 18, section 3.2).
   */
  | {
      readonly type: 'question';
      readonly id: number;
      readonly question: Question;
      readonly node: NodeId;
      readonly at: Micros;
    }
  /** The blocks running now, for highlighting during Rehearse (WP7.9). Sent when it changes. */
  | { readonly type: 'highlight'; readonly running: readonly NodeId[]; readonly at: Micros }
  /**
   * With `trace` (fixed mode): each block that started since the last message, at the scene time
   * it started, in order. Sent before the `commands` of the same advance. A block that starts
   * and ends between frames is here, as it isn't in `highlight`.
   */
  | {
      readonly type: 'ran';
      readonly blocks: readonly { readonly node: NodeId; readonly at: Micros }[];
    }
  /**
   * The film's own variables that changed since the last message, in order, each with the scene time
   * it changed: only the last value of each at any one moment, so a loop that counts to 1,000 sends
   * one. Sent before the `commands` of the same step, and before a `sceneChange`. The worker runs
   * ahead of the picture, so the page takes the values as they were when the scene ended there.
   */
  | { readonly type: 'variables'; readonly changes: readonly VariableChange[] }
  /**
   * The scene's own variables shown to the viewer (spec 22, section 2.1) that have changed, as
   * `variables` gives the film's, and sent with them. Each starts with its value as the scene does,
   * at 0. The page holds one until its clock gets there, or a score would change before the coin is
   * picked up. Protocol 8.
   */
  | { readonly type: 'shown'; readonly changes: readonly VariableChange[] }
  /**
   * A block wanted a list item that isn't there (spec 22, section 2.2). It stops nothing, unless `did`
   * says so, when the `error` comes next. Sent the first time for each block in a run. Protocol 10.
   */
  | { readonly type: 'noItem'; readonly noItem: NoItem }
  | { readonly type: 'error'; readonly error: RuntimeError }
  /**
   * The entry method has finished, or waits for good for an answer nobody can give, with all it
   * started finished or waiting so too. Event handlers can still run until `stop`. `at` is the end of
   * the step it finished in, which the scene's ending goes by; `done` is the exact moment, for how
   * long the scene is (0097), so that doesn't depend on the picture rate.
   */
  | { readonly type: 'finished'; readonly at: Micros; readonly done: Micros }
  | { readonly type: 'stopped' }
  /**
   * `goToScene`, `crossfade` or `fadeToBlack` ran: every strand has stopped, after the commands
   * already sent. Nothing more comes from this run; the player asks the production what plays
   * next (WP8.3, `docs/spec/03-production-format.md` section 3.1) and sends a new `load`.
   */
  | { readonly type: 'sceneChange'; readonly at: Micros; readonly ending: RuntimeSceneEnding }
  /**
   * What the stage must watch for this scene's proximity and view listeners: hand it to
   * `Stage.watch`. Sent once, as the run starts, before any commands, and empty if there's
   * nothing to watch (WP6.2).
   */
  | { readonly type: 'watch'; readonly watches: readonly Watch[] };

/** What a block did about a list item that isn't there. */
export interface NoItem {
  /** The item, where it was read, or the block that would have set it. */
  readonly node: NodeId;
  /** The item it wanted, counting from 0. It may be below 0, or not whole. */
  readonly place: number;
  /** How many items the list has. */
  readonly length: number;
  readonly did: 'gave0' | 'gaveNoWords' | 'gaveFalse' | 'nothing' | 'stopped';
  readonly at: Micros;
}

/** A variable's new value, and the scene time it got it. */
export interface VariableChange {
  readonly variable: NodeId;
  readonly value: FilmValue;
  readonly at: Micros;
}

/**
 * Which block ended the scene. The production's `SceneEnding` without `finished`, which the
 * player works out itself, so it assigns to that type as it is.
 */
export type RuntimeSceneEnding =
  | { readonly kind: 'goToScene'; readonly scene: string }
  | { readonly kind: 'crossfade'; readonly scene: string; readonly duration: Micros }
  | { readonly kind: 'fadeToBlack'; readonly duration: Micros };

/**
 * Why a run stopped with an error. The studio turns the code into plain words ("This loop never
 * ends, so StoryStage stopped it") and highlights `node` (WP6.3).
 */
export const RUNTIME_ERROR_CODES = [
  'infinite_loop',
  'recursion_limit',
  'time_slice',
  'stage',
  'bad_value',
  'bad_choices',
  'many_choices',
  'long_choice',
  'protocol',
  'not_built',
  'internal',
] as const;
export type RuntimeErrorCode = (typeof RUNTIME_ERROR_CODES)[number];

export interface RuntimeError {
  readonly code: RuntimeErrorCode;
  /** The block that was running, if there was one. */
  readonly node: NodeId | null;
  readonly at: Micros;
  /** For `stage` errors, the stage's own code. */
  readonly stageCode?: StageErrorCode;
  /** For developers and logs only; never shown to learners. */
  readonly detail?: string;
}

const TO_TYPES = new Set<string>([
  'load',
  'start',
  'advance',
  'pause',
  'resume',
  'speed',
  'stop',
  'event',
  'held',
  'answer',
  'viewer',
  'reply',
]);
const FROM_TYPES = new Set<string>([
  'ready',
  'loaded',
  'commands',
  'ask',
  'question',
  'highlight',
  'ran',
  'variables',
  'shown',
  'noItem',
  'error',
  'finished',
  'stopped',
  'sceneChange',
  'watch',
]);

const hasType = (m: unknown, types: Set<string>): boolean =>
  typeof m === 'object' && m !== null && types.has((m as { type?: unknown }).type as string);

/** Checks the shape of a message from the main thread enough to dispatch on it safely. */
export function isToRuntime(m: unknown): m is ToRuntime {
  if (!hasType(m, TO_TYPES)) return false;
  const msg = m as { type: string; protocol?: unknown };
  return msg.type !== 'load' || msg.protocol === RUNTIME_PROTOCOL;
}

/** Checks the shape of a message from the worker enough to dispatch on it safely. */
export function isFromRuntime(m: unknown): m is FromRuntime {
  if (!hasType(m, FROM_TYPES)) return false;
  const msg = m as { type: string; protocol?: unknown };
  return msg.type !== 'ready' || msg.protocol === RUNTIME_PROTOCOL;
}

/** One end of a message channel: a worker, `self` inside one, or an in-memory port in tests. */
export interface Port<Out, In> {
  post(message: Out): void;
  /** Returns a function that stops listening. */
  listen(listener: (message: In) => void): () => void;
}

/**
 * Two connected ports with no worker, for tests and the self-test. Messages are
 * structured-cloned and delivered asynchronously, as `postMessage` does.
 */
export function inMemoryPorts(): {
  main: Port<ToRuntime, FromRuntime>;
  worker: Port<FromRuntime, ToRuntime>;
} {
  const toWorker = new Set<(m: ToRuntime) => void>();
  const toMain = new Set<(m: FromRuntime) => void>();
  const deliver = <T>(listeners: Set<(m: T) => void>, message: T) => {
    const copy = structuredClone(message);
    queueMicrotask(() => listeners.forEach((l) => l(copy)));
  };
  const port = <Out, In>(
    out: Set<(m: Out) => void>,
    inbox: Set<(m: In) => void>,
  ): Port<Out, In> => ({
    post: (m) => deliver(out, m),
    listen: (l) => {
      inbox.add(l);
      return () => inbox.delete(l);
    },
  });
  return { main: port(toWorker, toMain), worker: port(toMain, toWorker) };
}

/** Either end of a real worker: the `Worker` on the page, or `self` inside it. */
export interface MessageEnd {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
}

/** A port on a real worker's end: the page's `new Worker(…)`, or the worker's own `self`. */
export function messagePort<Out, In>(end: MessageEnd): Port<Out, In> {
  return {
    post: (message) => end.postMessage(message),
    listen: (listener) => {
      const onMessage = (event: MessageEvent) => listener(event.data as In);
      end.addEventListener('message', onMessage);
      return () => end.removeEventListener('message', onMessage);
    },
  };
}
