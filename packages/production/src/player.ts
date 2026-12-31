/**
 * WP8.3: the production player's controller (`docs/spec/03-production-format.md`, section 3.1).
 *
 * A pure state machine. It has no worker, stage or clock of its own: the one-scene driver (S2,
 * WP6.4; the Screening room, WP11.1) tells it what happens, and does what it says. Agreed with S2
 * on 8 Nov 2026.
 *
 * - **In:** `start()`; every `FromRuntime` message (`runtime()`); the picture's scene time,
 *   every frame live and at each `advance` when fixed (`now()`), which is behind the worker's
 *   own time by its lookahead; and the learner's Stop (`stop()`).
 * - **Out:** actions, in the order to do them: `load` a scene into the runtime and the stage,
 *   `stageCommands` for a fade, `crossfade`, `preload` the likely next scene, `stop` the worker,
 *   `next` (Rehearse), `fault`, `end`.
 *
 * It decides everything in section 3.1: when a scene ends on its own (its script method has
 * finished and its last command has ended on screen, unless it waits on the viewer), what each
 * ending leads to (`nextScene`), the scene start limit, each scene's seed, and Rehearse's "Next".
 */
import type { NodeId } from '@storystage/ast';
import type { FromRuntime } from '@storystage/runtime';
import {
  SCENE,
  micros,
  type Micros,
  type SceneSetup,
  type StageCommand,
} from '@storystage/story-api';
import { firstScene, nextScene, waitsForViewer, type SceneEnding } from './playback.ts';
import type { Production, SceneId, Transition } from './types.ts';

export type PlayerAction =
  /**
   * Load a scene: send the runtime its `load` (`entry`, `seed`, `scenes`) and the stage its
   * (`setup`), then schedule `commands` on the stage before its first seek: they fade the new
   * scene in after a fade to black. `transition` is how it came in, `null` for the first scene.
   */
  | {
      readonly kind: 'load';
      readonly scene: SceneId;
      readonly entry: NodeId;
      readonly setup: SceneSetup;
      readonly seed: number;
      /** The run's own seed, and which time the film has come to this scene (spec 18, 3.3). */
      readonly chance: { readonly seed: number; readonly visit: number };
      readonly scenes: readonly string[];
      readonly transition: Transition | null;
      readonly commands: readonly StageCommand[];
    }
  /** Schedule these on the stage now: a fade to black, on the scene that is ending. */
  | { readonly kind: 'stageCommands'; readonly commands: readonly StageCommand[] }
  /**
   * A crossfade starts. Keep `from`'s picture playing, its timeline carrying on with the commands
   * it already has (its code has stopped), and show it fading out over `to` for `duration`. The
   * next action loads `to`. Only one runtime runs: `to`'s.
   */
  | {
      readonly kind: 'crossfade';
      readonly from: SceneId;
      readonly to: SceneId;
      readonly duration: Micros;
    }
  /**
   * A hint, after each `load` in a production: the running order's next scene is the likely one,
   * so the stage can fetch its models now (`Stage.preload`, S3). Only a guess: a goToScene can go
   * elsewhere, and the `load` that follows reuses whatever was fetched. A failed preload is silent.
   */
  | { readonly kind: 'preload'; readonly scene: SceneId; readonly setup: SceneSetup }
  /** Stop the worker: a scene that ended on its own may still have listeners running. */
  | { readonly kind: 'stop' }
  /** Rehearse: the scene went on to another; show "Next: <heading>" there instead of jumping. */
  | { readonly kind: 'next'; readonly scene: SceneId; readonly heading: string }
  /** Play can't go on: the scene start limit, or a scene the production doesn't have. */
  | {
      readonly kind: 'fault';
      readonly code: 'tooManyScenes' | 'noSuchScene';
      readonly message: string;
    }
  /** The film is over. `fadeOut`: the last scene fades to black over that long first. */
  | { readonly kind: 'end'; readonly fadeOut: Micros | null };

