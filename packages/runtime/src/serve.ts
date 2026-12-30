/**
 * The worker's side of `messages.ts` (WP6.1, 6.4, 6.5): one run of one scene, paced by the wall
 * clock (live) or by `advance` (fixed). Its timers are passed in, so tests never wait.
 */
import {
  SCHEMA_VERSION,
  compareVersions,
  indexProgram,
  isFilmValue,
  validateProgram,
  type NodeId,
  type TypeDecl,
  type FilmValue,
} from '@storystage/ast';
import { MICROS_PER_SECOND, type Micros, type StageCommand } from '@storystage/story-api';
import { EventRouter } from './events.ts';
import { Interpreter } from './interpreter.ts';
import {
  RUNTIME_PROTOCOL,
  isToRuntime,
  type FromRuntime,
  type Port,
  type RunMode,
  type RuntimeError,
  type RuntimeSceneEnding,
  type ToRuntime,
  type VariableChange,
} from './messages.ts';
import { strandOf } from './chance.ts';
import { fitsQuestion, type Question } from './questions.ts';
import { RuntimeFault, Scheduler, type Thread } from './scheduler.ts';
import type { StoryLibrary } from './story.ts';

export interface Timers {
  /** Milliseconds on the clock the worker shares with the page. */
  now(): number;
  /** Calls `f` often. Returns a function that stops it. */
  every(f: () => void): () => void;
}

/** One frame at 60 fps: often enough to stay ahead of the clock. */
const TICK_MS = 16;

/** The real timers, in a worker or a page. */
export const REAL_TIMERS: Timers = {
  now: () => performance.timeOrigin + performance.now(),
  every: (f) => {
    const timer = setInterval(f, TICK_MS);
    return () => clearInterval(timer);
  },
};

interface Pace {
  t0: number;
  speed: number;
  readonly lookahead: Micros;
}

interface Loaded {
  readonly scheduler: Scheduler;
  readonly interpreter: Interpreter;
  readonly router: EventRouter;
  readonly entry: NodeId;
  readonly out: StageCommand[];
  /** The film variables set since the last flush. */
  readonly changes: VariableChange[];
  /** The scene's variables that the viewer sees, set since the last flush. */
  readonly shown: VariableChange[];
}

const fault = (code: RuntimeError['code'], detail: string): RuntimeError => ({
  code,
  node: null,
  at: 0,
  detail,
});

const isTable = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether a program says it's in a newer format than this build's (spec 01, section 7). */
function isNewer(program: unknown): boolean {
  const version = isTable(program) ? (program as { schemaVersion?: unknown }).schemaVersion : null;
  return (
    typeof version === 'string' &&
    /^\d+\.\d+\.\d+$/.test(version) &&
    compareVersions(version, SCHEMA_VERSION) > 0
  );
}

