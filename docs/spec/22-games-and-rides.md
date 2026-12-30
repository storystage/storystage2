# 22 Games and rides

- **Covers:** variables for the whole film, a score on the screen, progress saved on the device, tracks, on-screen and gamepad controls, the tilt trial, the question blocks, fair checking of typed words, and chance
- **Work package:** WP27
- **Owner:** S1 (this draft); S2 (27.1, 27.6), S3 (27.3), S5 (27.4), S8 (27.2, 27.5) for the sections they lead. S6 wrote sections 2.1, 5.1, 7.1, 7.2 and 7.3 (27 Dec 2026)
- **Status:** first draft, 25 Dec 2026. It holds what the owner has decided and what each part must do. Each lead finishes their section, and its contract, before any code. Nothing is built until the pilot has started (0098)

## 0. Decisions this spec relies on

- [0098](../decisions/0098-games-and-rides.md): what is in, and when.
- [0099](../decisions/0099-saved-progress.md): what may be saved, for how long, and the school's switch.
- [0100](../decisions/0100-question-blocks-hidden.md): the question blocks are hidden until 27.6.
- [0101](../decisions/0101-safety-in-games.md): the rule on leaderboards and rewards, and the guidance for rides.
- [0097](../decisions/0097-scene-lengths-and-film-kind.md): films are linear or interactive.
- [0065](../decisions/0065-pupil-work-between-lessons.md): pupil folders.
- **The owner's choices of 27 Dec 2026,** from S6's review of what we left out of Alice (`docs/reviews/alice-api-review.md`, #1451). Five are designed here, for the bigger release:

| Choice | Here | Story API release (section 1, rule 7) |
| --- | --- | --- |
| A. A question with a choice from a list | 7.1 | First |
| B. Show a score on the screen | 2.1 | First |
| C. "Is the same word as", now called "=, ignoring capitals" | 7.2 | First |
| D. Chance anywhere | 7.3 | First |
| E. On-screen buttons for a scene's keys | 5.1 | Second |

## 1. Rules for every part

1. **Games are interactive films.** In a linear film, nothing here is offered except variables, tracks, chance and "=, ignoring capitals".
2. **An export has no player.** It gives the same film every time: variables begin at their start values, and saved progress is never read.
3. **Both editors, by keyboard alone.** Everything can be built in Blocks and in Tiles.
4. **Every way to play has another.** Nothing needs a drag, a hold, a tilt or a gamepad.
5. **Films already made don't change.**
6. **`low` holds 30 frames a second** on the reference Chromebook and iPad.
7. **Two releases of the Story API, not five** (S6), as each one moves the format, the Prompter's catalogue and S8's pins: film variables with the questions, the score on the screen, "=, ignoring capitals" and chance; then the rest, with the buttons for keys.

## 2. Variables for the whole film (27.1, S2)

Today nothing carries over between scenes (spec 03, section 3.1; spec 18, section 3.1).

- **A film variable belongs to the film,** beside the scene variables of 7.18. Any scene reads it and sets it.
- **It begins at its start value** each time the film is played from the beginning.
- **Rehearse plays one scene,** so the maker can choose the values to try that scene with. Those are never saved in the film as its start values.
- **Changes needed:** the program (spec 01), where a variable belongs to a scene, an object or a method today (S6), and the format (spec 03), with a new version, so an older app opens a newer film to look at only. Film variables are an addition, so older films have none and nothing in them changes (S4).
- **Most of the work is in playing.** The rehearsal, the check, the Screening room and the export each start a fresh worker for each scene (S4), so each must hand the values on to the next. They go in with the scene and come back when it ends, whichever way it ends, which changes the runtime's messages (S2).
- **It follows 10.12,** as both change the format.

**Settled by S1, 28 Dec 2026:**
- **It holds a number, words, or yes or no,** and never an object, as those belong to a scene. So an item someone is carrying is a yes or no, or a word. There are no lists.
- **Its start value is one written number, word, or yes or no,** never a sum or a random value (S2).
- **Going back to an earlier scene keeps the values.** Only playing from the beginning resets them.
- **Playing from part-way:** Rehearse uses the start values, or those the maker chose to try. A jump in the Screening room starts its scene with what the measured film had there, or the film would show something that its own export doesn't (S2, 28 Dec, in place of the start values).
- **The automatic check** plays each scene by itself. It uses the values that the measuring of the whole film gives, so that the check and the finished film agree.

### 2.1 A score on the screen (S6's design; S5 draws it, S2 reports its changes)

A film can count a score, but the viewer can't see it. One of the 20 worlds S6 counted keeps its score in 3D letters standing in the scene, which the camera can lose.

- **It's a setting of a variable, not a block:** "show on the screen". It's off to start with. Scene variables and film variables both have it, in the dialog where the variable is made. So a quiz, a treasure hunt and a trail all show a score in the same way.
- **What the viewer sees:** a few words and the value, in the top right corner, in the order the variables were made. The maker can't place it, so it never covers the captions or a scene's buttons.
- **The words are the maker's.** A variable's name is one word, so the viewer would read "hasKey: yes". When the setting is on, the dialog shows a second box, "Words the viewer sees", already filled in from the name: "hasKey" becomes "Has key" (D). The Prompter may use only the script's words or the learner's own there, as in a question (section 7). With none given, it uses the words filled in from the name, as the dialog does, and the learner sees them in the plan and can change them there (S7). One function turns the name into words for both, `viewerWords` in `@storystage/story-api/editing` (S6, built).
- **A yes or no is shown in words:** "Has the key: yes". It reads the same by eye and by ear, and an empty box or a cross could look like a mistake (D).
- **A film variable shows in every scene. A scene variable shows only in its own.**
- **For a screen reader,** a change is read out politely, without interrupting. If a value changes often, as a clock does, only the latest is read, and not more than once every few seconds.
- **It's never in a linear film or an export.** A film changed to linear keeps the setting, but doesn't show the score.
- **It isn't in what the automatic check looks at,** as it isn't part of the story's picture.
- **It stays on the device,** and is never compared with another player's (section 8).
- **Only numbers, words, and yes or no can be shown.** The program check refuses a list or an object.
- **How a change reaches the page (S2, built; [spec 18](18-runtime.md) section 3.4):** a new message from the worker, `shown`, gives each changed scene variable's id, its value and the scene time it changed. The film's variables already have theirs, `variables`. The worker runs about 0.1 s ahead, so the page holds each one until its clock gets there. Otherwise the score would change before the coin is picked up. Only the last value in each step is sent, so a loop that counts to 1,000 at one moment sends one message.
- **A shown variable's start value is worked out as the scene starts,** in every kind of run. Today that happens when something first reads it, so without this rule, ticking "show on the screen" could change the film (S2). Ticking it leaves a frame's "Checked" alone, unless the start value is worked out, which only an imported or hand-made film can have: that can still change the film (S6).

**In the program (spec 01):** a variable (`FieldDecl`) gains `shown`, which holds the words the viewer sees, and is left out when it's off. The program check refuses it on anything that isn't a variable. An older film has none, so nothing in it changes.

**On the screen (S5, built: `Score` in `@storystage/ui`, in Rehearse and the Screening room; the drawings were approved on 28 Dec 2026):**
- **Top right.** The Screening room's scene label is top left, and captions are at the bottom. Where the player fills the window and has a Leave full screen button, the score is under the button. Nothing in the score can be pressed, so a click there is still a click on the picture.
- **Four at most,** the film's variables and the scene's together. A fifth would reach the captions. The maker is told where they switch the setting on, not while playing: a film variable counts in every scene, so the scene that's full is named. An imported film with more shows its first four.
- **One line each,** up to 64% of the picture's width, and short ones sit side by side. Long words before the value are cut short with "…", but the value never is. A value in words shows its first 20 characters, then "…".
- **Two decimal places at most,** and none for a whole number.
- **Read out** a second after a change, so changes close together are read once, and then not for four seconds.
- **With text at 150% in the smallest window,** four long values and a caption of two lines only just fit.

### 2.2 A list that a scene remembers (27.9, S6)

**A design, not built (30 Dec 2026).** The owner put it in the bigger release (decision 0108). S6 leads. S1 has agreed it, S2, S4, S5 and S7 have agreed their parts, and D has written the words. **The owner chose on 30 Dec that items count from 0** (rule 2).

A learner makes a scene variable that holds a list, such as the nine squares of noughts and crosses. They change one item, read one, count them, and go through them in a loop, in Blocks and in Tiles.

**What works today.** The program holds a list, and the runtime plays one. But no menu offers "item … of" a list or "how many in" one, and no screen makes a variable that holds one. None of the seven starters or the class films has a list. Of the 54 Alice worlds S6 has, one still reads an item of a list once it's imported, in six places, and none changes one.

**The rules:**

1. **It holds numbers, whole numbers, text, or true or false,** all of one kind, from 1 to 100 of them. Draughts needs 32 or 64. The limit is for making one: a longer list in an imported world stays as it is.
2. **Items count from 0, everywhere:** "item 0 of squares" is the first. It's the same number on the blocks, in the text view, in Python and in the saved film. Wherever a learner chooses an item's number, and where a list is made, the screen always says "A list counts from 0, so its first item is item 0." **Counting from 1 was the other way:** boards and Scratch do, but it needed a new kind of value, and the text view would have shown a different number from the block.
3. **Its length stays the same as the film plays.** No block adds an item or takes one away. Setting the whole list to another list can change its length.
4. **Each variable has its own list.** "Set A to B" copies B, so changing A afterwards leaves B alone, as it does with numbers. The same goes for a method's input: the method gets a copy, and a change to it goes no further. A loop goes through the list as it was when the loop began. Today they all share one list, so **an older film that changes an item through one variable will no longer change it in the other.** No migration can keep that, and nothing in StoryStage has ever offered to change an item. S4 agrees, and the notes on the format say it.
5. **Two lists are equal** if they have the same items in the same order.
6. **An item that isn't there doesn't stop the film.** Reading one gives 0, no words or false, whichever suits the list. Setting one changes nothing. Rehearse says so, with **Go to the block**, in the words below. The automatic check reports it too. This also covers a number below 0, and one that isn't whole. **An older film with this mistake stops there now, and will play on.** That's meant (S1).
7. **It starts again with its scene,** each time the scene plays, as every scene variable does.
8. **It isn't a scene variable to the rest of the code** (S7): `isSceneVariable` stays false for a list, and lists have functions of their own, such as `isSceneList`. So nothing that expects one value is handed a list, the Prompter's plans included.
9. **A film variable still holds no list,** progress saves none, and a list can't be shown on the screen as a score is. A whole list joined into words does show its items, as "0, 0, 0".

**Lists of objects:** a learner can't make one yet. One that an Alice world brings can be looped through, read and changed by the same blocks, as nothing in them minds what the items are. Seven of the 54 worlds loop through one, and the import brings them in (30 December 2026; [spec 19](19-alice-import.md), section 5.3a). **Reading an item that isn't there still stops the film** in a list of objects, or of anything else that rule 1 doesn't name, and in an empty list, as there's nothing to give instead. Setting one changes nothing, as in any list (S2).

**Making one (S5).** The dialog for a scene variable gains a choice, **One thing** or **A list**. For a list, it asks **How many items?** and **Each item starts as**, so nine empty squares take two answers. Below, folded away until it's opened, under **Change single items**, is a row for each item, "Item 0", "Item 1" and so on, each of which can be changed. "Change what it starts as" opens the same dialog. The menu of scene variables says "squares: a list of 9 whole numbers". Under **How many items?** it always says "The list keeps this many items while the scene plays.", as children who know Scratch will look for a way to add one.

- **A list of 100 doesn't put 100 stops** between "Each item starts as" and **Add**, because of the fold. If a row won't do, **Add** opens the fold, and the focus goes to the first wrong row, which says why. Add and Cancel stay in sight. S5 tries this first, with 100 rows in the largest text, by keyboard.
- **Rows keep what was typed until Add,** so going from 9 to 12 by way of 1 loses nothing.
- **"Each item starts as" changes only the rows that weren't changed by hand.** When a list is opened again, it shows the commonest value, or the first of those if there's a tie. The rows that differ count as changed by hand.
- **"Change what it starts as" can change how many,** as one undo step. It can't change the kind, or make a list of one thing.
- **An imported list of more than 100** can keep its length there, or have a smaller one.
- **A list of objects, or one whose start is worked out,** is in the menu of variables too, with Rename and Remove but no "Change what it starts as".

**Using one, the same in Blocks and Tiles (S6 for the shared menus and Tiles, S5 for Blocks):**

| To | What the learner does | The block says |
| --- | --- | --- |
| Change one item | A block of its own, "set item … of … to …" (S5), in the palette when a list is in reach. It asks which list if there's more than one, then which item and what to. The set block's menu offers "an item of squares" beside "squares" as well, and both make the same thing | set item 4 of squares to 1 |
| Read one | Any menu of values offers "an item of squares" where that kind of value goes, then asks which | item 4 of squares |
| Count them | A menu of numbers offers "how many in squares" | how many in squares |
| Go through them | The loop's menu offers every list in reach, and the loop's item becomes what the list holds | for each item in squares |
| Pick one by chance | As now (7.3) | random item from squares |

**The words (D, 30 Dec 2026):**

| Where | Words |
| --- | --- |
| The other kinds, in the menu of variables | "a list of 9 numbers", "a list of 9 pieces of text", "a list of 9 true-or-false values"; for one item, "a list of 1 whole number" |
| More than 100 items | "A list can have 100 items at most." |
| Any other length that won't do | "Use a whole number from 1 to 100." |
| Reading an item that isn't there | "There’s no item 9 in squares, so this block gave 0. Its items go from 0 to 8." In place of "gave 0", text has "gave no words", and true or false has "gave false" |
| Changing one that isn't there | "There’s no item 9 in squares, so nothing changed. Its items go from 0 to 8." |
| The same, in a list of one | It ends with "Its only item is item 0." |
| A list with no name, such as one written in the block | "in this list", in place of "in squares" (S5) |
| An Alice world's list of objects, where the film stops | "There’s no item 9 in squares, so the film stopped. Its items go from 0 to 8." |
| An Alice world's empty list | "squares is empty, so it has no item 9." Then what happened: "Nothing changed." or "The film stopped." |

**In the program (spec 01): nothing new is saved.** The blocks use today's `arrayItem` and `arrayLength`, and a scene variable can hold a list already.

- **An item's place is a whole number,** in the menus and in the program's check.
- **No version rises.** The notes on film format 1.21.0 and program 1.1.0, neither of which is out, say what changed in how films play: rules 4 to 6 (S4).
- **The Alice import** stays as it is, as Alice counts from 0 too. Alice shares lists, though, so if a world changes an item of a list that it has also copied or handed on, the import's report says that it will play differently (S4).

**What says "item 1" today, and must say "item 0":** the first space of a new list, on the screen and in what a screen reader hears. S6 looked for others on 30 Dec and found none, the Prompter's lines included.

- `slotWords` in `packages/blocks/src/drops.ts` and the menus' names in `packages/tiles/src/editor.tsx`, with their tests, and spec 14, section 2.3.
- The "add ▾" question in S5's #1577 (done there, with `slotWords`).
- S7's sentences in the games part, which were written for counting from 1.

**In the runtime (S2, who has agreed it):**

- **A list is never altered.** Setting an item makes a new list with that item changed, and puts it in the variable. That gives rule 4 everywhere, what a function gives back and "each together" included, and nothing else is copied. S2 tried it on `arrayItem`: the interpreter's tests pass, and 100,000 changes to a list of 64 took about 0.1 seconds, much as now.
- **Two blocks at once** can each set an item of one list, and neither is lost.
- **Only an item of a variable or a field can be set.** No menu offers to set one in what a function gives. In an older film that has it, nothing changes.
- **Equal lists** have the same length and the same items in order.
- **A message to the page for an item that isn't there,** the first time for each block in a run, which stops nothing. It has the block's id, the place asked for, the list's length and what the block did. The page finds the list's name in the program. **Only Rehearse and the automatic check show it,** never the Screening room, the Player or an export (S5). It raises the runtime's protocol by one.
- **The check leaves these notes out once a question has had its empty answer.** Nobody answers a question in the check, and a number answer is then 0. So "item (the answer − 1) of squares", for a viewer who counts from 1, would ask for item −1 in a film that has nothing wrong. Rehearse still shows them, as a real person answers there. An empty answer can also reach a scene through a film variable, so the check leaves the notes out of every scene that uses film variables, if the film asks the viewer anything (S2).
- **A lot of work on a list can stop the film.** At one moment of scene time, all the blocks and turns of loops together can't go past 1,000,000 ([spec 18](18-runtime.md)). A short wait starts the count again. Whoever builds draughts (16.15) needs this, as the computer's move looks many squares and moves ahead (S2).
- **A loop that looks for something can run past the end:** "while item n of squares is 0, add 1 to n" never ends once every item is 0. The film stops with "This loop never ends", and Rehearse shows the note as well, as that's the real reason.
- **When a read does stop the film,** the note goes first and then the error, with "stopped" as what the block did, so Rehearse can say why.
- **A place that isn't a number at all** still stops the film.

**In what may be saved (3.1):** a typed answer put in a list is followed through it, as `arrayItem` is now.

**The Prompter (S7)** reads a list in the film's text, as it does already, and plans none. A plan that needs one is refused in plain words: a plan can't use a list yet, and the learner can do that part with blocks. Its instructions say that a list counts from 0, for the learner too, and that a plan can't use a list yet. They come in S7's games part.

**Tests:** every rule above; item 9 of a list of nine, which will be the commonest slip, as "how many in squares" is 9 (D); no "item 1" for a first item, in what's shown or heard; an older film with a list opens and saves the same, and plays the same but for rules 4 to 6; noughts and crosses built by keyboard alone in Blocks and in Tiles, making the same program; a scene played twice starts with the same list; two exports of it are the same.

## 3. Progress saved on the device (27.2, S8)

| Saved | Not saved |
| --- | --- |
| The scene reached | Words someone typed |
| Film variables that are numbers, or yes or no, unless the film uses a typed answer for more than checking and saying it (3.1) | Any other text |
| Choices from a list the maker wrote, and variables set only to the maker's own words (3.1) | Numbers someone typed, and anything about who is playing |
| In a trail: finished stops, quiz answers and scores | Where the visitor is |

- **Opening a film with saved progress** asks "Carry on" or "Start again" before it shows any of that progress, with neither choice pushed over the other (D). "Start again" clears it, and stays easy to reach while playing.
- **It's kept** until "Start again", until the film ends or has changed (below), or until the film or trail is removed. There's no time limit.
- **Where:** on the device, apart from the `.storystage` file, inside the pupil's folder in the apps. The Player and the browser version have no pupil folders.
- **It's checked before it's used,** as any file is (spec 15). If the film has changed since, play starts again and says so in plain words.
- **It's never** in a shared copy, an export, a diagnostic bundle or a request to the Prompter.
- **A school can switch it off** (a new key in spec 05). A game then starts from the beginning each time, and says so.
- **The browser version** says that the browser may clear saved progress. No words on screen promise that it's safe.
- **A film opened from a file isn't in My films until it's changed or saved,** so a place has nowhere to be kept (S5). When one would have been, the line under the film says so and offers "Save to My films" or "Not now" (D). Saving keeps the place already reached, and the film plays on. A film that can't be changed isn't offered it, and nor is anyone while the school's switch is off.
- **Teachers can't see it.** The teacher notes say so, so nobody uses a quiz as an assessment.
- **A choice from a list can still be personal,** if a maker asks about the player ("Do you have a disability?"). A line beside the blocks and one in the teacher notes say not to ask about the player themselves (D).

**How it's stored (S8's proposal, 25 Dec 2026):**
- **One small file for each film,** `progress.json`, in the film's folder in the app's own storage. It goes to the bin and comes back with the film, and "Collect" doesn't carry it. Autosave removes any file there that it doesn't know (`tidy` in `class-folders.ts`), so this one needs an exemption and a test.
- **The Player** has one store for the device.
- **When:** at a change of scene or a finished stop, not each time a number changes, and only in a real play, never in Rehearse. A failed save never stops the film.
- **"Carry on" starts the scene reached again,** with the values the film's variables had as that scene began, never later ones (S2, S8).
- **A choice is saved as its place in the maker's list,** never as its words. A number, or a yes or no, is saved only where 3.1 allows it. The runtime holds to that, as the storage can't tell.
- **A fingerprint of the film** is saved with it. If the film has changed, play starts again and says so.
- **Making a place and reading one** is `@storystage/progress` (S8, built). `await filmPlaces(production)` looks at the film once, as a play is set up. `place(scene, variables)` gives what may be saved, and `read(progress)` gives the scene and values to carry on from, or `'changed'`. It says `'changed'` too if anything in the file isn't what this film would save, as the file could have been changed by hand. A value that can't be kept, such as a number with no end, is left out alone.
- **Which plays save (S8, S5; S1 agrees, 28 Dec 2026):** Play in the Screening room, for an interactive film. After a jump along the bar, that play saves nothing more **and clears nothing**, until somebody plays from the beginning or carries on, as the values are then the measured film's, not that person's. So somebody who is half-way through, jumps to the last scene and watches it end still has their place.
- **When the film ends, its place is cleared,** so opening it again doesn't offer the last scene (S8, S5; S1 agrees). Only a play that's saving does this, and only when the film gets to its end. That's as its last scene ends, while its last picture may still be showing, so a score on that picture isn't there the next time. **A last scene that waits for the viewer** (spec 03, rule 11) ends only when a block ends it, so until then its place stays. Stopping, closing the app, a scene that fails, or a film that can't go on (a scene that isn't there, or too many scene starts) isn't an end. **This is for films:** what happens at the end of a trail is decided with the trails, as its quiz answers and scores are the owner's own point in 0099.
- **When the film has changed, its old place is cleared** as that's said, so it's said once (S8, S5; S1 agrees). That's only when `read` gives `'changed'`. A file that can't be opened, or has another version number, is left alone, and nothing is said about the film. **If reading it fails,** or the film can't be looked at, that play saves nothing and clears nothing, as nobody was asked about a place that may be there. It says that their saved place can't be opened, and that none is saved this time (D). The next play from the beginning tries again (S8, S5).
- **The school's switch is `progress.save`:** on with no policy, off if the policy can't be read. A file that a learner made can turn it off but not on. A misspelt `progress.` key also means off. A school sets it for the Player separately, as that's another app.
- **While it's off,** nothing is read or written, and what's already saved is deleted (the owner, 28 Dec 2026). The studio says so. "Start again" still clears, as somebody chose it, so an old place doesn't come back once saving does. Only a policy from the school that was read and says "off" deletes anything. One that can't be read, or has a misspelt `progress.` key, turns saving off but deletes nothing (S8), and the line then doesn't name the school (D): `progress.clear` tells the two apart.

