/**
 * Music and sounds played live (decision 0076, workplan 11.7): Rehearse's, on the film's clock as
 * the picture plays. Music plays `musicPlays` from each scene's start, so it sounds as the Sound
 * view draws it and as the export mixes it; a cue that carries on keeps playing over a cut. A
 * `playAudio` block's sound plays as its `sound` command says, from its clip's trim start. A sound
 * the film hasn't got, or can't read, plays as silence.
 *
 * At half or double speed, music and sounds keep pace with the picture, so their pitch changes
 * (the owner's choice, 27 Nov 2026). After a pause, the music plays on from where the picture is,
 * and a sound that was playing doesn't, as speak lines don't (spec 06 section 4.5).
 *
 * The music is lowered under voiced speak lines by `duckOf`, as the export lowers it, through a
 * gain of its own between the music and the Music track, so the film's volumes never fight it.
 * Background sounds are lowered just the same, on their way to the Sound FX track (workplan 11.13).
 * Live, a line is known only as the runtime gets to it, a moment ahead of the picture (its
 * lookahead, 0.1 s), too late to go down before it or to join it to the line before. So a scene's
 * lines from its last whole run of the code as it is now (`spoken`) are taken at its start, as its
 * fade out is: then the music goes down before each line and stays down between lines less than a
 * second apart, as in the export. Each line as it's known (`speech`) is added, so a scene with no
 * such run is still lowered, from as soon as each line is known. In a scene that waits on a
 * click or a key, a line from the last run may not come this time: one with no line known live
 * near it by `UNSAID_SECONDS` after its start ends there, and the music comes back up after it.
 *
 * A sound's audio is unpacked whole, and a minute of it takes about 20 MB. So where all that will
 * play is known (`blocks`), a film's sounds are kept once read only while they come to less than
 * `KEEP_BYTES`. Past that, each is read `AHEAD_SECONDS` before it's heard, and let go once nothing
 * playing or coming soon needs it. When each starts, stops and fades is worked out the same either
 * way. In Rehearse, and in a film that waits for the viewer, nobody knows which scene comes next or
 * when, so everything is read before it plays, and kept.
 */
import {
  SOUND_LINES,
  type Production,
  type SceneId,
  type SoundLine,
  type SoundRef,
} from '@storystage/production';
import { duckOf, type SpeechSpan } from './duck.ts';
import { effectGain, levelAt } from './effects.ts';
import { carriedInto, musicOf } from './music.ts';
import type { BufferLike, GainLike, SoundOut, SourceLike, Track } from './out.ts';
import { CLICK_FREE_SECONDS, musicPlays, type ScenePlace } from './plays.ts';

/** A stage command, as much as this needs of one: a `sound` command's times are microseconds. */
export interface CommandLike {
  readonly kind: string;
  readonly seq?: number;
  readonly start: number;
  readonly duration: number;
  readonly sound?: string;
  readonly missing?: true;
  /** Where it plays from, inside the part the film uses, and its loudness (`SoundPart`). */
  readonly playFrom?: number;
  readonly level?: readonly (readonly [number, number])[];
}

/** A voiced speak line, in microseconds from its scene's start, as `commands` gives its times. */
export interface SpokenLike {
  readonly start: number;
  readonly end: number;
}

export interface LiveSoundsOptions {
  readonly out: SoundOut;
  readonly production: Production;
  /** An earlier scene's length, for the cue carried in: its last whole run's, or its plan's. */
  readonly lengthOf: (scene: SceneId) => number;
  /** A scene's last whole run length, if it has one: live music fades out by it. */
  readonly runLength?: (scene: SceneId) => number | null;
  /**
   * A scene's voiced lines in that same run, in seconds from its start, or `null` without one:
   * the music goes down under them from the scene's start.
   */
  readonly spoken?: (scene: SceneId) => readonly SpeechSpan[] | null;
  /** A sound's file, or `null` when the film hasn't got it. */
  readonly bytes: (sound: SoundRef) => Promise<Uint8Array | null> | Uint8Array | null;
  /**
   * Every sound the film's `playAudio` blocks play, in film seconds: only for a measured film that
   * doesn't wait for the viewer, where every scene comes when it's known to. With it, a long film's
   * sounds are read a little ahead and let go after; without it, all are read first and kept.
   */
  readonly blocks?: readonly Coming[];
  /** `KEEP_BYTES`, unless a test gives another. */
  readonly keep?: number;
}

