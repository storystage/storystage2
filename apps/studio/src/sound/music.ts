/**
 * The timeline's cue changes (`07-ux.md` section 7.7; decision 0076, workplan 7.17), for its two
 * lines that hold cues, Music and Background sound (workplan 11.13): adding, changing, dragging
 * and removing cues, "Stop here", and moving a cue from Music to Background sound. Pure, for the
 * Sound view's timeline and its tests. Where each cue is heard is `@storystage/sound`'s
 * (`heardMusic`), which Rehearse and the export play by.
 */
import {
  SOUND_LIMITS,
  stopOf,
  withSceneCues,
  withSceneStop,
  type MusicCue,
  type Production,
  type SceneId,
  type SoundClip,
  type SoundLine,
  type SoundStop,
} from '@storystage/production';
import { carriedInto, musicOf, SHORTEST_CUE, type SceneLength } from '@storystage/sound';

export {
  heardMusic,
  musicOf,
  partOf,
  SHORTEST_CUE,
  type CarriedCue,
  type HeardCue,
  type HeardMusic,
  type SceneLength,
} from '@storystage/sound';

/** The latest a cue can start: a sound's own longest. */
export const LATEST_START = SOUND_LIMITS.seconds;

/** A tenth of a second, as the timeline keeps times. */
export const tenth = (seconds: number) => Math.round(seconds * 10) / 10;
const between = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (seconds: number) => Math.round(seconds * 1000) / 1000;

/**
 * What a cue's sums need of the sound it plays: an imported clip, as trimmed, or a shelf sound,
 * played whole (spec 17 section 2b), which `shelfCueSound` makes.
 */
export interface CueSound {
  readonly id: string;
  readonly label: string;
  readonly trim: { readonly start: number; readonly end: number };
}

/** The shelf's sounds by id, as the timeline needs them: a name and the file's length. */
export type ShelfLookup = (
  id: string,
) => { readonly displayName: string; readonly length: number } | undefined;

/** A shelf sound as a cue plays it: the whole file. */
export const shelfCueSound = (s: {
  readonly id: string;
  readonly displayName: string;
  readonly length: number;
}): CueSound => ({ id: s.id, label: s.displayName, trim: { start: 0, end: s.length } });

/** How long a new background sound, or a new "Stop here", fades out over: 1 second. */
export const FADE_OUT_SECONDS = 1;

/**
 * A new cue: the whole trimmed sound from `start`, at full volume. Music has no fades or loop; a
 * background sound loops, and fades out where it stops (the owner's choice, 28 Dec 2026).
 */
export const cueFor = (clip: CueSound, start: number, line: SoundLine = 'music'): MusicCue => ({
  sound: clip.id,
  start: tenth(between(start, 0, LATEST_START)),
  from: 0,
  to: trimmedOf(clip),
  fadeIn: 0,
  fadeOut: line === 'background' ? Math.min(FADE_OUT_SECONDS, trimmedOf(clip)) : 0,
  loop: line === 'background',
  volume: 1,
  carriesOn: false,
});

export type CueChange =
  | { readonly ok: true; readonly production: Production; readonly index: number }
  | { readonly ok: false; readonly reason: 'taken'; readonly at: number }
  | { readonly ok: false; readonly reason: 'full' | 'gone' };

/** `clip` as a new cue at `start`, unless one starts then or the line has all it can hold. */
export function addCue(
  p: Production,
  scene: SceneId,
  clip: CueSound,
  start: number,
  line: SoundLine = 'music',
): CueChange {
  return withCue(p, scene, line, cueFor(clip, start, line));
}

/** `cue` on `line`, unless one starts when it does or the line is full. */
function withCue(p: Production, scene: SceneId, line: SoundLine, cue: MusicCue): CueChange {
  const music = musicOf(p, scene, line);
  if (music.length >= SOUND_LIMITS.cues) return { ok: false, reason: 'full' };
  if (music.some((c) => c.start === cue.start))
    return { ok: false, reason: 'taken', at: cue.start };
  return placed(p, scene, line, [...music, cue], cue);
}

