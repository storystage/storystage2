/**
 * The last check on an imported program (spec 19, section 5.4): a statement StoryStage couldn't
 * hold becomes a note in its place, saying what it was, and a gap in the report. Without it, one
 * such statement lost the whole world: a value that isn't there had the film refused as damaged,
 * and a block that can't hold what's in it stopped Blocks from opening (the owner's sample worlds,
 * 25 Dec 2026).
 *
 * A value left out becomes an empty one, as a new block has, for the learner to choose. Left out,
 * it had every edit to the film refused, as an edit is made only on a program with no problems.
 *
 * An event, a class's variable and an input aren't statements, so they can't become notes. A value
 * of theirs that doesn't fit is emptied, or left out where the event can do without it (a detail).
 */
import {
  validateProgram,
  walkProgram,
  type AstNode,
  type Expression,
  type FieldDecl,
  type ListenerDecl,
  type MethodDecl,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { checkProgram } from '@storystage/story-api/program-check';
import { words, type ImportGap } from './gaps.ts';
import { variablesInReach } from './reach.ts';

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
 *
 * What it gives back has no problems of `checkProgram`'s, so it can be edited, but for three this
 * can't put right: a type the Story API hasn't got (on a class's variable, an input or what a
 * method gives back), a class that can't be extended, and an event, or a value an event gives, it
 * hasn't got. None can come from a file: `code.ts` takes each from the Story API's own tables.
 */
export function fitProgram(
  program: Program,
  mint: () => NodeId,
  gap: (g: ImportGap) => void,
): Program {
  const names = new Map<NodeId, string>();
  for (const t of program.types)
    for (const named of [...t.fields, ...t.methods]) names.set(named.id, named.name);

  /** Every name in use, so that a new one is nobody's. */
  const taken = new Set<string>(names.values());
  for (const t of program.types) taken.add(t.name);
  walkProgram(program, (node) => {
    if (node.kind === 'local' || node.kind === 'parameter' || node.kind === 'loopItem')
      taken.add(node.name);
  });

  let fitted = variablesInReach(program, mint, gap);
  // A variable that goes takes the statements that use it with it, so it looks again until none do.
  for (;;) {
    const bad = new Set<NodeId>();
    const sameName = new Set<NodeId>();
    for (const p of validateProgram(fitted)) {
      if (p.node && IN_A_STATEMENT.has(p.code)) bad.add(p.node);
      if (p.node && p.code === 'duplicate_name') sameName.add(p.node);
    }
    const missing = new Map<string, string[]>();
    // A call's or an event's values that don't fit, or that it doesn't take, by name.
    const wrong = new Map<string, Set<string>>();
    const notTaken = new Map<string, Set<string>>();
    const put = (map: Map<string, Set<string>>, at: string, name: string) =>
      map.set(at, (map.get(at) ?? new Set()).add(name));
    for (const p of checkProgram(fitted)) {
      if (!p.node) continue;
      if (p.key === 'missingValue' && p.name)
        missing.set(p.node, [...(missing.get(p.node) ?? []), p.name]);
      else {
        bad.add(p.node);
        if ((p.key === 'wrongType' || p.key === 'noMarkerHere') && p.name)
          put(wrong, p.node, p.name);
        if (p.key === 'unknownValue' && p.name) put(notTaken, p.node, p.name);
      }
    }
    if (missing.size > 0) {
      fitted = withEmpty(fitted, missing, mint);
      continue;
    }
    if (bad.size === 0 && sameName.size === 0) return fitted;

    let changed = false;
    // Two scripts of Alice's can become one here, and an event's values have names of their own.
    // Alice lets a procedure have an object's name too, where a film can't: the later one of the
    // two is renamed, and an object comes before a procedure. Everything goes by id, so nothing
    // that uses it changes.
    const renamed = <T extends { readonly id: NodeId; readonly name: string }>(
      named: T,
      where: string,
      kind = 'variable',
    ): T => {
      if (!sameName.has(named.id)) return named;
      changed = true;
      let n = 2;
      while (taken.has(`${named.name}${n}`)) n++;
      const name = `${named.name}${n}`;
      taken.add(name);
      gap({
        kind: 'block',
        what: `the ${kind} ${words(named.name)}`,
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
    const empty = (): Expression => ({ id: mint(), kind: 'none' });
    /** An event with each value it can't hold emptied, or left out where it can do without. */
    const event = (l: ListenerDecl, where: string): ListenerDecl => {
      const fits = (values: ListenerDecl['args'], isDetail: boolean) =>
        Object.fromEntries(
          Object.entries(values).flatMap(([name, value]): [string, Expression][] => {
            const extra = notTaken.get(l.id)?.has(name) ?? false;
            if (!extra && !wrong.get(l.id)?.has(name) && !holds(value, bad)) return [[name, value]];
            changed = true;
            const out = isDetail || extra;
            gap({
              kind: 'value',
              what: `${words(l.event)}, ${words(name)}`,
              where,
              why: out
                ? 'StoryStage’s event can’t hold what was here, so it’s left out.'
                : 'StoryStage’s event can’t hold what was here, so it needs choosing again.',
            });
            return out ? [] : [[name, empty()]];
          }),
        );
      return { ...l, args: fits(l.args, false), details: fits(l.details, true) };
    };
    /** A class's variable with an empty value where it can't hold the one it starts with. */
    const field = (f: FieldDecl, where: string): FieldDecl => {
      if (!f.initial || !(bad.has(f.id) || holds(f.initial, bad)) || f.initial.kind === 'none')
        return f;
      changed = true;
      gap({
        kind: 'value',
        what: `the variable ${words(f.name)}`,
        where,
        why: 'It can’t hold the value it started with, so it needs choosing again.',
      });
      return { ...f, initial: empty() };
    };
    /** A method's inputs, each without a default it can't hold. The report has nothing to say. */
    const params = (m: MethodDecl): MethodDecl['params'] =>
      m.params.map((p) => {
        if (!p.default || !(bad.has(p.id) || holds(p.default, bad))) return p;
        changed = true;
        return { ...p, default: null };
      });
    const types = fitted.types.map((t) => ({
      ...renamed(t, t.name, 'class'),
      fields: t.fields.map((f) => renamed(field(f, t.name), t.name)),
      methods: t.methods.map((m) => ({
        ...renamed(m, t.name, m.returns ? 'function' : 'procedure'),
        params: params(m).map((p) => renamed(p, `${t.name}.${m.name}`, 'input')),
        body: list(m.body, `${t.name}.${m.name}`),
      })),
      listeners: t.listeners.map((l) => {
        const where = `${t.name}.initializeEventListeners`;
        return { ...event(l, where), body: list(l.body, where) };
      }),
    }));
    if (!changed) return fitted;
    fitted = { ...fitted, types };
  }
}
