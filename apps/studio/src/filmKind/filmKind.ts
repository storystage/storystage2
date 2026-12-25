/**
 * Whether a film is linear, to watch, or interactive, which waits for its viewer (10.12; decision
 * 0097), and which scenes a switch to linear would cut off.
 */
import type { Expression, ListenerDecl, MethodDecl, NodeId, Statement } from '@storystage/ast';
import { childrenOf } from '@storystage/ast';
import { VIEWER_EVENTS, type Production, type SceneId } from '@storystage/production';

export type FilmKind = 'linear' | 'interactive';

/** An event that waits for the viewer: a click or a key. It does nothing in a linear film. */
export const isViewerEvent = (event: string): boolean =>
  (VIEWER_EVENTS as readonly string[]).includes(event);

type WithKind = Production['storyboard'] & { readonly filmKind?: FilmKind };

export const filmKind = (p: Production): FilmKind =>
  (p.storyboard as WithKind).filmKind ??
  (p.program.types.some((t) => t.listeners.some((l) => isViewerEvent(l.event)))
    ? 'interactive'
    : 'linear');

export const setFilmKind = (p: Production, kind: FilmKind): Production => ({
  ...p,
  storyboard: { ...p.storyboard, filmKind: kind } as Production['storyboard'],
});

/** What running some code can do to its scene: go on, come back early, or never get past. */
type Flow = 'through' | 'returns' | 'stops';

/**
 * The scenes only a click or a key can reach, in running order: a linear film never plays them.
 * The running order goes on from a scene unless its own script always jumps elsewhere, or loops
 * for ever; a jump or a fade in a timer, a collision or the script itself still happens.
 *
 * Where it can't be sure, as with an "if", it takes it that the scene can be reached, so the
 * warning never names a scene that would have played.
 */
export function viewerOnlyScenes(p: Production): SceneId[] {
  const order = p.manifest.runningOrder.map((r) => r.scene);
  if (order.length === 0) return [];
  const methods = new Map<NodeId, MethodDecl>(
    p.program.types.flatMap((t) => t.methods.map((m) => [m.id, m] as const)),
  );

  /** The scenes `body` can jump to, and whether it can fade to the next, through what it calls. */
  const exits = (body: readonly Statement[]) => {
    const jumps = new Set<string>();
    let fades = false;
    const seen = new Set<NodeId>();
    const visit = (node: Statement | Expression): void => {
      if ('enabled' in node && node.enabled === false) return;
      if (node.kind === 'call' || node.kind === 'functionCall') {
        const { callee } = node;
        if (callee.kind === 'user') {
          const m = methods.get(callee.method);
          if (m && !seen.has(m.id)) {
            seen.add(m.id);
            m.body.forEach(visit);
          }
        } else if (callee.name === 'fadeToBlack') fades = true;
        else if (callee.name === 'goToScene' || callee.name === 'crossfade') {
          const to = node.args['scene'];
          if (to?.kind === 'text') jumps.add(to.value);
        }
      }
      for (const c of childrenOf(node)) visit(c.node as Statement | Expression);
    };
    body.forEach(visit);
    return { jumps, fades };
  };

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
    const running: (MethodDecl | ListenerDecl)[] = [
      entry,
      ...type.listeners.filter((l) => viewer || !isViewerEvent(l.event)),
    ];
    const out = running.map((m) => exits(m.body));
    const goesOn = flow(entry.body) !== 'stops' || out.some((o) => o.fades);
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
