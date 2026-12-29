/**
 * Synthetic Alice models for tests, laid out as Alice's own exporter writes them
 * (`@storystage/backstage-import/testing`). They're boxes and a plain figure: Alice's real models
 * are never committed or used as test files until Carnegie Mellon University agrees (0095).
 */
import type { Skeleton } from '@storystage/backstage';
import { findJoint } from '@storystage/backstage';
import { jointName } from '@storystage/story-api';
import { box, figure, glbFromMesh } from '@storystage/sketches/testing';
import type { AliceModelInput } from './alice-models.ts';

type Mesh = ReturnType<typeof figure>;

/**
 * A mesh as Alice has it: half a turn about Y, so it faces -Z, and its joints with Alice's names
 * (`LEFT_SHOULDER` rather than `leftUpperArm`).
 */
export function asAlice(mesh: Mesh, skeleton: Skeleton = 'biped'): Mesh {
  const positions = mesh.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = -positions[i]!;
    positions[i + 2] = -positions[i + 2]!;
  }
  if (!mesh.nodes) return { ...mesh, positions };
  const nodes = mesh.nodes.map((n) => {
    const local = [...n.local] as unknown as typeof n.local;
    (local as unknown as number[])[12] = -n.local[12]!;
    (local as unknown as number[])[14] = -n.local[14]!;
    return { ...n, name: findJoint(skeleton, jointName(n.name))?.alice[0] ?? n.name, local };
  });
  return { ...mesh, positions, nodes };
}

export interface AliceTestModel {
  /** Alice's name for it, such as `Alice` or `MyRobot`. */
  readonly name: string;
  /** Alice's folder for it, such as `Biped` or `Prop`. */
  readonly parentClass: string;
  /** Its maker, as `provenance.creator`. */
  readonly creator?: string | null;
  /** Its variants. `DEFAULT` alone, if left out. */
  readonly variants?: readonly string[];
  /** As `asAlice` gives one. The plain figure for a `Biped`, else a box, if left out. */
  readonly mesh?: Mesh;
  /** A picture to paint it with, as a PNG. */
  readonly png?: Uint8Array;
}

/** A model's manifest and files, as `importAliceModels` takes them. */
export async function aliceModel({
  name,
  parentClass,
  creator = null,
  variants = ['DEFAULT'],
  mesh = asAlice(parentClass === 'Biped' ? figure() : box([-0.5, 0, -0.5], [0.5, 1, 0.5])),
  png,
}: AliceTestModel): Promise<AliceModelInput & { readonly manifest: Record<string, unknown> }> {
  const glb = await glbFromMesh(mesh, png);
  // Alice names a structure and its file for the model and texture, in its own mix of cases.
  const structure = (v: string) => `${name}_${v.charAt(0)}${v.slice(1).toLowerCase()}`;
  const files = new Map<string, Uint8Array>();
  for (const v of variants) files.set(`${structure(v)}.glb`, glb.slice());
  return {
    manifest: {
      description: { name, icon: `${name}_cls.png`, tags: [], groupTags: [], themeTags: [] },
      provenance: { aliceVersion: '3.9.1.0', created: '2014', creator },
      metadata: { formatVersion: '0.1', identifier: { name, version: '1.0', type: 'Model' } },
      resources: variants.map((v) => ({
        name: structure(v),
        // Alice's exporter says "png" for its .glb files.
        format: 'png',
        file: `${structure(v)}.glb`,
        type: 'skeletonMesh',
        contentType: 'skeletonMesh',
      })),
      parentClass,
      models: variants.map((v) => ({
        name: v,
        structure: structure(v),
        textureSet: structure(v),
        icon: `${v}.png`,
      })),
    },
    files,
  };
}

/** Models as entries of an `.a3w` archive: `models/<Name>/<Name>.json` and each file. */
export function aliceModelEntries(
  models: readonly (AliceModelInput & { readonly manifest: Record<string, unknown> })[],
): Map<string, Uint8Array> {
  const entries = new Map<string, Uint8Array>();
  for (const { manifest, files } of models) {
    const { name } = manifest.description as { name: string };
    entries.set(`models/${name}/${name}.json`, new TextEncoder().encode(JSON.stringify(manifest)));
    for (const [file, bytes] of files) entries.set(`models/${name}/${file}`, bytes);
  }
  return entries;
}
