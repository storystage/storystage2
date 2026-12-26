# 23 Dragging while a film plays

- **Covers:** letting the viewer of an interactive film move the objects its maker chooses, by mouse, touch and keyboard
- **Work package:** WP7g (7.19)
- **Owner:** S3, with S6 (the block, Tiles, the import), S5 (the screen, Blocks), S2 (playing), S4 (the format), S7 (the Prompter) and D (the words)
- **Status:** first draft, 26 Dec 2026, for S2, S4, S5, S6, S7 and D to review. Nothing is built, and no code starts until it's agreed and the owner has answered section 9

## 0. Decisions this spec relies on

- [0051](../decisions/0051-joints-and-optional-events.md), changed on 25 Dec 2026: dragging comes in the first update after this release, "with a keyboard way to do the same thing" (the owner).
- [0097](../decisions/0097-scene-lengths-and-film-kind.md): films are linear or interactive. Dragging is for interactive films only.
- [Spec 22](22-games-and-rides.md), section 1, rule 4: nothing needs a drag. The keyboard way is also a way with plain buttons, so it works for touch, a switch and a screen reader.

## 1. What Alice does

S6 read this in Alice 3's program files (story-api 9.1.0). Nobody has watched it run, and none of the 34 starter worlds uses it.

- `addDefaultModelManipulation(setOfVisuals)` is one line with no blocks inside. With no objects listed, everything that can move can be dragged. Used twice, the second adds its objects to the first's.
- **Dragging an object** slides it level, at the height it was at. With Shift it goes up and down, and with Ctrl it turns about its upright axis.
- **Dragging anything else** moves the camera.
- There's no keyboard way, no sign of what can be moved, no limit on where it goes, and nothing runs after a drag.

## 2. The block

**let the viewer move {objects}**, beside "move {object} with the arrow keys" in both editors. It has no blocks inside. D has the last say on the words, and S6 on its name in the code; here it's `viewerMove`.

- **The maker always lists the objects.** A list can hold any `MovableTurnable` except the camera. Two of these blocks add up, as in Alice.
- **It counts as the viewer's** (`isViewerEvent`), so a linear film leaves it out, the Prompter refuses it there, and a scene that has it waits for the viewer (spec 03, sections 1.8 and 3.1).
- **A scene with nothing else never ends by itself.** That's already true of "move with the arrow keys". The studio's notes on a scene that waits must cover it too.

## 3. Moving something

The same three moves, whichever way the viewer makes them:

| Move | Mouse | Touch | Keyboard and buttons (section 4) |
| --- | --- | --- | --- |
| Slide along, at its own height | drag | drag | arrows, 10 cm a press, 1 m with Shift |
| Up and down | Shift and drag | the buttons | Page Up and Page Down |
| Turn | Ctrl and drag | the buttons | [ and ], an eighth of a turn |
| Put it back where it was picked up | the button | the button | the button |

