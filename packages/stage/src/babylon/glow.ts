/**
 * WP26.2: a soft glow round the items Backstage marks as glowing (the owner's choice, 22 Dec
 * 2026, decision 0093), from Babylon.js's glow layer. Four things differ from the layer as it
 * comes:
 *
 * - Everything else is drawn into it in black, so what stands in front of a flame hides its glow.
 *   Told of the glowing meshes only, the layer shone through whatever was in front of them.
 * - A surface lit by a picture, as the Sun is, glows with that picture. The stage's plain surfaces
 *   leave its colour black (`glow` in models.ts), and the layer multiplies the two.
 * - It fades with its item and with the scene's fog, and a fade to black covers it.
 * - Its map has one size whatever the size drawn, so the halo is the same share of a thumbnail, a
 *   Chromebook's screen and an export.
 */
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { Quality } from './quality.ts';

/** The owner's look (23 Dec 2026): a strong glow with a wide, clear halo. */
const INTENSITY = 1;
/** The map's rows, and how many of them the blur reaches over, as in the picture the owner chose. */
const ROWS = 560;
const REACH = 96 / 560;

/** The scene's own group: the black screen a fade draws (`fade.ts`) comes after it. */
const SCENE_GROUP = 0;

/** The layer's blurs across the picture. Babylon.js keeps them to itself. */
interface Blurs {
  readonly _horizontalBlurPostprocess1?: { direction: { x: number } };
  readonly _horizontalBlurPostprocess2?: { direction: { x: number } };
}

export class SceneGlow {
  private readonly layer: GlowLayer;

  /** `low` draws a map of a quarter the pixels: the same halo, a little coarser. */
  constructor(scene: Scene, glowing: ReadonlySet<AbstractMesh>, quality: Quality) {
    const rows = quality === 'low' ? ROWS / 2 : ROWS;
    const layer = new GlowLayer('glow', scene, {
      mainTextureFixedSize: rows,
      blurKernelSize: Math.round(rows * REACH),
      renderingGroupId: SCENE_GROUP,
    });
    layer.intensity = INTENSITY;
    layer.customEmissiveTextureSelector = (mesh, _part, material) =>
      // The layer takes null for no picture, whatever its type says.
      (glowing.has(mesh) ? (material as StandardMaterial).emissiveTexture : null) as Texture;
    layer.customEmissiveColorSelector = (mesh, _part, material, colour) => {
      const opacity = material.alpha * mesh.visibility;
      if (!glowing.has(mesh)) {
        colour.set(0, 0, 0, opacity);
        return;
      }
      const { emissiveColor, emissiveTexture } = material as StandardMaterial;
      const clear = clearness(scene, mesh);
      if (emissiveTexture) {
        const light = emissiveTexture.level * clear;
        colour.set(light, light, light, opacity);
      } else {
        const { r, g, b } = emissiveColor;
        colour.set(r * clear, g * clear, b * clear, opacity);
      }
    };
    this.layer = layer;
  }

  /** Leaves a mesh out: particles, which hide nothing behind them. */
  leaveOut(mesh: Mesh): void {
    this.layer.addExcludedMesh(mesh);
  }

  /** Before each drawing: the map is square, so its blur across is narrowed to keep halos round. */
  shape(width: number, height: number): void {
    const blurs = this.layer as unknown as Blurs;
    for (const blur of [blurs._horizontalBlurPostprocess1, blurs._horizontalBlurPostprocess2])
      if (blur) blur.direction.x = height / width;
  }
}

/** How much of a mesh's light comes through the scene's fog, 0 to 1, as its surface's does. */
function clearness(scene: Scene, mesh: AbstractMesh): number {
  const camera = scene.activeCamera;
  if (!camera || scene.fogMode !== Scene.FOGMODE_EXP || !mesh.material?.fogEnabled) return 1;
  const away = mesh.getBoundingInfo().boundingSphere.centerWorld.subtract(camera.globalPosition);
  return Math.exp(-away.length() * scene.fogDensity);
}
