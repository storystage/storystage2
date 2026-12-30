import { Scene } from '@babylonjs/core/scene.js';
import { backstageId } from '@storystage/story-api';
import { describe, expect, it } from 'vitest';
import { headlessEngine } from './headless.ts';
import { ModelLibrary } from './models.ts';
import { tinyCutOutUrl } from './tiny-model.ts';
import { dropUnseenPictures, type GltfMaterial } from './unseen-pictures.ts';

/** One white pixel. */
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  ),
  (c) => c.charCodeAt(0),
);

const at = (index: number) => ({ index });
const left = (material: GltfMaterial) => {
  dropUnseenPictures([material]);
  return material;
};

describe('pictures the stage never draws', () => {
  it('go from a surface, and its colour picture and its own light stay', () => {
    expect(
      left({
        pbrMetallicRoughness: { baseColorTexture: at(0), metallicRoughnessTexture: at(1) },
        normalTexture: at(2),
        occlusionTexture: at(1),
        emissiveTexture: at(3),
        emissiveFactor: [0, 0.5, 0],
      }),
    ).toEqual({
      pbrMetallicRoughness: { baseColorTexture: at(0) },
      emissiveTexture: at(3),
      emissiveFactor: [0, 0.5, 0],
    });
  });

  it('go from its extensions, but for the older way to give it a colour', () => {
    const { extensions } = left({
      extensions: {
        KHR_materials_clearcoat: { clearcoatFactor: 1, clearcoatNormalTexture: at(1) },
        KHR_materials_pbrSpecularGlossiness: {
          diffuseTexture: at(0),
          specularGlossinessTexture: at(2),
        },
        KHR_materials_unlit: {},
        SOMEBODY_elses: { ownTexture: at(3) },
      },
    });
    expect(extensions).toEqual({
      KHR_materials_clearcoat: { clearcoatFactor: 1 },
      KHR_materials_pbrSpecularGlossiness: { diffuseTexture: at(0) },
      KHR_materials_unlit: {},
      SOMEBODY_elses: { ownTexture: at(3) },
    });
  });

  it('are a light of no brightness too, but not a sky’s only picture', () => {
    const coloured = { pbrMetallicRoughness: { baseColorTexture: at(0) } };
    expect(left({ ...coloured, emissiveTexture: at(1) })).toEqual(coloured);
    expect(left({ ...coloured, emissiveTexture: at(1), emissiveFactor: [0, 0, 0] })).toEqual({
      ...coloured,
      emissiveFactor: [0, 0, 0],
    });
    expect(left({ emissiveTexture: at(1) })).toEqual({ emissiveTexture: at(1) });
  });

  it('aren’t loaded: only the colour picture is', async () => {
    const id = backstageId('test/Prop/panel');
    const url = withBumps(tinyCutOutUrl(PNG));
    const library = new ModelLibrary(new Scene(headlessEngine()), {
      find: () => ({ url, joints: [] }),
    });
    const { textures } = await library.asset(id);
    expect(textures.map((t) => t.name)).toEqual(['material0 (Base Color)']);
    library.dispose();
  });
});

/** The same model with its picture there again, for the surface's bumps. */
function withBumps(url: string): string {
  const file = Uint8Array.from(atob(url.split(',')[1]!), (c) => c.charCodeAt(0));
  const length = new DataView(file.buffer).getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + length)));
  json.images.push({ ...json.images[0] });
  json.textures.push({ ...json.textures[0], source: 1 });
  json.materials[0].normalTexture = { index: 1 };
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20);
  padded.set(text);
  const rest = file.subarray(20 + length);
  const out = new Uint8Array(20 + padded.length + rest.length);
  out.set(file.subarray(0, 20));
  out.set(padded, 20);
  out.set(rest, 20 + padded.length);
  const view = new DataView(out.buffer);
  view.setUint32(8, out.length, true);
  view.setUint32(12, padded.length, true);
  return `data:model/gltf-binary;base64,${btoa(String.fromCharCode(...out))}`;
}
