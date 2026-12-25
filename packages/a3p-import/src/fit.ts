/**
 * The last check on an imported program (spec 19, section 5.4): a statement StoryStage couldn't
 * hold becomes a note in its place, saying what it was, and a gap in the report. Without it, one
 * such statement lost the whole world: a value that isn't there had the film refused as damaged,
 * and a block that can't hold what's in it stopped Blocks from opening (the owner's sample worlds,
 * 25 Dec 2026).
 *
 * A value left out becomes an empty one, as a new block has, for the learner to choose. Left out,
 * it had every edit to the film refused, as an edit is made only on a program with no problems.
 */
import {
  validateProgram,
  walkProgram,
  type AstNode,
  type Expression,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { checkProgram } from '@storystage/story-api/program-check';
import { words, type ImportGap } from './gaps.ts';

/** `validateProgram`'s problems that one statement can cause, such as naming what isn't there. */
const IN_A_STATEMENT: ReadonlySet<string> = new Set([
  'missing_reference',
  'out_of_scope',
  'bad_call',
  'bad_assign',
  'bad_return',
]);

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

/** The same tree with an empty value for each one `missing` names, by the call or event it's in. */
function withEmpty<T>(
  value: T,
  missing: ReadonlyMap<string, readonly string[]>,
  mint: () => NodeId,
): T {
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((x: unknown) => withEmpty(x, missing, mint)) as T;
  const made = Object.fromEntries(
    Object.entries(value).map(([slot, x]) => [slot, withEmpty(x, missing, mint)]),
  );
  const names =
    'args' in made && typeof made['id'] === 'string' ? missing.get(made['id']) : undefined;
  if (names)
    made['args'] = {
      ...(made['args'] as object),
      ...Object.fromEntries(names.map((name) => [name, { id: mint(), kind: 'none' }])),
    };
  return made as T;
}

/** One list of blocks inside a statement, and the test they were under, if it can be read. */
export interface Inside {
  readonly body: readonly Statement[];
  readonly condition?: Expression | null;
  /** Said first in it, where the learner couldn't tell what it was for. */
  readonly says?: string;
}

/** How many blocks there are, but not notes, nor the switched-off boxes `keepInside` makes. */
const countOf = (list: readonly Statement[]): number =>
  list.reduce((n, s) => {
    const inner = s.kind === 'if' ? [...s.then, ...s.else] : 'body' in s ? s.body : [];
    const ours = s.kind === 'comment' || (s.kind === 'doInOrder' && s.enabled === false);
    return n + (ours ? 0 : 1) + countOf(inner);
  }, 0);

/**
 * What was inside a statement that becomes a note: kept after the note, switched off, so the
 * learner can use it again. With the words for the note and for the report.
 */
export function keepInside(parts: readonly Inside[], mint: () => NodeId) {
  const kept = parts.filter((p) => p.body.length > 0);
  const n = countOf(kept.flatMap((p) => p.body));
  const statements = kept.map(({ body, condition, says }): Statement => {
    if (condition)
      return { id: mint(), kind: 'if', condition, then: [...body], else: [], enabled: false };
    const first: Statement[] = says ? [{ id: mint(), kind: 'comment', text: says }] : [];
    return { id: mint(), kind: 'doInOrder', body: [...first, ...body], enabled: false };
  });
  const [note, why] =
    n === 0
      ? ['', '']
      : n === 1
        ? [
            ' The block inside it comes next, switched off.',
            ' The block inside it comes after the note, switched off.',
          ]
        : [
            ` The ${n} blocks inside it come next, switched off.`,
            ` The ${n} blocks inside it come after the note, switched off.`,
          ];
  return { statements, note, why };
}

/** The lists of blocks inside a statement of ours. */
const insideOf = (s: Statement): Inside[] =>
  s.kind === 'if'
    ? [{ body: s.then }, { body: s.else, says: 'Otherwise:' }]
    : 'body' in s
      ? [{ body: s.body }]
      : [];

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

/**
 * The program with a note in place of each statement it can't hold, each one in `gap`. What was
 * inside one is kept after its note, switched off.
 */
export function fitProgram(
  program: Program,
  mint: () => NodeId,
  gap: (g: ImportGap) => void,
): Program {
  const names = new Map<NodeId, string>();
  for (const t of program.types)
    for (const named of [...t.fields, ...t.methods]) names.set(named.id, named.name);

  /** Every variable's name, so that a new one is nobody's. */
  const variables = new Set<string>();
  walkProgram(program, (node) => {
    if (node.kind === 'local' || node.kind === 'parameter' || node.kind === 'loopItem')
      variables.add(node.name);
  });

  let fitted = program;
  // A variable that goes takes the statements that use it with it, so it looks again until none do.
  for (;;) {
    const bad = new Set<NodeId>();
    const sameName = new Set<NodeId>();
    for (const p of validateProgram(fitted)) {
      if (p.node && IN_A_STATEMENT.has(p.code)) bad.add(p.node);
      if (p.node && p.code === 'duplicate_name') sameName.add(p.node);
    }
    const missing = new Map<string, string[]>();
    for (const p of checkProgram(fitted)) {
      if (!p.node) continue;
      if (p.key === 'missingValue' && p.name)
        missing.set(p.node, [...(missing.get(p.node) ?? []), p.name]);
      else bad.add(p.node);
    }
    if (missing.size > 0) {
      fitted = withEmpty(fitted, missing, mint);
      continue;
    }
    if (bad.size === 0 && sameName.size === 0) return fitted;

    let changed = false;
    // Two scripts of Alice's can become one here, and an event's values have names of their own.
    const renamed = <T extends { readonly id: NodeId; readonly name: string }>(
      named: T,
      where: string,
    ): T => {
      if (!sameName.has(named.id)) return named;
      changed = true;
      let n = 2;
      while (variables.has(`${named.name}${n}`)) n++;
      const name = `${named.name}${n}`;
      variables.add(name);
      gap({
        kind: 'block',
        what: `the variable ${words(named.name)}`,
        where,
        why: `Something else here has the same name, so this one is called ${name}.`,
      });
      return { ...named, name };
    };
    const list = (statements: readonly Statement[], where: string): Statement[] =>
      statements.flatMap((s): Statement[] => {
        if (s.kind !== 'comment' && holds(s, bad)) {
          changed = true;
          const what = describe(s, names);
          const inside = keepInside(insideOf(s), mint);
          gap({
            kind: 'block',
            what,
            where,
            why: `StoryStage’s block can’t hold what’s in it, so a note takes its place.${inside.why}`,
          });
          return [
            {
              id: mint(),
              kind: 'comment',
              text: `In Alice: ${what}. StoryStage’s block can’t hold what’s in it.${inside.note}`,
              ...(s.enabled === false ? { enabled: false as const } : {}),
            },
            ...inside.statements,
          ];
        }
        if (s.kind === 'if')
          return [{ ...s, then: list(s.then, where), else: list(s.else, where) }];
        if (s.kind === 'local') return [renamed(s, where)];
        if (s.kind === 'forEach' || s.kind === 'eachTogether')
          return [{ ...s, item: renamed(s.item, where), body: list(s.body, where) }];
        return ['body' in s ? { ...s, body: list(s.body, where) } : s];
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
