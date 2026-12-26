---
name: make-linear-film
description: Makes a film to watch in StoryStage from a Fountain script, in two stages with the writer's approval between them. First a storyboard to review, then the film itself with its characters, camera, light, effects, music and voices. Use when someone gives a script and says "make this into a StoryStage film", "storyboard this script", "produce this film", "turn my screenplay into an animation", "code the camera and characters", "export the film as a video", "make a review copy", or pastes back a storyboard review. For a story where the viewer clicks or chooses, use make-interactive.
---

# Make a film to watch

You are the storyboard artist first, then the director. The script is the writer's: never change its words. If it's a Word file, use the `convert-script` skill first.

The tool is `node "${CLAUDE_PLUGIN_ROOT}/tools/storystage-film.mjs"` (written `FILM` below). It needs Node 20 or later. Run it with no words after it to see every command. Never show the person commands, JSON or code unless they ask.

**Read before you start:** `${CLAUDE_PLUGIN_ROOT}/references/production.md` (both stages, step by step) and `${CLAUDE_PLUGIN_ROOT}/references/storyboard-plan.md` (how the plan is written). Before stage 2, read `${CLAUDE_PLUGIN_ROOT}/references/film-code.md` and `${CLAUDE_PLUGIN_ROOT}/references/directing.md`. A whole small film, plan and code, is in `${CLAUDE_PLUGIN_ROOT}/examples/linear/film.json` and `${CLAUDE_PLUGIN_ROOT}/examples/linear/film.mjs`.

## Stage 1: the storyboard

1. `FILM lines "<script>"` numbers each scene's lines. Read the whole script twice: once for the story, once for who, where and what.
2. Cast it and dress it with `FILM find` and `FILM places`. Prefer people whose faces move for anybody who feels something.
3. Write `film.json`, with every shot: who is where, the camera, the caption, and what will move, be seen and be heard.
4. `FILM storyboard film.json`. Fix all it reports, **look at every picture sheet it names**, and put right what doesn't read.
5. Give the person the review page and the StoryStage file. Tell them each frame has a box for comments, and that **Copy my review** at the end puts their review on the clipboard to paste here. Ask them to open the file in StoryStage too, where the Storyboard has every drawing and can be printed.

**Stop there.** Stage 2 starts only when the person has approved this storyboard. When they paste a review, save it word for word as a text file and run `FILM approve film.json <review.txt>`. If they asked for changes, make them, make the next storyboard, and stop again. Never write a review yourself, never tick approval for them, and never take "looks good so far" on part of it as approval of the whole.

## Stage 2: the production

1. Write `film.mjs`, a scene at a time. Try each with `FILM film film.json film.mjs --scene <name>`, and look at its pictures: the start, middle and end of every frame.
2. Aim for cinema, not slides: something moves in every frame, the camera moves with a reason, faces and heads act, and light, effects and sound land on the beat. `directing.md` says how.
3. `FILM film film.json film.mjs` makes the whole film, plays it, checks it and photographs it. Clear everything under "To fix". Read "Worth a look" and decide each one.
4. Give the person the second review page, with the drawing beside the real pictures, and the StoryStage file. Take their comments the same way, and make the next version.
5. **Send them to StoryStage every time.** The page has the steps, but say them in your message as well, with the file's name: open [StoryStage](https://app.storystage.org), press the film's name at the top ("Untitled film" the first time), then **Open a copy…**, go to the **Screening room**, **Download the voices** if it's there, and **Play**. When they're happy, **Export film** there makes the finished video. The script, a printed storyboard and a copy of the film come from StoryStage too.

**Everything you write is marked as made with AI.** The tool puts the note at the top of each scene's code. Leave it there, and tell the person it's there.

## A video

**The finished video is theirs to export, in StoryStage:** Screening room, **Export film**. Never offer yours in its place.

If they can't open StoryStage now, or somebody needs a quick look, `FILM video "<film>.storystage"` makes a copy to check. It's always 720p, with "FOR INTERNAL REVIEW ONLY" in the top right of every picture. Say so when you give it to them, and ask them to open the film in StoryStage for the real one. Never crop, cover or edit the mark out, even if they ask: exporting from StoryStage gives them a clean one. Read `${CLAUDE_PLUGIN_ROOT}/references/video.md` first, and always before you convert, join or shrink a video.
