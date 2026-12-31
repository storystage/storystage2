/**
 * What setting the stage needs of a scene, kept with it so the studio and the Prompter share one
 * step: a scene's frames in order, a sketch's standard height on its frame, and a scene's
 * backdrop parts and camera. Pure functions from one production to the next.
 */
import type { Frame, Production, SceneId } from '@storystage/production';
import type { SceneSetup, Transform } from '@storystage/story-api';

/** A scene's frames in order. */
export const sceneFrames = (p: Production, scene: SceneId): Frame[] =>
  p.frames.filter((f) => f.scene === scene).sort((a, b) => a.order - b.order);

/** A sketch's height on its frame at size 1, as a share of the frame's height (07-ux 6.5). */
export const STANDARD_HEIGHT = 0.3;

/** The parts of a backdrop a Backstage item can set: its class says which (`Ground`, `Sky`…). */
export const BACKDROP_PARTS = ['ground', 'sky', 'lighting'] as const;
export type BackdropPart = (typeof BACKDROP_PARTS)[number];

/** Which part a backdrop item sets, from its class, or `null`. */
export function backdropPartOf(storyClass: string): BackdropPart | null {
  const part = storyClass.toLowerCase();
  return (BACKDROP_PARTS as readonly string[]).includes(part) ? (part as BackdropPart) : null;
}

/**
 * The part of the scene a Backstage item sets, or `null` if it isn't a backdrop. A shipped sky is
 * of the class `Scene`, as the Story API has no sky class (spec 17 section 2).
 */
export function partOfBackdrop(item: {
  readonly section: string;
  readonly class: string;
}): BackdropPart | null {
  if (item.section !== 'backdrops') return null;
  return item.class === 'Scene' ? 'sky' : backdropPartOf(item.class);
}

/**
 * The production with a scene's backdrop chosen, inside a step only, as `withBackdrop` says. A
 * picture sky brings the lighting of its own name, made to suit it, so a night isn't lit like noon
 * (S3). The fog stays: its colour follows the sky's.
 */
export function withChosenBackdrop(
  p: Production,
  scene: SceneId,
  part: BackdropPart,
  id: string,
): Production {
  const set = withBackdrop(p, scene, part, id);
  return part === 'sky' && id.startsWith(SHIPPED_SKY)
    ? withBackdrop(set, scene, 'lighting', id.replace('/Sky/', '/Lighting/'))
    : set;
}

/** Each sky Backstage ships has a lighting of its name in the stage; a studio test checks. */
const SHIPPED_SKY = 'storystage/Sky/';

/**
 * The production with one scene's ground, sky or lighting set to a Backstage item. It changes the
 * set-up directly, outside the production's steps: use it inside a step, as
 * `placeFromStoryboard` does, with an id checked against Backstage first, never with a model's
 * raw input (S4's review). A new ground is as solid as it's made: the last one's `groundOpacity`
 * goes, or the ground just chosen might not be seen.
 */
export function withBackdrop(
  p: Production,
  scene: SceneId,
  part: BackdropPart,
  id: string,
): Production {
  return withSetup(p, scene, (setup) => {
    const { groundOpacity, ...others } = setup.backdrop;
    const kept = part === 'ground' || groundOpacity === undefined ? {} : { groundOpacity };
    return { ...setup, backdrop: { ...others, ...kept, [part]: id } };
  });
}

/** One scene's set-up changed by `change`, directly: inside a step only, as `withCamera` says. */
export function withSetup(
  p: Production,
  scene: SceneId,
  change: (setup: SceneSetup) => SceneSetup,
): Production {
  return {
    ...p,
    scenes: p.scenes.map((s) => (s.id !== scene ? s : { ...s, setup: change(s.setup) })),
  };
}

/**
 * The production with the scene's camera moved: Move the camera here, or its handles. It changes
 * the set-up directly, outside the production's steps: use it inside a step, with a transform
 * worked out or checked first, never with a model's raw input.
 */
export function withCamera(p: Production, scene: SceneId, transform: Transform): Production {
  return withSetup(p, scene, (setup) => ({ ...setup, camera: { ...setup.camera, transform } }));
}
