/**
 * A picture as a model StoryStage can import, since it imports no pictures: a **cut-out** that
 * stands up, a **wall** (a painted backdrop, a poster, a window), or a **floor** (a map, a rug).
 */
import { Document, WebIO } from '@gltf-transform/core';
import { outlineOf } from './outline.ts';
import { cropped, encodePng, resized, type Pixels } from './pixels.ts';

export type FlatShape = 'cutout' | 'wall' | 'floor';

/** The largest picture on one model part (Backstage's budget). */
export const PART = 1024;

export async function flatModel(
  p: Pixels,
  shape: FlatShape,
  size: { height?: number; width?: number },
): Promise<{ glb: Uint8Array; width: number; height: number }> {
  const ratio = p.width / p.height;
  const height = size.height ?? (size.width ? size.width / ratio : 1);
  const width = size.width ?? height * ratio;
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('picture');

  // A large, wide picture is cut into up to four parts, so it stays sharp.
  let [cols, rows] = [1, 1];
  if (shape !== 'cutout' && Math.max(p.width, p.height) > PART * 1.25) {
    if (ratio >= 2.6) cols = 4;
    else if (ratio >= 1.8) cols = 3;
    else if (ratio <= 1 / 1.8) rows = 3;
    else [cols, rows] = [2, 2];
  }
  const thick = shape === 'floor' ? 0.01 : 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const [x0, x1] = [Math.round((c * p.width) / cols), Math.round(((c + 1) * p.width) / cols)];
      const [y0, y1] = [Math.round((r * p.height) / rows), Math.round(((r + 1) * p.height) / rows)];
      const part = cropped(p, x0, y0, x1 - x0, y1 - y0);
      const k = Math.min(1, PART / Math.max(part.width, part.height));
      const image = resized(
        part,
        Math.max(1, Math.round(part.width * k)),
        Math.max(1, Math.round(part.height * k)),
      );
      const texture = doc
        .createTexture(`picture-${r}-${c}`)
        .setImage(encodePng(image))
        .setMimeType('image/png');
      const material = doc
        .createMaterial(`picture-${r}-${c}`)
        .setBaseColorTexture(texture)
        .setRoughnessFactor(1)
        .setMetallicFactor(0)
        .setDoubleSided(true);
      if (shape === 'cutout') material.setAlphaMode('MASK').setAlphaCutoff(0.5);
      material.getBaseColorTextureInfo()!.setWrapS(33071).setWrapT(33071);
      // Across from the left, and up from the bottom, in metres.
      const [l, right] = [(x0 / p.width - 0.5) * width, (x1 / p.width - 0.5) * width];
      const [top, bottom] = [(1 - y0 / p.height) * height, (1 - y1 / p.height) * height];
      const at = (x: number, y: number) =>
        shape === 'floor' ? [x, thick, height / 2 - y] : [x, y, 0];
      // A cut-out is cut to its outline, which is what the Storyboard draws.
      const card = {
        points: [
          [0, 1],
          [1, 1],
          [1, 0],
          [0, 0],
        ] as [number, number][],
        triangles: [0, 1, 2, 0, 2, 3],
      };
      const { points, triangles } = (shape === 'cutout' ? outlineOf(p) : null) ?? card;
      const positions = points.flatMap(([u, v]) =>
        at(l + (right - l) * u, top + (bottom - top) * v),
      );
      const normal = shape === 'floor' ? [0, 1, 0] : [0, 0, 1];
      const accessor = (
        type: 'VEC3' | 'VEC2' | 'SCALAR',
        array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
      ) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
      const prim = doc
        .createPrimitive()
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array(points.flatMap(() => normal))))
        .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(points.flat())))
        .setIndices(accessor('SCALAR', new Uint16Array(triangles)))
        .setMaterial(material);
      scene.addChild(
        doc.createNode(`part-${r}-${c}`).setMesh(doc.createMesh('part').addPrimitive(prim)),
      );
    }
  if (shape === 'floor') {
    // Plain edges and an underside, so it has a height and doesn't flicker against the ground.
    const [w, d, t] = [width / 2, height / 2, thick];
    const v = [
      [-w, 0, -d],
      [w, 0, -d],
      [w, 0, d],
      [-w, 0, d],
      [-w, t, -d],
      [w, t, -d],
      [w, t, d],
      [-w, t, d],
    ] as const;
    const quads: [number, number, number, number, number[]][] = [
      [3, 2, 6, 7, [0, 0, 1]],
      [1, 0, 4, 5, [0, 0, -1]],
      [0, 3, 7, 4, [-1, 0, 0]],
      [2, 1, 5, 6, [1, 0, 0]],
    ];
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    for (const [a, b, c, e, nn] of quads) {
      const base = pos.length / 3;
      for (const q of [a, b, c, e]) {
        pos.push(...v[q]!);
        nor.push(...nn);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const acc = (
      type: 'VEC3' | 'SCALAR',
      array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
    ) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const edge = doc
      .createMaterial('edge')
      .setBaseColorFactor([0.85, 0.83, 0.78, 1])
      .setRoughnessFactor(1)
      .setMetallicFactor(0);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array(pos)))
      .setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)))
      .setIndices(acc('SCALAR', new Uint16Array(idx)))
      .setMaterial(edge);
    scene.addChild(doc.createNode('edges').setMesh(doc.createMesh('edges').addPrimitive(prim)));
  }
  return {
    glb: await new WebIO().writeBinary(doc),
    width,
    height: shape === 'floor' ? thick : height,
  };
}
