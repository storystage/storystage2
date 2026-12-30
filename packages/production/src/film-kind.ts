/**
 * Whether a film is linear or interactive (spec 03, section 1.8; decision 0097). A linear film is
 * watched. An interactive one waits for its viewer: a click, a key or an answer. The kind is
 * `manifest.filmKind`, which the learner chooses; the program never decides it, except for a film
 * made before there was a choice, and for an Alice world.
 */
import { walk, walkProgram, type AstNode, type NodeId, type Program } from '@storystage/ast';
import {
  findEvent,
  isViewerEvent,
  isViewerQuestion,
  type ViewerQuestion,
} from '@storystage/story-api';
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

/** Whether a block is chance: a random number or item, today's block of the scene included. */
const isChance = (node: AstNode): boolean =>
  node.kind === 'randomNumber' ||
  node.kind === 'randomItem' ||
  (node.kind === 'functionCall' &&
    node.callee.kind === 'story' &&
    node.callee.name === 'getRandomWholeNumber');

const isQuestion = (node: AstNode): boolean => questionOf(node) !== null;

/** Whether any block of an interactive film is one of these, a learner's own classes included. */
function anywhere(is: (node: AstNode) => boolean): (p: Production) => boolean {
  const kept = new WeakMap<Program, boolean>();
  return (p) => {
    if (!isInteractive(p)) return false;
    let found = kept.get(p.program);
    if (found === undefined) {
      let any = false;
      walkProgram(p.program, (node) => (any ||= is(node)));
      kept.set(p.program, (found = any));
    }
    return found;
  };
}

/**
 * Whether the film asks its viewer questions, so what happens in it depends on the answers. A scene
 * that only asks isn't one that waits for the viewer (`waitsForViewer`): it still ends by itself.
 */
export const asksViewer = anywhere(isQuestion);

/**
 * Whether the film leaves something to chance, and is interactive: its chances are new each time
 * it's played from the beginning (spec 22, section 7.3). A linear film's never change.
 */
export const hasChances = anywhere(isChance);

/**
 * Whether `scene` runs one of these: in its own code, in a method that code calls, however deep, or
 * in what a variable of its own or of a learner's class starts at.
 */
function sceneRuns(p: Production, scene: SceneId, is: (node: AstNode) => boolean): boolean {
  const { types } = p.program;
  const entry = p.scenes.find((s) => s.id === scene)?.method;
  const own = types.find((t) => t.methods.some((m) => m.id === entry));
  if (!own) return false;
  const first = new Set(p.scenes.map((s) => s.method));
  const starts = types.filter((t) => t === own || !t.methods.some((m) => first.has(m.id)));
  const methods = new Map(types.flatMap((t) => t.methods.map((m) => [m.id, m] as const)));
  const seen = new Set<NodeId>();
  // A method nothing calls never runs, so only the scene's first and its listeners start it.
  const waiting: AstNode[] = [
    methods.get(entry!)!,
    ...own.listeners,
    ...starts.flatMap((t) => t.fields),
  ];
  let found = false;
  while (!found && waiting.length > 0) {
    walk(waiting.pop()!, (node) => {
      found ||= is(node);
      if (node.kind !== 'call' && node.kind !== 'functionCall') return;
      if (node.callee.kind !== 'user' || seen.has(node.callee.method)) return;
      seen.add(node.callee.method);
      const method = methods.get(node.callee.method);
      if (method) waiting.push(method);
    });
  }
  return found;
}

/** Whether `scene` may ask its viewer something. An export's window says so. */
export const sceneAsks = (p: Production, scene: SceneId): boolean =>
  asksViewer(p) && sceneRuns(p, scene, isQuestion);

const isFilmVariable = (node: AstNode): boolean => node.kind === 'filmRef';

/** Whether a film's variables may hold something else than when it was measured. */
const isUnsettled = anywhere((node) => isInteractiveBlock(node) || isChance(node));

/**
 * Whether `scene` may run for another time than it was measured: by an answer, by chance, or by a
 * film variable that one of those, or the viewer, may have set in another scene.
 */
export const sceneVaries = (p: Production, scene: SceneId): boolean =>
  isUnsettled(p) &&
  sceneRuns(p, scene, (node) => isQuestion(node) || isChance(node) || isFilmVariable(node));

/** The production as a film of kind `filmKind`. A pure change: its blocks stay as they are. */
export const withFilmKind = (p: Production, filmKind: FilmKind): Production => ({
  ...p,
  manifest: { ...p.manifest, filmKind },
});

/** Each program as a linear film plays it, made once, as a program never changes and frames ask often. */
const linear = new WeakMap<Program, Program>();

/**
 * What a linear film leaves out: the viewer's events, and any this StoryStage doesn't know, from a
 * newer one's film. New events are nearly always the viewer's, and the runtime stops at one it doesn't
 * know, so a film that plays without it would stop for nothing.
 */
const leftOut = (event: string): boolean => isViewerEvent(event) || !findEvent(event);

function asLinear(program: Program): Program {
  const kept = linear.get(program);
  if (kept) return kept;
  const made: Program = program.types.some((t) => t.listeners.some((l) => leftOut(l.event)))
    ? {
        ...program,
        types: program.types.map((type) => ({
          ...type,
          listeners: type.listeners.filter((l) => !leftOut(l.event)),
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