**The threats it must meet,** as rows for spec 15 (S8):

| Threat | Control |
| --- | --- |
| A pupil sees another's answers or scores | Kept in the pupil's own folder. On a shared desktop login, the risk accepted in spec 15 applies |
| A changed or damaged file breaks the film | A size limit and a strict shape; only scenes, variables and choices the film has; otherwise start again. A pupil can still edit their own score, so scores are never evidence for marking |
| Typed words, names or numbers get in | The file has no place for text, checked on writing and on reading. The rule in 3.1 keeps typed numbers out |
| It leaves the device | Never in the film's file, an export, "Collect", a study log, the Prompter's data or the diagnostic bundle, with a test for each |
| It fills the disk or slows play | One small file for each film, and limited writes |
| Saving goes on after the school turns it off, or what was saved stays | The policy is checked at each read and write, and a school's "off" deletes what's there |
| It outlives the film | Removed with the film when the bin is emptied, and at once by "Start again" |

**Settled by S1, 28 Dec 2026:** saved progress starts again whenever the film's fingerprint differs, not only when it no longer fits.

**Settled by the owner, 28 Dec 2026:**
- **The DPIA's section on saved progress (D) is approved,** so this section can be built.
- **A school's "off" also deletes what's already saved.** Only a setting from the school deletes anything. An "off" in a file that a learner made stops saving, and deletes nothing (S1).

