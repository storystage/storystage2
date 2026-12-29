/**
 * Which scenes a switch from an interactive film to a linear one would cut off, for the warning
 * (10.12; decision 0097). The film's kind itself is `@storystage/production`'s.
 */
import type { Expression, ListenerDecl, MethodDecl, NodeId, Statement } from '@storystage/ast';
import { childrenOf } from '@storystage/ast';
import {
  withFilmKind,
  type FilmKind,
  type Production,
  type SceneId,
  type Storyboard,
} from '@storystage/production';
import { isViewerEvent, isViewerQuestion, sameWords } from '@storystage/story-api';
import { ARC_TEMPLATES } from '../storyboard/arc.ts';
import { setArc } from '../storyboard/edits.ts';

const FREE = ARC_TEMPLATES.find((a) => a.template === 'free')!;
/** The arc a film had before a switch to interactive set it to Free, by the Free arc it got. */
const freedFrom = new WeakMap<Storyboard['arc'], Storyboard['arc']>();

/**
 * The film as one of kind `to`. A film that becomes interactive starts with the Free arc (the
 * owner, 25 Dec 2026): its viewer may choose the order. The learner can choose another. Back to
 * linear, while the film's open and the arc is still that one, its old arc and parts come back.
 */
export function filmOfKind(p: Production, to: FilmKind): Production {
  const next = withFilmKind(p, to);
  if (p.manifest.filmKind === to) return next;
  const { arc } = p.storyboard;
  if (to === 'linear') {
    const old = freedFrom.get(arc);
    return old ? setArc(next, old) : next;
  }
  const freed = setArc(next, FREE);
  if (freed.storyboard.arc !== arc) freedFrom.set(freed.storyboard.arc, arc);
  return freed;
}

const methodsOf = (p: Production) =>
  new Map<NodeId, MethodDecl>(p.program.types.flatMap((t) => t.methods.map((m) => [m.id, m])));

/**
 * The scenes `body` can jump to, and whether it can fade to the next, through what it calls. With
 * `flowOf`, blocks below one that never goes on, such as a jump, don't count: they never run (S2).
 */
function exitsOf(
  p: Production,
  body: readonly Statement[],
  flowOf: (s: Statement) => Flow = () => 'through',
) {
  const visitAll = (list: readonly Statement[]) => {
    for (const s of list) {
      visit(s);
      if (flowOf(s) !== 'through') return;
    }
  };
  const methods = methodsOf(p);
  const jumps = new Set<string>();
  let fades = false;
  // A scene that isn't a fixed choice could be any of them.
  let anywhere = false;
  const seen = new Set<NodeId>();
  const visit = (node: Statement | Expression): void => {
    if ('enabled' in node && node.enabled === false) return;
    if (node.kind === 'call' || node.kind === 'functionCall') {
      const { callee } = node;
      if (callee.kind === 'user') {
        const m = methods.get(callee.method);
        if (m && !seen.has(m.id)) {
          seen.add(m.id);
          visitAll(m.body);
        }
      } else if (callee.name === 'fadeToBlack') fades = true;
      else if (callee.name === 'goToScene' || callee.name === 'crossfade') {
        const to = node.args['scene'];
        if (to?.kind === 'text') jumps.add(to.value);
        else anywhere = true;
      }
    }
    if (node.kind === 'if') {
      visit(node.condition);
      visitAll(node.then);
      visitAll(node.else);
      return;
    }
    // Blocks that run in order stop at the first that doesn't go on; "do together" starts them all.
    const own = 'body' in node && node.kind !== 'doTogether' ? node.body : [];
    for (const c of childrenOf(node))
      if (!(own as readonly unknown[]).includes(c.node)) visit(c.node as Statement | Expression);
    visitAll(own);
  };
  visitAll(body);
  return {
    jumps: anywhere ? new Set<string>(p.manifest.runningOrder.map((r) => r.scene)) : jumps,
    fades,
  };
}

/** Whether a click or a key goes to a scene: in a linear film, both choices may play (D). */
export const viewerChoosesScene = (p: Production): boolean =>
  p.program.types.some((t) =>
    t.listeners.some((l) => isViewerEvent(l.event) && exitsOf(p, l.body).jumps.size > 0),
  );

/** What running some code can do to its scene: go on, come back early, or never get past. */
type Flow = 'through' | 'returns' | 'stops';

/** What a value is in a linear film, where every answer is empty; `undefined` if it can't be told. */
function unanswered(e: Expression): boolean | number | string | undefined {
  switch (e.kind) {
    case 'text':
    case 'number':
    case 'wholeNumber':
    case 'boolean':
      return e.value;
    case 'functionCall': {
      if (e.callee.kind !== 'story' || !isViewerQuestion(e.callee.name)) return undefined;
      const { name } = e.callee;
      if (name === 'getBooleanFromUser') return false;
      return name === 'getDoubleFromUser' || name === 'getIntegerFromUser' ? 0 : '';
    }
    case 'not': {
      const value = unanswered(e.value);
      return typeof value === 'boolean' ? !value : undefined;
    }
    case 'compare': {
      const [left, right] = [unanswered(e.left), unanswered(e.right)];
      if (left === undefined || right === undefined) return undefined;
      if (e.op === 'equal') return left === right;
      if (e.op === 'notEqual') return left !== right;
      if (e.op === 'sameWord')
        return typeof left === 'string' && typeof right === 'string'
          ? sameWords(left, right)
          : undefined;
      if (typeof left !== 'number' || typeof right !== 'number') return undefined;
      if (e.op === 'less') return left < right;
      if (e.op === 'lessOrEqual') return left <= right;
      return e.op === 'greater' ? left > right : left >= right;
    }
    default:
      return undefined;
  }
}

