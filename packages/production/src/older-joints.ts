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
  walkProgram,
  type Args,
  type AstNode,
  type Call,
  type Expression,
  type Location,
  type NodeId,
  type Program,
  type TypeDecl,
} from '@storystage/ast';
import { isKindOf, type ApiClass, type Quat } from '@storystage/story-api';
import { sameEachTime } from './same-each-time.ts';
import type { LeftAsItWas, TurnedRound } from './turned-round.ts';
import type { Scene } from './types.ts';

/**
 * Something of a scene that a value can be: a set-up object, a marker or the camera, or a joint of
 * an object. It has its set-up with it, as looking for one goes through the whole cast.
 */
interface Item {
  readonly scene: Scene;
  readonly object: string;
  readonly joint: boolean;
  /** Its set-up, for an object. */
  readonly setUp: Scene['setup']['objects'][number] | null;
  /** Which way its set-up has it. */
  readonly facing: Quat;
  readonly camera: boolean;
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
  // What rides turns with what it's on: `carriers` sees to that.
  'setVehicle',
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

/** Every thing a set-up has that a block can be about, but the camera. */
const itemsOf = (scene: Scene): Item[] => [
  ...scene.setup.objects.map((o) => ({
    ...{ scene, object: o.id as string, joint: false, camera: false },
    ...{ setUp: o, facing: o.transform.rotation },
  })),
  ...scene.setup.markers.map((m) => ({
    ...{ scene, object: m.id, joint: false, camera: false },
    ...{ setUp: null, facing: m.transform.rotation },
  })),
];

/** The scene's camera, which goes by this name in every scene. */
const cameraOf = (scene: Scene): Item => ({
  ...{ scene, object: 'camera', joint: false, camera: true },
  ...{ setUp: null, facing: scene.setup.camera.transform.rotation },
});

const keyOf = (i: Item) => `${i.scene.id}/${i.joint ? 'joint' : 'thing'}/${i.object}`;
type Items = ReadonlyMap<string, Item>;

/** Thrown to stop the work on a film nobody would have made by hand (`Effort`). */
class TooMuch extends Error {}

/**
 * How much work the step may do. A film's file comes from anywhere, and one made to be slow would
 * freeze the studio as it opens. The largest film we have uses under a hundredth of this.
 */
class Effort {
  private left = MOST_WORK;

  spend(work: number): void {
    this.left -= work;
    if (this.left < 0) throw new TooMuch();
  }
}
const MOST_WORK = 1_000_000;

/** Somewhere a value goes: a variable, an input, a list or an answer, and what's put in it. */
interface Handing {
  readonly to: NodeId;
  readonly from: Expression;
  readonly type: TypeDecl;
}

/**
 * What every value in the program can be, of the things in the scenes. It goes by what's ever put
 * in each variable, input, list and answer, in any order, so it can hold too much but never too
 * little. When one gains something, only what's handed on from it is looked at again.
 */
class Values {
  private readonly held = new Map<NodeId, Map<string, Item>>();
  private readonly types: ReadonlyMap<NodeId, TypeDecl>;
  private readonly handings: Handing[] = [];
  /** Each event's values, and what it was told of. */
  private readonly events: { to: readonly NodeId[]; told: Expression[]; type: TypeDecl }[] = [];

  private readonly scenes: readonly Scene[];
  private readonly effort: Effort;

  constructor(program: Program, scenes: readonly Scene[], effort: Effort) {
    this.scenes = scenes;
    this.effort = effort;
    this.types = new Map(program.types.map((t) => [t.id, t]));
    for (const type of program.types) this.things(type);
    for (const type of program.types) this.collect(type, type, null);
    this.settle();
    // An event told of nothing known can be about anything in its scene.
    for (const { to, told, type } of this.events)
      if (told.every((e) => this.of(e, type).size === 0))
        for (const id of to) this.add(id, this.anyIn(type));
    this.settle();
  }

  /** Hands everything on until nothing gains anything. */
  private settle(): void {
    const readers = new Map<NodeId, Handing[]>();
    for (const h of this.handings)
      this.of(h.from, h.type, (at) => {
        const already = readers.get(at);
        if (already) already.push(h);
        else readers.set(at, [h]);
      });
    // A set gives what's added to it as it's gone through, so this ends when nothing's waiting.
    const waiting = new Set(this.handings);
    for (const h of waiting) {
      waiting.delete(h);
      if (this.add(h.to, this.of(h.from, h.type).values()))
        for (const next of readers.get(h.to) ?? []) waiting.add(next);
    }
  }

