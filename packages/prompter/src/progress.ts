/**
 * Plan only's ticks (`docs/spec/04-prompter.md` section 6.6, WP13.9): which steps of a plan the
 * learner's own building matches, by the rule a build is held to (6.4). The learner builds every
 * block; code ticks a step off when one matches it. Pure: the runner gives it the scene as it is.
 */
import type { Expression, ListenerDecl, NodeId, Statement, TypeDecl } from '@storystage/ast';
import type { SceneObjectSetup } from '@storystage/story-api';
import { turnOf } from '@storystage/production';
import { classOfType, findEntry, type ApiClass } from '@storystage/story-api';
import { defaultText, onlyInput, type OwnMove } from './own-moves.ts';
import { asks, isDecision } from './decisions.ts';
import { targetOf, type PlanStep } from './plans.ts';
import { heldBy } from './repeats.ts';
import { eventOf, holderOf } from './shape.ts';
import { listText, paintName, plainText } from './values.ts';

/** What the ticks are worked out against: the scene now, and what counts as the learner's. */
export interface ProgressWorld {
  /** The scene's class in the program: its fields, methods and listeners. */
  readonly type: TypeDecl;
  /** An object's class, by its name in the scene (`this` is the scene). */
  readonly classOf: (name: string) => ApiClass | null;
  /** The scene's set-up objects, for `add` and `change` steps. */
  readonly objects: readonly SceneObjectSetup[];
  /** Script lines by id, with their words. */
  readonly lines: ReadonlyMap<string, string>;
  /**
   * Whether a block is the learner's work for this plan: added since the plan was shown, or
   * linked to its frame. Given the block and the blocks around it, innermost last.
   */
  readonly counts: (id: NodeId, around: readonly NodeId[]) => boolean;
  /** Whether the scene is set up from its storyboard card, with nothing left to add. */
  readonly staged: boolean;
  /** One of the learner's procedures, by its id, as it is now (section 6.9). */
  readonly move?: (id: NodeId) => OwnMove | null;
  /** For each step, the learner's procedure it means, fixed when it was shown or changed. */
  readonly meant?: readonly (NodeId | null)[];
  /** The scene's script method, where a step before the plan's first when step goes (6.10). */
  readonly script?: NodeId;
  /** Whether a listener is the event a when step describes (6.10). Without it, any of its kind. */
  readonly listenerFits?: (step: PlanStep, listener: ListenerDecl) => boolean;
}

/** A call in the scene, with what a step is matched by. */
interface Found {
  readonly id: NodeId;
  readonly target: string;
  readonly procedure: string;
  /** The learner's procedure it calls, or null for a Story API block. */
  readonly move: OwnMove | null;
  readonly values: ReadonlyMap<string, string>;
  readonly counts: readonly number[];
  readonly together: boolean;
  readonly mine: boolean;
  /** The method or listener it's in. */
  readonly root: NodeId;
  /** The if block it's in, and for which answer, or null for none. */
  readonly arm: Arm | null;
}

/** One of an if block's two lists. */
interface Arm {
  readonly id: NodeId;
  readonly part: 'then' | 'else';
}

/** An if block in the scene, with its question as a step gives one (section 6.13). */
interface Asked {
  readonly id: NodeId;
  readonly target: string;
  readonly question: string;
  readonly values: ReadonlyMap<string, string>;
  /** Whether its steps happen when the answer is yes. */
  readonly is: boolean;
  readonly mine: boolean;
  readonly root: NodeId;
  readonly arm: Arm | null;
}

/**
 * Two values the same, as a step and a block give them: numbers by value ("2" is "2.0"), lists
 * by their items ("owl,cat" is "owl, cat"), and paints with or without their type
 * ("ModelPaint.original" is "original").
 */
function same(a: string, b: string): boolean {
  if (a === b || (a.includes(',') && listText(a) === listText(b))) return true;
  if (paintName(a) === paintName(b)) return true;
  const x = Number(a);
  const y = Number(b);
  return a.trim() !== '' && b.trim() !== '' && Number.isFinite(x) && x === y;
}

