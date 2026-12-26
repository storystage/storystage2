/**
 * Loops that would stop the film (9.6; spec 19, section 5.5). Alice lets a loop go round for ever
 * with nothing in it that takes time, as in "while true, if the cat is touching the dog…".
 * StoryStage stops a film at one (the runtime's `infinite_loop`), so the report says so when the
 * world is opened, not only when the film is played.
 *
 * It names a loop only when it's sure: one that can go round without taking any time, with nothing
 * in it that could change what it's waiting for. A loop it isn't sure of is left for Rehearse.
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
import type { ImportGap } from './gaps.ts';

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
const NEW_ANSWER = /^getRandom|FromUser$/;

type AnyCall = Extract<Statement, { kind: 'call' }> | FunctionCall;

const isZero = (e: Expression | undefined) =>
  (e?.kind === 'number' || e?.kind === 'wholeNumber') && e.value === 0;

const isTrue = (e: Expression) => e.kind === 'boolean' && e.value;

/** The sides of an `if` that can run: one of them, where its test is just true or false. */
const sidesOf = (s: If): readonly (readonly Statement[])[] =>
  s.condition.kind === 'boolean' ? [s.condition.value ? s.then : s.else] : [s.then, s.else];

/** Every loop that would stop the film, and where it is, in the order the program has them. */
export function endlessLoops(program: Program): { loop: While; where: string }[] {
  const methods = new Map<NodeId, MethodDecl>();
  for (const t of program.types) for (const m of t.methods) methods.set(m.id, m);
  /** Every variable a block somewhere gives a value to. */
  const given = new Set<NodeId>();
  walkProgram(program, (node) => {
    if (node.kind !== 'assign') return;
    if (node.target.kind === 'variableRef') given.add(node.target.variable);
    if (node.target.kind === 'fieldRef') given.add(node.target.field);
  });

  /** Whether a block, or one it starts, always takes time or leaves the loop. */
  function passes(s: Statement, calls: ReadonlySet<NodeId>): boolean {
    if (s.enabled === false) return false;
    if (valuesOf(s).some((e) => waits(e, calls))) return true;
    switch (s.kind) {
      case 'doInOrder':
      case 'doTogether':
      case 'eachTogether':
      case 'forEach':
        return anyPasses(s.body, calls);
      case 'count':
        return !isZero(s.times) && anyPasses(s.body, calls);
      case 'while':
        // One that may not go round at all is no help. One that always does is looked at itself.
        return isTrue(s.condition);
      case 'if':
        return sidesOf(s).every((side) => anyPasses(side, calls));
      case 'call':
        return takesTime(s, calls);
      case 'return':
        return true;
      default:
        return false;
    }
  }
  const anyPasses = (body: readonly Statement[], calls: ReadonlySet<NodeId>): boolean =>
    body.some((s) => passes(s, calls));

  function takesTime(call: AnyCall, calls: ReadonlySet<NodeId>): boolean {
    if (call.callee.kind === 'story') {
      const { name } = call.callee;
      if (ENDS_SCENE.has(name)) return true;
      if (call.kind === 'functionCall') return NEW_ANSWER.test(name);
      return !AT_ONCE.has(name) && !isZero(call.details['duration'] ?? call.args['duration']);
    }
    // One that starts itself again stops the film its own way.
    const method = methods.get(call.callee.method);
    if (!method || calls.has(method.id)) return true;
    return runs(method.body, new Set([...calls, method.id]));
  }

  /** A block of the learner's: a `return` there ends the block, not the loop that started it. */
  function runs(body: readonly Statement[], calls: ReadonlySet<NodeId>): boolean {
    for (const s of body) {
      if (s.kind === 'return' && s.enabled !== false)
        return valuesOf(s).some((e) => waits(e, calls));
      if (leavesEarly([s], calls)) return false;
      if (passes(s, calls)) return true;
    }
    return false;
  }

  /** Whether an `if` here can end the learner's block before anything has taken time. */
  function leavesEarly(body: readonly Statement[], calls: ReadonlySet<NodeId>): boolean {
    for (const s of body) {
      if (s.enabled === false) continue;
      if (s.kind === 'return') return !valuesOf(s).some((e) => waits(e, calls));
      if (s.kind === 'if' && sidesOf(s).some((side) => leavesEarly(side, calls))) return true;
      if (passes(s, calls)) return false;
    }
    return false;
  }

  /** Whether working out a value can take time: a question of the learner's, or to the viewer. */
  const waits = (e: AstNode, calls: ReadonlySet<NodeId>): boolean =>
    (e.kind === 'functionCall' && takesTime(e, calls)) ||
    childrenOf(e).some((c) => waits(c.node, calls));

  /**
   * What the loop can run while no time passes: its test, its blocks, and those of every block of
   * the learner's it can start. Not the inside of an `if` that takes time or leaves the loop: a
   * loop that goes in there isn't stuck, and one that never does can't be helped by what's in it.
   */
  function withoutTime(loop: While): AstNode[] {
    const all: AstNode[] = [];
    const seen = new Set<NodeId>();
    const visit = (node: AstNode, mine: boolean) => {
      if ('enabled' in node && node.enabled === false) return;
      all.push(node);
      const passing = (slot: string) => {
        if (!mine) return false;
        if (node.kind === 'if')
          return (
            (slot === 'then' && anyPasses(node.then, new Set())) ||
            (slot === 'else' && anyPasses(node.else, new Set()))
          );
        return node.kind === 'while' && slot === 'body' && anyPasses(node.body, new Set());
      };
      for (const c of childrenOf(node)) if (!passing(c.slot)) visit(c.node, mine);
      if ((node.kind !== 'call' && node.kind !== 'functionCall') || node.callee.kind !== 'user')
        return;
      const method = methods.get(node.callee.method);
      if (!method || seen.has(method.id)) return;
      seen.add(method.id);
      visit(method, false);
    };
    visit(loop, true);
    return all;
  }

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
      if (node.kind === 'call' && node.callee.kind === 'story' && !takesTime(node, new Set()))
        stage = true;
    }
    const varies = (e: AstNode, calls: ReadonlySet<NodeId>): boolean => {
      if (e.kind === 'variableRef' && set.has(e.variable)) return true;
      if (e.kind === 'fieldRef' && set.has(e.field)) return true;
      if (e.kind === 'functionCall') {
        if (e.callee.kind === 'story') {
          if (stage || NEW_ANSWER.test(e.callee.name)) return true;
        } else if (!calls.has(e.callee.method)) {
          const method = methods.get(e.callee.method);
          if (!method || varies(method, new Set([...calls, method.id]))) return true;
        }
      }
      return childrenOf(e).some((c) => varies(c.node, calls));
    };
    // A variable made in the loop, or an input of a block it starts, changes with its value.
    for (let more = true; more;) {
      more = false;
      const add = (id: NodeId, value: AstNode) => {
        if (set.has(id) || !varies(value, new Set())) return;
        set.add(id);
        more = true;
      };
      for (const node of all) {
        if (node.kind === 'local') add(node.id, node.value);
        if ((node.kind === 'call' || node.kind === 'functionCall') && node.callee.kind === 'user')
          for (const [input, value] of Object.entries(node.args)) add(input as NodeId, value);
      }
    }
    return all.some(
      (node) =>
        ((node.kind === 'while' || node.kind === 'if') && varies(node.condition, new Set())) ||
        (node.kind === 'count' && varies(node.times, new Set())) ||
        ((node.kind === 'forEach' || node.kind === 'eachTogether') &&
          varies(node.items, new Set())),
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

  const stops = (loop: While): boolean =>
    !(loop.condition.kind === 'boolean' && !loop.condition.value) &&
    loop.condition.kind !== 'none' &&
    !waits(loop.condition, new Set()) &&
    !anyPasses(loop.body, new Set()) &&
    !canChange(loop);

  const found: { loop: While; where: string }[] = [];
  const look = (node: AstNode, where: string) => {
    if ('enabled' in node && node.enabled === false) return;
    if (node.kind === 'while' && stops(node)) found.push({ loop: node, where });
    for (const c of childrenOf(node)) look(c.node, where);
  };
  for (const t of program.types) {
    for (const m of t.methods) look(m, `${t.name}.${m.name}`);
    for (const l of t.listeners) look(l, `${t.name}.initializeEventListeners`);
  }
  return found;
}

/** The same, for the report. */
export const loopGaps = (program: Program): ImportGap[] =>
  endlessLoops(program).map(({ loop, where }) => gapFor(loop, where));

const gapFor = (loop: While, where: string): ImportGap => ({
  kind: 'block',
  what: 'a while loop',
  where,
  why: `${isTrue(loop.condition) ? 'It' : 'Once it starts, it'} can go round without taking any time. Alice allows that, but StoryStage stops the film there. Put a short wait inside it.`,
});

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