### 3.1 Which variables may be saved (S8's conditions, S6's rule)

A film can ask for a number as well as for words, so an age or a phone number could be saved if every number were. So whether a film variable may be saved is judged from the whole program, never from how somebody played. **If the check can't tell, the variable isn't saved.**

**A variable that holds words** is saved only if everything that sets it is a fixed word or a choice from a fixed list (7.1).
- **A fixed word** is written in the block itself. Another variable, a method's input, a function's answer, an item from a list, a loop's item, an event's value or anything joined isn't one, even where it happens to be harmless.
- **A fixed list** is written in the question itself, and every choice in it is a fixed word. A list held in a variable isn't one, as the program can add a typed word to it.
- **Everything that sets it** includes its starting value, and every scene, method and event, whether or not that code is ever reached.
- **A kind of setting that the check doesn't know** means never saved, so a new block can't open a hole by being forgotten.
- **It's saved as its place** among those words. As it's saved, its value is looked up among them, and if it isn't there, it isn't saved. "Nobody answered" gives empty text, so that has a place of its own.

**Variables that hold a number, or yes or no,** are saved only if the film uses what somebody types for nothing but checking it and saying it (S6's rule, 27 Dec 2026, after S2's tests). **One other use anywhere, and none of the film's numbers, or its yes or no, are saved.**

