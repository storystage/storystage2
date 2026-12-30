/**
 * WP26.3 at `low` quality: a soft dark patch on the ground under each object, in place of the
 * shadow map (`shadows.ts`). It's under the object rather than to one side, and gets smaller and
 * fainter as the object rises, so it still shows who is off the ground.
 */
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { ObjectId } from '@storystage/story-api';
import { patchUnder } from '../shadow-fit.ts';
import type { Timeline } from '../timeline.ts';
import type { Caster, ShadowLook, Shadows } from './shadows.ts';

const SIZE = 64;

/** A black disc, dark in the middle and fading out from there, with no edge to see. */
function softDisc(scene: Scene): RawTexture {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const out = Math.hypot((x + 0.5) / SIZE - 0.5, (y + 0.5) / SIZE - 0.5) * 2;
      const edge = Math.min(1, Math.max(0, (1 - out) / 0.6));
      pixels[(y * SIZE + x) * 4 + 3] = Math.round(255 * edge * edge * (3 - 2 * edge));
    }
  const texture = RawTexture.CreateRGBATexture(pixels, SIZE, SIZE, scene, true, false);
  texture.name = 'shadow patch';
  texture.hasAlpha = true;
  texture.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  return texture;
}

export class SoftPatches implements Shadows {
  private readonly patches: ReadonlyMap<ObjectId, { mesh: Mesh; caster: Caster }>;
  private readonly look: ShadowLook;

  constructor(scene: Scene, casters: readonly Caster[], look: ShadowLook) {
    this.look = look;
    const material = new StandardMaterial('shadow patch', scene);
    material.disableLighting = true;
    material.diffuseColor = Color3.Black();
    material.specularColor = Color3.Black();
    material.opacityTexture = softDisc(scene);
    // Just over the ground, and never in the way of what's drawn after it.
    material.zOffset = -2;
    material.disableDepthWrite = true;
    // A see-through ground, as water is, is drawn before the patches on it.
    const ground = scene.getMeshByName('ground');
    if (ground) ground.alphaIndex = -1;
    this.patches = new Map(
      casters.map((caster) => {
        const mesh = CreateGround(`${caster.object} shadow`, { width: 1, height: 1 }, scene);
        mesh.material = material;
        mesh.isPickable = false;
        mesh.alphaIndex = 0;
        return [caster.object, { mesh, caster }];
      }),
    );
  }

  fit(timeline: Timeline): void {
    for (const [object, { mesh, caster }] of this.patches) {
      const { opacity } = timeline.current().get(object)!;
      // 3D text shows its words in place of its block, and they cast no shadow (`words.ts`).
      const casts = opacity > 0 && caster.meshes.some((m) => m.isEnabled());
      const patch = casts ? patchUnder(caster.box, timeline.drawn(object)) : null;
      mesh.setEnabled(patch !== null);
      if (!patch) continue;
      mesh.position.set(patch.x, 0.005, patch.z);
      mesh.rotation.y = patch.turn;
      mesh.scaling.set(patch.width, 1, patch.depth);
      mesh.visibility = this.look.darkness * patch.strength * opacity;
    }
  }
}
