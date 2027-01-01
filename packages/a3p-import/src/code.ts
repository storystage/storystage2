/**
 * An Alice world's code as the StoryStage program (spec 19, sections 3, 5 and 6; decision 0069).
 *
 * The scene becomes a class extending `Scene`, with a field for the camera and each object, its
 * script method (`myFirstMethod`), the learner's other methods and its listeners. A class the
 * learner wrote in is kept. Calls go through the Story API's `alice` lists; a block StoryStage left
 * out, or doesn't know, leaves a note in its place saying what it was and why (0069, 2). Values,
 * details, events and the event's values come across by name. Everything that couldn't is in the
 * gaps, in plain words.
 */
import {
  childrenOf,
  mapChildren,
  mintId,
  SCHEMA_VERSION,
  walk,
  type NodeId,
} from '@storystage/ast';
import type {
  AstNode,
  Call,
  Expression,
  FieldDecl,
  ListenerDecl,
  MethodDecl,
  ParameterDecl,
  Program,
  Statement,
  TypeDecl,
  TypeRef,
} from '@storystage/ast';
import { jointFromAlice, skeletonOf, type Skeleton } from '@storystage/backstage';
import { filmKindFor, MARKER_TYPE } from '@storystage/production';
import {
  CLASS_MAP,
  COLOR_BYTES,
  DETAILS,
  DROPPED,
  DROPPED_VALUES,
  ENTRIES,
  ENUMS,
  EVENTS,
  detailsTaken,
  findEntry,
  holdsNoBlocks,
  isKindOf,
  takesMarker,
  typeOfClass,
  type ApiEntry,
  type EventDef,
} from '@storystage/story-api';
import { word } from '@storystage/story-api/editing';
import { colourNamed } from './colour-name.ts';
import { listProp, nodeProp, nodesOf, textProp, type AliceNode } from './decode.ts';
import { sceneStart } from './start.ts';
import { fitProgram, keepInside, type Inside } from './fit.ts';
import { words, type ImportGap } from './gaps.ts';
import { jointGetter, upperSnake } from './joints.ts';
import { isChance, NEW_ANSWER } from './loops.ts';
import { sharedListGaps } from './shared-lists.ts';
import { askedOfWholes } from './parts.ts';
import { waitsAdded } from './short-wait.ts';
import { aliceClassOf, isLearnerMade, lineage, type WorldSetUp } from './world.ts';

/** `SMovableTurnable.move`: Alice's member as the catalog's `alice` lists name it. */
const memberOf = (declaringClass: string, name: string) =>
  `${declaringClass.slice(declaringClass.lastIndexOf('.') + 1)}.${name}`;

const ENTRY_BY_ALICE = new Map<string, ApiEntry>();
for (const entry of ENTRIES)
  for (const member of entry.alice)
    if (!ENTRY_BY_ALICE.has(member)) ENTRY_BY_ALICE.set(member, entry);

/** The classes each of Alice's objects also is, from the nearest. */
const ALSO = ['SModel', 'SMovableTurnable', 'STurnable', 'SThing'];

/**
 * The entry for one of Alice's members, or for the same one of a class it also is. Alice 3.5 and
 * before had `say` and `think` on `SJointedModel`, and had them on `SModel` after that.
 */
const entryFor = (member: string): ApiEntry | undefined => {
  const [declaring = '', name = ''] = member.split('.');
  const from = /^S[A-Z]/.test(declaring) ? ALSO.slice(ALSO.indexOf(declaring) + 1) : [];
  return [declaring, ...from].map((c) => ENTRY_BY_ALICE.get(`${c}.${name}`)).find((e) => e);
};

const EVENT_BY_ALICE = new Map<string, EventDef>();
const GIVEN_BY_ALICE = new Map<string, string>();
for (const event of EVENTS) {
  for (const member of event.alice) EVENT_BY_ALICE.set(member, event);
  for (const value of event.gives)
    for (const member of value.alice ?? []) GIVEN_BY_ALICE.set(member, value.name);
}

/** Java's ways to ask whether two texts are the same. */
const SAME_WORDS: ReadonlySet<string> = new Set(['contentEquals', 'equals', 'equalsIgnoreCase']);

/** The direction an arrow key's event gives for each arrow (`runtime`'s `ARROWS`). */
const ARROWS: ReadonlyMap<string, string> = new Map([
  ['up', 'forward'],
  ['down', 'backward'],
  ['left', 'left'],
  ['right', 'right'],
]);

/** Why StoryStage left out each of Alice's members (`dropped.ts`), by `Class.member` or `Class.*`. */
const DROPPED_WHY = new Map<string, string>();
for (const group of DROPPED) for (const member of group.members) DROPPED_WHY.set(member, group.why);
const droppedWhy = (member: string) =>
  DROPPED_WHY.get(member) ?? DROPPED_WHY.get(`${member.split('.')[0]}.*`) ?? null;

/** `LEFT_OF` is `leftOf`, `BEE_LINE` is `beeLine`. */
const camel = (constant: string) =>
  constant.toLowerCase().replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** Alice's types that are references in StoryStage, written as text (Story API section 8). */
const REFERENCE_OF_ALICE: ReadonlyMap<string, string> = new Map([
  ['Paint', 'Paint'],
  ['AudioSource', 'Audio'],
]);

/** Methods of Alice's scene that are its plumbing, not the learner's (spec 19, 3.3). */
const SCENE_PLUMBING = new Set(['performGeneratedSetUp', 'handleActiveChanged']);

const ARITHMETIC: Readonly<
  Record<string, 'add' | 'subtract' | 'multiply' | 'divide' | 'remainder'>
> = {
  PLUS: 'add',
  MINUS: 'subtract',
  TIMES: 'multiply',
  REAL_DIVIDE: 'divide',
  REAL_REMAINDER: 'remainder',
  INTEGER_REMAINDER: 'remainder',
};
/** The longest value the import writes twice. A file can hold anything, so it can't double for ever. */
const MOST_REPEATED = 40;

/** Whether a value can be asked for twice in a row and be the same, without the viewer noticing. */
function canRepeat(value: Expression): boolean {
  let parts = 0;
  const same = (node: AstNode): boolean =>
    ++parts <= MOST_REPEATED &&
    !isChance(node) &&
    (node.kind !== 'functionCall' ||
      (node.callee.kind === 'story' && !NEW_ANSWER.test(node.callee.name))) &&
    childrenOf(node).every((c) => same(c.node));
  return same(value);
}

/** The same value again, each part with an id of its own. */
const copyOf = <T>(value: T, mint: () => NodeId): T => {
  if (Array.isArray(value)) return value.map((v) => copyOf(v, mint)) as T;
  if (typeof value !== 'object' || value === null) return value;
  const copy = Object.entries(value).map(([key, v]) => [key, copyOf(v, mint)]);
  return { ...Object.fromEntries(copy), ...('id' in value ? { id: mint() } : {}) } as T;
};

const COMPARE: Readonly<
  Record<string, 'equal' | 'notEqual' | 'less' | 'lessOrEqual' | 'greater' | 'greaterOrEqual'>
> = {
  EQUALS: 'equal',
  NOT_EQUALS: 'notEqual',
  LESS: 'less',
  LESS_EQUALS: 'lessOrEqual',
  GREATER: 'greater',
  GREATER_EQUALS: 'greaterOrEqual',
};

/**
 * The blocks that go by which way the object they're on faces, or by its sides: a model turned a
 * quarter has its width where Alice's has its depth.
 */
const BY_ITS_FRONT: ReadonlySet<string> = new Set([
  'move',
  'turn',
  'roll',
  'turnToFace',
  'pointAt',
  'orientTo',
  'moveAndOrientTo',
  'isFacing',
  ...['Width', 'Depth'].flatMap((side) => [`get${side}`, `set${side}`, `resize${side}`]),
]);

/** The blocks that go by which way the other object faces. `asSeenBy` does on any block. */
const BY_THE_OTHERS_FRONT: ReadonlySet<string> = new Set([
  'place',
  'orientTo',
  'moveAndOrientTo',
  ...['ToTheLeftOf', 'ToTheRightOf', 'InFrontOf', 'Behind'].flatMap((side) => [
    `is${side}`,
    `getDistance${side}`,
  ]),
]);

/** The blocks that end another way from Alice's when the other thing is a joint (spec 19, 5.2). */
const BY_A_JOINTS_OWN_AXES: ReadonlySet<string> = new Set(['place', 'orientTo', 'moveAndOrientTo']);

export interface BuiltProgram {
  readonly program: Program;
  /** The scene's class and its script method (`Scene.method`, `03-production-format.md`). */
  readonly sceneType: NodeId;
  readonly sceneMethod: NodeId;
  readonly gaps: readonly ImportGap[];
  /** Where each loop is that was given a short wait (`waitsAdded`). */
  readonly waits: readonly string[];
  /** Which of the set-up's calls (`WorldSetUp.asCode`) no block could hold, so they're notes. */
  readonly noted: ReadonlySet<AliceNode>;
}

/** The inputs that are sizes, or that a size is multiplied by. */
const SIZES: ReadonlySet<string> = new Set(['factor', 'width', 'height', 'depth']);

/** What one of `SIZES` is given where Alice's is 0: a centimetre, or a hundredth of the size. */
const SMALLEST_SIZE = 0.01;

/**
 * What asks or sets a simple shape's size in Alice, by the side here that says the same. A radius is
 * half the width, and setting one changes the depth as well.
 */
const SHAPE_SIZE: Readonly<Record<string, 'radius' | 'length'>> = {
  'SSphere.getRadius': 'radius',
  'SSphere.setRadius': 'radius',
  'SDisc.getRadius': 'radius',
  'SDisc.setRadius': 'radius',
  'SCylinder.getRadius': 'radius',
  'SCylinder.setRadius': 'radius',
  'SCylinder.getLength': 'length',
  'SCylinder.setLength': 'length',
  'SCone.getBaseRadius': 'radius',
  'SCone.setBaseRadius': 'radius',
  'SCone.getLength': 'length',
  'SCone.setLength': 'length',
};

/** The shortest time a timer is given, in seconds, where Alice's has none. */
const SHORTEST_TIMER = 0.1;

export interface BuildOptions {
  /**
   * The film's id for one of the world's own sounds, and Alice's name for it, by what the code
   * calls it (its name in an `.a3w`, its id in an `.a3p`) and the part played, in seconds; `stop`
   * is null for the end. Without it, a sound needs choosing again.
   */
  readonly sound?: (
    key: string,
    start: number,
    stop: number | null,
  ) => { readonly id: string; readonly name: string } | null;
}

