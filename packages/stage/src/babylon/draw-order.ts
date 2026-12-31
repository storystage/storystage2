import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { SubMesh } from '@babylonjs/core/Meshes/subMesh.js';
import type { Scene } from '@babylonjs/core/scene.js';

/** Where an object stands, to draw it before the objects in front of it. */
export interface Standing {
  readonly origin: Vector3;
  /** The middle of the room it takes up. */
  readonly middle: Vector3;
  /** How much room that is. */
  readonly bulk: number;
  /** Whether it's part faded, so what's inside it shows through. */
  readonly isPartFaded: boolean;
  /** Whether a place in the scene is inside it. */
  holds(place: Vector3): boolean;
}

/**
 * The order see-through surfaces are drawn in, so a part-faded object fades as one solid shape.
 * - Objects are drawn back to front, by where each stands, so one is seen through another.
 * - Each object's surfaces are drawn together: first those drawn with a depth pre-pass while it's
 *   part faded (`ObjectView`'s fade), nearest first, so its nearer parts hide its farther ones: no
 *   far side, insides or clothes underneath showing through. Then its own see-through surfaces
 *   (hair, lashes, glass), back to front, over the body they belong to (S4's review of #667).
 * - What's inside a part-faded object is drawn just before it, wherever each stands: words in a
 *   see-through button were hidden by its front (S6, 31 Dec 2026).
 * - A see-through ground, as water is, is drawn after what's on its other side from the eye, and
 *   before what's on the eye's side, however far away each stands. As one surface with its middle at
 *   the scene's, it came after a faded boat that stood farther off, so no water showed through it.
 * - One that isn't faded, but blends at its edges and hides what's behind it (3D text's front), is
 *   drawn before a see-through ground that it goes through. So the ground covers just what's under it.
 * - Anything else see-through (not an object's) is drawn back to front, as Babylon.js does.
 *
 * Nearest first goes by each part's middle, so a large part behind a small one can still be drawn
 * first. Then it shows through as it did before this, no worse.
 */
export function drawObjectsWhole(
  scene: Scene,
  ownerOf: (mesh: AbstractMesh) => Standing | undefined,
  objects: readonly Standing[],
  ground: AbstractMesh | null = null,
): void {
  const eye = () => scene.activeCamera?.globalPosition ?? Vector3.ZeroReadOnly;
  // Worked out once for each drawing, and only if there's something see-through to sort.
  let away: ReturnType<typeof distances> | null = null;
  scene.onBeforeRenderObservable.add(() => (away = null));
  const awayOf = (object: Standing) => (away ??= distances(objects, eye()))(object);
  scene.setRenderingOrder(0, null, null, inDrawingOrder(eye, ownerOf, awayOf, ground));
}

/** At most this much is added, in metres, for something to count as behind what it's inside. */
const HAIR = 0.001;

/**
 * How far each object counts as being from the eye. One inside a part-faded object counts as a
 * hair behind it, and several inside one keep their own order. As each has one distance, the order
 * never goes round in a circle.
 */
export function distances(
  objects: readonly Standing[],
  eye: Vector3,
): (object: Standing) => number {
  // With the eye inside it as well, its far side is behind what's inside, so where each stands
  // decides, as for any two. Only a bigger thing holds a smaller, so no two hold each other.
  const holders = objects
    .filter((o) => o.isPartFaded && !o.holds(eye))
    .map((object) => ({ object, bulk: object.bulk, away: 0 }))
    .sort((a, b) => b.bulk - a.bulk);
  const awayOf = (object: Standing) => {
    const own = Vector3.Distance(object.origin, eye);
    if (!holders.length) return own;
    const { bulk, middle } = object;
    let away = own;
    for (const holder of holders) {
      if (holder.bulk <= bulk) break;
      if (holder.object.holds(middle))
        away = Math.max(away, holder.away + (HAIR * own) / (1 + own));
    }
    return away;
  };
  for (const holder of holders) holder.away = awayOf(holder.object);
  const known = new Map<Standing, number>();
  return (object) => {
    const away = known.get(object) ?? awayOf(object);
    known.set(object, away);
    return away;
  };
}

/** Compares two see-through surfaces: below zero draws `a` first (see `drawObjectsWhole`). */
export function inDrawingOrder(
  eye: () => Vector3,
  ownerOf: (mesh: AbstractMesh) => Standing | undefined,
  awayOf: (object: Standing) => number,
  ground: AbstractMesh | null = null,
): (a: SubMesh, b: SubMesh) => number {
  const far = (s: SubMesh) =>
    Vector3.Distance(s.getBoundingInfo().boundingSphere.centerWorld, eye());
  /** Which side of a see-through ground it's on: 1 for the eye's, 0 for the ground itself. */
  const side = (s: SubMesh) => {
    const mesh = s.getMesh();
    if (!ground || mesh === ground) return 0;
    const owner = ownerOf(mesh);
    const { boundingBox, boundingSphere } = s.getBoundingInfo();
    const { minimumWorld, maximumWorld } = boundingBox;
    const through = minimumWorld.y < ground.position.y && ground.position.y < maximumWorld.y;
    if (through && owner && !owner.isPartFaded && s.getMaterial()?.needDepthPrePass) return -1;
    const at = owner?.middle ?? boundingSphere.centerWorld;
    const isOver = ({ y }: Vector3) => y > ground.position.y - HAIR;
    return isOver(at) === isOver(eye()) ? 1 : -1;
  };
  return (a, b) => {
    const sides = side(a) - side(b);
    if (sides) return sides;
    const order = a.getMesh().alphaIndex - b.getMesh().alphaIndex;
    if (order) return order;
    const ownerA = ownerOf(a.getMesh());
    const ownerB = ownerOf(b.getMesh());
    if (ownerA && ownerA === ownerB) {
      const solidA = a.getMaterial()?.needDepthPrePass === true;
      const solidB = b.getMaterial()?.needDepthPrePass === true;
      if (solidA !== solidB) return solidA ? -1 : 1;
      return solidA ? far(a) - far(b) : far(b) - far(a);
    }
    const away = (owner: Standing | undefined, s: SubMesh) => (owner ? awayOf(owner) : far(s));
    return away(ownerB, b) - away(ownerA, a);
  };
}
