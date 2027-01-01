/**
 * The rough cut's controller (WP11.1, spec 08 section 2): measures the film on a hidden stage,
 * then plays it live on the shown stage with the driver and a clock. The host calls `tick` on
 * every animation frame and draws `RoughCut` from `state`.
 *
 * The hidden stage lives only while measuring, and a measure still running when the learner
 * leaves is stopped, so a small device never holds more than the shown stage and that one.
 *
 * The film's music and sound effects (decision 0076) play from the measurement, as the export
 * mixes them: each scene placed at its measured start and length, and each sound where the
 * measured film played it. So the rough cut sounds as the exported film does, and fast-forward
 * plays nothing.
 *
 * In a film with a scene that waits for the viewer, measuring can't know how long that takes or
 * where a click leads, so there the live run leads instead (`LiveFilm`; the owner's choice of
 * 25 Dec 2026): the captions, voices, music, sounds, label and bar follow the picture, as in
 * Rehearse, and the film waits until the viewer clicks or presses a key. A film that asks questions
 * (spec 22, section 7) is followed so too: at each one everything holds until `answer`. And so is one
 * with chances, which are new each time it's played from the beginning (section 7.3).
 */
import type { FilmValues } from '@storystage/ast';
import { captionsAt, captionsFor, type Caption, type CaptionText } from '@storystage/export';
import {
  LiveClock,
  Playback,
  fastForward,
  measure,
  type AskedQuestion,
  type ShownVariable,
  type PlaybackEvent,
  type PlaybackOptions,
  type RuntimeWorker,
  type Timeline,
  type ViewerControl,
} from '@storystage/playback';
import { asksViewer, hasChances, type Production, type SceneId } from '@storystage/production';
import type { Answer } from '@storystage/runtime';
import type { LiveSounds } from '@storystage/sound';
import type { FrameImage, Stage } from '@storystage/stage';
import { micros, soundPart, type Micros } from '@storystage/story-api';
import { LiveFilm, type LiveSound, type Showing, type Start } from './live-film.ts';
import type { RoughCutError } from './RoughCut.tsx';
import { sceneAt, segments, type Segment } from './rough-cut.ts';
import type { HeardLine, LinesMade, ScreeningSpeech } from './screening-speech.ts';

/** What the player tells the film's music and sounds: S3's `LiveSounds`. */
export type ScreeningSounds = Pick<
  LiveSounds,
  'prepare' | 'scene' | 'play' | 'commands' | 'speech' | 'pause' | 'end' | 'dispose'
>;

/** What the player tells the film's speak lines: `ScreeningSpeech`. */
export type ScreeningVoices = Pick<
  ScreeningSpeech,
  'prepare' | 'heard' | 'from' | 'follow' | 'stop'
>;

/** Where a film goes on from: a scene, and what the film's variables hold as it begins. */
export interface PlaceToPlay {
  readonly scene: SceneId;
  /** One that isn't here has its first value. */
  readonly variables: FilmValues;
}

export interface ScreeningPlayerOptions {
  readonly production: Production;
  /** The stage the learner sees. The host makes it and disposes of it. */
  readonly stage: Stage;
  /** Makes the hidden stage for measuring, which the player disposes of when it's done. */
  readonly measureStage: () => Stage | Promise<Stage>;
  /** Starts a runtime worker (`startRuntimeWorker`). The player ends every one it starts. */
  readonly startWorker: () => RuntimeWorker;
  readonly seed: number;
  /**
   * A new seed, for an interactive film's chances each time it's played from the beginning. It's never
   * saved: measuring, exports and a jump into the film keep `seed`.
   */
  readonly newSeed?: () => number;
  /**
   * Keeps the picture as it is while the film runs ahead to a moment (`true`), then lets it draw
   * again (`false`): drawn at that speed, a light or sky change could flash. And while a frame waits
   * for the film's code: see `tick`. Each `true` has its own `false`.
   */
  readonly hold?: (held: boolean) => void;
  /**
   * Resolves once the stage has had time to draw a few pictures of where the film has been moved to.
   * Play waits for it before the clock starts: a graphics card can take seconds over the first
   * picture of a big scene, and the film lost its opening meanwhile (S6 and S3, 31 Dec 2026).
   */
  readonly pictures?: () => Promise<void>;
  /** Milliseconds, for the clock: `performance.now()` unless a test gives another. */
  readonly wall?: () => number;
  /** Backstage's sound shelf (`Backstage.sounds`): how long each shelf sound lasts. */
  readonly shelf?: PlaybackOptions['shelf'];
  /**
   * The film's music and sounds for the measured film, made on the first Play, so no audio starts
   * before the learner presses it; `null` where there's no audio. The player disposes of them.
   */
  readonly sounds?: (timeline: Timeline) => ScreeningSounds | null;
  /** Within the Play press, before anything waits: lets the audio start (iPad's Safari). */
  readonly wake?: () => void;
  /**
   * The film's speak lines, voiced as the export voices them (the owner's choice of 29 Nov 2026):
   * made on the first Play, as the music is; `null` where there's no audio or no voices.
   */
  readonly speech?: (timeline: Timeline) => ScreeningVoices | null;
  /**
   * What the viewer's own play has done, for the place it saves (spec 22, section 3). That's one from
   * the film's beginning, or from `playFrom`. After a jump the film's variables are the measured
   * film's, not the viewer's, so it says no more until they play from one of those again.
   */
  readonly own?: {
    /** Another scene began. Not the one it was played from, which is where they were already. */
    scene(scene: SceneId, variables: FilmValues): void;
    /** The film got to its end: it wasn't stopped, and nothing went wrong. */
    ended(): void;
  };
}