export interface PlayerOptions {
  /** `production` plays the running order; `rehearse` plays one scene and shows "Next". */
  readonly mode: 'production' | 'rehearse';
  /** The run's seed; each scene gets `(seed + start number) | 0`, so a rerun repeats (WP6.5). */
  readonly seed: number;
  /** The scene to start with: Rehearse's scene, or the Screening room's "play from here". */
  readonly from?: SceneId;
  /**
   * With `from`: the scenes the film had played before it, so a jump into the film has the chances it
   * would there: each scene's seed, and which visit to it this is.
   */
  readonly before?: readonly SceneId[];
  /**
   * For a run with no viewer, such as the export (spec 03, section 3.1, rule 11): a scene that
   * waits on the viewer ends this long after its last stage command, as if it had finished, and
   * goes on with its transition. It goes on no longer than its length: the storyboard's plan, or
   * its own blocks where they need longer. Unset (the Screening room, Rehearse), it waits until a
   * block ends it.
   */
  readonly viewerWait?: Micros;
  /**
   * With `viewerWait`: clicks and keys are played in, as by a viewer (the study's tasks), so a
   * waiting scene isn't held to its length.
   */
  readonly watched?: boolean;
}

/**
 * How long a scene that waits on the viewer goes on after its last stage command in a run with no
 * viewer. The export, the credits' measuring and the automatic check share it, so the film they
 * work from is the film that's made.
 */
export const VIEWER_WAIT: Micros = micros(5);

/** A scene's length in the storyboard: the sum of its frames', or `null` for one with no frames. */
export function plannedLength(p: Production, scene: SceneId): Micros | null {
  const frames = p.frames.filter((f) => f.scene === scene);
  return frames.length === 0 ? null : micros(frames.reduce((sum, f) => sum + f.lengthSeconds, 0));
}

/** The player's fade commands come after anything the runtime sends at the same moment. */
const FADE_SEQ = 2 ** 30;

/**
 * When a command has finished on screen: its end, and for an effect the time what it gave out
 * drifts on after it (`lingers`), so a scene that ends by itself waits for a puff still drifting
 * then. A stream's duration already holds its time (spec 21, section 4.1). The studio's run
 * timing uses it too, so the Sound view's ruler ends where the scene does.
 */
export const endsOnScreen = (c: StageCommand): Micros =>
  c.start + c.duration + (c.kind === 'effect' ? c.lingers : 0);

type Pending = { readonly at: Micros; readonly ending: SceneEnding };
type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'playing' }
  /** Fading to black until `until`, then loading `next`. */
  | { readonly kind: 'fadingOut'; readonly until: Micros; readonly then: () => PlayerAction[] }
  /** The film fades to black until `until`, then ends. */
  | { readonly kind: 'finishing'; readonly until: Micros }
  | { readonly kind: 'ended' };

export class ProductionPlayer {
  private readonly production: Production;
  private readonly options: PlayerOptions;
  private phase: Phase = { kind: 'idle' };
  private scene: SceneId | null = null;
  private started = 0;
  private readonly visits = new Map<SceneId, number>();
  private lastCommandEnds: Micros = 0;
  private pending: Pending | null = null;
  private own: Micros | null = null;
  private lastEnded: Micros = 0;
  /**
   * A waiting scene in a run with no viewer, once its own blocks have finished (rule 11). `limit`
   * is its length, set once, so a timer can't move it on. `underWay` is when the last command
   * begun before then ends, so a line isn't cut off. Its `pending` end is worked out from both.
   */
  private waitingOut: { readonly limit: Micros; underWay: Micros; stopped: boolean } | null = null;
  private fadeSeq = FADE_SEQ;

  constructor(production: Production, options: PlayerOptions) {
    this.production = production;
    this.options = options;
    for (const scene of options.before ?? []) this.visit(scene);
  }

  /** The scene playing, if any. */
  current(): SceneId | null {
    return this.scene;
  }

  ended(): boolean {
    return this.phase.kind === 'ended';
  }

  /**
   * When the scene's own blocks were done, on its clock: its script has finished and what's begun
   * by then has ended on screen, or a block changed the scene. `null` until that's known. A scene
   * that waits on the viewer goes on after it (0097: "now 7 s" in the Storyboard is this).
   */
  ownEnd(): Micros | null {
    return this.own;
  }

  /**
   * When the last scene to end did, on its own clock, to the exact time: its code counts up to then,
   * whichever picture noticed, and through any fade after it (the film's variables, spec 18
   * section 3.1).
   */
  endedAt(): Micros {
    return this.lastEnded;
  }

  /** Counts a start of `scene`, and gives which one it is. */
  private visit(scene: SceneId): number {
    this.started++;
    const visit = (this.visits.get(scene) ?? 0) + 1;
    this.visits.set(scene, visit);
    return visit;
  }

  /** Loads the first scene. */
  start(): PlayerAction[] {
    if (this.phase.kind !== 'idle') return [];
    const first = this.options.from ?? firstScene(this.production);
    if (first === null) return this.finish(null);
    return this.load(first, null, []);
  }

