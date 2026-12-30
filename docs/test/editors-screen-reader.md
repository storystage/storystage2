# The code editors with a screen reader: manual test script

**What it checks (workplan 7.8; spec 14 sections 3f, 4.5 and 6.9):** that a learner who uses a screen reader can read, change and move code in **Tiles** and in **Blocks**, can switch between them, and can do a study task. Playwright already checks the names, the keyboard paths and axe on every pull request (`packages/tiles/e2e/`, `apps/studio/e2e/production.e2e.ts`, `switch.e2e.ts` and `study.e2e.ts`). This script adds what only a person can judge: what the screen reader actually says, whether it makes sense in that order, and whether anything is said twice, too late or not at all. **Who:** the owner, or anyone used to the screen reader, with S6 writing up. Record no personal data.

**Where:**

- **NVDA** (the current release) with **Edge or Chrome on Windows**, in the browser version.
- **VoiceOver** with **Safari on the reference iPad**, once it's chosen (#6), in the browser version.
- Section 4 needs study mode, which only a school's policy switches on: run it in the desktop app with a policy file that has `study.enabled` (M6 script, section 2), or leave it until then.

**Before you start:**

- Open `/?example`. Choose **Production stage**. The example's scene 1 has a penguin and a fox, and code that makes them speak.
- **NVDA:** NVDA switches to focus mode by itself in the editors. If it doesn't, press **NVDA+Space**. Don't use browse-mode quick keys (H, B, K) inside the editors: the editors' own keys do the work there.
- **VoiceOver:** swipe right and left to move, double-tap to choose, and double-tap and hold for a long press. With a keyboard attached, the NVDA steps work as written.
- **Expected words** are given in quotes, but the screen reader's own words around them ("tree view", "button", "2 of 5", "level 1") vary with the screen reader and its settings. A step passes when the words StoryStage gives are said, make sense and come when you'd expect them.

## 1. Tiles, with NVDA