const MICROS = 1_000_000;

const anySeed = () => Math.floor(Math.random() * 2 ** 31);

/**
 * Tells `sounds` the measured film from film time `t`: each scene from the one playing at `t`,
 * at its start and length, then Play, then each sound not over by `t`, scene-relative. One
 * already playing at `t` is heard from part-way through, as the export hears it. `lines` are
 * the speak lines heard (`ScreeningSpeech.heard`): the music goes down under each one not over,
 * one under way at `t` included, as the export's does (`duckOf`).
 */
export function soundFrom(
  sounds: ScreeningSounds,
  all: readonly Segment[],
  timeline: Timeline,
  t: Micros,
  lines: readonly HeardLine[] = [],
): void {
  sounds.end();
  const at = sceneAt(all, t);
  const from = at ? all.indexOf(at) : -1;
  if (from < 0) return;
  const ahead = all.slice(from);
  for (const s of ahead) sounds.scene(s.scene, s.start / MICROS, s.length / MICROS);
  sounds.play(t / MICROS, 1);
  for (const s of ahead) {
    // By time as well as by scene: the running order can play a scene twice.
    const commands = (timeline.sounds ?? []).flatMap((m, seq) =>
      m.scene === s.scene &&
      m.start >= s.start &&
      m.start < s.start + s.length &&
      m.start + m.duration > t
        ? [
            {
              kind: 'sound',
              seq,
              sound: m.sound,
              start: m.start - s.start,
              duration: m.duration,
              ...soundPart(m),
            },
          ]
        : [],
    );
    if (commands.length > 0) sounds.commands(s.scene, commands, s.start / MICROS);
    const spans = lines.flatMap((l) =>
      l.scene === s.scene && l.start >= s.start && l.start < s.start + s.length && l.end > t
        ? [{ start: l.start - s.start, end: l.end - s.start }]
        : [],
    );
    if (spans.length > 0) sounds.speech(s.scene, spans, s.start / MICROS);
  }
}

/** Tells `made` the live run's `sounds`, all in the scene that started at `start`. */
function tellSounds(made: ScreeningSounds, start: Micros, sounds: readonly LiveSound[]): void {
  const [first] = sounds;
  if (!first) return;
  made.commands(
    first.scene,
    sounds.map((s) => ({
      kind: 'sound',
      seq: s.seq,
      sound: s.sound,
      start: s.start - start,
      duration: s.duration,
      ...soundPart(s),
    })),
    start / MICROS,
  );
}

/** What the film waits for before it plays: its speak lines, or `null` for anything shorter. */
export interface Starting {
  readonly voices: LinesMade | null;
}