  /** The scenes whose code a type is. None for a class of the learner's own. */
  scenesOf(type: TypeDecl): readonly Scene[] {
    return this.scenes.filter((s) => type.methods.some((m) => m.id === s.method));
  }

  /** A scene's fields hold its things, by name; and a class of the learner's own is `this`. */
  private things(type: TypeDecl): void {
    for (const scene of this.scenesOf(type)) {
      const by = new Map([cameraOf(scene), ...itemsOf(scene)].map((i) => [i.object, i]));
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

  /** Whether it gained anything. */
  private add(at: NodeId, items: Iterable<Item>): boolean {
    let held = this.held.get(at);
    if (!held) this.held.set(at, (held = new Map()));
    const before = held.size;
    for (const item of items) held.set(keyOf(item), item);
    return held.size > before;
  }

  /** Finds everywhere a value is handed on. `method` is where a `return` goes. */
  private collect(node: AstNode, type: TypeDecl, method: NodeId | null): void {
    const hand = (to: NodeId, from: Expression) => this.handings.push({ to, from, type });
    switch (node.kind) {
      case 'field':
        if (node.initial) hand(node.id, node.initial);
        break;
      case 'parameter':
        if (node.default) hand(node.id, node.default);
        break;
      case 'local':
        hand(node.id, node.value);
        break;
      case 'forEach':
      case 'eachTogether':
        hand(node.item.id, node.items);
        break;
      case 'assign': {
        let to = node.target;
        while (to.kind === 'arrayItem') to = to.array;
        if (to.kind === 'variableRef') hand(to.variable, node.value);
        if (to.kind === 'fieldRef') hand(to.field, node.value);
        break;
      }
      case 'return':
        if (node.value && method) hand(method, node.value);
        break;
      case 'call':
      case 'functionCall':
        if (node.callee.kind === 'user')
          for (const [input, value] of Object.entries({ ...node.args, ...node.details }))
            hand(input as NodeId, value);
        break;
      case 'listener': {
        // What an event was about is one of the things it was told of.
        const told = Object.values({ ...node.args, ...node.details });
        const to = node.params.map((p) => p.id);
        for (const id of to) for (const e of told) hand(id, e);
        this.events.push({ to, told, type });
        break;
      }
    }
    const inside = node.kind === 'method' ? node.id : method;
    for (const child of childrenOf(node)) this.collect(child.node, type, inside);
  }

  private anyIn(type: TypeDecl): Item[] {
    const mine = this.scenesOf(type);
    const any = (mine.length > 0 ? mine : this.scenes).flatMap(itemsOf);
    this.effort.spend(this.scenes.length + any.length);
    return any;
  }

  /**
   * What an expression in `type`'s code can be. Empty for a number, and for code never reached.
   * `reads` is told of everything it goes by.
   */
  of(e: Expression, type: TypeDecl, reads?: (at: NodeId) => void): Items {
    const all = (...lists: Iterable<Item>[]): Items => {
      const items = lists.flatMap((list) => [...list]);
      this.effort.spend(items.length);
      return new Map(items.map((i) => [keyOf(i), i] as const));
    };
    const what = (at: NodeId): Items => {
      reads?.(at);
      const held = this.held.get(at) ?? new Map<string, Item>();
      this.effort.spend(1 + held.size);
      return held;
    };
    switch (e.kind) {
      case 'this':
        return what(type.id);
      case 'fieldRef':
        return what(e.field);
      case 'variableRef':
        return what(e.variable);
      case 'arrayOf':
        return all(...e.items.map((i) => this.of(i, type, reads).values()));
      case 'arrayItem':
        return this.of(e.array, type, reads);
      case 'functionCall': {
        if (e.callee.kind === 'user') return what(e.callee.method);
        if (e.callee.name === 'getJoint' || e.callee.name === 'getJointChain')
          return all(
            [...this.of(e.target, type, reads).values()].filter(hasJoints).map((i) => ({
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

const hasJoints = (i: Item): boolean => {
  const cls = i.setUp?.class;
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
      if (!item.joint) {
        const already = found.get(key);
        if (already) already.push(turning);
        else found.set(key, [turning]);
      }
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

/**
 * What each thing may be riding, at any time: as its set-up has it, and by any block that's on. It
 * goes round with whatever that is, and with whatever that rides in turn.
 */
function carriers(
  program: Program,
  scenes: readonly Scene[],
  values: Values,
  effort: Effort,
): ReadonlyMap<string, ReadonlyMap<string, Item>> {
  const found = new Map<string, Map<string, Item>>();
  const ride = (rider: Item, carrier: Item) => {
    // On somebody's joint is on them. A click's object may be of another scene.
    if (rider.joint || rider.scene !== carrier.scene) return;
    const whole = { ...carrier, joint: false };
    const already = found.get(keyOf(rider));
    if (already) already.set(keyOf(whole), whole);
    else found.set(keyOf(rider), new Map([[keyOf(whole), whole]]));
  };
  for (const scene of scenes) {
    const by = new Map([cameraOf(scene), ...itemsOf(scene)].map((i) => [i.object, i]));
    for (const rider of by.values()) {
      const carrier = rider.setUp?.vehicle ? by.get(rider.setUp.vehicle) : undefined;
      if (carrier) ride(rider, carrier);
    }
  }
  eachNode(program, (node, type, on) => {
    const call = on ? storyCall(node) : null;
    const vehicle = call?.name === 'setVehicle' && call.args['vehicle'];
    if (!call || !vehicle) return;
    const riders = values.of(call.target, type);
    const onto = values.of(vehicle, type);
    effort.spend(riders.size * onto.size);
    for (const rider of riders.values()) for (const carrier of onto.values()) ride(rider, carrier);
  });
  return found;
}

const LOOPS: ReadonlySet<string> = new Set(['count', 'while', 'forEach', 'eachTogether']);

/** Where a node is, from its class down to it. */
type Path = readonly Location[];

/**
 * Whether what's at `later` can only run once what's at `block` has: it's further down the same
 * list of blocks, in a scene's own code, which runs once, and in no loop. Anything else might come
 * first.
 */
function onlyAfter(later: Path, block: Path, once: ReadonlySet<NodeId>): boolean {
  const apart = later.findIndex((at, i) => at.node !== block[i]?.node);
  const [a, b] = [later[apart], block[apart]];
  if (!a || !b || a.slot !== b.slot) return false;
  if (typeof a.key !== 'number' || typeof b.key !== 'number' || a.key < b.key) return false;
  const above = later.slice(0, apart).map((at) => at.node);
  return (
    above.at(-1)?.kind !== 'doTogether' &&
    !above.some((node) => LOOPS.has(node.kind)) &&
    above.some((node) => once.has(node.id))
  );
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
  const [a, b] = [thing.facing, target.facing];
  const how = [thing, target].map(turned);
  const axes = relation?.kind === 'enum' ? [AXES.get(relation.value)] : (['x', 'y', 'z'] as const);
  const same = SAME_BOTH_WAYS.has(thing.setUp?.model);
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
  try {
    return blocksTheOtherWay(program, scenes, turnedRound, new Effort());
  } catch (error) {
    if (!(error instanceof TooMuch)) throw error;
    // Too much to work out: nothing is changed, and every character that may bend another way is said.
    const left = scenes.flatMap(itemsOf).flatMap((i): LeftAsItWas[] => {
      const round = hasJoints(i) && turnedRound(i.setUp!.model);
      if (round === false) return [];
      const why = round === null ? 'unknownModel' : 'workedOut';
      return [{ scene: i.scene.id, object: i.object, why }];
    });
    return { program, left };
  }
}

function blocksTheOtherWay(
  program: Program,
  scenes: readonly Scene[],
  turnedRound: TurnedRound,
  effort: Effort,
): { readonly program: Program; readonly left: readonly LeftAsItWas[] } {
  // Nearly every film: nothing in it is about a joint, and nothing is placed.
  let any = false;
  walkProgram(program, (n) => {
    if (n.kind === 'functionCall' && n.callee.kind === 'story')
      any ||= n.callee.name === 'getJoint' || n.callee.name === 'getJointChain';
    if (n.kind === 'call' && n.callee.kind === 'story') any ||= n.callee.name === 'place';
  });
  if (!any) return { program, left: [] };

  const values = new Values(program, scenes, effort);
  const changes = new Map<NodeId, Call>();
  const left = new Map<string, LeftAsItWas>();
  const say = (items: Iterable<Item>, why: LeftAsItWas['why']) => {
    for (const { scene, object } of items)
      left.set(`${scene.id}/${object}/${why}`, { scene: scene.id, object, why });
  };
  const roundOf = (i: Item) => {
    const model = i.setUp?.model;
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
  const paths = new Map<NodeId, Path>();
  const pathTo = (id: NodeId): Path => {
    let path = paths.get(id);
    if (!path) {
      const up: Location[] = [];
      for (let at = index.get(id); at; at = at.parent ? index.get(at.parent) : undefined)
        up.push(at);
      paths.set(id, (path = up.reverse()));
      effort.spend(path.length);
    }
    return path;
  };
  const turning = turnings(program, values);
  const carrying = carriers(program, scenes, values, effort);
  /** Every block that may turn a thing: itself, or what it may ride, at any depth. */
  const turners = new Map<string, readonly Turning[]>();
  const turnersOf = (thing: Item): readonly Turning[] => {
    const already = turners.get(keyOf(thing));
    if (already) return already;
    const all: Turning[] = [...(turning.get(keyOf(thing)) ?? [])];
    // A map gives what's added to it as it's gone through, and each only once.
    const under = new Map(carrying.get(keyOf(thing)));
    for (const [key, carrier] of under) {
      // Something tipped that turns left or right tips what's on it.
      const upright = isLevel(carrier.facing);
      const more = turning.get(key) ?? [];
      const next = carrying.get(key);
      effort.spend(1 + more.length + (next?.size ?? 0));
      for (const t of more) all.push(upright ? t : { ...t, how: 'anyhow' });
      for (const [k, i] of next ?? []) if (!under.has(k)) under.set(k, i);
    }
    turners.set(keyOf(thing), all);
    return all;
  };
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
    // The one that goes there or faces it is the one that looks different, not the one whose joint
    // it is (S3). If nobody can tell which that is, the joint's owner is said instead.
    const joints = at.filter((i) => i.joint);
    const aimed = new Set(joints.map((i) => i.scene));
    const aiming = on.filter((i) => aimed.has(i.scene));
    say(aiming.length > 0 ? aiming : joints, 'aimedAtJoint');
    if (call.name !== 'place') return;
    const relation = call.args['spatialRelation'];
    const known = new Map<string, Turned>();
    const turned = (i: Item): Turned => {
      const key = keyOf(i);
      let how = known.get(key);
      if (how === undefined) {
        const all = turnersOf(i);
        const here = pathTo(node.id);
        effort.spend(all.length * here.length);
        const by = all.filter((t) => !onlyAfter(pathTo(t.block), here, once));
        how = by.some((t) => t.how === 'anyhow') ? 'anyhow' : by.length > 0 ? 'level' : 'never';
        known.set(key, how);
      }
      return how;
    };
    effort.spend(on.length * at.length);
    say(
      // The camera has no size, so it's placed as it was.
      on.filter(
        (thing) =>
          !thing.camera &&
          at.some(
            (i) => !i.joint && i.scene === thing.scene && atAnAngle(thing, i, relation, turned),
          ),
      ),
      'placedAtAngle',
    );
  });

  if (changes.size === 0) return { program, left: [...left.values()] };
  return {
    program: { ...program, types: program.types.map((type) => withChanges(type, changes)) },
    left: [...left.values()],
  };
}

/**
 * A node with these put in. What hasn't changed stays the same object, and each list is copied
 * once: `mapChildren` copies it for every block in it, which takes seconds on a very long one.
 */
function withChanges<T extends AstNode>(node: T, changes: ReadonlyMap<NodeId, AstNode>): T {
  const now = (changes.get(node.id) as T | undefined) ?? node;
  const slots = new Map<string, Map<string | number | null, AstNode>>();
  for (const { node: child, slot, key } of childrenOf(now)) {
    const next = withChanges(child, changes);
    if (next === child) continue;
    const already = slots.get(slot);
    if (already) already.set(key, next);
    else slots.set(slot, new Map([[key, next]]));
  }
  if (slots.size === 0) return now;
  const filled = [...slots].map(([slot, put]) => {
    const was = (now as unknown as Record<string, unknown>)[slot];
    if (Array.isArray(was)) return [slot, was.map((v, i) => put.get(i) ?? v)];
    if (put.has(null)) return [slot, put.get(null)];
    const entries = Object.entries(was as Args).map(([k, v]) => [k, put.get(k) ?? v]);
    return [slot, Object.fromEntries(entries)];
  });
  return { ...now, ...Object.fromEntries(filled) };
}
