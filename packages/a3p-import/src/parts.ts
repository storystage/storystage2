/**
 * Questions about a part (spec 19, section 5.3b). Alice can ask whether a ball is touching a shark's
 * back, or is above somebody's hand. The Story API answers those only for the whole of a thing, and
 * stops the film if it's given a part (spec 02, section 3, rule 3). So the question is asked of the
 * whole thing the part belongs to, as with riding on a part, and the report says so.
 */
import {
  mapChildren,
  type AstNode,
  type Call,
  type Expression,
  type FunctionCall,
  type NodeId,
  type Program,
} from '@storystage/ast';
import { words, type ImportGap } from './gaps.ts';

/** Every question about where or how big a thing is that a part can't be in. */
const WHOLE_ONLY: ReadonlySet<string> = new Set([
  'isCollidingWith',
  'getVehicle',
  ...['getWidth', 'getHeight', 'getDepth'],
  ...['Above', 'Below', 'ToTheLeftOf', 'ToTheRightOf', 'InFrontOf', 'Behind'].flatMap((side) => [
    `is${side}`,
    `getDistance${side}`,
  ]),
]);
const SEEN_BY: ReadonlySet<string> = new Set(['asSeenBy', 'upAsSeenBy']);

const partOf = (e: Expression): FunctionCall | null =>
  e.kind === 'functionCall' && e.callee.kind === 'story' && e.callee.name === 'getJoint' ? e : null;

/** The program with each of those asked of the whole thing, and what the report says of each. */
export function askedOfWholes(program: Program): {
  readonly program: Program;
  readonly gaps: readonly ImportGap[];
} {
  const names = new Map<NodeId, string>();
  for (const t of program.types) for (const f of t.fields) names.set(f.id, f.name);
  const gaps: ImportGap[] = [];

  const whole = (e: Expression, block: string, where: string): Expression => {
    const part = partOf(e);
    if (!part) return e;
    const joint = part.args['joint'];
    const owner = part.target.kind === 'fieldRef' ? names.get(part.target.field) : undefined;
    const named = joint?.kind === 'enum' ? words(joint.value) : 'part';
    gaps.push({
      kind: 'value',
      what: words(block),
      where,
      why: `It was about ${owner ? `${words(owner)}’s ${named}` : `something’s ${named}`}. StoryStage can’t do this with a part of something, so it’s about the whole of it.`,
    });
    return part.target;
  };

  const look = <T extends AstNode>(node: T, where: string): T => {
    const made = mapChildren(node, (child) => look(child, where)) as AstNode;
    if (made.kind !== 'call' && made.kind !== 'functionCall') return made as T;
    if (made.callee.kind !== 'story') return made as T;
    const call: Call | FunctionCall = made;
    const { name } = made.callee;
    const only = WHOLE_ONLY.has(name);
    const inEach = (
      values: Readonly<Record<string, Expression>>,
      fits: (slot: string) => boolean,
    ) =>
      Object.fromEntries(
        Object.entries(values).map(([slot, e]) => [slot, fits(slot) ? whole(e, name, where) : e]),
      );
    return {
      ...call,
      target: only ? whole(call.target, name, where) : call.target,
      args: inEach(call.args, () => only),
      details: inEach(call.details, (slot) => SEEN_BY.has(slot)),
    } as AstNode as T;
  };

  const types = program.types.map((t) => ({
    ...t,
    methods: t.methods.map((m) => look(m, `${t.name}.${m.name}`)),
    listeners: t.listeners.map((l) => look(l, `${t.name}.initializeEventListeners`)),
  }));
  return gaps.length > 0 ? { program: { ...program, types }, gaps } : { program, gaps };
}