export interface ScreeningState {
  /** `null` until measured. */
  readonly timeline: Timeline | null;
  /** The film's time, on the bar: held at the end of a scene that's waiting for the viewer. */
  readonly time: Micros;
  readonly playing: boolean;
  /**
   * Play has been pressed, and the film isn't playing yet: its scene is starting, its sounds are
   * being read, or its speak lines made, which can take minutes. `null` otherwise.
   */
  readonly starting: Starting | null;
  /**
   * In a film with a scene that waits for the viewer, the scene and frame on the stage: a click
   * can lead where the measured film never went. `null` in any other film, whose time says it.
   */
  readonly showing: Showing | null;
  /** The scene on the stage has done its own blocks, and waits for the viewer. */
  readonly waiting: boolean;
  /** The viewer's click or key has made the scene on the stage its own, not as it was measured. */
  readonly changed: boolean;
  /**
   * What the film asks the viewer now. It's held there, still `playing`, until `answer`. A film
   * paused or moved while it asks keeps or drops the question with its picture.
   */
  readonly question: AskedQuestion | null;
  /** The variables on the screen now, at most as many as the maker chose to show (spec 22, 2.1). */
  readonly shown: readonly ShownVariable[];
  readonly error: RoughCutError | null;
  /** The captions showing now, earliest first; a thought with where its own words start. */
  readonly captions: readonly CaptionText[];
}

/**
 * How long a scene that waits for the viewer is measured past its planned length (S1, 30 Dec 2026):
 * a game may never end by itself, and ten minutes of one can take as long to measure as to play.
 */
const WAITS_PAST = micros(60);

export class ScreeningPlayer {
  private readonly options: ScreeningPlayerOptions;
  private readonly clock: LiveClock;
  private readonly listeners = new Set<() => void>();
  private captionList: readonly Caption[] = [];
  /** The live run so far, in a film with a scene that waits; `null` in any other. */
  private live: LiveFilm | null = null;
  /** The sounds have been told where the live run is, so they follow it as it goes. */
  private following = false;
  /** Where the joystick is, for a run that a jump makes: the page says only when it changes. */
  private push: (ViewerControl & { readonly kind: 'steer' }) | null = null;
  private playback: Playback | null = null;
  /** The film time the current driver's time 0 stands for. */
  private offset: Micros = 0;
  private busy: Promise<void> | null = null;
  /** The Play press the film is starting for; another one, or a Pause, takes its place. */
  private press: object | null = null;
  /** How many of the film's speak lines are made, while the rest are. */
  private voicesMade: LinesMade | null = null;
  /**
   * The driver a frame is being drawn on, if any: the page asks on every animation frame, and one
   * still drawing when the next comes would otherwise write its older time after the newer one,
   * as at the film's end on a slow runner (S1's M3 flake, 23 Dec 2026), and two at once on one
   * driver lose a wait. Tied to the driver, so a seek's new one never waits for an old frame.
   */
  private drawing: Playback | null = null;
  /** The picture is held for that frame, which is late. */
  private late = false;
  private disposed = false;
  /** The film is where a play of the viewer's own starts, and hasn't been played from there. */
  private atStart = false;
  /** The move under way, if any: the last one asked for, and when it's made. */
  private moving: { readonly fresh: boolean; readonly made: Promise<void> } | null = null;
  /** Counts the moves asked for, so that an earlier one gives way. */
  private turn = 0;
  /** This play is the viewer's own (`ScreeningPlayerOptions.own`). */
  private isOwn = false;
  /** The run whose first pictures Play has waited for. Each move makes another run. */
  private pictured: Playback | null = null;
  /** Something went wrong in this play, so its end isn't the film's. */
  private failed = false;
  /**
   * The saved place this play began at, until its next scene. If the film stops with an error there,
   * Play tries that place again, with the variables that were saved.
   */
  private carried: PlaceToPlay | null = null;
  /**
   * The film's music and sounds, and its speak lines, once made (`null` without audio), with
   * their files read and lines made.
   */
  private sounds: {
    made: ScreeningSounds | null;
    speech: ScreeningVoices | null;
    ready: Promise<void>;
  } | null = null;
  state: ScreeningState = {
    timeline: null,
    time: 0,
    playing: false,
    starting: null,
    showing: null,
    waiting: false,
    changed: false,
    question: null,
    shown: [],
    error: null,
    captions: [],
  };

  constructor(options: ScreeningPlayerOptions) {
    this.options = options;
    this.clock = new LiveClock(options.wall);
  }

  /** Called whenever `state` changes. Returns a function that stops listening. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Measures the film. `null` if it was cancelled. */
  async prepare(signal?: AbortSignal): Promise<Timeline | null> {
    const stage = await this.options.measureStage();
    const worker = this.options.startWorker();
    try {
      const timeline = await measure({
        production: this.options.production,
        stage,
        port: worker.port,
        terminate: worker.terminate,
        seed: this.options.seed,
        waitsPast: WAITS_PAST,
        ...(this.options.shelf ? { shelf: this.options.shelf } : {}),
        ...(signal ? { signal } : {}),
      });
      if (this.disposed) return null;
      return this.measured(timeline);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return null;
      throw e;
    } finally {
      stage.dispose();
    }
  }

