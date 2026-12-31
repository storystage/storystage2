/**
 * Rehearse (`07-ux.md` section 7.4; WP7.4): one scene played live on the Production stage's
 * scene view, from its set-up, with WP6.4's controls. This joins S2's driver (`Playback`, in
 * `rehearse` mode), its `LiveClock` and a runtime worker; the scene view draws and the Code editor
 * highlights from its state. Rehearse never changes the set-up: Stop loads it again.
 */
import { logProblem } from '@storystage/diagnostics';
import type { NodeId } from '@storystage/ast';
import type * as Export from '@storystage/export';
import {
  LiveClock,
  Playback,
  fastForward,
  type AskedQuestion,
  type ShownVariable,
  type Missing,
  type PlaybackEvent,
  type RuntimeWorker,
  type ShelfLength,
  type ViewerControl,
} from '@storystage/playback';
import { waitsForViewer, type Production, type SceneId } from '@storystage/production';
import type { Answer } from '@storystage/runtime';
import type { LiveSounds } from '@storystage/sound';
import type { Stage } from '@storystage/stage';
import type { PlayedScene } from '../lengths/sceneLengths.ts';
import { speakLines } from '../speech/speakLines.ts';
import { TimingRecorder, type RunTiming } from './runTiming.ts';

/** Every run of a scene plays the same way (WP6.5), as the Screening room's does. */
export const REHEARSE_SEED = 1;

export interface RehearsalState {
  /**
   * `idle` before the first run and after Stop (the set-up showing); `playing` and `paused` while
   * it runs; `ended` when the scene finished, went to another scene or stopped at an error, with
   * its last picture still showing until Stop or Restart.
   */
  readonly status: 'idle' | 'starting' | 'playing' | 'paused' | 'ended';
  readonly speed: number;
  /** The blocks running now, for the Code editor's `rehearse` highlight. */
  readonly running: readonly NodeId[];
  /** The error the run stopped at, in plain words, at its block when it has one. */
  readonly error: { readonly node: NodeId | null; readonly words: string } | null;
  /**
   * What blocks did about a list's items that aren't there (27.9), in D's words, in order: one
   * for each block. The film plays on, so they're kept after Stop, until the next run.
   */
  readonly noItems: readonly { readonly node: NodeId; readonly words: string }[];
  /** The run reached a block that goes to another scene: that scene's heading. */
  readonly next: string | null;
  /**
   * What the scene asks the viewer now (spec 22, section 7). The run is held there, still
   * `playing`, until `answer`.
   */
  readonly question: AskedQuestion | null;
  /** The variables on the screen now (spec 22, 2.1). None once the scene is stopped. */
  readonly shown: readonly ShownVariable[];
  /** What the scene names that this device couldn't find: shown as stand-ins. */
  readonly missing: readonly Missing[];
  /** "Rehearse to here" went to a block that never ran. */
  readonly notReached: boolean;
  /** Every block that has started in this run (the driver's `ran` trace): frames it reached. */
  readonly ran: ReadonlySet<NodeId>;
  /** The run got to the scene's end: finished, or went on to the next scene. Not stopped, no error. */
  readonly reachedEnd: boolean;
  /** What the scene's objects are saying or thinking now, in the set-up's order: the captions. */
  readonly speech: readonly Said[];
  /**
   * This run's timing so far, for the Sound view's ruler (section 7.7): how long the scene ran and
   * where each speak line and sound played. `null` before a run; after Stop, kept only if the run
   * was whole, so it can still be read once Stop has put the set-up back.
   */
  readonly timing: RunTiming | null;
  /**
   * The timing's `played`, once the picture is at the end of the scene's own blocks: for "now 7 s"
   * (0097). The driver runs ahead of the picture, and a click before then can take it back. It's
   * there before a scene that waits for the viewer is stopped; gone after Stop.
   */
  readonly played: PlayedScene | null;
}

/** A line on the stage now: said, or thought (shown so it doesn't read as speech). */
export interface Said {
  readonly text: string;
  readonly thought: boolean;
  /**
   * Who says it, in capitals, as the film's captions name them (spec 06 section 4.4): a speak
   * line's own script character, else a dialogue line's in this scene with the same words, else
   * the object's name.
   */
  readonly who: string;
}