*Why the whole film:* S2 ran ten small programs, each with a typed 37, and the score ended at 37 in all ten. A plain "if" was enough: "count 120 times: if score is less than answer, add 1 to score". So did a "return", a method that calls itself, a place in a list, two names for one list, and how long a block takes. Following each of those through a program is hard to get right. Every one of them starts with a use that isn't on this short list, so the check looks for that instead.

**What counts as typed:** the answer to "ask for words", "ask for a number" or "ask for a whole number"; the number that "when a number key is pressed" gives; the key that "when a key is pressed" gives, as it can be a digit (S8); and a variable that holds one.

**What a loop finds out counts as typed too** (S1, S2). "For each n from 1 to 100: if n = answer, set found to true; if found is false, add 1 to score" would save the typed number less 1, and it's an ordinary program: "how many goes did the computer need?" So:
- **The rule:** if a loop tests an answer, and the question isn't asked again each time round, every variable changed in the loop counts as typed. It doesn't matter whether the test could come out differently: working that out is the hardest part to get right, and a mistake there would save a typed number without a word (S1's choice, 28 Dec; S2 looked for a game worth keeping that needs the finer rule, and found none).
- **It carries on from there.** A variable marked like this is an answer for this rule too. If one loop sets "found", and another beside it adds 1 to score until then, the score is marked as well.
- **What counts as a loop:** anything that can run again. That's every loop block, an event's code, a method that calls itself, and a scene that the film can come back to. What's changed in the loop includes what's changed in the methods it calls.
- **The stage counts too.** If such a loop runs any of the stage's blocks but say or think, every number read from the stage counts as typed. Otherwise a cat that moves 1 metre each time round would hold the number.
- **What the stage sets off counts with it** (S6, found in building it). If such a loop walks a cat along a row of coins, "when the cat touches a coin, add 1 to score" holds the number too. So what's changed in a collision, a "comes near" or a "comes into view" event counts as typed as well.
- **A loop that takes time, or can end the scene, is a clock** (S2, S8). "For each n from 1 to 60: if n is less than answer, say '.'" lasts as long as the number is big, so anything that counts beside it holds the number, whatever is set or done after the loop. And progress is saved as the scene changes, so a search that changes it is just as exact. So if anything in that scene can run beside something else (a "do together", an "each together" or any event), every film variable changed anywhere in the scene counts as typed.
  - **What takes time:** any of the stage's blocks, say and think included, and any question. "Name a planet" searches in no time, so its score is still saved.
  - **An event of the viewer's own isn't such a loop,** as the viewer decides how often it happens: "when the door is clicked: if code = 1234, go to scene 2" leaves the scene's coins alone. A loop inside the event still is one.
- **"Asked again"** means that a question sets that variable in the same loop, every time round, not inside an "if" or an inner loop. It may come after the test, as in "while guess isn't secret: add 1 to tries, ask again": each answer is still tested once. In a scene that comes back, it has to come first. For "found", it's the question that "found" came from.

**The uses that are fine:**
1. **Kept in a variable** that nothing sets but such questions and fixed words or numbers, such as setting it back to 0. That variable is never saved.
2. **Tested, just as it was typed, against something the maker fixed.** Another answer is fine too.
3. **In the words that somebody says or thinks, or that a question asks:** "You said 37". How long that takes gives only a rough hint.

**What counts as fixed:**
- words and numbers written in the blocks;
- a random number, if both its ends are fixed (S8);
- an item of a fixed list, if its place is fixed, or picked at random between fixed ends (S8). **A fixed list** is written in that very block. One held in a variable never is, as a second name for the same list could change it (S2);
- the item of a "for each" over a fixed list;
- sums of those, and a variable that only those set. Never a variable that's set from itself, as a score is, directly or through another one.

**Everything else is another use,** a kind of block that the check doesn't know included: a "count" of that many times, a sum, a place in a list, a block's amount or time, an end of a random number, an input or an answer of the maker's own method, a test against a score, or the words of 3D text, which another block can read back (S2).

**What an answer is tested against** can end up the same as the answer: "while secret isn't answer: pick another". So it counts as tested, and so does everything it's worked out from, through every variable, sum and loop's item on the way (S2).
- **A tested variable isn't saved,** unless nothing sets it but its starting value, which comes before any answer.
- **It may be used only in the ways above, or to work out what's tested.** Anything else is another use. So "for each n from 1 to 60: if n = answer, set score to n" is another use. If a copy of the score is tested in its place, the score counts as tested, so it isn't saved.

| Still saved | Not saved |
| --- | --- |
| The score of a quiz with written answers, "what's {a} + {b}?" with random numbers, and times tables from a fixed list | Every number in a film that counts out as many coins as somebody typed |
| The number of tries in a guessing game | A times table quiz whose own number goes up by 1 each time, as that number is set from itself |
| The score of "name a planet", if the loop that looks through the list only sets "found", and the score goes up after it | The same quiz, if the score goes up inside that loop |
| Wins at dice, if the player picks a number before each roll | Wins at dice, if the player picks one number for all the rolls |
| A bonus in every round for a level picked from a list | The same bonus, if the level is typed |

- **"Ask yes or no" and a choice from a list aren't typed.** Their answers can be saved, and the line about not asking about the player appears beside both blocks: "Ask about the story, not the player. Don't ask for somebody's name, age, health or anything else about them." (D)

**The maker is told,** where the variable is made, with the first of these that's true (D's words):

| When | The line |
| --- | --- |
| It holds a typed answer, or is tested against one | "When a viewer carries on later, this goes back to its starting value, because it depends on something they type." |
| It holds a number, and the film uses a typed answer in another way | "When a viewer carries on later, this goes back to its starting value. This film does more with a typed answer than check it or say it, so StoryStage doesn't save its numbers." |
| The same, for yes or no | The same, ending "so StoryStage doesn't save its yes or no answers." |
| It holds words that aren't all fixed | "When a viewer carries on later, this goes back to its starting value. StoryStage can only save words that are written in the blocks." |
| The check can't tell why, or meets a kind of setting it doesn't know | "When a viewer carries on later, this goes back to its starting value." |

**The dialog must also show the block that does it** (S8). One block elsewhere in the film can stop every number from being saved, so the maker has to be able to find it. It may be in another scene. The button is "Show me the block", or "Show me the blocks" if there's more than one (D).

**In the file:** the variable is named by its id, never by its name. A place must be one that exists in this film's words for that variable, or play starts again.

**`progress.json` has a version number of its own,** from the first one written, so its shape can change later without a guess (S2).

**The fingerprint** is made from the whole program as it's played, words and their order included, never from a date or a version. It's checked before anything else is read. It also holds a number for the way places are counted: `WORDS_ORDER`, exported beside `whatMayBeSaved`, which goes up with any change that could put them in another order. Otherwise, if an update to StoryStage collected the words in another order, the same film would give the same fingerprint and its places would mean other words.

The program's `schemaVersion` is left out of it. Opening an older film raises that number even when nothing else about the film changes, so with it in, such an update would clear every saved place. **A migration that alters a program does clear the saved places** of the films it alters, as they're played differently. Whoever adds one says so in its pull request (S1, 29 Dec 2026).

**What this doesn't hide:** what the film did because of an answer. "If the answer = 'Sam', set who to 'Sam'" saves which way the story went, and that can show what was typed. So can a quiz's score. S8 accepts that.

**Nor the scene reached, which is always saved and which this check doesn't judge** (S1, S6 and S8, 28 Dec). "If age is less than 10, go to scene 3, otherwise go to scene 4" saves which way somebody went. That's a choice, not something missed: the maker writes each way out by hand, with a scene for each, and "Carry on" couldn't work without it.

**What it can't stop:** a maker who sets out to keep a typed number, with a long row of "if"s, or a keypad of objects to click ("code = code × 10 + 3"), which asks no question at all. The rule is there so that nobody saves one by accident, and what's saved stays on the device. So the DPIA says (S8, D):
- typed **words** are never saved, as the file has no place for them;
- StoryStage is **built not to save** typed **numbers**, but a determined maker could get round it;
- what the film did because of an answer, or of what somebody clicked, can be saved, and that can show what was typed or meant.

