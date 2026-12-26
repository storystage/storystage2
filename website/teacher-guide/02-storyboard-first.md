---
title: 2. Storyboard first
description: Why a scene's code waits until it has been storyboarded, and how sketches and stand-ins work.
order: 12
---

# 2. Storyboard first

In StoryStage, **a scene's code stays closed until the scene has been storyboarded.** Learners need:

- a **logline** and a **synopsis** for the film;
- a **heading** for the scene (place and time);
- at least one **frame** in the scene.

Until then, the Production stage says, in plain words, what is still to do, with a button to **Go to the Storyboard**.

![The Production stage before the storyboard is ready: a note saying to add a scene in the Storyboard, and a Go to the Storyboard button](../screenshots/code-not-yet.png)

## Why

- **It's how films are made.** Studios storyboard before they animate, because changing a plan is cheaper than changing a finished scene.
- **It's how programs are made.** The storyboard is the specification: what should be on screen, who says what, and how long it lasts. Coding becomes "make it match the plan", and the automatic check can tell learners where it doesn't. Every UK curriculum asks for this: plan, build, test, improve.
- **It keeps the story the learner's.** The ideas are settled in their own words before any code, or any help from the Prompter, is involved.

## Sketches, not drawings

Frames are built from **sketches**: black-and-white drawings of every model in Backstage, from four sides and in a few poses. Learners drag them onto the frame and place them. They can't paste in pictures from elsewhere. This keeps the storyboard quick to make, means every sketch stands for something that can actually go on the stage, and avoids copyright problems with pictures from the internet.

## When a character isn't in Backstage

Learners can search all of Backstage from the sketch library. If what they need isn't there:

- if the class allows imports, a teacher (or the learner) can import a model ([Backstage and licences](07-backstage-and-licences.md));
- otherwise the learner places a **stand-in**: a labelled outline ("dragon") that works on frames and on the stage. If the real model arrives later, it replaces the stand-in, and the code keeps working.

## Set the stage

The first time a scene is opened on the Production stage, StoryStage offers to **set it up from the storyboard**: place the characters, props, scenery, backdrop and camera as the frames show. Learners can choose what to place, and move anything afterwards. It's one step, so **Undo** removes it all.

## Linear or interactive

Next to the Arc, learners choose the **Kind of production**:

- **Linear:** it plays straight through, like a film at the cinema. **A blank linear film** starts this way.
- **Interactive:** it waits for its viewer to click or press a key, then answers. Quizzes, games, choose-your-path stories and click-and-find mysteries are interactive. **A blank interactive film** starts this way. Choosing Interactive here sets the Arc to **Free**, but learners can then choose another. **Make this film interactive**, in the **New** menu on the Production stage, leaves the Arc as it is. The guided film **Make your film interactive**, in **Learn**, shows learners how.

If the film's details at the top are rolled up, press **Unfold** to see the choice. Each device remembers this, so on a shared one somebody else may have rolled them up.

Learners can change their minds at any time:

- **In a linear film,** the **New** menu doesn't offer the click and key events. It says that these are for interactive films, with a button, **Make this film interactive**.
- **If a film that uses clicks or keys is made linear,** those blocks are kept but do nothing, and they work again if it's switched back. A linear film doesn't wait, so if a scene may never play without a click or a key, StoryStage names it and asks first. In a story with a choice, such as two doors, both endings may play, one after the other.

**Films made before this choice was added** still work as they did: a film with a click or key event opens as interactive, and any other as linear.

**An exported film** is an ordinary video, so nobody can click in it ([The Screening room](04-screening-room.md)). Show interactive films in StoryStage instead.

## How long a scene lasts

Learners give each frame a length, and a scene's **planned** length is its frames added up. Once the scene has been rehearsed to the end, StoryStage also shows how long its blocks really take: **Planned 3 s, now 7 s**.

- **The plan is the learner's.** StoryStage never changes it by itself. A scene whose blocks take longer than planned isn't cut off.
- **When the two differ,** learners decide which is right. They can change the blocks, change a frame's length (in the Storyboard or the Production stage), or press the button, such as **Plan 7 s**, to make the plan match. A frame can be 30 seconds at most, so when a scene is too long for its frames, StoryStage asks for another frame instead.
- **If "now" isn't showing,** something has changed since the scene was last measured, or it hasn't been rehearsed to the end. Choose **Rehearse** again. The automatic check and the Screening room measure it too.
- **"Now 7 s+"** means that the scene then waits for the viewer, so it can last longer.

**In class:** ask "Is the plan wrong, or the code?" before anyone presses the button. A pause that's too long is a bug. A line of speech that needs more time than they expected is a reason to change the plan.

## Imported Alice worlds

A school can let learners code a world imported from Alice before it has a storyboard (the setting `storyboard.allowImportedWithoutStoryboard`). Every new production still starts with the Storyboard.
