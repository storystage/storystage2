/**
 * Films made before two changes to joints, as their blocks are brought up to date (the bigger
 * release after 0.1.2). The saved poses are `turned-round.ts`'s half of it.
 *
 * - **Issue 1441:** on a model that faces away, `turn` forwards and backwards, and `roll` left and
 *   right, went the wrong way on a joint. The stage has them right now, so an older film's are
 *   swapped here, and it looks as it did (the owner's choice, 27 Dec 2026). Where a block can't be
 *   swapped it's left alone, and said.
 * - **Issue 1488:** a block aimed at a joint goes to where the joint really is, and `place` measures
 *   a thing as it faces. The owner chose this in every film, older ones too, so nothing is changed
 *   for it, but the blocks that may look different are said.
 *
 * It reads the program without running it, so "may look different" is as sure as it can be. It says
 * nothing where nothing can have changed.
 */
import {
  childrenOf,
  idMinter,
  indexProgram,
  mapChildren,
  walkProgram,
  type Args,
  type AstNode,
  type Call,
  type Expression,
  type FieldDecl,
  type NodeId,
  type Program,
  type TypeDecl,
} from '@storystage/ast';
import { isKindOf, type ApiClass, type Quat } from '@storystage/story-api';
import { sameEachTime } from './same-each-time.ts';
import type { LeftAsItWas, TurnedRound } from './turned-round.ts';
import type { Scene } from './types.ts';

/** Something of a scene that a value can be: a set-up object or marker, or a joint of an object. */
interface Item {
  readonly scene: Scene;
  readonly object: string;
  readonly joint: boolean;
}

/** The story blocks whose `target` can be a joint, and which now go to where it really is. */
export const AIMED_BLOCKS: ReadonlySet<string> = new Set([
  'lookAt',
  'moveTo',
  'moveToward',
  'moveAwayFrom',
  'moveAndOrientTo',
  'pointAt',
  'turnToFace',
  'orientTo',
  'place',
  'walkTo',
  'runTo',
  'touch',
  'reachFor',
]);

/** Blocks that never change which way their object faces. */
export const NEVER_TURNS: ReadonlySet<string> = new Set([
  ...['move', 'moveToward', 'moveAwayFrom', 'moveTo', 'place', 'delay', 'playAudio', 'makeEffect'],
  ...['setPaint', 'setOpacity', 'setBackPaint', 'setValue', 'say', 'think', 'speakLine'],
  ...['resize', 'setWidth', 'setHeight', 'setDepth'],
  ...['resizeWidth', 'resizeHeight', 'resizeDepth'],
  ...['touch', 'reachFor', 'lookAt', 'gesture', 'showExpression', 'straightenOutJoints'],
  ...['spreadWings', 'foldWings'],
]);

/** Blocks that turn their object to the left or right, and never tip it. */
export const TURNS_LEVEL: ReadonlySet<string> = new Set([
  ...['turnToFace', 'walkTo', 'runTo', 'enterFrom', 'exitTo', 'sitOn'],
]);

const SWAPPED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  turn: { forward: 'backward', backward: 'forward' },
  roll: { left: 'right', right: 'left' },
};

/** Every thing a set-up has that a block can be about. */
const itemsOf = (scene: Scene): Item[] => [
  ...scene.setup.objects.map((o) => ({ scene, object: o.id as string, joint: false })),
  ...scene.setup.markers.map((m) => ({ scene, object: m.id, joint: false })),
];

const keyOf = (i: Item) => `${i.scene.id}/${i.joint ? 'joint' : 'thing'}/${i.object}`;
type Items = ReadonlyMap<string, Item>;

/**
 * What every value in the program can be, of the things in the scenes. It goes by what's ever put
 * in each variable, input, list and answer, in any order, so it can hold too much but never too
 * little.
 */
class Values {
  private readonly held = new Map<NodeId, Map<string, Item>>();
  private readonly fields = new Map<NodeId, FieldDecl>();
  private readonly types: ReadonlyMap<NodeId, TypeDecl>;
  private grew = false;

  private readonly scenes: readonly Scene[];