/** A count block in the scene: its times, and whether it's the learner's work for this plan. */
interface Loop {
  readonly id: NodeId;
  readonly times: number;
  readonly mine: boolean;
  readonly root: NodeId;
  readonly arm: Arm | null;
}

function calls(world: ProgressWorld, loops: Loop[] = [], questions: Asked[] = []): Found[] {
  const fields = new Map(world.type.fields.map((f) => [f.id, f.name] as const));
  const found: Found[] = [];
  const visit = (
    body: readonly Statement[],
    around: readonly NodeId[],
    counts: readonly number[],
    together: boolean,
    arm: Arm | null = null,
  ): void => {
    for (const s of body) {
      const here = [...around, s.id];
      switch (s.kind) {
        case 'call': {
          const target = plainText(s.target, fields);
          if (target === null) break;
          const values = new Map<string, string>();
          const put = (name: string, e: Expression | null | undefined) => {
            const v = e ? plainText(e, fields) : null;
            if (v !== null) values.set(name, v);
          };
          let procedure: string;
          let move: OwnMove | null = null;
          if (s.callee.kind === 'story') {
            procedure = s.callee.name;
            for (const [name, e] of [...Object.entries(s.args), ...Object.entries(s.details)])
              put(name, e);
          } else {
            move = world.move?.(s.callee.method) ?? null;
            if (!move) break;
            procedure = move.method.name;
            // An input left out, as the editors' new blocks do for one with a default, is its default.
            for (const input of move.inputs) {
              const given = s.args[input.id];
              if (given) put(input.name, given);
              else {
                const fallback = defaultText(move, input, target, world.type);
                if (fallback !== null) values.set(input.name, fallback);
              }
            }
          }
          found.push({
            id: s.id,
            target,
            procedure,
            move,
            values,
            counts,
            together,
            mine: world.counts(s.id, around),
            root: around[0]!,
            arm,
          });
          break;
        }
        case 'count': {
          const times = s.times.kind === 'wholeNumber' || s.times.kind === 'number';
          if (times)
            loops.push({
              id: s.id,
              times: (s.times as { value: number }).value,
              mine: world.counts(s.id, around),
              root: around[0]!,
              arm,
            });
          visit(
            s.body,
            here,
            times ? [...counts, (s.times as { value: number }).value] : counts,
            together,
            arm,
          );
          break;
        }
        case 'doTogether':
          visit(s.body, here, counts, true, arm);
          break;
        case 'doInOrder':
        case 'while':
        case 'forEach':
        case 'eachTogether':
          visit(s.body, here, counts, together, arm);
          break;
        case 'if':
          questions.push(
            ...question(s.condition, fields).map((q) => ({
              ...q,
              id: s.id,
              mine: world.counts(s.id, around),
              root: around[0]!,
              arm,
            })),
          );
          visit(s.then, here, counts, together, { id: s.id, part: 'then' });
          visit(s.else, here, counts, together, { id: s.id, part: 'else' });
          break;
        default:
          break;
      }
    }
  };
  for (const m of world.type.methods) visit(m.body, [m.id], [], false);
  for (const l of world.type.listeners) visit(l.body, [l.id], [], false);
  return found;
}

/** A Story API question as a step gives one, or none for a condition no step can ask yet. */
function question(
  condition: Expression,
  fields: ReadonlyMap<NodeId, string>,
): Pick<Asked, 'target' | 'question' | 'values' | 'is'>[] {
  let is = true;
  let e = condition;
  for (; e.kind === 'not'; e = e.value) is = !is;
  if (e.kind !== 'functionCall' || e.callee.kind !== 'story') return [];
  const target = plainText(e.target, fields);
  if (target === null) return [];
  const values = new Map<string, string>();
  for (const [name, value] of Object.entries(e.args)) {
    const plain = plainText(value, fields);
    if (plain === null) return [];
    values.set(name, plain);
  }
  return [{ target, question: e.callee.name, values, is }];
}