/** The program for an Alice world whose scene and start `importSetUp` has read. */
export function buildProgram(
  aliceProgram: AliceNode,
  world: WorldSetUp,
  options: BuildOptions = {},
): BuiltProgram {
  const taken = new Set<string>();
  const mint = (): NodeId => {
    const id = mintId(taken);
    taken.add(id);
    return id;
  };
  const gaps: ImportGap[] = [];
  /** Our id for each Alice declaration: types, fields, methods, parameters, locals. */
  const ids = new Map<AliceNode, NodeId>();
  /** Event values a listener's handler gets, by the lambda's event parameter. */
  const eventParams = new Map<AliceNode, Map<string, NodeId>>();
  let where = world.sceneName;

  const gap = (g: Omit<ImportGap, 'where'>) => gaps.push({ ...g, where });

  /** Every variable that something reads: a loop's counter comes across only if it's one. */
  const readLocals = new Set<AliceNode | null>();
  for (const n of nodesOf(aliceProgram))
    if (n.type === 'LocalAccess') readLocals.add(nodeProp(n, 'local'));
  let counters = 0;

  // ---- Types ----
  const scene = world.sceneType;
  const kept = new Set<AliceNode>(world.fields.flatMap((f) => (f.keptClass ? [f.keptClass] : [])));
  // Other classes the learner wrote, anywhere in the world (spec 19, 3.5).
  for (const n of nodesOf(aliceProgram))
    if (
      n.type === 'NamedUserType' &&
      n !== aliceProgram &&
      n !== scene &&
      isLearnerMade(n) &&
      aliceClassOf(n) !== 'SScene'
    )
      kept.add(n);
  for (const t of kept) ids.set(t, mint());
  const sceneTypeId = mint();
  ids.set(scene, sceneTypeId);

  /** A Story API or program type for an Alice type, or null for one StoryStage hasn't got. */
  const knownType = (t: AliceNode | null): TypeRef | null => {
    if (!t) return { kind: 'story', name: 'Thing' };
    if (t.type === 'NamedUserType') {
      // The class, or the nearest one it extends, that came across.
      const known = lineage(t).find((c) => ids.has(c));
      if (known) return { kind: 'user', type: ids.get(known)! };
      const cls = aliceClassOf(t);
      const api = cls && CLASS_MAP[cls];
      return { kind: 'story', name: api ? typeOfClass(api) : 'Thing' };
    }
    // A list of one of the world's own classes, or a list of those.
    if (t.type === 'UserArrayType') {
      let of = knownType(nodeProp(t, 'leafType'));
      const count = t.props['dimensionCount'];
      for (let i = 0; of && i < (typeof count === 'number' ? count : 1); i++)
        of = { kind: 'array', of };
      return of;
    }
    const name = t.java?.kind === 'type' ? t.java.name : '';
    if (name.startsWith('[')) {
      const inner = name.replace(/^\[L?/, '').replace(/;$/, '');
      const of = knownType({
        type: 'JavaType',
        key: null,
        props: {},
        java: { kind: 'type', name: inner },
      });
      return of && { kind: 'array', of };
    }
    switch (name) {
      case 'java.lang.Double':
      case 'java.lang.Number':
      case 'java.lang.Float':
        return { kind: 'story', name: 'Number' };
      case 'java.lang.Integer':
        return { kind: 'story', name: 'WholeNumber' };
      case 'java.lang.Boolean':
        return { kind: 'story', name: 'Boolean' };
      case 'java.lang.String':
        return { kind: 'story', name: 'Text' };
    }
    const simple = name.slice(name.lastIndexOf('.') + 1).replace(/^.*\$/, '');
    // A class as a type: 3D text is TextModel, as Text is words (format 1.10.0).
    const cls = CLASS_MAP[simple];
    if (cls) return { kind: 'story', name: typeOfClass(cls) };
    const reference = REFERENCE_OF_ALICE.get(simple);
    if (reference) return { kind: 'story', name: reference };
    if (simple in ENUMS) return { kind: 'story', name: simple };
    return null;
  };

  /** The same, with any object for a type StoryStage hasn't got, or a list of them. */
  const typeOf = (t: AliceNode | null): TypeRef => {
    const thing: TypeRef = { kind: 'story', name: 'Thing' };
    const list = t?.java?.kind === 'type' && t.java.name.startsWith('[');
    return knownType(t) ?? (list ? { kind: 'array', of: thing } : thing);
  };

  // ---- Fields ----
  // The scene's: the camera, each object, then each marker (the ground is the backdrop).
  const objectIds = new Set(world.setup.objects.map((o) => o.id as string));
  const sceneFields: FieldDecl[] = [];
  /** What the viewer could be let move: what's drawn, so not the camera or a light (spec 23). */
  const drawn = new Set<NodeId>();
  for (const f of world.fields) {
    if (f.storyClass !== 'Camera' && !objectIds.has(f.name)) continue;
    const id = mint();
    ids.set(f.alice, id);
    if (isKindOf(f.storyClass, 'Model')) drawn.add(id);
    sceneFields.push({
      id,
      kind: 'field',
      name: f.name,
      type: f.keptClass
        ? { kind: 'user', type: ids.get(f.keptClass)! }
        : { kind: 'story', name: typeOfClass(f.storyClass) },
      initial: null,
    });
  }
  if (!sceneFields.some((f) => f.name === 'camera'))
    sceneFields.unshift({
      id: mint(),
      kind: 'field',
      name: 'camera',
      type: { kind: 'story', name: 'Camera' },
      initial: null,
    });

  /** What holds a marker: a marker's own field, or an input, variable or loop's item for one. */
  const holdsMarker = new Set<NodeId>();
  const isMarkerType = (t: TypeRef) => t.kind === 'story' && t.name === 'Marker';
  /** What can hold a joint: the locals and inputs typed as one. */
  const holdsJoint = new Set<NodeId>();
  const isJointType = (t: TypeRef) => t.kind === 'story' && t.name === 'Joint';
  for (const { id: name } of world.setup.markers) {
    const alice = world.markerFields.get(name);
    if (!alice) continue;
    const id = mint();
    ids.set(alice, id);
    holdsMarker.add(id);
    sceneFields.push({ id, kind: 'field', name, type: MARKER_TYPE, initial: null });
  }
  // The scene's own variables have their ids now, as one can start from another, and get what they
  // start with below, once there's a way to read it.
  for (const f of world.variableFields) {
    const id = mint();
    ids.set(f, id);
    if (isJointType(typeOf(nodeProp(f, 'valueType')))) holdsJoint.add(id);
  }
  // So have the variables of the learner's classes, as the scene can use them.
  const variablesOf = (t: AliceNode) =>
    listProp(t, 'fields').filter((f) => textProp(f, 'managementLevel') === 'NONE');
  for (const t of kept) for (const f of variablesOf(t)) ids.set(f, mint());
  const isMarker = (e: Expression | null): boolean =>
    (e?.kind === 'fieldRef' && holdsMarker.has(e.field)) ||
    (e?.kind === 'variableRef' && holdsMarker.has(e.variable));

  // Methods get their ids first: a call may come before the method it calls.
  const start = sceneStart(aliceProgram, scene, world.asCode.length > 0);
  const learnerMethods = (t: AliceNode, isScene: boolean) =>
    listProp(t, 'methods').filter((m) =>
      isScene
        ? !SCENE_PLUMBING.has(textProp(m, 'name') ?? '') &&
          ![start.listeners, start.custom, start.script, start.unused].includes(m) &&
          textProp(m, 'managementLevel') === 'NONE'
        : textProp(m, 'managementLevel') === 'NONE',
    );
  const methodsOf = new Map<AliceNode, AliceNode[]>();
  for (const t of [scene, ...kept]) {
    const ms = learnerMethods(t, t === scene).filter(
      (m) => !/^set\w+Resource$/.test(textProp(m, 'name') ?? ''),
    );
    methodsOf.set(t, ms);
    for (const m of ms) ids.set(m, mint());
  }
  const sceneMethodNode = start.script;
  const methodNames = new Set((methodsOf.get(scene) ?? []).map((m) => textProp(m, 'name')));
  let scriptName = sceneMethodNode
    ? (textProp(sceneMethodNode, 'name') ?? 'script')
    : 'myFirstMethod';
  // Alice's `myFirstMethod` is there too, as one of the learner's, when the event does more than run it.
  for (let i = 1; methodNames.has(scriptName); i++)
    scriptName = `whenTheSceneStarts${i > 1 ? i : ''}`;
  const sceneMethodId = mint();
  if (sceneMethodNode) ids.set(sceneMethodNode, sceneMethodId);

  // Parameters too, before any body: a call passes its values by the parameters' ids.
  const paramsOf = new Map<AliceNode, ParameterDecl[]>();
  const makeParams = (m: AliceNode): ParameterDecl[] =>
    listProp(m, 'requiredParameters').map((p) => {
      const id = mint();
      ids.set(p, id);
      const name = textProp(p, 'name') ?? 'value';
      const aliceType = nodeProp(p, 'valueType');
      if (!knownType(aliceType)) {
        const java = aliceType?.java?.kind === 'type' ? aliceType.java.name : '';
        gap({
          kind: 'value',
          what: `input ${words(name)}, a kind of ${words(java.replace(/;$/, '').replace(/^.*[.$]/, ''))}`,
          why: 'StoryStage has no type like it, so the input takes an object instead.',
        });
      }
      const type = typeOf(aliceType);
      if (isMarkerType(type)) holdsMarker.add(id);
      if (isJointType(type)) holdsJoint.add(id);
      return { id, kind: 'parameter', name, type, default: null };
    });
  for (const [t, ms] of methodsOf)
    for (const m of ms) {
      const owner = t === scene ? world.sceneName : (textProp(t, 'name') ?? 'a class');
      where = `${owner}.${textProp(m, 'name') ?? 'method'}`;
      paramsOf.set(m, makeParams(m));
    }
  where = `${world.sceneName}.${scriptName}`;
  if (sceneMethodNode) paramsOf.set(sceneMethodNode, makeParams(sceneMethodNode));

  // ---- Expressions ----
  const describe = (e: AliceNode | null): string => {
    if (!e) return 'something';
    if (e.type === 'ThisExpression') return 'this';
    if (e.type === 'FieldAccess') {
      const f = nodeProp(e, 'field');
      return f?.java?.kind === 'field'
        ? words(f.java.name)
        : words(textProp(f ?? e, 'name') ?? 'something');
    }
    if (e.type === 'ParameterAccess' || e.type === 'LocalAccess')
      return words(
        textProp(nodeProp(e, e.type === 'ParameterAccess' ? 'parameter' : 'local') ?? e, 'name') ??
          'something',
      );
    if (e.type === 'MethodInvocation') {
      // A joint: "the sled's handle".
      const m = nodeProp(e, 'method');
      const owner = describe(nodeProp(e, 'expression'));
      const whose = owner === 'this' ? 'its' : `${owner}’s`;
      const name = m?.java?.kind === 'method' ? m.java.name : (textProp(m ?? e, 'name') ?? '');
      // `getJoint(LEFT_ELBOW)`: "the cat's left elbow".
      const asked = nodeProp(listProp(e, 'requiredArguments')[0] ?? e, 'expression');
      const joint = name === 'getJoint' && asked ? nodeProp(asked, 'field')?.java : undefined;
      if (joint?.kind === 'field') return `${whose} ${words(joint.name.toLowerCase())}`;
      return `${whose} ${words(name.replace(/^get/, ''))}`;
    }
    return 'something';
  };

  /** The joint map's skeleton for whatever an expression is, for Alice's joint names. */
  const skeletonFor = (e: AliceNode | null): Skeleton => {
    const field = e?.type === 'FieldAccess' ? nodeProp(e, 'field') : null;
    const cls = world.fields.find((f) => f.alice === field)?.storyClass;
    return (cls && skeletonOf(cls)) ?? 'biped';
  };

  /** The learner's class whose code is being read, for what `this` is in it. */
  let inClass: AliceNode | null = null;
  /** The parts of a model that Backstage's hasn't got, by Alice's call for each. */
  const noPart = new Map<AliceNode, string>();
  /** Whether no object that `e` can be has this joint, where Backstage says which each has. */
  const partMissing = (e: AliceNode | null, joint: string): boolean => {
    const on =
      e?.type === 'ThisExpression' && inClass
        ? world.fields.filter((f) => f.keptClass && lineage(f.keptClass).includes(inClass!))
        : world.fields.filter((f) => e?.type === 'FieldAccess' && f.alice === nodeProp(e, 'field'));
    return on.length > 0 && on.every((f) => world.joints.get(f.name)?.includes(joint) === false);
  };
  /**
   * `getJoint` with a joint from the joint map, on `target` (spec 19, 5.2), for Alice's call `e`.
   * Null where the model hasn't got it, as the film would stop at the block.
   */
  const jointCall = (
    e: AliceNode,
    target: Expression,
    alice: string,
    skeleton: Skeleton,
  ): Expression | null => {
    const value = jointFromAlice(skeleton, alice);
    if (partMissing(nodeProp(e, 'expression'), value)) {
      noPart.set(
        e,
        isStandIn(nodeProp(e, 'expression'))
          ? 'A stand-in hasn’t got'
          : 'Backstage’s model hasn’t got',
      );
      return null;
    }
    return {
      id: mint(),
      kind: 'functionCall',
      target,
      callee: { kind: 'story', name: 'getJoint' },
      args: { joint: { id: mint(), kind: 'enum', type: 'JointId', value } },
      details: {},
    };
  };

  const isJoint = (e: Expression) =>
    e.kind === 'functionCall' && e.callee.kind === 'story' && e.callee.name === 'getJoint';

  /** A joint, or something that holds one. */
  const isAJoint = (e: Expression | undefined): boolean =>
    e !== undefined && (isJoint(e) || (e.kind === 'variableRef' && holdsJoint.has(e.variable)));

  /** `getJointChain` with a whole tail or neck, on `target`. */
  const chainCall = (target: Expression, chain: string): Expression => ({
    id: mint(),
    kind: 'functionCall',
    target,
    callee: { kind: 'story', name: 'getJointChain' },
    args: { chain: { id: mint(), kind: 'enum', type: 'JointChain', value: chain } },
    details: {},
  });

  /** A joint named in text, as Alice names those of a model the learner brought into it. */
  const jointNamed = (e: AliceNode | null): string | null => {
    if (e?.type === 'StringLiteral') return textProp(e, 'value');
    // The Alice Player's file puts "u_" before the name.
    if (e?.type === 'StringConcatenation') return jointNamed(nodeProp(e, 'rightOperand'));
    return null;
  };

  /** A colour Alice made from numbers, as the nearest of the Story API's colours. */
  const nearestColor = (e: AliceNode): Expression | null => {
    const constructor = nodeProp(e, 'constructor');
    if (
      constructor?.java?.kind !== 'constructor' ||
      !constructor.java.declaringClass.endsWith('.Color')
    )
      return null;
    const rgb = listProp(e, 'requiredArguments').map(
      (a) => nodeProp(a, 'expression')?.props['value'],
    );
    if (rgb.length < 3 || rgb.slice(0, 3).some((x) => typeof x !== 'number')) return null;
    const bytes = (rgb.slice(0, 3) as number[]).map((x) =>
      Math.round(Math.min(1, Math.max(0, x)) * 255),
    ) as [number, number, number];
    const best = colourNamed(bytes);
    if (COLOR_BYTES[best].some((v, i) => v !== bytes[i]))
      gap({
        kind: 'value',
        what: `a colour Alice mixed (${bytes.join(', ')})`,
        // The colour's name as learners see it in the blocks (en-GB: "dark grey").
        why: `StoryStage names its colours, so the nearest, ${word(`value.Color.${best}`)}, takes its place.`,
      });
    return { id: mint(), kind: 'enum', type: 'Color', value: best };
  };

  /** Alice's white, which leaves a model as it was made. */
  const isWhite = (e: AliceNode | null): boolean => {
    if (e?.type === 'FieldAccess') {
      const field = nodeProp(e, 'field')?.java;
      return (
        field?.kind === 'field' && field.declaringClass.endsWith('.Color') && field.name === 'WHITE'
      );
    }
    if (e?.type !== 'InstanceCreation') return false;
    const made = nodeProp(e, 'constructor')?.java;
    if (made?.kind !== 'constructor' || !made.declaringClass.endsWith('.Color')) return false;
    const rgb = listProp(e, 'requiredArguments').slice(0, 3);
    return rgb.length === 3 && rgb.every((a) => nodeProp(a, 'expression')?.props['value'] === 1);
  };
  const originalColours = (): Expression => ({
    id: mint(),
    kind: 'enum',
    type: 'ModelPaint',
    value: 'original',
  });
  /** Whether an expression is one of the scene's stand-ins, which has no colours of its own. */
  const isStandIn = (e: AliceNode | null): boolean => {
    const field = e?.type === 'FieldAccess' ? nodeProp(e, 'field') : null;
    const name = world.fields.find((f) => f.alice === field)?.name;
    const object = world.setup.objects.find((o) => o.id === name);
    return object !== undefined && typeof object.model !== 'string';
  };

  /** An Alice enum or colour constant as a Story API value, or null with a gap. */
  const constant = (declaringClass: string, name: string): Expression | null => {
    const type = declaringClass.slice(declaringClass.lastIndexOf('.') + 1).replace(/^.*\$/, '');
    const values = (ENUMS as Readonly<Record<string, readonly string[]>>)[type];
    const value = camel(name);
    if (values?.includes(value)) return { id: mint(), kind: 'enum', type, value };
    const dropped = DROPPED_VALUES[type];
    gap({
      kind: 'value',
      what: `${words(type)} ${words(name)}`,
      why:
        dropped === 'rest' || dropped?.includes(name)
          ? 'StoryStage leaves this value out, so the block has its usual value instead.'
          : 'StoryStage doesn’t know this value, so the block has its usual value instead.',
    });
    return null;
  };

  /**
   * `new AudioSource("bark", 1.0, 0.5, 2.0)`: a sound, its volume, and the part to play. An `.a3p`
   * has the sound's id in the file's list of them, in place of its name.
   */
  const soundOf = (e: AliceNode) => {
    const args = listProp(e, 'requiredArguments').map((a) => nodeProp(a, 'expression'));
    const given = args[0];
    const key =
      given?.type === 'StringLiteral'
        ? textProp(given, 'value')
        : given?.type === 'ResourceExpression'
          ? textProp(given, 'resource')
          : null;
    if (key === null) return null;
    const number = (i: number) => {
      const v = args[i]?.props['value'];
      return typeof v === 'number' ? v : null;
    };
    const found = options.sound?.(key, number(2) ?? 0, number(3));
    if (!found) return null;
    const value: Expression = { id: mint(), kind: 'text', value: found.id };
    const volume = Math.round(Math.max(0, number(1) ?? 1) * 100) / 100;
    return { value, volume, what: `the volume of the sound ${found.name}` };
  };
  /** A sound anywhere but in the block that plays it, such as in an input: its volume can't come. */
  const soundValue = (e: AliceNode): Expression | null => {
    const sound = soundOf(e);
    if (sound && sound.volume !== 1)
      gap({
        kind: 'value',
        what: sound.what,
        why: 'In StoryStage the block that plays a sound says how loud it is, so set it there.',
      });
    return sound?.value ?? null;
  };
  const isSound = (e: AliceNode | null) => {
    const made = e?.type === 'InstanceCreation' ? nodeProp(e, 'constructor')?.java : null;
    return made?.kind === 'constructor' && made.declaringClass.endsWith('.AudioSource');
  };

  /**
   * `event.isKey(W)`: whether the key the event gives is W (spec 19, section 6). The arrow and
   * number events give a direction and a number instead of their key, so it's one of those.
   */
  const isKey = (given: ReadonlyMap<string, NodeId>, asked: AliceNode | null) => {
    const wanted = expression(asked);
    if (wanted?.kind !== 'enum' || wanted.type !== 'Key') return null;
    const is = (name: string, right: Expression): Expression | null => {
      const variable = given.get(name);
      if (!variable) return null;
      const left: Expression = { id: mint(), kind: 'variableRef', variable };
      return { id: mint(), kind: 'compare', op: 'equal', left, right };
    };
    const digit = /^digit(\d)$/.exec(wanted.value);
    const arrow = ARROWS.get(wanted.value);
    if (given.has('number') && digit)
      return is('number', { id: mint(), kind: 'wholeNumber', value: Number(digit[1]) });
    if (given.has('moveDirection') && arrow)
      return is('moveDirection', { id: mint(), kind: 'enum', type: 'MoveDirection', value: arrow });
    return is('key', wanted);
  };

  /**
   * Alice's division of two whole numbers, which leaves out what's over: 7 / 2 is 3. StoryStage's
   * keeps it, so it's taken off first: (7 - remainder of 7 / 2) / 2. Each side is worked out
   * twice, so one that could change in between, or a long one, keeps its fraction, reported.
   */
  const wholeDivision = (left: Expression, right: Expression): Expression => {
    const sum = (op: 'divide' | 'remainder' | 'subtract', a: Expression, b: Expression) =>
      ({ id: mint(), kind: 'arithmetic', op, left: a, right: b }) as const;
    if (!canRepeat(left) || !canRepeat(right)) {
      gap({
        kind: 'value',
        what: 'a division of whole numbers',
        why: 'Alice leaves out what’s over, so 7 divided by 2 is 3. StoryStage’s answer is 3.5.',
      });
      return sum('divide', left, right);
    }
    const over = sum('remainder', copyOf(left, mint), copyOf(right, mint));
    return sum('divide', sum('subtract', left, over), right);
  };

  /**
   * Alice's random numbers, which are on no object, as StoryStage's aren't (spec 22, section 7.3).
   * Both ends of a whole one are included (spec 19, 5.3). A random true or false is 1 out of 0 and 1.
   */
  const randomNumber = (name: string, given: readonly AliceNode[]): Expression | null => {
    const lost = (why: string) => {
      gap({ kind: 'value', what: 'a random number', why });
      return null;
    };
    const known =
      /^next(Boolean|DoubleInRange|Integer(From0ToNExclusive|FromAToBExclusive|FromAToBInclusive))$/;
    if (!known.test(name)) return lost('StoryStage has no random number like it.');
    const whole = (value: number): Expression => ({ id: mint(), kind: 'wholeNumber', value });
    const between = (from: Expression, to: Expression): Expression => ({
      id: mint(),
      kind: 'randomNumber',
      gives: name === 'nextDoubleInRange' ? 'Number' : 'WholeNumber',
      from,
      to,
    });
    if (name === 'nextBoolean')
      return {
        id: mint(),
        kind: 'compare',
        op: 'equal',
        left: between(whole(0), whole(1)),
        right: whole(1),
      };
    const ends = given.map((a) => expression(nodeProp(a, 'expression')));
    const last = ends[ends.length - 1];
    const first = ends.length > 1 ? ends[0] : whole(0);
    if (!first || !last) return null;
    if (!name.endsWith('Exclusive')) return between(first, last);
    // Alice leaves the last one out; here it's in, so it stops one sooner.
    return between(
      first,
      last.kind === 'wholeNumber'
        ? { ...last, value: last.value - 1 }
        : { id: mint(), kind: 'arithmetic', op: 'subtract', left: last, right: whole(1) },
    );
  };

  const expression = (e: AliceNode | null): Expression | null => {
    if (!e) return null;
    const p = e.props;
    switch (e.type) {
      case 'DoubleLiteral':
        return typeof p['value'] === 'number'
          ? { id: mint(), kind: 'number', value: p['value'] }
          : null;
      case 'IntegerLiteral':
        return typeof p['value'] === 'number'
          ? { id: mint(), kind: 'wholeNumber', value: p['value'] }
          : null;
      case 'StringLiteral':
        return {
          id: mint(),
          kind: 'text',
          value: typeof p['value'] === 'string' ? p['value'] : '',
        };
      case 'BooleanLiteral':
        return { id: mint(), kind: 'boolean', value: p['value'] === true };
      case 'NullLiteral':
        return { id: mint(), kind: 'none' };
      case 'ThisExpression':
        return { id: mint(), kind: 'this' };
      case 'FieldAccess': {
        const field = nodeProp(e, 'field');
        if (field?.java?.kind === 'field')
          return constant(field.java.declaringClass, field.java.name);
        const id = field ? ids.get(field) : undefined;
        const target = expression(nodeProp(e, 'expression'));
        return id && target ? { id: mint(), kind: 'fieldRef', target, field: id } : null;
      }
      case 'ParameterAccess':
      case 'LocalAccess': {
        const id = ids.get(nodeProp(e, e.type === 'ParameterAccess' ? 'parameter' : 'local') ?? e);
        return id ? { id: mint(), kind: 'variableRef', variable: id } : null;
      }
      case 'MethodInvocation': {
        // An event's value: `event.getModelAtMouseLocation()` is the handler's `model`.
        const target = nodeProp(e, 'expression');
        const method = nodeProp(e, 'method');
        const own = ownVariable(e);
        if (own) return own;
        const param = target?.type === 'ParameterAccess' ? nodeProp(target, 'parameter') : null;
        if (param && method?.java?.kind === 'method' && eventParams.has(param)) {
          if (method.java.name === 'isKey')
            return isKey(
              eventParams.get(param)!,
              nodeProp(listProp(e, 'requiredArguments')[0] ?? e, 'expression'),
            );
          const given = GIVEN_BY_ALICE.get(memberOf(method.java.declaringClass, method.java.name));
          const id = given ? eventParams.get(param)!.get(given) : undefined;
          return id ? { id: mint(), kind: 'variableRef', variable: id } : null;
        }
        if (
          method?.java?.kind === 'method' &&
          /\.RandomUtilities$/.test(method.java.declaringClass)
        )
          return randomNumber(method.java.name, listProp(e, 'requiredArguments'));
        if (method?.java?.kind === 'method' && SAME_WORDS.has(method.java.name)) {
          const left = expression(target);
          const right = expression(
            nodeProp(listProp(e, 'requiredArguments')[0] ?? e, 'expression'),
          );
          if (!left || !right) return null;
          const op = method.java.name === 'equalsIgnoreCase' ? 'sameWord' : 'equal';
          return { id: mint(), kind: 'compare', op, left, right };
        }
        // Joints (spec 19, 5.2): `getJoint(LEFT_ELBOW)`, `getJointArray(TAIL)`, and Alice's
        // generated getters such as `getHandle`, all through the joint map.
        const on = expression(target);
        if (on && method?.java?.kind === 'method' && /^getJoint(Array)?$/.test(method.java.name)) {
          const argument = nodeProp(listProp(e, 'requiredArguments')[0] ?? e, 'expression');
          const id =
            argument?.type === 'FieldAccess' ? nodeProp(argument, 'field')?.java : undefined;
          if (id?.kind === 'field' && method.java.name === 'getJoint')
            return jointCall(e, on, id.name, skeletonFor(target));
          const chain = id?.kind === 'field' ? /TAIL|NECK/.exec(id.name)?.[0] : undefined;
          if (chain) return chainCall(on, chain.toLowerCase());
          const named = method.java.name === 'getJoint' ? jointNamed(argument) : null;
          if (named) return jointCall(e, on, named, skeletonFor(target));
        }
        // Alice's own: `getRightShoulder` is a method of its `SBiped`.
        if (on && method?.java?.kind === 'method') {
          const { declaringClass, name } = method.java;
          const joint = jointGetter(declaringClass.replace(/^.*\./, ''), name);
          if (joint?.kind === 'joint') return jointCall(e, on, joint.alice, joint.skeleton);
          if (joint) return chainCall(on, joint.chain);
        }
        if (on && method?.type === 'UserMethod' && !ids.has(method)) {
          const name = textProp(method, 'name') ?? '';
          const returns = nodeProp(method, 'returnType')?.java;
          if (
            /^get[A-Z]/.test(name) &&
            returns?.kind === 'type' &&
            returns.name.endsWith('.SJoint')
          )
            return jointCall(e, on, upperSnake(name.slice(3)), skeletonFor(target));
        }
        const size = on && shapeSize(e, on);
        if (size) return size;
        const call = invocation(e, true);
        return call && !('note' in call) ? { ...call, kind: 'functionCall' } : null;
      }
      case 'ArithmeticInfixExpression':
      case 'RelationalInfixExpression':
      case 'ConditionalInfixExpression': {
        const op = typeof p['operator'] === 'string' ? p['operator'] : '';
        let left = expression(nodeProp(e, 'leftOperand'));
        let right = expression(nodeProp(e, 'rightOperand'));
        if (!left || !right) return null;
        // "Is its paint white?" asks whether it's as it was made, as white is there.
        const asksPaint = (x: Expression, alice: AliceNode | null) =>
          x.kind === 'functionCall' &&
          x.callee.kind === 'story' &&
          x.callee.name === 'getPaint' &&
          !isStandIn(alice && nodeProp(alice, 'expression'));
        const [a, b] = [nodeProp(e, 'leftOperand'), nodeProp(e, 'rightOperand')];
        if (asksPaint(left, a) && isWhite(b)) right = originalColours();
        else if (asksPaint(right, b) && isWhite(a)) left = originalColours();
        if (op === 'INTEGER_DIVIDE') return wholeDivision(left, right);
        if (e.type === 'ArithmeticInfixExpression' && ARITHMETIC[op])
          return { id: mint(), kind: 'arithmetic', op: ARITHMETIC[op], left, right };
        if (e.type === 'RelationalInfixExpression' && COMPARE[op])
          return { id: mint(), kind: 'compare', op: COMPARE[op], left, right };
        if (e.type === 'ConditionalInfixExpression' && (op === 'AND' || op === 'OR'))
          return { id: mint(), kind: 'logic', op: op === 'AND' ? 'and' : 'or', left, right };
        return null;
      }
      case 'LogicalComplement': {
        const value = expression(nodeProp(e, 'operand'));
        return value ? { id: mint(), kind: 'not', value } : null;
      }
      case 'StringConcatenation': {
        const left = expression(nodeProp(e, 'leftOperand'));
        const right = expression(nodeProp(e, 'rightOperand'));
        return left && right ? { id: mint(), kind: 'join', left, right } : null;
      }
      case 'ArrayInstanceCreation': {
        const type = typeOf(nodeProp(e, 'arrayType'));
        const of = type.kind === 'array' ? type.of : type;
        const given = listProp(e, 'expressions');
        const items = given.map(expression).filter((x) => x !== null);
        if (items.length < given.length) return null;
        // A list of things goes on without its markers, as anything can be done with each of them.
        const markers = isMarkerType(of) ? [] : given.filter((_, i) => isMarker(items[i]!));
        if (markers.length > 0)
          gap({
            kind: 'value',
            what: `${markers.map(describe).join(', ')}, in a list`,
            why: 'In StoryStage a marker is only a place to go to or face, so it can’t be in a list of things. It’s left out, and the rest of the list is kept.',
          });
        const kept = markers.length > 0 ? items.filter((x) => !isMarker(x)) : items;
        return { id: mint(), kind: 'arrayOf', of, items: kept };
      }
      case 'ArrayAccess': {
        const array = expression(nodeProp(e, 'array'));
        const index = expression(nodeProp(e, 'index'));
        return array && index ? { id: mint(), kind: 'arrayItem', array, index } : null;
      }
      case 'InstanceCreation': {
        // Alice's `new Double(3)`, a whole number where any number goes, is the number.
        const made = nodeProp(e, 'constructor')?.java;
        if (made?.kind === 'constructor' && made.declaringClass === 'java.lang.Double')
          return expression(nodeProp(listProp(e, 'requiredArguments')[0] ?? e, 'expression'));
        if (isSound(e)) return soundValue(e);
        // The only other value made with `new` that the Story API takes as a value: a colour.
        return nearestColor(e);
      }
      case 'ArrayLength': {
        const array = expression(nodeProp(e, 'array'));
        return array ? { id: mint(), kind: 'arrayLength', array } : null;
      }
      default:
        return null;
    }
  };

  /**
   * Alice makes hidden methods for each variable of the world's own: `getScore()`, `setScore(3)`,
   * and for a list `getScores(0)`. This is the variable, or the list's item, one of them is for.
   */
  const ownVariable = (e: AliceNode): Expression | null => {
    const method = nodeProp(e, 'method');
    if (!method?.owner || !/^(ArrayItem)?[GS]etter$/.test(method.type)) return null;
    const field = ids.get(method.owner);
    const target = expression(nodeProp(e, 'expression'));
    if (!field || !target) return null;
    const variable: Expression = { id: mint(), kind: 'fieldRef', target, field };
    if (!method.type.startsWith('ArrayItem')) return variable;
    const index = expression(nodeProp(listProp(e, 'requiredArguments')[0] ?? e, 'expression'));
    return index && { id: mint(), kind: 'arrayItem', array: variable, index };
  };

  // A score, a flag or a list of the scene's own is a scene variable (spec 22, section 2). What
  // uses one that couldn't come across is reported where it's used, as it has no id by then.
  where = world.sceneName;
  const sceneVariables = world.variableFields.flatMap((f): FieldDecl[] => {
    const name = textProp(f, 'name') ?? 'variable';
    const type = knownType(nodeProp(f, 'valueType'));
    const initial = type && expression(nodeProp(f, 'initializer'));
    if (initial && initial.kind !== 'none')
      return [{ id: ids.get(f)!, kind: 'field', name, type, initial }];
    ids.delete(f);
    gap({
      kind: 'value',
      what: `the variable ${words(name)}`,
      why: type
        ? 'StoryStage can’t read what it starts as, so it was left out.'
        : 'StoryStage has nothing that can hold what it holds, so it was left out.',
    });
    return [];
  });
  sceneFields.push(...sceneVariables);

  /** The name of the scene's field an expression is, or null. */
  const sceneFieldNamed = (e: AliceNode | null): string | null => {
    const field = e?.type === 'FieldAccess' ? nodeProp(e, 'field') : null;
    return world.fields.find((f) => f.alice === field)?.name ?? null;
  };
  /** Why a value was left out: it was a marker, where StoryStage takes none (spec 02, 2a). */
  const noMarkerWhy = (given: AliceNode | null, instead: string) =>
    `It was the marker ${describe(given)}. In StoryStage a marker is only a place to go to or face, so ${instead}`;
  /** Turned objects already reported. */
  const told = new Set<string>();
  /** Reports, once, an object a block goes by the front of, if its model faces another way. */
  const goesByFrontOf = (e: AliceNode | null) => {
    const name = sceneFieldNamed(e);
    if (!name || !world.turned.has(name) || told.has(name)) return;
    told.add(name);
    gap({
      kind: 'block',
      what: `${words(name)}, in a block that goes by its front or its sides`,
      why: 'Backstage’s model of it faces another way from Alice’s, so a block that goes by which way it faces, on it or on something else, can do something different. Play the scene and check.',
    });
  };

  /**
   * Whether what's being mapped sets the scene up. Alice runs all of that at once, before anybody sees
   * the scene, whatever time a block asks for (`SceneImp.changeActiveStatus`).
   */
  let settingUp = false;
  const atOnce = (details: Record<string, Expression>, taken: readonly string[]) =>
    settingUp && taken.includes('duration')
      ? { ...details, duration: { id: mint(), kind: 'number', value: 0 } as const }
      : details;

  /** One of a call's keyed arguments: the detail's name, and the call that makes it. */
  const detailOf = (k: AliceNode): { name: string; factory: AliceNode } => {
    const factory = nodeProp(k, 'expression') ?? k;
    const java = nodeProp(factory, 'method')?.java;
    return { name: java?.kind === 'method' ? java.name : '', factory };
  };
  /** A block's or an event's details, by name. Each is a call in Alice: `Move.duration(2)`. */
  const detailsOf = (
    keyed: readonly AliceNode[],
    taken: readonly string[],
    what: string,
    taker: string,
  ): Record<string, Expression> => {
    const details: Record<string, Expression> = {};
    for (const k of keyed) {
      const { name: detail, factory } = detailOf(k);
      const given = nodeProp(listProp(factory, 'requiredArguments')[0] ?? factory, 'expression');
      if (detail === 'asSeenBy') goesByFrontOf(given);
      if (detail === 'setOfVisuals' && taken.includes(detail)) {
        const objects = objectsOf(factory, what);
        if (objects) details[detail] = objects;
        continue;
      }
      const value = expression(given);
      if (taken.includes(detail) && detail in DETAILS && value) details[detail] = value;
      else
        gap({
          kind: 'value',
          what: `${what}, ${words(detail || 'a detail')}`,
          why: `${taker} doesn’t take this detail, so it was left out.`,
        });
    }
    return details;
  };
  /**
   * The objects a click is for: a list, or one by one as Java's `Visual...` takes them. Those that
   * can't come across are named in the report, and the click is still for the rest. An empty list
   * means anything, in Alice as here.
   */
  const objectsOf = (factory: AliceNode, what: string): Expression | null => {
    const { items, missing } = visualsOf(factory);
    if (missing.length > 0)
      gap({
        kind: 'event',
        what: `${what}, for a click on ${missing.join(', ')}`,
        why:
          items.length > 0
            ? 'This couldn’t come across, so the event is for its other objects only.'
            : 'This couldn’t come across, so the event answers to a click on anything. Choose its objects again.',
      });
    if (items.length === 0) return null;
    return { id: mint(), kind: 'arrayOf', of: { kind: 'story', name: 'Thing' }, items };
  };
  /** A list of objects as Alice gives an event one, and what in it can't come across, by name. */
  const visualsOf = (factory: AliceNode) => {
    const [argument] = listProp(factory, 'requiredArguments');
    const list = argument ? nodeProp(argument, 'expression') : null;
    const written = list?.type === 'ArrayInstanceCreation';
    const each = written
      ? listProp(list, 'expressions')
      : argument
        ? [list]
        : listProp(factory, 'variableArguments').map((a) => nodeProp(a, 'expression'));
    const items: Expression[] = [];
    const missing: string[] = [];
    for (const e of each) {
      // A list kept in a variable can't be taken apart here.
      const item = argument && !written ? null : expression(e);
      if (item && !isMarker(item)) items.push(item);
      else missing.push(describe(e));
    }
    return { items, missing, inVariable: argument !== undefined && !written };
  };
  /**
   * What the viewer could drag, for "let the viewer move" (spec 23, section 7). Alice lets them
   * move everything when no objects are listed; here the event always names them. What can't be
   * moved here is left out and named in the report, and a list in a variable is left to choose.
   */
  const movedByViewer = (keyed: readonly AliceNode[]): Record<string, Expression> | null => {
    const what = 'letting the viewer move things';
    const list = (items: Expression[]): Record<string, Expression> => ({
      objects: { id: mint(), kind: 'arrayOf', of: { kind: 'story', name: 'Model' }, items },
    });
    const everything = () =>
      [...drawn].map((field): Expression => ({
        id: mint(),
        kind: 'fieldRef',
        target: { id: mint(), kind: 'this' },
        field,
      }));
    let items: Expression[] = [];
    let missing: string[] = [];
    const isVisuals = (k: AliceNode) => {
      const java = nodeProp(nodeProp(k, 'expression') ?? k, 'method')?.java;
      return java?.kind === 'method' && java.name === 'setOfVisuals';
    };
    detailsOf(
      keyed.filter((k) => !isVisuals(k)),
      [],
      what,
      'StoryStage’s event',
    );
    for (const k of keyed.filter(isVisuals)) {
      const found = visualsOf(nodeProp(k, 'expression') ?? k);
      if (found.inVariable) {
        gap({
          kind: 'value',
          what: `${what}, ${words('objects')}`,
          why: 'Its value couldn’t come across, so it needs choosing again.',
        });
        return {};
      }
      const canMove = (e: Expression) => e.kind === 'fieldRef' && drawn.has(e.field);
      items = found.items.filter(canMove);
      missing = [
        ...found.missing,
        ...found.items
          .filter((e) => !canMove(e))
          .map((e) =>
            e.kind === 'fieldRef'
              ? (sceneFields.find((f) => f.id === e.field)?.name ?? 'something')
              : e.kind === 'this'
                ? 'the scene'
                : 'something worked out as the film plays',
          ),
      ];
    }
    if (missing.length > 0)
      gap({
        kind: 'event',
        what: `${what}: ${missing.join(', ')}`,
        why:
          items.length > 0
            ? 'The viewer can’t move this in StoryStage, so it’s left out of the list.'
            : 'The viewer can’t move this in StoryStage, so choose what they can move.',
      });
    else if (items.length === 0) items = everything();
    if (items.length > 0) return list(items);
    if (missing.length > 0) return {};
    gap({
      kind: 'event',
      what,
      why: 'Nothing in this scene can be moved by the viewer, so it was left out.',
    });
    return null;
  };

  // ---- Calls ----
  /**
   * Why the film would stop at Alice's call for `entry`, whatever the learner chose there, or null:
   * a move that goes by the whole scene, or paint that isn't a colour (spec 19, 5.1).
   */
  const stopsAt = (entry: ApiEntry, required: readonly AliceNode[]): string | null => {
    if (entry.kind !== 'procedure') return null;
    for (const [i, a] of required.entries()) {
      const def = entry.params[nodeProp(a, 'parameter')?.index ?? i];
      const given = nodeProp(a, 'expression');
      if (def?.type === 'Thing' && entry.name !== 'setVehicle')
        if (given?.type === 'ThisExpression' && !inClass)
          return 'It went by the whole scene, and StoryStage’s block goes by one thing in it';
      if (def?.name !== 'paint') continue;
      const made = given && nodeProp(given, 'constructor')?.java;
      if (made?.kind === 'constructor' && made.declaringClass.endsWith('.ImageSource'))
        return 'No block here can put a picture on something';
      if (given?.type === 'NullLiteral') return 'It had no paint in Alice';
    }
    return null;
  };
  /** A call, or a note saying what it was and why it couldn't come across (0069, 2). */
  const invocation = (e: AliceNode, asValue = false): Call | { note: string } | null => {
    const method = nodeProp(e, 'method');
    const target = expression(nodeProp(e, 'expression'));
    const what = `${describe(nodeProp(e, 'expression'))} ${words(method?.java?.kind === 'method' ? method.java.name : (textProp(method ?? e, 'name') ?? 'block'))}`;
    if (!target) {
      const part = noPart.get(nodeProp(e, 'expression') ?? e);
      // A sum of Java's own acts on nothing: `Math.sqrt`, `IntegerUtilities.toRoundedInteger`.
      const sum =
        nodeProp(e, 'expression')?.type === 'TypeExpression' && method?.java?.kind === 'method';
      const called = sum ? `a sum, ${words(method.java.name)}` : what;
      const ground =
        method?.java?.kind === 'method' && method.java.declaringClass.endsWith('.SGround');
      const why = part
        ? `${part} this part`
        : sum
          ? 'StoryStage doesn’t have this sum'
          : ground
            ? 'In StoryStage a scene’s ground stays the same all through'
            : 'What it acted on isn’t in StoryStage';
      // "Its place" could be the ground's.
      const said =
        ground && !part
          ? 'In StoryStage, a scene’s ground stays the same all through. A note takes this block’s place.'
          : `${why}, so a note takes its place.`;
      gap({ kind: 'block', what: called, why: said });
      return { note: `In Alice: ${called}. ${why}.` };
    }
    // Alice's markers move, turn and answer questions as objects do. Ours only mark a place.
    if (isMarker(target)) {
      const why = 'In StoryStage a marker only marks a place, so it can’t do anything';
      gap({ kind: 'block', what, why: `${why}. A note takes its place.` });
      return { note: `In Alice: ${what}. ${why}.` };
    }
    const required = listProp(e, 'requiredArguments');
    const keyed = listProp(e, 'keyedArguments');

    if (method && method.type === 'UserMethod') {
      const id = ids.get(method);
      if (!id) {
        gap({
          kind: 'block',
          what,
          why: 'It called a method of Alice’s that StoryStage doesn’t keep, so a note takes its place.',
        });
        return { note: `In Alice: ${what}. StoryStage doesn’t keep the method it called.` };
      }
      const args: Record<string, Expression> = {};
      for (const a of required) {
        const param = nodeProp(a, 'parameter');
        const pid = param ? ids.get(param) : undefined;
        const given = nodeProp(a, 'expression');
        const value = expression(given);
        if (!pid) continue;
        const noMarker = isMarker(value) && !holdsMarker.has(pid);
        if (value && !noMarker) args[pid] = value;
        else {
          // A call gives every input a value, or the program isn't one: an empty one, reported.
          args[pid] = { id: mint(), kind: 'none' };
          gap({
            kind: 'value',
            what: `${what}, ${words(textProp(param!, 'name') ?? 'value')}`,
            why: noMarker
              ? noMarkerWhy(
                  given,
                  'an input takes one only if it’s for markers. Choose an object there instead.',
                )
              : 'Its value couldn’t come across, so it needs choosing again.',
          });
        }
      }
      return {
        id: mint(),
        kind: 'call',
        target,
        callee: { kind: 'user', method: id },
        args,
        details: {},
      };
    }

    if (method?.java?.kind !== 'method') return null;
    const member = memberOf(method.java.declaringClass, method.java.name);
    const why = ENTRY_BY_ALICE.has(member) ? null : droppedWhy(member);
    const entry = why ? undefined : entryFor(member);
    if (!entry) {
      gap({
        kind: why ? 'block' : 'unknown',
        what,
        why: why
          ? `StoryStage leaves this block out. ${why}`
          : 'StoryStage doesn’t know this Alice block, so a note takes its place.',
      });
      return {
        note: why
          ? `In Alice: ${what}. StoryStage leaves this out. ${why}`
          : `In Alice: ${what}. StoryStage doesn’t know this Alice block.`,
      };
    }
    const stops = stopsAt(entry, required);
    if (stops !== null) {
      gap({ kind: 'block', what, why: `${stops}, so a note takes its place.` });
      return { note: `In Alice: ${what}. ${stops}.` };
    }
    // A joint turns, and moves by a distance (spec 25, section 2.4), by its own axes only. Blocks
    // can't open a method in which it does anything else.
    const own = isJoint(target) ? findEntry('Joint', entry.name) : entry;
    const seenBy = own?.importedOnly && keyed.some((k) => detailOf(k).name === 'asSeenBy');
    if (!own || seenBy) {
      const cant = seenBy
        ? 'In StoryStage a joint moves by its own directions, not by something else’s.'
        : entry.name.startsWith('move')
          ? 'In StoryStage a joint can’t move to something else.'
          : 'In StoryStage a joint doesn’t have this block.';
      gap({ kind: 'block', what, why: `${cant} A note takes its place.` });
      return { note: `In Alice: ${what}. ${cant}` };
    }
    if (BY_ITS_FRONT.has(entry.name)) goesByFrontOf(nodeProp(e, 'expression'));
    if (BY_THE_OTHERS_FRONT.has(entry.name))
      for (const a of required) goesByFrontOf(nodeProp(a, 'expression'));
    const args: Record<string, Expression> = {};
    /** The film would stop at a block of the Story API's with a value missing. */
    let empty = false;
    let volume = 1;
    required.forEach((a, i) => {
      const param = nodeProp(a, 'parameter');
      const index = param?.index ?? i;
      const def = entry.params[index];
      const given = nodeProp(a, 'expression');
      // Alice's sound says how loud it is; here the block that plays it does (workplan 11.13).
      if (entry.name === 'playAudio' && def && given && isSound(given)) {
        const sound = soundOf(given);
        if (sound) {
          args[def.name] = sound.value;
          volume = Math.min(1, sound.volume);
          if (sound.volume > 1)
            gap({
              kind: 'value',
              what: sound.what,
              why: 'It was louder than the sound itself in Alice. StoryStage can only make a sound quieter, so it plays as it was recorded.',
            });
          return;
        }
      }
      // As in the set-up (`paintFor` in `world.ts`): the stage would whiten the model.
      const value =
        entry.on === 'Model' &&
        entry.name === 'setPaint' &&
        isWhite(given) &&
        !isStandIn(nodeProp(e, 'expression'))
          ? originalColours()
          : expression(given);
      const noMarker = def !== undefined && isMarker(value) && !takesMarker(entry.name, def.name);
      // Alice hides a thing by making it 0 high. The film stops at a size of 0.
      if (def && SIZES.has(def.name) && value?.kind === 'number' && value.value <= 0) {
        args[def.name] = { ...value, value: SMALLEST_SIZE };
        gap({
          kind: 'value',
          what: `${what}, ${words(def.name)}`,
          why: `It was ${value.value} in Alice. A size in StoryStage is more than 0, so it’s ${SMALLEST_SIZE}, too small to see.`,
        });
      } else if (def && value && value.kind !== 'none' && !noMarker) {
        const whole = def.name === 'vehicle' && value.kind === 'functionCall' && isJoint(value);
        // The stage has nothing ride on a part, and stops the film (spec 19, 5.2).
        if (whole)
          gap({
            kind: 'value',
            what: `${what}, ${words(def.name)}`,
            why: `It rode on ${describe(given)}. In StoryStage a thing rides on the whole of something, so it does, and won’t follow that part.`,
          });
        args[def.name] = whole ? value.target! : value;
      } else if (def) {
        empty = true;
        const part = given && noPart.get(given);
        const why = noMarker
          ? noMarkerWhy(given, 'this block can’t use one. Choose an object there instead.')
          : part
            ? `It was ${describe(given)}. ${part} this part, so choose something else there.`
            : value
              ? 'It was empty in Alice, so choose something there.'
              : 'Its value couldn’t come across, so it needs choosing again.';
        gap({
          kind: 'value',
          what: `${what}, ${words(def.name)}`,
          why: asValue
            ? why
            : `${why} The block is switched off, so switch it on again after that.`,
        });
      } else
        gap({
          kind: 'value',
          what,
          why: 'It had a value StoryStage’s block doesn’t take, which was left out.',
        });
    });
    if (empty && asValue) return null;
    const details = atOnce(
      detailsOf(keyed, own.details, what, 'StoryStage’s block'),
      detailsTaken(own),
    );
    if (volume !== 1) details['volume'] = { id: mint(), kind: 'number', value: volume };
    if (BY_A_JOINTS_OWN_AXES.has(entry.name) && isAJoint(args['target']))
      gap({
        kind: 'block',
        what,
        why: 'Alice goes by the joint’s own direction, which is often tilted. StoryStage goes by how far the joint has turned. So it may end up somewhere else or face another way. Play the scene and check.',
      });
    return {
      id: mint(),
      kind: 'call',
      target,
      callee: { kind: 'story', name: entry.name },
      args,
      details,
      ...(empty ? { enabled: false as const } : {}),
    };
  };

  /** The same value again, as nodes of its own. */
  const again = <T extends Expression>(e: T): T =>
    mapChildren({ ...e, id: mint() }, (child) => again(child as Expression));

  /** Whether a value could be something else, or do something else, when it's worked out twice. */
  const changes = (e: Expression): boolean => {
    let found = false;
    walk(e, (n) => {
      // `randomNumber` and `randomItem` are kinds of their own (spec 22, section 7.3).
      if (n.kind.startsWith('random')) found = true;
      if (n.kind === 'functionCall')
        found ||= n.callee.kind === 'user' || /random/i.test(n.callee.name);
    });
    return found;
  };

  /**
   * Alice's `place` also turns the thing to face as the other one does. StoryStage's only moves it,
   * so it comes across as `orientTo` with `place`, together (spec 19, section 5.1). Run against
   * Alice's own code, the two end in the same place in all six directions.
   */
  const placed = (call: Call, what: string): Statement => {
    const target = call.args['target'];
    if (!target) return call;
    if ([call.target, target].some(changes)) {
      gap({
        kind: 'block',
        what,
        why: 'Alice’s block also turns it to face the same way as the other one. StoryStage’s only moves it, so add “line up with” if you want that too.',
      });
      return call;
    }
    const { duration, animationStyle } = call.details;
    const turn: Call = {
      id: mint(),
      kind: 'call',
      target: again(call.target),
      callee: { kind: 'story', name: 'orientTo' },
      args: { target: again(target) },
      details: {
        ...(duration ? { duration: again(duration) } : {}),
        ...(animationStyle ? { animationStyle: again(animationStyle) } : {}),
      },
    };
    return { id: mint(), kind: 'doTogether', body: [turn, call] };
  };

  const sizeAsked = (e: AliceNode): 'radius' | 'length' | null => {
    const java = nodeProp(e, 'method')?.java;
    if (java?.kind !== 'method') return null;
    return SHAPE_SIZE[memberOf(java.declaringClass, java.name)] ?? null;
  };

  /** How big round a simple shape is, or how long, as its width or its height. */
  const shapeSize = (e: AliceNode, target: Expression): Expression | null => {
    const asked = sizeAsked(e);
    if (!asked) return null;
    const name = asked === 'length' ? 'getHeight' : 'getWidth';
    const side: Expression = {
      id: mint(),
      kind: 'functionCall',
      target,
      callee: { kind: 'story', name },
      args: {},
      details: {},
    };
    if (asked === 'length') return side;
    const two = { id: mint(), kind: 'number', value: 2 } as const;
    return { id: mint(), kind: 'arithmetic', op: 'divide', left: side, right: two };
  };

  /**
   * A simple shape's radius or length, set. Each changes only what it says in Alice, so a cylinder
   * made thinner stays as tall. Null where it can't be told, and then it's a note as before.
   */
  const setShapeSize = (e: AliceNode): Statement | null => {
    const asked = sizeAsked(e);
    if (!asked) return null;
    const target = expression(nodeProp(e, 'expression'));
    const given = expression(nodeProp(listProp(e, 'requiredArguments')[0] ?? e, 'expression'));
    // Setting a radius takes two blocks, and what's worked out twice has to come out the same.
    if (!target || !given || given.kind === 'none' || [target, given].some(changes)) return null;
    const java = nodeProp(e, 'method')!.java;
    const what = `${describe(nodeProp(e, 'expression'))} ${words(java?.kind === 'method' ? java.name : 'size')}`;
    const timed = ['duration', 'animationStyle'];
    const details = atOnce(
      detailsOf(listProp(e, 'keyedArguments'), timed, what, 'StoryStage’s block'),
      timed,
    );
    const times = asked === 'radius' ? 2 : 1;
    const across = (): Expression => {
      if (given.kind === 'number') {
        const value = Math.max(SMALLEST_SIZE, given.value * times);
        return { id: mint(), kind: 'number', value };
      }
      if (times === 1) return again(given);
      const two = { id: mint(), kind: 'number', value: 2 } as const;
      return { id: mint(), kind: 'arithmetic', op: 'multiply', left: again(given), right: two };
    };
    const set = (side: 'width' | 'height' | 'depth', policy: string): Call => ({
      id: mint(),
      kind: 'call',
      target: again(target),
      callee: { kind: 'story', name: `set${side[0]!.toUpperCase()}${side.slice(1)}` },
      args: { [side]: across() },
      details: {
        policy: { id: mint(), kind: 'enum', type: 'SetDimensionPolicy', value: policy },
        ...Object.fromEntries(Object.entries(details).map(([k, v]) => [k, again(v)])),
      },
    });
    if (asked === 'length') return set('height', 'preserveNothing');
    // A ball is the same all round, so one block does it.
    if (java?.kind === 'method' && java.declaringClass.endsWith('.SSphere'))
      return set('width', 'preserveAspectRatio');
    // The depth first: a radius is asked as the width, so one set from itself stays as it was for both.
    const body = [set('depth', 'preserveNothing'), set('width', 'preserveNothing')];
    return { id: mint(), kind: 'doTogether', body };
  };

  // ---- Statements ----
  const note = (text: string, enabled: boolean): Statement => ({
    id: mint(),
    kind: 'comment',
    text,
    ...(enabled ? {} : { enabled: false as const }),
  });

  const body = (block: AliceNode | null): Statement[] =>
    statements(block ? listProp(block, 'statements') : []);

  const local = (l: AliceNode | null) => {
    const id = mint();
    if (l) ids.set(l, id);
    const type = typeOf(nodeProp(l ?? ({ props: {} } as AliceNode), 'valueType'));
    if (isMarkerType(type)) holdsMarker.add(id);
    if (isJointType(type)) holdsJoint.add(id);
    return { id, name: textProp(l ?? ({ props: {} } as AliceNode), 'name') ?? 'item', type };
  };

  /** A note for a statement that holds others, which come after it, switched off. */
  const lost = (what: string, why: string, parts: readonly Inside[], enabled: boolean) => {
    const inside = keepInside(parts, mint);
    gap({ kind: 'block', what, why: `${why}, so a note takes its place.${inside.why}` });
    return [note(`In Alice: ${what}. ${why}.${inside.note}`, enabled), ...inside.statements];
  };

  const statement = (s: AliceNode): Statement | readonly Statement[] | null => {
    const enabled = s.props['isEnabled'] !== false;
    const on = <T extends Statement>(x: T): T => (enabled ? x : { ...x, enabled: false });
    switch (s.type) {
      case 'ExpressionStatement': {
        const e = nodeProp(s, 'expression');
        if (e?.type === 'AssignmentExpression') {
          const target = expression(nodeProp(e, 'leftHandSide'));
          const value = expression(nodeProp(e, 'rightHandSide'));
          if (target && value && e.props['operator'] === 'ASSIGN')
            return on({ id: mint(), kind: 'assign', target, value });
          break;
        }
        if (e?.type === 'MethodInvocation' && nodeProp(e, 'method')?.type.endsWith('Setter')) {
          const target = ownVariable(e);
          const given = listProp(e, 'requiredArguments').at(-1);
          const value = given ? expression(nodeProp(given, 'expression')) : null;
          if (target && value) return on({ id: mint(), kind: 'assign', target, value });
          break;
        }
        if (e?.type === 'MethodInvocation') {
          const size = setShapeSize(e);
          if (size) return on(size);
          const call = invocation(e);
          if (call && 'note' in call) return note(call.note, enabled);
          if (call?.callee.kind === 'story' && call.callee.name === 'place') {
            const who = nodeProp(e, 'expression');
            goesByFrontOf(who);
            return on(placed(call, `${describe(who)} place`));
          }
          if (call) return on(call);
        }
        break;
      }
      case 'LocalDeclarationStatement': {
        const l = nodeProp(s, 'local');
        const value = expression(nodeProp(s, 'initializer'));
        // Only one that comes across gets an id, so what uses one that doesn't is reported too.
        if (value) {
          const { id, name, type } = local(l);
          return on({
            id,
            kind: 'local',
            name,
            type,
            value,
            ...(l?.props['isFinal'] === true ? { constant: true as const } : {}),
          });
        }
        break;
      }
      case 'ConditionalStatement': {
        const parts = listProp(s, 'booleanExpressionBodyPairs').map((pair) => ({
          condition: expression(nodeProp(pair, 'expression')),
          body: body(nodeProp(pair, 'body')),
        }));
        let otherwise = body(nodeProp(s, 'elseBody'));
        if (parts.some((p) => !p.condition))
          return lost(
            'an if',
            'StoryStage can’t read its test',
            [...parts, { body: otherwise, says: 'Otherwise:' }],
            enabled,
          );
        for (const { condition, body: then } of parts.reverse())
          otherwise = [{ id: mint(), kind: 'if', condition: condition!, then, else: otherwise }];
        return otherwise.length === 1 ? on(otherwise[0]!) : null;
      }
      case 'CountLoop': {
        const times = expression(nodeProp(s, 'count'));
        const index = nodeProp(s, 'variable');
        const counter = times && index && readLocals.has(index) ? local(index) : null;
        const inside = body(nodeProp(s, 'body'));
        if (times && counter) {
          // Alice's loop counts from 0 as it goes round. StoryStage's doesn't say which turn it's
          // on, so a variable counts beside it.
          counters++;
          const now = (): Expression => ({ id: mint(), kind: 'variableRef', variable: counter.id });
          const whole = (value: number): Expression => ({ id: mint(), kind: 'wholeNumber', value });
          const value: Expression = {
            id: mint(),
            kind: 'arithmetic',
            op: 'add',
            left: now(),
            right: whole(1),
          };
          return on({
            id: mint(),
            kind: 'doInOrder',
            body: [
              {
                id: counter.id,
                kind: 'local',
                name: textProp(index!, 'name') ?? (counters === 1 ? 'index' : `index${counters}`),
                type: counter.type,
                value: whole(0),
              },
              {
                id: mint(),
                kind: 'count',
                times,
                body: [...inside, { id: mint(), kind: 'assign', target: now(), value }],
              },
            ],
          });
        }
        if (times) return on({ id: mint(), kind: 'count', times, body: inside });
        return lost(
          'a count loop',
          'StoryStage can’t read how many times it goes round',
          [{ body: inside }],
          enabled,
        );
      }
      case 'WhileLoop': {
        const condition = expression(nodeProp(s, 'conditional'));
        const inside = body(nodeProp(s, 'body'));
        if (condition) return on({ id: mint(), kind: 'while', condition, body: inside });
        return lost('a while loop', 'StoryStage can’t read its test', [{ body: inside }], enabled);
      }
      case 'ForEachInArrayLoop':
      case 'EachInArrayTogether': {
        const items = expression(nodeProp(s, 'array'));
        if (items) {
          const l = local(nodeProp(s, 'item'));
          return on({
            id: mint(),
            kind: s.type === 'ForEachInArrayLoop' ? 'forEach' : 'eachTogether',
            item: { id: l.id, kind: 'loopItem', name: l.name, type: l.type },
            items,
            body: body(nodeProp(s, 'body')),
          });
        }
        return lost(
          'a loop through a list',
          'StoryStage can’t read its list',
          [{ body: body(nodeProp(s, 'body')) }],
          enabled,
        );
      }
      case 'DoTogether':
      case 'DoInOrder':
        return on({
          id: mint(),
          kind: s.type === 'DoTogether' ? 'doTogether' : 'doInOrder',
          body: body(nodeProp(s, 'body')),
        });
      case 'BlockStatement':
        return on({ id: mint(), kind: 'doInOrder', body: body(s) });
      case 'ReturnStatement':
        return on({ id: mint(), kind: 'return', value: expression(nodeProp(s, 'expression')) });
      case 'Comment':
        return on({ id: mint(), kind: 'comment', text: textProp(s, 'text') ?? '' });
      default:
        gap({
          kind: 'unknown',
          what: `Alice’s ${words(s.type)}`,
          why: 'StoryStage doesn’t know this kind of block, so a note takes its place.',
        });
        return note(
          `In Alice: ${words(s.type)}. StoryStage doesn’t know this kind of block.`,
          enabled,
        );
    }
    const made = textProp(nodeProp(s, 'local') ?? s, 'name');
    const what = made ? `the variable ${words(made)}` : `Alice’s ${words(s.type)}`;
    gap({
      kind: 'block',
      what,
      why: 'Part of it couldn’t come across, so a note takes its place.',
    });
    return note(
      `In Alice: ${made ? what : words(s.type)}. Part of it couldn’t come across.`,
      enabled,
    );
  };

  const statements = (list: readonly AliceNode[]): Statement[] =>
    list.flatMap((s) => statement(s) ?? []);

  // ---- Methods ----
  const parameters = (m: AliceNode): ParameterDecl[] => paramsOf.get(m) ?? makeParams(m);

  const methodDecl = (
    m: AliceNode,
    id: NodeId,
    owner: string,
    prefix: Statement[] = [],
  ): MethodDecl => {
    const name = textProp(m, 'name') ?? 'method';
    where = `${owner}.${name}`;
    const params = parameters(m);
    const returnType = nodeProp(m, 'returnType');
    const returns =
      !returnType || (returnType.java?.kind === 'type' && returnType.java.name === 'void')
        ? null
        : typeOf(returnType);
    return {
      id,
      kind: 'method',
      name,
      returns,
      params,
      body: [...prefix, ...body(nodeProp(m, 'body'))],
    };
  };

  // The script: the set-up kept as code, `performCustomSetup`, then what the scene does when it starts (spec 19, 3.2–3.3, 4.4).
  where = `${world.sceneName}, set-up`;
  // `importSetUp` has already reported each of these, so only what's new about a value is kept.
  const reportedBefore = gaps.length;
  const noted = new Set<AliceNode>();
  settingUp = true;
  const startCode = world.asCode.flatMap((s) => {
    const made = statements([s]);
    if (s.type !== 'Comment' && made.some((m) => m.kind === 'comment')) noted.add(s);
    return made;
  });
  for (let i = gaps.length - 1; i >= reportedBefore; i--)
    if (gaps[i]!.kind === 'block' || gaps[i]!.kind === 'unknown') gaps.splice(i, 1);
  const { custom } = start;
  where = `${world.sceneName}.performCustomSetup`;
  const customCode = custom ? body(nodeProp(custom, 'body')) : [];
  settingUp = false;
  // The script's body is mapped once, below, after the set-up's code.
  const script: MethodDecl = {
    id: sceneMethodId,
    kind: 'method',
    name: scriptName,
    returns: null,
    params: sceneMethodNode ? parameters(sceneMethodNode) : [],
    body: [],
  };
  where = `${world.sceneName}.${start.event ? 'initializeEventListeners' : scriptName}`;
  const startBody = statements(start.blocks);
  where = `${world.sceneName}.${scriptName}`;
  const scriptBody = sceneMethodNode ? body(nodeProp(sceneMethodNode, 'body')) : [];
  const sceneMethods: MethodDecl[] = [
    { ...script, body: [...startCode, ...customCode, ...startBody, ...scriptBody] },
  ];
  for (const m of methodsOf.get(scene) ?? [])
    sceneMethods.push(methodDecl(m, ids.get(m)!, world.sceneName));

  // ---- Listeners (spec 19, section 6) ----
  where = `${world.sceneName}.initializeEventListeners`;
  const listeners: ListenerDecl[] = [];
  let movesCamera = false;
  const init = start.listeners;
  for (const s of init ? listProp(nodeProp(init, 'body')!, 'statements') : []) {
    // The script has what this one does.
    if (s === start.event) continue;
    const call = nodeProp(s, 'expression');
    const method = call ? nodeProp(call, 'method') : null;
    if (method?.java?.kind !== 'method') continue;
    const { name: added } = method.java;
    const member = memberOf(method.java.declaringClass, added);
    const event = EVENT_BY_ALICE.get(member);
    const required = listProp(call!, 'requiredArguments').map((a) => nodeProp(a, 'expression'));
    const lambda = nodeProp(required.find((x) => x?.type === 'LambdaExpression') ?? s, 'value');
    // Moving something has no blocks of its own, in Alice as here.
    if (!event || (!lambda && !holdsNoBlocks(event.name))) {
      gap({
        kind: 'event',
        what: words(added),
        why: 'StoryStage has no event like it, so it was left out.',
      });
      continue;
    }
    if (event.name === 'letViewerMove') {
      movesCamera = true;
      const args = movedByViewer(listProp(call!, 'keyedArguments'));
      if (args)
        listeners.push({
          id: mint(),
          kind: 'listener',
          event: event.name,
          args,
          details: {},
          params: [],
          body: [],
        });
      continue;
    }
    const params: ParameterDecl[] = event.gives.map((g) => ({
      id: mint(),
      kind: 'parameter',
      name: g.name,
      type: { kind: 'story', name: g.type },
      default: null,
    }));
    const handlerParam = lambda ? listProp(lambda, 'requiredParameters')[0] : undefined;
    if (handlerParam) eventParams.set(handlerParam, new Map(params.map((p) => [p.name, p.id])));
    const args: Record<string, Expression> = {};
    required
      .filter((x) => x?.type !== 'LambdaExpression')
      .forEach((x, i) => {
        const def = event.args[i];
        const found = expression(x);
        const noMarker = isMarker(found);
        const value = noMarker ? null : found;
        // Alice's 0 seconds is "as often as possible". The film stops at a timer that has no time.
        const tooOften =
          event.name === 'timer' && value?.kind === 'number' && value.value < SHORTEST_TIMER;
        if (tooOften)
          gap({
            kind: 'value',
            what: `${words(added)}, ${words(def?.name ?? 'seconds')}`,
            why: `Alice’s timer went off as often as it could. StoryStage’s needs a time, so it goes off every ${SHORTEST_TIMER} seconds.`,
          });
        if (def && value) args[def.name] = tooOften ? { ...value, value: SHORTEST_TIMER } : value;
        else if (def)
          gap({
            kind: 'value',
            what: `${words(added)}, ${words(def.name)}`,
            why: noMarker
              ? noMarkerWhy(x, 'no event can use one. Choose an object there instead.')
              : 'Its value couldn’t come across, so it needs choosing again.',
          });
      });
    if (event.name === 'moveWithArrowKeys') goesByFrontOf(required[0] ?? null);
    const handler = lambda ? body(nodeProp(lambda, 'body')) : [];
    // A second event that starts the script would run it twice at once, as in Alice, to no purpose.
    const onlyStartsScript =
      event.name === 'sceneStart' &&
      handler.length === 1 &&
      handler[0]!.kind === 'call' &&
      handler[0]!.callee.kind === 'user' &&
      handler[0]!.callee.method === sceneMethodId;
    if (onlyStartsScript) continue;
    // One that does more keeps the rest, but not the call: the script would run twice (spec 19, 6).
    const startsScript = (s: Statement) =>
      s.kind === 'call' && s.callee.kind === 'user' && s.callee.method === sceneMethodId;
    const kept = event.name === 'sceneStart' ? handler.filter((s) => !startsScript(s)) : handler;
    if (kept.length < handler.length)
      gap({
        kind: 'event',
        what: 'when the scene starts: myFirstMethod',
        why: 'StoryStage starts the scene’s script when the scene starts, so this call would run it twice. It’s left out, and the rest of this event’s blocks run alongside the script.',
      });
    listeners.push({
      id: mint(),
      kind: 'listener',
      event: event.name,
      args,
      details: detailsOf(
        listProp(call!, 'keyedArguments'),
        event.details,
        words(added),
        'StoryStage’s event',
      ),
      params,
      body: kept,
    });
  }

  if (movesCamera)
    gap({
      kind: 'event',
      what: 'moving the camera by dragging the background',
      why: 'StoryStage has no event like it, so it was left out.',
    });

  // ---- Kept classes ----
  const keptTypes: TypeDecl[] = [...kept].map((t) => {
    where = textProp(t, 'name') ?? 'a class';
    inClass = t;
    const fields: FieldDecl[] = variablesOf(t).map((f) => ({
      id: ids.get(f)!,
      kind: 'field',
      name: textProp(f, 'name') ?? 'field',
      type: typeOf(nodeProp(f, 'valueType')),
      initial: expression(nodeProp(f, 'initializer')),
    }));
    return {
      id: ids.get(t)!,
      kind: 'type',
      name: textProp(t, 'name') ?? 'Class',
      extends: typeOf(nodeProp(t, 'superType')),
      fields,
      methods: (methodsOf.get(t) ?? []).map((m) =>
        methodDecl(m, ids.get(m)!, textProp(t, 'name') ?? 'a class'),
      ),
      listeners: [],
    };
  });

  const sceneDecl: TypeDecl = {
    id: sceneTypeId,
    kind: 'type',
    name: world.sceneName,
    extends: { kind: 'story', name: 'Scene' },
    fields: sceneFields,
    methods: sceneMethods,
    listeners,
  };
  const fitted = fitProgram(
    { schemaVersion: SCHEMA_VERSION, types: [sceneDecl, ...keptTypes] },
    mint,
    (g) => gaps.push(g),
  );
  const { program: wholes, gaps: parts } = askedOfWholes(fitted);
  const { program, where: waits } = waitsAdded(wholes, mint);
  gaps.push(...parts, ...sharedListGaps(program));
  // A film to watch ends when its script does: no event of these keeps it going (spec 03, 3.1).
  const watching = listeners.filter((l) => l.body.length > 0);
  if (watching.length > 0 && filmKindFor(program) === 'linear') {
    const onlyStarts = watching.every((l) => l.event === 'sceneStart');
    const one = watching.length === 1;
    gaps.push({
      kind: 'event',
      what: !one
        ? `${watching.length} events`
        : onlyStarts
          ? 'a second event for when the scene starts'
          : 'an event',
      where: `${world.sceneName}.initializeEventListeners`,
      why: onlyStarts
        ? `${one ? 'Its' : 'Their'} blocks run alongside “When the scene starts”, as in Alice. But the film ends when that has finished, so they may be cut short.`
        : 'Alice goes on waiting for events for as long as the world is open. A film to watch ends when “When the scene starts” has finished, so they may not happen, or may be cut short. A “wait” at the end of it gives them time.',
    });
  }
  return {
    program,
    sceneType: sceneTypeId,
    sceneMethod: sceneMethodId,
    gaps,
    waits,
    noted,
  };
}