  constructor(program: Program, scenes: readonly Scene[]) {
    this.scenes = scenes;
    this.types = new Map(program.types.map((t) => [t.id, t]));
    for (const type of program.types) for (const f of type.fields) this.fields.set(f.id, f);
    for (const type of program.types) this.things(type);
    do {
      this.grew = false;
      for (const type of program.types) this.flow(type, type, null);
    } while (this.grew);
  }

  /** The scenes whose code a type is. None for a class of the learner's own. */
  scenesOf(type: TypeDecl): readonly Scene[] {
    return this.scenes.filter((s) => type.methods.some((m) => m.id === s.method));
  }

  /** A scene's fields hold its things, by name; and a class of the learner's own is `this`. */
  private things(type: TypeDecl): void {
    for (const scene of this.scenesOf(type)) {
      const by = new Map(itemsOf(scene).map((i) => [i.object, i]));
      for (const field of type.fields) {
        const item = field.initial === null ? by.get(field.name) : undefined;
        if (!item) continue;
        this.add(field.id, [item]);
        const seen = new Set<NodeId>();
        for (let of = field.type; of.kind === 'user' && !seen.has(of.type);) {
          seen.add(of.type);
          this.add(of.type, [item]);
          of = this.types.get(of.type)?.extends ?? { kind: 'story', name: 'Thing' };
        }
      }
    }
  }

  private add(at: NodeId, items: Iterable<Item>): void {
    let held = this.held.get(at);
    if (!held) this.held.set(at, (held = new Map()));
    for (const item of items) {
      const key = keyOf(item);
      if (held.has(key)) continue;
      held.set(key, item);
      this.grew = true;
    }
  }

  /** Puts what each block hands on where it goes. `method` is where a `return` goes. */
  private flow(node: AstNode, type: TypeDecl, method: NodeId | null): void {
    const of = (e: Expression) => this.of(e, type).values();
    switch (node.kind) {
      case 'field':
        if (node.initial) this.add(node.id, of(node.initial));
        break;
      case 'parameter':
        if (node.default) this.add(node.id, of(node.default));
        break;
      case 'local':
        this.add(node.id, of(node.value));
        break;
      case 'forEach':
      case 'eachTogether':
        this.add(node.item.id, of(node.items));
        break;
      case 'assign': {
        let to = node.target;
        while (to.kind === 'arrayItem') to = to.array;
        if (to.kind === 'variableRef') this.add(to.variable, of(node.value));
        if (to.kind === 'fieldRef') this.add(to.field, of(node.value));
        break;
      }
      case 'return':
        if (node.value && method) this.add(method, of(node.value));
        break;
      case 'call':
      case 'functionCall':
        if (node.callee.kind === 'user')
          for (const [input, value] of Object.entries({ ...node.args, ...node.details }))
            this.add(input as NodeId, of(value));
        break;
      case 'listener': {
        // What an event was about is one of the things it was told of, or anything if it wasn't.
        const told = Object.values({ ...node.args, ...node.details }).flatMap((e) => [...of(e)]);
        const any = told.length > 0 ? told : this.anyIn(type);
        for (const p of node.params) this.add(p.id, any);
        break;
      }
    }
    const inside = node.kind === 'method' ? node.id : method;
    for (const child of childrenOf(node)) this.flow(child.node, type, inside);
  }

  private anyIn(type: TypeDecl): Item[] {
    const mine = this.scenesOf(type);
    return (mine.length > 0 ? mine : this.scenes).flatMap(itemsOf);
  }

  /** What an expression in `type`'s code can be. Empty for a number, and for code never reached. */
  of(e: Expression, type: TypeDecl): Items {
    const all = (...lists: Iterable<Item>[]): Items =>
      new Map(lists.flatMap((list) => [...list].map((i) => [keyOf(i), i] as const)));
    switch (e.kind) {
      case 'this':
        return this.held.get(type.id) ?? new Map();
      case 'fieldRef':
        return this.held.get(e.field) ?? new Map();
      case 'variableRef':
        return this.held.get(e.variable) ?? new Map();
      case 'arrayOf':
        return all(...e.items.map((i) => this.of(i, type).values()));
      case 'arrayItem':
        return this.of(e.array, type);
      case 'functionCall': {
        if (e.callee.kind === 'user') return this.held.get(e.callee.method) ?? new Map();
        if (e.callee.name === 'getJoint' || e.callee.name === 'getJointChain')
          return all(
            [...this.of(e.target, type).values()].filter(hasJoints).map((i) => ({
              ...i,
              joint: true,
            })),
          );
        return e.callee.name === 'getVehicle' ? all(this.anyIn(type)) : new Map();
      }
      default:
        return new Map();
    }
  }
}

