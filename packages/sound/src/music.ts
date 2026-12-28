/**
 * Where a scene's music is heard (`07-ux.md` section 7.7; spec 03 section 2.3; decision 0076): each
 * cue's bar, its fades, loops and crossfades, and the cue carried in from an earlier scene, up to
 * its "Stop here". Background sounds are a second line by the same rules (workplan 11.13). The
 * Sound view draws these, and `musicPlays` plays them by the same rules. Pure. Moved from the
 * studio's `sound/music.ts` (S5's), which keeps the cue changes.
 */
import {
  cuesOf,
  MUSIC_CROSSFADE_SECONDS,
  stopOf,
  type MusicCue,
  type Production,
  type SceneId,
  type SoundLine,
  type SoundStop,
} from '@storystage/production';

/** The shortest part a cue can play, in seconds (as the trim dialog keeps). */
export const SHORTEST_CUE = 0.1;

/** A scene's length, from the storyboard's plan or a whole Rehearse run. */
export interface SceneLength {
  readonly seconds: number;
  readonly from: 'plan' | 'run';
}

/** A cue as the timeline draws it, in seconds from the scene's start. */
export interface HeardCue {
  /** Its place in the scene's music, in start order. */
  readonly index: number;
  readonly cue: MusicCue;
  readonly start: number;
  readonly end: number;
  /** What ends it: its own end, the next cue, or the end of the scene (or the timeline). */
  readonly until: 'own' | 'next' | 'scene';
  /** Where each loop starts again. */
  readonly loops: readonly number[];
  readonly fadeIn: readonly [number, number] | null;
  readonly fadeOut: readonly [number, number] | null;
  /**
   * The crossfade into the next cue: from the next cue's start, for a second (or to this one's own
   * end or the scene's, if sooner). The next cue starts where the learner put it, and this one
   * fades out under it.
   */
  readonly crossfade: readonly [number, number] | null;
  /** The crossfade from the cue before (or the one carried in), as this one comes in under it. */
  readonly crossfadeIn: readonly [number, number] | null;
  /** It starts after a run's end, so it isn't heard yet. Never by a plan. */
  readonly past: boolean;
}

/**
 * A cue carried on from an earlier scene, heard from 0 until this scene's first cue takes over, a
 * second into it as they crossfade, until its stop, or to the scene's end.
 */
export interface CarriedCue {
  readonly cue: MusicCue;
  readonly scene: SceneId;
  readonly end: number;
  /** The crossfade into this scene's first cue, if one is heard. */
  readonly crossfade: readonly [number, number] | null;
  /** "Stop here", where this scene silences it. */
  readonly stop: SoundStop | null;
  /** Where it fades out: into its stop here, or by a run's end for a stop as the next scene starts. */
  readonly fadeOut: readonly [number, number] | null;
}

export interface HeardMusic {
  readonly cues: readonly HeardCue[];
  readonly carried: CarriedCue | null;
  /**
   * This scene's stop if it does nothing now, and why: nothing is carried in, or a cue of the
   * scene's own has taken over before it. It's kept, as moving scenes can bring it into use again.
   */
  readonly idleStop: { readonly stop: SoundStop; readonly why: 'nothing' | 'after' } | null;
  /** The timeline's length: the scene's, or further to show a cue that starts after it. */
  readonly span: number;
}

/** How long a cue's part plays once. */
export const partOf = (cue: MusicCue) => Math.max(SHORTEST_CUE, cue.to - cue.from);

/** Seconds to a thousandth, as the timeline and the player keep times. */
const round = (seconds: number) => Math.round(seconds * 1000) / 1000;

const sceneOf = (p: Production, scene: SceneId) => p.scenes.find((s) => s.id === scene);

/** A scene's cues on `line`, in start order: its music, unless it's asked for the other. */
export function musicOf(
  p: Production,
  scene: SceneId,
  line: SoundLine = 'music',
): readonly MusicCue[] {
  const s = sceneOf(p, scene);
  return s ? cuesOf(s, line) : [];
}

/**
 * The stop at 0 of the scene after `scene` in the running order: what plays on out of `scene`
 * fades out at its end instead, over the stop's own fade.
 */
export function stopAtEnd(
  p: Production,
  scene: SceneId,
  line: SoundLine = 'music',
): SoundStop | null {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  const i = order.indexOf(scene);
  const next = i >= 0 ? order[i + 1] : undefined;
  const after = next !== undefined ? sceneOf(p, next) : undefined;
  const stop = after ? stopOf(after, line) : null;
  return stop?.at === 0 ? stop : null;
}

/**
 * A scene's music as it's heard over `length`: a run's length ends every cue there and greys one
 * that starts after it; a plan's draws each to its end. A later cue takes over at its own start,
 * and the one before plays on under it for `MUSIC_CROSSFADE_SECONDS` as they crossfade. A length
 * of `Infinity` (a scene still playing) ends nothing. "Stop here" ends what's carried in, unless
 * the scene's own first cue starts before it; one after the scene's end counts at the end.
 */
