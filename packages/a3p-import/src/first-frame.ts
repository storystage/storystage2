/**
 * What an Alice world's storyboard starts with (the owner, 28 Dec 2026; spec 19, section 8). A world
 * comes in with code and no story, and the Code editor stays closed until a scene has a logline, a
 * synopsis and a frame. So these are there from the start, for the learner to write over.
 */
import {
  frameId,
  type Frame,
  type PackedModel,
  type PlacedSketch,
  type SceneId,
} from '@storystage/production';
import type { BackstageId } from '@storystage/story-api';

/** What the learner is to write there. It's text in the film, not a hint: a hint opens nothing. */
export const STARTING_LOGLINE = 'Who wants what and what stands in their way?';
export const STARTING_SYNOPSIS = 'What happens, from the beginning to the end?';

/** A blank frame, as the Storyboard's "Add a frame" makes one. */
export const firstFrame = (scene: SceneId): Frame => ({
  id: frameId('f1'),
  scene,
  order: 0,
  caption: '',
  shot: 'medium',
  lengthSeconds: 3,
  sketches: [],
  links: [],
});

/** The most sketches a frame holds (`07-ux.md` section 6.9). */
const MOST = 30;
/** A sketch's height at size 1, as a share of the frame's (`07-ux.md` section 6.5). */
const STANDARD_HEIGHT = 0.3;
/** The biggest a sketch can be drawn, against its standard size. */
const BIGGEST = 3;
const FRAME_ASPECT = 16 / 9;
/** How much of its own space each one fills, so there's white between them. */
const FILL = 0.8;

/**
 * The drawings of the world's own models, each once, in rows across the frame and as big as fits.
 * They're the black and white sketches that every imported model gets. `files` are the film's.
 */
export function sketchesOf(
  models: readonly PackedModel[],
  files: ReadonlyMap<string, Uint8Array>,
): PlacedSketch[] {
  const drawn = models.flatMap(({ folder, item }) => {
    const front = item.sketches.find((s) => s.facing === 'front' && !s.pose);
    const svg = front && files.get(`models/${folder}/${front.file}`);
    return svg ? [{ id: item.id, aspect: aspectOf(svg) }] : [];
  });
  const shown = drawn.slice(0, MOST);
  const columns = Math.ceil(Math.sqrt(shown.length));
  const rows = Math.ceil(shown.length / columns);
  return shown.map(({ id, aspect }, i) => {
    const row = Math.floor(i / columns);
    // The last row may have fewer, and is still in the middle.
    const across = row === rows - 1 ? shown.length - row * columns : columns;
    const height = Math.min(FILL / rows, (FILL / columns / aspect) * FRAME_ASPECT);
    return {
      id: `k${i + 1}`,
      item: id as BackstageId,
      facing: 'front',
      pose: null,
      x: round(((i % columns) + 0.5) / across),
      y: round((row + 0.5) / rows),
      scale: round(Math.min(BIGGEST, height / STANDARD_HEIGHT)),
      flipped: false,
      layer: i,
    };
  });
}

const round = (n: number) => Math.round(n * 10000) / 10000;

/** A sketch's width over its height, from the file our own renderer wrote. */
function aspectOf(svg: Uint8Array): number {
  const head = new TextDecoder().decode(svg.subarray(0, 1000));
  const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(head) ?? [];
  const aspect = Number(w) / Number(h);
  return Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
}
