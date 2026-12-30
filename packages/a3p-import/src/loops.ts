/**
 * Loops that would stop the film (9.6; spec 19, section 5.5). Alice lets a loop go round for ever
 * with nothing in it that takes time, as in "while true, if the cat is touching the dog…".
 * StoryStage stops a film at one (the runtime's `infinite_loop`), so the report says so when the
 * world is opened, not only when the film is played.
 *
 * It names a loop only when it's sure: one that can go round without taking any time, with nothing
 * in it that could change what it's waiting for. A loop it isn't sure of is left for Rehearse.
 *
 * A file can hold anything, so it can't be made to take long (S1's review of #1404): each of the
 * learner's blocks is worked out once, those it starts before it, and there's a limit on the whole.
 */
import {
  childrenOf,
  type AstNode,
  type Expression,
  type FunctionCall,
  type If,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
  type While,
  walkProgram,
} from '@storystage/ast';

/** The Story API's blocks that are over as soon as they start. Any other can take time. */
export const AT_ONCE: ReadonlySet<string> = new Set([
  'setVehicle',
  'setFromAboveLightColor',
  'setFromBelowLightColor',
  'setVerticalViewingAngle',
  'setValue',
]);

/** Blocks that end the scene, and so the loop. */
const ENDS_SCENE: ReadonlySet<string> = new Set(['goToScene', 'crossfade', 'fadeToBlack']);

/** Questions with another answer each time, or that wait for the viewer's. */
export const NEW_ANSWER = /^getRandom|FromUser$/;
export const isChance = (e: AstNode) => e.kind === 'randomNumber' || e.kind === 'randomItem';

type AnyCall = Extract<Statement, { kind: 'call' }> | FunctionCall;

const isZero = (e: Expression | undefined) =>
  (e?.kind === 'number' || e?.kind === 'wholeNumber') && e.value === 0;

const isTrue = (e: Expression) => e.kind === 'boolean' && e.value;

/** The sides of an `if` that can run: one of them, where its test is just true or false. */
const sidesOf = (s: If): readonly (readonly Statement[])[] =>
  s.condition.kind === 'boolean' ? [s.condition.value ? s.then : s.else] : [s.then, s.else];

/** Steps of work, after which it says no more. The most any of 54 real worlds took was 1,227. */
const MOST_WORK = 1_000_000;

/** Thrown at `MOST_WORK`, and caught in `endlessLoops`. */
class TooMuchWork extends Error {}

/** A loop that could stop the film, and where it is. */
export interface FoundLoop {
  readonly loop: While;
  readonly where: string;
}

/**
 * Every loop that could stop the film, in the order the program has them: one that can go round
 * without taking any time, and isn't getting to its end by itself. Alice's games watch for things
 * this way, as in "while the menu's open, do nothing". The import gives each a short wait
 * (`waitsAdded`): in one that would have been all right, a round is that much longer.
 *
 * In a program too big to look at in full, those it found before it stopped.
 */
