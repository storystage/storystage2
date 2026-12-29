/**
 * The rails of a scene's tracks (spec 24, section 7), as two meshes for the whole scene: the metal,
 * and the wood of the sleepers and posts. A line with no rails is never drawn in a film.
 */
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { TrackSetup, Vec3 } from '@storystage/story-api';
import { SceneRails, offGround, type Triangles } from '../rails.ts';
import { farthest } from '../shadow-fit.ts';
import { plainMaterial } from './materials.ts';
import type { Still, StillReach } from './shadows.ts';

const METAL = { r: 0.5, g: 0.52, b: 0.55 };
const WOOD = { r: 0.36, g: 0.25, b: 0.17 };

/** Whether a scene has rails to draw. One that gains its first, or loses its last, is built again. */
export const hasRails = (tracks: readonly TrackSetup[] | undefined): boolean =>
  !!tracks?.some((t) => t.rails);

export class DrawnRails implements Still {
  readonly meshes: readonly [metal: Mesh, wood: Mesh];
  private readonly rails = new SceneRails();
  private drawn: readonly unknown[] = [];
  private ends: { readonly along: Vec3; readonly reach: StillReach } | null = null;

  constructor(scene: Scene, tracks: readonly TrackSetup[]) {
    const mesh = (name: string, colour: typeof METAL) => {
      const made = new Mesh(name, scene);
      made.material = plainMaterial(name, colour, scene);
      // A click goes through to what stands on them.
      made.isPickable = false;
      return made;
    };
    this.meshes = [mesh('rails', METAL), mesh('sleepers', WOOD)];
    this.show(tracks);
  }

  /** Draws these tracks. Nothing is built again if none has changed. */
  show(tracks: readonly TrackSetup[]): void {
    const now = this.rails.of(tracks);
    if (now.length === this.drawn.length && now.every((r, i) => r === this.drawn[i])) return;
    this.drawn = now;
    this.ends = null;
    const parts = [now.map((r) => r.metal), now.map((r) => r.wood)];
    this.meshes.forEach((mesh, i) => together(parts[i]!).applyToMesh(mesh));
  }

  /** The corners furthest each way along and across the light: all a shadow map is fitted to. */
  reach(along: Vec3): StillReach {
    const { x, y, z } = along;
    const { ends } = this;
    if (ends && ends.along.x === x && ends.along.y === y && ends.along.z === z) return ends.reach;
    const parts = this.meshes.map((m) => offGround(m.getVerticesData('position') ?? []));
    const reach = {
      tall: parts.flatMap(({ tall }) => farthest(along, tall)),
      low: parts.flatMap(({ low }) => farthest(along, low)),
    };
    this.ends = { along: { x, y, z }, reach };
    return reach;
  }
}

/** Several tracks' triangles as one. Babylon.js winds a face the other way round. */
function together(parts: readonly Triangles[]): VertexData {
  const size = (of: (t: Triangles) => readonly number[]) =>
    parts.reduce((n, t) => n + of(t).length, 0);
  const positions = new Float32Array(size((t) => t.positions));
  const normals = new Float32Array(size((t) => t.normals));
  const indices = new Uint32Array(size((t) => t.indices));
  let [at, next] = [0, 0];
  for (const part of parts) {
    const base = at / 3;
    positions.set(part.positions, at);
    normals.set(part.normals, at);
    at += part.positions.length;
    for (let i = 0; i < part.indices.length; i += 3)
      for (const corner of [0, 2, 1]) indices[next++] = base + part.indices[i + corner]!;
  }
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.indices = indices;
  return data;
}