**Where it lives (S6, built):** `whatMayBeSaved(program, scenes)` in `@storystage/story-api/may-save`, which the runtime uses as it saves, and the dialog as it tells the maker. `scenes` is the running order, as the check has to know which scenes the film can come back to, each with its type and its script, which it goes by and not by a name (28 Dec). It gives the reason and the blocks as well as the answer, and `notSavedWords` in `/editing` gives D's line for the reason. For words, it gives all those the variable can hold, in the order that their places are counted.

**In the runtime,** the message at a scene's end marks which film variables may be saved, and the saving code takes only those (S2, S8).

**Agreed by S8, S1 and S2,** 27 Dec 2026, S2's first four fixes, the timing of "You said 37" and the keypad included. The part about loops is S2's wording of S1's find, with a method that calls itself and a scene that comes back added by S6. S1 and S8 agree to all of it, and to S2's two changes to the words (28 Dec): a method counts if it calls itself directly **or through another**; and for a scene that can come back, the loop is **every scene on the way round**, and "asked again" means asked on every way round. **The clock rule came after that** (S6, 28 Dec, from a program S2 ran): S1 agrees to it, and to letting off the viewer's own events, and S8 has no objection to either. S2 agrees to both (29 Dec), after trying to break the second with two events on one click: one that counts up to the typed number stops the score from being saved, whether it leaves the scene, sets a flag, or the scene's script leaves instead.

**What the simpler rule for loops costs** (S2, 28 Dec): "how hard?" typed once, with a bonus for level 3 in every round, loses its saved score. Asked with a list to choose from, it keeps it, and that's the better question anyway. "When the door is clicked: if code = 1234, add 1 to doors" keeps its score if the code is asked for as the door is clicked, not once at the start.

**Its tests** are the twenty programs that S2 ran, S1's among them, S8's two (a random number and a list's item, each steered by the score), one with 3D text, S6's seven, and the four games it should keep. S6 also ran it against random programs on 28 Dec: none of the 4,353 whose score it would save gave that score away. Without the loops' rule, 16 of 855 did. That trial doesn't cover what the stage does, which only the tests above do. The owner approved the DPIA's section on saved progress on 28 Dec 2026, so it can be built.

## 4. Tracks (27.3, S3)

- **A track is a line through several points,** open or looped. It's drawn and edited in the scene view, by pointer and by keyboard. It's part of the scene's set-up, as markers are, and a program can't change it while the film plays.
- **It's stored as a path:** its points, each with a height and, if wanted, a direction. The stage draws the rails and sleepers along it, so hills need no sloped models (S4). It has no upside-down loops.
- **A "follow the track" block** works on anything that moves, the camera included. It takes a speed or a time, never both; a direction; and whether to face along the track.
- **Laps are a number.** A block that never ended would stop the scene being timed (S3). For "forever", the block goes inside a loop, with no jolt between laps.
- **The speed is steady,** with no slowing at each point unless asked. The block's length is known before it plays, so scene lengths still work (10.11).
- **Long vehicles follow the line at two points,** front and back, or an engine's nose would swing off the rails on a bend (S3). A train rides on top of the rails and tips with a slope; a walking person stays upright.
- **Passengers and a chase camera** use what's there: "ride on" and the follow shot. A ride starts at a gentle speed, as a camera on board can make some people feel sick.
- **An export draws it the same every time,** and the fake stage keeps step with the real one. Both use StoryStage's own curve code, not Babylon.js's `Path3D`, as `timeline.ts` and the fake stage don't use Babylon.js (S3).
- **A camera's ride belongs in the set-up too.** Today a set-up can't hold one, so it takes a "set vehicle" block (S6).
- **Models (S4):** Alice's train engines, cars, station and trestle track pieces come with the next Backstage. A looped railway needs no more. A simple rollercoaster has no slopes, banked bends or open car yet; the stage draws the first two, and S4 makes the car.
- **Lining up with Alice's pieces:** the straight is 10 m long and the curves have a radius of about 19 m, measured by S3 and S4. A drawn track can match them if its points hold a direction.

**Later steps, not in 27.3,** with S3's estimates: linked carriages (1 week), stations (0.5), banked turns (1), speeding up downhill (1, worked out from the track's height, without physics), points that choose the route (1.5), and snapping to the ends of Alice's pieces (0.5, mostly S5's).

**Settled by S1, 28 Dec 2026:** something that isn't on the track travels to its start first. S3's full design is in a spec of its own, [24](24-tracks.md).

## 5. Controls (27.4, S5)

- **An on-screen joystick and up to two buttons,** shown only when a scene uses them.
- **One set of control events,** so the same program works by keyboard, touch and gamepad.
- **Access:** reachable by keyboard, named for screen readers, with targets large enough for WCAG 2.2 AA, and a way to play without holding or dragging, such as one press to go and one to stop.

- **The way to play without holding is designed first,** as ordinary buttons on the screen, not only keys: a screen reader keeps the arrow keys for itself while reading (S5). The joystick is added to that.
- **It's tried** on a real iPad, the reference Chromebook and a real gamepad.

**Settled by S1, 28 Dec 2026:**
- **The joystick and the buttons sit under the picture,** not on it (5.1). So no touch on them is a click or a drag in the scene.
- **The key events stay,** as films and Alice worlds use them, and control events are added beside them. "Move with the arrow keys" still moves a fixed step for each press, and goes on steadily while the arrow is held (5.2).
- **The StoryStage Player's controls come with the Player** (WP25).

### 5.1 Buttons for a scene's keys (S6's design; S5 builds it)

Of the 10 interactive worlds that S6 counted, 6 are played with keys. On a tablet without a keyboard, nobody can play them. Key events already say which keys they're for (spec 02, section 6a), so StoryStage can draw those keys as buttons.

- **No new block, and no change to the program.** So films already made with named keys get their buttons too, and so do imported Alice worlds whose events name their keys.
- **Which buttons:** each key named by an event in the scene, once, however many events share it.

| Event | Its buttons |
| --- | --- |
| "When a key is pressed", with keys named | Those keys |
| "When a key is pressed", for any key | The keys that its own code asks about, as in "if key = W". None, if it asks about none |
| "When an arrow key is pressed" | The arrows it names, or all four |
| "Move … with the arrow keys" | All four arrows |
| "When a number key is pressed" | The numbers it names, or all ten |

- **A button is its key.** It goes in by the same way as a key press, so holding, letting go and pressing twice do just what they do on a keyboard (`heldKeyPolicy`, `multipleEventPolicy`).
- **One layout** serves these, the joystick and the two buttons above. Each button is an ordinary button, named after its key or by its maker (the end of this section), and reachable by keyboard and screen reader.
- **Holding needs another way** (section 1, rule 4). Where an event repeats while a key is held, one press starts it and another stops it, if the viewer chooses that. A number's button does so only if its event itself says to keep going while held. With nothing chosen there, it's an ordinary press, because a number is nearly always an answer, and one tap gave the same answer every 2 seconds (S4, 30 Dec). A real number key held down is as it was.
- **The maker is told** when a scene uses more keys than fit, beside its events: "This scene uses 16 keys, too many to show as buttons. Viewers need a keyboard for some of them." It doesn't say that the film can't be played, as two keys may do the same job: the arrows and W, A, S and D often do. If no key gets a button, it ends "Viewers need a keyboard." (D)
- **In interactive films only,** wherever a film is played: Rehearse, the Screening room and the Player. Never in an export.