/**
 * Gives a sound's memory back at once. Without it the browser frees what's let go of only when it
 * next tidies up, over a minute later in Edge: it doesn't see how much there is. A browser with no
 * `transfer` (Safari before 17.4) still frees it then.
 */
function giveBack(buffer: BufferLike): void {
  try {
    for (let c = 0; c < (buffer.numberOfChannels ?? 0); c++) {
      const data = buffer.getChannelData?.(c).buffer as
        { transfer?: (length: number) => unknown } | undefined;
      data?.transfer?.(0);
    }
  } catch {
    // It's only sooner.
  }
}

/** A sound that will play, in film seconds. */
export interface Coming {
  readonly sound: SoundRef;
  readonly start: number;
  readonly end: number;
}

/** How long before it's heard a sound is read: longer than a slow device takes to unpack a song. */
export const AHEAD_SECONDS = 15;

/** The unpacked audio kept for as long as the film is open, though nothing needs it soon. */
export const KEEP_BYTES = 150_000_000;

/** What a sound's audio takes up: 32 bits a sample, in stereo at 48 kHz if it doesn't say. */
const bytesOf = (b: BufferLike | null | undefined): number =>
  b ? (b.length ?? b.duration * 48_000) * (b.numberOfChannels ?? 2) * 4 : 0;

type Points = readonly (readonly [number, number])[];

/** Something to play, in film seconds and seconds into its file. */
interface Wanted {
  readonly sound: SoundRef;
  readonly track: Track;
  /** The Sound view's line it's from: lowered under speech. `null` for a block's sound. */
  readonly line: SoundLine | null;
  readonly start: number;
  readonly end: number;
  readonly offset: number;
  readonly from: number;
  readonly to: number;
  readonly loop: boolean;
  readonly gain: Points;
}

interface Voice {
  readonly sound: SoundRef;
  /** When it's heard from, in film seconds. */
  readonly start: number;
  readonly source: SourceLike;
  readonly gain: GainLike;
  end: number;
  points: Points;
}

const MICROS = 1_000_000;

/** How long after a sound comes within `AHEAD_SECONDS` it's looked for. */
const LOOK_SLACK_SECONDS = 0.1;

/** The track whose volume each line plays at. */
const TRACK_OF: Readonly<Record<SoundLine, Track>> = { music: 'music', background: 'effects' };

/**
 * A loop's end this near its file's decoded end is that end: a shelf sound's `length` is given
 * to the millisecond (spec 17 section 2b, rule 4), so a loop of the whole file would otherwise
 * stop up to half a millisecond short of it at every repeat.
 *
 * A loop's end past the decoded end is that end too, as Web Audio takes it: a cue made with the
 * length an older build of the shelf gave can be longer than the file it plays now (two ffmpeg
 * versions trim the same piece up to 70 ms differently), and the export would otherwise loop in
 * silence for the difference.
 */
export const LOOP_END_SNAP_SECONDS = 0.001;

/** Where a loop of `buffer` ends: its decoded end, when `to` is past it or within a millisecond. */
export const loopEndOf = (to: number, buffer: BufferLike): number =>
  to >= buffer.duration - LOOP_END_SNAP_SECONDS ? buffer.duration : to;

/**
 * How long after its start a line from the last run waits to be known live, in film seconds,
 * and how near a live line's start must be to it to be that line. The runtime gives a line a
 * moment ahead of the picture (its lookahead, 0.1 s), less a frame; this leaves room for a frame
 * or two held up on the main thread, which the audio clock doesn't wait for (S2, 28 Nov).
 */
export const UNSAID_SECONDS = 0.35;

/** A voiced line, in film seconds: `heard` if from `speech`; `said` once a live line matched it. */
interface Line extends SpeechSpan {
  readonly heard: boolean;
  said: boolean;
}

/** Where a play is in its file at film time `t`, from its place at `start`. */
const positionAt = (w: Wanted, t: number): number => {
  const played = Math.max(0, t - w.start);
  if (!w.loop) return w.offset + played;
  const part = w.to - w.from;
  return w.from + ((((w.offset - w.from + played) % part) + part) % part);
};