const asks = (node: Statement | Expression): boolean =>
  (node.kind === 'functionCall' &&
    node.callee.kind === 'story' &&
    isViewerQuestion(node.callee.name)) ||
  childrenOf(node).some((c) => asks(c.node as Statement | Expression));

/** The film with only the blocks its empty answers lead to, where an "if" asks its viewer. */
function withNoAnswers(p: Production): Production {
  const list = (body: readonly Statement[]): Statement[] => body.map(one);
  const one = (s: Statement): Statement => {
    if (s.kind === 'if') {
      const way = asks(s.condition) ? unanswered(s.condition) : undefined;
      if (typeof way !== 'boolean') return { ...s, then: list(s.then), else: list(s.else) };
      const { id, enabled } = s;
      const body = list(way ? s.then : s.else);
      return { id, kind: 'doInOrder', body, ...(enabled === undefined ? {} : { enabled }) };
    }
    return 'body' in s ? { ...s, body: list(s.body) } : s;
  };
  const types = p.program.types.map((t) => ({
    ...t,
    methods: t.methods.map((m) => ({ ...m, body: list(m.body) })),
    listeners: t.listeners.map((l) => ({ ...l, body: list(l.body) })),
  }));
  return { ...p, program: { ...p.program, types } };
}

/**
 * The scenes that a linear film may never play and an interactive one can, in running order.
 * The running order goes on from a scene unless its own script always jumps elsewhere, or loops
 * for ever. A jump or a fade in a timer or a collision counts too, unless the scene was waiting
 * for the viewer and now ends first (S2: a 20 s timer in a scene that no longer waits).
 *
 * An "if" that asks the viewer always goes the way of the empty answer (27.6). Where it can't be
 * sure, as with any other "if", it takes it that the scene can be reached, so the warning isn't
 * raised for nothing.
 */
export function viewerOnlyScenes(p: Production): SceneId[] {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  if (order.length === 0) return [];
  const watched = reached(withNoAnswers(p), false);
  const played = reached(p, true);
  return order.filter((s) => played.has(s) && !watched.has(s));
}

/** The scenes a film can come to, from its first, with its viewer's events or without them. */
function reached(p: Production, viewer: boolean): Set<string> {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  const methods = methodsOf(p);
  const exits = (body: readonly Statement[]) => exitsOf(p, body, flowOf);

  const calling = new Set<NodeId>();
  const flowOf = (s: Statement): Flow => {
    if (s.enabled === false) return 'through';
    switch (s.kind) {
      case 'return':
        return 'returns';
      case 'doInOrder':
        return flow(s.body);
      case 'doTogether': {
        const each = s.body.map(flowOf);
        return each.includes('stops') ? 'stops' : each.includes('returns') ? 'returns' : 'through';
      }
      case 'if': {
        const each = [flow(s.then), flow(s.else)];
        return each.includes('through')
          ? 'through'
          : each.includes('returns')
            ? 'returns'
            : 'stops';
      }
      case 'count':
        return s.times.kind === 'wholeNumber' && s.times.value >= 1 ? flow(s.body) : 'through';
      case 'while':
        if (s.condition.kind !== 'boolean' || !s.condition.value) return 'through';
        return returnsSomewhere(s.body) ? 'returns' : 'stops';
      case 'call': {
        if (s.callee.kind === 'story')
          return ['goToScene', 'crossfade', 'fadeToBlack'].includes(s.callee.name)
            ? 'stops'
            : 'through';
        const m = methods.get(s.callee.method);
        if (!m || calling.has(m.id)) return 'through';
        calling.add(m.id);
        const inside = flow(m.body);
        calling.delete(m.id);
        return inside === 'stops' ? 'stops' : 'through';
      }
      default:
        return 'through';
    }
  };
  const flow = (body: readonly Statement[]): Flow => {
    for (const s of body) {
      const f = flowOf(s);
      if (f !== 'through') return f;
    }
    return 'through';
  };

  const ways = (scene: SceneId): string[] => {
    const script = p.scenes.find((s) => s.id === scene)?.method;
    const type = p.program.types.find((t) => t.methods.some((m) => m.id === script));
    const entry = script === undefined ? undefined : methods.get(script);
    const next = order[order.indexOf(scene) + 1];
    if (!type || !entry) return next ? [next] : [];
    const stuck = flow(entry.body) === 'stops';
    const waited = type.listeners.some((l) => isViewerEvent(l.event));
    const running: (MethodDecl | ListenerDecl)[] = [
      entry,
      ...type.listeners.filter((l) => viewer || (!isViewerEvent(l.event) && (stuck || !waited))),
    ];
    const out = running.map((m) => exits(m.body));
    // One that waits for its viewer never moves on by itself (spec 03 section 3.1, rule 2).
    const goesOn = !(stuck || (viewer && waited)) || out.some((o) => o.fades);
    return [...out.flatMap((o) => [...o.jumps]), ...(goesOn && next ? [next] : [])];
  };
  const found = new Set<string>([order[0]!]);
  // A Set visits what's added while it's being gone through.
  for (const scene of found) for (const to of ways(scene as SceneId)) found.add(to);
  return found;
}

function returnsSomewhere(body: readonly Statement[]): boolean {
  return body.some(
    (s) =>
      s.enabled !== false &&
      (s.kind === 'return' ||
        childrenOf(s).some((c) => returnsSomewhere([c.node as unknown as Statement]))),
  );
}