**An event for any key** (S6, 28 Dec, from trying S5's buttons on real worlds): six of the 54 Alice worlds checked, starters included, use keys. Five of those have "when a key is pressed" with no keys listed, and ask "if key = W" inside. So the first version of the table gave three of them no buttons at all, and two of them no W, A, S and D. A key that the event hands on to a procedure of the learner's own isn't followed there, nor is one kept in a variable first.

**What the worlds need:** four of the six keyboard worlds need no more than one set of directions and one other key. The other two, which are nearly the same world, use two sets of directions and one other key.

**On the screen (S5; drawings approved by the owner on 28 Dec 2026, and built in the studio):**
- **Under the picture, not on it,** as spec 23's strip is. On it, fingers would hide the thing being steered.
- **The arrows as a cross, and up to ten other keys** in two rows of five, 48 px each. Ten numbers go 1 to 5, then 6 to 0. If a scene has more than ten keys besides the arrows, the first ten that its events name get buttons, and the maker sees the line above.
- **When they show:** at once where touch is the main way to point. Elsewhere, "Show buttons", in the row under the picture, shows them. That row is in full screen too, where Play isn't. What the viewer chooses lasts until StoryStage closes, so nobody who needs it chooses it again for each scene or film. The viewer can always turn them on or off, as a screen reader keeps some keys for itself.
- **One strip at a time.** Opening "Move things" (spec 23) takes the keys' place, and "Done" brings them back.
- **"Press again to stop"** keeps a key down after one press, until another press, or that key on a keyboard. It's only for a key that goes on doing something while it's held (`fireMultiple`, or "Move … with the arrow keys"). The others stay ordinary presses, so a jump never needs two.
- **Held, a button repeats** after half a second and then about 30 times a second, as Windows has a keyboard do to begin with.
- **A key is let go whenever the press can't go on:** a finger slides off, the film pauses, a question opens, or the window loses focus. Otherwise a character would walk for ever.
- **A key's button can't be named** by the maker, such as "Jump" for the space key, in the first version. It would be a setting on the event. The joystick's two buttons can be:

**Names for the joystick's two buttons (the owner's yes, 28 Dec 2026; words by D):**
- **The maker may name each one,** so the viewer sees "Jump" and not "Button 1". It's an optional detail on the event for that button, called "words on the button".
- **With no name,** it shows "Button 1" or "Button 2", and nothing is said about it.
- **At most 12 characters,** spaces counted, so a name fits a phone with large text (S5). A longer one is refused: "Keep it to 12 characters or fewer." The hint is "Say what it does in one or two short words, such as Jump or Pick up." (D) The hint is a note under the code while the button's event is open, where the notes about keys and questions are, so it's the same in both editors (S5).
- **Written words only,** not a variable or words joined together, so the button is known before the scene starts and never changes while it plays.
- **One name for each button in a scene.** Two events for the same button may name it differently: then the first in the scene's order counts, and the check says so.
- **A screen reader hears the maker's words alone,** without "Button 1" before them.
- **They're words the viewer reads,** as a question's are (section 7), so the Prompter may use only the script's words or the learner's own, and leaves the name out if there are none (S7 agrees).
- **One count for everybody:** the limit, and the function that says why a name won't do, are exported from `@storystage/story-api` with the events, for both editors and the Prompter's check of a plan (S7).

### 5.2 The joystick, its two buttons and a gamepad (S5, 28 Dec 2026; S1, S2, S3 and S6 agree)

**Two new events.** A scene has a joystick, or a button, because an event in it uses one. Nothing else turns them on.

| Event | Takes | Details | Gives | Reads |
| --- | --- | --- | --- | --- |
| `steerWithJoystick` | `object: MovableTurnable`, but no marker, as that's only a place to go to (S3) | `speed`, metres a second, as on `goAlong` ([spec 24](24-tracks.md)) | nothing: it holds no blocks, like `moveWithArrowKeys` | steer Fox with the joystick |
| `buttonPress` | `button: JoystickButton`, which is `button1` or `button2`: a fixed choice, so it's known before the scene starts | `buttonWords` ("words on the button"), `heldKeyPolicy`, `multipleEventPolicy` | nothing | when button 1 is pressed |

- **Steering is smooth.** Forwards and backwards move the object, and left and right turn it, for as long as the joystick is pushed. The further it's pushed, the faster: all the way is `speed`, and a quarter turn each second. Left out, `speed` is a person's or animal's own walk, and 2 metres a second for anything else. It's worked out as the scene starts, as a timer's seconds are, so changing a variable later doesn't change it (S6).
- **It goes on the level, and turns about the scene's own upright.** So a camera that looks down a little doesn't sink as it goes forwards or lean as it turns (S3).
- **People and animals walk with their own steps,** and run when they're faster than their walk. They have no steps while they turn on the spot. A vehicle takes its riders with it, so the maker chooses the vehicle and not the rider. A note under the code says so to one who chooses the rider: "Ava rides on car. If you steer Ava, car stays where it is. To move both, steer car." It isn't a problem to put right, as somebody may be walking about on a ship's deck. "Move … with the arrow keys" has the same note, with "move" (D).
- **Nothing stops it at a wall,** as nothing stops the arrow keys.
- **`moveWithArrowKeys` is a fixed step for each press, and steady while it's held.** A press moves 0.25 metres, or turns a sixteenth of a turn, however short it is, so somebody who can only tap can count on it. If the arrow is still down after that step, the object goes on at 2.5 metres a second, or a quarter turn, until it's let go. The owner chose this on 30 December 2026: "2.5 metres a second (Recommended)". It's Alice's speed. Before, each of the browser's repeats started another step beside the last, so a thing went 19 metres in 3 seconds, and only the last of two arrows held went on (S6, from the Alice worlds). It goes the way the object points, so a tilted plane climbs. People still slide with it.
- **Both are the viewer's own events** (`VIEWER_EVENTS`): a linear film refuses them, and what may be saved (section 3) counts them as the viewer's doing.
- **`heldKeyPolicy` starts as `fireOnceOnPress`** for a button, not `fireMultiple`, so holding Jump jumps once. A maker can change it.
- **One joystick in a scene.** Two events may steer two things with it, and then both move. If both steer the same thing, the later one in the scene's order counts, with its speed (S2).
- **No event for "the joystick moved".** It would run many times a second, which decision 0051 kept out for the same reason. A game that needs a direction has "when an arrow key is pressed".

**One program, three ways to play it:**

| | On the screen | On a keyboard | On a gamepad |
| --- | --- | --- | --- |
| Joystick | The joystick, or arrow buttons instead | The arrows, or W, A, S and D | The left stick, or the direction pad |
| Button 1 | Its button | Space, or 1 | The lowest of the four buttons on the right (A, or a cross) |
| Button 2 | Its button | Enter, or 2 | The one to its right (B, or a circle) |

- **A key that an event in the scene names is that event's,** and never the joystick's or a button's too. A set of four directions counts only if all four are free. If neither set is free, the maker is told, beside the event. The scene can still be played with a keyboard: Tab goes to "Use arrow buttons instead" and to the arrows, and Enter or Space holds one. An event for any key takes the keys in 5.1's table: those its code asks about, and none if it asks about none. So "press any key to start" still leaves the joystick its keys, and both happen (S6).
- **Space and Enter keep their own work** when the focus is on a control of StoryStage's. 1 and 2 still reach the film then, as numbers do now.
- **A gamepad works with these events only,** in the first version. It doesn't press a film's keys.

**What the viewer has under the picture** (drawings approved by the owner, 28 Dec 2026; words by D):
- **The joystick on the left and its buttons on the right,** in the one strip of section 5.1, shown and hidden with it. A scene that also names keys has their buttons too.
- **"Use arrow buttons instead"** changes the joystick for a cross of four, and "Press again to stop" then works for them: forwards and left can stay on together, to go round a corner. Pressing one again stops that one, and forwards and backwards take each other's place, as left and right do. So nobody has to drag or hold. The choice lasts as long as the others in 5.1.
- **For a screen reader and a switch, the arrow buttons are the way in:** the joystick itself is a drag, so it's hidden from a screen reader, and "Use arrow buttons instead" is a button beside it.
- **The joystick goes back to the middle** when it's let go, and whenever a key would be let go (5.1).
- **A push goes on into the next scene** if that has a joystick too, from the screen, a keyboard or a gamepad (S2, 29 Dec 2026). So somebody who's walking from one scene to the next needn't push again. In a scene without one, it's let go. A button that's held stays down in the same way, so an event for letting it go runs only when it is.

