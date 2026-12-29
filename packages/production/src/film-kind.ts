/**
 * Whether a film is linear or interactive (spec 03, section 1.8; decision 0097). A linear film is
 * watched. An interactive one waits for its viewer: a click, a key or an answer. The kind is
 * `manifest.filmKind`, which the learner chooses; the program never decides it, except for a film
 * made before there was a choice, and for an Alice world.
 */
import {
  mapChildren,
  walkProgram,
  type AstNode,
  type Expression,
  type NodeId,
  type Program,
} from '@storystage/ast';
import { isViewerEvent, isViewerQuestion, type ViewerQuestion } from '@storystage/story-api';
import type { FilmKind, Production } from './types.ts';

/**
 * The Story API question a block asks the viewer, or `null`. A learner's own function never is, and
 * nor is a question put as a step, whose answer goes nowhere: the program check refuses it.
 */
const questionOf = (node: AstNode): ViewerQuestion | null =>
  node.kind === 'functionCall' && node.callee.kind === 'story' && isViewerQuestion(node.callee.name)
    ? node.callee.name
    : null;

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

/** The production as a film of kind `filmKind`. A pure change: its blocks stay as they are. */
export const withFilmKind = (p: Production, filmKind: FilmKind): Production => ({
  ...p,
  manifest: { ...p.manifest, filmKind },
});

/** What a question gives in a linear film, which has nobody to ask: no, no words, or 0. */
function emptyAnswer(id: NodeId, question: ViewerQuestion): Expression {
  switch (question) {
    case 'getBooleanFromUser':
      return { id, kind: 'boolean', value: false };
    case 'getStringFromUser':
    case 'getChoiceFromUser':
      return { id, kind: 'text', value: '' };
    case 'getDoubleFromUser':
      return { id, kind: 'number', value: 0 };
    case 'getIntegerFromUser':
      return { id, kind: 'wholeNumber', value: 0 };
  }
}

function answered(node: AstNode): AstNode {
  const question = questionOf(node);
  return question ? emptyAnswer(node.id, question) : mapChildren(node, answered);
}

/** Each program as a linear film plays it, made once, as a program never changes and frames ask often. */
const linear = new WeakMap<Program, Program>();

function asLinear(program: Program): Program {
  const kept = linear.get(program);
  if (kept) return kept;
  const made: Program = hasInteractiveBlocks(program)
    ? {
        ...program,
        types: program.types.map(
          (type) =>
            answered({
              ...type,
              listeners: type.listeners.filter((l) => !isInteractiveBlock(l)),
            }) as typeof type,
        ),
      }
    : program;
  linear.set(program, made);
  return made;
}

/**
 * The program as the film plays it, for the runtime. In an interactive film, and in one with no
 * interactive block, that's the film's own. In a linear film the viewer's events aren't there, so
 * they do nothing, and each question is its empty answer. Every other block keeps its id, so
 * errors and highlights still find it, and the learner's own program isn't touched.
 *
 * It is the same object for the same program and kind, so it also tells whether two runs played
 * the same code.
 */
export const playedProgram = (p: Production): Program =>
  isInteractive(p) ? p.program : asLinear(p.program);
