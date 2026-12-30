/**
 * The driver that plays a production, or one scene, on the page (`docs/spec/08-export.md`,
 * section 1). It joins the runtime worker (`serve`), the stage and the production's player, and
 * owns only the wiring between them.
 *
 * The runtime always runs in fixed steps here: each frame, the driver advances it to the
 * picture's time plus a lookahead, so it runs ahead of the picture as spike 1.4's rule 1 asks,
 * and live play, exporting and tests all take the same path. Pause and speed are the clock's
 * (`LiveClock`), not the worker's.
 */
import {
  compareVersions,
  filmValues,
  isNewerProgram,
  type FilmValue,
  type FilmValues,
  type NodeId,
} from '@storystage/ast';
import {
  FORMAT_VERSION,
  ProductionPlayer,
  isInteractive,
  playedProgram,
  type PlayerAction,
  type Production,
  type SceneId,
  type Transition,
} from '@storystage/production';
import {
  RUNTIME_PROTOCOL,
  fitsQuestion,
  type Answer,
  type FromRuntime,
  type NoItem,
  type Port,
  type Question,
  type RuntimeError,
  type ToRuntime,
  type VariableChange,
} from '@storystage/runtime';
import type { Stage } from '@storystage/stage';

/** Something a scene names that the stage couldn't find. */
export type Missing = ReturnType<Stage['missing']>[number];
import { soundLengths, type ShelfLength } from './sounds.ts';
import { errorWords, listNameAt, noItemWords } from './words.ts';
import {
  SCENE,
  StageError,
  micros,
  type Micros,
  type StageCommand,
  type StageEvent,
} from '@storystage/story-api';

/** Whether a newer StoryStage made the film, so it's only to watch here (spec 03, section 1.2). */
const isNewer = ({ manifest, program }: Production): boolean =>
  compareVersions(manifest.formatVersion, FORMAT_VERSION) > 0 || isNewerProgram(program);

/** A question the film is asking now. `id` is new each time, even for the same block asked again. */
export interface AskedQuestion extends Question {
  readonly id: number;
  /** The block that asks it. */
  readonly node: NodeId;
}

/** A variable the viewer sees as an interactive film plays (spec 22, section 2.1). */
export interface ShownVariable {
  readonly id: NodeId;
  /** The maker's words for it. */
  readonly words: string;
  readonly value: FilmValue;
}

/** What happens while playing. Subscribe with `on`. Times are the film's. */
export type PlaybackEvent =
  /** A scene has started, at film time `at`. `transition` is how it came in, `null` for the first. */
  | {
      readonly kind: 'scene';
      readonly scene: SceneId;
      readonly transition: Transition | null;
      readonly at: Micros;
      /** What the film's own variables hold as it starts. */
      readonly variables: FilmValues;
    }
  /** The runtime's commands for the scene playing, as the stage got them. For measuring. */
  | {
      readonly kind: 'commands';
      readonly scene: SceneId;
      readonly commands: readonly StageCommand[];
    }
  /** With `trace`: blocks that started, on the film's clock, for measuring. */
  | {
      readonly kind: 'ran';
      readonly scene: SceneId;
      readonly blocks: readonly { readonly node: NodeId; readonly at: Micros }[];
    }
  /** The blocks running now, for highlighting (WP7.9). */
  | { readonly kind: 'running'; readonly nodes: readonly NodeId[]; readonly at: Micros }
  /** The scene's script method has finished; listeners may still run. */
  | { readonly kind: 'finished'; readonly scene: SceneId; readonly at: Micros }
  /**
   * The scene's own blocks are done at `at`, which can be a little ahead of the picture: its
   * script and what that began, without any wait for the viewer (0097). It comes again, earlier,
   * if a listener then changes the scene first. A scene that stops with an error may not have one.
   * If the viewer did something before `at` (`viewer`), it isn't how long the scene is: a click may
   * have cut it short or added to it (S4's review of #1324).
   */
  | { readonly kind: 'own'; readonly scene: SceneId; readonly at: Micros }
  /**
   * The viewer clicked, pressed a key or moved something at `at`, whether or not a block was
   * waiting for it.
   */
  | { readonly kind: 'viewer'; readonly scene: SceneId; readonly at: Micros }
  /**
   * The picture has come to a question at `at`, and stays there until `answer`: hold the clock at `at`,
   * and what's heard with it. `null` once it's answered, or gone with its scene.
   */
  | {
      readonly kind: 'question';
      readonly scene: SceneId;
      readonly question: AskedQuestion | null;
      readonly at: Micros;
    }
  /**
   * The variables on the screen, once the picture is where one changed: the film's own, then the
   * scene's, each in the order they were made. Only where someone is watching an interactive film.
   */
  | { readonly kind: 'shown'; readonly shown: readonly ShownVariable[] }
  /** The old scene fades out over the new one. The stage draws it (`LoadOptions.crossfade`). */
  | {
      readonly kind: 'crossfade';
      readonly from: SceneId;
      readonly to: SceneId;
      readonly duration: Micros;
    }
  /** Rehearse ended at a block that goes to another scene: show "Next: <heading>". */
  | { readonly kind: 'next'; readonly scene: SceneId; readonly heading: string }
  /** The program stopped with an error. The studio says it in plain words, at `error.node`. */
  | {
      readonly kind: 'error';
      readonly scene: SceneId;
      readonly error: RuntimeError;
      /** What happened and what to do next, for the learner (6.3). */
      readonly words: string;
      /** What was thrown, for a fault of StoryStage's own (`internal`). */
      readonly cause?: unknown;
    }
  /**
   * What the scene couldn't find (`stage.missing()`, spec 03 section 1.3): models shown as
   * stand-ins, backdrop parts left as the default, when it loads; and, as the run names them,
   * sounds the film hasn't got (decision 0076), each time with the whole list so far, so the
   * scene's last report has everything. Play goes on.
   */
  | { readonly kind: 'missing'; readonly scene: SceneId; readonly missing: readonly Missing[] }
  /**
   * A block wanted a list item that isn't there, and went on without it: once for each block each
   * time its scene plays. For the maker, never the viewer. One that stops the film is an `error`,
   * with these words.
   */
  | {
      readonly kind: 'noItem';
      readonly scene: SceneId;
      /** Its `at` is on the film's clock. */
      readonly noItem: NoItem;
      readonly words: string;
    }
  /** Play can't go on: too many scene starts, or a scene that isn't there. */
  | { readonly kind: 'fault'; readonly code: string; readonly message: string }
  /** Play is over: the film ended (after any fade, which the player sends first), or it was stopped. */
  | { readonly kind: 'ended'; readonly stopped: boolean };