- **The steps and keys are the scene view's own** (07-ux, section 7.2), so a maker already knows them. An arrow goes the way it points in the picture as the camera sees it at that press.
- **One object at a time.** A second finger does nothing.
- **A click is still a click.** A press that moves less than 6 pixels is a click, as in the scene view, and runs "when an object is clicked". Once it has moved further it's a drag, and no click fires when it's let go.
- **Where it can go.** It stays in the picture, on or above the ground, inside the walls of the Room, and no further from the camera than the scene is drawn. When the camera looks almost along the level it slides on, the level tilts towards the camera, as Alice's does, so a small movement doesn't send it far away.
- **Things don't block it.** It passes through other objects, as they do when blocks move them. "When {this} touches {that}" fires as it's dragged.
- **Riding.** An object riding on something can be moved and stays aboard, and one that carries others takes them with it. Putting something down on a boat doesn't put it aboard.
- **When a block is moving it too.** While it's held, it stays where the viewer has it. When it's let go, whatever is left of the block's movement carries on from there. A walk to the barn that's interrupted therefore ends beside the barn, not at it. A block that starts later goes where it says.
- **Paused, nothing can be moved,** as clicks do nothing (#1360). Pausing, stopping, a change of scene or leaving the window lets go of what's held.
- **Nothing is saved.** Moves last until the scene ends. Each play starts from the set-up, and Rehearse never changes it.

## 4. The keyboard way: Move things

A strip of ordinary buttons under the picture, shown only while a playing scene has something to move.

1. **Choose:** one button for each object, with its name ("Move the key").
2. **Move:** the chosen object's name, then buttons for the four directions, up, down, turn left, turn right, **Put it back** and **Done**. The keys in section 3 work while focus is in the strip. Enter or Esc is Done.

- **It isn't on the picture,** so it never covers the film or takes a click from it, and its arrow keys never reach "when an arrow key is pressed".
- **Buttons are 44 px,** and repeat while held, but nothing needs holding.
- **A screen reader** hears what was chosen, and where it was put down in words ("The key is to the left of the chest"), not each step.
- **An object that's out of the picture** stays in the list, and says so.
- **Where it shows:** Rehearse, the Screening room and full screen. The StoryStage Player (WP25) needs it when it plays such films.

## 5. The sign of what can be moved

- **A small round badge with a four-way arrow** at the top of each object that can be moved, in ink on amber with an outline, so it doesn't rely on colour. The studio draws it over the picture, as it does captions.
- **The mouse pointer** is an open hand over the object, and a closed one while holding it.
- **It shows while the scene plays and nothing is held.** It isn't drawn while the film is paused.
- **It's never in a film still or an exported film.**

## 6. In the parts

- **The stage (S3).** The object follows the pointer inside the stage, with no trip to the program and back, so it doesn't lag. Each frame it's held, the stage adds a `moveTo` of its own to the timeline, so everything that asks where it is gets the right answer.
    - **Contract:** a new kind of `Watch`, `{ kind: 'viewerMove', objects }`, says what can be moved, sent as the others are when the run starts. New calls pick up, step, put back and put down for the strip. New events say when something is picked up and put down.
    - **Tried on the test stage on 26 Dec 2026:** an object a block was moving drifted from the pointer unless it was put back every frame, and then finished the rest of its move once let go. A 30-second drag at 60 frames a second took about 0.6 ms a frame, on S3's PC, in a scene with one object. The Chromebook isn't measured.
- **Playing (S2).** The driver passes the watch on and ignores moves while paused. A move counts as the viewer taking part, as a click does. In a run with no viewer (an export, the check, the measuring of lengths) nothing is moved, so an exported film shows the objects where the scene has them. The export's window already says that a scene waits for its viewer.
- **The screen (S5).** The strip and the badge, shared by Rehearse and the Screening room. Look around and the scene view's handles are off during a run already, so neither can clash.
- **The format (S4).** A new version, as an older app can't play the block.
- **The Alice import (S6).** The block comes across. With no objects listed, it lists every model in the scene. The part that moves the camera is left out, and the report says so. The report's own line for these worlds then goes (`report.dragged`).
- **The Prompter (S7).** Its catalogue line, the refusal in a linear film through `isViewerEvent`, a tip, and evaluation cases.
- **The words (D).** The block, the strip, the badge's name, the guide and a class activity.

## 7. Not in this version

- Moving the camera by dragging, two objects at once, and objects that block each other.
- Choosing which of the three moves the viewer has. If makers want "slide only", it's a detail to add later, and films already made won't change.
- AR (spec 11) and projection (spec 13).
- The joystick and gamepad of spec 22, section 5. The strip is made of plain buttons, so 27.4 can use the same calls.

## 8. Checks before it's finished

- The stage's shared tests, on the test stage and the real one: each of the three moves, by drag and by step, ends in the same place; the limits; riding; an object a block is moving; pausing; a change of scene.
- A browser test each for mouse, touch and keyboard alone, and an axe check of the strip.
- By hand, on the reference Chromebook, a real iPad and a Mac: dragging doesn't scroll the page, the page still scrolls from the rest of the picture, and Ctrl and drag doesn't open a Mac's menu.
- 30 frames a second on the Chromebook with 20 characters while one is dragged.

## 9. For the owner: "when {this} is dropped on {that}"

Alice has nothing like it, and the owner hasn't asked for it. It would run blocks once, when the viewer lets go of one object while it's touching another. It would work the same by keyboard, when the viewer presses Done.

- **Without it,** a maker can use "when {this} touches {that}", which works today. But that fires as soon as they touch, while the viewer is still holding the object, even if it's only passing by.
- **With it,** sorting, matching and "put the key in the lock" work as people expect.
- **S3 recommends it,** in the same update, so the format and the Prompter's catalogue change once, not twice.

## 10. Estimate

S3's, on 26 Dec 2026. The other parts are S3's guesses until each session gives its own.

| Part | Days |
| --- | --- |
| The stage and its tests (S3) | 3 |
| The strip, the badge and Blocks (S5) | 2.5 |
| The Story API, Tiles and the import (S6) | 1.5 |
| Playing (S2) | 1 |
| The Prompter (S7), the words (D) and the format (S4) | 1.5 |
| Trying it on the devices | 0.5 |
| **All of it** | **10** |
| "When {this} is dropped on {that}" (S3, S6, S5, S7) | 1.5 more |

The stage's contract comes first. After that, most of the parts can be built side by side, so it's about a week and a half from start to finish, as S1 guessed. S1's guess included the design; this doesn't.

## 11. To settle in review

1. **S5:** should the strip be always open, or behind one **Move things** button? Does the badge stay for the whole scene, or fade once something has been moved?
2. **S5 and S2:** where the strip lives, so that Rehearse, the Screening room and later the Player share it. Full screen shows only the player’s own element (`RoughCut.tsx`), so the strip and the badge must be inside it.
3. **S6:** the names in the code, and whether `from` in the catalogue becomes `drag`.
4. **S2:** whether the program needs to hear about each pick-up, or only "dropped", if the owner wants it.
5. **S7:** whether the catalogue line fits in its budget.
6. **D:** the block's words, and "Move things".
