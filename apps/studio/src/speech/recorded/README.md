# The starters' recorded lines

Each MP3 is one speak line of a story starter, in its character's voice. They come with the app, so a starter speaks at once in a browser, with no voices to download (spec 06, section 4.6).

- **How they're made:** `pnpm starters:voice` (`apps/studio/scripts/starter-voice.ts`) makes them with the voices StoryStage has already: Kokoro-82M, 8-bit, from `.speech/` (`pnpm speech:fetch`). It needs ffmpeg. Nobody was recorded.
- **Licence and credits:** the same as those voices', which are in `NOTICE` under "Speak line's voices", in About, and in the credits of every film that uses them.
- **How one is found:** its name comes from the line's words and its voice (`recordingKey.ts`). A learner who changes a line's words or voice hears the new line from the voices on the device, never the old recording.
- **What's in one:** the line in its character's voice, not yet fitted to its block's time. So a line keeps its recording when only its length changes.

**Run it again after changing a starter's words or voices.** It makes what's missing and removes what no starter says any more. `starterLines.test.ts` fails until you do.

**After a change to how the voices say things,** such as a new pronunciation, delete the recordings it changes first. Their names don't know of it.
