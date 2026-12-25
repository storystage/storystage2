/**
 * The blocks that wait for the film's viewer (decision 0097; workplan 10.12): a click, a key or an
 * answer. They work only in an interactive film. This is the one list: the format, the player, the
 * editors' menus, the Alice import and the Prompter all ask here.
 */
import { EVENTS } from './events.ts';

/** The events that wait for a click or a key. The others happen by themselves. */
export const INTERACTIVE_EVENTS: readonly string[] = EVENTS.filter(
  (e) => e.from === 'click' || e.from === 'key',
).map((e) => e.name);

/** The questions to the viewer. */
export const INTERACTIVE_FUNCTIONS = [
  'getBooleanFromUser',
  'getStringFromUser',
  'getDoubleFromUser',
  'getIntegerFromUser',
] as const;

export type InteractiveFunction = (typeof INTERACTIVE_FUNCTIONS)[number];

export const isInteractiveEvent = (name: string): boolean => INTERACTIVE_EVENTS.includes(name);

/** For a Story API function's name: a learner's own function may have the same one. */
export const isInteractiveFunction = (name: string): name is InteractiveFunction =>
  (INTERACTIVE_FUNCTIONS as readonly string[]).includes(name);
