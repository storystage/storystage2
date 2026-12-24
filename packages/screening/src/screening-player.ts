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
 */
import { captionsAt, captionsFor, type Caption, type CaptionText } from '@storystage/export';
import {
  LiveClock,
  Playback,
  fastForward,
  measure,
  type PlaybackEvent,
  type PlaybackOptions,
  type RuntimeWorker,
  type Timeline,
} from '@storystage/playback';
import type { Production } from '@storystage/production';
import type { LiveSounds } from '@storystage/sound';
import type { FrameImage, Stage } from '@storystage/stage';
import type { Micros } from '@storystage/story-api';
import type { RoughCutError } from './RoughCut.tsx';
import { sceneAt, segments, type Segment } from './rough-cut.ts';
import type { HeardLine, ScreeningSpeech } from './screening-speech.ts';

/** What the player tells the film's music and sounds: S3's `LiveSounds`. */
export type ScreeningSounds = Pick<
  LiveSounds,
  'prepare' | 'scene' | 'play' | 'commands' | 'speech' | 'pause' | 'end' | 'dispose'
>;

/** What the player tells the film's speak lines: `ScreeningSpeech`. */
export type ScreeningVoices = Pick<ScreeningSpeech, 'prepare' | 'heard' | 'from' | 'stop'>;

export interface ScreeningPlayerOptions {
  readonly production: Production;
  /** The stage the learner sees. The host makes it and disposes of it. */
  readonly stage: Stage;
  /** Makes the hidden stage for measuring, which the player disposes of when it's done. */
  readonly measureStage: () => Stage | Promise<Stage>;
  /** Starts a runtime worker (`startRuntimeWorker`). The player ends every one it starts. */
  readonly startWorker: () => RuntimeWorker;
  readonly seed: number;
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
}

const MICROS = 1_000_000;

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
        ? [{ kind: 'sound', seq, sound: m.sound, start: m.start - s.start, duration: m.duration }]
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

export interface ScreeningState {
  /** `null` until measured. */
  readonly timeline: Timeline | null;
  /** The film's time. */
  readonly time: Micros;
  readonly playing: boolean;
  readonly error: RoughCutError | null;
  /** The captions showing now, earliest first; a thought with where its own words start. */
  readonly captions: readonly CaptionText[];
}

