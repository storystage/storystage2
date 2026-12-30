# 23 Dragging while a film plays

- **Covers:** letting the viewer of an interactive film move the objects its maker chooses, by mouse, touch and keyboard
- **Work package:** WP7g (7.19)
- **Owner:** S3, with S6 (the block, Tiles, the import), S5 (the screen, Blocks), S2 (playing), S4 (the format), S7 (the Prompter) and D (the words)
- **Status:** reviewed by S1, S2, S4, S5, S6, S7 and D on 26 Dec 2026. The stage's part is built (`stage.viewer`), but for its timing on the Chromebook, the driver's part (`Playback`), and the strip (`MoveThings` in `packages/ui`), with its link to the stage and the badges (`apps/studio/src/moving`), which no screen shows yet; nothing else is yet

## 0. Decisions this spec relies on

- [0051](../decisions/0051-joints-and-optional-events.md), changed on 25 and 26 Dec 2026: dragging comes in the bigger release after the first update (0105), "with a keyboard way to do the same thing" (the owner), and "when {this} is dropped on {that}" comes with it.
- [0097](../decisions/0097-scene-lengths-and-film-kind.md): films are linear or interactive. Dragging is for interactive films only.
- [Spec 22](22-games-and-rides.md), section 1, rule 4: nothing needs a drag. The keyboard way is also a way with plain buttons, so it works for touch, a switch and a screen reader.

## 1. What Alice does

S6 read this in Alice 3's program files (story-api 9.1.0). Nobody has watched it run, and none of the 34 starter worlds uses it.

- `addDefaultModelManipulation(setOfVisuals)` is one line with no blocks inside. With no objects listed, everything that can move can be dragged. Used twice, the second adds its objects to the first's.
- **Dragging an object** slides it level, at the height it was at. With Shift it goes up and down, and with Ctrl it turns about its upright axis.
- **Dragging anything else** moves the camera.
- There's no keyboard way, no sign of what can be moved, no limit on where it goes, and nothing runs after a drag.

## 2. The block

