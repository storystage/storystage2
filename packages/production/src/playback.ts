/**
 * WP8.3: which scene plays next, and how one scene gives way to the next
 * (`docs/spec/03-production-format.md`, section 3). Pure: the player (Storyboard play, the
 * Screening room, the export) asks, and the runtime and the stage do the playing.
 *
 * Agreed with S6 (the Story API's `goToScene`, `crossfade` and `fadeToBlack`) and S3 (the stage
 * draws fades and crossfades) on 8 Nov 2026, and with S2 (the runtime's `sceneChange` message).
 */
import type { Program } from '@storystage/ast';
import { findEvent, isViewerEvent, type Micros } from '@storystage/story-api';
import { isInteractive } from './film-kind.ts';
import type { Production, SceneId, Transition } from './types.ts';

/** Play stops after this many scene starts: `goToScene` can go backwards, so a film might never end. */
export const SCENE_START_LIMIT = 200;

/** Why a scene ended. */
export type SceneEnding =
  /** Its script method and its last stage command have finished, and nothing waits on the viewer. */
  | { readonly kind: 'finished' }
  /** `goToScene(scene)`: no more of this scene's code runs. The runtime's `sceneChange` carries this, `crossfade` and `fadeToBlack`. */
  | { readonly kind: 'goToScene'; readonly scene: string }
  /** `crossfade(scene; duration)`. */
  | { readonly kind: 'crossfade'; readonly scene: string; readonly duration: Micros }
  /** `fadeToBlack(; duration)`: the scene ends, and the next in running order fades in. */
  | { readonly kind: 'fadeToBlack'; readonly duration: Micros };

export type NextScene =
  | { readonly kind: 'scene'; readonly scene: SceneId; readonly transition: Transition }
  /** The film is over. `fadeOut` is set when it ends by fading to black. */
  | { readonly kind: 'end'; readonly fadeOut: Micros | null }
  /** `goToScene` or `crossfade` named a scene the production doesn't have. */
  | { readonly kind: 'noSuchScene'; readonly scene: string }
  | { readonly kind: 'tooManyScenes'; readonly limit: number };

/** The scene a production starts with: the first in running order, or none. */
export function firstScene(p: Production): SceneId | null {
  return p.manifest.runningOrder[0]?.scene ?? null;
}

/**
 * What plays after `ended`, which ended as `ending`, with `started` scene starts so far (the
 * first scene counts as one).
 *
 * - **Finished:** the next scene in running order, with the ended scene's transition. After the
 *   last scene, the film ends; the last scene's transition is ignored.
 * - **`goToScene`:** that scene, with the ended scene's transition. Play carries on in running
 *   order from there.
 * - **`crossfade`:** that scene, with a crossfade of the given duration, whatever the running
 *   order says.
 * - **`fadeToBlack`:** the next scene in running order, with a fade to black of the given
 *   duration; after the last scene, the film ends in black.
 */
export function nextScene(
  p: Production,
  ended: SceneId,
  ending: SceneEnding,
  started: number,
): NextScene {
  const order = p.manifest.runningOrder;
  const at = order.findIndex((r) => r.scene === ended);
  const own: Transition = at === -1 ? CUT : order[at]!.transition;
  const following = at === -1 ? undefined : order[at + 1];

  let next: { scene: SceneId; transition: Transition } | null;
  switch (ending.kind) {
    case 'finished':
      next = following ? { scene: following.scene, transition: own } : null;
      if (!next) return { kind: 'end', fadeOut: null };
      break;
    case 'fadeToBlack': {
      const fade: Transition = { kind: 'fadeToBlack', duration: ending.duration };
      if (!following) return { kind: 'end', fadeOut: ending.duration };
      next = { scene: following.scene, transition: fade };
      break;
    }
    case 'goToScene':
    case 'crossfade': {
      const target = order.find((r) => r.scene === ending.scene);
      if (!target) return { kind: 'noSuchScene', scene: ending.scene };
      const transition: Transition =
        ending.kind === 'crossfade' ? { kind: 'crossfade', duration: ending.duration } : own;
      next = { scene: target.scene, transition };
      break;
    }
  }
  if (started >= SCENE_START_LIMIT) return { kind: 'tooManyScenes', limit: SCENE_START_LIMIT };
  return { kind: 'scene', ...next };
}

const CUT: Transition = { kind: 'cut', duration: 0 };

/**
 * Whether a scene waits on the viewer: the film is interactive, and the scene's type listens for a
 * click, a key or something the viewer moves (`VIEWER_EVENTS`). "When the cat is clicked, go to
 * scene 2" must wait for the click, "move the penguin with the arrow keys" for someone to steer it,
 * and "let the viewer move the key" for someone to move it. Such a scene ends only
 * at `goToScene`, `crossfade` or `fadeToBlack`, or when play is stopped. An export has no viewer,
 * so there it ends at its length (spec 03, rule 11), and the export's window says so.
 *
 * Other events (timers, collisions, proximity, view) don't keep a scene going, and in a linear film
 * nothing does.
 */
export function waitsForViewer(program: Program, p: Production, scene: SceneId): boolean {
  const { clicks, keys, moves, joystick } = viewerActs(program, p, scene);
  return clicks || keys || moves || joystick;
}

/**
 * What a scene that waits on the viewer listens for: clicks (on the screen or an object), keys,
 * things the viewer moves (spec 23), the joystick and its buttons (spec 22, 5.2), or more than one of them, so the studio can say which. None in
 * a scene that doesn't wait. `clickFirst`: its code looks for Space, Enter or another key that
 * reaches the picture only once it's been clicked.
 */
export function viewerActs(
  program: Program,
  p: Production,
  scene: SceneId,
): {
  readonly clicks: boolean;
  readonly keys: boolean;
  readonly moves: boolean;
  readonly joystick: boolean;
  readonly clickFirst: boolean;
} {
  if (!isInteractive(p))
    return { clicks: false, keys: false, moves: false, joystick: false, clickFirst: false };
  const method = p.scenes.find((s) => s.id === scene)?.method;
  const type = program.types.find((t) => t.methods.some((m) => m.id === method));
  const events = (type?.listeners ?? []).map((l) => l.event).filter(isViewerEvent);
  const from = new Set(events.map((e): string | undefined => findEvent(e)?.from));
  return {
    clicks: from.has('click'),
    keys: from.has('key'),
    moves: from.has('drag') || from.has('dropped'),
    joystick: events.some((e) => JOYSTICK_EVENTS.includes(e)),
    clickFirst: events.includes('keyPress') && namesOtherKey(type),
  };
}

/** By name, as they have one `from` until the stage has its events for them (WP27.4). */
const JOYSTICK_EVENTS: readonly string[] = ['steerWithJoystick', 'buttonPress'];

/** The keys the studio passes to the picture without a click on it (`useViewerKeys`). */
const PASSED_KEYS = /^(?:[a-z]|digit[0-9]|left|right|up|down)$/;

/** Whether a scene's code names any other key: `keyPress` hears every key, and its blocks ask which. */
function namesOtherKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(namesOtherKey);
  if (!value || typeof value !== 'object') return false;
  const node = value as Record<string, unknown>;
  if (node.kind === 'enum' && node.type === 'Key') return !PASSED_KEYS.test(String(node.value));
  return Object.values(node).some(namesOtherKey);
}