/** Runs one scene on `port`, until the worker is ended. */
export function serve(
  port: Port<FromRuntime, ToRuntime>,
  library: StoryLibrary,
  timers: Timers = REAL_TIMERS,
): void {
  let run: Loaded | null = null;
  let pace: Pace | null = null;
  let stopTicking: (() => void) | null = null;
  /** How far the run has been asked to go, in case a question interrupts it. */
  let target: Micros = 0;
  /** The stage's question outstanding. */
  let asked: number | null = null;
  /** The viewer's. */
  let questioning: { readonly id: number; readonly question: Question } | null = null;
  /** Whether somebody can answer, or the block they can from (`viewer`). Kept from scene to scene. */
  let there = false;
  let thereFrom: NodeId | null = null;
  let entryThread: Thread | null = null;
  let nextAsk = 0;
  let finished = false;
  /** When the entry method finished, or began to wait for good, to the exact time. */
  let entryDone: Micros | null = null;
  let highlighted = '[]';
  /** Fixed mode with `trace`: the blocks started since the last flush (`ran`). */
  let tracing = false;
  let ran: { node: NodeId; at: Micros }[] = [];

  const post = (message: FromRuntime) => port.post(message);

  const halt = () => {
    stopTicking?.();
    stopTicking = null;
  };

  const sendRan = () => {
    if (ran.length === 0) return;
    post({ type: 'ran', blocks: ran });
    ran = [];
  };

  /** Sends what the run has done, up to now or, with more of this moment to come, just before it. */
  const flush = (until = run?.scheduler.now ?? 0) => {
    if (!run) return;
    sendRan();
    if (run.changes.length > 0) post({ type: 'variables', changes: run.changes.splice(0) });
    if (run.shown.length > 0) post({ type: 'shown', changes: run.shown.splice(0) });
    const commands = run.out.splice(0);
    if (commands.length > 0 || !pace)
      post({ type: 'commands', commands, until, sentAt: timers.now() });
    const running = run.scheduler.running().sort();
    const lit = JSON.stringify(running);
    if (lit !== highlighted) {
      highlighted = lit;
      post({ type: 'highlight', running, at: run.scheduler.now });
    }
    if (entryDone !== null && !finished) {
      finished = true;
      post({ type: 'finished', at: run.scheduler.now, done: entryDone });
    }
  };

  const pump = () => {
    if (!run || asked !== null || questioning) return;
    const result = run.scheduler.runUntil(target);
    if (result.kind === 'questioning') {
      const { now } = run.scheduler;
      flush(now - 1);
      questioning = { id: nextAsk++, question: result.question };
      post({ type: 'question', ...questioning, node: result.node, at: now });
      return;
    }
    if (result.kind === 'asking') {
      asked = nextAsk++;
      // The stage must know of the commands made so far in this step before it answers: a walk
      // straight after an instant move is timed from where the move put the walker (S4, 26 Dec).
      // A step looks ahead by 0.1 s in play, so that's more than this very moment. `until` is just before now, as the rest of this moment is still to come.
      if (run.out.length > 0) {
        sendRan();
        const commands = run.out.splice(0);
        post({ type: 'commands', commands, until: run.scheduler.now - 1, sentAt: timers.now() });
      }
      post({ type: 'ask', id: asked, query: result.query });
      return;
    }
    if (!run.scheduler.stopped) flush();
  };

  const sceneTime = (p: Pace): Micros =>
    Math.round(((timers.now() - p.t0) * p.speed * MICROS_PER_SECOND) / 1000);

  const tick = () => {
    if (!pace || questioning) return;
    target = Math.max(target, sceneTime(pace) + pace.lookahead);
    pump();
  };

  const startTicking = () => {
    stopTicking = timers.every(tick);
    tick();
  };

  const load = (message: ToRuntime & { type: 'load' }) => {
    // A newer film opens to watch, checked as `openProgram` checks it: what this build doesn't know
    // is skipped here, and a block it can't play stops the film there (`not_built`).
    const problems = validateProgram(message.program, { lenient: isNewer(message.program) });
    const owner = indexProgram(message.program).get(message.entry);
    if (problems.length > 0 || owner?.node.kind !== 'method' || owner.parent === null) {
      post({ type: 'error', error: fault('protocol', problems[0]?.message ?? 'No such method.') });
      return;
    }
    if (!Array.isArray(message.scenes)) {
      post({ type: 'error', error: fault('protocol', 'The load has no scenes.') });
      return;
    }
    const { sounds, variables } = message;
    if (
      variables !== undefined &&
      !(isTable(variables) && Object.values(variables).every(isFilmValue))
    ) {
      post({ type: 'error', error: fault('protocol', "The load's variables aren't a table.") });
      return;
    }
    if (sounds !== undefined && !isTable(sounds)) {
      post({ type: 'error', error: fault('protocol', "The load's sounds aren't a table.") });
      return;
    }
    // A new scene: whatever the last run left goes (WP8.3: the player loads scene after scene).
    halt();
    if (run && !run.scheduler.stopped) run.scheduler.stop();
    pace = null;
    target = 0;
    asked = null;
    questioning = null;
    entryThread = null;
    finished = false;
    entryDone = null;
    highlighted = '[]';
    tracing = false;
    ran = [];
    const scheduler = new Scheduler({
      onFault: (f: RuntimeFault) => {
        halt();
        flush();
        post({
          type: 'error',
          error: {
            code: f.code,
            node: f.node,
            at: scheduler.now,
            ...(f.stageCode === undefined ? {} : { stageCode: f.stageCode }),
            ...(f.detail === undefined ? {} : { detail: f.detail }),
          },
        });
      },
      onSettle: () => {
        if (entryThread && scheduler.settled(entryThread)) entryDone ??= scheduler.now;
      },
      onEnd: (ending) => {
        halt();
        flush();
        post({ type: 'sceneChange', at: scheduler.now, ending: ending as RuntimeSceneEnding });
      },
    });
    const out: StageCommand[] = [];
    const changes: VariableChange[] = [];
    const shown: VariableChange[] = [];
    /** Adds a change to `list`, in place of the variable's last one at this same moment. */
    const note = (list: VariableChange[]) => (variable: NodeId, value: FilmValue) => {
      const at = scheduler.now;
      const same = list.findIndex((c) => c.at === at && c.variable === variable);
      if (same >= 0) list.splice(same, 1);
      list.push({ variable, value, at });
    };
    const interpreter = new Interpreter(message.program, {
      scheduler,
      library,
      emit: (command) => out.push(command),
      disabled: message.disabled,
      seed: message.seed,
      ...(message.chance === undefined ? {} : { chance: message.chance }),
      scenes: message.scenes,
      ...(sounds === undefined ? {} : { sounds }),
      ...(variables === undefined ? {} : { variables }),
      onVariable: note(changes),
      onShown: note(shown),
      viewer: () => there,
      onBlock: (node, at) => {
        if (node === thereFrom) {
          there = true;
          thereFrom = null;
        }
        if (tracing) ran.push({ node, at });
      },
    });
    const type = indexProgram(message.program).get(owner.parent)!.node as TypeDecl;
    const router = new EventRouter(scheduler, interpreter, type, (watches) =>
      post({ type: 'watch', watches }),
    );
    run = { scheduler, interpreter, router, entry: message.entry, out, changes, shown };
    post({ type: 'loaded' });
  };

  const start = (mode: RunMode) => {
    if (!run) {
      post({ type: 'error', error: fault('protocol', 'Nothing is loaded.') });
      return;
    }
    const { scheduler, interpreter, router, entry } = run;
    tracing = mode.kind === 'fixed' && mode.trace === true;
    entryThread = scheduler.spawn(
      (function* () {
        yield* interpreter.startShown(entry);
        yield* router.arm();
        yield* interpreter.runMethod(entry);
        entryDone = scheduler.now;
      })(),
      strandOf(entry),
    );
    if (mode.kind === 'live') {
      pace = { t0: mode.t0, speed: mode.speed, lookahead: mode.lookahead };
      startTicking();
    }
  };

  const handle = (message: ToRuntime) => {
    switch (message.type) {
      case 'load':
        load(message);
        break;
      case 'start':
        start(message.mode);
        break;
      case 'advance':
        target = message.until;
        pump();
        break;
      case 'pause':
        halt();
        break;
      case 'resume':
        if (pace) {
          pace.t0 = message.t0;
          startTicking();
        }
        break;
      case 'speed':
        if (pace) {
          pace.t0 = message.t0;
          pace.speed = message.speed;
        }
        break;
      case 'stop':
        halt();
        run?.scheduler.stop();
        // The stage may have refused a command sent before a question: its answer is still to come.
        asked = null;
        questioning = null;
        post({ type: 'stopped' });
        break;
      case 'event':
        run?.router.fire(message.event);
        break;
      case 'viewer':
        there = message.there;
        thereFrom = message.from ?? null;
        break;
      case 'reply':
        if (!run || message.id !== questioning?.id) break;
        if (!fitsQuestion(questioning.question, message.value)) break;
        questioning = null;
        run.scheduler.answer(message.value);
        // Live, scene time goes on from the question's moment, however long the answer took. In fixed
        // steps the next `advance` runs what follows.
        if (pace) {
          const sceneMs = (run.scheduler.now * 1000) / MICROS_PER_SECOND;
          pace.t0 = timers.now() - sceneMs / pace.speed;
        }
        break;
      case 'answer':
        if (!run || message.id !== asked) break;
        asked = null;
        if (message.result.kind === 'error')
          run.scheduler.refuse(new RuntimeFault('stage', null, undefined, message.result.code));
        else {
          // The whole answer, `kind` and all, as the Story API's blocks read it.
          run.scheduler.answer(message.result);
          pump();
        }
        break;
    }
  };

  port.listen((message) => {
    if (isToRuntime(message)) handle(message);
    else post({ type: 'error', error: fault('protocol', 'An unknown message.') });
  });
  post({ type: 'ready', protocol: RUNTIME_PROTOCOL });
}