export const IDLE: RehearsalState = {
  status: 'idle',
  speed: 1,
  running: [],
  error: null,
  noItems: [],
  next: null,
  question: null,
  shown: [],
  missing: [],
  notReached: false,
  ran: new Set(),
  reachedEnd: false,
  speech: [],
  timing: null,
  played: null,
};

export interface RehearsalOptions {
  readonly production: Production;
  readonly scene: SceneId;
  readonly stage: Stage;
  readonly startWorker: () => RuntimeWorker;
  /**
   * Keeps the picture as it is (`true`), then lets it draw again (`false`): while Rehearse to here
   * runs ahead, and while a frame waits for the scene's code (`tick`). Each `true` has its `false`.
   */
  readonly hold?: (held: boolean) => void;
  /** Milliseconds, for the clock: `performance.now()` unless a test gives another. */
  readonly wall?: () => number;
  /**
   * Speak lines' voices (spec 06 section 4.5): told each block that starts, so a speak line
   * sounds as its block starts, and told to stop on Stop, pause, restart and leaving.
   */
  readonly speaker?: Speaker;
  /**
   * The film's music and sounds (decision 0076; S3's `LiveSounds`), made on the first Rehearse,
   * as the learner's press lets audio start, and kept for every run after. `null` with no audio.
   */
  readonly sounds?: () => RehearsalSounds | null;
  /**
   * Makes or wakes the audio, within the learner's press: Safari leaves audio made or resumed
   * after an `await` suspended, so Rehearse, Rehearse to here and Play call it before any (S3).
   */
  readonly wake?: () => void;
  /**
   * Backstage's sound shelf (`ModelSourceHandle.shelf`), read as each run starts, since it opens
   * after the view is made: a shelf sound a block plays lasts its length and isn't missing.
   */
  readonly shelf?: () => readonly ShelfLength[];
  /**
   * What the film's own variables hold as the scene begins, by id, read as each run starts: the
   * values the learner tries it with (spec 22 section 2). Never saved as their start values.
   */
  readonly variables?: () => Readonly<Record<string, unknown>>;
}

/** What Rehearse tells the film's music and sounds: each scene, its commands, play and pause. */
export type RehearsalSounds = Pick<
  LiveSounds,
  'prepare' | 'scene' | 'play' | 'commands' | 'speech' | 'pause' | 'end' | 'dispose'
>;

/** What Rehearse needs of the studio's voices. */
export interface Speaker {
  /** A block started, `delay` seconds before the picture gets there. */
  start(node: NodeId, delay: number): void;
  stop(): void;
  /** A block's speak line has its sound, so it's heard: the music goes down under it. */
  voiced?(node: NodeId): boolean;
}

/**
 * One scene's rehearsals, for as long as the production and scene stay the same: the studio makes
 * a new one (stopping this) when the code changes. Call `tick` every frame.
 */
export class Rehearsal {
  private readonly options: RehearsalOptions;
  private playback: Playback | null = null;
  private clock: LiveClock;
  private busy = false;
  private holding = false;
  /** Set while Rehearse to here runs ahead: no line sounds. */
  private quiet = false;
  private current: RehearsalState = IDLE;
  /** The run's timing, as it goes. */
  private recorder: TimingRecorder | null = null;
  private readonly listeners = new Set<() => void>();
  /** The music and sounds, once the first run has made them (`null`: none on this device). */
  private sounds: RehearsalSounds | null | undefined;
  /** Each run's number: events from a run that was replaced are ignored. */
  private run = 0;
  /**
   * The set-up's load in flight, if any. A run waits for it: two loads at once on one stage leave
   * the first one's scene disposed before it was ready, and Babylon then never says it's ready, so
   * the run would stay at `starting` (S2's finding, 18 Nov).
   */
  private setupLoad: Promise<void> | null = null;
  private disposed = false;
  /**
   * The export's caption naming, loaded as the first run starts: `@storystage/export` also holds
   * the film encoder, which the scene view mustn't load as it opens (S7's review of #909).
   */
  private captionsFor: typeof Export.captionsFor | null = null;
  /** Each line's speaker, once named: speech is read every frame, the script only once a line. */
  private readonly named = new Map<string, string>();

  constructor(options: RehearsalOptions) {
    this.options = options;
    this.clock = new LiveClock(options.wall);
  }