const setUpOf = (i: Item) => i.scene.setup.objects.find((o) => o.id === i.object);

const hasJoints = (i: Item): boolean => {
  const cls = setUpOf(i)?.class;
  return cls !== undefined && isKindOf(cls as ApiClass, 'JointedModel');
};

/** How far a thing is ever turned from how its set-up has it. */
type Turned = 'never' | 'level' | 'anyhow';

const storyCall = (node: AstNode): (Call & { readonly name: string }) | null =>
  node.kind === 'call' && node.callee.kind === 'story' ? { ...node, name: node.callee.name } : null;

/**
 * Visits every node, with the type it's in and whether it's on. What's switched off, or inside
 * something that is, does nothing.
 */
function eachNode(
  program: Program,
  visit: (node: AstNode, type: TypeDecl, on: boolean) => void,
): void {
  const go = (node: AstNode, type: TypeDecl, above: boolean) => {
    const on = above && !('enabled' in node && node.enabled === false);
    visit(node, type, on);
    for (const child of childrenOf(node)) go(child.node, type, on);
  };
  for (const type of program.types) go(type, type, true);
}

/** A block that turns something, and whether only to the left and right. */
interface Turning {
  readonly block: NodeId;
  readonly how: Exclude<Turned, 'never'>;
}

/** Every block that turns each thing. */
function turnings(program: Program, values: Values): ReadonlyMap<string, readonly Turning[]> {
  const found = new Map<string, Turning[]>();
  const mark = (items: Items, turning: Turning) => {
    for (const [key, item] of items)
      if (!item.joint) found.set(key, [...(found.get(key) ?? []), turning]);
  };
  eachNode(program, (node, type, on) => {
    const call = on ? storyCall(node) : null;
    if (!call) return;
    // Something picked up goes round with the hand.
    if (call.name === 'pickUp')
      for (const e of Object.values(call.args))
        mark(values.of(e, type), { block: node.id, how: 'anyhow' });
    if (NEVER_TURNS.has(call.name)) return;
    const way = call.args['direction'];
    const level =
      TURNS_LEVEL.has(call.name) ||
      (call.name === 'turn' &&
        way?.kind === 'enum' &&
        (way.value === 'left' || way.value === 'right'));
    mark(values.of(call.target, type), { block: node.id, how: level ? 'level' : 'anyhow' });
  });
  return found;
}

const LOOPS: ReadonlySet<string> = new Set(['count', 'while', 'forEach', 'eachTogether']);

/**
 * Whether `later` can only run once `block` has: it's further down the same list of blocks, in a
 * scene's own code, which runs once, and in no loop. Anything else might come first.
 */
function onlyAfter(
  later: NodeId,
  block: NodeId,
  index: ReturnType<typeof indexProgram>,
  once: ReadonlySet<NodeId>,
): boolean {
  const upFrom = (id: NodeId) => {
    const up = [];
    for (let at = index.get(id); at; at = at.parent ? index.get(at.parent) : undefined) up.push(at);
    return up;
  };
  const mine = upFrom(block);
  for (const theirs of upFrom(later)) {
    const beside = mine.findIndex((at) => at.parent === theirs.parent && at.slot === theirs.slot);
    if (beside < 0) continue;
    const { key } = mine[beside]!;
    const above = mine.slice(beside + 1).map((at) => at.node);
    return (
      typeof key === 'number' &&
      typeof theirs.key === 'number' &&
      theirs.key > key &&
      above[0]?.kind !== 'doTogether' &&
      !above.some((node) => LOOPS.has(node.kind)) &&
      above.some((node) => once.has(node.id))
    );
  }
  return false;
}