export function heardMusic(
  p: Production,
  scene: SceneId,
  length: SceneLength,
  line: SoundLine = 'music',
): HeardMusic {
  const music = musicOf(p, scene, line);
  const sceneEnd = Math.max(0, length.seconds);
  const run = length.from === 'run';
  const carried = carriedInto(p, scene, line);
  const own = sceneOf(p, scene);
  const kept = own ? stopOf(own, line) : null;
  // By the cues as they're placed, heard in this run or not, so a short run doesn't change it.
  const stop = carried && kept && kept.at <= (music[0]?.start ?? Infinity) ? kept : null;
  // A stop after a run's end counts at the end. A plan's end isn't known, so it's shown there.
  const stopAt = run ? 0 : (stop?.at ?? 0);
  const span = Math.max(1, sceneEnd, stopAt, ...music.map((c) => c.start + partOf(c)));
  const last = run ? sceneEnd : span;
  const endStop = stopAtEnd(p, scene, line);
  const heard = (c: MusicCue | undefined) => c !== undefined && (!run || c.start < sceneEnd);
  const first = heard(music[0]) ? music[0]!.start : Infinity;
  const carriedEnd = round(Math.min(last, stop ? stop.at : first + MUSIC_CROSSFADE_SECONDS));
  const carriedFade = (): readonly [number, number] | null => {
    const by = stop ?? (run && Number.isFinite(last) && first >= last ? endStop : null);
    return by && by.fadeOut > 0 && carriedEnd > 0
      ? [round(Math.max(0, carriedEnd - by.fadeOut)), carriedEnd]
      : null;
  };
  const cues: HeardCue[] = [];
  let cutBefore = carried !== null && stop === null && first < last;
  for (const [index, cue] of music.entries()) {
    const part = partOf(cue);
    const past = !heard(cue);
    const next = heard(music[index + 1]) ? music[index + 1]!.start : Infinity;
    const itsEnd = cue.loop ? Infinity : cue.start + part;
    const limit = past ? cue.start + part : last;
    const cut = next < Math.min(itsEnd, limit);
    const end = round(Math.min(itsEnd, limit, cut ? next + MUSIC_CROSSFADE_SECONDS : Infinity));
    const until = cut ? 'next' : !cue.loop && end === round(itsEnd) ? 'own' : 'scene';
    // The fade out ends wherever the cue stops, unless a crossfade takes it (the owner's choice,
    // 27 Nov): its own end, or a run's end of a scene it doesn't carry on from. One that would
    // carry on, but for a stop as the next scene starts, fades out by that stop's fade.
    const wouldCarry = cue.carriesOn && index === music.length - 1;
    const carries = wouldCarry && endStop === null;
    const fade = wouldCarry && endStop && until === 'scene' ? endStop.fadeOut : cue.fadeOut;
    const fadesOut =
      fade > 0 &&
      Number.isFinite(end) &&
      (until === 'own' || (until === 'scene' && run && !past && !carries));
    const loops: number[] = [];
    if (cue.loop && Number.isFinite(end))
      for (let t = cue.start + part; t < end - 1e-9; t += part) loops.push(round(t));
    cues.push({
      index,
      cue,
      start: cue.start,
      end,
      until,
      loops,
      fadeIn: cue.fadeIn > 0 ? [cue.start, round(Math.min(end, cue.start + cue.fadeIn))] : null,
      fadeOut: fadesOut ? [round(Math.max(cue.start, end - fade)), end] : null,
      crossfade: cut ? [round(next), end] : null,
      crossfadeIn:
        cutBefore && !past
          ? [cue.start, round(Math.min(end, cue.start + MUSIC_CROSSFADE_SECONDS))]
          : null,
      past,
    });
    cutBefore = cut;
  }
  return {
    cues,
    carried: carried && {
      cue: carried.cue,
      scene: carried.scene,
      end: carriedEnd,
      crossfade: stop === null && first < last ? [round(first), carriedEnd] : null,
      stop,
      fadeOut: carriedFade(),
    },
    idleStop: kept && !stop ? { stop: kept, why: carried ? 'after' : 'nothing' } : null,
    span,
  };
}

/**
 * The cue an earlier scene in the running order carries on into `scene`: the last cue of the
 * nearest earlier scene with music, if it carries on and no scene between them stops it. The
 * scene's own stop may silence it here (`heardMusic`).
 */
export function carriedInto(
  p: Production,
  scene: SceneId,
  line: SoundLine = 'music',
): { readonly cue: MusicCue; readonly scene: SceneId } | null {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  for (let i = order.indexOf(scene) - 1; i >= 0; i--) {
    const before = sceneOf(p, order[i]!);
    if (!before) continue;
    const music = cuesOf(before, line);
    if (music.length === 0) {
      if (stopOf(before, line)) return null;
      continue;
    }
    const last = music[music.length - 1]!;
    return last.carriesOn ? { cue: last, scene: order[i]! } : null;
  }
  return null;
}