export interface PlaybackOptions {
  readonly production: Production;
  readonly stage: Stage;
  /** A port to a runtime worker (`serve`), which this driver uses alone. */
  readonly port: Port<ToRuntime, FromRuntime>;
  /** `production` plays the running order; `rehearse` plays one scene (WP7.4). */
  readonly mode: 'production' | 'rehearse';
  readonly seed: number;
  /** The scene to start with: Rehearse's scene, or the Screening room's "play from here". */
  readonly from?: SceneId;
  /** With `from`: the scenes the film had played before it, for its chances (`PlayerOptions`). */
  readonly before?: readonly SceneId[];
  /**
   * What the film's own variables hold as play begins, by id: a scene started part-way through the
   * film, or values the learner chose to rehearse with. One not in it has its start value.
   */
  readonly variables?: Readonly<Record<string, unknown>>;
  /** Ends the worker: `dispose` calls it (`startRuntimeWorker`'s `terminate`). */
  readonly terminate?: () => void;
  /** Blocks switched off for this run (WP6.4). */
  readonly disabled?: readonly NodeId[];
  /** How far the runtime runs ahead of the picture. Default 100 ms (spike 1.4). */
  readonly lookahead?: Micros;
  /**
   * For a run with no viewer (the export, measuring): a scene that waits on the viewer ends this
   * long after its last stage command, and goes on no longer than its length
   * (`PlayerOptions.viewerWait`, spec 03 rule 11). Unset, it waits.
   */
  readonly viewerWait?: Micros;
  /**
   * Someone is watching, who can answer the film's questions (spec 22, section 7) and move the things
   * its program lets them (spec 23): Rehearse, the Screening room. Unset, nothing can be moved and
   * each question gets its empty answer, as in an export or a check.
   */
  readonly viewer?: boolean;
  /** With `viewerWait`: clicks are played in, so a scene isn't held to its length. */
  readonly watched?: boolean;
  /** Asks the runtime when each block starts (`ran` events), for measuring. */
  readonly trace?: boolean;
  /**
   * Backstage's sound shelf (`Backstage.sounds`, manifest 2.5.0): a shelf sound a block plays
   * lasts its `length`. Without it, one plays as missing, as it does on a shelf without it.
   */
  readonly shelf?: readonly ShelfLength[];
}

/** The stage's events that are the viewer taking part. A drop follows its `drag`. */
const VIEWER_ACTS: readonly StageEvent['kind'][] = [
  'click',
  'key',
  'keyRelease',
  'drag',
  'steer',
  'button',
  'buttonRelease',
];

/**
 * What the viewer does with the joystick and its two buttons (spec 22, section 5.2). It comes from
 * the page and not from the stage, as nothing in the picture is pressed.
 */
export type ViewerControl =
  | { readonly kind: 'steer'; readonly across: number; readonly forwards: number }
  | { readonly kind: 'button' | 'buttonRelease'; readonly button: 1 | 2 };

