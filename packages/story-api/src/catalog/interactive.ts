/**
 * The blocks that wait for the film's viewer (decision 0097; workplan 10.12): a click, a key, moving
 * something (spec 23) or an answer. They work only in an interactive film. This is the one list: the format, the player, the
 * editors' menus, the Alice import and the Prompter all ask here.
 */
import { EVENTS } from './events.ts';

/**
 * The events that wait for a click, a key, the joystick, or something moved by the viewer. The others happen by themselves. A scene listening for
 * one of these waits for the viewer; one with only a question doesn't (spec 03, section 3.1).
 */
export const VIEWER_EVENTS: readonly string[] = EVENTS.filter((e) =>
  ['click', 'key', 'drag', 'dropped', 'steer', 'button'].includes(e.from),
).map((e) => e.name);

/** The questions to the viewer. */
export const VIEWER_QUESTIONS = [
  'getBooleanFromUser',
  'getStringFromUser',
  'getDoubleFromUser',
  'getIntegerFromUser',
  'getChoiceFromUser',
] as const;

export type ViewerQuestion = (typeof VIEWER_QUESTIONS)[number];

/**
 * The events that do what they say by themselves (`alone`): a block inside one never runs. An older
 * film may have some there, so the editors still show them, but nothing more can be put in.
 */
export const holdsNoBlocks = (event: string): boolean =>
  EVENTS.some((e) => e.name === event && e.alone);

export const isViewerEvent = (name: string): boolean => VIEWER_EVENTS.includes(name);

/** For a Story API function's name: a learner's own function may have the same one. */
export const isViewerQuestion = (name: string): name is ViewerQuestion =>
  (VIEWER_QUESTIONS as readonly string[]).includes(name);