  get state(): RehearsalState {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /**
   * Where the run is in the scene, in seconds, for the Sound view's playhead (07-ux section 7.7):
   * read each frame, not kept in `state`, so nothing redraws for it. A run covers its one scene
   * from 0.
   */
  time(): number {
    return this.clock.time() / 1_000_000;
  }

  /** Whether a run is going, paused or not: what the code changing would stop. */
  get active(): boolean {
    return ['starting', 'playing', 'paused'].includes(this.current.status);
  }

  /** Plays the scene from its set-up, from the start. */
  async start(): Promise<void> {
    this.options.wake?.();
    const run = await this.begin();
    // A scene that wouldn't load has ended, and said why.
    if (run === null || this.playback?.ended()) return;
    this.go();
    this.set({ status: 'playing' });
  }

  /** The clock and what's heard go on from the picture, unless a question holds them. */
  private go(): void {
    if (this.current.question) return;
    this.clock.play();
    this.playSounds();
  }

  /**
   * The learner's answer to the question with this `id`, and the run goes on, or will on Play.
   * `false`, and it goes on asking, if the answer doesn't fit or that isn't what's asked now.
   */
  answer(id: number, value: Answer): boolean {
    return this.playback?.answer(id, value) ?? false;
  }

  /** What the viewer does with the joystick and its two buttons (spec 22, section 5.2). */
  control(act: ViewerControl): void {
    this.playback?.control(act);
  }

  /**
   * Rehearse to here: plays from the start without drawing until `node` runs, then pauses there.
   * A block that never runs leaves the run paused where play ended, and says so.
   */
  async toHere(node: NodeId): Promise<void> {
    this.options.wake?.();
    const run = await this.begin();
    if (run === null || !this.playback) return;
    const playback = this.playback;
    this.busy = true;
    // Running ahead without drawing speaks nothing either: the run pauses at the block.
    this.quiet = true;
    playback.paused = true;
    this.holdPicture(true);
    try {
      const { at, reached } = await fastForward(playback, 0, { node });
      if (run !== this.run) return;
      this.clock.setTime(at);
      this.hear();
      this.pastOwn();
      // Play may have ended first (the block never ran, or an error): its last picture stays.
      this.set(
        playback.ended() ? { notReached: !reached } : { status: 'paused', notReached: !reached },
      );
    } finally {
      this.quiet = false;
      if (run === this.run) {
        this.busy = false;
        this.holdPicture(false);
      }
    }
  }

  pause(): void {
    if (this.current.status !== 'playing') return;
    this.options.speaker?.stop();
    this.clock.pause();
    if (this.playback) this.playback.paused = true;
    this.sounds?.pause();
    this.set({ status: 'paused' });
  }

  play(): void {
    if (this.current.status !== 'paused') return;
    // Safari may have suspended the audio since (a call, Siri): Play is the next press.
    this.options.wake?.();
    if (this.playback) this.playback.paused = false;
    this.go();
    this.set({ status: 'playing', notReached: false });
  }

  setSpeed(speed: number): void {
    this.clock.setSpeed(speed);
    // Music and sounds keep pace with the picture (the owner's choice, 27 Nov); paused, from Play.
    if (this.current.status === 'playing' && !this.current.question) this.playSounds();
    this.set({ speed });
  }

  /** Moves the picture on: call it every frame. Does nothing unless a run is playing. */
  async tick(): Promise<void> {
    if (this.current.status !== 'playing' || !this.playback) return;
    // A late frame: the picture isn't drawn again until it's there, as in the Screening room. Each
    // answer the scene's code asks of the stage would wait for a picture that shows nothing new.
    if (this.busy) return this.holdPicture(true);
    if (this.current.question) return;
    this.busy = true;
    const run = this.run;
    try {
      await this.playback.frame(this.clock.time());
      if (run !== this.run) return;
      this.hear();
      this.pastOwn();
    } finally {
      if (run === this.run) {
        this.busy = false;
        this.holdPicture(false);
      }
    }
  }

  /** Stop, which always works (6.3): the run ends and the set-up shows again, as it was. */
  async stop(): Promise<void> {
    const playback = this.playback;
    // A scene waiting for the viewer, stopped once it has done everything: a whole run.
    if (this.active && this.recorder?.stopped(this.clock.time()))
      this.set({ timing: this.recorder.timing });
    this.end();
    if (playback && !playback.ended()) {
      // The driver loads the set-up again; its first moment is drawn here.
      await playback.stop();
      this.options.stage.seek(0);
    } else await this.showSetup();
    playback?.dispose();
    const timing = this.current.timing?.whole ? this.current.timing : null;
    const { speed, noItems } = this.current;
    this.set({ ...IDLE, speed, noItems, timing });
  }

  /** Lets the worker go: for when the scene view closes. The stage is the view's to dispose. */
  dispose(): void {
    this.disposed = true;
    this.end();
    this.sounds?.dispose();
    this.playback?.dispose();
    this.playback = null;
    this.listeners.clear();
  }

  /**
   * The scene's set-up on the stage, its first moment drawn. Once a run has begun it leaves the
   * stage to the run, which loads the set-up itself.
   */
  async showSetup(): Promise<void> {
    if (this.active) return;
    const { production, scene, stage } = this.options;
    const setup = production.scenes.find((s) => s.id === scene)?.setup;
    if (!setup) return;
    const loading = stage.load(setup).then(() => {
      // A run that began while this loaded draws its own first moment, and once this is disposed
      // the stage is another scene's, which may be playing.
      if (!this.active && !this.disposed) stage.seek(0);
    });
    this.setupLoad = loading;
    try {
      await loading;
    } finally {
      if (this.setupLoad === loading) this.setupLoad = null;
    }
  }

  /** A fresh run, loaded and started but with the clock still at 0. `null` if it was replaced. */
  private async begin(): Promise<number | null> {
    this.playback?.dispose();
    this.playback = null;
    this.end();
    const run = ++this.run;
    const speed = this.current.speed;
    this.set({ ...IDLE, speed, status: 'starting' });
    // Its failure is the scene view's to report; the run loads the set-up again anyway.
    await this.setupLoad?.catch(() => undefined);
    if (run !== this.run) return null;
    const { production, scene, stage, startWorker, shelf, variables } = this.options;
    const worker = startWorker();
    const playback = new Playback({
      ...(shelf ? { shelf: shelf() } : {}),
      ...(variables ? { variables: variables() } : {}),
      production,
      stage,
      port: worker.port,
      terminate: worker.terminate,
      mode: 'rehearse',
      viewer: true,
      seed: REHEARSE_SEED,
      from: scene,
      // Every block's exact start (`ran`): Rehearse to here finds a block over in an instant.
      trace: true,
    });
    this.playback = playback;
    const timing = new TimingRecorder(
      scene,
      speakLines(production),
      waitsForViewer(production.program, production, scene),
    );
    this.recorder = timing;
    playback.on((event) => {
      if (run !== this.run) return;
      // First, so a run that has just ended says how long it was.
      if (timing.hear(event)) this.set({ timing: timing.timing });
      this.event(event);
    });
    this.clock = new LiveClock(this.options.wall);
    this.clock.setSpeed(speed);
    // The scene's music and sounds are read while the run starts; one that's late starts part-way.
    if (this.sounds === undefined) this.sounds = this.options.sounds?.() ?? null;
    const reading = this.sounds
      ?.prepare([scene])
      .catch((e: unknown) => logProblem('The scene’s sounds could not be read.', e));
    const naming = this.captionsFor
      ? null
      : import('@storystage/export').then(
          (m) => void (this.captionsFor = m.captionsFor),
          (e: unknown) => logProblem('Rehearse’s captions can’t name who speaks.', e),
        );
    // The script may have changed since the last run.
    this.named.clear();
    await Promise.all([playback.start(), reading, naming]);
    return run === this.run ? run : null;
  }

  /** Music and sounds from where the picture is, at its speed. */
  private playSounds(): void {
    this.sounds?.play(this.clock.time() / 1_000_000, this.clock.speed);
  }

  /** What's being said now, from the stage, when it has changed. */
  private hear(): void {
    const { production, scene, stage } = this.options;
    const objects = production.scenes.find((s) => s.id === scene)?.setup.objects ?? [];
    const speech: Said[] = [];
    for (const o of objects) {
      const said = stage.speech(o.id);
      if (!said?.text) continue;
      const bubble = said.bubble === 'caption' ? 'caption' : 'say';
      const key = JSON.stringify([o.id, bubble, said.line ?? '', said.text]);
      // The export's own naming, so Rehearse, the rough cut and the film say the same name.
      const [caption] = this.named.has(key)
        ? []
        : (this.captionsFor?.(
            [
              {
                scene,
                object: o.id,
                text: said.text,
                // Named as said, for the name alone: the film's caption marks a thought "(thinks)",
                // but Rehearse shows it in its own bubble.
                kind: bubble,
                ...(said.line === undefined ? {} : { line: said.line }),
                start: 0,
                duration: 0,
              },
            ],
            production.script,
          ) ?? []);
      const who =
        this.named.get(key) ??
        caption?.text.slice(0, caption.text.indexOf(':')) ??
        o.id.toUpperCase();
      if (caption) this.named.set(key, who);
      speech.push({ text: said.text, thought: said.bubble === 'think', who });
    }
    const before = this.current.speech;
    const same = (a: Said, b: Said | undefined) =>
      a.text === b?.text && a.thought === b.thought && a.who === b.who;
    if (speech.length !== before.length || speech.some((s, i) => !same(s, before[i])))
      this.set({ speech });
  }

  /** Once the picture is at the end of the scene's own blocks, or the run has `ended`. */
  private pastOwn(ended = false): void {
    const played = this.recorder?.timing.played;
    if (!played || this.current.played) return;
    if (ended || this.clock.time() >= played.scene.own)
      this.set({ played: { film: this.options.production, ...played } });
  }

  /** Ends the run that's going, without touching the stage. */
  private end(): void {
    this.options.speaker?.stop();
    this.sounds?.end();
    this.run++;
    this.busy = false;
    this.holdPicture(false);
    this.clock.pause();
    if (this.current.question) this.set({ question: null });
  }

  private holdPicture(on: boolean): void {
    if (this.holding === on) return;
    this.holding = on;
    this.options.hold?.(on);
  }

  private event(event: PlaybackEvent): void {
    switch (event.kind) {
      case 'scene':
        this.sounds?.scene(event.scene, event.at / 1_000_000);
        break;
      case 'commands':
        // Running ahead to a block plays nothing, as it speaks nothing.
        if (!this.quiet && this.sounds) {
          // A voiced speak line's caption, as soon as it's known: the music goes down under it.
          const spoken = event.commands.flatMap((c) =>
            c.kind === 'say' &&
            c.bubble === 'caption' &&
            c.node !== undefined &&
            this.options.speaker?.voiced?.(c.node)
              ? [{ start: c.start, end: c.start + c.duration }]
              : [],
          );
          if (spoken.length > 0) this.sounds.speech(event.scene, spoken);
          this.sounds.commands(event.scene, event.commands);
        }
        break;
      case 'running':
        this.set({ running: event.nodes });
        break;
      case 'ran': {
        // Playing on after a pause speaks nothing until the next line starts (4.5).
        // The driver runs ahead of the picture: each line waits until the picture is there.
        if (!this.quiet)
          for (const b of event.blocks) {
            const ahead = (b.at - this.clock.time()) / 1_000_000;
            this.options.speaker?.start(
              b.node,
              Math.min(0.5, Math.max(0, ahead / this.clock.speed)),
            );
          }
        const ran = this.current.ran;
        const fresh = event.blocks.filter((b) => !ran.has(b.node));
        if (fresh.length > 0) this.set({ ran: new Set([...ran, ...fresh.map((b) => b.node)]) });
        break;
      }
      case 'error':
        this.set({ error: { node: event.error.node, words: event.words } });
        break;
      case 'noItem':
        this.set({
          noItems: [...this.current.noItems, { node: event.noItem.node, words: event.words }],
        });
        break;
      case 'fault':
        this.set({ error: { node: null, words: event.message } });
        break;
      case 'next':
        this.set({ next: event.heading, reachedEnd: true });
        break;
      case 'question':
        this.set({ question: event.question });
        if (event.question) {
          this.clock.pause();
          this.clock.setTime(event.at);
          this.options.speaker?.stop();
          this.sounds?.pause();
        } else if (this.current.status === 'playing') this.go();
        break;
      case 'shown':
        this.set({ shown: event.shown });
        break;
      case 'missing':
        this.set({ missing: event.missing });
        break;
      case 'ended':
        if (!event.stopped) this.pastOwn(true);
        this.clock.pause();
        this.sounds?.end();
        this.set({
          status: 'ended',
          running: [],
          speech: [],
          reachedEnd: this.current.reachedEnd || (!event.stopped && this.current.error === null),
        });
        break;
      default:
    }
  }

  private set(change: Partial<RehearsalState>): void {
    this.current = { ...this.current, ...change };
    for (const l of [...this.listeners]) l();
  }
}