/**
 * Cue `index` changed by `patch`, kept to what it can be: a start from 0, the part inside the
 * trimmed sound and at least a tenth of a second, the fades together no longer than the part, and
 * a volume from 0 to 1. Refused if it would start when another cue does.
 */
export function changeCue(
  p: Production,
  scene: SceneId,
  index: number,
  patch: Partial<Omit<MusicCue, 'sound'>>,
  shelf?: ShelfLookup,
  line: SoundLine = 'music',
): CueChange {
  const music = musicOf(p, scene, line);
  const old = music[index];
  if (!old) return { ok: false, reason: 'gone' };
  const sound = soundOf(p, old, shelf);
  const length = sound ? trimmedOf(sound) : Math.max(old.to, patch.to ?? 0);
  const start = tenth(between(patch.start ?? old.start, 0, LATEST_START));
  // Each end of the part moves alone, as far as the other allows.
  const from = round(between(patch.from ?? old.from, 0, old.to - SHORTEST_CUE));
  const to = round(between(patch.to ?? old.to, from + SHORTEST_CUE, Math.max(length, from)));
  const part = round(to - from);
  // The fade changed keeps its length if it can; the other gives way.
  let fadeIn = round(between(patch.fadeIn ?? old.fadeIn, 0, part));
  let fadeOut = round(between(patch.fadeOut ?? old.fadeOut, 0, part));
  if (fadeIn + fadeOut > part) {
    if (patch.fadeOut !== undefined && patch.fadeIn === undefined) fadeIn = round(part - fadeOut);
    else fadeOut = round(part - fadeIn);
  }
  const cue: MusicCue = {
    ...old,
    ...patch,
    start,
    from,
    to,
    fadeIn,
    fadeOut,
    volume: between(patch.volume ?? old.volume, 0, 1),
  };
  if (music.some((c, i) => i !== index && c.start === cue.start))
    return { ok: false, reason: 'taken', at: cue.start };
  return placed(
    p,
    scene,
    line,
    music.map((c, i) => (i === index ? cue : c)),
    cue,
  );
}

/** What a drag on the timeline holds: the bar, its two handles or one of its fades' corners. */
export type CueGrip = 'move' | 'from' | 'to' | 'fadeIn' | 'fadeOut';

/**
 * Cue `index` as a drag of `seconds` (right is later) on `grip` leaves it, from where it was when
 * the drag began: the bar moves the start; the left handle moves the start with Play from, so the
 * part that's left is heard where it was; the right handle moves Play to; a fade's corner lengthens
 * or shortens its fade. Kept as `changeCue` keeps a change.
 */
export function dragCue(
  p: Production,
  scene: SceneId,
  index: number,
  grip: CueGrip,
  seconds: number,
  shelf?: ShelfLookup,
  line: SoundLine = 'music',
): CueChange {
  const old = musicOf(p, scene, line)[index];
  if (!old) return { ok: false, reason: 'gone' };
  const by = tenth(seconds);
  switch (grip) {
    case 'move':
      return changeCue(p, scene, index, { start: old.start + by }, shelf, line);
    case 'from': {
      const d = round(
        between(by, -Math.min(old.from, old.start), old.to - SHORTEST_CUE - old.from),
      );
      return changeCue(p, scene, index, { start: old.start + d, from: old.from + d }, shelf, line);
    }
    case 'to':
      return changeCue(p, scene, index, { to: old.to + by }, shelf, line);
    case 'fadeIn':
      return changeCue(p, scene, index, { fadeIn: old.fadeIn + by }, shelf, line);
    case 'fadeOut':
      return changeCue(p, scene, index, { fadeOut: old.fadeOut - by }, shelf, line);
  }
}

/** The scene without cue `index` of `line`; with its last gone, the line has none. */
export const removeCue = (
  p: Production,
  scene: SceneId,
  index: number,
  line: SoundLine = 'music',
): Production =>
  withSceneCues(
    p,
    scene,
    line,
    musicOf(p, scene, line).filter((_, i) => i !== index),
  );

/**
 * The latest "Stop here" can be in `scene`: a run's end, or the start of the scene's own first cue
 * on `line`, which takes over from there. By the storyboard's plan, the end isn't known yet.
 */