  /**
   * The film as it was measured before, for one that hasn't changed: a new stage for it needn't
   * measure it again (`prepare`).
   */
  measured(timeline: Timeline): Timeline {
    this.captionList = captionsFor(timeline.lines, this.options.production.script);
    // A film that stops with an error says so at once, not only when play gets there.
    const error =
      timeline.end.kind === 'error'
        ? { words: timeline.end.words, node: timeline.end.error.node }
        : null;
    this.set({ timeline, time: 0, error });
    return timeline;
  }

  /**
   * Plays from `from`, or else from where the film is; from the start again if it had ended.
   * `state.starting` says so at once, until it plays. Pressed again meanwhile, it does nothing
   * more; `pause` stops it from starting.
   */
  async play(from?: Micros): Promise<void> {
    const again = this.again(from);
    if (again) return this.playFrom(again);
    const to = this.jumpFor(from);
    await this.begin(to ?? this.state.time, () => (to === null ? undefined : this.seek(to)));
  }

  /** Plays from a place that was saved: its scene again, from where that begins. */
  async playFrom(place: PlaceToPlay): Promise<void> {
    await this.begin(place, () => this.move(place, true));
  }

  /** Whether this play is the viewer's own, from the beginning or a saved place, and not ended. */
  get playIsOwn(): boolean {
    // So is one that's still getting going, or couldn't from its saved place.
    return this.isOwn || this.carried !== null || this.moving?.fresh === true;
  }

  /** Whether `play(from)` would play the film from its beginning, or from `playFrom`'s place again. */
  playsFromStart(from?: Micros): boolean {
    // Play waits for a move under way, so it's from where that goes: the first scene may still be
    // starting when Play is pressed.
    if (from === undefined && this.moving) return this.moving.fresh && !this.state.playing;
    if (this.again(from)) return false;
    const to = this.jumpFor(from);
    return to === null ? this.atStart : to <= 0;
  }

  /** The saved place that Play tries again. */
  private again(from?: Micros): PlaceToPlay | null {
    return from === undefined && this.state.error ? this.carried : null;
  }

  /** Where Play has to move the film to first; `null` if it goes on from where it is. */
  private jumpFor(from?: Micros): Micros | null {
    if (from !== undefined) return from;
    const atEnd = this.state.time >= (this.state.timeline?.length ?? 0);
    if (this.playback && !this.playback.ended() && !atEnd) return null;
    return atEnd ? 0 : this.state.time;
  }

  /** Starts the film once `moved` has put it at `to`. */
  private async begin(
    to: Micros | PlaceToPlay,
    moved: () => Promise<void> | undefined,
  ): Promise<void> {
    const timeline = this.state.timeline;
    if (!timeline || this.disposed || this.press) return;
    const press = {};
    this.press = press;
    // In the press itself, before anything waits, so the audio may start.
    this.options.wake?.();
    try {
      const sounds = this.soundsFor(timeline);
      this.set({ starting: { voices: this.voicesMade } });
      // What's heard there is read while the picture gets there.
      const read = this.readSounds(to);
      let at = typeof to === 'number' ? to : this.placeOf(this.segments(timeline), to.scene).start;
      await moved();
      // It couldn't start, or was paused: nothing waits for the voices.
      if (this.press !== press) return;
      await Promise.all([sounds.ready, read]);
      // A jump made while the lines were: the film plays from there.
      await this.settled();
      while (this.press === press && !this.disposed) {
        const { playback } = this;
        const now = this.state.time;
        if (now !== at) await this.readSounds((at = now));
        else if (this.pictured !== playback) {
          await this.options.pictures?.();
          // Paused meanwhile, they may still be on their way: the next Play waits for them again.
          if (this.press === press) this.pictured = playback;
        } else break;
        await this.settled();
      }
      if (this.disposed || this.press !== press || this.state.timeline !== timeline) return;
      this.press = null;
      if (this.atStart) this.isOwn = true;
      this.atStart = false;
      if (this.playback) this.playback.paused = false;
      this.set({ playing: true, starting: null });
      this.run();
    } finally {
      if (this.press === press) this.notStarting();
    }
  }