/** A press does nothing while the film is paused or at a question. Letting go always counts. */
const isPress = (event: StageEvent): boolean =>
  event.kind === 'click' ||
  event.kind === 'key' ||
  event.kind === 'button' ||
  (event.kind === 'steer' && (event.across !== 0 || event.forwards !== 0));

/** What brings a scene in, until `until` in it. A command after a fade from black has `seq`. */
type FadingIn =
  | { readonly kind: 'crossfade'; readonly until: Micros }
  | { readonly kind: 'fade'; readonly until: Micros; readonly seq: number };

function fadeInOf({ transition, commands }: PlayerAction & { kind: 'load' }): FadingIn | null {
  if (transition?.kind === 'crossfade') return { kind: 'crossfade', until: transition.duration };
  // `transition()` numbers the fade in before the old scene's fade out, so the number after the
  // last always belongs to a scene the stage has already dropped.
  const last = commands.at(-1);
  return last ? { kind: 'fade', until: last.start + last.duration, seq: last.seq + 1 } : null;
}

const NO_PUSH = { kind: 'steer', across: 0, forwards: 0 } as const;

/** What `advance` is waiting for. */
interface Waiting {
  readonly until: Micros;
  readonly done: () => void;
}

/** The stage's own error once its graphics have gone: the page has its own words, and a way back (#1669). */
const graphicsLost = (e: unknown) => e instanceof Error && e.name === 'GraphicsLost';

export class Playback {
  private readonly options: PlaybackOptions;
  private readonly player: ProductionPlayer;
  private readonly lookahead: Micros;
  private readonly listeners = new Set<(event: PlaybackEvent) => void>();
  private readonly stopListening: (() => void)[] = [];
  private scene: SceneId | null = null;
  /** The film time the scene playing started at. */
  private sceneStart: Micros = 0;
  /** How much of the stage's `missing()` the scene has reported, so a missing sound adds to it. */
  private missingReported = 0;
  /** The list item that wasn't there and stops the film: the runtime says so just before its error. */
  private stoppedBy: { readonly node: NodeId; readonly words: string } | null = null;
  /** The film time of the frame being worked on. */
  private film: Micros = 0;
  /** After a `load`, everything from the worker is the old scene's until `loaded`. */
  private awaitingLoaded = false;
  /** With `trace`: the blocks the scene has started, on its own clock, to name a refused one. */
  private started: { readonly node: NodeId; readonly at: Micros }[] = [];
  /** What the film's variables held as the scene playing began, and what it has changed since. */
  private filmAtStart: FilmValues;
  private filmChanges: VariableChange[] = [];
  /** Changes to the variables on the screen that the picture hasn't got to yet, in order. */
  private shownAhead: VariableChange[] = [];
  private readonly shownValues = new Map<NodeId, FilmValue>();
  /** A scene has begun, so the list is worked out even if nothing has changed. */
  private shownStale = true;
  /** The last list said (`shown`). */
  private onScreen: readonly ShownVariable[] = [];
  private waiting: Waiting | null = null;
  /** The question the worker has stopped at, on the scene's clock; `open` once the picture is there. */
  private asked: { readonly question: AskedQuestion; readonly at: Micros; open: boolean } | null =
    null;
  /** While running ahead with nobody there: up to when, if that's a time (`alone`). */
  private aloneTo: Micros | null = null;
  /**
   * Whether the scene's code is still running in the worker. A stop, a scene change or an
   * error ends it, and a stopped run never answers `advance`, so the picture carries on alone
   * (a fade out, the rest of a crossfade) until the next scene loads.
   */
  private running = false;
  private over = false;
  private saidEnded = false;
  private isPaused = false;
  private fadingIn: FadingIn | null = null;
  /** Running ahead without drawing (`alone`), so the viewer takes no part. */
  private isAhead = false;
  /** The keys and buttons the film has been told are down, and hasn't been told are let go. */
  private readonly keysDown = new Set<string>();
  private readonly buttonsDown = new Set<1 | 2>();
  /** Where the joystick is, for a scene that starts with it pushed: nothing more comes from it. */
  private push: ViewerControl & { readonly kind: 'steer' } = NO_PUSH;

  constructor(options: PlaybackOptions) {
    this.options = options;
    this.lookahead = options.lookahead ?? micros(0.1);
    this.player = new ProductionPlayer(options.production, {
      mode: options.mode,
      seed: options.seed,
      ...(options.from === undefined ? {} : { from: options.from }),
      ...(options.before === undefined ? {} : { before: options.before }),
      ...(options.viewerWait === undefined ? {} : { viewerWait: options.viewerWait }),
      ...(options.watched === undefined ? {} : { watched: options.watched }),
    });
    this.filmAtStart = filmValues(options.production.program, options.variables);
    this.stopListening.push(
      options.port.listen((message) => this.hear(message)),
      options.stage.onEvent((event) => this.event(event)),
    );
  }

