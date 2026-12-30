/**
 * A billboard: a flat board with a front and a back, each with a colour, and a picture if the film
 * gives it one (spec 03 section 1.9). A picture is shown whole and in its own proportions, in the
 * middle, with the board's colour round it.
 *
 * Where a picture can be seen through, the board is cut out, all the way through: a side with no
 * picture is cut to the other's outline. A board that's cut out has no edges.
 */
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Material } from '@babylonjs/core/Materials/material.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Quaternion } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { Transform, Vec3 } from '@storystage/story-api';
import type { Box } from '../hull.ts';
import { paintColour } from '../paint.ts';
import type { ObjectState } from '../timeline.ts';
import { color3, plainMaterial } from './materials.ts';
import type { ScenePicture } from './pictures.ts';
import { ObjectView, type Motion } from './view.ts';

/** Alice's boards are white until they're painted. */
const WHITE = { r: 1, g: 1, b: 1 };

/**
 * Daylight gives something upright 63 to 68% of its colour, whichever way it faces, which made
 * photos dull. So a picture is this much brighter: its own colours by day, and dimmer at night.
 */
const BRIGHTER = 1.5;
const PICTURE = { r: BRIGHTER, g: BRIGHTER, b: BRIGHTER };

const SIDES = ['front', 'back'] as const;
type Side = (typeof SIDES)[number];
export type BoardPictures = { readonly [S in Side]?: ScenePicture | undefined };

/** A part of a side, by how far its edges are from the middle, and what of a picture is on it. */
interface Patch {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

/** Flat patches facing one way, `z` in front of the middle, with a picture the right way round. */
function flat(
  name: string,
  patches: readonly Patch[],
  z: number,
  side: Side,
  mirrored: boolean,
  scene: Scene,
): Mesh {
  const data = new VertexData();
  const way = side === 'front' ? 1 : -1;
  data.positions = patches.flatMap(({ left: l, right: r, bottom: b, top: t }) => [
    ...[l, b, z, r, b, z],
    ...[r, t, z, l, t, z],
  ]);
  data.normals = patches.flatMap(() => [0, 0, way, 0, 0, way, 0, 0, way, 0, 0, way]);
  // Seen from the back, a picture starts at the other edge, unless it's the front's outline.
  const [from, to] = (side === 'front') !== mirrored ? [0, 1] : [1, 0];
  data.uvs = patches.flatMap(() => [from, 1, to, 1, to, 0, from, 0]);
  data.indices = patches.flatMap((_, i) =>
    (side === 'front' ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((k) => 4 * i + k),
  );
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  return mesh;
}

/** Where a picture goes on a board, whole and in the middle, and what's left round it. */
export function fitted(
  { x, y }: { readonly x: number; readonly y: number },
  across: number,
): { readonly picture: Patch; readonly round: readonly Patch[] } {
  const [w, h] = [Math.min(x, y * across) / 2, Math.min(y, x / across) / 2];
  const picture = { left: -w, right: w, bottom: -h, top: h };
  const board = { left: -x / 2, right: x / 2, bottom: -y / 2, top: y / 2 };
  // It touches the board's edges one way or the other. A hair's breadth is no gap.
  if (x / 2 - w > 1e-4 * x)
    return {
      picture,
      round: [
        { ...board, right: -w },
        { ...board, left: w },
      ],
    };
  if (y / 2 - h > 1e-4 * y)
    return {
      picture,
      round: [
        { ...board, top: -h },
        { ...board, bottom: h },
      ],
    };
  return { picture: board, round: [] };
}

/** What one side is made of. It shows its picture and what's round it, its outline, or its colour. */
interface SideParts {
  readonly surface: StandardMaterial;
  readonly plain: Mesh;
  readonly picture: { readonly mesh: Mesh; readonly surface: StandardMaterial } | null;
  readonly round: Mesh | null;
  /** This side in its colour, cut to the other's picture. */
  readonly outline: { readonly mesh: Mesh; readonly surface: StandardMaterial } | null;
}

/** A side of a board, or its edges: a box's faces, without the rest. */
function boxPart(name: string, { x, y, z }: Vec3, which: Side | 'edges', scene: Scene): Mesh {
  const mesh = CreateBox(name, { width: x, height: y, depth: z }, scene);
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind)!;
  const partOf = (n: number) => (n > 0.5 ? 'front' : n < -0.5 ? 'back' : 'edges');
  mesh.setIndices(mesh.getIndices()!.filter((v) => partOf(normals[3 * v + 2]!) === which));
  return mesh;
}

/** A surface with a picture on it, cut out where that can be seen through. */
function pictured(name: string, texture: Texture, scene: Scene): StandardMaterial {
  const surface = plainMaterial(name, PICTURE, scene);
  surface.diffuseTexture = texture;
  if (texture.hasAlpha) {
    surface.transparencyMode = Material.MATERIAL_ALPHATEST;
    // Without this, Babylon.js never tells the shader where to cut.
    surface.useAlphaFromDiffuseTexture = true;
    surface.alphaCutOff = 0.5;
  }
  return surface;
}

class BoardView extends ObjectView {
  private readonly sides: { readonly [S in Side]: SideParts };
  private readonly edges: Mesh;