export class ScreeningPlayer {
  private readonly options: ScreeningPlayerOptions;
  private readonly clock: LiveClock;
  private readonly listeners = new Set<() => void>();
  private captionList: readonly Caption[] = [];
  private playback: Playback | null = null;
  /** The film time the current driver's time 0 stands for. */
  private offset: Micros = 0;
  private busy: Promise<void> | null = null;
  /**
   * The driver a frame is being drawn on, if any: the page asks on every animation frame, and one
   * still drawing when the next comes would otherwise write its older time after the newer one,
   * as at the film's end on a slow runner (S1's M3 flake, 23 Dec 2026), and two at once on one
   * driver lose a wait. Tied to the driver, so a seek's new one never waits for an old frame.
   */
  private drawing: Playback | null = null;
  private disposed = false;
  /**
   * The film's music and sounds, and its speak lines, once made (`null` without audio), with
   * their files read and lines made.
   */
  private sounds: {
    made: ScreeningSounds | null;
    speech: ScreeningVoices | null;
    ready: Promise<void>;
  } | null = null;
  state: ScreeningState = { timeline: null, time: 0, playing: false, error: null, captions: [] };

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
        ...(this.options.shelf ? { shelf: this.options.shelf } : {}),
        ...(signal ? { signal } : {}),
      });
      if (this.disposed) return null;
      this.captionList = captionsFor(timeline.lines, this.options.production.script);
      // A film that stops with an error says so at once, not only when play gets there.
      const error =
        timeline.end.kind === 'error'
          ? { words: timeline.end.words, node: timeline.end.error.node }
          : null;
      this.set({ timeline, time: 0, error });
      return timeline;
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return null;
      throw e;
    } finally {
      stage.dispose();
    }
  }

  /** Plays from where the film is; from the start again if it had ended. */
  async play(): Promise<void> {
    const timeline = this.state.timeline;
    if (!timeline || this.disposed) return;
    // In the press itself, before anything waits, so the audio may start.
    this.options.wake?.();
    const sounds = this.soundsFor(timeline);
    const atEnd = this.state.time >= timeline.length;
    if (!this.playback || this.playback.ended() || atEnd)
      await this.seek(atEnd ? 0 : this.state.time);
    await sounds.ready;
    if (this.disposed || this.state.timeline !== timeline) return;
    this.clock.play();
    this.set({ playing: true });
    this.sound();
  }

  pause(): void {
    this.clock.pause();
    this.sounds?.made?.pause();
    this.sounds?.speech?.stop();
    this.set({ playing: false });
  }

  /**
   * Plays from film time `t`: a new driver from the scene playing at `t`, fast-forwarded to it
   * (spec 08, section 1). Playing or paused stays as it was.
   */
  async seek(t: Micros): Promise<void> {
    const timeline = this.state.timeline;
    if (!timeline || this.disposed) return;
    // The picture jumps at once, so the sounds go quiet now, and come back from there after.
    if (this.state.playing) {
      this.sounds?.made?.end();
      this.sounds?.speech?.stop();
    }
    await this.busy;
    const segment = sceneAt(segments(this.options.production, timeline), t);
    if (!segment) return;
    this.busy = (async () => {
      this.playback?.dispose();
      const worker = this.options.startWorker();
      const playback = new Playback({
        production: this.options.production,
        stage: this.options.stage,
        port: worker.port,
        terminate: worker.terminate,
        mode: 'production',
        seed: this.options.seed,
        from: segment.scene,
        ...(this.options.shelf ? { shelf: this.options.shelf } : {}),
      });
      playback.on((e) => this.heard(e));
      this.playback = playback;
      this.offset = segment.start;
      await playback.start();
      if (t > segment.start) await fastForward(playback, 0, t - segment.start);
      this.clock.setTime(t);
      this.set({ time: t, error: null, captions: this.captionsAt(t) });
      if (this.state.playing) this.sound();
    })();
    await this.busy;
    this.busy = null;
  }

  /**
   * A still of the film at `at` (Compare, spec 08 section 3), `width` × `height`, drawn on the
   * device and never sent anywhere. In the scene on the stage now, it's drawn without moving the
   * film; in another scene, the film moves there first. `null` before the film is measured.
   */
  async still(at: Micros, width: number, height: number): Promise<FrameImage | null> {
    const timeline = this.state.timeline;
    if (!timeline || this.disposed) return null;
    const all = segments(this.options.production, timeline);
    const target = sceneAt(all, at);
    if (!target) return null;
    const now = sceneAt(all, this.state.time);
    if (!this.playback || now !== target) await this.seek(at);
    else await this.busy;
    return this.options.stage.picture(at - target.start, width, height);
  }

  /**
   * On every animation frame: moves the film to the clock's time and draws it. A frame still
   * being drawn when the next is asked for is left to finish, and that one is skipped, as
   * Rehearse does.
   */
  async tick(): Promise<void> {
    const timeline = this.state.timeline;
    const playback = this.playback;
    if (!timeline || !playback || !this.state.playing || this.busy) return;
    if (this.drawing === playback) return;
    this.drawing = playback;
    const t = Math.min(this.clock.time(), timeline.length);
    try {
      await playback.frame(t - this.offset);
    } finally {
      if (this.drawing === playback) this.drawing = null;
    }
    if (this.disposed || this.playback !== playback) return;
    const over = playback.ended() || t >= timeline.length;
    if (over) {
      this.clock.pause();
      this.sounds?.made?.end();
      this.sounds?.speech?.stop();
    }
    this.set({ time: t, playing: !over && this.state.playing, captions: this.captionsAt(t) });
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

  private heard(e: PlaybackEvent): void {
    if (e.kind === 'error') {
      this.clock.pause();
      this.sounds?.made?.pause();
      this.sounds?.speech?.stop();
      this.set({ playing: false, error: { words: e.words, node: e.error.node } });
    }
  }

  /**
   * The film's music and sounds, and its speak lines, made the first time: reading every file
   * they need, and making every line not made yet, as the export does before it starts.
   */
  private soundsFor(timeline: Timeline): { ready: Promise<void> } {
    if (!this.sounds) {
      const made = this.options.sounds?.(timeline) ?? null;
      const speech = this.options.speech?.(timeline) ?? null;
      const order = this.options.production.manifest.runningOrder.map((r) => r.scene);
      // A file that won't read, or a line that can't be made, is silent, and the film plays on.
      const ready = Promise.all([
        made?.prepare(order).catch(() => undefined),
        speech?.prepare().catch(() => undefined),
      ]).then(() => undefined);
      this.sounds = { made, speech, ready };
    }
    return this.sounds;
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
