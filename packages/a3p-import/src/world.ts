/**
 * An Alice world's scene, objects and start (spec 19, sections 3 and 4; decision 0069).
 *
 * From the decoded graph: which type is the scene; each scene field's object, with its Story API
 * class and its model from Backstage, or a labelled stand-in; the camera, markers and ground; and
 * `performGeneratedSetUp`'s calls turned into the scene's set-up. Calls the set-up can't hold are
 * handed back to be kept as code (`asCode`). Alice's world turns half a turn about Y on the way
 * in, so its forward (-Z) is StoryStage's (+Z).
 */
import { ALICE_CLEAR_GROUNDS, jointsOf, skeletonOf } from '@storystage/backstage';
import {
  CLASS_MAP,
  COLOR_BYTES,
  ENUMS,
  IDENTITY,
  STORY_CLASSES,
  TEXT_LETTERS,
  TEXT_MODEL_LENGTH,
  backstageId,
  type BackstageId,
  type Quat,
  type SceneObjectSetup,
  type SceneSetup,
  type StandInShape,
  type StoryClass,
  type Transform,
  type Vec3,
} from '@storystage/story-api';
import { listProp, nodeProp, textProp, type AliceNode, type AliceValue } from './decode.ts';
import { STAND_IN_SIZE_MAX } from '@storystage/production';
import { words, type ImportGap } from './gaps.ts';
import { jointGetter, upperSnake } from './joints.ts';
import type { AlicePose } from './poses.ts';
import { simsPerson, simsThing, type SimsMatch } from './sims.ts';

export interface WorldOptions {
  /** Backstage's id for an Alice gallery key (`Prop/MangoTree`) and variant, or null. */
  readonly findModel?: (key: string, variant: string) => BackstageId | null;
  /** A Backstage model's height at scale 1, in metres (`defaultSize.height`). */
  readonly modelHeight?: (id: BackstageId) => number | null;
  /** The joints a Backstage model has, or null where they aren't known. */
  readonly modelJoints?: (id: BackstageId) => readonly string[] | null;
  /** How far Backstage's model is turned about Y from the way Alice's faces, in degrees, or 0. */
  readonly modelTurn?: (id: BackstageId) => number;
  /** How far Backstage's model was moved from where Alice has it about its origin, at scale 1. */
  readonly modelShift?: (id: BackstageId) => Vec3 | null;
  /** Backstage's model of this id, if it's there, to take the place of one of The Sims 2's. */
  readonly swapModel?: (id: string) => { readonly name?: string } | null;
  /** Why the file's own model couldn't come in, as a sentence, or null if it had none (`.a3w`). */
  readonly whyNoModel?: (key: string, variant: string) => string | null;
  /** Backstage's ground for each of Alice's `SurfaceAppearance` names (`ALICE_GROUNDS`). */
  readonly grounds?: Readonly<Record<string, BackstageId>>;
  /** Backstage's sky of each colour it has one in, by `#rrggbb` (`ALICE_SKIES`). */
  readonly skies?: Readonly<Record<string, BackstageId>>;
  /** Backstage's lighting for each pair of lights, `#above #below` (`ALICE_LIGHTING`). */
  readonly lighting?: Readonly<Record<string, BackstageId>>;
}

/** One of The Sims 2's models, and Backstage's in its place (decision 0095, point 3). */
export interface AliceSwap {
  /** What it is, in British words, without "the": "sailing boat", "older man". */
  readonly what: string;
  /** The Backstage model's name. */
  readonly model: string;
}

/** StoryStage's Room, which is the size of Alice's and in the same place. */
const ROOM = backstageId('storystage/Ground/room');

/** How Alice paints a room to begin with, as ours is. */
const ROOM_PAINTS: Readonly<Record<string, string>> = {
  setFloorPaint: 'REDWOOD',
  setWallPaint: 'YELLOW',
  setCeilingPaint: 'WHITE',
};

/** A scene field: an object, the camera or the ground. */
export interface WorldField {
  readonly name: string;
  readonly alice: AliceNode;
  /** The Story API class its Alice class becomes. */
  readonly storyClass: StoryClass;
  /** The learner's own class, kept (decision 0069, 1), or null for the Story API class. */
  readonly keptClass: AliceNode | null;
}

/** Whether a property of the scene's holds a value, a joint or a list, not an object in it. */
const holdsValue = (type: AliceNode | null): boolean => {
  if (type?.type === 'UserArrayType') return true;
  const name = type?.java?.kind === 'type' ? type.java.name : '';
  return name !== '' && (name.endsWith('.SJoint') || !/^org\.lgna\.story\.S[A-Z]/.test(name));
};

export interface WorldSetUp {
  readonly sceneName: string;
  readonly sceneType: AliceNode;
  readonly setup: SceneSetup;
  readonly fields: readonly WorldField[];
  /** Alice's field for each of the set-up's markers, by its name. */
  readonly markerFields: ReadonlyMap<string, AliceNode>;
  /** The scene's own variables, a score or a list, which `buildProgram` brings in or reports. */
  readonly variableFields: readonly AliceNode[];
  /** Calls from Alice's set-up that the set-up can't hold, to keep as code (spec 19, 4.4). */
  readonly asCode: readonly AliceNode[];
  /**
   * What the report says of a call in `asCode`: that it's a block at the start of the scene. The
   * code may have no block for it either, so `importDecodedWorld` puts that right (`WHY_NOTE`).
   */
  readonly asCodeGaps: ReadonlyMap<AliceNode, ImportGap>;
  /** The objects whose Backstage model faces another way from Alice's (`WorldOptions.modelTurn`). */
  readonly turned: ReadonlySet<string>;
  /** The joints each object's Backstage model has, where they're known (`WorldOptions.modelJoints`). */
  readonly joints: ReadonlyMap<string, readonly string[]>;
  /** Alice's size, in metres, for each Backstage model Backstage gives no size for. */
  readonly sizes: ReadonlyMap<string, Vec3>;
  readonly gaps: readonly ImportGap[];
  /** Each object whose model was swapped, in the order the scene has them. */
  readonly swaps: readonly AliceSwap[];
  /** The billboards and simple shapes that start with a picture, for `addAlicePictures`. */
  readonly pictures: readonly WornPicture[];
  /** Each of Alice's own models that was posed in its scene editor (`withPoses`). */
  readonly poses: readonly AlicePose[];
}

/** A picture of the world's own on one side of a billboard, or on a simple shape (`front`). */
export interface WornPicture {
  readonly object: string;
  readonly side: 'front' | 'back';
  /** What the code calls it: its id in an `.a3p`'s list, its name in an `.a3w`. Never shown. */
  readonly key: string;
}

/** Why a model from its maker's own gallery is a stand-in, and what to do about it (D's words). */
const WHY_MAKERS =
  'This model came from the maker’s own Alice gallery, so it isn’t in the file. A labelled stand-in takes its place.';
/** Said once, after the last of them. */
const MAKERS_ADVICE =
  'You can use “Choose another model” to swap it. Or export the world for the Alice Player on the computer it was made on, then open that file (.a3w) here.';

