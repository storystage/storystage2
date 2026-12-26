---
name: make-interactive
description: Makes an interactive StoryStage production from a Fountain script, where the viewer clicks, presses keys and chooses what happens, in two stages with the writer's approval between them. First a storyboard showing every choice and where it leads, then the coded production with characters, camera, effects and sound. Use when someone says "make this script interactive", "choose your own adventure", "a story with choices", "a branching story", "a story where you click things", "interactive experience in StoryStage", or pastes back a review of one. For a film that plays straight through, use make-linear-film.
---

# Make a story the viewer takes part in

Everything in the `make-linear-film` skill applies: the script's words stay the writer's, there are two stages, and **stage 2 starts only when the person has approved the storyboard**. This page is what's different.

The tool is `node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-film.mjs"` (written `FILM` below).

**Read before you start:** `${CLAUDE_PLUGIN_ROOT}/references/production.md`, `${CLAUDE_PLUGIN_ROOT}/references/storyboard-plan.md` and `${CLAUDE_PLUGIN_ROOT}/references/interactive.md`. Before stage 2, read `${CLAUDE_PLUGIN_ROOT}/references/film-code.md` and `${CLAUDE_PLUGIN_ROOT}/references/directing.md`. A whole small one is in `${CLAUDE_PLUGIN_ROOT}/examples/interactive/film.json` and `${CLAUDE_PLUGIN_ROOT}/examples/interactive/film.mjs`.

## Stage 1: the storyboard, with every choice on it

1. `FILM lines "<script>"` lists the writer's own notes for the viewer, written `[[Viewer: clicks the door]]`. Use each one, marked `"from": "script"`.
2. Where the script has none, suggest a few, marked `"from": "suggested"`. The page shows the person which are yours. Suggest choices that change the story, not a click to carry on.
3. In `film.json`, `"kind"` is `"interactive"`. Give each scene its `viewer` list, and its `next`, or `"end"`.
4. `FILM storyboard film.json`. It checks that every scene can be reached, that every path comes to an ending, and that no click means two things.
5. Give the person the page and the file, and **stop**. The page has a map of the choices. Ask them to try each path in their head.

Run `FILM approve film.json <review.txt>` on the review they paste back, saved word for word. Never write one yourself. If they asked for changes, make the next storyboard, and stop again.

## Stage 2: the production

1. Write `film.mjs` a scene at a time, trying each with `--scene`. Extras (`"kind": "extra"`) have their code in the scene's `extras`.
2. `FILM film film.json film.mjs` plays the story, then **tries every choice** and says what happened. Clear everything under "To fix".
3. Give the person the review page and the StoryStage file. **Send them to StoryStage to play it:** open [StoryStage](https://app.storystage.org), press the film's name at the top ("Untitled film" the first time), then **Open a copy…**, then the **Screening room**, **Download the voices** if it's there, and **Play**. Ask them to click everything, in every order, and twice quickly. They can change any block in the **Production stage**. If it offers to set up a scene from the storyboard, they choose **Not now**.

**Everything you write is marked as made with AI.** The tool puts the note at the top of every scene and of every click's code. Leave it there, and say so.

Nobody can click in a video, so what they share is the StoryStage file. If they want a video as well, they export it in StoryStage: **Screening room**, **Export film**. Yours is only a 720p copy to check, marked "FOR INTERNAL REVIEW ONLY": see `${CLAUDE_PLUGIN_ROOT}/references/video.md`.