const isLevel = (q: Quat) => Math.abs(q.x) < 1e-6 && Math.abs(q.z) < 1e-6;

/** The part of `target`'s own axis `axis` that's along the same axis of `thing`: 1, or -1 if mirrored. */
function along(axis: 'x' | 'y' | 'z', thing: Quat, target: Quat): number {
  const { x, y, z, w } = {
    // How the thing is turned from the target: the target's way undone, then the thing's.
    w: target.w * thing.w + target.x * thing.x + target.y * thing.y + target.z * thing.z,
    x: target.w * thing.x - target.x * thing.w - target.y * thing.z + target.z * thing.y,
    y: target.w * thing.y + target.x * thing.z - target.y * thing.w - target.z * thing.x,
    z: target.w * thing.z - target.x * thing.y + target.y * thing.x - target.z * thing.w,
  };
  const off = { x: y * y + z * z, y: x * x + z * z, z: x * x + y * y }[axis];
  return 1 - (2 * off) / (w * w + x * x + y * y + z * z);
}

/** Which of the target's axes each relation goes along. */
const AXES: ReadonlyMap<string, 'x' | 'y' | 'z'> = new Map([
  ...(['leftOf', 'rightOf'] as const).map((r) => [r, 'x'] as const),
  ...(['above', 'below'] as const).map((r) => [r, 'y'] as const),
  ...(['inFrontOf', 'behind'] as const).map((r) => [r, 'z'] as const),
]);

/**
 * Models whose middle is on their own spot, so they're placed the same with either side first. Few
 * models are. The Owl and the Key puts this one beside the owl the other way round, and every film
 * made from that starter would say so for nothing.
 */
const SAME_BOTH_WAYS: ReadonlySet<unknown> = new Set(['sketchfab-history/Prop/brass-key']);

/**
 * Whether `place` can find `thing` at an angle to `target` that it counts now and didn't. `turned`
 * is how far something may have been turned by then.
 */
function atAnAngle(
  thing: Item,
  target: Item,
  relation: Expression | undefined,
  turned: (i: Item) => Turned,
): boolean {
  const facing = (i: Item): Quat | undefined =>
    (setUpOf(i) ?? i.scene.setup.markers.find((m) => m.id === i.object))?.transform.rotation;
  const [a, b] = [facing(thing), facing(target)];
  if (!a || !b) return false;
  const how = [thing, target].map(turned);
  const axes = relation?.kind === 'enum' ? [AXES.get(relation.value)] : (['x', 'y', 'z'] as const);
  const same = SAME_BOTH_WAYS.has(setUpOf(thing)?.model);
  return axes.some((axis) => {
    if (axis === undefined) return true;
    // Above and below, only something tipped or rolled is a different height.
    if (axis === 'y' && isLevel(a) && isLevel(b)) return how.includes('anyhow');
    if (how.some((h) => h !== 'never')) return true;
    const by = along(axis, a, b);
    return (same ? Math.abs(by) : by) < 1 - 1e-6;
  });
}

/** The other way for an amount: the same number of turns, backwards. */
function negative(amount: Expression, mint: () => NodeId): Expression {
  if (amount.kind === 'number' || amount.kind === 'wholeNumber')
    return { ...amount, value: -amount.value || 0 };
  const left: Expression = { id: mint(), kind: 'wholeNumber', value: 0 };
  return { id: mint(), kind: 'arithmetic', op: 'subtract', left, right: amount };
}

/**
 * The program with every `turn` and `roll` of a joint that was turned round looking as it did, and
 * what may look different. The program it's given is given back if nothing needed changing.
 */