  /**
   * A message from the runtime worker, for the current scene only: after a `load`, the driver
   * drops whatever the old run still had in flight until that `load`'s `loaded` comes back (S2).
   */
  runtime(message: FromRuntime): PlayerAction[] {
    if (this.phase.kind !== 'playing') return [];
    switch (message.type) {
      case 'commands':
        for (const c of message.commands) {
          const ends = endsOnScreen(c);
          this.lastCommandEnds = Math.max(this.lastCommandEnds, ends);
          const w = this.waitingOut;
          if (w && c.start < w.limit) w.underWay = Math.max(w.underWay, ends);
        }
        if (this.waitingOut && this.pending)
          this.pending = { ...this.pending, at: this.waitedOut(this.pending.at) };
        return [];
      case 'finished':
        this.own ??= Math.max(message.done, this.lastCommandEnds);
        // A scene that waits on the viewer carries on until a block ends it, or Stop; in an
        // export, until `viewerWait` after its last stage command, or its length if that's sooner.
        if (waitsForViewer(this.production.program, this.production, this.scene!)) {
          const wait = this.options.viewerWait;
          if (wait === undefined || this.pending) return [];
          const own = Math.max(message.at, this.lastCommandEnds);
          const plan = plannedLength(this.production, this.scene!);
          const limit = this.options.watched
            ? Infinity
            : plan === null
              ? own + wait
              : Math.max(plan, own);
          this.waitingOut = { limit, underWay: own, stopped: false };
          this.pending = { at: this.waitedOut(own + wait), ending: { kind: 'finished' } };
          return [];
        }
        this.pending ??= {
          at: Math.max(message.at, this.lastCommandEnds),
          ending: { kind: 'finished' },
        };
        return [];
      case 'sceneChange':
        this.waitingOut = null;
        this.own = Math.min(this.own ?? message.at, message.at);
        this.pending = { at: message.at, ending: message.ending };
        return [];
      case 'error':
        // The driver shows the error with its block highlighted; play is over.
        this.phase = { kind: 'ended' };
        return [{ kind: 'stop' }];
      default:
        return [];
    }
  }

  /**
   * When a waiting scene ends in a run with no viewer: `viewerWait` after its last command, or its
   * length if that's sooner, once what was under way then has finished.
   */
  private waitedOut(quiet: Micros): Micros {
    const w = this.waitingOut!;
    return Math.min(
      Math.max(quiet, this.lastCommandEnds + this.options.viewerWait!),
      Math.max(w.limit, w.underWay),
    );
  }

  /**
   * The last moment the scene's code may run to, or `null` for no limit: just short of a waiting
   * scene's length, so a timer that goes off right then doesn't start a line that's cut off.
   */
  runsTo(): Micros | null {
    const limit = this.waitingOut?.limit ?? Infinity;
    return limit === Infinity ? null : limit - 1;
  }

  /** The picture's scene time, for the scene playing. Endings happen when the picture gets there. */
  now(t: Micros): PlayerAction[] {
    const phase = this.phase;
    if (phase.kind === 'fadingOut' && t >= phase.until) {
      this.phase = { kind: 'playing' };
      return phase.then();
    }
    if (phase.kind === 'finishing' && t >= phase.until) {
      this.phase = { kind: 'ended' };
      return [{ kind: 'end', fadeOut: null }];
    }
    if (phase.kind !== 'playing' || !this.pending) return [];
    if (t < this.pending.at) {
      // A waiting scene's length is reached, with something still under way: only that goes on.
      if (!this.waitingOut || this.waitingOut.stopped || t < this.waitingOut.limit) return [];
      this.waitingOut.stopped = true;
      return [{ kind: 'stop' }];
    }
    const { at, ending } = this.pending;
    const stopped = this.waitingOut?.stopped ?? false;
    this.pending = null;
    this.waitingOut = null;
    this.lastEnded = at;
    // A scene that ended on its own may still have listeners running; one a block ended has stopped.
    const stop: PlayerAction[] = ending.kind === 'finished' && !stopped ? [{ kind: 'stop' }] : [];
    return [...stop, ...this.after(at, ending)];
  }

  /** The learner pressed Stop. */
  stop(): PlayerAction[] {
    if (this.phase.kind === 'ended' || this.phase.kind === 'idle') return [];
    this.phase = { kind: 'ended' };
    return [{ kind: 'stop' }, { kind: 'end', fadeOut: null }];
  }