/** Why a call of the set-up's that no block could hold either is a note (`asCodeGaps`). */
export const WHY_NOTE =
  'The scene’s set-up can’t hold it, and it couldn’t be a block either, so a note takes its place.';

const STORY = 'org.lgna.story.';

const simpleName = (javaName: string) => javaName.slice(javaName.lastIndexOf('.') + 1);

/** The Alice class a type is, or ends in: `SBiped` for `class Alice extends SBiped`. */
export function aliceClassOf(type: AliceNode | null): string | null {
  // A class in a damaged file could extend itself, so each is met once.
  const seen = new Set<AliceNode>();
  for (let t = type; t && !seen.has(t); t = nodeProp(t, 'superType')) {
    seen.add(t);
    if (t.java?.kind === 'type') return simpleName(t.java.name);
    if (t.type !== 'NamedUserType') return null;
  }
  return null;
}

/** Whether the learner wrote anything in a type: a method or field Alice didn't generate. */
export const isLearnerMade = (type: AliceNode): boolean =>
  [...listProp(type, 'methods'), ...listProp(type, 'fields')].some(
    (m) => textProp(m, 'managementLevel') === 'NONE' && !isResourceSetter(m),
  );

/** A class of the world's own and each one it extends, up to Alice's: `Cat`, `Quadruped`. */
export function lineage(type: AliceNode | null): readonly AliceNode[] {
  // A class in a damaged file could extend itself, so each is met once.
  const found = new Set<AliceNode>();
  for (let t = type; t?.type === 'NamedUserType' && !found.has(t); t = nodeProp(t, 'superType'))
    found.add(t);
  return [...found];
}

/** Half a turn about Y (spec 19, 4.5): Alice's forward is -Z, StoryStage's is +Z. */
export const turnPosition = (p: Vec3): Vec3 => ({ x: negate(p.x), y: p.y, z: negate(p.z) });
/** `h q h⁻¹` for the half turn `h`: the axis turns with the world, the angle stays. */
export const turnRotation = (q: Quat): Quat => ({ x: negate(q.x), y: q.y, z: negate(q.z), w: q.w });