  /**
   * Once no move is under way. Not `busy`: a move waiting for another isn't yet, and one that a
   * later move cut short may clear it while that one goes on. Asked again and again then, the page
   * would never go on.
   */
  private async settled(): Promise<void> {
    while (this.moving) await this.moving.made;
  }

  private readonly segments = (timeline: Timeline) => segments(this.options.production, timeline);

  /** The clock and what's heard go on from the picture, unless a question holds them. */
  private run(): void {
    if (this.state.question) return;
    this.clock.play();
    this.sound();
  }

  /**
   * The viewer's answer to the question with this `id`, and the film goes on, or will on Play.
   * `false`, and it goes on asking, if the answer doesn't fit or that isn't what's asked now.
   */
  answer(id: number, value: Answer): boolean {
    return this.playback?.answer(id, value) ?? false;
  }

  /** What the viewer does with the joystick and its two buttons (spec 22, section 5.2). */
  control(act: ViewerControl): void {
    if (act.kind === 'steer') this.push = act.across !== 0 || act.forwards !== 0 ? act : null;
    this.playback?.control(act);
  }

  /** The film isn't starting any more: it was stopped first, or couldn't. */
  private notStarting(): void {
    if (!this.press) return;
    this.press = null;
    if (!this.disposed) this.set({ starting: null });
  }

  /** Pauses the film, or stops it from starting. Lines being made go on, for the next Play. */
  pause(): void {
    this.notStarting();
    if (!this.state.playing) return;
    this.clock.pause();
    if (this.playback) this.playback.paused = true;
    this.sounds?.made?.pause();
    this.sounds?.speech?.stop();
    this.set({ playing: false });
  }

  /**
   * Plays from film time `t`: a new driver from the scene playing at `t`, fast-forwarded to it
   * (spec 08, section 1). Playing or paused stays as it was.
   */
  async seek(t: Micros): Promise<void> {
    await this.move(t, t <= 0);
  }

  /** `fresh`: a play of the viewer's own starts there, so its chances are new. */
  private async move(to: Micros | PlaceToPlay, fresh: boolean): Promise<void> {
    const moving = { fresh, made: this.moveTo(to, fresh) };
    this.moving = moving;
    try {
      await moving.made;
    } finally {
      if (this.moving === moving) this.moving = null;
    }
  }

  private async moveTo(to: Micros | PlaceToPlay, fresh: boolean): Promise<void> {
    const timeline = this.state.timeline;
    if (!timeline || this.disposed) return;
    this.atStart = false;
    this.isOwn = false;
    this.carried = null;
    // The picture jumps at once, so the sounds go quiet now, and come back from there after.
    if (this.state.playing) {
      this.sounds?.made?.end();
      this.sounds?.speech?.stop();
      // While the picture catches up. One that's late starts part-way in.
      void this.readSounds(to);
    }
    // One at a time, and only the last one asked for: any other waits for that and does nothing.
    const turn = ++this.turn;
    while (this.busy) await this.busy;
    if (turn !== this.turn) return this.moving?.made;
    if (this.disposed) return;
    const all = segments(this.options.production, timeline);
    const place = typeof to === 'number' ? null : to;
    const from = place ? this.placeOf(all, place.scene) : sceneAt(all, to as Micros);
    if (!from) return;
    const { segment, start } = 'length' in from ? { segment: from, start: from.start } : from;
    const t = place ? start : (to as Micros);
    const { production } = this.options;
    const waits = this.isLive(timeline);
    const seed =
      fresh && hasChances(production) ? (this.options.newSeed ?? anySeed)() : this.options.seed;
    // As the measured film left them, so a jump shows what playing up to there would.
    const n = all.findIndex((s) => s === segment);
    const variables = place ? place.variables : timeline.scenes[n]?.variables;
    this.options.hold?.(true);
    this.busy = (async () => {
      this.playback?.dispose();
      // Whatever its late frame still waits for, the picture is this run's now.
      this.holdForFrame(false);
      if (this.state.question) this.set({ question: null });
      const worker = this.options.startWorker();
      const playback = new Playback({
        production: this.options.production,
        stage: this.options.stage,
        port: worker.port,
        terminate: worker.terminate,
        mode: 'production',
        viewer: true,
        seed,
        from: from.scene,
        before: timeline.scenes.slice(0, Math.max(0, n)).map((s) => s.scene),
        ...(variables ? { variables } : {}),
        // Every block's start, for the frame a click leads to.
        ...(waits ? { trace: true } : {}),
        ...(this.options.shelf ? { shelf: this.options.shelf } : {}),
      });
      playback.paused = !this.state.playing;
      playback.on((e) => this.heard(e));
      this.playback = playback;
      this.offset = start;
      this.following = false;
      this.failed = false;
      // Nor is a saved place as it was measured: its variables are the viewer's.
      const other = seed !== this.options.seed || place !== null;
      this.live =
        waits || segment === null
          ? new LiveFilm(production, all, { scene: from.scene, start, segment }, other)
          : null;
      if (this.live) this.captionList = [];
      // Before it starts, so what stops this jump is said.
      if (this.state.error) this.set({ error: null });
      await playback.start();
      this.carried = place;
      if (t > start) await fastForward(playback, 0, t - start);
      // From here on, as the way here was the film's own. Paused, it isn't heard.
      if (this.push) playback.control(this.push);
      // A question there may hold the picture a moment before.
      const at = this.held() ?? t;
      this.clock.setTime(at);
      this.set({
        time: at,
        shown: playback.shown(),
        ...this.liveState(at),
        captions: this.captionsAt(at),
      });
      // Moved there while it plays, it's a jump, as nobody has asked for it from the start.
      this.atStart = fresh && !this.state.playing;
      if (this.state.playing) this.run();
    })().finally(() => this.options.hold?.(false));
    try {
      await this.busy;
    } finally {
      // A jump that failed doesn't stop the next.
      this.busy = null;
    }
  }

