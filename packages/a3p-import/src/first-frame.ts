/**
 * What an Alice world's storyboard starts with (the owner, 28 Dec 2026; spec 19, section 8). A world
 * comes in with code and no story, and the Code editor stays closed until a scene has a logline, a
 * synopsis and a frame. So these are there from the start: `STARTING_STORY`, for the learner to write
 * over, and this frame.
 *
 * Light: the page can load it (`@storystage/a3p-import/first-frame`) without the importer.
 */
import type { BackstageItem } from '@storystage/backstage';
import {
  frameId,
  sketchesInRows,
  type Frame,
  type PackedModel,
  type Production,
  type SceneId,
} from '@storystage/production';
import type { BackstageId } from '@storystage/story-api';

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

/** Part of Backstage's set this many times wider than it's tall has little to see from the front… */
const FLAT = 6;
/** …and this many times wider, it's ground laid flat: only a line. */
const LINE = 14;
/** Which go first, in case there are more than a frame holds. */
const SECTIONS: readonly BackstageItem['section'][] = ['cast', 'props', 'set', 'backdrops'];
const WORLDS_OWN = -1;
const LAST = SECTIONS.length;

/** What the frame needs to know about one of Backstage's models. */
export interface BackstageDrawing {
  readonly section: BackstageItem['section'];
  /** Its front sketch's width over its height. */
  readonly aspect: number;
}

/**
 * An imported world with its models drawn on its first frame, each once, in rows across the frame
 * and as big as fits: the world's own, then Backstage's. They're the black and white sketches the
 * Storyboard has for every model. A stand-in has no model, so nothing to draw.
 *
 * `files` are the film's. `backstage` says how one of Backstage's is drawn, or null for one with no
 * front sketch: only the page can load those to measure them, so it does this, not the worker.
 */
export async function drawFirstFrame(
  production: Production,
  files: ReadonlyMap<string, Uint8Array>,
  backstage: (id: BackstageId) => Promise<BackstageDrawing | null>,
): Promise<Production> {
  const own = new Map(production.manifest.models.map((m) => [m.item.id as string, m]));
  const cast = production.storyboard.cards[0]?.cast.filter((c) => typeof c === 'string') ?? [];
  const found = await Promise.all(
    cast.map(async (id) => {
      const model = own.get(id);
      const drawing = model ? ownDrawing(model, files) : await backstage(id);
      if (!drawing) return [];
      const { aspect, section } = drawing;
      if (model) return [{ id, aspect, at: WORLDS_OWN }];
      if (section === 'set' && aspect > LINE) return [];
      const flat = section === 'set' && aspect > FLAT;
      return [{ id, aspect, at: flat ? LAST : SECTIONS.indexOf(section) }];
    }),
  );
  const drawn = found.flat().sort((a, b) => a.at - b.at);
  const [first, ...rest] = production.frames;
  if (!first || drawn.length === 0) return production;
  return { ...production, frames: [{ ...first, sketches: sketchesInRows(drawn) }, ...rest] };
}

/** How one of the world's own models is drawn, or null if its front sketch isn't in the film. */
function ownDrawing(
  { folder, item }: PackedModel,
  files: ReadonlyMap<string, Uint8Array>,
): BackstageDrawing | null {
  const front = item.sketches.find((s) => s.facing === 'front' && !s.pose);
  const svg = front && files.get(`models/${folder}/${front.file}`);
  return svg ? { section: item.section, aspect: aspectOf(svg) } : null;
}

/** A sketch's width over its height, from the file our own renderer wrote. */
function aspectOf(svg: Uint8Array): number {
  const head = new TextDecoder().decode(svg.subarray(0, 1000));
  const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(head) ?? [];
  const aspect = Number(w) / Number(h);
  return Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
}