  constructor(
    root: TransformNode,
    box: Box,
    sides: { readonly [S in Side]: SideParts },
    edges: Mesh,
  ) {
    const all = SIDES.map((side) => sides[side]);
    super({
      root,
      box,
      meshes: [
        edges,
        ...all.flatMap((s) =>
          [s.plain, s.picture?.mesh, s.round, s.outline?.mesh].filter((m) => !!m),
        ),
      ],
      // `show` gives each its own colour, but they all fade.
      paintable: all.flatMap((s) =>
        [s.surface, s.picture?.surface, s.outline?.surface].filter((m) => !!m),
      ),
    });
    this.sides = sides;
    this.edges = edges;
    this.arrange({ front: true, back: true });
  }

  override show(state: ObjectState, where: Transform, motion?: Motion): void {
    super.show(state, where, motion);
    const { front, back } = this.sides;
    // Its back is as its front until it has a paint of its own.
    const { backPaint, backPaintBlend: blend } = state;
    const painted = (paint: string | null) => {
      const colour = paint === null ? null : paintColour(paint);
      return colour ? color3(colour) : front.surface.diffuseColor;
    };
    back.surface.diffuseColor = blend
      ? Color3.Lerp(painted(blend.from), painted(backPaint), blend.amount)
      : painted(backPaint);
    for (const { surface, picture, outline } of [front, back]) {
      if (picture) picture.surface.diffuseColor = color3(PICTURE);
      if (outline) outline.surface.diffuseColor = surface.diffuseColor;
    }
    this.arrange({ front: state.picture !== null, back: state.backPicture !== null });
  }

  /** Switches on the parts that show, with a picture on each side or not. */
  private arrange(showing: { readonly [S in Side]: boolean }): void {
    const pictureOn = (side: Side) => (showing[side] ? this.sides[side].picture : null);
    const isCut = (side: Side) => !!pictureOn(side)?.surface.diffuseTexture?.hasAlpha;
    for (const side of SIDES) {
      const { plain, picture, round, outline } = this.sides[side];
      const own = pictureOn(side);
      const cutToOther = !own && isCut(side === 'front' ? 'back' : 'front');
      plain.setEnabled(!own && !cutToOther);
      picture?.mesh.setEnabled(!!own);
      round?.setEnabled(!!own && !isCut(side));
      outline?.mesh.setEnabled(cutToOther);
      if (side === 'front') this.edges.setEnabled(own ? !isCut(side) : !cutToOther);
    }
  }
}

/** A billboard standing on its origin, with the pictures the film gives it. */
export function buildBoard(
  name: string,
  scene: Scene,
  box: Box,
  pictures: BoardPictures = {},
): ObjectView {
  const { min, max } = box;
  const root = new TransformNode(name, scene);
  root.rotationQuaternion = Quaternion.Identity();
  const size = { x: max.x - min.x, y: max.y - min.y, z: max.z - min.z };
  const placed = (mesh: Mesh, surface: StandardMaterial) => {
    mesh.parent = root;
    mesh.position.y = (min.y + max.y) / 2;
    mesh.material = surface;
    return mesh;
  };
  const sideParts = (side: Side): SideParts => {
    const part = `${name} ${side}`;
    const surface = plainMaterial(part, WHITE, scene);
    const plain = placed(boxPart(part, size, side, scene), surface);
    const own = pictures[side];
    const other = pictures[side === 'front' ? 'back' : 'front'];
    const out = side === 'front' ? size.z / 2 : -size.z / 2;
    const picturePart = (
      called: string,
      given: ScenePicture,
      texture: Texture,
      mirrored: boolean,
    ) => {
      const { picture } = fitted(size, given.across);
      // One that's cut out is as thin as paper, or it would show as two sheets.
      const z = given.outline ? 0 : out;
      const its = pictured(called, texture, scene);
      return { mesh: placed(flat(called, [picture], z, side, mirrored, scene), its), surface: its };
    };
    const round = own ? fitted(size, own.across).round : [];
    return {
      surface,
      plain,
      picture: own ? picturePart(`${part} picture`, own, own.texture, false) : null,
      round:
        round.length > 0
          ? placed(flat(`${part} round`, round, out, side, false, scene), surface)
          : null,
      outline: other?.outline ? picturePart(`${part} outline`, other, other.outline, true) : null,
    };
  };
  const sides = { front: sideParts('front'), back: sideParts('back') };
  const edges = placed(boxPart(`${name} edges`, size, 'edges', scene), sides.front.surface);
  return new BoardView(root, box, sides, edges);
}
