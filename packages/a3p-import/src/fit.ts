/**
 * The last check on an imported program (spec 19, section 5.4): a statement StoryStage couldn't
 * hold becomes a note in its place, saying what it was, and a gap in the report. Without it, one
 * such statement lost the whole world: a value that isn't there had the film refused as damaged,
 * and a block that can't hold what's in it stopped Blocks from opening (the owner's sample worlds,
 * 25 Dec 2026).
 *
 * Blocks with a value still to choose stay as they are: the learner puts one in.
 */
import {
  validateProgram,
  type AstNode,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { checkProgram } from '@storystage/story-api/program-check';
import { words, type ImportGap } from './gaps.ts';

/** `validateProgram`'s problems that one statement can cause: it names something that isn't there. */
const NOT_THERE: ReadonlySet<string> = new Set(['missing_reference', 'out_of_scope', 'bad_call']);

/** `checkProgram`'s problems the learner puts right in the block: a value to choose, or its keys. */
const LEFT_TO_CHOOSE = /: missing_value\.$|, so it never runs\.$| isn't for \w+\.$/;

/** Where a statement holds others, which are looked at by themselves. */
const BODIES: ReadonlySet<string> = new Set(['body', 'then', 'else']);

const isNode = (x: unknown): x is AstNode =>
  typeof x === 'object' && x !== null && 'kind' in x && 'id' in x;

/** Whether `bad` holds the statement or a value in it, leaving out the statements inside it. */
function holds(value: unknown, bad: ReadonlySet<NodeId>): boolean {
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return value.some((x) => holds(x, bad));
  if (isNode(value) && bad.has(value.id)) return true;
  return Object.entries(value).some(([slot, x]) => !BODIES.has(slot) && holds(x, bad));
}

/** What a statement was, in words: "cat move", "the variable score". */
function describe(s: Statement, names: ReadonlyMap<NodeId, string>): string {
  switch (s.kind) {
    case 'call': {
      const on =
        s.target.kind === 'fieldRef' ? `${words(names.get(s.target.field) ?? 'something')} ` : '';
      const called = s.callee.kind === 'story' ? s.callee.name : names.get(s.callee.method);
      return `${on}${words(called ?? 'block')}`;
    }
    case 'local':
      return `the variable ${words(s.name)}`;
    case 'assign':
      return 'giving a variable a value';
    case 'if':
      return 'an if';
    case 'while':
      return 'a while loop';
    case 'count':
      return 'a count loop';
    case 'forEach':
    case 'eachTogether':
      return 'a loop through a list';
    case 'return':
      return 'a return';
    default:
      return 'a block';
  }
}

/** The program with a note in place of each statement it can't hold, each one in `gap`. */
export function fitProgram(
  program: Program,
  mint: () => NodeId,
  gap: (g: ImportGap) => void,
): Program {
  const names = new Map<NodeId, string>();
  for (const t of program.types)
    for (const named of [...t.fields, ...t.methods]) names.set(named.id, named.name);

  let fitted = program;
  // A variable that goes takes the statements that use it with it, so it looks again until none do.
  for (;;) {
    const bad = new Set<NodeId>();
    for (const p of validateProgram(fitted)) if (p.node && NOT_THERE.has(p.code)) bad.add(p.node);
    for (const p of checkProgram(fitted))
      if (p.node && !LEFT_TO_CHOOSE.test(p.message)) bad.add(p.node);
    if (bad.size === 0) return fitted;

    let changed = false;
    const list = (statements: readonly Statement[], where: string): Statement[] =>
      statements.map((s) => {
        if (s.kind !== 'comment' && holds(s, bad)) {
          changed = true;
          const what = describe(s, names);
          gap({
            kind: 'block',
            what,
            where,
            why: 'StoryStage’s block can’t hold what’s in it, so a note takes its place.',
          });
          return {
            id: mint(),
            kind: 'comment',
            text: `In Alice: ${what}. StoryStage’s block can’t hold what’s in it.`,
            ...(s.enabled === false ? { enabled: false as const } : {}),
          };
        }
        if (s.kind === 'if') return { ...s, then: list(s.then, where), else: list(s.else, where) };
        return 'body' in s ? { ...s, body: list(s.body, where) } : s;
      });
    const types = fitted.types.map((t) => ({
      ...t,
      methods: t.methods.map((m) => ({ ...m, body: list(m.body, `${t.name}.${m.name}`) })),
      listeners: t.listeners.map((l) => ({
        ...l,
        body: list(l.body, `${t.name}.initializeEventListeners`),
      })),
    }));
    if (!changed) return fitted;
    fitted = { ...fitted, types };
  }
}
