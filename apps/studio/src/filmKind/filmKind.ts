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
import { isViewerEvent } from '@storystage/story-api';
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

/**
 * The scenes that a linear film may never play and an interactive one can, in running order.
 * The running order goes on from a scene unless its own script always jumps elsewhere, or loops
 * for ever. A jump or a fade in a timer or a collision counts too, unless the scene was waiting
 * for the viewer and now ends first (S2: a 20 s timer in a scene that no longer waits).
 *
 * Where it can't be sure, as with an "if", it takes it that the scene can be reached, so the
 * warning isn't raised for nothing.
 */
export function viewerOnlyScenes(p: Production): SceneId[] {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  if (order.length === 0) return [];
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

  const ways = (scene: SceneId, viewer: boolean): string[] => {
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
  const reached = (viewer: boolean) => {
    const found = new Set<string>([order[0]!]);
    // A Set visits what's added while it's being gone through.
    for (const scene of found) for (const to of ways(scene as SceneId, viewer)) found.add(to);
    return found;
  };
  const watched = reached(false);
  const played = reached(true);
  return order.filter((s) => played.has(s) && !watched.has(s));
}

function returnsSomewhere(body: readonly Statement[]): boolean {
  return body.some(
    (s) =>
      s.enabled !== false &&
      (s.kind === 'return' ||
        childrenOf(s).some((c) => returnsSomewhere([c.node as unknown as Statement]))),
  );
}