  /**
   * A scene that was saved, on the bar. One the measured film never played has no part of it: the
   * bar stays at the start of the last scene there before it, in the running order.
   */
  private placeOf(all: readonly Segment[], scene: SceneId): Start {
    const order = this.options.production.manifest.runningOrder.map((r) => r.scene);
    const segment = all.find((s) => s.scene === scene) ?? null;
    const before = all.filter((s) => order.indexOf(s.scene) < order.indexOf(scene));
    return { scene, segment, start: (segment ?? before.at(-1))?.start ?? 0 };
  }

  /**
   * A still of the film at `at` (Compare, spec 08 section 3), `width` × `height`, drawn on the
   * device and never sent anywhere. Where the scene on the stage has already played past it, it's
   * drawn without moving the film. Anywhere else the film moves there first: the stage knows only
   * what the blocks have done so far. `null` before the film is measured.
   */
  async still(at: Micros, width: number, height: number): Promise<FrameImage | null> {
    const timeline = this.state.timeline;
    if (!timeline || this.disposed) return null;
    const all = segments(this.options.production, timeline);
    const target = sceneAt(all, at);
    if (!target) return null;
    const now = sceneAt(all, this.state.time);
    // After a click the scene isn't as it was measured, so it's played again without one.
    const other =
      now !== target ||
      at > this.state.time ||
      this.live?.touched === true ||
      this.live?.scene.segment === null;
    // As it was measured, so its chances are too.
    if (!this.playback || other) await this.move(at, false);
    else await this.busy;
    return this.options.stage.picture(at - target.start, width, height);
  }

  /**
   * A still of `scene` for Compare as it follows the film, which it never moves: as the scene was
   * at `at`, or as it is `now` where a click has made the scene its own. `null` unless that scene
   * is on the stage and has got there: only `still` moves the film.
   */
  async stillHere(
    scene: SceneId,
    at: Micros | null,
    width: number,
    height: number,
  ): Promise<{ readonly at: Micros; readonly now: boolean; readonly image: FrameImage } | null> {
    await this.busy;
    const { timeline, time } = this.state;
    if (!timeline || !this.playback || this.disposed) return null;
    const { live } = this;
    const segment = live
      ? live.scene.segment
      : sceneAt(segments(this.options.production, timeline), time);
    if ((live ? live.scene.scene : segment?.scene) !== scene) return null;
    const now = live ? this.clock.time() - live.scene.start : time - segment!.start;
    if (at === null || !segment || live?.touched)
      return { at: time, now: true, image: await this.options.stage.picture(now, width, height) };
    const then = at - segment.start;
    if (then < 0 || then > now) return null;
    return { at, now: false, image: await this.options.stage.picture(then, width, height) };
  }

