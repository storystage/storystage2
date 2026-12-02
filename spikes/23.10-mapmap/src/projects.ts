/**
 * Writes MapMap 1.0.0-beta.1 projects for the baked box: `node src/projects.ts`.
 *
 * Each project has one source, the box's texture layout as a video (or one frame as a PNG),
 * and a layer for each face that turns towards the projector: a 2×2 mesh from the face's
 * rectangle in the video to its corners in the projector's picture, as spike 23.1's virtual
 * projector sees them. All the faces share one video, so they can't drift apart: MapMap has no
 * timeline, and each source plays and loops on its own.
 *
 * Beta.1's rules (its ProjectReader and Serializable): every property is a string, except ids,
 * a source's x and y, and vertices; a mesh's vertices go row by row (top left, top right,
 * bottom left, bottom right); media paths are absolute; layers[0] is the top layer.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  facesProjector,
  project,
  texturePixels,
  type Projector,
  type V2,
  type V3,
} from './geometry.ts';

const out = resolve(import.meta.dirname, '../out');
const layout = JSON.parse(readFileSync(join(out, 'layout.json'), 'utf8')) as {
  size: number;
  rects: number[][];
  quads: { name: string; corners: V3[] }[];
};

// Spike 23.1's projector for the box, with a 16:9 picture.
export const projector: Projector = {
  position: [-0.5, 2.0, -2.8],
  target: [0, 0.5, 0],
  fov: 0.7,
  width: 1920,
  height: 1080,
};

/** Corner k of a face (0 bottom left, 1 bottom right, 2 top right, 3 top left), row by row. */
const ROWS = [3, 2, 0, 1];
const round = ([x, y]: V2) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
const mesh = (points: V2[]) => ({
  className: 'Mesh',
  locked: 'false',
  nColumns: '2',
  nRows: '2',
  vertices: ROWS.map((k) => round(points[k]!)),
});

function layers(sourceId: number, firstId: number, name = (face: string) => face) {
  return layout.quads
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => facesProjector(projector, q.corners))
    .map(({ q, i }, n) => ({
      className: 'TextureLayer',
      depth: String(firstId + n),
      destination: mesh(q.corners.map((c) => project(projector, c)!)),
      id: firstId + n,
      locked: 'false',
      name: name(q.name),
      opacity: '1',
      solo: 'false',
      source: mesh(texturePixels(layout.rects[i]!, layout.size)),
      sourceId,
      visible: 'true',
    }));
}

const uri = (file: string) => join(out, file).split('\\').join('/');
const video = (id: number, file: string) => ({
  className: 'Video',
  id,
  locked: 'false',
  name: file,
  opacity: '1',
  rate: '1',
  uri: uri(file),
  volume: '1',
  x: 0,
  y: 0,
});

function write(name: string, sources: object[], allLayers: object[]) {
  // Ids and depths go up the stack; layers[0] is the top.
  const project = { layers: [...allLayers].reverse(), sources, version: '1.0.0-beta.1' };
  writeFileSync(join(out, `${name}.mmp`), JSON.stringify(project, null, 4));
  console.log(`${name}.mmp: ${allLayers.length} layers`);
}

for (const file of ['box-h264.mp4', 'box-vp9.webm', 'box-hap.mov'])
  write(file.replace(/\.\w+$/, ''), [video(1, file)], layers(1, 1));
write(
  'box-png',
  [{ ...video(1, 'frames/box_00030.png'), className: 'Image', volume: undefined }],
  layers(1, 1),
);
// Two sources of the same video with its frame number burnt in, one layer each over the front:
// do two players started together stay together?
const counter = layers(1, 1, (f) => `${f} (player 1)`).filter((l) => l.name.startsWith('front'));
const counter2 = layers(2, 2, (f) => `${f} (player 2)`).filter((l) => l.name.startsWith('front'));
counter2[0]!.id = 2;
counter2[0]!.depth = '2';
// Player 2's copy sits beside the box, so both numbers show at once.
counter2[0]!.destination.vertices = counter2[0]!.destination.vertices.map(([x, y]) => [
  x! + 700,
  y!,
]);
write(
  'sync',
  [video(1, 'box-counter.mp4'), { ...video(2, 'box-counter.mp4'), volume: '0' }],
  [...counter, ...counter2],
);
