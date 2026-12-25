# 9. A scene that answers back

A computing sequence in which the viewer takes part. A gatekeeper thinks of a number, the viewer guesses it with the number keys, and the gatekeeper answers each guess. Learners use events for input, **if** to choose a reply, tests and maths on numbers, and a variable that remembers.

**Where to find the new blocks.** Three things this use case uses were built for it (the owner's choice of 2 Dec 2026, workplan 7.18):

- **The maths and tests:** on every object's **Questions** tab, in both editors, grouped as **maths**, **compare**, **and, or, not** and **words** (**joined to**, which puts words and numbers together). In the Tiles editor they are also at the end of a value's menu. Each asks for its first value, then its second.
- **A scene variable:** the code's **New** menu, **Scene variable…**. Once a scene has one, the **Scene variables** menu beside **New** changes what it starts as, renames it or removes it.
- **random whole number:** on the scene's **Questions** tab, under **chance**.

The words in "quotes" below are the program's own.

| | |
|---|---|
| **Ages** | 9–11 (England Years 5–6, Scotland P6–P7, Wales step 3, Northern Ireland P6–P7) |
| **Template** | 3-part (beginning, middle, end): the middle scene is the game |
| **Time** | Three lessons of 50–60 minutes |
| **Groups** | Pairs |
| **Prompter** | Off: learners write every block, and the code is the point |
| **Curriculum** | `EN-CO-KS2-1`, `EN-CO-KS2-2`, `EN-CO-KS2-3`; `SC-TCH-2-14`, `SC-TCH-2-15`; `WA-ST-CO-3`, `WA-ST-CO-3b`, `WA-DCF-PSM`; `NI-ICT-EXPLORE`, `NI-ICT-EVALUATE` |

## Learners will

- use an event to take input from the viewer (a click, a key), and show output (a reply, a sound);
- use **if** and **else** to choose between replies, with a test that compares two numbers;
- use a variable to remember something between one input and the next, and change it with maths;
- test every path through a program, and fix what a tester finds.

## Before you start

- **Show it live.** A scene that answers back waits for the viewer in **Rehearse** and in the Screening room. An exported film can't: it waits a few seconds at the game, then moves on. Plan to play the films in class rather than export them.
- **A warm-up, if you have time:** the guided film **Make your film interactive**, in **Learn**, has learners make a character answer a click.
- **Number keys are single digits,** so the gatekeeper's number runs from 1 to 9.
- Make a version of the game scene for Lesson 3 with the count as a **local** variable, inside the key's listener ("guesses starts as 0"). It always says 1: the bug learners will find.
- **The gatekeeper** can be any character: a troll at a bridge, a sphinx at a gate, a robot guard. If it isn't in Backstage, learners place a labelled stand-in.

## Lesson 1: the viewer's turn

1. Show a scene you made beforehand in which clicking a character makes it reply. Ask: "What did the viewer do? What did the scene do back?" Name them: the **input** and the **output**.
2. Pairs choose **New film**, then **A blank interactive film**. (In a linear film, which plays straight through, the click and key events aren't offered. **Kind of production**, next to the Arc, changes one into the other.) The Arc starts as Free, so they choose **3-part** from the **Arc** menu. Then they plan three scenes in the Storyboard: the traveller meets the gatekeeper (beginning), the guessing game (middle), the gate opens (end). In the middle scene's frames, sketch the gatekeeper's replies: "Higher!", "Lower!", "Right!".
3. Code the beginning scene as in earlier use cases. In the middle scene, add a listener: **when the gatekeeper is clicked**, it says the rules ("I'm thinking of a number from 1 to 9. Press a number key to guess.").
4. Add a second listener: **when number key … is pressed**, with every number key from 1 to 9. Inside it, **number** is the key that was pressed. Have the gatekeeper **say** "You guessed " **joined to** **number**: a number joined to words is written as words.
5. Rehearse: the scene waits for you. Click, press keys. Ask: why does this reply use **say** and not **speak line**? (A script line is written before the film; this reply depends on what the viewer presses.)

## Lesson 2: choose a reply

1. For now, the secret number is 7. Ask: "What should the gatekeeper say if you press 7? If you press 3? 9?" Write the three answers as a plain-words plan.
2. In the key's listener, build **if** "number = 7" (from **compare**; it asks for the first value, then the second): the gatekeeper says "Right!". In **else**, put another **if**, "number < 7": "Higher!", and its **else**: "Lower!".
3. **Test every path.** Before rehearsing, each pair writes a test table: a key to press, the reply they expect, the reply they got. At least one guess for each reply, and the edges (1, 6, 7, 8, 9). Then rehearse and fill it in.
4. Add a **play** block in each branch: a chime for right, a short buzz for wrong. Where does it go: before the reply, after it, or in place of it? Predict, rehearse and listen.

## Lesson 3: remember

1. **Count the guesses.** Give pairs the version with the local count: inside the listener, "guesses starts as 0", then "set guesses to guesses + 1", then the gatekeeper says **guesses**. Predict, then rehearse three guesses. It always says 1. Why? (A local variable starts again each time the listener runs.)
2. Fix it with a **scene variable**. In the code's **New** menu, choose **Scene variable…**, and in **New scene variable** give it the name guesses, holding **A whole number**, starting as 0. A scene variable keeps its value between key presses, and any listener can read and change it. Take out the local, keep "set guesses to guesses + 1" (the + is under **maths**), and rehearse again.
3. **A new secret each time.** Add another scene variable, secret, holding a whole number. In **When the scene starts**, "set secret to random whole number from 1 to 9". The question is on the scene's **Questions** tab, under **chance**, and starts with the scene's name, as every scene question does. (A scene variable starts with a fixed value, so the random number is set in code.) Change each 7 in the listener to **secret**. Why must secret be a scene variable, not a local in the listener? (A new one each guess would change the answer every time.)
4. When the guess is right, the gatekeeper says "Right! You took " **joined to** guesses **joined to** " guesses.", then **go to** the end scene.
5. **Playtest.** Pairs swap and play each other's game twice. The tester notes anything that seemed wrong or unclear (a reply that didn't fit, a rule the viewer couldn't work out). Owners fix one thing, then say what they changed.
6. Run the check on the beginning and end scenes. The game's replies depend on the viewer, so the test table and the playtest are its checks.

## Support and stretch

- **Support:** give the Lesson 1 listeners ready-made; learners build only the **if** in Lesson 2. Or use clicks, not keys: three doors, and **when the middle door is clicked**, the gate opens; the others say "Not this one." Use the Tiles editor if dragging is hard; both editors work by keyboard.
- **Stretch:** three tries, as in a traditional tale. **if** "(guesses = 3) and (number ≠ secret)", the gate stays shut and the scene goes to a different ending. Or a second scene variable keeps the best score (the fewest guesses) between games.

## What to look for

- The learner names the input and the output, and says which listener handles which (`EN-CO-KS2-2`: inputs and outputs).
- The learner predicts which reply each guess will get and explains the **if** that chooses it, including the edges (`EN-CO-KS2-3`; `TCH 2-14a`).
- The learner explains why the local count always said 1, and why a scene variable fixes it (`EN-CO-KS2-2`: variables; `TCH 2-14a`).
- The learner tests every path with a table, and changes the game because of a tester's note (`TCH 2-15a`; Wales step 3, design choices that help the people using a system; Northern Ireland Evaluate).
