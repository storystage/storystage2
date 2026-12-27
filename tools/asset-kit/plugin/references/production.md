# Making a production, step by step

Two stages, and the person's approval between them. The tool won't make a film from a storyboard nobody has approved, or one that has changed since. That's on purpose: don't work round it.

## Before anything: at most four questions, all at once

**Always settle this one first, unless they've said: is it a film to watch (linear), or a story to take part in (interactive)?** StoryStage keeps it as the film's own setting. Then ask only what the script doesn't say: who will watch it, how long should it be (StoryStage stops at 10 minutes), is there a look they love? Suggest an answer to each. Carry on with your suggestions if they say "you choose".

Work in the script's folder, or a new folder beside it. The tool never writes over an earlier version: each is numbered.

## Stage 1: the storyboard

**Read the script like a director.** For each scene, write down for yourself: what changes in it, whose scene it is, and the one picture people will remember. Then choose shots that lead to that picture.

- **A frame is one shot.** Start a new one when the camera should cut: a new speaker, a reaction, a detail, a new place. Three to eight frames a scene, 3 to 8 seconds each.
- **Every line of speech is on a frame,** once. The tool says if one is missing. A line needs about a second for every two and a half words, and a breath after.
- **Vary the shots.** Wide to show where we are, medium for doing, close-up for feeling, two-shot for talking. Two alike in a row look like a jump.
- **Fill in `action`, `cameraMove`, `effects` and `sound` for every frame.** The person approves these too, and they're your plan for stage 2.
- **Description nobody speaks** (storytelling paragraphs) stays silent unless they want a narrator: ask. Ask too who is in a scene when the script doesn't say.
- **Offer casting choices.** `others` lists models that would also do, and `why` says why you chose this one. The page shows their pictures.

**In a longer film, or one with several people of the same kind, settle the cast first.** Brothers and sisters shouldn't have the same face, ages should read, and clothes and hair should tell people apart. Changing the cast later means a new storyboard.

Then make it, and look at the picture sheets yourself. Ask of each frame: can I tell who it is, what they're doing, and where, with the caption covered? Is anyone hidden, cut off or tiny?

**Give the person two files:** the review page (`….html`, opens in any browser) and the StoryStage file (`….storystage`, opens in StoryStage: the film's name at the top, then **Open a copy…**). Say what you'd like them to look at. Then stop.

## Reading a review

They paste the text back. Save it exactly as it is, and run `approve`. It prints the comments, frame by frame, and says whether the storyboard is approved.

- Not approved, or approved with somebody recast: make every change they asked for, or say why not. Make the next storyboard. List what changed in a few lines. Stop.
- Approved with comments: the comments are notes for stage 2.
- After approval you can still adjust where exactly people stand, how the camera is set, how long a frame lasts, and how its action, camera move, effects and sound are done, as long as it still does what those words said. If one of them has to change, say so when you give them the film. A change to the script, the cast, the set, a shot, a caption or a choice needs a new storyboard and a new approval. If you find in stage 2 that a frame can't work as drawn, say so and go back.

## Stage 2: the production

Work a scene at a time with `--scene`. Look at the pictures each time: the check can't see that a hand goes through a table. For each frame compare the drawing with the picture at the end of the shot, then look at the start and the middle for anyone sliding, facing the wrong way or passing through something.

The tool then prints, for each frame, how long it lasts and what moves. Use it as a last pass:

- "camera still", "nobody acts" or "no effects" in many frames together means it's still a slide show.
- A frame much longer than planned usually waits for a sound, or for blocks in order that should be together.

**Under "To fix"** are faults. **Under "Worth a look"** are the automatic check's doubts: some are meant, such as someone walking out of the picture.

**Every catch, hug, carry, hand-over and near miss:** look at it with `--closely <frame>`, which takes five pictures a second. The start, middle and end can all be right while somebody passes through somebody else for half a second in between. Work these out first: they take the longest.

**Leave the review video until the pictures are right,** if you make one at all. It's the slowest step, and it's only a copy to check: the person exports the finished film in StoryStage.

## What the person gets at the end

- The StoryStage file, **and a clear push to open it in [StoryStage](https://app.storystage.org)**: the film's name at the top, then Open a copy…. They watch it in the Screening room, can change anything, as every block is there to open, and use Export film for the finished video. If the Production stage offers to set up a scene from the storyboard, they choose Not now: you've done it. **Once they've changed a film in StoryStage, that copy is the one to keep.** You can't see changes made there, so a new version from you won't have them: say so before you make one.
- The review page, with the drawing beside the pictures.
- A few plain lines: what you made, what you'd still improve, and that the blocks are marked as made with AI.

## If somebody rushes or crawls just after a cut

Only when the film plays in StoryStage, not in the video: the computer paused for more than a quarter of a second at that cut, and StoryStage timed the walk from the shot before. The film is right. Play the scene again, with other apps closed. If it happens every time on that computer, start the walk later, with `s.at(0.5, …)`.

## When something isn't there

- **No Edge or Chrome:** no pictures. Say so, and ask the person to watch the film in StoryStage and tell you what they see.
- **No internet:** the drawings come from the kit, but a film can't be played without its models. Say so, and make it on a computer that can reach GitHub. Never hand over a film the tool hasn't played.
- **No model for someone:** offer the nearest three. A person's own model goes in through StoryStage's import (`prepare-models`), and has to be cast there afterwards.

## Rules that don't bend

- `rules.md`, beside this page, holds here too: no copies of well-known characters, and no pupils' faces, voices or full names.
- No weapons, blood or gore. If a script has a fight, tell it with looks, shadows, sound and a cut away.
- No more than three flashes in any second, anywhere: they can cause seizures. Lightning is one slow swell of light.
