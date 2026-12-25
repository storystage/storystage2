/**
 * A scene's planned length and its length now (decision 0097; workplan 10.11): "Planned 3 s, now
 * 7 s". The plan is its frames' lengths added up, and only the learner changes it. Now is how long
 * the scene's own blocks took the last time anything played it (Rehearse, the Screening room or the
 * automatic check, all from the player's one answer), so nothing plays a scene just to fill it in.
 */
import { planFromRun, wholeSeconds } from '@storystage/check';
import type { MeasuredBlock, MeasuredScene } from '@storystage/playback';
import type { Production, SceneId } from '@storystage/production';
import type { SceneSetup } from '@storystage/story-api';
import { hearsViewer } from '../filmKind/filmKind.ts';
import { sceneFrames, setLength } from '../storyboard/frames.ts';

/** A scene as it last played, with the code and set-up it played, to tell when they've changed. */
interface KeptLength {
  readonly scene: MeasuredScene;
  readonly blocks: readonly MeasuredBlock[];
  readonly program: Production['program'];
  readonly setup: SceneSetup | undefined;
  /** Whether its blocks heard the viewer: a switch of film kind changes it (0097). */
  readonly hears: boolean;
}

/** A scene that has just played, with the film as it was then. */
export interface PlayedScene {
  readonly film: Production;
  readonly scene: MeasuredScene;
  readonly blocks: readonly MeasuredBlock[];
}

/** Told each scene as it plays: by Rehearse, the Screening room and the automatic check. */
export type OnPlayed = (played: PlayedScene) => void;

/** Each scene's length when it last played, while the film is open: never saved. */
export type SceneLengths = ReadonlyMap<SceneId, KeptLength>;

export const NO_LENGTHS: SceneLengths = new Map();

const setupOf = (p: Production, scene: SceneId) => p.scenes.find((s) => s.id === scene)?.setup;

export const withLength = (
  lengths: SceneLengths,
  { film, scene, blocks }: PlayedScene,
): SceneLengths =>
  new Map([
    ...lengths,
    [
      scene.scene,
      {
        scene,
        blocks,
        program: film.program,
        setup: setupOf(film, scene.scene),
        hears: hearsViewer(film, scene.scene),
      },
    ],
  ]);

export interface NowLength {
  /** Whole seconds, rounded up, so a plan that matches is never shorter than the scene. */
  readonly seconds: number;
  /** It then waits for the viewer, for as long as they take: "now 7 s+". */
  readonly waits: boolean;
  readonly played: Pick<KeptLength, 'scene' | 'blocks'>;
}

export interface PlannedAndNow {
  /** `null` for a scene with no frames, which has no plan. */
  readonly planned: number | null;
  /** `null` until the scene's code and set-up, as they are, have played. */
  readonly now: NowLength | null;
}

export function lengthsOf(lengths: SceneLengths, p: Production, scene: SceneId): PlannedAndNow {
  const frames = sceneFrames(p, scene);
  const kept = lengths.get(scene);
  const holds =
    kept &&
    kept.program === p.program &&
    kept.setup === setupOf(p, scene) &&
    kept.hears === hearsViewer(p, scene);
  // A scene that's only storyboarded has no length yet: its plan mustn't look wrong (S1).
  const coded = kept?.blocks.some(
    (b) => b.scene === scene && b.at <= kept.scene.start + kept.scene.own,
  );
  const seconds = kept ? wholeSeconds(kept.scene.own) : 0;
  return {
    planned: frames.length === 0 ? null : frames.reduce((sum, f) => sum + f.lengthSeconds, 0),
    now: holds && coded && seconds > 0 ? { seconds, waits: kept.scene.waits, played: kept } : null,
  };
}

export interface PlanToNow {
  /** What the frames then add up to: what the button says. */
  readonly total: number;
  /** A frame would need more than a frame can have, so the plan can't match. */
  readonly tooLong: boolean;
  /** How many frames' lengths change. */
  readonly changed: number;
  readonly production: Production;
}

/** The plan made to match now: each frame as long as it lasts (`planFromRun`). */
export function planToNow(p: Production, scene: SceneId, now: NowLength): PlanToNow {
  const frames = sceneFrames(p, scene);
  const plan = planFromRun(now.played.scene, frames, now.played.blocks);
  return {
    total: plan.total,
    tooLong: plan.tooLong,
    changed: frames.filter((f) => plan.frames.get(f.id) !== f.lengthSeconds).length,
    production: frames.reduce((q, f) => setLength(q, f.id, plan.frames.get(f.id)!), p),
  };
}
