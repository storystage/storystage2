import { createContext, useCallback, useContext } from 'react';
import { words } from '../strings.ts';

/** What `packages/` says of a newer StoryStage's film or model pack, in each way it says it. */
const UPDATE = /Update StoryStage(?: to (?:open|change) it|, or ask your teacher to)\./;

/**
 * A message that says to ask your teacher, as it reads with no class list: a learner at home may
 * have no teacher (D, 28 Dec 2026). The saver's messages are written once, for a class.
 *
 * In the browser version there's nothing to press to update, and loading the page again does it
 * (S5, 30 Dec 2026). So a message that says to update says that instead, class list or not:
 * `reload`, or that and to try again. It never says that the newest one will open the film, as a
 * Windows app somewhere else may be newer still.
 */
export const askWho = (
  message: string,
  atHome: boolean,
  inBrowser = false,
  reload = words.t('lesson.reload'),
): string => {
  const said = inBrowser ? message.replace(UPDATE, () => reload) : message;
  return atHome
    ? said
        .replace('Ask your teacher.', () => words.t('lesson.askAdult'))
        .replace('or ask your teacher.', () => words.t('lesson.orAskAdult'))
        .replace(', or ask your teacher to.', '.')
    : said;
};

/** Who is there to ask, for a panel far below `App`, which gives it. One in a test is in a class. */
export const AskWhoContext = createContext({ atHome: false, inBrowser: false });

/** `askWho`, for whoever is using this StoryStage. */
export function useAskWho(): (message: string) => string {
  const { atHome, inBrowser } = useContext(AskWhoContext);
  return useCallback((message) => askWho(message, atHome, inBrowser), [atHome, inBrowser]);
}