  /**
   * On every animation frame: moves the film to the clock's time and draws it. A frame still
   * being drawn when the next is asked for is left to finish, and that one is skipped, as
   * Rehearse does.
   *
   * Nor is the picture drawn again until that frame is there. The film's code asks the stage one
   * question at a time ("is it touching?"), and each answer waited for a picture that showed
   * nothing new. A game that asks in a loop fell behind its clock, so it had ever more to ask (S6).
   */
  async tick(): Promise<void> {
    const timeline = this.state.timeline;
    const playback = this.playback;
    if (!timeline || !playback || !this.state.playing || this.busy || this.state.question) return;
    if (this.drawing === playback) {
      this.holdForFrame(true);
      return;
    }
    this.drawing = playback;
    const live = this.live;
    const now = live ? this.clock.time() : Math.min(this.clock.time(), timeline.length);
    try {
      await playback.frame(now - this.offset);
    } finally {
      if (this.drawing === playback) {
        this.drawing = null;
        this.holdForFrame(false);
      }
    }
    if (this.disposed || this.playback !== playback) return;
    const t = this.held() ?? now;
    const over = playback.ended() || (!live && t >= timeline.length);
    if (over) {
      this.clock.pause();
      this.sounds?.made?.end();
      this.sounds?.speech?.stop();
    }
    // At its end the bar is at the film's, wherever the viewer's clicks led.
    const ended = over && this.state.error === null;
    this.set({
      time: live ? (ended ? timeline.length : live.bar(t)) : t,
      playing: !over && this.state.playing,
      ...this.liveState(t),
      ...(over ? { waiting: false } : {}),
      captions: this.captionsAt(t),
    });
    // A film that stops with an error, or can't go on, has ended too (S8). One that waits for
    // nobody is over at its measured length, before the driver says so, and measuring may have
    // stopped short of its end.
    const there = playback.ended() || timeline.end.kind === 'ended';
    if (over && there && this.isOwn && !this.failed) {
      this.isOwn = false;
      this.options.own?.ended();
    }
  }

  private holdForFrame(on: boolean): void {
    if (this.late === on) return;
    this.late = on;
    this.options.hold?.(on);
  }

  /** Ends the workers and stops listening. The shown stage is the host's. */
  dispose(): void {
    this.disposed = true;
    this.clock.pause();
    this.sounds?.made?.dispose();
    this.sounds?.speech?.stop();
    this.sounds = null;
    this.playback?.dispose();
    this.playback = null;
    this.listeners.clear();
  }

  /** Where on the clock a question holds the picture, or `null`. */
  private held(): Micros | null {
    const at = this.playback?.heldAt() ?? null;
    return at === null ? null : this.offset + at;
  }

  /** What only a film that waits for the viewer says: where the picture is. */
  private liveState(t: Micros): Pick<ScreeningState, 'showing' | 'waiting' | 'changed'> {
    const live = this.live;
    return live
      ? {
          showing: live.showing(t),
          waiting: live.waiting(t),
          changed: live.touched || live.scene.segment === null,
        }
      : { showing: null, waiting: false, changed: false };
  }

  /** Keeps up with the live run: its captions, and what's heard, once the sounds follow it. */
  private follow(live: LiveFilm, e: PlaybackEvent): void {
    const before = live.scene;
    const sounded = live.sounds;
    const fresh = live.hear(e);
    const moved = live.scene !== before;
    if (!moved && fresh.lines.length === 0 && fresh.sounds.length === 0) return;
    this.captionList = captionsFor(live.lines, this.options.production.script);
    if (!this.following || !this.state.playing) {
      this.sounds?.speech?.follow(live.lines, null);
      return;
    }
    const made = this.sounds?.made;
    if (moved && made) {
      // The export cuts a sound where its scene ends, so the ones under way stop here.
      const at = live.scene.start;
      const under = sounded.filter((s) => s.scene === before.scene && s.start + s.duration > at);
      tellSounds(
        made,
        before.start,
        // One not begun is over at once.
        under.map((s) => ({ ...s, duration: Math.max(1, at - s.start) })),
      );
      made.scene(live.scene.scene, at / MICROS);
    } else if (made) tellSounds(made, live.scene.start, fresh.sounds);
    this.sounds?.speech?.follow(live.lines, this.clock.time());
    this.lower(live, moved ? live.scene.start : this.clock.time());
  }

  /** The music goes down under the live run's voiced lines not over by `t`, in its scene. */
  private lower(live: LiveFilm, t: Micros): void {
    const { scene, start } = live.scene;
    const spans = (this.sounds?.speech?.heard() ?? []).flatMap((l) =>
      l.start >= start && l.end > t ? [{ start: l.start - start, end: l.end - start }] : [],
    );
    if (spans.length > 0) this.sounds?.made?.speech(scene, spans, start / MICROS);
  }