export function jointBlocksTheOtherWay(
  program: Program,
  scenes: readonly Scene[],
  turnedRound: TurnedRound,
): { readonly program: Program; readonly left: readonly LeftAsItWas[] } {
  // Nearly every film: nothing in it is about a joint, and nothing is placed.
  let any = false;
  walkProgram(program, (n) => {
    if (n.kind === 'functionCall' && n.callee.kind === 'story')
      any ||= n.callee.name === 'getJoint' || n.callee.name === 'getJointChain';
    if (n.kind === 'call' && n.callee.kind === 'story') any ||= n.callee.name === 'place';
  });
  if (!any) return { program, left: [] };

  const values = new Values(program, scenes);
  const changes = new Map<NodeId, Call>();
  const left = new Map<string, LeftAsItWas>();
  const say = (items: Iterable<Item>, why: LeftAsItWas['why']) => {
    for (const { scene, object } of items)
      left.set(`${scene.id}/${object}/${why}`, { scene: scene.id, object, why });
  };
  const roundOf = (i: Item) => {
    const model = setUpOf(i)?.model;
    return model === undefined ? false : turnedRound(model);
  };
  const mint = idMinter(program, sameEachTime(0x6a6f696e));

  // Blocks that are switched off are changed too, or they'd go the other way once switched on.
  eachNode(program, (node, type, on) => {
    const call = storyCall(node);
    if (!call || !Object.hasOwn(SWAPPED, call.name)) return;
    const turns = [...values.of(call.target, type).values()].map((item) => ({
      item,
      round: item.joint && roundOf(item),
    }));
    const some = (round: boolean | null) =>
      turns.filter((t) => t.round === round).map((t) => t.item);
    if (some(false).length === turns.length) return;
    if (some(true).length < turns.length) {
      const unknown = some(null);
      if (on)
        say(
          unknown.length > 0 ? unknown : some(true),
          unknown.length > 0 ? 'unknownModel' : 'twoKinds',
        );
      return;
    }
    const { direction, amount } = call.args;
    const args = (changed: Args) =>
      changes.set(node.id, { ...(node as Call), args: { ...call.args, ...changed } });
    if (direction?.kind === 'enum') {
      const ways = SWAPPED[call.name]!;
      // A film's file comes from anywhere, so its way may be any word, "constructor" too.
      if (Object.hasOwn(ways, direction.value))
        args({ direction: { ...direction, value: ways[direction.value]! } });
    } else if (call.name === 'roll' && amount) args({ amount: negative(amount, mint) });
    // A worked-out turn may be to the left or right too, which always went the right way.
    else if (on) say(some(true), 'workedOut');
  });

  const index = indexProgram(program);
  const turning = turnings(program, values);
  // A scene's own code runs once, unless a block of the learner's calls it.
  const once = new Set(scenes.map((s) => s.method));
  eachNode(program, (n) => {
    if ((n.kind === 'call' || n.kind === 'functionCall') && n.callee.kind === 'user')
      once.delete(n.callee.method);
  });
  eachNode(program, (node, type, isOn) => {
    const call = isOn ? storyCall(node) : null;
    if (!call || !AIMED_BLOCKS.has(call.name)) return;
    const on = [...values.of(call.target, type).values()];
    if (call.name === 'pointAt')
      say(
        on.filter((i) => i.joint && roundOf(i) !== false),
        'jointPoints',
      );
    const target = call.args['target'];
    if (!target) return;
    const at = [...values.of(target, type).values()];
    say(
      at.filter((i) => i.joint),
      'aimedAtJoint',
    );
    if (call.name !== 'place') return;
    const relation = call.args['spatialRelation'];
    const turned = (i: Item): Turned => {
      const by = (turning.get(keyOf(i)) ?? []).filter(
        (t) => !onlyAfter(t.block, node.id, index, once),
      );
      if (by.some((t) => t.how === 'anyhow')) return 'anyhow';
      return by.length > 0 ? 'level' : 'never';
    };
    say(
      on.filter((thing) =>
        at.some(
          (i) => !i.joint && i.scene === thing.scene && atAnAngle(thing, i, relation, turned),
        ),
      ),
      'placedAtAngle',
    );
  });

  if (changes.size === 0) return { program, left: [...left.values()] };
  const change = <T extends AstNode>(node: T): T =>
    mapChildren((changes.get(node.id) as T | undefined) ?? node, change);
  return {
    program: { ...program, types: program.types.map(change) },
    left: [...left.values()],
  };
}