  /** What follows `ending`, which the picture reached at scene time `at`. */
  private after(at: Micros, ending: SceneEnding): PlayerAction[] {
    const p = this.production;
    const next = nextScene(p, this.scene!, ending, this.started);

    if (this.options.mode === 'rehearse') {
      if (next.kind === 'scene' && ending.kind !== 'finished') {
        const heading = p.storyboard.cards.find((c) => c.id === next.scene)?.heading ?? '';
        this.phase = { kind: 'ended' };
        return [
          { kind: 'next', scene: next.scene, heading },
          { kind: 'end', fadeOut: null },
        ];
      }
      if (next.kind !== 'noSuchScene') return this.finish(null);
    }

    switch (next.kind) {
      case 'end':
        return this.finish(next.fadeOut === null ? null : { at, duration: next.fadeOut });
      case 'noSuchScene':
        this.phase = { kind: 'ended' };
        return [
          { kind: 'fault', code: 'noSuchScene', message: `There's no scene called ${next.scene}.` },
          { kind: 'end', fadeOut: null },
        ];
      case 'tooManyScenes':
        this.phase = { kind: 'ended' };
        return [
          {
            kind: 'fault',
            code: 'tooManyScenes',
            message: `This film went to another scene ${next.limit} times, so StoryStage stopped it. Check where your scenes go next.`,
          },
          { kind: 'end', fadeOut: null },
        ];
      case 'scene':
        return this.transition(at, next.scene, next.transition);
    }
  }

  private transition(at: Micros, to: SceneId, transition: Transition): PlayerAction[] {
    switch (transition.kind) {
      case 'cut':
        return this.load(to, transition, []);
      case 'crossfade':
        return [
          { kind: 'crossfade', from: this.scene!, to, duration: transition.duration },
          ...this.load(to, transition, []),
        ];
      case 'fadeToBlack': {
        // Out over the first half on this scene; in over the second half on the next.
        const half = Math.round(transition.duration / 2);
        const fadeIn = [this.fade(0, 0, 1), this.fade(0, half, 0)];
        // The next scene loads only once the fade-out is over, so until then this one is current.
        this.phase = {
          kind: 'fadingOut',
          until: at + half,
          then: () => this.load(to, transition, fadeIn),
        };
        return [{ kind: 'stageCommands', commands: [this.fade(at, half, 1)] }];
      }
    }
  }

  /** Ends the film, after fading to black if `fade` says so. */
  private finish(fade: { at: Micros; duration: Micros } | null): PlayerAction[] {
    if (!fade) {
      this.phase = { kind: 'ended' };
      return [{ kind: 'end', fadeOut: null }];
    }
    const half = Math.round(fade.duration / 2);
    this.phase = { kind: 'finishing', until: fade.at + half };
    return [{ kind: 'stageCommands', commands: [this.fade(fade.at, half, 1)] }];
  }

  private load(
    scene: SceneId,
    transition: Transition | null,
    commands: StageCommand[],
  ): PlayerAction[] {
    const s = this.production.scenes.find((x) => x.id === scene);
    if (!s) {
      this.phase = { kind: 'ended' };
      return [
        { kind: 'fault', code: 'noSuchScene', message: `There's no scene called ${scene}.` },
        { kind: 'end', fadeOut: null },
      ];
    }
    const visit = this.visit(scene);
    this.scene = scene;
    this.lastCommandEnds = 0;
    this.own = null;
    this.pending = null;
    this.waitingOut = null;
    this.phase = { kind: 'playing' };
    return [
      {
        kind: 'load',
        scene,
        entry: s.method,
        setup: s.setup,
        seed: (this.options.seed + this.started) | 0,
        chance: { seed: this.options.seed, visit },
        scenes: this.production.scenes.map((x) => x.id),
        transition,
        commands,
      },
      ...this.preload(scene),
    ];
  }

  /** The running order's next scene after `scene`, to preload, in a production only. */
  private preload(scene: SceneId): PlayerAction[] {
    if (this.options.mode !== 'production') return [];
    const order = this.production.manifest.runningOrder;
    const following = order[order.findIndex((r) => r.scene === scene) + 1];
    const next = following && this.production.scenes.find((x) => x.id === following.scene);
    return next && next.id !== scene
      ? [{ kind: 'preload', scene: next.id, setup: next.setup }]
      : [];
  }

  private fade(start: Micros, duration: Micros, to: number): StageCommand {
    return {
      kind: 'fade',
      seq: this.fadeSeq++,
      object: SCENE,
      start,
      duration,
      style: 'beginAndEndAbruptly',
      to,
    };
  }
}