  private heard(e: PlaybackEvent): void {
    if (this.live) this.follow(this.live, e);
    if (e.kind === 'shown') {
      this.set({ shown: e.shown });
      return;
    }
    if (e.kind === 'question') {
      this.set({ question: e.question });
      if (e.question) {
        this.clock.pause();
        this.clock.setTime(this.offset + e.at);
        this.sounds?.made?.pause();
        this.sounds?.speech?.stop();
      } else if (this.state.playing && !this.busy) this.run();
    }
    if (e.kind === 'error' || e.kind === 'fault') this.failed = true;
    if (e.kind === 'scene') {
      this.carried = null;
      if (this.isOwn) this.options.own?.scene(e.scene, e.variables);
    }
    if (e.kind === 'error') {
      this.clock.pause();
      this.sounds?.made?.pause();
      this.sounds?.speech?.stop();
      this.notStarting();
      this.set({ playing: false, error: { words: e.words, node: e.error.node } });
    }
  }

  /** Whether the viewer or chance decides what happens, so measuring the film can't tell it all. */
  isLive(timeline: Timeline): boolean {
    const { production } = this.options;
    return timeline.scenes.some((s) => s.waits) || asksViewer(production) || hasChances(production);
  }

  /** Reads the music and sounds heard soon after `to`, and more if there's room. */
  private async readSounds(to: Micros | PlaceToPlay): Promise<void> {
    const { timeline } = this.state;
    if (!timeline) return;
    // One the measured film never played comes after the one before it, as in the running order.
    const all = this.segments(timeline);
    const saved = typeof to === 'number' ? null : this.placeOf(all, to.scene);
    const before = saved && !saved.segment && all.find((s) => s.start === saved.start);
    const t = (saved ? saved.start : (to as Micros)) + (before ? before.length : 0);
    // The scenes as they played, which "go to scene" can take out of their order. In a live film,
    // any may come next.
    const order =
      this.isLive(timeline) || saved?.segment === null
        ? this.options.production.manifest.runningOrder.map((r) => r.scene)
        : timeline.scenes.map((s) => s.scene);
    // A file that won't read is silent, and the film plays on.
    await this.sounds?.made?.prepare(order, t / MICROS).catch(() => undefined);
  }

  /**
   * The film's music and sounds, and its speak lines, made the first time: every line not made yet
   * is, as the export does before it starts.
   */
  private soundsFor(timeline: Timeline): { ready: Promise<void> } {
    if (!this.sounds) {
      const made = this.options.sounds?.(timeline) ?? null;
      const speech = this.options.speech?.(timeline) ?? null;
      // A line that can't be made is silent, and the film plays on.
      const ready = Promise.resolve(
        speech?.prepare((made) => this.linesMade(made)).catch(() => undefined),
      ).then(() => void (this.voicesMade = null));
      this.sounds = { made, speech, ready };
    }
    return this.sounds;
  }

  private linesMade(made: LinesMade): void {
    this.voicesMade = made;
    if (this.press) this.set({ starting: { voices: made } });
  }

  /**
   * The music and sounds from where the picture is: on Play, and on a seek while playing. After
   * a pause too, so a sound effect goes on, as the exported film's does.
   */
  private sound(): void {
    const timeline = this.state.timeline;
    if (!this.sounds || !timeline) return;
    const { made, speech } = this.sounds;
    const t = this.clock.time();
    const live = this.live;
    if (live) {
      const { scene, start } = live.scene;
      if (made && !this.following) {
        made.end();
        made.scene(scene, start / MICROS);
      }
      this.following = true;
      made?.play(t / MICROS, 1);
      if (made)
        tellSounds(
          made,
          start,
          live.sounds.filter((s) => s.start >= start && s.start + s.duration > t),
        );
      speech?.follow(live.lines, null);
      speech?.from(t);
      this.lower(live, t);
      return;
    }
    const lines = speech?.heard() ?? [];
    if (made) soundFrom(made, segments(this.options.production, timeline), timeline, t, lines);
    speech?.from(t);
  }

  private captionsAt(t: Micros): CaptionText[] {
    return captionsAt(this.captionList, t).map((c) =>
      c.thoughtFrom === undefined ? { text: c.text } : { text: c.text, thoughtFrom: c.thoughtFrom },
    );
  }

  private set(change: Partial<ScreeningState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
}
