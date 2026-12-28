/**
 * Whether a film is linear or interactive (spec 03, section 1.8; decision 0097). A linear film is
 * watched. An interactive one waits for its viewer: a click, a key or an answer. The kind is
 * `manifest.filmKind`, which the learner chooses; the program never decides it, except for a film
 * made before there was a choice, and for an Alice world.
 */
import { walk, walkProgram, type AstNode, type NodeId, type Program } from '@storystage/ast';
import { isViewerEvent, isViewerQuestion, type ViewerQuestion } from '@storystage/story-api';
import type { FilmKind, Production, SceneId } from './types.ts';

/**
 * The Story API question a block asks the viewer, or `null`. A learner's own function never is, and
 * nor is a question put as a step, whose answer goes nowhere: the program check refuses it.
 */
const questionOf = (node: AstNode): ViewerQuestion | null =>
  node.kind === 'functionCall' && node.callee.kind === 'story' && isViewerQuestion(node.callee.name)
    ? node.callee.name
    : null;

/** Whether this code asks the viewer anything itself, not in what it calls. */
export function asksIn(code: AstNode): boolean {
  let found = false;
  walk(code, (node) => (found ||= questionOf(node) !== null));
  return found;
}

/** Whether this block waits for the viewer: an event of theirs, or a question to them. */
export const isInteractiveBlock = (node: AstNode): boolean =>
  node.kind === 'listener' ? isViewerEvent(node.event) : questionOf(node) !== null;

/** Whether a program has an interactive block anywhere, a learner's own classes included. */
export function hasInteractiveBlocks(program: Program): boolean {
  let found = false;
  walkProgram(program, (node) => (found ||= isInteractiveBlock(node)));
  return found;
}

/**
 * The kind of a film nobody has chosen one for: made before 1.19.0, or imported from Alice. One
 * with an interactive block is interactive, so it goes on working as it did.
 */
export const filmKindFor = (program: Program): FilmKind =>
  hasInteractiveBlocks(program) ? 'interactive' : 'linear';

/**
 * Whether the film waits for its viewer. Ask this, rather than reading the field. Its blocks don't
 * matter: a learner can choose interactive before adding one.
 */
export const isInteractive = (p: Production): boolean => p.manifest.filmKind === 'interactive';

/** Whether a program asks its viewer anything, a learner's own classes included. */
const asking = new WeakMap<Program, boolean>();

/**
 * Whether the film asks its viewer questions, so what happens in it depends on the answers. A scene
 * that only asks isn't one that waits for the viewer (`waitsForViewer`): it still ends by itself.
 */
export function asksViewer(p: Production): boolean {
  if (!isInteractive(p)) return false;
  const kept = asking.get(p.program);
  if (kept !== undefined) return kept;
  let found = false;
  walkProgram(p.program, (node) => (found ||= questionOf(node) !== null));
  asking.set(p.program, found);
  return found;
}

/**
 * Whether `scene` may ask its viewer something: its own code does, or a method that code calls,
 * however deep. An export's window says so, and a scene that asks has no fixed length live.
 */
export function sceneAsks(p: Production, scene: SceneId): boolean {
  if (!asksViewer(p)) return false;
  const { types } = p.program;
  const entry = p.scenes.find((s) => s.id === scene)?.method;
  const own = types.find((t) => t.methods.some((m) => m.id === entry));
  if (!own) return false;
  const methods = new Map(types.flatMap((t) => t.methods.map((m) => [m.id, m] as const)));
  const seen = new Set<NodeId>();
  // A method nothing calls never runs, so only the scene's first and its listeners start it.
  const waiting: AstNode[] = [methods.get(entry!)!, ...own.listeners];
  let found = false;
  while (!found && waiting.length > 0) {
    const visit = (node: AstNode) => {
      found ||= questionOf(node) !== null;
      if (node.kind !== 'call' && node.kind !== 'functionCall') return;
      if (node.callee.kind !== 'user' || seen.has(node.callee.method)) return;
      seen.add(node.callee.method);
      const method = methods.get(node.callee.method);
      if (method) waiting.push(method);
    };
    walk(waiting.pop()!, visit);
  }
  return found;
}

/** The production as a film of kind `filmKind`. A pure change: its blocks stay as they are. */
export const withFilmKind = (p: Production, filmKind: FilmKind): Production => ({
  ...p,
  manifest: { ...p.manifest, filmKind },
});

/** Each program as a linear film plays it, made once, as a program never changes and frames ask often. */
const linear = new WeakMap<Program, Program>();

function asLinear(program: Program): Program {
  const kept = linear.get(program);
  if (kept) return kept;
  const made: Program = hasInteractiveBlocks(program)
    ? {
        ...program,
        types: program.types.map((type) => ({
          ...type,
          listeners: type.listeners.filter((l) => !isInteractiveBlock(l)),
        })),
      }
    : program;
  linear.set(program, made);
  return made;
}

/**
 * The program as the film plays it, for the runtime. In an interactive film, and in one with no
 * interactive block, that's the film's own. In a linear film the viewer's events aren't there, so
 * they do nothing. Its questions stay, and get their empty answers from the runtime, as in an export
 * (spec 18, section 3.2). The learner's own program isn't touched.
 *
 * It is the same object for the same program and kind, so it also tells whether two runs played
 * the same code.
 */
export const playedProgram = (p: Production): Program =>
  isInteractive(p) ? p.program : asLinear(p.program);