export const latestStop = (
  p: Production,
  scene: SceneId,
  length: SceneLength,
  line: SoundLine,
): number =>
  Math.min(
    length.from === 'run' ? Math.floor(length.seconds * 10) / 10 : LATEST_START,
    musicOf(p, scene, line)[0]?.start ?? Infinity,
  );

/** The scene with its stop on `line` changed by `patch`, or a new one, kept to where it can be. */
export function putStop(
  p: Production,
  scene: SceneId,
  length: SceneLength,
  line: SoundLine,
  patch: Partial<SoundStop>,
): Production {
  const s = p.scenes.find((x) => x.id === scene);
  const now = { at: 0, fadeOut: FADE_OUT_SECONDS, ...(s ? stopOf(s, line) : null), ...patch };
  return withSceneStop(p, scene, line, {
    // To a tenth, never past where it can be.
    at: Math.min(tenth(Math.max(0, now.at)), latestStop(p, scene, length, line)),
    fadeOut: tenth(between(now.fadeOut, 0, LATEST_START)),
  });
}

/**
 * Music cue `index` as a background sound, at the same time and played the same way. The "Stop
 * here" that silences it in a later scene goes with it; one for another piece of music stays, and
 * so does one other music now carries on to.
 */
export function toBackground(p: Production, scene: SceneId, index: number): CueChange {
  const cue = musicOf(p, scene)[index];
  if (!cue) return { ok: false, reason: 'gone' };
  const moved = withCue(removeCue(p, scene, index), scene, 'background', cue);
  if (!moved.ok) return moved;
  const at = stoppedIn(p, scene, cue);
  const later = at && moved.production.scenes.find((s) => s.id === at);
  const stop = later && stopOf(later, 'music');
  if (!later || !stop || stopOf(later, 'background')) return moved;
  // Carried no further than another background sound, it needs no stop there.
  if (carriedInto(moved.production, later.id, 'background')?.cue !== cue) return moved;
  const both = withSceneStop(moved.production, later.id, 'background', stop);
  return {
    ...moved,
    production: carriedInto(both, later.id) ? both : withSceneStop(both, later.id, 'music', null),
  };
}

/** The later scene whose stop silences `cue`, carried on from `scene`'s music, if one does. */
function stoppedIn(p: Production, scene: SceneId, cue: MusicCue): SceneId | null {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  for (const id of order.slice(order.indexOf(scene) + 1)) {
    const s = p.scenes.find((x) => x.id === id);
    if (!s || carriedInto(p, id)?.cue !== cue) return null;
    const stop = stopOf(s, 'music');
    if (stop && stop.at <= (musicOf(p, id)[0]?.start ?? Infinity)) return id;
  }
  return null;
}

/** The production with `cues`, and where `cue` landed in start order. */
function placed(
  p: Production,
  scene: SceneId,
  line: SoundLine,
  cues: readonly MusicCue[],
  cue: MusicCue,
): CueChange {
  const production = withSceneCues(p, scene, line, cues);
  return { ok: true, production, index: musicOf(production, scene, line).indexOf(cue) };
}

/** How long a sound plays as trimmed. */
export const trimmedOf = (clip: CueSound) => round(clip.trim.end - clip.trim.start);

/** The film's sound a cue plays, or `null` when the film hasn't got it. */
export const clipOf = (p: Production, cue: MusicCue): SoundClip | null =>
  p.manifest.sounds?.find((c) => c.id === cue.sound) ?? null;

/** The sound a cue plays: the film's own, or the shelf's, or `null` when neither has it. */
export function soundOf(p: Production, cue: MusicCue, shelf?: ShelfLookup): CueSound | null {
  const clip = clipOf(p, cue);
  if (clip) return clip;
  const onShelf = shelf?.(cue.sound);
  return onShelf ? shelfCueSound({ id: cue.sound, ...onShelf }) : null;
}

const RULER_STEPS = [1, 2, 5, 10, 15, 30, 60];

/** Seconds between the ruler's labels at `pxPerSecond`, at least 48 px apart. */
export const rulerStep = (pxPerSecond: number): number =>
  RULER_STEPS.find((s) => s * pxPerSecond >= 48) ?? 60;
