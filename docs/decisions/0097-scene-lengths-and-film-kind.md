# 0097 A scene's length comes from the storyboard, and a film is linear or interactive

- **Status:** settled
- **Decided:** 24 and 25 Dec 2026, by the owner, on S2's cards; S1, S4 and S5 looked for faults in the design first
- **Source:** storystage/storystage2 issue 1293, and the owner's answers in the S2 session
- **Changes:** the 5-second wait in spec 03 (section 3.1, rule 11) and spec 08 (section 4), agreed between S2 and S4 on 8 Nov 2026

## What went wrong

An exported film has no viewer, so a scene that waits for a click ended 5 seconds after its last action. A short repeating timer kept moving that moment on. The scene never ended, the export stopped at 10 minutes, and the later scenes were missing (issue 1293).

S2 and S4 suggested a longest wait. The owner turned that down: "Scene lengths are specified in Storyboard - and should also be adjustable in Production Stage - so that should put the cap on how long a scene can run, not additional code. Scene code should work within that limit." They also asked whether the length could grow as the code needs more time, and whether learners could say that they're making a linear film or an interactive one.

## Decision

### Scene length

1. **The film keeps the learner's plan as they set it:** a scene's planned length is its frames' lengths added up. StoryStage never changes it, whether the learner rehearses, checks or exports.
2. **A scene can run for its planned length, or for as long as its own blocks need if that's longer.** So the length grows with the code, and no line is cut off. It's worked out each time and never saved.
3. **That length is a limit, not padding.** Timers and other events stop there, though a line or a move already under way finishes. A scene that finishes early still moves on early.
4. **The learner sees both figures,** such as "planned 3 s, now 7 s", with a button that makes the plan match. Lengths can be changed in the Storyboard and in the Production stage.
5. **A scene with no frames has no plan,** so where it would wait for the viewer it ends 5 seconds after its own blocks finish. Nothing moves that moment on.
6. **The 10-minute stop stays,** for a scene whose own blocks never end. The export names that scene.

### Linear or interactive

7. **A choice beside the Arc:** a linear film, to watch, or an interactive one, which waits for its viewer. (Built as **Kind of production**, the owner's words. The owner, 25 Dec 2026: it comes before the Arc, on the same row, and choosing Interactive sets the Arc to Free at first.)
8. **New films start linear.** Where the interactive blocks would be, the menu says that they're for interactive films, with a button to switch.
9. **Interactive blocks already made are kept,** but an event does nothing in a linear film, and a question gives an empty answer: no, empty text or 0. They work again if the film is switched back.
10. **Switching to linear warns the learner** if a scene can be reached only by a click, and names it.
11. **Films made before this open as they behave now:** interactive if they have an interactive block, otherwise linear. The same goes for an Alice world.
12. **An interactive film exported as a video has no viewer,** so points 2, 3 and 5 apply to it.

**The interactive blocks** are:

- the click events: `clickOnScreen` and `clickOnObject`;
- the key events: `keyPress`, `arrowKeyPress`, `numberKeyPress` and `moveWithArrowKeys`;
- the four questions to the viewer: `getBooleanFromUser`, `getStringFromUser`, `getDoubleFromUser` and `getIntegerFromUser`.

The owner's card named only the click and key events. S6 and S7 pointed out that the questions wait for the viewer too, and S1 added them, as the owner had asked for "interactive options (e.g. viewer click)" to be switched off in a linear film. Timers, collisions, distance and view events don't wait for the viewer, so they stay in both kinds of film.

**Corrected 25 Dec 2026:** this record first said that a question already gets an empty answer in an export. Only spec 02 said so: nothing runs the question blocks yet, and they're hidden until they work ([0100](0100-question-blocks-hidden.md)).

## Why

- **The plan isn't changed by the code.** S2's first draft made the plan itself grow. The check that says "This frame lasts 7 seconds; you planned 3" (11.6) would then always have passed, an export would have changed the film without being asked, and a timer could have pushed the length up at every measuring.
- **It isn't a strict cut-off.** S2 measured the six story starters: 13 of their 18 scenes run 2 to 6.5 seconds past their plan, so a strict one would cut lines short.
- **Linear first,** because most films are watched. A learner no longer adds a click that does nothing in the exported film without being told.

## What follows

In this order:

1. **The fix for issue 1293** (11.9, S2, with S4's review of `player.ts`), before the next release: one rule for the export, the credits' measuring and the check, and the export dialog says so beforehand.
2. **Planned and current lengths on screen** (10.11, S5 with S2).
3. **Linear or interactive** (10.12): the film's format (S4), the Storyboard, both editors' menus and the warning (S5), the Alice import (S6), the Prompter (S7) and the words (D).

**Lessons that use an interactive block** must tell learners to switch to interactive first: the class films (S4), the study's task 4 (S5), and the teacher guide and the slides (D). None of Learn's films or tips uses one (S2 and S5, 25 Dec 2026). They change in the same release as the choice.

**Corrected 25 Dec 2026:** the study's task 4 doesn't ask learners to switch. Its film starts interactive, so that it still measures only whether they can use an event (S5, agreed with S1; spec 14, section 6).

### Films that leave StoryStage

S2 checked the other exports on 25 Dec 2026, at S1's request. Only the video export is built, so none of them can go wrong yet. These rules are for whoever builds them. They follow from points 9 and 12.

1. **No viewer:** MapMap, Pixera and Deep Space (videos), the AR pack (looping clips), and Unreal, Unity and Godot (scenes from the baker, 22.2).
   - A linear film needs nothing special.
   - An interactive film runs with no viewer, as in the video export (`viewerWait: VIEWER_WAIT`). Without that, a scene that waits for a click never ends.
   - Its maker is told beforehand that clicks and keys aren't carried over. This matters most for Unreal, Unity and Godot, where people will expect them to work.
2. **A real viewer:** Watch in AR (22.5), the StoryStage Player and trails (WP25), and classroom projection (23.5), where someone at the computer can click.
   - In a linear film, taps, clicks and keys do nothing, and a question gets its empty answer. `Playback` (`packages/playback`) sees to that for anything that plays films through it. Anything that gives the runtime a program itself must give it `playedProgram(production)`, not `production.program` (spec 03 section 1.8).
   - An interactive film waits for its viewer, so these never set `viewerWait`.

**Two gaps to close when they're built:**

- **A scene that waits only for a key can't go on where there's no keyboard,** as on most phones.
- **Trails' "when this is tapped" and `ask question` (25.7) join the list of interactive blocks.**

**Not decided:**

- **"When the visitor arrives at this stop" (25.7).** S2 suggests leaving it off the list where all it does is start a stop's scene. Otherwise no trail could use a linear film. WP25 decides.
- **Deep Space's floor tracking,** planned for later. A visitor walking isn't one of the interactive blocks, so it needs its own decision.