/** Whether an if block asks a decision's question, with the same answer (section 6.13). */
function asksIt(step: PlanStep, asked: Asked): boolean {
  if (asked.target !== step.actor || asked.question !== step.action) return false;
  const is = step.details.find((d) => d.name === 'is')?.value !== 'false';
  if (asked.is !== is) return false;
  const target = targetOf(step);
  return [...asked.values].every(([name, value]) => {
    const shown = step.details.find((d) => d.name === name)?.value ?? target;
    return same(value, shown);
  });
}

/**
 * Whether a call does what a `do` step says, by the rule a build is held to (6.4, 6.3). A step
 * inside a repeat (6.8) must be inside a count with the repeat's times (`within`).
 */
function matches(
  step: PlanStep,
  meant: NodeId | null,
  call: Found,
  world: ProgressWorld,
  within?: number,
): boolean {
  // The learner's own is matched by id, and still by its name; a built-in only by a built-in.
  if ((call.move?.method.id ?? null) !== meant) return false;
  if (within !== undefined && !call.counts.includes(within)) return false;
  if (call.target !== step.actor || call.procedure !== step.action) return false;
  for (const d of step.details) {
    const v = call.values.get(d.name);
    if (v === undefined || !same(v, d.value)) return false;
  }
  const target = targetOf(step);
  if (target !== '' && ![...call.values.values()].includes(target)) return false;
  // A line's words are a built-in's `text`, or the learner's only text input, whatever its name.
  const worded = call.move ? onlyInput(call.move, 'text')?.name : 'text';
  if (step.line !== '' && worded !== undefined) {
    const words = world.lines.get(step.line);
    if (words === undefined || call.values.get(worded) !== words) return false;
  }
  if (call.move) {
    const targeted = target === '' ? undefined : onlyInput(call.move, 'object')?.name;
    for (const input of call.move.inputs) {
      if (step.details.some((d) => d.name === input.name)) continue;
      if (step.line !== '' && input.name === worded) continue;
      if (input.name === targeted && call.values.get(input.name) === target) continue;
      return false;
    }
  }
  // The block's own settings a step left out are its object and words, filled by target and line.
  const cls = world.classOf(step.actor);
  const entry = cls && !call.move ? findEntry(cls, step.action) : undefined;
  if (entry)
    for (const p of entry.params) {
      if (step.details.some((d) => d.name === p.name)) continue;
      if (p.name === 'text' && step.line !== '') continue;
      // The target is the block's own object, not just any value the block holds.
      if (classOfType(p.type) !== null && target !== '' && call.values.get(p.name) === target)
        continue;
      return false;
    }
  if (step.repeat > 1 && !call.counts.includes(step.repeat)) return false;
  if (step.together && !call.together) return false;
  return true;
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
/** Two turns the same, round the circle: 0 and just under 1 are the same way. */
const sameTurn = (a: number, b: number) => {
  const d = (((a - b) % 1) + 1) % 1;
  return Math.min(d, 1 - d) < 1e-5;
};

/** Whether an object starts as a `change` step says. */
function starts(step: PlanStep, world: ProgressWorld): boolean {
  const o = world.objects.find((x) => x.id === step.actor);
  const value = step.details.find((d) => d.name === step.action || d.name === 'value')?.value;
  if (!o || value === undefined) return false;
  const n = Number(value);
  switch (step.action) {
    case 'position': {
      const [x, y, z] = value.split(',').map((p) => Number(p));
      const at = o.transform.position;
      return [x, y, z].every(Number.isFinite) && near(at.x, x!) && near(at.y, y!) && near(at.z, z!);
    }
    case 'turn_degrees':
      // Its turn about the vertical, whatever its tilt (a spotlight's, or one from an Alice world).
      return Number.isFinite(n) && sameTurn(turnOf(o.transform.rotation), n / 360);
    case 'scale':
      return Number.isFinite(n) && near(o.transform.scale.x, n);
    case 'paint':
      return o.paint === value;
    case 'opacity':
      return Number.isFinite(n) && near(o.opacity ?? 1, n);
    case 'vehicle':
      return (o.vehicle ?? null) === (value === 'scene' ? null : value);
    // A light's own values: only one its item doesn't have is kept, so that's all this can see.
    case 'brightness':
    case 'reach':
      return Number.isFinite(n) && near(o.light?.[step.action] ?? NaN, n);
    case 'colour':
      return o.light?.colour === value;
    default:
      return false;
  }
}

function listens(
  step: PlanStep,
  listeners: readonly ListenerDecl[],
  world: ProgressWorld,
): NodeId[] {
  return listeners
    .filter(
      (l) =>
        l.event === step.action &&
        world.counts(l.id, []) &&
        (world.listenerFits?.(step, l) ?? true),
    )
    .map((l) => l.id);
}

/**
 * Which steps are done, one flag a step. Each block, and each listener, ticks one step, in plan
 * order, so two steps that are the same need two blocks.
 */
export function stepsDone(steps: readonly PlanStep[], world: ProgressWorld): boolean[] {
  const loops: Loop[] = [];
  const questions: Asked[] = [];
  const mine = calls(world, loops, questions).filter((c) => c.mine);
  const held = heldBy(steps);
  const used = new Set<NodeId>();
  const chosen = new Map<number, NodeId>();
  const take = (ids: readonly NodeId[], at?: number): boolean => {
    const id = ids.find((i) => !used.has(i));
    if (id === undefined) return false;
    used.add(id);
    if (at !== undefined) chosen.set(at, id);
    return true;
  };
  // A step is ticked by a block in its own place: the script before the first when step, and a
  // when step's listener after it (6.10). Without the script's id, anywhere, as before.
  const inPlace = (i: number, root: NodeId) => {
    const event = eventOf(steps, i);
    if (event < 0) return world.script === undefined || root === world.script;
    return chosen.get(event) === root;
  };
  // In a plan with a decision, a step is ticked only by a block in the list it belongs in: the
  // answer it's for, or, for a step of no decision, none (6.13).
  const decides = steps.some(isDecision);
  const inList = (i: number, arm: Arm | null) => {
    if (!decides) return true;
    let holder = holderOf(steps, i);
    // A step together with others is where the group's first is.
    if (holder.kind === 'group') holder = holderOf(steps, holder.of);
    if (holder.kind !== 'then' && holder.kind !== 'else') return arm === null;
    const block = chosen.get(holder.of);
    return arm !== null && arm.id === block && arm.part === holder.kind;
  };
  const done = steps.map((step, i) => {
    const holder = held[i];
    const within =
      holder === null || holder === undefined || isDecision(steps[holder]!)
        ? undefined
        : steps[holder]!.repeat;
    switch (step.kind) {
      case 'do':
        return take(
          mine
            .filter((c) => inPlace(i, c.root) && inList(i, c.arm))
            .filter((c) => matches(step, world.meant?.[i] ?? null, c, world, within))
            .map((c) => c.id),
        );
      case 'add':
        return world.objects.some(
          (o) => o.id === step.actor && typeof o.model === 'string' && o.model === step.action,
        );
      case 'change':
        return starts(step, world);
      case 'when':
        return take(listens(step, world.type.listeners, world), i);
      case 'stage':
        return world.staged;
      case 'if':
      case 'otherwise':
        // The learner's own if with its question, in the else of the one above it for an
        // "Otherwise, if". A plain one has no block: it's ticked below.
        return (
          asks(step) &&
          take(
            questions
              .filter((q) => q.mine && inPlace(i, q.root) && inList(i, q.arm) && asksIt(step, q))
              .map((q) => q.id),
            i,
          )
        );
      case 'repeat':
        // A count of the learner's with the repeat's times (6.8); each count ticks one repeat.
        return take(
          loops
            .filter(
              (l) => l.mine && l.times === step.repeat && inPlace(i, l.root) && inList(i, l.arm),
            )
            .map((l) => l.id),
        );
    }
  });
  // A plain otherwise is ticked with any of its steps, as only they show it's there.
  return done.map((d, i) =>
    isDecision(steps[i]!) && !asks(steps[i]!) ? done.some((x, j) => x && held[j] === i) : d,
  );
}
