/**
 * The words on one of the joystick's two buttons (spec 22, section 5.2), counted in one place for
 * the program check, both editors, the strip under the picture and the Prompter.
 */
import type { ListenerDecl } from '@storystage/ast';

/** The most letters and spaces they can have: the button is small, and beside the picture. */
export const BUTTON_WORDS_LIMIT = 12;

/** The words as the button shows them, or `null` for none, when it shows its number. */
export const buttonWordsShown = (words: string): string | null => words.trim() || null;

/** The words an event for a button puts on it, or `null` for none, or for any that don't fit. */
export function wordsOnButton(listener: ListenerDecl): string | null {
  const words = listener.event === 'buttonPress' ? listener.details['buttonWords'] : undefined;
  return words?.kind === 'text' && buttonWordsFit(words.value)
    ? buttonWordsShown(words.value)
    : null;
}

/**
 * What each button in a scene says, by its value (`button1`), for those with words of their own. The
 * first of the scene's events to give a button words decides.
 */
export function wordsOnButtons(listeners: readonly ListenerDecl[]): ReadonlyMap<string, string> {
  const says = new Map<string, string>();
  for (const listener of listeners) {
    const words = wordsOnButton(listener);
    const button = listener.args['button'];
    if (words !== null && button?.kind === 'enum' && !says.has(button.value))
      says.set(button.value, words);
  }
  return says;
}

/** Whether a button has room for `words`. No words at all is fine: it shows its number. */
export const buttonWordsFit = (words: string): boolean =>
  [...words.trim()].length <= BUTTON_WORDS_LIMIT;