**A gamepad:**
- **"Gamepad ready."** is said once, when the browser reports it. A browser reports one only after a button on it is pressed, so any help says to press one (S8).
- **If it's lost while a film plays, the film pauses:** "The gamepad has disconnected, so the film is paused." Only if it had been used in that film.
- **Only gamepads the browser knows the layout of** (`mapping: "standard"`), as on others a button could be anywhere. If that's the only one there, the line under the picture says so: "This gamepad won't work here. Use the joystick on the screen instead.", or the buttons, or Show buttons if they're hidden (D). Settings says to try its cable or USB receiver. The same gamepad can be known by its cable and not over Bluetooth (S1, 29 Dec 2026).
- **Tried with one gamepad (the owner's GameSir Nova Lite 2, 30 Dec 2026),** on Windows in Chrome 159: by cable, by USB receiver and over Bluetooth it had the standard layout, with the same numbers for everything a film uses. Bluetooth gave one more button, which does nothing here. Another gamepad may differ, so a cable is still the surest.
- **Where a page may not ask for gamepads,** as in another site's frame, there are none, and the film plays on.
- **A small push counts as none** (0.15 of the way), as a worn stick never rests in the middle.
- **Nothing about the gamepad is kept or sent,** its name included.

**How it reaches the film:**
- Two new stage events: `{ kind: 'steer', across, forwards }`, each from -1 to 1, and `{ kind: 'button' | 'buttonRelease', button: 1 | 2 }`. The page sends them to `Playback.event`, not through the canvas, as nothing in the scene is pressed.
- **`steer` is sent only when it changes,** in steps of a tenth, and at most 10 times a second, as each change adds to what the stage works out for every frame after it (S3). The last one, 0 and 0, is always sent, even when the film is paused, as a key's release is.
- **The runtime sends the stage one command for each change** (S3's design; S2 agrees): `{ kind: 'steer', object, forwards, across, speed }`, with no length. It holds until that object's next one, and 0 and 0 stops it at once. The stage works out the curve exactly, so the same pushes at the same times always give the same film.
- **An export, a check and a linear film have no viewer,** so nothing is steered and no button is pressed.

**Who does what, once agreed:**

| Who | What |
| --- | --- |
| S6 | Both events, the button's name and its limit in the Story API, the words, Tiles, and what the check says |
| S2 | The two stage events, `Playback.event` and sending the stage each change |
| S3 | The stage's `steer` command, and walking with it, after `goAlong` |
| S5 | The joystick, its buttons, the gamepad and the keyboard in the studio, and Blocks |
| S7 | The Prompter plans both events |
| D | The words that are new here: how the two events read, and the line when no keys are free |

**To settle:**
1. S2: whether one command to the stage suits the runtime.
2. S5: whether a gamepad works in the Windows app and in the iPad app, tried early on real ones. The website's security settings don't block one. In an iPad app, WebKit reports one only while the web view has the focus (its "first responder"; [WebKit bug 269292](https://bugs.webkit.org/show_bug.cgi?id=269292), fixed in 2024), so S8's app must see to that.

## 6. The tilt trial (27.5, S8)

It runs after 27.4, on an iPad, an iPhone and an Android phone, in the browser and in the apps.

- **It uses** the browser's own orientation events. On iOS these need permission, given after a tap. S8 read Apple's page for the web view's own permission request (iOS and iPadOS 15) and expects Apple's prompt to appear without a plugin, but hasn't tested it. A small native plugin is the fallback.
- **It finds out** whether the prompt comes back every session, whether the app needs a line saying why it uses motion, and whether Android's web view gives tilt at the app's own address.
- **The iPhone** is tested in Safari, then in the Player, as StoryStage itself isn't planned for iPhones. The half in the apps needs the reference iPad (#6), an iPhone and the finished Apple account.
- **It needs** a "set level" button, smoothing, a sensitivity setting and care when the screen turns.
- **Off in AR,** where moving the device already moves the view.
- **It passes if** a learner can steer round a simple course on all three devices, and refusing permission leaves a touch control that works.

## 7. The question blocks (27.6, S2)

"Ask yes or no", "ask for words", "ask for a number" and "ask for a whole number" stop the program until the player answers.

- The question box works by keyboard, touch and screen reader.
- In an export and in a linear film, nobody answers. The answer is then no, empty text or 0, and the maker is told before exporting. That answer is given once: see below.
- An answer in words can be used while playing and is never saved.
- They come back to both editors' menus when they work.
- **The scene's clock stops while a question is open,** with its speech, music and timers. Otherwise, after 20 seconds of thinking, the film would rush through 20 seconds at once. So a question has a pair of messages of its own, and can't use the way a program asks the stage for something: the worker sends everything up to that moment, the page plays up to it, and then all of it stops until the answer (S2).
- **A question asked while its scene is still fading in** ends the fade: the viewer sees the whole scene, not black or the scene before, and the fade doesn't start again after the answer (S1, 29 Dec 2026).
- **Two questions at one moment** come one after the other, in the runtime's usual order (S2).
- **Its words are the learner's.** The question, and the choices in 7.1, are words the viewer reads, so the Prompter may use only the script's words or the learner's own (spec 04, section 6.5).

**Settled by S1, 28 Dec 2026, for all five questions: what "ask until it's right" does when nobody can answer.** "While the answer isn't Paris, ask" is how most quizzes will be made. In an export, the automatic check and the measuring of scene lengths, the answer would be empty for ever, so the run would stop with "this loop never ends", or never finish. So a question gives its empty answer once. If the same block is then asked again by a `while` loop, that strand waits there for good, as a scene does for a click that never comes. "For each" and "count" loops carry on (S2's rule).

**To settle:**

- whether these and the trails' `ask question` block (25.7, multiple choice) share one question box. The owner has agreed to one box for all of them (27 Dec 2026), so 7.1 is written to serve both. S1 and S6 settle what a trail's stop adds.

### 7.1 A choice from a list (S6's design; S2 runs it, S5 draws it)

"Ask to choose" is a fifth question. Alice has none like it.

- **It takes** the question's words and a list of choices, and gives back the words of the one chosen. So the maker's code reads plainly: "if the answer is equal to 'the left door'".
- **It needs no typing.** One tap, one click or one key answers it, so it suits younger children and tablets best. It comes first in the menu, before the four that need typing or have two answers.
- **Each choice is a button,** in the maker's order, the same size whatever its words. A screen reader hears the question, then each choice with its place: "2 of 3".
- **When nobody answers,** in an export or a linear film, the answer is empty text. An "if" with an "else" then takes the "else".
- **It can be saved with a player's progress,** as its place in the list, which typed words never are (section 3).
- **The menus offer the choices themselves.** Where an answer is compared with words, and its choices are fixed, Blocks and Tiles offer those choices, so a typing slip can't make an "if" that's never true (S7). The program check doesn't refuse other words: it runs at every edit, so it could lock a film while its choices are being changed. The Prompter's own check of a plan does refuse them.

**In the catalogue (spec 02):** a function of `Thing`, as the four are: `getChoiceFromUser(message: Text, choices: Text[])`, which gives `Text`. The program check refuses an empty choice and two that are the same, when the choices are fixed words. It can't see a list worked out while the film plays. There, a repeated choice is shown once (S2), and one choice alone will do. The film stops with a message if the list is empty, or has an empty choice, one that's too long or more than six. `choicesToShow` says which.

**The block's words (D):** "ask to choose: {message} from {choices}".

**On the screen (S5; the owner approved the drawings on 28 Dec 2026), for all five questions where it applies:**
- **2 to 6 choices,** in two columns, of 40 characters each at most. With text at 150%, the box scrolls.
- **Inside the player, in the row under the picture,** not a dialog over the page, which nobody would see in full screen. The picture gets smaller to make room, and nothing covers it. On a phone held sideways, which only the Player can be on, the box is beside the picture (to build with the Player). It takes the place of any buttons that are there.
- **A key already held doesn't answer.** Someone pressing Space to jump as the question opens would choose without reading it. So the focus starts on the question, and a key counts only once it has been let go and pressed again.

**As built (28 Dec 2026; S5), the question box:** `QuestionBox` in `packages/ui`, one for every kind of question, in the Screening room and Rehearse now, and for the Player and a trail's question later. Give it the question's `id` as its key.
- **The focus** starts on the question's words. Somebody typing elsewhere, as in Blocks beside Rehearse, isn't pulled away. When it closes, the focus goes back where it was.
- **Typing** on the question goes into the answer, so nobody has to find the box first. Enter answers.
- **An answer that won't do** is kept, with why under it (D): "Type your answer first.", "That isn’t a number. Type digits, like 2 or 0.5." or "That needs a whole number, like 3." A comma counts as a decimal point, except in thousands: "2,5" is 2.5 and "1,000" is 1000 (S2, 29 Dec 2026). Only digits, one sign and one decimal mark are taken, so "1e3" isn't a number (S1). An answer in words may be empty, as in Alice.
- **There's no way past it** but an answer, or the player's own Pause and Stop.
- **Where a question is made,** under the code: "Ask about the story, not the player. Don’t ask for a name, an age or anything private." (D). In a linear film it also says "Nobody can answer in a linear film, so each answer counts as no, 0 or empty.", with **Make this film interactive**.
- **Still to come:** the limits on choices, said beside the block, with "ask to choose" itself.

### 7.2 "=, ignoring capitals" (S6's design; S2 runs it)

A typed quiz marks "Yes" wrong when the maker wrote "yes". "Is equal to" compares words exactly. Alice has a comparison that forgives capitals, but an imported world's becomes "is equal to", and the import's report says so.

- **A seventh comparison,** beside "=", for words on both sides. It gives true or false, so "not" gives its opposite.
- **Its words (D): "{left} = {right}, ignoring capitals".** The owner agreed to it as "is the same word as". Beside "=" in the menu, that looks like the one for words, with "=" for numbers. It's also wrong for an answer of two words, such as "New York". **Its help says:** "Extra spaces and the shape of an apostrophe don't matter either. Spelling and accents do." **This help isn't shown yet** (28 Dec 2026): neither editor has a place for help on a comparison.
- **It ignores** capitals, and spaces at either end. Capitals are compared in the same way on every device, whatever its language: Turkish, for one, has its own small i (S2).
- **It treats as the same** a curly and a straight apostrophe, and one space or several, the non-breaking space included. A tablet's keyboard types a curly apostrophe where the maker may have typed a straight one, and a child can't see why "don't" is wrong.
- **"é" is always the same "é".** It can be stored in two ways that look alike but don't compare as equal, so both sides are put into one form first (Unicode's NFC). S2 tried it: "café" typed both ways matches, and "cafe" still doesn't.
- **"Is equal to" stays exact,** so no film changes.
- **An accent counts,** and so does spelling: it never guesses what somebody meant.
- **It works in every film,** as it only compares words.

**In the program (spec 01):** `sameWord`, one more of the comparisons (`COMPARE_OPS`). Both sides must be words, and the program check says so. The runtime treats every comparison but = and ≠ as one of numbers, so this needs a case of its own there. Python has no such comparison, so its text view uses one named helper. An imported Alice world's own comparison then becomes this one, and its line in the report goes.

### 7.3 Chance anywhere (S6's design; S2 runs it)

A random number is a block of the scene today, so it's hard to find, and an object's own method can't use one without naming the scene.

- **Chance moves to the maths menu,** where it belongs to no object. It can go wherever a value of its kind can.

| Value | Gives |
| --- | --- |
| random whole number from {a} to {b} | A whole number, with both ends counted, as now |
| random number with decimals from {a} to {b} | Any number between the two |
| random item from {list} | One thing from a list: words, numbers or objects. The program check refuses a list that's always empty, and one emptied while playing stops the film with a message, as "item 1 of" an empty list does |

- **The same every time where it must be.** It uses the run's own seed, as the block does now, so a rehearsal can be repeated and two exports are the same.
- **A game's chances are new each time it's played** (the owner, 27 Dec 2026). An interactive film gets a new seed each time it's played from the beginning in the Screening room or the Player, so a treasure isn't always hidden in the same place. Rehearse, the automatic check, the measuring and exports keep the fixed seed, and so do linear films.
- **Each one has its own line of numbers (S2),** made from the run's seed, its own id, which visit to the scene this is, and how many times it has been used. Today all of them share one line, so adding a random block changes every later one. And when two characters meet is judged picture by picture, so an event's number could swap with another strand's between Rehearse and an export. Today's block keeps the shared line, so no film changes. A copied block has a new id, so its numbers differ from the first one's.
- **To see the same chances twice,** a teacher or a tester uses Rehearse, which gives the same ones every time. The automatic check uses them too.
- **Playing a film never changes its export.** The Screening room's new seed is for that one play. It isn't saved in the film, and an export always uses the fixed seed. So what somebody saw while playing a game may not be what its export shows.
- **Its count is kept separately for each strand that uses it,** and a strand is known by what started it, never by its number (S2). So two characters can run one method at once, and neither changes the other's numbers, even when an event starts one of them a picture later in an export.
- **What started a strand** is the scene's own method, or the event's block with the objects it was for and how many times it has run for them. Then, for each "do together" or "each together" on the way, it's that block's id and the place in its list. So a "do together" inside a loop carries its count on each time round (S2).
- **Rehearse and the automatic check count as a scene's first visit,** so the maker sees the same numbers there and in an export. Today they stop matching after the first scene, as a film adds one to the seed at each scene and Rehearse doesn't (S2).
- **Its words are D's.** All three start with "random", so they're found together, in a group called "random". Without "with decimals", someone making a dice would pick that one and get 3.72. "One of", the name the owner saw, doesn't say that it's chance.
- **It works in linear films,** as the block does now.
- **Words in a list of chance are the learner's,** as a question's are (7.1). "The owl says a random item from …" would otherwise let the Prompter write the lines (spec 04, section 6.5; S7).
- **Today's block keeps working** in films that have it. The menus offer the new one instead, and no film is rewritten.
- **An imported Alice world's random numbers** come in as these, whichever object uses them.

**In the program (spec 01):** two new kinds of value (#1568). `randomNumber` says whether it gives a whole number or one with decimals, and holds its two ends. `randomItem` holds its list. They're two because a value's parts are fixed by its kind. The menus don't offer a random sound, scene or animation: which ones a film uses is read from the blocks themselves. The Prompter, spec 04's section 6.13, builds its random step in one place, so it changes there only once.

## 8. Safety

- StoryStage itself adds no leaderboards, streaks, reminders to come back or rewards for time spent. This rule is fixed.
- **Rides in AR** stay on the tabletop for now. S1 looks into it with the AR work, and the owner decides before rides are offered in AR.
- **Reduced motion:** a ride or a chase camera can offer a steady view where the device asks for reduced motion. The maker chooses. Today films play as normal whatever the device asks (spec 07, section 2).

## 9. Changes in other specs

Each of these specs except 01, 05, 07 and 20 has a "planned" note now. Each lead makes the full change with their contract, before the code.

| Spec | Change |
| --- | --- |
| 01, 03 | Film variables; a variable's `shown`; `sameWord`; `random`; tracks in a scene's set-up; new versions and migrations |
| 02 | The track block, the control events, the question blocks and `getChoiceFromUser`; chance in the maths menu |
| 04 | Steps that decide, compare and use variables (section 6.13, #1458); the question's words are the learner's |
| 05 | The school's switch |
| 07 | "Carry on" and "Start again", drawing a track, the on-screen controls, the score, the question box, the buttons for keys |
| 08 | What an export does with variables, controls, questions and a score |
| 10 | Rows for the new blocks and values (S1) |
| 14 | "Show on the screen" in the variables' dialog; the new menu entries in Blocks and Tiles |
| 15 | Saved progress as something to check, with its threat rows |
| 18 | Film variables from scene to scene; control events; waiting for an answer; telling the page that a shown value has changed |
| 19 | An imported world's questions, random numbers and comparisons of words |
| 20 | A trail's saved stops, quiz answers and scores |

## 10. Tests

| What must hold | Level |
| --- | --- |
| A three-scene treasure hunt keeps its score and items from scene to scene, and carries on after the app is closed and opened again | End to end |
| "Start again" clears it, and a second pupil's folder doesn't show it | End to end |
| The shared `.storystage` file, the export, the diagnostic bundle and the Prompter's request don't hold it | Unit |
| A typed answer never reaches the device: S2's seventeen programs and S8's two, one test for each other use in 3.1, and one with a kind of block the check doesn't know | Unit |
| A quiz's score and a guessing game's number of tries are still there after "Carry on" | End to end |
| Damaged or out-of-date progress starts the film again, with a message | Unit |
| A train goes round a looped track at a steady speed with a passenger and a camera on board, and two exports of it are the same | Browser |
| One program plays the same by keyboard, touch and gamepad | Browser |
| All of it can be built in Blocks and in Tiles by keyboard alone | End to end |
| A score shown on the screen follows its variable in every scene, is read out by a screen reader, and is in no export and no linear film | End to end |
| A choice from a list is answered by touch, by keyboard and with a screen reader, and gives the same answer each way | End to end |
| "Yes", " yes " and "YES" are the same word as "yes", and "yes" is still not equal to "Yes"; "café" matches however it's stored, and "cafe" doesn't match it | Unit |
| A quiz that asks until the answer is right exports, is checked and is measured, and each one ends | Browser |
| Ticking "show on the screen" changes nothing else in how a film plays | Unit |
| Adding a chance to a film changes no other chance in it | Unit |
| Two strands use one chance block, one of them started by an event. Moving the event a picture earlier or later changes neither one's numbers | Unit |
| Sliding off a key's button, pausing, a question opening and the window losing focus each let the key go | Browser |
| Space, held down as a question opens, chooses nothing | Browser |
| An interactive film exported before and after it's played in the Screening room gives the same film | Browser |
| An interactive film played twice from the beginning gets two different seeds; Rehearse, the check, an export and a linear film never do | Unit |
| A film with every kind of chance plays the same twice with one seed, and exports the same twice | Browser |
| A film made before any of this plays, checks and exports exactly as it did | Unit |
| A scene made with named keys is played from start to finish with its on-screen buttons, none of them held | End to end |
| The scene holds 30 frames a second at `low` on the reference Chromebook and iPad | By hand, on the devices |
