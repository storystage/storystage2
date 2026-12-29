/**
 * The pictures of a glTF model that the stage never draws. Its surfaces are plain (`materials.ts`):
 * they show a colour picture, and one of their own light. The rest (bumps, shine, hollows, a coat of
 * varnish) would still be unpacked and kept on the graphics card for as long as the scene is, and in
 * a model made for films or games they're often most of its pictures.
 */

interface Picture {
  readonly index: number;
}

/** The parts of a glTF material that have pictures. */
export interface GltfMaterial {
  pbrMetallicRoughness?: { baseColorTexture?: Picture; metallicRoughnessTexture?: Picture };
  normalTexture?: Picture;
  occlusionTexture?: Picture;
  emissiveTexture?: Picture;
  emissiveFactor?: readonly number[];
  extensions?: Record<string, Record<string, unknown> | undefined>;
}

/** An older way to give a surface its colour, which the loader takes the colour picture from. */
const COLOURED = 'KHR_materials_pbrSpecularGlossiness';

/**
 * Takes them out of a model's materials, before the loader reads those: it loads only the pictures
 * its materials name. One that also gives a colour or a light is still loaded, for that.
 */
export function dropUnseenPictures(materials: readonly GltfMaterial[] | undefined): void {
  for (const material of materials ?? []) {
    const { pbrMetallicRoughness: surface, extensions = {} } = material;
    delete material.normalTexture;
    delete material.occlusionTexture;
    delete surface?.metallicRoughnessTexture;
    for (const [name, extension] of Object.entries(extensions))
      if (extension && name.startsWith('KHR_materials_'))
        for (const part of Object.keys(extension))
          if (part.endsWith('Texture') && !(name === COLOURED && part === 'diffuseTexture'))
            delete extension[part];
    // A light of no brightness isn't seen (`glow`). A sky may have no other picture (`backdrop.ts`).
    const coloured = surface?.baseColorTexture ?? extensions[COLOURED]?.diffuseTexture;
    if (coloured && !material.emissiveFactor?.some((part) => part > 0))
      delete material.emissiveTexture;
  }
}
