/**
 * The words on StoryStage's own screen that the video step (`video.ts`) finds its way by.
 *
 * **A released kit depends on them.** It opens the live web app, so if one of these is renamed
 * there, every copy a teacher has already downloaded stops making videos. `film.test.ts` checks each
 * against the app's messages. If it fails, keep the old words in the app, or bring out a new kit
 * first and tell people to update.
 */
export const APP_WORDS = {
  /** The Film menu's button, before the film's title. */
  filmMenu: 'Film: ',
  openCopy: 'Open a copy',
  production: 'Production stage',
  voices: 'Download the voices',
  voicesComing: 'Downloading the voices',
  screening: 'Screening room',
  /** The button above the film, the window it opens, and the button that starts it. */
  exportFilm: 'Export film',
  /** The first thing in that window below the check. */
  titleCard: 'Title card',
  big: '1080p',
  chooseFolder: 'Choose a folder',
  /** What the check says, one way or another, when it's done. */
  checkGood: 'Every frame matches its storyboard',
  checkFound: 'The automatic check found',
  checkFailed: 'The check couldn’t finish',
  /** With a straight apostrophe, whichever the app has. */
  refused: "can't be exported",
  saved: 'is saved',
} as const;
