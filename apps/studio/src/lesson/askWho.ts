import { words } from '../strings.ts';

/**
 * A message that says to ask your teacher, as it reads with no class list: a learner at home may
 * have no teacher (D, 28 Dec 2026). The saver's messages are written once, for a class.
 */
export const askWho = (message: string, atHome: boolean): string =>
  atHome
    ? message
        .replace('Ask your teacher.', () => words.t('lesson.askAdult'))
        .replace('or ask your teacher.', () => words.t('lesson.orAskAdult'))
        .replace(', or ask your teacher to.', '.')
    : message;