export function endlessLoops(program: Program, mostWork = MOST_WORK): FoundLoop[] {
  let work = 0;
  const step = () => {
    if (++work > mostWork) throw new TooMuchWork();
  };

  const methods = new Map<NodeId, MethodDecl>();
  for (const t of program.types) for (const m of t.methods) methods.set(m.id, m);
  /** Every variable a block somewhere gives a value to. */
  const given = new Set<NodeId>();
  /**
   * Whether each block of the learner's always takes time. One that can start itself, or that
   * starts one that can, isn't here: it isn't sure of those.
   */
  const slow = new Map<NodeId, boolean>();
  const passing = new Map<Statement, boolean>();
  const waiting = new Map<AstNode, boolean>();

  /** Those that start nothing first, then those that start only them, and so on. */
  function workOutMethods() {
    const starts = new Map<NodeId, Set<NodeId>>();
    const startedBy = new Map<NodeId, NodeId[]>();
    for (const m of methods.values()) {
      const started = new Set<NodeId>();
      const find = (node: AstNode) => {
        step();
        if ((node.kind === 'call' || node.kind === 'functionCall') && node.callee.kind === 'user')
          if (methods.has(node.callee.method)) started.add(node.callee.method);
        for (const c of childrenOf(node)) find(c.node);
      };
      find(m);
      starts.set(m.id, started);
      for (const id of started) {
        const by = startedBy.get(id);
        if (by) by.push(m.id);
        else startedBy.set(id, [m.id]);
      }
    }
    const ready = [...starts].flatMap(([id, started]) => (started.size === 0 ? [id] : []));
    for (let id = ready.pop(); id !== undefined; id = ready.pop()) {
      slow.set(id, runs(methods.get(id)!.body));
      for (const by of startedBy.get(id) ?? []) {
        const left = starts.get(by)!;
        left.delete(id);
        if (left.size === 0) ready.push(by);
      }
    }
  }

  /** Whether a block, or one it starts, always takes time or leaves the loop. */
  function passes(s: Statement): boolean {
    const known = passing.get(s);
    if (known !== undefined) return known;
    step();
    const answer = s.enabled !== false && alwaysPasses(s);
    passing.set(s, answer);
    return answer;
  }
  function alwaysPasses(s: Statement): boolean {
    if (valuesOf(s).some((e) => waits(e))) return true;
    switch (s.kind) {
      case 'doInOrder':
      case 'doTogether':
      case 'eachTogether':
      case 'forEach':
        return anyPasses(s.body);
      case 'count':
        return !isZero(s.times) && anyPasses(s.body);
      case 'while':
        // One that may not go round at all is no help. One that always does is looked at itself.
        return isTrue(s.condition);
      case 'if':
        return sidesOf(s).every((side) => anyPasses(side));
      case 'call':
        return takesTime(s);
      case 'return':
        return true;
      default:
        return false;
    }
  }
  const anyPasses = (body: readonly Statement[]): boolean => body.some((s) => passes(s));

  function takesTime(call: AnyCall): boolean {
    if (call.callee.kind === 'story') {
      const { name } = call.callee;
      if (ENDS_SCENE.has(name)) return true;
      if (call.kind === 'functionCall') return NEW_ANSWER.test(name);
      return !AT_ONCE.has(name) && !isZero(call.details['duration'] ?? call.args['duration']);
    }
    return slow.get(call.callee.method) ?? true;
  }

  /** A block of the learner's: a `return` there ends the block, not the loop that started it. */
  function runs(body: readonly Statement[]): boolean {
    for (const s of body) {
      if (s.kind === 'return' && s.enabled !== false) return valuesOf(s).some((e) => waits(e));
      if (leavesEarly([s])) return false;
      if (passes(s)) return true;
    }
    return false;
  }

  /** Whether an `if` here can end the learner's block before anything has taken time. */
  function leavesEarly(body: readonly Statement[]): boolean {
    for (const s of body) {
      if (s.enabled === false) continue;
      if (s.kind === 'return') return !valuesOf(s).some((e) => waits(e));
      if (s.kind === 'if' && sidesOf(s).some((side) => leavesEarly(side))) return true;
      if (passes(s)) return false;
    }
    return false;
  }

  /** Whether working out a value can take time: a question of the learner's, or to the viewer. */
  function waits(e: AstNode): boolean {
    const known = waiting.get(e);
    if (known !== undefined) return known;
    step();
    const answer =
      isChance(e) ||
      (e.kind === 'functionCall' && takesTime(e)) ||
      childrenOf(e).some((c) => waits(c.node));
    waiting.set(e, answer);
    return answer;
  }

  /**
   * What the loop can run while no time passes: its test, its blocks, and those of every block of
   * the learner's it can start. Not the inside of an `if` that takes time or leaves the loop: a
   * loop that goes in there isn't stuck, and one that never does can't be helped by what's in it.
   */
  function withoutTime(loop: While): AstNode[] {
    const all: AstNode[] = [];
    const seen = new Set<NodeId>();
    // A list of what's left to look at, not a function calling itself: the learner's blocks can
    // start one another in a very long chain.
    const left: { node: AstNode; mine: boolean }[] = [{ node: loop, mine: true }];
    for (let at = left.pop(); at; at = left.pop()) {
      const { node, mine } = at;
      step();
      if ('enabled' in node && node.enabled === false) continue;
      all.push(node);
      for (const c of childrenOf(node))
        if (!mine || !isSlow(node, c.slot)) left.push({ node: c.node, mine });
      if ((node.kind !== 'call' && node.kind !== 'functionCall') || node.callee.kind !== 'user')
        continue;
      const method = methods.get(node.callee.method);
      if (!method || seen.has(method.id)) continue;
      seen.add(method.id);
      left.push({ node: method, mine: false });
    }
    return all;
  }
  const isSlow = (node: AstNode, slot: string): boolean =>
    node.kind === 'if'
      ? (slot === 'then' && anyPasses(node.then)) || (slot === 'else' && anyPasses(node.else))
      : node.kind === 'while' && slot === 'body' && anyPasses(node.body);

  /** Whether something the loop does without taking time could change what it asks. */
  function canChange(loop: While): boolean {
    const all = withoutTime(loop);
    if (asksTwice(all) || asksWhatIsFixed(all)) return true;
    // What the loop, or a block it starts, gives a value to.
    const set = new Set<NodeId>();
    let stage = false;
    for (const node of all) {
      if (node.kind === 'assign') {
        if (node.target.kind === 'variableRef') set.add(node.target.variable);
        else if (node.target.kind === 'fieldRef') set.add(node.target.field);
        else return true;
      }
      if (node.kind === 'call' && node.callee.kind === 'story' && !takesTime(node)) stage = true;
    }
    /** Looks into each of the learner's own questions once. */
    const varies = (value: AstNode): boolean => {
      const seen = new Set<NodeId>();
      const left = [value];
      for (let e = left.pop(); e; e = left.pop()) {
        step();
        if (isChance(e)) return true;
        if (e.kind === 'variableRef' && set.has(e.variable)) return true;
        if (e.kind === 'fieldRef' && set.has(e.field)) return true;
        if (e.kind === 'functionCall') {
          if (e.callee.kind === 'story') {
            if (stage || NEW_ANSWER.test(e.callee.name)) return true;
          } else if (!seen.has(e.callee.method)) {
            seen.add(e.callee.method);
            const method = methods.get(e.callee.method);
            if (!method) return true;
            left.push(method);
          }
        }
        for (const c of childrenOf(e)) left.push(c.node);
      }
      return false;
    };
    // A variable made in the loop, or an input of a block it starts, changes with its value.
    let unsettled = all.flatMap((node): [NodeId, AstNode][] =>
      node.kind === 'local'
        ? [[node.id, node.value]]
        : (node.kind === 'call' || node.kind === 'functionCall') && node.callee.kind === 'user'
          ? Object.entries(node.args).map(([input, value]) => [input as NodeId, value])
          : [],
    );
    for (let before = -1; before !== set.size;) {
      before = set.size;
      unsettled = unsettled.filter(([id, value]) => {
        if (set.has(id)) return false;
        if (!varies(value)) return true;
        set.add(id);
        return false;
      });
    }
    return all.some(
      (node) =>
        ((node.kind === 'while' || node.kind === 'if') && varies(node.condition)) ||
        (node.kind === 'count' && varies(node.times)) ||
        ((node.kind === 'forEach' || node.kind === 'eachTogether') && varies(node.items)),
    );
  }

  /**
   * Whether two tests ask the same thing, as in "if near, …; if not near, …": between them they may
   * always take time.
   */
  function asksTwice(all: readonly AstNode[]): boolean {
    const asked = new Set<string>();
    for (const node of all) {
      if (node.kind !== 'if' && node.kind !== 'while') continue;
      const here = new Set(questionsIn(node.condition));
      if ([...here].some((q) => asked.has(q))) return true;
      for (const q of here) asked.add(q);
    }
    return false;
  }

  /**
   * Whether a test reads something that nothing ever changes, such as an input. It's always the
   * same way round, and that may be the way that takes time.
   */
  function asksWhatIsFixed(all: readonly AstNode[]): boolean {
    const madeHere = new Set(
      all.flatMap((n) => (n.kind === 'local' || n.kind === 'loopItem' ? [n.id] : [])),
    );
    const fixed = (e: AstNode): boolean => {
      if (e.kind === 'variableRef') return !given.has(e.variable) && !madeHere.has(e.variable);
      if (e.kind === 'fieldRef') return !given.has(e.field);
      return e.kind !== 'functionCall' && childrenOf(e).some((c) => fixed(c.node));
    };
    return all.some((n) => (n.kind === 'if' || n.kind === 'while') && fixed(n.condition));
  }

  /**
   * Whether every round brings the loop nearer its end by itself: it counts (`i = i + 1`), or sets
   * what it asks to something fixed (`done = true`).
   */
  function getsOn(loop: While): boolean {
    const asked = new Set<NodeId>();
    const reads = (e: AstNode, into: Set<NodeId>) => {
      step();
      if (e.kind === 'variableRef') into.add(e.variable);
      if (e.kind === 'fieldRef') into.add(e.field);
      for (const c of childrenOf(e)) reads(c.node, into);
    };
    reads(loop.condition, asked);
    // An `if` that leaves the loop asks for its end too: "if n is more than 5, return n".
    const leaves = (n: AstNode): boolean => {
      step();
      return n.kind === 'return' || childrenOf(n).some((c) => leaves(c.node));
    };
    const exits = (n: AstNode): void => {
      step();
      if (n.kind === 'if' && sidesOf(n).some((side) => side.some(leaves)))
        reads(n.condition, asked);
      for (const c of childrenOf(n)) exits(c.node);
    };
    loop.body.forEach(exits);
    const seen = new Set<NodeId>();
    const always = (body: readonly Statement[]): boolean => body.some((s) => each(s));
    const each = (s: Statement): boolean => {
      step();
      if (s.enabled === false) return false;
      switch (s.kind) {
        case 'assign': {
          const to =
            s.target.kind === 'variableRef'
              ? s.target.variable
              : s.target.kind === 'fieldRef'
                ? s.target.field
                : null;
          if (to === null || !asked.has(to)) return false;
          if (childrenOf(s.value).length === 0)
            return s.value.kind !== 'variableRef' && s.value.kind !== 'fieldRef';
          const from = new Set<NodeId>();
          reads(s.value, from);
          return s.value.kind === 'arithmetic' && from.has(to);
        }
        case 'doInOrder':
        case 'doTogether':
        case 'eachTogether':
        case 'forEach':
        case 'count':
          return always(s.body);
        case 'if':
          return sidesOf(s).every((side) => always(side));
        case 'call': {
          if (s.callee.kind !== 'user' || seen.has(s.callee.method)) return false;
          seen.add(s.callee.method);
          return always(methods.get(s.callee.method)?.body ?? []);
        }
        default:
          return false;
      }
    };
    return always(loop.body);
  }

  const stops = (loop: While): boolean =>
    !(loop.condition.kind === 'boolean' && !loop.condition.value) &&
    loop.condition.kind !== 'none' &&
    !waits(loop.condition) &&
    !anyPasses(loop.body) &&
    (!canChange(loop) || !getsOn(loop));

  const found: FoundLoop[] = [];
  const look = (node: AstNode, where: string) => {
    step();
    if ('enabled' in node && node.enabled === false) return;
    if (node.kind === 'while' && stops(node)) found.push({ loop: node, where });
    for (const c of childrenOf(node)) look(c.node, where);
  };
  try {
    walkProgram(program, (node) => {
      if (node.kind !== 'assign') return;
      if (node.target.kind === 'variableRef') given.add(node.target.variable);
      if (node.target.kind === 'fieldRef') given.add(node.target.field);
    });
    workOutMethods();
    for (const t of program.types) {
      for (const m of t.methods) look(m, `${t.name}.${m.name}`);
      for (const l of t.listeners) look(l, `${t.name}.initializeEventListeners`);
    }
  } catch (e) {
    if (!(e instanceof TooMuchWork)) throw e;
  }
  return found;
}

/** Each thing a test asks or reads, as words to compare: the same question twice is the same. */
const questionsIn = (e: AstNode): string[] =>
  e.kind === 'functionCall' || e.kind === 'fieldRef' || e.kind === 'variableRef'
    ? [JSON.stringify(e, (key, value: unknown) => (key === 'id' ? undefined : value))]
    : childrenOf(e).flatMap((c) => questionsIn(c.node));

/** The values a block works out before anything inside it. */
const valuesOf = (s: Statement): AstNode[] =>
  childrenOf(s)
    .filter((c) => !['body', 'then', 'else', 'item'].includes(c.slot))
    .map((c) => c.node);