/** Every sound a `playAudio` block names in words, found without running the program. */
export function soundsNamed(p: Production): SoundRef[] {
  const found = new Set<SoundRef>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) for (const v of value) visit(v);
    else if (value && typeof value === 'object') {
      const node = value as Record<string, unknown>;
      const callee = node.callee as { name?: unknown } | undefined;
      const source = (node.args as Record<string, unknown> | undefined)?.audioSource as
        { kind?: unknown; value?: unknown } | undefined;
      if (
        node.kind === 'call' &&
        callee?.name === 'playAudio' &&
        source?.kind === 'text' &&
        typeof source.value === 'string'
      )
        found.add(source.value);
      for (const v of Object.values(node)) visit(v);
    }
  };
  visit(p.program);
  return [...found];
}

export class LiveSounds {
  readonly #options: LiveSoundsOptions;
  /** Each sound's audio once asked for: `null` when the film hasn't got it or it won't read. */
  readonly #buffers = new Map<SoundRef, Promise<BufferLike | null>>();
  readonly #ready = new Map<SoundRef, BufferLike | null>();
  #scenes: ScenePlace[] = [];
  /** The `playAudio` sounds heard since the last pause, by command. */
  #effects = new Map<string, Wanted>();
  #voices = new Map<string, Voice>();
  /** What's still to play, whose sources aren't made yet: most because it's a while off. */
  readonly #waiting = new Map<string, Wanted>();
  /** Set while something in `#waiting` is further off than `AHEAD_SECONDS`. */
  #looking: ReturnType<typeof setTimeout> | undefined;
  /** What's needed while nothing plays: to start from where `prepare` said, or from a pause. */
  #first: ReadonlySet<SoundRef> = new Set();
  /** The film's sounds come to more than is kept, so nothing more is read before it's needed. */
  #full = false;
  /** How many sources are playing each sound's audio, or are waiting to. */
  readonly #playing = new Map<BufferLike, number>();
  /** Audio let go of that a source is still fading out. */
  readonly #going = new Set<BufferLike>();
  /** The voiced lines, in film seconds, by where they are. */
  #spoken = new Map<string, Line>();
  /** Set while a line from the last run waits to be known live. */
  #unsaid: ReturnType<typeof setTimeout> | undefined;
  /** Each line under speech: between its voices and its track. */
  readonly #ducks: Readonly<Record<SoundLine, GainLike>>;
  /** What `#ducks` were last told, in film seconds. */
  #ducked: Points = [];
  /** While playing: film time `film` is at the context's `at`, and the picture's speed. */
  #clock: { film: number; at: number; speed: number } | null = null;

  constructor(options: LiveSoundsOptions) {
    this.#options = options;
    const duck = (line: SoundLine) => {
      const gain = options.out.context.createGain();
      gain.connect(options.out.track(TRACK_OF[line]));
      return gain;
    };
    this.#ducks = { music: duck('music'), background: duck('background') };
  }

