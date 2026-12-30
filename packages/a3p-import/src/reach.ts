/**
 * Variables made in one block and used after it (spec 19, section 5.4). In Alice a variable lasts
 * until its procedure ends, so one made inside an `if` can be used below it. StoryStage lets go of
 * it where the `if` ends (spec 01). So it's made just before that block instead: the same script
 * runs, and whatever used it stays as it was.
 *
 * Not out of a `do together` or an `each together`: Alice runs those side by side, each with its
 * own variables, and stops at such a use too.
 */
import {
  walk,
  type AstNode,
  type Expression,
  type Local,
  type NodeId,
  type Program,
  type Statement,
} from '@storystage/ast';
import { words, type ImportGap } from './gaps.ts';

/** What a new variable holds until it's given a value. */
const STARTS: Readonly<Record<string, Expression>> = {
  Number: { id: '' as NodeId, kind: 'number', value: 0 },
  WholeNumber: { id: '' as NodeId, kind: 'wholeNumber', value: 0 },
  Text: { id: '' as NodeId, kind: 'text', value: '' },
  Boolean: { id: '' as NodeId, kind: 'boolean', value: false },
};
const LITERAL: ReadonlySet<AstNode['kind']> = new Set([
  ...(['number', 'wholeNumber', 'text', 'boolean', 'enum', 'none', 'arrayOf'] as const),
]);
/** What only looks something up: it asks nobody anything, and is the same however often. */
const LOOKS_UP: ReadonlySet<AstNode['kind']> = new Set([
  ...LITERAL,
  ...(['this', 'fieldRef', 'filmRef', 'variableRef'] as const),
]);

const all = (e: Expression, kinds: ReadonlySet<AstNode['kind']>): boolean => {
  let ok = true;
  walk(e, (node) => (ok &&= kinds.has(node.kind)));
  return ok;
};
const usedIn = (nodes: readonly AstNode[]): Set<NodeId> => {
  const used = new Set<NodeId>();
  for (const n of nodes)
    walk(n, (node) => {
      if (node.kind === 'variableRef') used.add(node.variable);
    });
  return used;
};
/** The variables made anywhere in a statement, its own and a loop's included. */
const madeIn = (s: Statement): Set<NodeId> => {
  const made = new Set<NodeId>();
  walk(s, (node) => {
    if (node.kind === 'local' || node.kind === 'loopItem') made.add(node.id);
  });
  return made;
};

/** The same program with each such variable made early enough, and one gap for each script. */
export function variablesInReach(
  program: Program,
  mint: () => NodeId,
  gap: (g: ImportGap) => void,
): Program {
  const fresh = <T>(value: T): T => {
    if (Array.isArray(value)) return value.map(fresh) as T;
    if (typeof value !== 'object' || value === null) return value;
    const copy = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fresh(v)]));
    return ('id' in value ? { ...copy, id: mint() } : copy) as T;
  };

  let changed = false;
  const script = (body: readonly Statement[], where: string): readonly Statement[] => {
    const moved = new Map<NodeId, string>();

    /** What the variable can hold before `s`, where it was made: null if there's nothing it can. */
    const start = (l: Local, s: Statement): Expression | null => {
      const plain = l.type.kind === 'story' ? STARTS[l.type.name] : undefined;
      if (plain) return fresh(plain);
      const inside = madeIn(s);
      const known = all(l.value, LOOKS_UP) && [...usedIn([l.value])].every((v) => !inside.has(v));
      return known ? fresh(l.value) : null;
    };

    /** `s` without the variables in `wanted`, each of them put in `out` to be made before it. */
    const lift = (s: Statement, wanted: ReadonlySet<NodeId>, out: Local[]): Statement => {
      const within = (list: readonly Statement[], again: boolean): Statement[] =>
        list.flatMap((x): Statement[] => {
          if (x.enabled === false) return [x];
          if (x.kind === 'local' && wanted.has(x.id)) {
            // One made of plain values, and only once, can simply be made sooner.
            if (!again && all(x.value, LITERAL)) {
              out.push(x);
              return [];
            }
            const value = start(x, s);
            if (!value) return [x];
            // Not a constant any more, as it's given its value later.
            out.push({ id: x.id, kind: 'local', name: x.name, type: x.type, value });
            const target = { id: mint(), kind: 'variableRef', variable: x.id } as const;
            return [{ id: mint(), kind: 'assign', target, value: x.value }];
          }
          return [into(x, again)];
        });
      const into = (x: Statement, again: boolean): Statement => {
        switch (x.kind) {
          case 'if':
            return { ...x, then: within(x.then, again), else: within(x.else, again) };
          case 'doInOrder':
            return { ...x, body: within(x.body, again) };
          case 'count':
          case 'while':
          case 'forEach':
            return { ...x, body: within(x.body, true) };
          default:
            return x;
        }
      };
      return s.enabled === false ? s : into(s, false);
    };

    // Inside out, so a variable goes no further than it has to.
    const list = (statements: readonly Statement[]): Statement[] => {
      const inner = statements.map((s): Statement => {
        if (s.kind === 'if') return { ...s, then: list(s.then), else: list(s.else) };
        return 'body' in s ? { ...s, body: list(s.body) } : s;
      });
      return inner.flatMap((s, i): Statement[] => {
        if (s.kind !== 'if' && !('body' in s)) return [s];
        const made = madeIn(s);
        const wanted = new Set([...usedIn(inner.slice(i + 1))].filter((v) => made.has(v)));
        if (wanted.size === 0) return [s];
        const out: Local[] = [];
        const rest = lift(s, wanted, out);
        for (const l of out) moved.set(l.id, l.name);
        return [...out, rest];
      });
    };

    const made = list(body);
    if (moved.size === 0) return body;
    changed = true;
    const [one] = moved.values();
    gap({
      kind: 'block',
      what: moved.size === 1 ? `the variable ${words(one!)}` : `${moved.size} variables`,
      where,
      why:
        moved.size === 1
          ? 'It was made inside a block and used after it. StoryStage lets go of a variable when the block it’s in ends, so it’s made just before that block instead.'
          : 'They were made inside a block and used after it. StoryStage lets go of a variable when the block it’s in ends, so they’re made just before that block instead.',
    });
    return made;
  };

  const types = program.types.map((t) => ({
    ...t,
    methods: t.methods.map((m) => ({ ...m, body: script(m.body, `${t.name}.${m.name}`) })),
    listeners: t.listeners.map((l) => ({
      ...l,
      body: script(l.body, `${t.name}.initializeEventListeners`),
    })),
  }));
  return changed ? { ...program, types } : program;
}
