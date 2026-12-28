---
title: 3. The code editors
description: Blocks and Tiles, two views of the same code; the text view; and Rehearse.
order: 13
---

# 3. The code editors

StoryStage has two code editors. They show **the same code** in two ways, and learners can switch at any time without losing anything.

| | Blocks | Tiles |
|---|---|---|
| **Looks like** | Blocks that snap together, made with Blockly (the engine behind many block editors) and styled like Alice's tiles | Rows of tiles in a structured list, as in Alice |
| **Good for** | Learners who know block coding already | Seeing the structure of a program, and longer programs |
| **Both** | Drag and drop, so no typing errors; full keyboard control; the same actions, loops and events | |

![The Tiles editor with the owl's code for frame 1.1: frame a wide shot, spread wings, move to the key](../screenshots/tiles.png)

The first time a learner switches, StoryStage explains that the program stays the same, "like one story in a picture book or a chapter book". The school sets the **default editor**, and can **lock** it so pupils can't switch ([Class set-up](06-class-set-up.md)).

**The pilot study.** In the pilot, StoryStage studies which editor works better for which learners. Your class may be given one default, and another class the other. The study measures what learners achieve, not just which they prefer.

**More room for the code:** in Blocks, choose **Roll up** to put the list of blocks away, and **Unfold** to bring it back. It helps with large text or a small screen.

## What learners code

Each character has **actions** (move, turn, turn to face, say, think, **speak line** aloud in the character's voice, **play** a sound, and moving parts of the body such as the head or an arm) and **questions** (how far away something is, whether it can be seen). Learners combine them with:

- **do in order** and **do together** (actions at the same time);
- **count** (repeat a number of times), **while**, and **for each**;
- **if** (a choice);
- **variables**, and their own named actions and questions, which can take **inputs** (parameters), such as how many times to hop. An action can belong to a character, such as "penguin waddles": written once, it works in every scene;
- **events**: when the scene starts, when something is clicked, when a key is pressed, when something comes into shot. The click and key events are for [interactive films](02-storyboard-first.md#linear-or-interactive).

These are the ideas the computing curricula ask for at primary and early secondary: sequence, repetition, selection, variables, and decomposition. Learners meet them by making characters act.

**Blocks go inside a method.** A block dropped anywhere else goes back where it came from, so nothing is ever left loose. Blocks can be **copied and pasted**, in both editors.

## Markers: send a character to a place

A character can walk to a prop or to another character. To send one to an empty place, use a **marker**, like the mark on the floor of a film set that shows an actor where to stop.

1. On the Production stage, press **Look around**. Hold down **Circle round** to the right until you see the stage from the back, then press **Zoom in** four times.
2. Press **Add a marker here**. The marker goes where you are, up in the air.
3. In **Objects in this scene**, press **Put on the ground**. Then press **Rename** and give it a name, such as "by the tree". StoryStage makes it one word: byTheTree.
4. Drag in a **walk to** block, and choose the marker from the list that opens.

**Move the marker, and the code still works.** The character goes to the marker's new place, with no blocks to change.

**A marker is only a place to go to or face.** It can't move, speak or be sat on, and it never shows in Rehearse or in the finished film.

**If a character hangs in the air,** its marker is off the ground, and the block is **move to**. Press **Put on the ground**, or use **walk to** instead.

**The camera can have a marker too.** Find a good view with **Look around** and add a marker there, but leave it in the air. Then use the camera's **move to and line up with** block.

Guided film 6 in **Learn**, Mark the spot, teaches this step by step.

## The text view

A **text view** shows the same program as text, in a style like Python, and lights up each line as it runs. Learners can't type in it. It's a bridge to text programming at KS3 and beyond, not a replacement for it.

## Rehearse

**Rehearse** plays the current frame. Encourage learners to **predict before they press it**: "What will the owl do?" Then compare. Each block lights up as it runs, so they can see where it went wrong, and **Undo** names each step ("Make owl say Hello"), so going back is easy.

## Keyboard and accessibility

Every drag has a keyboard alternative: select a tile or block, choose **Move to…**, and pick the place with the arrow keys. [Accessibility](09-accessibility.md)