Choose **Tiles** in the **Code editor** switch, at the top of the code.

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Tab to the code. | It's read as a tree named for the method, then the first statement by its words, such as "penguin say Hello", with where it is ("1 of 3"). | |
| 2 | Down and up arrows through the statements. | Each is read by exactly the words on screen, details included ("… how long 2"). A switched-off statement says "(switched off)". A "do together" is read as one item, by its header. | |
| 3 | On a statement with a container, press the right arrow to go into it, and the left arrow to come back out. | The level changes, and "do together" or "count" is said as you enter. You never land on something unnamed. | |
| 4 | On a statement, press the right arrow to reach its values. | Each value is read by what it is, then what it's for: "forward, direction", "1, amount". The last is "add detail". | |
| 5 | On a value, press **Enter**. Choose another with the arrows, then press **Enter**. | The menu is read with its name ("direction") and the current choice. After choosing, the change is said in the same words as Undo ("Change forward to backward in penguin move"), and focus is back on the value. | |
| 6 | Escape out of the code. Open **Blocks for**, choose an object, and add a block by keyboard. Answer each value the menu asks for (**Enter** takes the suggestion). | Each question is read by its name ("direction", "amount"). When it's in, "Add penguin move forward 1" is said, and focus is on the new statement. | |
| 7 | On a statement, press **Space**, then the down arrow twice, then **Space**. | "Moving penguin say Hello. Use the up and down arrows…" is said once. Each step says where it would go ("Drops at 3 of 4 in …"), and putting it down says the move ("Move penguin say Hello …"). | |
| 8 | Do it again, and press **Escape** before putting it down. | "Left where it was" is said, and nothing changes. | |
| 9 | Press **Alt+Down arrow**, then **Alt+Up arrow**. At the end of the list, press **Alt+Down arrow** again. | Each move is said. At the end, "It's already at the bottom." is said and nothing moves. | |
| 10 | Press **Ctrl+C**, move down one, and press **Ctrl+V**. | "Copied …", then the paste is said, with focus on the new statement. | |
| 11 | Press **Ctrl+/** on a statement, then again. | "Switch off …" and "Switch on …" are said, and the statement's name says "(switched off)" in between. | |
| 12 | Press the **Menu key** (or **Shift+F10**) on a statement. | Its menu is read by name ("Menu for …"), with each item: Switch off, Add detail, Move up, Move down, Duplicate, Delete. **Escape** closes it, and focus is back on the statement. | |
| 13 | Press **Delete** on a statement, then **Ctrl+Z**, then **Ctrl+Shift+Z**. | The delete, the undo and the redo are each said in words that name the statement. | |
| 14 | From the control blocks, add a **variable**. Leave its name empty and choose **Use it**, then type a name that's already used. | Each problem is read as it appears ("Give it a name.", "… is already used here."), without your having to look for it. | |
| 15 | Add a character with joints from Backstage’s **Cast**. In Tiles, add a **turn** block for it. On the new statement, press the right arrow once, then **Enter**. Go down to its joints, press the right arrow, and choose one. | The first stop is the character’s name, then "who or what does it". The menu is read by that name, with the character ticked, then "knight’s joints", which opens a second menu. After choosing, the change is said in the same words as Undo ("Change knight to knight’s head in knight turn"), and the statement reads "knight’s head turn left…". | |

## 2. Blocks, with NVDA

Choose **Blocks** in the switch.

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Tab from **New** to the palette, then Tab again into the workspace. | The palette's blocks are read as you arrow down. The workspace says how many stacks it has. | |
| 2 | Down arrow into the method, then through its blocks. | Each block is read in order ("this, penguin, say, Hello…"), and the method's own block by its name. Nothing is read as an unnamed "figure". | |
| 3 | On a block, press the right arrow to reach its values, then **Enter** on one. Choose another and press **Enter**. | The value is read as a drop-down with its value ("dropdown: forward"). The change is said in the same words as Undo. | |
| 4 | In the palette, arrow to a block and press **Enter**. Press the down arrow, then **Enter** to put it in, and answer its questions. | "Use the arrow keys to move…" is said once while it's moving. The questions are Tiles' own, read by name. When it's in, it's said, and focus is on the new block. | |
| 5 | On a block, press **Alt+Down arrow**, then **Alt+Up arrow**. | Each move is said, as in Tiles. At the end of the list, "It's already at the bottom." is said. | |
| 6 | Press **Ctrl+/**, **Ctrl+D**, then **Delete** on a block. | Switch off, duplicate and delete are each said, and focus stays on a block. | |
| 7 | Press **Ctrl+Z**. | The undo is said, naming the block. | |

## 3. The switch, with NVDA

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | In Tiles, put focus on the second statement. Tab to the **Code editor** switch and choose **Blocks** with the arrows. | The switch is read as a radio group named "Code editor". The first time, a dialog opens with focus on its main button, and its words are read. | |
| 2 | Choose **Show me Blocks**. | "Now showing Blocks. Your program is the same." is said. Focus is on the same statement, now a block. | |
| 3 | Switch back to Tiles. | It's said the same way, and focus is on the same statement. | |
| 4 | Under a class policy that locks the editor (M6 script, section 2), Tab to the switch. | Both names are read, the switch can't be changed, and the note beside it is read. | |

## 4. A study task, with NVDA _(needs study mode: a policy with `study.enabled`)_

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Open a ticked pupil's folder (or answer **Yes** on a device with no class list). | The question, if asked, is read with **No** first and focused. The study bar is a region named "Study", with "Study session" and its code. | |
| 2 | Open **Study tasks** and start **Say hello**. | The list is read with each task's number and name. The task card is a region named "Study task: Say hello", with the instruction, **Read it to me**, **Hint**, **Check my step** and **Stop this task**. | |
| 3 | Tab to the editor switch. | It's read as unavailable, with "Set to Blocks for this study task". | |
| 4 | Choose **Hint**, then **Check my step**. | Focus moves to the hint, in Hint's place, and it's read (#522). The check's result is said when it's ready ("Not quite yet…"), without moving focus. | |
| 5 | Choose **Stop this task**. | "Two quick questions" opens with focus on the first answer. Each question is one Tab stop, the arrows choose, and **Skip** is one of the answers. **Done** closes it, and focus goes back to the studio. | |
| 6 | Start **Fix it** and fix it by keyboard. Choose **Check my step**. | "You did it!" is said, and the questions open as above. | |

## 5. Tiles on the iPad, with VoiceOver

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Swipe to the code and through its statements. | Each statement is read by its words, with where it is. Containers' statements come after their header. | |
| 2 | Swipe to a value and double-tap. Choose another. | The menu is read by name, the change is said, and VoiceOver's focus comes back to the value. | |
| 3 | On a statement, double-tap and hold to open its menu. Choose **Move down**. | The menu is read, and the move is said. | |
| 4 | Add a block from **Blocks for** by double-tapping it, and answer its questions. | As in section 1, step 6. | |
| 5 | Turn VoiceOver off, and tap a value, a statement's grip and **add detail** with a finger. | Each is easy to hit first time (44 points or more), with nothing chosen by mistake. | |
| 6 | Turn VoiceOver back on. Switch to **Blocks** and swipe through a few blocks. | Blocks are read as on Windows. If Blockly's workspace can't be reached by swiping, note it: Blocks on the iPad by screen reader may need Tiles instead, and that's a finding for the study (19.5). | |

## 6. Backstage's list

Backstage's list draws only the models near the ones on screen (#1300). These steps check that a screen reader can still reach all of them. **Run steps 6 to 9 once S5's fix for quick swiping (#1318) is in the build.**

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | **NVDA:** open Backstage's **Cast** and Tab to the list. | The list is read by its name, with "… models. To find one, use Search Backstage." The number is the whole section's, not only the ones on screen. | |
| 2 | **NVDA:** press the down arrow about 30 times, then **End**, then **Home**. | Each model is read by its name, with its place in the whole list. **End** reaches the last one and **Home** the first. | |
| 3 | **NVDA:** type the first letters of a model's name. | Focus moves to that model, even if it wasn't on screen. | |
| 4 | **NVDA:** press **NVDA+Space** for browse mode, and read down the list line by line. | It's expected to stop at the models drawn at that moment. Write down where it stops, and whether anything says there are more. | |
| 5 | **NVDA:** in **Search Backstage**, type "owl", then go to the list. | "… models match." is read, with "Type more to find fewer." after it if there are more than six. Only the models that match are in the list. | |
| 6 | **VoiceOver on the iPad:** swipe right through **Cast**, past the last model on screen, at a normal pace, for about 40 models. Swipe left all the way back up. Do both again, swiping quickly. Then scroll with three fingers and carry on swiping. | "… models. To find one, use Search Backstage." is read before the first model. More models come in as you go, in order, and VoiceOver's focus isn't lost. Write down whether swiping alone brings in more, and whether swiping quickly skips any, stops early or leaves the list. If it stops, pause for a second and swipe again: a browser test with the fix ran out at nearly seven models a second, in both directions, until there was a short pause. | |
| 7 | **NVDA, once the build has the Alice models:** in the list, go to a model with a button for its looks, such as "10 looks". Press **Tab** until you reach the button, then **Enter**. Press **Escape**. | The button is read with the model's name ("10 looks for …"), and the pop-up with its title. After **Escape**, focus is back on the button, and it's read again. Write down whether the card is read first: focus passes through it for about a tenth of a second. | |
| 8 | **NVDA, the same build:** open a model with more than 12 looks. In **Find a look**, type part of a look's name, go to the look and add it. | "… looks. To find one, use Find a look." is read. After the search, "… looks match." is read when you move on to the pictures, not while you type. (With one match, there's no line. With none, "No looks match. Try another word." is read by itself.) Adding the look is said, and focus is back on the model's card. | |
| 9 | **VoiceOver on the iPad, the same build:** open the looks of a model with 12 or fewer, and swipe through them all. | Every look is read, in order, and the number matches the button's. | |

## 7. Updates, with NVDA (the Windows app only)

**You need** StoryStage installed from the setup .exe, with a newer version published for it to find, and no school lock on updates. Do the steps in order: step 5 closes StoryStage. The words come from #1414.

| # | Do | Expect | ✓ |
|---|---|---|---|
| 1 | Open **Settings**, go to **Checks & updates**, and choose **Check for updates**. | "There’s a new version: StoryStage …" is said by itself, without your having to look for it. **Update automatically** is read with its explanation. | |
| 2 | Choose **Download**. Carry on working for a minute, then come back. | That it's downloading is said once. The progress isn't read out again and again. | |
| 3 | Wait for it to finish. | "StoryStage … is ready." is said. The buttons are read as "Close and update now" and "Update when I close". | |
| 4 | In the Screening room, export a short film and leave it unsaved. Go back to **Updates** and choose **Close and update now**. | StoryStage stays open. Focus goes to the reason, and it's read: "You have an exported film that isn’t finished or saved yet…". Write down whether "Getting ready to update" is read first, and whether it cuts the reason off. | |
| 5 | Save the exported film, then choose **Close and update now** again. | "Getting ready to update" is read, then "Saving your work, then closing to update. StoryStage will open again by itself." **Escape** and **Tab** don't leave the message. Write down whether StoryStage closes before the second line has been read. | |
| 6 | When StoryStage opens again, go back to **Updates**. | The new version is the one in use, and "StoryStage is up to date." is read. | |

## Record

For each screen reader and device: the date, the build, the screen reader's version, which steps passed, and for each that didn't, what was said (or not said) and what you expected. Note anything said twice, said too late, or said in words a child wouldn't follow, even where the step passed. Results go in `docs/test/results/editors-screen-reader-<date>.md`. S6 fixes what can be fixed and reports Blockly's own issues upstream (spec 14 section 3i, item 12).