/** A turn about Y, in degrees, as a rotation. */
const aboutY = (degrees: number): Quat => {
  const half = (degrees * Math.PI) / 360;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
};
const plus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
/** A turn made of several, its length put back to 1. */
const unit = (q: Quat): Quat => {
  const n = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
};
/** One turn, then another within it: `a · b`. */
const times = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
/** A position turned by `q`. */
const turnedBy = (q: Quat, p: Vec3): Vec3 => {
  const r = times(times(q, { ...p, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w });
  return { x: r.x, y: r.y, z: r.z };
};
/** `-v`, but never `-0`, which a saved file can't keep: what's imported is what's saved. */
function negate(v: number): number {
  return v === 0 ? 0 : -v;
}

/** The smallest side a stand-in may have, in metres: 1 cm, for Alice's flat terrain. */
export const STAND_IN_SIZE_MIN = 0.01;

/** A size the production format takes: each side from 1 cm to `STAND_IN_SIZE_MAX`. */
export const clampSize = (size: Vec3): Vec3 => {
  const side = (v: number) => Math.min(STAND_IN_SIZE_MAX, Math.max(STAND_IN_SIZE_MIN, v));
  return { x: side(size.x), y: side(size.y), z: side(size.z) };
};

/**
 * How wide Alice's flat models are at scale 1, in metres, by their key and how the look's name
 * begins: its flat terrain, and its blanket laid flat. They have no height at all, so they're the
 * only ones that can't be scaled by it (S4 measured every look). An object keeps its proportions in
 * Alice, so the width is enough.
 */
const FLAT: readonly (readonly [key: string, look: string, width: number])[] = [
  ['Prop/Terrain', 'FLAT_OVAL_', 3.0089],
  ['Prop/Terrain', 'FLAT_', 9.1748],
  ['Prop/NavajoBlanket', 'FLAT_', 1.162],
];

const flatWidth = (key: string | null, variant: string): number | null =>
  FLAT.find(([k, look]) => k === key && variant.startsWith(look))?.[2] ?? null;

/** The numbers an Alice value object is made from: `new Position(1, 0, 2)`. */
function numbersOf(e: AliceNode | null, javaClass: string): number[] | null {
  if (!e || e.type !== 'InstanceCreation') return null;
  const constructor = nodeProp(e, 'constructor');
  if (
    constructor?.java?.kind !== 'constructor' ||
    constructor.java.declaringClass !== STORY + javaClass
  )
    return null;
  const values = listProp(e, 'requiredArguments').map((a) => numberOf(nodeProp(a, 'expression')));
  return values.every((v): v is number => v !== null) ? values : null;
}

function numberOf(e: AliceNode | null): number | null {
  if (!e) return null;
  const v: AliceValue | undefined = e.props['value'];
  if ((e.type === 'DoubleLiteral' || e.type === 'IntegerLiteral') && typeof v === 'number')
    return v;
  return null;
}

/** A colour: `Color.DARK_GRAY` is `darkGray`, `new Color(r, g, b)` is `#rrggbb`. */
function paintOf(e: AliceNode | null): string | null {
  if (!e) return null;
  const field = e.type === 'FieldAccess' ? nodeProp(e, 'field') : null;
  if (field?.java?.kind === 'field' && field.java.declaringClass === STORY + 'Color') {
    const { name } = field.java;
    return ENUMS.Color.find((c) => upperSnake(c) === name) ?? null;
  }
  const rgb = numbersOf(e, 'Color');
  if (rgb && rgb.length >= 3) {
    const hex = rgb
      .slice(0, 3)
      .map((c) =>
        Math.round(Math.min(1, Math.max(0, c)) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
    return `#${hex}`;
  }
  return null;
}

const PAINTS = /^set(Back)?Paint$/;

/** A picture, as paint. */
const isPicture = (e: AliceNode | null): boolean => {
  const made = e?.type === 'InstanceCreation' ? nodeProp(e, 'constructor')?.java : null;
  return made?.kind === 'constructor' && made.declaringClass.endsWith('.ImageSource');
};

/** What the file calls a picture: its id in an `.a3p`'s list of them, its name in an `.a3w`. */
const pictureKey = (e: AliceNode): string => {
  const [given] = listProp(e, 'requiredArguments').map((a) => nodeProp(a, 'expression'));
  if (given?.type === 'StringLiteral') return textProp(given, 'value') ?? '';
  return (given?.type === 'ResourceExpression' && textProp(given, 'resource')) || '';
};

/** The object that a part belongs to: `alice` for `this.alice.getHead()`. */
const partOf = (part: AliceNode): string | null => {
  const whole = nodeProp(part, 'expression');
  return whole?.type === 'FieldAccess' ? textProp(nodeProp(whole, 'field') ?? whole, 'name') : null;
};

/** Alice's name for the joint a part is: `LEFT_ELBOW` for `this.alice.getLeftElbow()`. */
function jointOf(part: AliceNode, cls: StoryClass | undefined): string {
  const method = nodeProp(part, 'method');
  const name =
    method?.java?.kind === 'method' ? method.java.name : textProp(method ?? part, 'name');
  const joint = cls ? jointGetter(`S${cls}`, name ?? '') : null;
  return joint?.kind === 'joint' ? joint.alice : upperSnake((name ?? '').replace(/^get/, ''));
}

/** A colour as `#rrggbb`, whether Alice names it or it's mixed. */
function hexOf(e: AliceNode | null): string | null {
  const paint = paintOf(e);
  if (paint === null || paint.startsWith('#')) return paint;
  const bytes = COLOR_BYTES[paint as keyof typeof COLOR_BYTES];
  return bytes ? `#${bytes.map((v) => v.toString(16).padStart(2, '0')).join('')}` : null;
}

/** An Alice enum value by name: `SurfaceAppearance.MOON` is `MOON`. */
function enumName(e: AliceNode | null): string | null {
  const field = e?.type === 'FieldAccess' ? nodeProp(e, 'field') : null;
  return field?.java?.kind === 'field' ? field.java.name : null;
}

/**
 * Gallery models older Alice named otherwise, by their old key: a world from Alice 3.2 names the
 * pirate ship `prop.PirateShipPropResource`, which Alice 3.9's gallery, the one converted for
 * Backstage, has as `Watercraft/PirateShip` (spec 19, 4.2; found by the 4 Dec 2026 sweep of the
 * 34 starters). Alice 3.9.1's library still has all five of these classes. The variant keeps its name.
 */
export const ALICE_RENAMED: ReadonlyMap<string, string> = new Map([
  ['Prop/PirateShipProp', 'Watercraft/PirateShip'],
  ['Prop/FishingBoatProp', 'Watercraft/FishingBoat'],
  ['Prop/SubmarineProp', 'Watercraft/Submarine'],
  ['Prop/HelicopterProp', 'Aircraft/Helicopter'],
  ['Prop/UFOProp', 'Aircraft/UFO'],
]);

/** The gallery folders Alice's package names, all in small letters, don't give by themselves. */
const FOLDERS: Readonly<Record<string, string>> = { marinemammal: 'MarineMammal' };

/** A gallery resource named in a list of arguments: `MangoTreeResource.DEFAULT`. */
function resourceIn(
  args: readonly AliceNode[],
): { key: string; name: string; variant: string } | null {
  for (const argument of args) {
    const field = nodeProp(nodeProp(argument, 'expression') ?? argument, 'field');
    if (field?.java?.kind !== 'field') continue;
    const match = /^org\.lgna\.story\.resources\.([a-z]+)\.([A-Za-z0-9]+)Resource$/.exec(
      field.java.declaringClass,
    );
    if (!match) continue;
    const pack = match[1]!;
    const folder = FOLDERS[pack] ?? pack.charAt(0).toUpperCase() + pack.slice(1);
    const key = `${folder}/${match[2]}`;
    return { key: ALICE_RENAMED.get(key) ?? key, name: match[2]!, variant: field.java.name };
  }
  return null;
}

/** What an object is made from: `Alice` in `new Adult(new AdultPersonResource(…))`. */
const firstArgument = (initializer: AliceNode | null): AliceNode | null => {
  const argument = initializer ? listProp(initializer, 'requiredArguments')[0] : undefined;
  return argument ? nodeProp(argument, 'expression') : null;
};

/**
 * The resource a gallery object is made from. Alice passes it where the object is created
 * (`new Alice(AliceResource.DEFAULT)`), or, from Alice 3.3, in its class's constructor
 * (`ZumaRock() { super(ZumaRockResource.DEFAULT) }`), so the constructors are followed up.
 */
const resourceOf = (initializer: AliceNode | null) => madeFrom(initializer, resourceIn);

/**
 * What the maker called a model from a gallery of their own (`new DynamicPropResource("Road", …)`),
 * which stays on their computer: the world has only its name.
 */
const makersModel = (initializer: AliceNode | null) =>
  madeFrom(initializer, (args) => {
    for (const argument of args) {
      const given = nodeProp(argument, 'expression');
      const made = given && nodeProp(given, 'constructor')?.java;
      if (made?.kind !== 'constructor' || !/\.Dynamic\w*Resource$/.test(made.declaringClass))
        continue;
      const called = nodeProp(listProp(given!, 'requiredArguments')[0] ?? argument, 'expression');
      return (called?.type === 'StringLiteral' && textProp(called, 'value')?.trim()) || null;
    }
    return null;
  });

/** What `read` finds in the arguments an object is made with, or in its class's constructors. */
function madeFrom<T>(
  initializer: AliceNode | null,
  read: (args: readonly AliceNode[]) => T | null,
): T | null {
  if (!initializer || initializer.type !== 'InstanceCreation') return null;
  const direct = read(listProp(initializer, 'requiredArguments'));
  if (direct) return direct;
  const seen = new Set<AliceNode>();
  for (
    let constructor = nodeProp(initializer, 'constructor');
    constructor && !seen.has(constructor);
    constructor = nodeProp(
      nodeProp(nodeProp(constructor, 'body') ?? constructor, 'constructorInvocationStatement') ??
        constructor,
      'constructor',
    )
  ) {
    seen.add(constructor);
    const invocation = nodeProp(
      nodeProp(constructor, 'body') ?? constructor,
      'constructorInvocationStatement',
    );
    if (!invocation) return null;
    const found = read(listProp(invocation, 'requiredArguments'));
    if (found) return found;
  }
  return null;
}

/**
 * Alice's way to change a gallery model's variant: a `set…Resource` method that only calls
 * `setJointedModelResource`. The starter projects mark it as the learner's, but it's Alice's.
 */
function isResourceSetter(member: AliceNode): boolean {
  if (member.type !== 'UserMethod' || !/^set\w+Resource$/.test(textProp(member, 'name') ?? ''))
    return false;
  const statements = listProp(nodeProp(member, 'body') ?? member, 'statements');
  return statements.every((s) => {
    const method = nodeProp(nodeProp(s, 'expression') ?? s, 'method');
    return method?.java?.kind === 'method' && method.java.name === 'setJointedModelResource';
  });
}

/**
 * Alice's shapes: StoryStage's own for each (`StandIn.shape`, format 1.21.0), and how big it is
 * before its world says, in metres (from the constructors in Alice's own `story-api-9.1.0.jar`).
 * Their origins are the same as Alice's, so each lands where it was.
 */
const SHAPES: Readonly<Record<string, { shape: StandInShape; label: string; size: Vec3 }>> = {
  Box: { shape: 'box', label: 'Box', size: { x: 1, y: 1, z: 1 } },
  Sphere: { shape: 'ball', label: 'Ball', size: { x: 1, y: 1, z: 1 } },
  Cylinder: { shape: 'cylinder', label: 'Cylinder', size: { x: 1, y: 1, z: 1 } },
  Cone: { shape: 'cone', label: 'Cone', size: { x: 1, y: 1, z: 1 } },
  Disc: { shape: 'disc', label: 'Disc', size: { x: 1, y: 0, z: 1 } },
  Torus: { shape: 'ring', label: 'Ring', size: { x: 1, y: 0.25, z: 1 } },
  Billboard: { shape: 'billboard', label: 'Billboard', size: { x: 1, y: 1, z: 0 } },
};

/**
 * How tall Alice measures some words to be, for letters 1 metre in size: from the bottom of the
 * lowest letter to the top of the tallest, so "ace" is less than "Ace", and that than "Age".
 */
function inkHeight(text: string): number {
  if (!text.trim()) return 0.73;
  const top = /^[\sacegmnopqrsuvwxyz.,:;_-]+$/.test(text) ? 0.53 : 0.73;
  return top + (/[gjpqyQ,;()[\]{}|@$_]/.test(text) ? 0.21 : 0);
}

/**
 * How thick letters come in, for their height: as StoryStage's own are (the owner, 31 December
 * 2026). Alice's are 2%, which from the side is hardly there.
 */
const TEXT_THICKNESS = 0.08;

/** Alice's letters are 12 high before they're scaled, and start scaled to 1 metre. */
const ALICE_LETTERS = 12;

/**
 * The box 3D text comes in with. Alice's size is its first words' own, and its scale is its
 * letters', whichever it was given last; without either, they're 1 metre.
 */
function textSize(text: string, size: Vec3 | null, scale: Vec3 | null): Vec3 {
  const letters =
    scale && scale.y > 0
      ? scale.y * ALICE_LETTERS
      : size && size.y > 0
        ? size.y / inkHeight(text)
        : 1;
  // The height and thickness count. The width is about what its words come to.
  return {
    x: size && size.x > 0 && !scale ? size.x : Math.max(1, [...text].length) * 0.55 * letters,
    // Alice gives the letters' size, and `StandIn.size` the whole line's.
    y: letters / TEXT_LETTERS,
    z: TEXT_THICKNESS * letters,
  };
}

/** What sizes a shape in Alice: `setRadius`, `setLength` and the rest. */
const SHAPE_SETTER = /^set(BaseRadius|InnerRadius|Length|OuterRadius|Radius)$/;

/** How big Alice's shape is, from what its world set. */
function shapeSize(shape: string, set: ReadonlyMap<string, number>): Vec3 {
  const { x, y, z } = SHAPES[shape]!.size;
  const radius = set.get('Radius') ?? set.get('BaseRadius') ?? set.get('OuterRadius');
  const across = radius === undefined ? x : 2 * radius;
  if (shape === 'Sphere') return { x: across, y: across, z: across };
  // As thick as the gap between its two radii.
  if (shape === 'Torus')
    return {
      x: across,
      y: Math.max(0, across / 2 - (set.get('InnerRadius') ?? 0.25)),
      z: across,
    };
  return { x: across, y: set.get('Length') ?? y, z: radius === undefined ? z : across };
}

interface ObjectState {
  vehicle: string | null;
  position: Vec3 | null;
  rotation: Quat | null;
  size: Vec3 | null;
  /** How many times its model's own size it is, each way: Alice 3.4 and 3.5 write this for a size. */
  scale: Vec3 | null;
  /** What a shape's radius, length and so on are set to, by name. */
  radii: Map<string, number>;
  paint: string | null;
  /** The colour of a billboard's back. */
  backPaint: string | null;
  /** The words 3D text starts with. */
  text: string | null;
  opacity: number | null;
}

/** The scene, its objects and its start, from Alice's decoded `Program`. */
export function importSetUp(program: AliceNode, options: WorldOptions = {}): WorldSetUp {
  const gaps: ImportGap[] = [];
  const gap = (g: ImportGap) => gaps.push(g);

  const sceneField = listProp(program, 'fields').find(
    (f) => aliceClassOf(nodeProp(f, 'valueType')) === 'SScene',
  );
  const sceneType = sceneField ? nodeProp(sceneField, 'valueType') : null;
  if (!sceneType) throw new Error('An Alice world without a scene');
  const sceneName = textProp(sceneType, 'name') ?? 'Scene';
  const where = `${sceneName}, set-up`;

  // ---- Fields ----
  const fields: WorldField[] = [];
  const objects = new Map<
    string,
    {
      field: WorldField;
      model: SceneObjectSetup['model'];
      flat: number | null;
      shape: string | null;
      /** It's Alice's own model, not one in its place. */
      own: boolean;
    }
  >();
  const swaps: AliceSwap[] = [];
  const worn = new Map<string, WornPicture>();
  /** How many of each line's people there are so far, as they take turns. */
  const turns = new Map<string, number>();
  const swapFor = (match: SimsMatch): BackstageId | null => {
    const there = match.models.filter((id) => options.swapModel?.(id));
    if (there.length === 0) return null;
    const turn = turns.get(match.line) ?? 0;
    turns.set(match.line, turn + 1);
    const id = there[turn % there.length]!;
    swaps.push({ what: match.what, model: options.swapModel?.(id)?.name ?? id });
    return id as BackstageId;
  };
  const markerNames = new Map<string, AliceNode>();
  const variableFields: AliceNode[] = [];
  /** Models already reported: the report names each once (spec 19, 4.2). */
  const reported = new Set<string>();
  let cameraName: string | null = null;
  let groundName: string | null = null;
  let roomName: string | null = null;
  /** Properties of the scene's that didn't come in, each reported already. */
  const leftOut = new Set<string>();

  for (const f of listProp(sceneType, 'fields')) {
    const name = textProp(f, 'name') ?? '';
    const type = nodeProp(f, 'valueType');
    const aliceClass = aliceClassOf(type);
    const apiClass = aliceClass ? CLASS_MAP[aliceClass] : undefined;
    if (apiClass === 'Camera') cameraName = name;
    else if (apiClass === 'Ground') groundName = name;
    else if (apiClass === 'Marker') {
      markerNames.set(name, f);
      continue;
    } else if (aliceClass === 'SRoom' && roomName === null) {
      // The scene's backdrop, as our Room is. A second one is left out, and reported.
      roomName = name;
      continue;
    }
    if (!apiClass || !(STORY_CLASSES as readonly string[]).includes(apiClass)) {
      if (holdsValue(type)) {
        variableFields.push(f);
        continue;
      }
      gap({
        kind: 'class',
        what: `${words(name)}, Alice’s ${aliceClass ?? 'unknown thing'}`,
        where,
        why:
          aliceClass === 'SRoom'
            ? 'A scene in StoryStage can have only one room, so this one was left out.'
            : 'StoryStage has no kind of object like it, so it was left out.',
      });
      leftOut.add(name);
      continue;
    }
    const storyClass = apiClass as StoryClass;
    // Its class, if the learner wrote in it or in one it extends (`Biped`, for every person).
    const keptClass = lineage(type).some(isLearnerMade) ? type : null;
    const field: WorldField = { name, alice: f, storyClass, keptClass };
    fields.push(field);
    if (storyClass === 'Camera' || storyClass === 'Ground' || storyClass === 'Scene') continue;

    // The object's model: Backstage's, or a labelled stand-in (decision 0069, 3).
    const initializer = nodeProp(f, 'initializer');
    const resource = resourceOf(initializer);
    const variant = resource?.variant ?? 'DEFAULT';
    const shape =
      aliceClass && CLASS_MAP[aliceClass] === 'Prop' && !resource ? aliceClass.slice(1) : null;
    const key = resource?.key ?? (shape ? `Prop/${shape}` : null);
    const known = key ? (options.findModel?.(key, variant) ?? null) : null;
    const why = known || !key ? null : (options.whyNoModel?.(key, variant) ?? null);
    // One of The Sims 2's gets Backstage's closest (decision 0095, point 3), and so does one of
    // Alice's own that copies a real brand. A learner's own model of the same name isn't one: it's `known`, or there's a reason it couldn't come in.
    const sims =
      known || why
        ? null
        : resource
          ? simsThing(resource.key, variant)
          : simsPerson(firstArgument(initializer));
    const found = known ?? (sims && swapFor(sims));
    const isText = aliceClass === 'STextModel';
    // Alice's `SBox`, `SBillboard` and the rest, which the stage draws as they are.
    const simple = !resource && aliceClass ? (SHAPES[aliceClass.slice(1)] ?? null) : null;
    const theirs = resource ? null : makersModel(initializer);
    const label = simple?.label ?? sims?.what ?? words(resource?.name ?? theirs ?? shape ?? name);
    const once = sims?.line ?? (theirs ? label : (key ?? label));
    if (!found && !simple && !isText && !reported.has(once)) {
      reported.add(once);
      gap({
        kind: 'model',
        what: `the ${label}`,
        where,
        why: why
          ? `${why} A labelled stand-in takes its place.`
          : sims?.brand
            ? 'StoryStage can’t use this one, as it copies a real brand, and has nothing close to it yet, so a labelled stand-in takes its place.'
            : sims
              ? 'StoryStage can’t use The Sims 2’s models, and has nothing close to this one yet, so a labelled stand-in takes its place.'
              : theirs
                ? WHY_MAKERS
                : 'Backstage doesn’t have this model, so a labelled stand-in takes its place.',
      });
    }
    objects.set(name, {
      field,
      model: found ?? {
        standIn: label.charAt(0).toUpperCase() + label.slice(1),
        ...(isText ? { shape: 'text' } : simple ? { shape: simple.shape } : {}),
      },
      flat: flatWidth(key, variant),
      shape: simple ? aliceClass!.slice(1) : null,
      own: known !== null,
    });
  }
  const last = gaps.findLastIndex((g) => g.why === WHY_MAKERS);
  if (last >= 0) gaps[last] = { ...gaps[last]!, why: `${WHY_MAKERS} ${MAKERS_ADVICE}` };

  // ---- performGeneratedSetUp ----
  const classes = new Map(fields.map((f) => [f.name, f.storyClass]));
  const state = new Map<string, ObjectState>();
  const markers = new Map<string, ObjectState>();
  const stateIn = (map: Map<string, ObjectState>, name: string) => {
    let s = map.get(name);
    if (!s) {
      s = {
        vehicle: null,
        position: null,
        rotation: null,
        size: null,
        scale: null,
        radii: new Map(),
        paint: null,
        backPaint: null,
        text: null,
        opacity: null,
      };
      map.set(name, s);
    }
    return s;
  };
  /** The joints turned and moved in Alice's scene editor, by the object that has them. */
  const posed = new Map<
    string,
    { turned: number; unread: number; turns: Map<string, Quat>; places: Map<string, Vec3> }
  >();
  const asCode: AliceNode[] = [];
  const asCodeGaps = new Map<AliceNode, ImportGap>();
  /** The ground's appearance, `null` for a colour or picture of its own; unset with no paint. */
  let groundAppearance: string | null | undefined;
  /** How see-through the ground is made, where it's neither solid nor out of sight. */
  let groundOpacity: number | null = null;
  /** Alice's room: what it's painted that ours isn't, and whether it's been moved from its place. */
  const room = { ownPaint: false, opacity: 1, moved: false };
  /** The scene's sky, lights and fog, by the call that sets each. */
  const sceneCalls = new Map<string, { statement: AliceNode; value: AliceNode | null }[]>();

  const setUp = listProp(sceneType, 'methods').find(
    (m) => textProp(m, 'name') === 'performGeneratedSetUp',
  );
  const statements = setUp ? listProp(nodeProp(setUp, 'body')!, 'statements') : [];
  for (const statement of statements) {
    const call =
      statement.type === 'ExpressionStatement' ? nodeProp(statement, 'expression') : null;
    const method = call?.type === 'MethodInvocation' ? nodeProp(call, 'method') : null;
    // Alice's own "DO NOT EDIT" note on its generated method isn't the learner's.
    if (statement.type === 'Comment') continue;
    if (!call || method?.java?.kind !== 'method') {
      asCode.push(statement);
      continue;
    }
    const name = method.java.name;
    const target = nodeProp(call, 'expression');
    const onField =
      target?.type === 'FieldAccess' ? textProp(nodeProp(target, 'field') ?? target, 'name') : null;
    const onScene = target?.type === 'ThisExpression';
    const argument = (i: number) =>
      nodeProp(listProp(call, 'requiredArguments')[i] ?? call, 'expression');
    if (onField !== null && leftOut.has(onField)) continue;
    if (onField !== null && onField === roomName) {
      const given = argument(0);
      if (name in ROOM_PAINTS) room.ownPaint ||= enumName(given) !== ROOM_PAINTS[name];
      else if (name === 'setOpacity')
        room.opacity = Math.min(1, Math.max(0, numberOf(given) ?? room.opacity));
      else if (name === 'setVehicle') room.moved ||= given?.type !== 'ThisExpression';
      else if (name === 'setPositionRelativeToVehicle')
        room.moved ||= (numbersOf(given, 'Position') ?? []).some((v) => Math.abs(v) > 0.005);
      else if (name === 'setOrientationRelativeToVehicle')
        room.moved ||= Math.abs(numbersOf(given, 'Orientation')?.[3] ?? 1) < 0.9999;
      continue;
    }
    const joint = /^set(Orientation|Position)RelativeToVehicle$/.exec(name)?.[1];
    const poser = joint && target?.type === 'MethodInvocation' ? partOf(target) : null;
    if (poser !== null) {
      const so = posed.get(poser) ?? {
        turned: 0,
        unread: 0,
        turns: new Map<string, Quat>(),
        places: new Map<string, Vec3>(),
      };
      if (joint === 'Orientation') so.turned++;
      const p = joint === 'Position' ? numbersOf(argument(0), 'Position') : null;
      if (p?.length === 3)
        so.places.set(jointOf(target!, objects.get(poser)?.field.storyClass), {
          x: p[0]!,
          y: p[1]!,
          z: p[2]!,
        });
      const q = joint === 'Orientation' ? numbersOf(argument(0), 'Orientation') : null;
      if (q?.length === 4) {
        const [x, y, z, w] = q as [number, number, number, number];
        so.turns.set(jointOf(target!, objects.get(poser)?.field.storyClass), { x, y, z, w });
      } else if (joint === 'Orientation') so.unread++;
      posed.set(poser, so);
      continue;
    }
    const isMarker = onField !== null && markerNames.has(onField);
    const s = onField ? stateIn(isMarker ? markers : state, onField) : null;

    if (name === 'setName') continue;
    if (s && name === 'setVehicle') {
      const v = argument(0);
      // A part of something (`this.alice.getHead()`): the set-up has no place for it until the
      // model is loaded, so it rides on the whole, and the report says so.
      const part = v?.type === 'MethodInvocation' ? nodeProp(v, 'method')?.java : null;
      const whole = part ? nodeProp(v!, 'expression') : v;
      s.vehicle =
        whole?.type === 'FieldAccess' ? textProp(nodeProp(whole, 'field') ?? whole, 'name') : null;
      if (part?.kind === 'method' && s.vehicle)
        gap({
          kind: 'setUp',
          what: `${words(onField!)}, on a part of ${words(s.vehicle)}`,
          where,
          why: 'The scene’s set-up can only have it ride on the whole of something, so it does, and it needs putting in its place again.',
        });
      const what = `${words(onField!)}, riding on ${words(s.vehicle ?? '')}`;
      // A set-up has no vehicle for the camera, nor the camera for a vehicle, but a block does, and
      // boarding moves nothing (S3's review of #1304).
      if (
        s.vehicle &&
        ((onField === cameraName && s.vehicle !== groundName && !markerNames.has(s.vehicle)) ||
          (s.vehicle === cameraName && !isMarker))
      ) {
        if (whole === v) {
          asCode.push(statement);
          gap({
            kind: 'setUp',
            what,
            where,
            why: 'The scene’s set-up can’t hold it, so it’s a block at the start of the scene instead.',
          });
        }
      } else if (
        (isMarker && s.vehicle && s.vehicle !== groundName) ||
        markerNames.has(s.vehicle ?? '')
      )
        gap({
          kind: 'setUp',
          what,
          where,
          why: 'Markers stay where they are in StoryStage, so it starts in its place and doesn’t ride.',
        });
      continue;
    }
    if (s && name === 'setPositionRelativeToVehicle') {
      const p = numbersOf(argument(0), 'Position');
      if (p) {
        s.position = turnPosition({ x: p[0]!, y: p[1]!, z: p[2]! });
        continue;
      }
    }
    if (s && name === 'setOrientationRelativeToVehicle') {
      const q = numbersOf(argument(0), 'Orientation');
      if (q && q.length === 4) {
        s.rotation = turnRotation({ x: q[0]!, y: q[1]!, z: q[2]!, w: q[3]! });
        continue;
      }
    }
    if (s && name === 'setSize') {
      const z = numbersOf(argument(0), 'Size');
      if (z) {
        s.size = { x: z[0]!, y: z[1]!, z: z[2]! };
        s.scale = null;
        continue;
      }
    }
    if (s && name === 'setScale') {
      const z = numbersOf(argument(0), 'Scale');
      if (z && z.length === 3 && z.every((v) => v > 0)) {
        s.scale = { x: z[0]!, y: z[1]!, z: z[2]! };
        continue;
      }
    }
    const radius = SHAPE_SETTER.exec(name)?.[1];
    if (s && radius) {
      const r = numberOf(argument(0));
      if (r !== null && r >= 0) {
        s.radii.set(radius, r);
        s.size = null;
        continue;
      }
    }
    if (s && onField === groundName && name === 'setPaint') {
      groundAppearance = enumName(argument(0));
      continue;
    }
    if (s && onField === groundName && (name === 'setOpacity' || name === 'setVehicle')) {
      const opacity = numberOf(argument(0));
      if (name === 'setOpacity' && opacity !== null)
        groundOpacity = Math.min(1, Math.max(0, opacity));
      continue;
    }
    const side = name === 'setBackPaint' ? 'back' : 'front';
    const shape = objects.get(onField!)?.shape;
    // A billboard has two sides, and any other shape one picture, over the whole of it.
    if (s && PAINTS.test(name) && shape && (side === 'front' || shape === 'Billboard')) {
      const given = argument(0);
      // The last one counts, a picture or a colour.
      worn.delete(`${onField!} ${side}`);
      if (given && isPicture(given)) {
        worn.set(`${onField!} ${side}`, { object: onField!, side, key: pictureKey(given) });
        // Behind a picture, Alice's shape is white.
        s[side === 'front' ? 'paint' : 'backPaint'] = null;
        continue;
      }
    }
    // No paint: it's as it was made.
    if (s && /^set(Back)?Paint$/.test(name) && argument(0)?.type === 'NullLiteral') continue;
    if (s && /^set(Back)?Paint$/.test(name) && isPicture(argument(0))) {
      gap({
        kind: 'setUp',
        what: `the picture on ${words(onField!)}${name === 'setBackPaint' ? '’s back' : ''}`,
        where,
        why: 'StoryStage can only put a picture on a billboard or a simple shape, so it looks as it usually does.',
      });
      continue;
    }
    if (s && name === 'setPaint') {
      const paint = paintOf(argument(0));
      if (paint) {
        s.paint = paint;
        continue;
      }
    }
    if (s && name === 'setBackPaint' && classes.get(onField!) === 'Billboard') {
      const paint = paintOf(argument(0));
      if (paint) {
        s.backPaint = paint;
        continue;
      }
    }
    if (s && name === 'setValue' && classes.get(onField!) === 'Text') {
      const said = argument(0);
      if (said?.type === 'StringLiteral') {
        s.text = textProp(said, 'value') ?? '';
        continue;
      }
    }
    if (s && name === 'setOpacity') {
      const opacity = numberOf(argument(0));
      if (opacity !== null) {
        s.opacity = opacity;
        continue;
      }
    }
    if (isMarker && name === 'setColorId') continue;
    // The scene's sky, light and fog are the backdrop's where Backstage has them, and otherwise
    // blocks at the start of the script (spec 19, 4.4).
    if (onScene) {
      asCode.push(statement);
      sceneCalls.set(name, [...(sceneCalls.get(name) ?? []), { statement, value: argument(0) }]);
      continue;
    }
    asCode.push(statement);
    const kept: ImportGap = {
      kind: 'setUp',
      what: `${onField ? words(onField) : onScene ? 'the scene' : 'a joint or part'}: Alice’s ${name}`,
      where,
      why: 'The scene’s set-up can’t hold it, so it’s a block at the start of the scene instead.',
    };
    asCodeGaps.set(statement, kept);
    gap(kept);
  }

  const poses: AlicePose[] = [];
  for (const [name, { turned, unread, turns, places }] of posed) {
    const own = objects.get(name)?.own ?? false;
    const moved: ImportGap = {
      kind: 'setUp',
      what: `${words(name)}’s joints`,
      where,
      why: 'Some joints were moved in Alice’s scene editor. StoryStage couldn’t bring that in, so those joints are in their usual places.',
    };
    if (turned > 0) {
      const pose: ImportGap = {
        kind: 'setUp',
        what: `${words(name)}’s pose`,
        where,
        why: `Some of its joints were turned in Alice’s scene editor. ${own ? 'That couldn’t be brought in' : 'The model here isn’t the one that was posed'}, so it starts in its usual pose. You can pose it again on the Production stage.`,
      };
      gap(pose);
      // `withPoses` works out the same pose for somebody in a Sims 2 person's place.
      const swapped = !own && typeof objects.get(name)?.model === 'string';
      if ((own || swapped) && unread === 0)
        poses.push({
          object: name as SceneObjectSetup['id'],
          own,
          turns,
          gap: pose,
          places,
          moved,
        });
    } else if (own && places.size > 0)
      poses.push({ object: name as SceneObjectSetup['id'], own, turns, gap: null, places, moved });
  }

  // ---- The sky, lights and fog ----
  /** Calls the backdrop holds after all, so they're no longer code. */
  const held = new Set<AliceNode>();
  const theOne = (name: string) => {
    const calls = sceneCalls.get(name) ?? [];
    return calls.length === 1 ? calls[0]! : null;
  };
  const atmosphere = theOne('setAtmosphereColor');
  const sky = atmosphere ? options.skies?.[hexOf(atmosphere.value) ?? ''] : undefined;
  if (atmosphere && sky) held.add(atmosphere.statement);
  // Alice's lights are white from above and none from below until a world says otherwise.
  const lights = [
    { name: 'setFromAboveLightColor', usual: '#ffffff' },
    { name: 'setFromBelowLightColor', usual: '#000000' },
  ].map(({ name, usual }) => (sceneCalls.has(name) ? hexOf(theOne(name)?.value ?? null) : usual));
  const lit = sceneCalls.has('setFromAboveLightColor') || sceneCalls.has('setFromBelowLightColor');
  const lighting = lit ? options.lighting?.[lights.join(' ')] : undefined;
  if (lighting)
    for (const name of ['setFromAboveLightColor', 'setFromBelowLightColor'])
      for (const { statement } of sceneCalls.get(name) ?? []) held.add(statement);
  const density = theOne('setFogDensity');
  const fog = density ? numberOf(density.value) : null;
  const foggy = fog !== null && fog >= 0 && fog <= 1;
  if (density && foggy) held.add(density.statement);

  // ---- The set-up ----
  /** Where something is in its vehicle's space, as Alice has it. */
  const placeOf = (s: ObjectState | undefined) => ({
    position: s?.position ?? IDENTITY.position,
    rotation: s?.rotation ?? IDENTITY.rotation,
  });
  /** What something rides on, or undefined for the scene and the ground. */
  const vehicleOf = (s: ObjectState | undefined): ObjectState | undefined =>
    s?.vehicle && s.vehicle !== groundName
      ? (state.get(s.vehicle) ?? markers.get(s.vehicle))
      : undefined;

  /**
   * What an object is painted. In Alice, white leaves a model as it was made, and Alice writes it
   * for objects nobody painted. The stage would whiten a model with plain colours, so only a
   * stand-in, which has none of its own, keeps it (S4's review of #1273).
   */
  const paintFor = (paint: string | null, model: SceneObjectSetup['model']) =>
    paint && !(typeof model === 'string' && /^(white|#ffffff)$/.test(paint)) ? { paint } : {};

  const turned = new Map<string, number>();
  for (const [name, { model }] of objects) {
    const turn = typeof model === 'string' ? (options.modelTurn?.(model) ?? 0) : 0;
    if (turn) turned.set(name, turn);
  }
  /**
   * Where something is in the scene. Alice gives its place in its vehicle's space, whatever it rides
   * on, and a set-up's transform is the scene's, for a rider too (the stage works out the rest).
   */
  const inScene = (s: ObjectState | undefined, scale: Vec3 = IDENTITY.scale): Transform => {
    let { position, rotation } = { ...IDENTITY, ...placeOf(s) };
    const met = new Set([s]);
    for (let on = vehicleOf(s); on && !met.has(on); on = vehicleOf(on)) {
      met.add(on);
      const under = placeOf(on);
      position = plus(turnedBy(under.rotation, position), under.position);
      rotation = times(under.rotation, rotation);
    }
    return { position, rotation: unit(rotation), scale };
  };
  /**
   * An object where Alice had it, though Backstage's model may face another way (a circus poster,
   * whose picture Alice has on its side), or have been moved to stand on the ground (an ice floe,
   * which Alice has mostly below its origin): that one is turned and moved back.
   */
  const standing = (name: string, scale: Vec3, model: SceneObjectSetup['model']): Transform => {
    const at = inScene(state.get(name), scale);
    const turn = turned.get(name);
    const rotation = turn ? times(at.rotation, aboutY(-turn)) : at.rotation;
    const shift = typeof model === 'string' ? options.modelShift?.(model) : null;
    if (!shift) return { ...at, rotation };
    const back = { x: -shift.x * scale.x, y: -shift.y * scale.y, z: -shift.z * scale.z };
    return { ...at, rotation, position: plus(turnedBy(rotation, back), at.position) };
  };

  /** Whether following what something rides on comes back to it. */
  const comesRound = (name: string): boolean => {
    const met = new Set<string>();
    for (let on = state.get(name)?.vehicle; on && !met.has(on); on = state.get(on)?.vehicle) {
      if (on === name) return true;
      met.add(on);
    }
    return false;
  };

  const joints = new Map<string, readonly string[]>();
  const objectSetups: SceneObjectSetup[] = [];
  const unsized = new Map<string, Vec3>();
  for (const [name, { field, model: found, flat, shape }] of objects) {
    const s = state.get(name);
    const size =
      s?.size ??
      (shape && typeof found !== 'string' ? shapeSize(shape, s?.radii ?? new Map()) : null);
    let scale: Vec3 = IDENTITY.scale;
    let model = found;
    const isText = field.storyClass === 'Text';
    const said = s?.text ?? '';
    const text = [...said].slice(0, TEXT_MODEL_LENGTH).join('');
    if (text !== said)
      gap({
        kind: 'setUp',
        what: `the words of ${words(name)}`,
        where,
        why: `3D text has at most ${TEXT_MODEL_LENGTH.toLocaleString('en-GB')} characters here, so the rest were left out.`,
      });
    const has = typeof found === 'string' ? options.modelJoints?.(found) : null;
    if (has) joints.set(name, has);
    // A stand-in has the joints its class has, which for a prop is none.
    else if (typeof found !== 'string') {
      const skeleton = skeletonOf(field.storyClass);
      joints.set(name, skeleton ? jointsOf(skeleton).map((j) => j.id) : []);
    }
    if (isText && typeof model !== 'string') {
      model = { ...model, size: clampSize(textSize(text, s?.size ?? null, s?.scale ?? null)) };
    } else if (s?.scale) {
      // A shape has its size before Alice scales it. Anything else goes by its own model's
      // size: Alice's, for Alice's models; ours, for one that takes a Sims 2 model's place; or the
      // usual stand-in's.
      const { x, y, z } = s.scale;
      if (size && typeof model !== 'string')
        model = { ...model, size: clampSize({ x: size.x * x, y: size.y * y, z: size.z * z }) };
      else if (typeof model !== 'string') scale = { x, y, z };
      else {
        // One scale, from the height, as for `setSize`.
        scale = { x: y, y, z: y };
        if (Math.max(x, y, z) > 1.01 * Math.min(x, y, z))
          gap({
            kind: 'setUp',
            what: `${words(name)}, stretched in Alice`,
            where,
            why: 'It was scaled differently each way. Here it keeps its shape, and goes by its height.',
          });
      }
    } else if (size) {
      const height = typeof model === 'string' ? (options.modelHeight?.(model) ?? null) : null;
      const k =
        typeof model !== 'string'
          ? 0
          : flat
            ? size.x / flat
            : // One scale, from the height (S4: `defaultSize` is the height only).
              height && height > 0
              ? size.y / height
              : 0;
      if (k > 0) {
        scale = { x: k, y: k, z: k };
      } else if (typeof model !== 'string') {
        // A stand-in carries Alice's size itself (`StandIn.size`, format 1.2.0), each side
        // clamped to what the format allows: Alice gives flat terrain a height of 0.
        model = { ...model, size: clampSize(size) };
      } else {
        unsized.set(name, size);
      }
    }
    // Alice's billboards have no thickness, whatever depth their size says.
    if (shape === 'Billboard' && typeof model !== 'string' && model.size)
      model = { ...model, size: { ...model.size, z: STAND_IN_SIZE_MIN } };
    // Behind, one is white in Alice until it's painted, and here it's as its front if this is left out.
    const back =
      s?.backPaint ?? (shape === 'Billboard' && s?.paint && s.paint !== 'white' ? 'white' : null);
    let vehicle =
      s?.vehicle && s.vehicle !== groundName && objects.has(s.vehicle) ? s.vehicle : null;
    // The stage refuses a scene where a ride comes round to its rider, as a damaged file's may.
    if (vehicle && comesRound(name)) {
      gap({
        kind: 'setUp',
        what: `${words(name)}, riding on ${words(vehicle)}`,
        where,
        why: 'They ride on each other, which can’t be, so this one doesn’t ride.',
      });
      state.get(name)!.vehicle = null;
      vehicle = null;
    }
    objectSetups.push({
      id: name as SceneObjectSetup['id'],
      model,
      class: field.storyClass,
      transform: standing(name, scale, model),
      // Its blocks go by the joints Alice's person had, and ours point another way (spec 25).
      ...(field.storyClass === 'Biped' && !objects.get(name)!.own
        ? { jointAxes: 'alice' as const }
        : {}),
      ...(s?.opacity !== null && s?.opacity !== undefined && s.opacity !== 1
        ? { opacity: s.opacity }
        : {}),
      ...paintFor(s?.paint ?? null, model),
      ...(back ? { backPaint: back } : {}),
      ...(isText ? { text } : {}),
      ...(vehicle ? { vehicle: vehicle as SceneObjectSetup['id'] } : {}),
    });
  }

  // A Backstage model whose size Backstage doesn't give can't be scaled, so its Alice size is
  // kept in `sizes`, and reported once.
  if (unsized.size > 0)
    gap({
      kind: 'setUp',
      what: unsized.size === 1 ? 'one object’s size' : `${unsized.size} objects’ sizes`,
      where,
      why: 'Backstage doesn’t give these models’ sizes yet, so they start at their usual size; their sizes in Alice are kept.',
    });

  // One nobody could see isn't there to look at, so the scene has none.
  const solid = groundOpacity as number | null;
  const groundSeen = solid !== 0;
  // A scene has one ground, so a room takes its place, unless nobody could see the room.
  const hasRoom = roomName !== null && room.opacity > 0;
  const outside = groundAppearance ? options.grounds?.[groundAppearance] : undefined;
  const ground = hasRoom ? ROOM : outside;
  // Said only where it isn't how solid that ground always is.
  const usual = ALICE_CLEAR_GROUNDS[groundAppearance ?? ''] ?? 1;
  const ownOpacity = solid !== null && Math.abs(solid - usual) > 0.005 ? solid : null;
  const ofRoom = (what: string, why: string) => gap({ kind: 'setUp', what, where, why });
  if (hasRoom && room.ownPaint)
    ofRoom(
      'the room’s own colours or patterns',
      'StoryStage’s Room has a wooden floor, pale yellow walls and a plain ceiling, so it has those instead.',
    );
  if (hasRoom && room.opacity < 1)
    ofRoom('the room’s opacity', 'StoryStage’s Room is always solid, so this one is too.');
  if (hasRoom && room.moved)
    ofRoom(
      'where the room is',
      'StoryStage’s Room is always in the middle of the scene, so this one is too. Check your people and things, and move any that are in the wrong place.',
    );
  if (hasRoom && groundAppearance !== undefined && groundSeen)
    ofRoom(
      'the ground outside the room',
      'A scene in StoryStage has a room or a ground, not both, so this one has the room.',
    );
  if (!hasRoom && groundAppearance !== undefined && !ground && groundSeen)
    gap({
      kind: 'setUp',
      what: groundAppearance
        ? `the ground, ${words(groundAppearance)}`
        : 'the ground’s own colour or picture',
      where,
      why: 'StoryStage doesn’t have a ground like it, so the scene has none. You can choose one in Backdrops.',
    });

  const setup: SceneSetup = {
    backdrop: {
      ...(ground && (hasRoom || groundSeen) ? { ground } : {}),
      // Alice draws a room from inside only, and its cameras often stand outside, looking in.
      ...(hasRoom ? { roomOpen: true } : {}),
      ...(!hasRoom && ground && groundSeen && ownOpacity !== null
        ? { groundOpacity: ownOpacity }
        : {}),
      ...(sky ? { sky } : {}),
      ...(lighting ? { lighting } : {}),
      ...(foggy && fog > 0 ? { fog } : {}),
    },
    objects: objectSetups,
    camera: { transform: inScene(cameraName ? state.get(cameraName) : undefined) },
    markers: [...markers].map(([id, s]) => ({ id, transform: inScene(s) })),
  };
  return {
    sceneName,
    sceneType,
    setup,
    fields,
    markerFields: markerNames,
    variableFields,
    asCode: asCode.filter((s) => !held.has(s)),
    asCodeGaps,
    turned: new Set(turned.keys()),
    joints,
    sizes: unsized,
    gaps,
    swaps,
    pictures: [...worn.values()].filter(({ object }) =>
      objectSetups.some((o) => o.id === object && typeof o.model !== 'string'),
    ),
    poses,
  };
}