  /**
   * Reads the cues of `scenes`, those carried into the first, and every sound named in words. With
   * `blocks`, it waits only for what's heard soon after `from`, in seconds from the start of the
   * first of `scenes`. The rest are read after that, for as long as they come to less than is kept.
   */
  async prepare(scenes: readonly SceneId[], from = 0): Promise<void> {
    const { production: p, lengthOf, blocks } = this.#options;
    const all = new Set<SoundRef>(blocks ? blocks.map((c) => c.sound) : soundsNamed(p));
    for (const line of SOUND_LINES) {
      for (const scene of scenes) for (const c of musicOf(p, scene, line)) all.add(c.sound);
      const into = scenes[0] === undefined ? null : carriedInto(p, scenes[0], line);
      if (into) all.add(into.cue.sound);
    }
    if (!blocks) {
      await Promise.all([...all].map((s) => this.#buffer(s)));
      return;
    }
    const places: ScenePlace[] = [];
    let start = 0;
    for (const [i, scene] of scenes.entries()) {
      // The last may go on for longer than it did, and so may one whose length isn't known.
      const length = (i < scenes.length - 1 && lengthOf(scene)) || Infinity;
      places.push({ scene, start, length });
      start += length;
      if (!Number.isFinite(length)) break;
    }
    const soon = [...SOUND_LINES.flatMap((l) => musicPlays(p, places, lengthOf, l)), ...blocks]
      .filter((c) => c.end > from && c.start <= from + AHEAD_SECONDS)
      .map((c) => c.sound);
    this.#first = new Set(soon);
    await Promise.all([...this.#first].map((s) => this.#buffer(s)));
    void this.#readRest(all);
  }

  /** Reads `sounds` one after another, until what's read comes to as much as is kept. */
  async #readRest(sounds: Iterable<SoundRef>): Promise<void> {
    for (const s of sounds) {
      this.#letGo();
      if (this.#full || this.#size() >= this.#keep()) return;
      await this.#buffer(s);
    }
    this.#letGo();
  }

  /**
   * A scene started at film time `at` (seconds): the one before it ended there. Its `length`, when
   * it's known already (the Screening room's measured film), places it as the export does; live,
   * it's learned as the next scene starts.
   */
  scene(scene: SceneId, at: number, length?: number): void {
    const last = this.#scenes[this.#scenes.length - 1];
    if (last && !Number.isFinite(last.length))
      this.#scenes[this.#scenes.length - 1] = {
        scene: last.scene,
        start: last.start,
        length: Math.max(0, at - last.start),
        // Kept, so what had faded out by then stays silent up to the cut (S3).
        ...(last.expected === undefined ? {} : { expected: last.expected }),
      };
    const run = this.#options.runLength?.(scene) ?? null;
    this.#scenes.push(
      length !== undefined && Number.isFinite(length)
        ? { scene, start: at, length: Math.max(0, length) }
        : {
            scene,
            start: at,
            length: Infinity,
            ...(run !== null && run > 0 ? { expected: run } : {}),
          },
    );
    this.#plan();
    const lines = this.#options.spoken?.(scene) ?? [];
    for (const s of lines) this.#hear(at + s.start, at + s.end, false);
    if (lines.length > 0) this.#lower(this.#clock ? levelAt(this.#ducked, this.#now()) : undefined);
  }

  /**
   * Plays from film time `time` (seconds) at the picture's `speed`: at the start, after a pause,
   * and when the speed changes, when what's playing goes on at the new pace.
   */
  play(time: number, speed: number): void {
    this.#options.out.wake();
    // At a change of speed, the music under speech goes on from where it is.
    const was = this.#clock ? levelAt(this.#ducked, this.#now()) : undefined;
    this.#clock = { film: time, at: this.#options.out.context.currentTime, speed };
    this.#plan();
    this.#lower(was);
  }

  /**
   * Voiced speak lines in `scene`, as soon as they're known: the music goes down under them. Ones
   * heard while paused aren't spoken, so they don't lower it; a line known late lowers it from
   * where it is, over 10 ms. `at`: which of the scene's places, by its start, for a scene the
   * running order plays twice; the latest without it.
   */
  speech(scene: SceneId, spans: readonly SpokenLike[], at?: number): void {
    if (!this.#clock) return;
    const place = this.#place(scene, at);
    if (!place) return;
    const before = this.#spoken.size;
    for (const s of spans)
      this.#hear(place.start + s.start / MICROS, place.start + s.end / MICROS, true);
    if (this.#spoken.size !== before) this.#lower(levelAt(this.#ducked, this.#now()));
  }

  #hear(start: number, end: number, heard: boolean): void {
    if (end <= start) return;
    // A line from the last run that this one starts near is said, so it stays.
    if (heard)
      for (const s of this.#spoken.values())
        if (!s.heard && Math.abs(s.start - start) <= UNSAID_SECONDS) s.said = true;
    const key = `${start}:${end}`;
    if (!this.#spoken.has(key)) this.#spoken.set(key, { start, end, heard, said: heard });
  }

  /**
   * The runtime's commands for `scene`: each `sound` command plays, from its block's start. Ones
   * heard while paused (Rehearse to here running ahead) don't, as speak lines don't. `at`: which
   * of the scene's places, by its start (seconds), as for `speech`.
   */
  commands(scene: SceneId, commands: readonly CommandLike[], at?: number): void {
    if (!this.#clock) return;
    const place = this.#place(scene, at);
    if (!place) return;
    const p = this.#options.production;
    for (const c of commands) {
      if (c.kind !== 'sound' || c.sound === undefined || c.missing || c.duration <= 0) continue;
      const start = place.start + c.start / MICROS;
      const end = start + c.duration / MICROS;
      const trim = p.manifest.sounds?.find((s) => s.id === c.sound)?.trim.start ?? 0;
      const from = trim + (c.playFrom ?? 0) / MICROS;
      this.#effects.set(`fx:${c.seq ?? `${scene}:${c.start}:${c.sound}`}`, {
        sound: c.sound,
        track: 'effects',
        line: null,
        start,
        end,
        offset: from,
        from,
        to: from + (end - start),
        loop: false,
        gain: effectGain(start, end, c.level),
      });
    }
    this.#plan();
  }

  /** Pause: everything goes quiet over 10 ms. `play` goes on with the music, not the sounds. */
  pause(): void {
    const now = this.#now();
    // Play goes on with the music from here at once, so it's kept.
    if (this.#clock) this.#first = this.#needed();
    for (const key of [...this.#voices.keys()]) this.#silence(key, now);
    this.#waiting.clear();
    clearTimeout(this.#looking);
    this.#looking = undefined;
    this.#effects.clear();
    // Lines don't go on after a pause (spec 06 section 4.5), so they don't lower the music then:
    // only those from the last run still to come stay, as they'll be spoken when Play gets there.
    for (const [key, s] of this.#spoken) if (s.heard || s.start < now) this.#spoken.delete(key);
    this.#ducked = [];
    this.#clock = null;
    clearTimeout(this.#unsaid);
    this.#unsaid = undefined;
  }

  /** The run is over (ended, stopped, or replaced): quiet, and forgets its scenes. */
  end(): void {
    this.pause();
    this.#scenes = [];
    this.#spoken.clear();
  }

  /** Lets the sounds' audio go. The output is the caller's. */
  dispose(): void {
    this.end();
    for (const line of SOUND_LINES) this.#ducks[line].disconnect();
    this.#full = true;
    for (const sound of [...this.#ready.keys()]) this.#drop(sound);
    // Any still being read are given back as they come.
    this.#buffers.clear();
  }

  /** The scene's place starting at `at`, or its latest: live, the one playing. */
  #place(scene: SceneId, at?: number): ScenePlace | undefined {
    const places = this.#scenes.filter((s) => s.scene === scene);
    if (at === undefined) return places[places.length - 1];
    return places.find((s) => Math.abs(s.start - at) < 1 / MICROS);
  }

  /** Film time now, by the audio clock. */
  #now(): number {
    const c = this.#clock;
    if (!c) return 0;
    return c.film + (this.#options.out.context.currentTime - c.at) * c.speed;
  }

  /** When film time `t` is on the audio clock: never before now. */
  #at(t: number): number {
    const c = this.#clock!;
    const now = this.#options.out.context.currentTime;
    return Math.max(now, c.at + (t - c.film) / c.speed);
  }

  #buffer(sound: SoundRef): Promise<BufferLike | null> {
    const asked = this.#buffers.get(sound);
    if (asked) return asked;
    const buffer: Promise<BufferLike | null> = (async () => {
      const bytes = await this.#options.bytes(sound);
      return bytes ? this.#options.out.decode(bytes) : null;
    })()
      .catch(() => null)
      .then((b) => {
        // Unless it was let go of meanwhile (`dispose`).
        if (this.#buffers.get(sound) === buffer) this.#ready.set(sound, b);
        else if (b) giveBack(b);
        return b;
      });
    this.#buffers.set(sound, buffer);
    return buffer;
  }

  #keep(): number {
    return this.#options.blocks ? (this.#options.keep ?? KEEP_BYTES) : Infinity;
  }

  /** What the audio read so far takes up. */
  #size(): number {
    let size = 0;
    for (const b of this.#ready.values()) size += bytesOf(b);
    return size;
  }

  /** What's still to play, or playing, in film seconds. */
  #coming(): Coming[] {
    const now = this.#now();
    return [...this.#waiting.values(), ...(this.#options.blocks ?? [])].filter((c) => c.end > now);
  }

  /** The film time up to which sounds are read now: sooner in the film the faster it plays. */
  #until(): number {
    return this.#now() + AHEAD_SECONDS * (this.#clock?.speed ?? 1);
  }

  /** The sounds that can't be let go of now. */
  #needed(): Set<SoundRef> {
    if (!this.#clock) return new Set(this.#first);
    const until = this.#until();
    return new Set([
      ...[...this.#voices.values()].map((v) => v.sound),
      ...this.#coming().flatMap((c) => (c.start <= until ? [c.sound] : [])),
    ]);
  }

  /** Lets go of audio past what's kept: first what isn't coming again, then what's furthest off. */
  #letGo(): void {
    let size = this.#size();
    if (size <= this.#keep()) return;
    this.#full = true;
    const needed = this.#needed();
    const next = new Map<SoundRef, number>();
    for (const c of this.#coming())
      next.set(c.sound, Math.min(c.start, next.get(c.sound) ?? Infinity));
    const spare = [...this.#ready.keys()]
      .filter((s) => this.#ready.get(s) && !needed.has(s))
      .sort((a, b) => (next.get(b) ?? Infinity) - (next.get(a) ?? Infinity) || 0);
    for (const sound of spare) {
      if (size <= this.#keep()) return;
      size -= bytesOf(this.#ready.get(sound));
      this.#drop(sound);
    }
  }

  /** Lets go of a sound's audio, and gives its memory back once no source has it. */
  #drop(sound: SoundRef): void {
    const buffer = this.#ready.get(sound);
    this.#buffers.delete(sound);
    this.#ready.delete(sound);
    if (!buffer) return;
    if (this.#playing.has(buffer)) this.#going.add(buffer);
    else giveBack(buffer);
  }

  /** The music under the lines known so far, from now: from `was` if it was already playing. */
  #lower(was: number | undefined): void {
    if (!this.#clock) return;
    this.#ducked = duckOf([...this.#spoken.values()]);
    for (const line of SOUND_LINES) this.#ramp(this.#ducks[line], this.#ducked, this.#now(), was);
    this.#watch();
  }

  /**
   * Waits for the first line from the last run not yet known live: by `UNSAID_SECONDS` after its
   * start, one that hasn't come ends there, and the music comes up from where it is.
   */
  #watch(): void {
    clearTimeout(this.#unsaid);
    this.#unsaid = undefined;
    const clock = this.#clock;
    if (!clock) return;
    let due = Infinity;
    for (const s of this.#spoken.values())
      if (!s.said) due = Math.min(due, s.start + UNSAID_SECONDS);
    if (!Number.isFinite(due)) return;
    const now = this.#now();
    // Within a microsecond is there: the clock's arithmetic isn't exact.
    if (due > now + 1 / MICROS) {
      // On the audio clock, so it's checked again if the timer comes early.
      this.#unsaid = setTimeout(() => this.#watch(), ((due - now) / clock.speed) * 1000);
      return;
    }
    // It ends now, so the music comes back up as after a line, unless another is near.
    for (const [key, s] of [...this.#spoken])
      if (!s.said && s.start + UNSAID_SECONDS <= now + 1 / MICROS) {
        s.said = true;
        if (s.end > now) {
          this.#spoken.delete(key);
          this.#spoken.set(`${s.start}:${now}`, { ...s, end: now });
        }
      }
    this.#lower(levelAt(this.#ducked, now));
  }

  /** What should be playing from now, and the voices playing it. */
  #plan(): void {
    if (!this.#clock) return;
    const now = this.#now();
    const wanted = new Map<string, Wanted>(this.#effects);
    const { production, lengthOf } = this.#options;
    for (const line of SOUND_LINES)
      for (const m of musicPlays(production, this.#scenes, lengthOf, line))
        wanted.set(`${line}:${m.scene}:${m.index}`, { ...m, track: TRACK_OF[line], line });
    for (const [key, voice] of this.#voices) {
      const w = wanted.get(key);
      if (!w || w.sound !== voice.sound || w.end <= now) this.#silence(key, now);
    }
    this.#waiting.clear();
    for (const [key, w] of wanted) {
      if (w.end <= now) {
        if (w.line === null) this.#effects.delete(key);
        continue;
      }
      const voice = this.#voices.get(key);
      // A voice ends only sooner as more is known; one that should play longer starts again, as
      // does one still waiting to start, whose start may have moved with the speed.
      if (voice && voice.start <= now && (voice.end === Infinity || w.end <= voice.end))
        this.#goOn(voice, w, now);
      else {
        if (voice) this.#silence(key, now);
        this.#waiting.set(key, w);
      }
    }
    this.#look();
  }

  /**
   * Makes the source of each thing to play soon, or reads its sound first, and looks again as the
   * next comes near. One read late (named by a variable, or just after a jump) starts part-way in,
   * in time.
   */
  #look(): void {
    clearTimeout(this.#looking);
    this.#looking = undefined;
    const clock = this.#clock;
    if (!clock) return;
    const now = this.#now();
    const until = this.#until();
    let next = Infinity;
    for (const [key, w] of [...this.#waiting]) {
      if (w.start > until) next = Math.min(next, w.start);
      else if (w.end <= now) this.#waiting.delete(key);
      else if (!this.#ready.has(w.sound))
        void this.#buffer(w.sound).then(() => {
          if (this.#clock === clock) this.#look();
        });
      else {
        this.#waiting.delete(key);
        const buffer = this.#ready.get(w.sound);
        if (buffer) this.#start(key, w, buffer, now);
      }
    }
    this.#letGo();
    if (Number.isFinite(next))
      // A little after, so a timer that comes early doesn't only set another.
      this.#looking = setTimeout(
        () => this.#look(),
        ((next - until) / clock.speed + LOOK_SLACK_SECONDS) * 1000,
      );
  }

  #start(key: string, wanted: Wanted, buffer: BufferLike, now: number): void {
    const { out } = this.#options;
    // A loop of the whole file joins where its decoded audio ends, sample for sample.
    const to = wanted.loop ? loopEndOf(wanted.to, buffer) : wanted.to;
    const w = to === wanted.to ? wanted : { ...wanted, to };
    const from = Math.max(now, w.start);
    const source = out.context.createBufferSource();
    const gain = out.context.createGain();
    source.buffer = buffer;
    source.loop = w.loop;
    if (w.loop) {
      source.loopStart = w.from;
      source.loopEnd = w.to;
    }
    source.playbackRate.value = this.#clock!.speed;
    source.connect(gain);
    gain.connect(w.line === null ? out.track(w.track) : this.#ducks[w.line]);
    const voice: Voice = {
      sound: w.sound,
      start: from,
      source,
      gain,
      end: w.end,
      points: w.gain,
    };
    this.#playing.set(buffer, (this.#playing.get(buffer) ?? 0) + 1);
    source.onended = () => {
      gain.disconnect();
      source.buffer = null;
      const others = this.#playing.get(buffer)! - 1;
      if (others > 0) this.#playing.set(buffer, others);
      else {
        this.#playing.delete(buffer);
        if (this.#going.delete(buffer)) giveBack(buffer);
      }
      if (this.#voices.get(key) !== voice) return;
      this.#voices.delete(key);
      this.#letGo();
    };
    this.#ramp(gain, w.gain, from);
    source.start(this.#at(from), positionAt(w, from));
    if (Number.isFinite(w.end)) source.stop(this.#at(w.end));
    this.#voices.set(key, voice);
  }

  /** A voice already playing goes on, at the picture's pace, to its new loudness and end. */
  #goOn(voice: Voice, w: Wanted, now: number): void {
    const at = this.#at(now);
    voice.source.playbackRate.cancelScheduledValues(at);
    voice.source.playbackRate.setValueAtTime(this.#clock!.speed, at);
    const was = levelAt(voice.points, now);
    this.#ramp(voice.gain, w.gain, now, was);
    // Its stop again, on the clock as it is now: the last `stop` called is the one that counts.
    if (Number.isFinite(w.end)) voice.source.stop(this.#at(w.end));
    voice.end = w.end;
    voice.points = w.gain;
  }

  /** Schedules `points` from film time `from`, from the level `was` if it was playing. */
  #ramp(gain: GainLike, points: Points, from: number, was?: number): void {
    const param = gain.gain;
    param.cancelScheduledValues(this.#at(from));
    let after = from;
    if (was === undefined) param.setValueAtTime(levelAt(points, from), this.#at(from));
    else {
      // From where it was to where it's now meant to be, over 10 ms, so nothing clicks.
      after = from + CLICK_FREE_SECONDS;
      param.setValueAtTime(was, this.#at(from));
      param.linearRampToValueAtTime(levelAt(points, after), this.#at(after));
    }
    for (const [t, level] of points)
      if (t > after) param.linearRampToValueAtTime(level, this.#at(t));
  }

  /** Quiet over 10 ms, then stopped. */
  #silence(key: string, now: number): void {
    const voice = this.#voices.get(key);
    if (!voice) return;
    this.#voices.delete(key);
    if (!this.#clock) return;
    const param = voice.gain.gain;
    const at = this.#at(now);
    param.cancelScheduledValues(at);
    param.setValueAtTime(levelAt(voice.points, now), at);
    param.linearRampToValueAtTime(0, at + CLICK_FREE_SECONDS);
    voice.source.stop(at + CLICK_FREE_SECONDS);
  }
}