  /**
   * The host has paused play, so a click or a key does nothing: nothing would show until Play, when
   * it would all happen at once (S6's find, 25 Dec 2026). A key let go still counts, or one held as
   * play paused would stay down. What the viewer is moving is let go, and stays where it is.
   */
  get paused(): boolean {
    return this.isPaused;
  }

  set paused(paused: boolean) {
    this.isPaused = paused;
    this.allowMoves();
    // Nothing the viewer holds goes on by itself afterwards (`EventRouter.rest`).
    if (paused && !this.over) this.options.port.post({ type: 'pause' });
  }

  /** Whether the viewer can move things now. The stage keeps the last answer, a load included. */
  private allowMoves(): void {
    const playing =
      this.scene !== null &&
      !this.over &&
      !this.isPaused &&
      !this.isAhead &&
      this.asked?.open !== true;
    this.options.stage.viewer.allow(this.options.viewer === true && playing);
  }

  /** Subscribes to what happens. Returns a function that stops listening. */
  on(listener: (event: PlaybackEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The scene playing, if any. */
  current(): SceneId | null {
    return this.scene;
  }

  ended(): boolean {
    return this.over;
  }

  /**
   * What the film's variables hold at `at` in the scene playing, on its clock. The runtime runs ahead
   * of the picture, so what it's done after `at` isn't in this.
   */
  filmAt(at: Micros): FilmValues {
    const values = { ...this.filmAtStart };
    for (const c of this.filmChanges) if (c.at <= at) values[c.variable] = c.value;
    return values;
  }

  /** The variables on the screen now, with their values where the picture is. */
  shown(): readonly ShownVariable[] {
    return this.onScreen;
  }

  /** The question on the screen, if there is one. */
  question(): AskedQuestion | null {
    return this.asked?.open ? this.asked.question : null;
  }

  /** The film time play is held at by a question, or `null`. */
  heldAt(): Micros | null {
    return this.asked?.open ? this.sceneStart + this.asked.at : null;
  }

  /**
   * The viewer's answer. Play goes on from `heldAt` at the next `frame`. `false`, and nothing changes,
   * if that question isn't being asked now or the answer doesn't fit it.
   */
  answer(id: number, value: Answer): boolean {
    const { asked, scene } = this;
    if (this.over || scene === null || !asked?.open || asked.question.id !== id) return false;
    if (!fitsQuestion(asked.question, value)) return false;
    this.options.port.post({ type: 'reply', id, value });
    this.emit({ kind: 'viewer', scene, at: this.sceneStart + asked.at });
    this.noQuestion();
    return true;
  }

  /** The question is answered, or its scene or the film is over. */
  private noQuestion(): void {
    const { asked, scene } = this;
    this.asked = null;
    if (!asked?.open || scene === null) return;
    this.allowMoves();
    this.emit({ kind: 'question', scene, question: null, at: this.sceneStart + asked.at });
  }

  /**
   * Running ahead without drawing (`fastForward`): nobody can answer up to film time `to`, or until
   * block `to.node` starts, so each question on the way gets its empty answer. `null` when that's
   * over. A film nobody is watching is always so.
   */
  alone(to: Micros | { readonly node: NodeId } | null): void {
    const wasAhead = this.isAhead;
    this.isAhead = to !== null;
    this.allowMoves();
    if (this.asks) {
      this.aloneTo = typeof to === 'number' ? to : null;
      this.options.port.post(
        to === null
          ? { type: 'viewer', there: true }
          : { type: 'viewer', there: false, ...(typeof to === 'number' ? {} : { from: to.node }) },
      );
    }
    if (wasAhead && !this.isAhead) this.givePush();
  }

  /** Whether anybody can answer the film's questions. */
  private get asks(): boolean {
    return this.options.viewer === true && isInteractive(this.options.production);
  }

  /** Loads the first scene, at film time 0. */
  async start(): Promise<void> {
    if (this.asks) this.options.port.post({ type: 'viewer', there: true });
    await this.orBroke(this.perform(this.player.start()));
  }

  /**
   * Moves the film to time `t`: runs the runtime to the scene's time plus the lookahead, then
   * the stage to the scene's time, then lets the player act. Call it every frame live, or once
   * per frame when exporting. If a scene ends here, the next one starts at `t` and is drawn too.
   * At a question, the picture stops there however late `t` is (`heldAt`).
   */
  async frame(t: Micros): Promise<void> {
    await this.orBroke(this.moveTo(t));
  }

  private async moveTo(t: Micros): Promise<void> {
    this.film = t;
    for (let loads = 0; loads < 8 && !this.over && this.scene !== null; loads++) {
      let sceneTime = Math.max(0, t - this.sceneStart);
      // Past a question the worker runs nothing, and says nothing, until there's an answer.
      if (this.running && !this.asked) {
        let until = sceneTime + this.lookahead;
        // Somebody is there from `aloneTo` on, so a question at that very moment is theirs.
        if (this.aloneTo !== null) {
          const there = this.aloneTo - this.sceneStart;
          if (sceneTime < there) until = Math.min(until, there - 1);
          else {
            if (there > 0) await this.run(there - 1);
            this.alone(null);
          }
        }
        await this.run(until);
      }
      if (this.over) return;
      if (this.asked && this.asked.at < sceneTime) {
        sceneTime = this.asked.at;
        this.film = this.sceneStart + sceneTime;
      }
      this.options.stage.seek(sceneTime);
      const before = this.scene;
      const startedAt = this.sceneStart;
      await this.perform(this.player.now(sceneTime));
      // A new scene started at `t`: draw its first moment in this frame as well.
      if (this.scene === before && this.sceneStart === startedAt) {
        this.showVariables(sceneTime);
        this.openQuestion(sceneTime);
        return;
      }
    }
  }

  /** The picture is at `sceneTime`: the variables on the screen say what they hold there. */
  private showVariables(sceneTime: Micros): void {
    if (!this.asks || this.over) return;
    let passed = 0;
    for (const c of this.shownAhead) {
      if (c.at > sceneTime) break;
      this.shownValues.set(c.variable, c.value);
      passed++;
    }
    if (passed === 0 && !this.shownStale) return;
    this.shownStale = false;
    this.shownAhead.splice(0, passed);
    const { program, scenes } = this.options.production;
    const method = scenes.find((s) => s.id === this.scene)?.method;
    const type = program.types.find((t) => t.methods.some((m) => m.id === method));
    const shown: ShownVariable[] = [];
    for (const { id, shown: words } of [...(program.variables ?? []), ...(type?.fields ?? [])]) {
      const value = this.shownValues.get(id);
      if (words !== undefined && value !== undefined) shown.push({ id, words, value });
    }
    this.say(shown);
  }

  private say(shown: readonly ShownVariable[]): void {
    const before = this.onScreen;
    if (
      shown.length === before.length &&
      shown.every((v, i) => v.id === before[i]!.id && v.value === before[i]!.value)
    )
      return;
    this.onScreen = shown;
    this.emit({ kind: 'shown', shown });
  }

  /**
   * A question holds the scene's clock, and with it a fade that brings the scene in: at its first
   * moment that would be asked over black, or over the scene before. So the fade is over now, and
   * it doesn't start again after the answer.
   */
  private seeWhole(sceneTime: Micros): void {
    const { fadingIn } = this;
    if (!fadingIn || sceneTime >= fadingIn.until) return;
    this.fadingIn = null;
    if (fadingIn.kind === 'crossfade') this.options.stage.endCrossfade();
    else {
      const { seq } = fadingIn;
      this.options.stage.schedule([
        {
          kind: 'fade',
          seq,
          object: SCENE,
          start: sceneTime,
          duration: 0,
          style: 'beginAndEndAbruptly',
          to: 0,
        },
      ]);
    }
    this.options.stage.seek(sceneTime);
  }

  /** The picture is at `sceneTime`: a question there is asked now. */
  private openQuestion(sceneTime: Micros): void {
    const { asked, scene } = this;
    if (!asked || asked.open || scene === null || this.over || sceneTime < asked.at) return;
    asked.open = true;
    this.seeWhole(sceneTime);
    this.allowMoves();
    this.emit({
      kind: 'question',
      scene,
      question: asked.question,
      at: this.sceneStart + asked.at,
    });
  }

  /**
   * The joystick or one of its buttons, now. While the next scene loads, nothing hears it, but where
   * the joystick is then is kept, so letting go is never missed.
   */
  control(act: ViewerControl): void {
    if (act.kind === 'steer' && !(this.held() && isPress({ ...act, at: 0 }))) this.push = act;
    this.event({ ...act, at: Math.max(0, this.film - this.sceneStart) });
  }

  /**
   * The scene goes on with the joystick as it is, as with a key that's held: nothing more may come
   * from it. That's the viewer taking part, so the scene isn't as it was measured either.
   */
  private givePush(): void {
    if (isPress({ ...this.push, at: 0 })) this.control(this.push);
  }

  /** The film is paused, or at a question. */
  private held(): boolean {
    return this.paused || this.asked?.open === true;
  }

  /** A click or a key, for the runtime's listeners. The stage's own events come here too. */
  event(event: StageEvent): void {
    // Even while a scene loads and hears nothing: it starts with what's still down.
    if (event.kind === 'keyRelease') this.keysDown.delete(event.key);
    if (event.kind === 'buttonRelease') this.buttonsDown.delete(event.button);
    if (this.over || this.awaitingLoaded || this.scene === null) return;
    if (this.held() && isPress(event)) return;
    // The way there is the film's own: what's done meanwhile isn't meant for it.
    if (this.isAhead && VIEWER_ACTS.includes(event.kind)) return;
    // Once its code has stopped, a press is for the next scene, if it's held until then.
    if (this.running && event.kind === 'key') this.keysDown.add(event.key);
    if (this.running && event.kind === 'button') this.buttonsDown.add(event.button);
    // The program hears only what something is dropped on, never that it's being moved (spec 23).
    if (event.kind !== 'drag') this.options.port.post({ type: 'event', event });
    if (VIEWER_ACTS.includes(event.kind))
      this.emit({ kind: 'viewer', scene: this.scene, at: this.sceneStart + event.at });
  }

  /**
   * Stops at once, from outside: the learner's Stop, or the studio when the code changes. The
   * scene's set-up is loaded again, so the stage is exactly as it started (WP7.4).
   */
  async stop(): Promise<void> {
    if (this.over) return;
    this.noQuestion();
    this.over = true;
    this.running = false;
    this.allowMoves();
    this.options.port.post({ type: 'stop' });
    this.release();
    const setup = this.options.production.scenes.find((s) => s.id === this.scene)?.setup;
    if (setup) await this.options.stage.load(setup);
    this.finish(true);
  }

  /**
   * Stops listening to the worker and the stage, and ends the worker if `terminate` was given:
   * for when the learner leaves the Production stage or the Screening room.
   *
   * Dispose of a run before starting another on the same stage: this switches the viewer's moves off,
   * which are the stage's (`allowMoves`), so afterwards it would stop the new run's (S3, on #1435).
   */
  dispose(): void {
    for (const stop of this.stopListening.splice(0)) stop();
    this.listeners.clear();
    this.asked = null;
    if (!this.over) {
      this.over = true;
      this.allowMoves();
    }
    this.release();
    this.options.terminate?.();
  }

  /** Play is over: says so once, whichever way it ended. */
  private finish(stopped: boolean): void {
    this.noQuestion();
    this.over = true;
    if (this.saidEnded) return;
    this.saidEnded = true;
    this.allowMoves();
    // At the film's own end the last scores stay, with the last picture.
    if (stopped) this.say([]);
    this.emit({ kind: 'ended', stopped });
  }

  private emit(event: PlaybackEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  /** Runs the scene's code to `until`, but not past where the player lets it. */
  private async run(until: Micros): Promise<void> {
    await this.advance(Math.min(until, this.player.runsTo() ?? until));
  }

  /** Runs the runtime to scene time `until`, and waits until it has sent everything up to there. */
  private advance(until: Micros): Promise<void> {
    if (this.over) return Promise.resolve();
    return new Promise((done) => {
      this.waiting = { until, done };
      this.options.port.post({ type: 'advance', until });
    });
  }

  private release(): void {
    const waiting = this.waiting;
    this.waiting = null;
    waiting?.done();
  }

  /**
   * Handles `message`. What it throws would reach nobody who waits for this, as a port only delivers,
   * so a fault in the stage that isn't a `StageError` ends play here, or the Screening room would get
   * the film ready for ever (S4, 30 Dec).
   */
  private hear(message: FromRuntime): void {
    try {
      this.handle(message);
    } catch (e) {
      const at =
        message.type === 'commands' ? message.commands[0]?.start : 'at' in message && message.at;
      this.broke(e, typeof at === 'number' ? at : this.reached());
    }
  }

  /**
   * What the page asks for. A fault in it ends play as well, so whoever waits goes on: a film opens
   * and plays up to there, and an export says why it can't be made.
   */
  private async orBroke(work: Promise<void>): Promise<void> {
    try {
      await work;
    } catch (e) {
      if (graphicsLost(e)) throw e;
      this.broke(e, this.reached());
    }
  }

  /** How far into its scene play is. */
  private reached(): Micros {
    return Math.max(0, this.film - this.sceneStart);
  }

  /**
   * Ends play for a fault of StoryStage's own, `at` in the scene, and gives it to the page's problem
   * log. Once play is over it's nobody's: a load is refused when the learner leaves meanwhile (S1).
   */
  private broke(e: unknown, at: Micros): void {
    if (this.over) return;
    const error = { code: 'internal', node: null, at, detail: String(e) } as const;
    this.fail({ type: 'error', error }, e);
    if (typeof reportError === 'function') reportError(e);
  }

  private handle(message: FromRuntime): void {
    if (this.awaitingLoaded) {
      if (message.type === 'loaded') {
        this.awaitingLoaded = false;
        if (this.keysDown.size + this.buttonsDown.size > 0)
          this.options.port.post({
            type: 'held',
            keys: [...this.keysDown],
            buttons: [...this.buttonsDown],
          });
        this.givePush();
      }
      // A load the runtime refused never sends `loaded`.
      else if (message.type === 'error' && message.error.code === 'protocol') this.fail(message);
      return;
    }
    const scene = this.scene;
    if (scene === null) return;
    switch (message.type) {
      case 'commands':
        if (!this.schedule(message.commands)) break;
        this.reportMissingSounds(scene, message.commands);
        this.player.runtime(message);
        if (message.commands.length > 0)
          this.emit({ kind: 'commands', scene, commands: message.commands });
        if (this.waiting && message.until >= this.waiting.until) this.release();
        break;
      case 'ask':
        this.tellStage(message);
        break;
      case 'question': {
        const { id, node, at, question } = message;
        this.asked = { question: { ...question, id, node }, at, open: false };
        this.release();
        break;
      }
      case 'variables':
        this.filmChanges.push(...message.changes);
        this.shownAhead.push(...message.changes);
        break;
      case 'shown':
        this.shownAhead.push(...message.changes);
        break;
      case 'noItem': {
        const { noItem } = message;
        const { program } = this.options.production;
        const words = noItemWords(noItem, listNameAt(program, noItem.node));
        if (noItem.did === 'stopped') this.stoppedBy = { node: noItem.node, words };
        else {
          const at = this.sceneStart + noItem.at;
          this.emit({ kind: 'noItem', scene, noItem: { ...noItem, at }, words });
        }
        break;
      }
      case 'watch':
        this.options.stage.watch(message.watches);
        break;
      case 'ran':
        for (const b of message.blocks) this.started.push(b);
        this.emit({
          kind: 'ran',
          scene,
          blocks: message.blocks.map((b) => ({ node: b.node, at: this.sceneStart + b.at })),
        });
        break;
      case 'highlight':
        this.emit({ kind: 'running', nodes: message.running, at: this.sceneStart + message.at });
        break;
      case 'finished':
        this.tellPlayer(scene, message);
        this.emit({ kind: 'finished', scene, at: this.sceneStart + message.at });
        break;
      case 'sceneChange':
        this.running = false;
        this.tellPlayer(scene, message);
        this.release();
        break;
      case 'error':
        this.fail(message);
        break;
      default:
    }
  }

  /** Passes `message` to the player, and says when the scene's own blocks are done if it settled that. */
  private tellPlayer(scene: SceneId, message: FromRuntime): void {
    const before = this.player.ownEnd();
    this.player.runtime(message);
    const own = this.player.ownEnd();
    if (own !== null && own !== before)
      this.emit({ kind: 'own', scene, at: this.sceneStart + own });
  }

  /**
   * Gives the stage `commands`. A command the stage refuses (a block it can't do yet, such as
   * spreading wings) stops play in plain words, as a runtime error does (6.3), so a run that
   * measures or checks the film ends instead of waiting for ever (S1, 3 Dec). `false` if refused.
   */
  private schedule(commands: readonly StageCommand[]): boolean {
    const { stage } = this.options;
    try {
      stage.schedule(commands);
      return true;
    } catch (e) {
      if (!(e instanceof StageError)) throw e;
      // The stage takes a list whole or not at all, so one at a time finds the one it refused.
      // That does schedule the ones before it: harmless, since play ends at once and the next run
      // loads afresh. A refused command's place in the StageError, or a stage call that only
      // checks, would avoid it (S1's note on #955; a follow-up with S3).
      let refused: StageCommand | undefined;
      for (const c of commands) {
        try {
          stage.schedule([c]);
        } catch (one) {
          if (!(one instanceof StageError)) throw one;
          refused = c;
          break;
        }
      }
      const at = refused?.start ?? 0;
      this.fail({
        type: 'error',
        error: {
          code: 'stage',
          node: this.blockOf(refused),
          at,
          stageCode: e.code,
          detail: e.message,
        },
      });
      return false;
    }
  }

  /**
   * The block a command came from: its own `node` if it carries one, or else the one block a
   * traced run says started at its time. `null` when that isn't certain.
   */
  private blockOf(command: StageCommand | undefined): NodeId | null {
    if (!command) return null;
    if ('node' in command && command.node) return command.node;
    const there = this.started.filter((b) => b.at === command.start);
    return there.length === 1 ? there[0]!.node : null;
  }

  private tellStage(message: FromRuntime & { type: 'ask' }): void {
    let reply: ToRuntime;
    try {
      reply = { type: 'answer', id: message.id, result: this.options.stage.answer(message.query) };
    } catch (e) {
      if (!(e instanceof StageError)) throw e;
      reply = { type: 'answer', id: message.id, result: { kind: 'error', code: e.code } };
    }
    this.options.port.post(reply);
  }

  private fail(message: FromRuntime & { type: 'error' }, cause?: unknown): void {
    const scene = this.scene;
    const { error } = message;
    const why = this.stoppedBy?.node === error.node ? this.stoppedBy : null;
    if (scene !== null)
      this.emit({
        kind: 'error',
        scene,
        error,
        // Which item isn't there is something to put right, and a newer film can't be, here.
        words: isNewer(this.options.production)
          ? errorWords(error, true)
          : (why?.words ?? errorWords(error)),
        ...(cause === undefined ? {} : { cause }),
      });
    this.running = false;
    // The player stops and ends; its `stop` goes to a worker that has already stopped.
    void this.perform(this.player.runtime(message));
    this.over = true;
    this.release();
    this.finish(false);
  }

  private async perform(actions: readonly PlayerAction[]): Promise<void> {
    for (const action of actions) {
      switch (action.kind) {
        case 'load':
          await this.load(action);
          break;
        case 'preload':
          // Only a hint, so not waited for. The stage never rejects one; if it did, the `load`
          // that follows reports a model it can't have.
          this.options.stage.preload(action.setup).catch(() => undefined);
          break;
        case 'stageCommands':
          this.schedule(action.commands);
          break;
        case 'crossfade':
          this.emit({
            kind: 'crossfade',
            from: action.from,
            to: action.to,
            duration: action.duration,
          });
          break;
        case 'stop':
          this.noQuestion();
          this.running = false;
          this.options.port.post({ type: 'stop' });
          this.release();
          break;
        case 'next':
          this.over = true;
          this.emit({ kind: 'next', scene: action.scene, heading: action.heading });
          this.finish(false);
          break;
        case 'fault':
          // The player sends `end` straight after, which ends play.
          this.emit({ kind: 'fault', code: action.code, message: action.message });
          break;
        case 'end':
          this.finish(false);
          break;
      }
    }
  }

  private async load(action: PlayerAction & { kind: 'load' }): Promise<void> {
    const { stage, port, production } = this.options;
    this.awaitingLoaded = true;
    this.noQuestion();
    const fade = action.transition?.kind === 'crossfade' ? action.transition.duration : null;
    try {
      await stage.load(action.setup, fade === null ? undefined : { crossfade: fade });
    } catch (e) {
      if (graphicsLost(e)) throw e;
      // A model or backdrop the stage can't find: play stops here, in plain words (6.3).
      this.scene = action.scene;
      this.sceneStart = this.film;
      this.awaitingLoaded = false;
      if (!(e instanceof StageError)) throw e;
      this.fail({
        type: 'error',
        error: { code: 'stage', node: null, at: 0, stageCode: e.code, detail: e.message },
      });
      return;
    }
    // The scene before may have run past its end, by the lookahead: only what it did by then counts.
    if (action.transition !== null) this.filmAtStart = this.filmAt(this.player.endedAt());
    this.filmChanges = [];
    this.shownAhead = [];
    this.shownStale = true;
    this.shownValues.clear();
    for (const [id, value] of Object.entries(this.filmAtStart))
      this.shownValues.set(id as NodeId, value);
    this.scene = action.scene;
    this.sceneStart = this.film;
    this.fadingIn = fadeInOf(action);
    this.started = [];
    this.allowMoves();
    if (!this.schedule(action.commands)) {
      this.awaitingLoaded = false;
      return;
    }
    port.post({
      type: 'load',
      protocol: RUNTIME_PROTOCOL,
      program: playedProgram(production),
      scene: action.setup,
      entry: action.entry,
      seed: action.seed,
      chance: action.chance,
      disabled: this.options.disabled ?? [],
      scenes: action.scenes,
      sounds: soundLengths(production, this.options.shelf),
      variables: this.filmAtStart,
    });
    port.post({
      type: 'start',
      mode: this.options.trace ? { kind: 'fixed', trace: true } : { kind: 'fixed' },
    });
    this.running = true;
    this.emit({
      kind: 'scene',
      scene: action.scene,
      transition: action.transition,
      at: this.film,
      variables: this.filmAtStart,
    });
    const missing = stage.missing();
    this.missingReported = missing.length;
    if (missing.length > 0) this.emit({ kind: 'missing', scene: action.scene, missing });
  }

  /**
   * A missing sound joins the stage's `missing()` when its command is scheduled, after the
   * load: says the whole list again when one arrives, so the last report has everything.
   */
  private reportMissingSounds(scene: SceneId, commands: readonly StageCommand[]): void {
    if (!commands.some((c) => c.kind === 'sound' && c.missing)) return;
    const missing = this.options.stage.missing();
    if (missing.length <= this.missingReported) return;
    this.missingReported = missing.length;
    this.emit({ kind: 'missing', scene, missing });
  }
}