**let the viewer move {objects}**, beside "move {object} with the arrow keys" in both editors. It has no blocks inside, and the catalogue says so with a mark (`alone`) that the editors and the Prompter share. "Move {object} with the arrow keys" gets the same mark: today both editors offer it a place for blocks that never run (S6, S7). A film made before this may have some there. They stay in the film and are still shown under the event in both editors, where they can be taken out or moved elsewhere, but no more can be put in. They never run, as before, and one line beside them, the same in both editors, says so: "What’s in here never runs. Move it to “when an arrow key is pressed”, or take it out." (D; the event's name comes from the catalogue.) Once the last one has gone, so has the place (S6, S5). Both lines beside an event, this one and section 9's, come from `neverRuns` in the Story API's `editing`, and `canDrop` refuses a block put in: "This event works by itself, so no blocks go inside it." Inside "let the viewer move", where only a file changed by hand could have a block, the line is "What’s in here never runs. Take it out." (S6). The words are agreed with D. In the code it's `letViewerMove`, with one argument, `objects`, a list of `Model`. A `Model` is anything that's drawn, so the type is the whole rule for what the list can hold (S6).

- **The maker always lists the objects,** one at a time, as for a click (spec 14, section 2.3, item 5). A list can hold any `MovableTurnable` that's drawn in the picture: not the camera, not a marker, which is a place and never moves while a film plays, and not a placed light, as there's nothing to take hold of. A light riding inside a lantern goes with it. The rule lives once, in the Story API, for both editors, the Prompter and the import (S6). Two of these blocks add up, as in Alice.
- **It counts as the viewer's** (`isViewerEvent`), so a linear film leaves it out, the Prompter refuses it there, and a scene that has it waits for the viewer (spec 03, sections 1.8 and 3.1).
- **It holds for the whole scene,** from its start until it ends, as every "when …" block does. It isn't a step in the method, so it can't run twice, and an object listed twice counts once. **There's no way to switch it on or off part-way** in this version. A maker who needs that can put the part with things to move in a scene of its own.
- **A scene with nothing else never ends by itself.** That's already true of "move with the arrow keys". The studio's notes on a scene that waits must cover it too, and say what to do: "This scene waits for the viewer. Add something that moves the film on, such as go to (a scene) when one thing is dropped on another." (D)

## 3. Moving something

The same three moves, whichever way the viewer makes them:

| Move | Mouse | Touch | Keyboard and buttons (section 4) |
| --- | --- | --- | --- |
| Slide along, at its own height | drag | drag | arrows, 10 cm a press, 1 m with Shift |
| Up and down | Shift and drag | the buttons | Page Up and Page Down |
| Turn | Ctrl and drag | the buttons | [ and ], an eighth of a turn |
| Put it back where it was | the button | the button | the button |

- **The steps and keys are the scene view's own** (07-ux, section 7.2), so a maker already knows them. An arrow goes the way it points in the picture as the camera sees it at that press.
- **One object at a time.** A second finger does nothing.
- **A click is still a click.** A press that moves less than 6 pixels is a click, as in the scene view, or 12 with a finger, which is less steady (to be tried on the devices). It runs "when an object is clicked". Once it has moved further it's a drag, and no click fires when it's let go.
- **Small things are easy to pick up.** A drag can start anywhere within 22 pixels of an object's middle, so a small key has a 44-pixel target. An object that can be moved and is right under the pointer always comes first. Only if there's none does the nearest to the pointer in the picture, within those 22 pixels, win. A click still has to be on the object itself.
- **Where it can go.** Its middle stays in the picture. It stays on or above the ground, inside the walls of the Room, and no further from the camera than the scene is drawn. On ground you can see into, such as the sea, it can go under. The sea floor is ordinary ground.
- **Something that starts outside those limits doesn't jump** when it's picked up. The limits stop it going further out and never pull it in, so a fish below the ground can stay at its depth or come up, and one outside the picture can come in.
- **Looking along the level.** When the camera looks almost along the level it slides on, the level tilts towards the camera, as Alice's does, so a small movement doesn't send it far away. That's within 6 degrees of the level; seen from further above or below, the object stays exactly under the pointer. **A tall thing comes nearer as it's dragged down, wherever it's held.** What counts is its foot: if the camera is above that, or level with it, down in the picture is nearer, even for a tree held by its top. Its middle, or where it's held, is then not exactly under the pointer when it's above the camera. Something wholly overhead, such as a bird, comes nearer as it's dragged up. The scene view's drag follows the same rules, so what a maker sees while setting up is what a viewer gets.
- **Things don't block it.** It passes through other objects, as they do when blocks move them. "When {this} touches {that}" fires as it's dragged, each time they start to touch. So that a wavering hand doesn't set it off again and again, two things that touched while the viewer was moving one count as apart only once there are 5 cm between them. The same goes for "gets within". By the block's usual rule, a touch is ignored while its last run is still going.
- **Hidden things can't be moved.** An object that's invisible or faded right away has no badge and no button, and a press goes through it to what's behind. If it's hidden while held, it's put down where it is. When it shows again, so do its badge and button.
- **Riding.** An object riding on something can be moved and stays aboard, and one that carries others takes them with it. Putting something down on a boat doesn't put it aboard.
- **When a block is moving it too.** While it's held, it stays where the viewer has it. When it's let go, whatever is left of the block's movement carries on from there. A walk to the barn that's interrupted therefore ends beside the barn, not at it. A block that starts later goes where it says. With the buttons or keys it's held only for each step, so someone who chooses an object and stops to think doesn't pin it (S2).
- **Paused, nothing can be moved,** as clicks do nothing (#1360). Pausing, stopping, a change of scene or leaving the window lets go of what's held.
- **Going back undoes the moves,** as it does what a click did. The Screening room's bar plays the scene again from its start up to the point chosen, with nobody clicking or moving anything. Restart in Rehearse does the same.
- **Moves are never saved, recorded or sent.** They last until the scene ends. Each play starts from the set-up, and Rehearse never changes it.

## 4. The keyboard way: Move things

One **Move things** button under the picture opens a strip of ordinary buttons, which then stays open for the rest of the run (S5).

1. **Choose:** with up to eight objects, one button for each, showing its own name ("Old brass key"). A screen reader hears "Move Old brass key". With more, a list of the names, with a box to find one by typing. With only one object, opening the strip chooses it.
2. **Move:** the chosen object's name, then buttons for the four directions, up, down, turn left, turn right, **Big steps**, **Move it to…**, **Put it back** and **Done**. The keys in section 3 work while focus is in the strip. Enter is Done, unless focus is on one of the buttons, which it then presses. So is Esc, but not in full screen, where the browser uses it to leave full screen. On a pause nothing can be dropped, so neither key ends the move, and closing the strip then keeps what's chosen for Done after Play.

- **Big steps** stays on until it's pressed again, and makes each step 1 m, so nobody needs Shift.
- **Move it to…** shows the scene's other objects that aren't hidden as another row of buttons inside the strip, or as the list with its box when there are more than eight. It isn't a menu, as a menu opens outside the player and nobody would see it in full screen (S5). It puts this object touching the one chosen, at that one's height, within the same limits as a drag, and says so if there isn't room. It lists them all, so it doesn't give a game's answer away. Without it, a sorting game would be quick with a mouse and very slow without one (D).
- **Put it back** returns it to where it was before the viewer first moved it, or first moved it since a block last did. That helps someone who has got lost, even after they've let go (S5). It doesn't count as dropping it.
- **It isn't on the picture,** so it never covers the film or takes a click from it, and no key pressed in it reaches the film: not the arrows, not Space on a button, not a letter typed in the box that finds an object.
- **The page doesn't jump.** If any scene in the run has something to move, the button's row has its space from the start of the run. In a scene with nothing to move, the button is off.
- **Focus isn't lost.** On a pause the strip's buttons stay, switched off in a way that keeps focus. If the scene ends with focus in the strip, it goes to the play control.
- **A question to the viewer** (`22-games-and-rides.md`, section 7) has the row under the picture while it's asked, in place of the button and the strip, and there are no badges. After the answer, the strip is as it was, open or closed. If the focus was in it, the strip has it back.
- **Done ends the move,** and so does choosing another object.
- **Buttons are 44 px,** and repeat while held, but nothing needs holding. **A big step is one for each press,** held or not: it's a metre, so repeating it would go too fast to stop (S3). A direction button steps **as it's pressed down**, not as it's let go, so that holding it can repeat. That's allowed (WCAG 2.5.2): the opposite button and **Put it back** both undo it. Please don't change it to act on release.
- **A screen reader** hears:
    - at the start of the scene, that things can be moved, and which: "You can move things in this scene: Old brass key, Treasure chest." With more than eight, it hears how many. It's said once for each scene in a run, and it's also the **Move things** button's description, so it can be heard again if the film's own voices cover it;
    - where the object is, once the presses have stopped for about a second ("Old brass key is to the left of Treasure chest"), and again at Done, but not each step;
    - at once, when it can't go any further that way. What it's touching is said with where it is, once the presses stop, so pushing it along a wall doesn't repeat it.
- **The buttons are enough by themselves,** as NVDA and JAWS often keep the arrow keys for reading the page.
- **An object that's out of the picture** stays in the list, and says so.
- **An object that's hidden** leaves the list, and comes back when it shows. If it was the one chosen, focus goes to the start of the strip, and a screen reader hears why.
- **Where it shows:** Rehearse, the Screening room and full screen, as a row inside each one's player element (`.sr-player` in `RoughCut.tsx`), and outside its controls, so its arrows don't reach the film (S2). In full screen the picture gets shorter and isn't covered. The StoryStage Player (WP25) needs it when it plays such films.

## 5. The sign of what can be moved

- **The move badge,** a small round badge with four arrows, is at the top of each object that can be moved, in ink on amber with an outline, so it doesn't rely on colour. The studio draws it over the picture, as it does captions.
- **The mouse pointer** is an open hand over the object, and a closed one while holding it.
- **It shows for the whole scene,** as someone may move one thing and never learn that the others move too. It hides on an object while that object is dragged, unless something is in front of it, and on all of them while the film is paused. A small thing dragged along the ground onto a bigger one goes behind it, and its badge then shows where it is (S5). It sits behind captions, and takes no clicks.
- **With more than eight objects to move in the picture,** badges would cover it, so only the object under the mouse has one. While the **Move things** strip is open and nothing is chosen yet, they all show; once one is chosen, only that one's stays. A finger can't hover, so on a tablet that button is the sign and the way to see them. Dragging works without opening anything (S5).
- **It's never in a film still or an exported film.**

## 6. In the parts

- **The stage (S3).** The object follows the pointer inside the stage, with no trip to the program and back, so it doesn't lag. On each frame it's held, the stage adds one `moveTo` of its own to the timeline, in `seek`, however many times the pointer moved. So everything that asks where it is gets the right answer.
    - **A long drag stays small.** Each new place takes over from the last one, unless another block started in between, as that block may have used it. So a drag of any length leaves one entry, plus at most one for each block that started during it. The stage's own entries have sequence numbers that neither the worker nor the player can ever use, as a clash would draw a wrong picture with no error (S2).
    - **Contract:** a new kind of `Watch`, `{ kind: 'viewerMove', objects }`, says what can be moved, sent as the others are when the run starts. New calls, together on `stage.viewer`, pick up, step, put back and put down for the strip. One more puts an object touching another, as one move, and answers whether it could. A new event, `drag`, says when something first moves, past the 6 pixels or on the first step, not on the press. The other new one is `dropped` (section 9). In the catalogue the two blocks are `from` these, and `VIEWER_EVENTS` and its test take in both, or they wouldn't count as the viewer's (S6, S7). For the screen, a callback on each frame, not kept as page state, gives each object's name, whether it's in the picture, and where its badge goes as a fraction of the picture. Where an object is comes as facts for the sentence: the nearest object, the direction from it as the camera sees it, and what it's touching.
    - **Tried on the test stage on 26 Dec 2026:** an object a block was moving drifted from the pointer unless it was put back every frame, and then finished the rest of its move once let go. Without joining, five minutes of dragging left 18,000 entries, and each frame then took 18 ms on S3's PC in a scene of 21 objects, against 0.1 ms at the start. Joined, 180 entries became one, or two with another block in between, and everything ended in the same place. The Chromebook isn't measured.
- **Playing (S2).** The driver passes the watch on. Only it knows about pausing, so the stage has a call to switch the viewer's moves on and off (`viewer.allow(on)`). Off lets go of what's held, and the driver uses it on a pause, Stop and the end; loading a scene lets go by itself. The program hears nothing about moves except "dropped". A block that starts within 0.1 s of a move goes from the true place, though a walk's speed or a question about distance may be that much out of date, as for a click. A move counts as the viewer taking part, as a click does, so going back, and a still from earlier in the scene, play it again without the moves. In a run with no viewer (an export, the check, the measuring of lengths) nothing is moved, so an exported film shows the objects where the scene has them. The export's window already says that a scene waits for its viewer.
- **The screen (S5).** The strip is a plain component in `packages/ui`, given a list of objects and callbacks, and it knows nothing of the stage. Rehearse, the Screening room and later the Player each use it, and the badge. Look around and the scene view's handles are off during a run already, so neither can clash. **As built in Rehearse (28 Dec):** the button's space is under the picture before a run, in a scene that has something to move; each run has a new strip, and a run that ends with focus in it puts focus on Restart. **As built in the Screening room (28 Dec):** the row is inside the player, under the picture, and its space is there before Play. Full screen gives the picture the largest 16:9 that the row leaves room for, and the row scrolls before it takes more than half the screen. A run is from Play at the film's start, or after its end, so a jump along the bar keeps the strip open. If a scene ends with focus in the strip, focus goes to Play, or to the picture in full screen. Letting go of something dragged doesn't count as the click a scene is waiting for.
- **Blocks (S5), as built (28 Dec).** What an event needs sits in its words, as in Tiles ("when {these} is dropped on {these}"), with "and" or "or" between the things. Until it's chosen it reads "???" with **choose ▾**. An event that holds no blocks has no place for one, and a block dropped there goes back and says why. Why an event never runs is a note over the code.
- **The format (S4).** Both blocks go into 1.21.0, the one version for everything the next release adds (`03-production-format.md`, section 1.2), after the markers' 1.20.0 (#1393). An older app opens such a film to look at only, with nothing to drag, and a scene that waits only for dragging ends there by itself. What a scene waits for (`viewerActs`) gives a third answer, `moves`, beside clicks and keys, for either block, so that such a scene isn't described as waiting for a key. The Screening room's note then says to move something, in D's words (S2).
- **The Alice import (S6).** The block comes across. With no objects listed, it lists every object in the scene that can be on the list, 3D text included, as Alice does. That's about 35 in a typical starter world and 314 in the largest, which is why the strip and the badges have rules for many. Anything in Alice's own list that can't move here, such as the ground or a room, is left out and named in the report. A list kept in a variable doesn't come across yet, so it's reported and left to choose. The part that moves the camera is left out, and the report says so. The report's own line for these worlds then goes (`report.dragged`).
- **The Prompter (S7).** Its catalogue line, the refusal in a linear film through `isViewerEvent`, refusing blocks inside it and objects it can't hold, a tip, and evaluation cases. Both events' lines add about 50 tokens, which fits easily.
- **The words (D).** The block, the strip, the badge's name, the guide and a class activity.

## 7. Not in this version

- Moving the camera by dragging, two objects at once, and objects that block each other.
- Choosing which of the three moves the viewer has. If makers want "slide only", it's a detail to add later, and films already made won't change.
- AR (spec 11) and projection (spec 13).
- The joystick and gamepad of spec 22, section 5. The strip is made of plain buttons, so 27.4 can use the same calls.

## 8. Checks before it's finished

- The stage's shared tests, on the test stage and the real one: each of the three moves, by drag and by step, ends in the same place; the limits, and starting outside them; riding; hiding what's held; one touch from a wavering hand; an object a block is moving; one that's in both this block and "move with the arrow keys"; pausing; a change of scene.
- A browser test each for mouse, touch, keyboard alone, and the strip's buttons alone, and an axe check of the strip. Keys typed in the strip never set off "when a key is pressed". By hand, the strip with NVDA.
- A ten-minute drag leaves only the entries section 6 allows, and its last minute takes no longer a frame than its first.
- A world with 60 objects to move: the list, by keyboard alone, and never more than one badge on the picture.
- By hand, on the reference Chromebook, a real iPad and a Mac: dragging doesn't scroll the page, the page still scrolls from the rest of the picture, and Ctrl and drag doesn't open a Mac's menu.
- 30 frames a second on the Chromebook with 20 characters while one is dragged.

## 9. "When {this} is dropped on {that}"

The owner chose on 26 Dec 2026 to have this in the same update. Alice has nothing like it. It runs blocks once, when the viewer lets go of one object on another. {this} is what the viewer let go of, and {that} is what it's on. Unlike "touches", it isn't matched the other way round: a key dropped on a lock isn't a lock dropped on a key. It works the same by keyboard, when the viewer presses Done. Neither {this} nor {that} can be a marker, as a marker has no size to touch. In the code it's `droppedOn`, with two lists of `Model`, `objects` and `onto`. It gives its blocks `object`, what was let go of, and `target`, what it's on. It takes `multipleEventPolicy`, as "touches" does (S6).

- **A second drop waits its turn** (S1, 28 Dec 2026), where any other event ignores a second one while its blocks still run. Otherwise a viewer who puts a second card on the pile while the first is still being cheered sees nothing happen, and in a sorting game the count is wrong. The learner can choose otherwise with the detail "if it happens again while running". Each drop that's waiting keeps its own {this} and {that}, and any still waiting are cleared when the scene ends or starts again.

- **Why "touches" isn't enough.** "When {this} touches {that}" stays as it is, but it fires as soon as they touch, while the viewer is still holding the object, even if it's only passing by.
- **What it's for:** sorting, matching and "put the key in the lock" work as people expect.
- **What "on" means.** It's touching {that}, or its middle is lined up with {that} in the picture, as the camera sees it, whether {that} is behind it or in front. Touching alone isn't enough: a slide keeps an object at its own height, so a key from a table would never touch a chest on the floor, however well it's lined up in the picture (S6). It's the same rule for the mouse, touch and the buttons, and **Move it to…** always passes it. In front counts because a small thing slid along the ground onto something bigger goes behind it: S3 found this in a browser, where a key let go over the middle of a chest was hidden behind it, 5 cm short of touching, and nothing ran. The cost is that a chest far behind the key counts too, or one far in front, if they're lined up and nothing nearer counts.
- **Only the viewer letting go counts,** or Done, and only if the object has moved. Being let go by a pause, a change of scene, leaving the window, being hidden or **Put it back** isn't a drop. But someone who moved it with the buttons, paused, and then presses Done has dropped it, if it's still where they left it (S5, 28 Dec 2026). One that was already on {that} when it was picked up, and is put down there again, is.
- **Dropped on two things at once,** it runs for only one, of those that such a block names: the one it's touching, or the most overlapped if it's touching two; and if it's touching none, the nearest one it's lined up with as the camera sees it. So a sorting game can't say "right" and "wrong" together, a table under the chest can't win, and a chest in front of a house comes before the house (S6). The stage works this out as it's let go, from the objects' boxes, so the test stage agrees with the real one. It sends one event, `{ kind: 'dropped', object, onto, at }`, with `onto` in this order: what it's touching, most overlapped first, then what its middle is lined up with, nearest first. Ties are settled by id, so the order is always the same. What rides on the object dropped, at any depth, is never in `onto`: a cat aboard a crate isn't what the crate was dropped on (S6). It sends nothing if `onto` is empty. The runtime takes the first in `onto` that any such block names with that object, and every block naming that pair runs (S2).
- **{this} must be something the viewer can move,** or the block can never run. The studio says so beside it, as it does for a click in a linear film (S5, S6): "The viewer can’t move {this}, so this never runs. Add it to “let the viewer move”." (D) It's said only when none of the objects can be moved, and not when a list is in a variable, as it can't be told (S6).
- **In the same update,** so the format and the Prompter's catalogue change once, not twice.

## 10. Estimate

On 26 Dec 2026, in each session's own working time with its test runs. Waiting for reviews, GitHub's checks and the devices isn't counted. These are rough guesses, and some sessions gave parts of a day, turned into hours here.

| Part | Hours | With "when {this} is dropped on {that}" |
| --- | --- | --- |
| The stage and its tests (S3) | 3 to 5 | 1 more |
| The strip, the badge, both screens and Blocks (S5) | 6 to 10 | 1 more |
| The Story API, Tiles and the import (S6) | 3 | 1 more |
| Playing (S2) | 4 at most | 1 more |
| The Prompter (S7), besides a paid evaluation run | 1 | 1 more |
| The words and an activity (D) | under 1 | |
| The format (S4; S3's guess) | 1 | |
| **All of it** | **about 18 to 25** | **about 5 more** |

The stage's contract comes first. After that, most of the parts can be built side by side. How long it takes from start to finish depends mostly on reviews, merges and trying it on real devices, which needs a person, so that's the plan's figure (S1), not this table's.
