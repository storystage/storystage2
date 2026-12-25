---
case: 9
title: A scene that answers back
ages: 9–11
---

# A scene that answers back

The viewer takes part: a gatekeeper thinks of a number, the viewer guesses with the number keys, and the gatekeeper answers each guess.

> Timing: 2 minutes. Use case 9 is three lessons of 50 to 60 minutes, in pairs.
> A scene that answers back waits for the viewer in Rehearse and in the Screening room; an exported film can't. Play the films in class.
> Before the first lesson: open the three class films on the board computer with Open a copy… in the Film menu. answer-back-demo.storystage is Lesson 1's demonstration. the-gate-local-count.storystage is Lesson 3's bug. the-gate.storystage is the finished game, and your model answer for every lesson.
> Say: "Most films just play. Today we make a film that waits for you. You press a key, and the film answers back."
> Number keys are single digits, so the gatekeeper's number runs from 1 to 9. The gatekeeper can be any character: a troll at a bridge, a sphinx, a robot guard. The class film uses a robot guard.

## words | Words we will use

- input: what the viewer does: a click, a key
- output: what the scene does back: a reply, a sound
- event: something that happens, that a listener waits for
- if … else: choose what happens, by a test
- variable: a named value the program remembers
- test: try every path, and write down what happened

> Timing: 5 minutes. Come back to this slide as each word comes up.
> Say: "These are the words for programs that talk to people. Let's read them together."
> Ask: "In a computer game, what are the inputs and the outputs?"
> Answer: the inputs are what the player does: pressing keys, clicking, tapping the screen. The outputs are what the game does back: moving a character, playing a sound, showing a score.
> Ask: "What does a variable do?"
> Answer: it remembers a value, by name, so the program can use it and change it later. A score in a game is a variable.

## lesson | Lesson 1: the viewer's turn

- take input from the viewer with an event
- show output: a reply

> Timing: 50 to 60 minutes. A short demonstration, then pairs plan their three scenes and code the game's first listeners.
> Say: "Today we make a scene that waits for the viewer, and answers when they click or press a key."

## ask | What did the viewer do? What did the scene do back?

> Timing: 5 minutes.
> Say: "Watch carefully. I'm going to do something, and the scene will answer."
> Do: show answer-back-demo.storystage in Rehearse. Click the gatekeeper, then the traveller. Name them: the input and the output.
> Answer: the viewer clicked the gatekeeper (the input), and the gatekeeper said "Who goes there?" (the output). Then the viewer clicked the traveller (the input), and she said "Only me, a traveller!" (the output).
> Ask: "What was waiting for the click?"
> Answer: a listener. The demo has two: when the gatekeeper is clicked, and when the traveller is clicked. Each one waits for its own click.
> Watch for: "the computer did it". Push for the exact input: which character, clicked how.

## steps | Plan three scenes

1. Choose New film, then A blank interactive film. Choose the 3-part Arc.
2. Scene 1: the traveller meets the gatekeeper.
3. Scene 2: the guessing game.
4. Scene 3: the gate opens.

In the game's frames, sketch the replies: "Higher!", "Lower!", "Right!"

> Timing: 15 minutes, in the Storyboard. The 3-part arc: beginning, middle, end. A blank interactive film starts with the Arc set to Free, so choose 3-part from the Arc menu, under Any story.
> Do: choose New film, then A blank interactive film. In a linear film the click and key events aren't offered. Kind of production, next to the Arc, changes one into the other.
> Say: "A linear film plays straight through. An interactive film waits for its viewer. Ours has to wait, so we start with a blank interactive film."
> Say: "Our film has three scenes. The middle one is the game. In its frames, sketch what the gatekeeper might say back."
> Answer (the class film's plan): scene 1, The castle gate, morning: 1.1 "A traveller comes to the castle gate." 1.2 "The gatekeeper stops her." Lines: Gatekeeper: "Halt! Only someone who guesses my number may pass." Traveller: "I'll try!"
> Answer (scene 2, the game): 2.1 "The gatekeeper thinks of a number. Click the gatekeeper for the rules." 2.2 "Press a number key to guess. The gatekeeper says "Higher!", "Lower!" or "Right!"." It has no script lines, only an action line: "The viewer guesses with the number keys."
> Answer (scene 3, Inside the castle): 3.1 "The gate opens." 3.2 "The traveller goes into the castle." Lines: Gatekeeper: "Well guessed. You may pass." Traveller: "Thank you!"
> Watch for: a pair who can't see the choice. The film's details are rolled up: press Unfold.
> Watch for: a pair who can't find the click event in the next step. Their film is still linear.
> Watch for: script lines for the game's replies. The replies depend on the viewer, so they go in the frames' sketches and captions, not in the script.

## blocks | When the gatekeeper is clicked

- event | when the gatekeeper is clicked
  - speech | gatekeeper say "I'm thinking of a number from 1 to 9."

> Timing: 15 minutes, with coding scene 1.
> In the middle scene, add a listener from the New menu.
> Say: "A listener waits. It does nothing until its event happens. Then it runs the blocks inside it."
> Do: in scene 2, open the New menu, choose When…, and pick when an object is clicked, with the gatekeeper. Put the say block inside it. In the class film the reply goes on: "I'm thinking of a number from 1 to 9. Press a number key to guess."
> Ask: "When does the say block run?"
> Answer: only when the viewer clicks the gatekeeper, and every time they click. If nobody clicks, it never runs.
> Pairs code scene 1 first, as in earlier use cases: the traveller walks to the gate; the gatekeeper turns to face her; each speaks their line. Then they add this listener in scene 2.
> Support: give the Lesson 1 listeners ready-made, so pairs only test them.

## blocks | When a number key is pressed

- event | when number key 1 to 9 is pressed
  - speech | gatekeeper say "You guessed " joined to number

> Timing: 10 minutes.
> Choose every number key from 1 to 9. Inside the listener, number is the key that was pressed. A number joined to words is written as words.
> joined to is on the Questions tab, under words.
> Say: "One listener can wait for nine keys. Inside it, number tells us which key the viewer pressed."
> Ask: "If the viewer presses 4, what does the gatekeeper say?"
> Answer: "You guessed 4". The words "You guessed " end with a space, so the number doesn't touch the last word.
> Watch for: a listener for only one key, or "You guessed" with no space, so it says "You guessed4".

## ask | Why does this reply use say, and not speak line?

> Timing: 5 minutes. Rehearse first: the scene waits. Click, and press keys.
> Answer: a script line is written before the film; this reply depends on what the viewer presses. Speak line is for words that are in the script, which are the same every time. "You guessed 4" can't be written down in advance, because nobody knows which key the viewer will press.
> Ask: "Which lines in our film should use speak line?"
> Answer: the lines in scenes 1 and 3, such as "Halt! Only someone who guesses my number may pass." and "Thank you!". They are in the script and are the same every time.

## lesson | Lesson 2: choose a reply

- use if and else to choose a reply
- test every path through the program

> Timing: 50 to 60 minutes. Recap first (5 minutes): a pair presses a key on the board and names the input and the output.
> Say: "Right now the gatekeeper only repeats your guess. Today it will choose the right reply: higher, lower or right."

## ask | The secret is 7. What should the gatekeeper say if you press 7? If you press 3? If you press 9?

> Timing: 5 minutes.
> Write the three answers as a plain-words plan.
> Answer: 7: "Right!". 3: "Higher!", because the secret is higher than 3. 9: "Lower!", because the secret is lower than 9.
> Answer (the plain-words plan): if the guess is 7, say "Right!". Otherwise, if the guess is less than 7, say "Higher!". Otherwise, say "Lower!".
> Watch for: mixing up "Higher!" and "Lower!". "Higher!" tells the viewer to guess higher, so it is the reply to a guess that is too low.

## blocks | Choose a reply

- control | if number = 7
  - speech | gatekeeper say "Right!"
- control | else if number < 7
  - speech | gatekeeper say "Higher!"
- control | else
  - speech | gatekeeper say "Lower!"

> Timing: 20 minutes.
> The tests are under compare, on the Questions tab; each asks for its first value, then its second. In the editor, the second if sits inside the first one's else.
> Answer (the full code): when number key 1 to 9 is pressed, with inside it: if number = 7, with inside it: gatekeeper say "Right!"; else, with inside it: if number < 7, with inside it: gatekeeper say "Higher!"; else, with inside it: gatekeeper say "Lower!".
> Ask: "Why does number < 7 give 'Higher!'?"
> Answer: if the guess is less than 7, it is too low, so the gatekeeper tells the viewer to go higher.
> Ask: "Why don't we need a test for the last else?"
> Answer: if the guess isn't 7 and isn't less than 7, it can only be more than 7. Else catches everything left.
> Watch for: < and > swapped, so 3 gets "Lower!". The test table on the next slide will catch it.

## steps | Test every path

1. Write a test table: the key, the reply you expect, the reply you got.
2. Test each reply at least once.
3. Test the edges: 1, 6, 7, 8 and 9.

> Timing: 25 minutes: 15 for the test table, 10 for the sounds.
> Say: "A tester tries every path through the program, and writes down what happened. Write what you expect before you press the key."
> Answer (the expected replies): 1: "Higher!". 6: "Higher!". 7: "Right!". 8: "Lower!". 9: "Lower!". Every other key fits the pattern: 2 to 5 get "Higher!".
> Answer (why these edges): 6 and 8 are next to the secret, where a wrong test shows first. 1 and 9 are the smallest and biggest keys.
> Then add a play block in each branch: a chime for right, a buzz for wrong. Before the reply, after it, or in place of it? Predict, rehearse and listen.
> Answer (sounds): the class film uses "a right answer" and "a wrong answer" from the shelf. Before or after the reply both work: if number = 7: gatekeeper say "Right!", then play a right answer; else if number < 7: gatekeeper say "Higher!", then play a wrong answer; else: gatekeeper say "Lower!", then play a wrong answer. Not in place of the reply: a buzz says "wrong", but not whether to go higher or lower.
> Watch for: a test table filled in after rehearsing. The "expected" column only counts if it was written first.

## lesson | Lesson 3: remember

- use a variable to remember between key presses
- fix a bug, and explain why it happened

> Timing: 50 to 60 minutes. Pairs open the-gate-local-count.storystage, then carry on in it to the finished game.
> Say: "Our gatekeeper forgets everything between guesses. Today we teach it to remember: to count the guesses, and to pick a new secret each time."

## blocks | Count the guesses

- event | when number key 1 to 9 is pressed
  - yours | guesses starts as 0
  - yours | set guesses to guesses + 1
  - speech | gatekeeper say guesses

> Timing: 5 minutes.
> Give pairs the-gate-local-count.storystage. Predict, then rehearse three guesses.
> In this film the secret is fixed at 7. Under these three blocks, the listener has the if from Lesson 2: "Right!" with a right answer sound, "Higher!" or "Lower!" with a wrong answer sound.
> Ask: "What will the gatekeeper say after the first guess? The second? The third?"
> Answer (what most predict): 1, then 2, then 3. Answer (what happens): 1, then 1, then 1. It always says 1.

## ask | It always says 1. Why?

> Timing: 5 minutes. Let pairs talk first.
> Answer: a local variable starts again each time the listener runs. "guesses starts as 0" is inside the listener, so every key press makes a new guesses, starting at 0. The next block adds 1, so it says 1. When the listener finishes, that guesses is forgotten.
> Answer (a good one-sentence explanation): "The count started at 0 again every time I pressed a key, because it was made inside the listener."
> If they're stuck: ask them to read the blocks aloud, in order, for the second key press. "Guesses starts as 0. Set guesses to 0 + 1. Say 1."

## steps | Fix it with a scene variable

1. New menu: Scene variable…
2. Name: guesses. A whole number, starting as 0.
3. Take out the local. Keep "set guesses to guesses + 1".

A scene variable keeps its value between key presses.

> Timing: 10 minutes.
> Say: "A scene variable belongs to the whole scene, not to one listener. Any listener can read it and change it, and it keeps its value from one key press to the next."
> Do: open the code's New menu, choose Scene variable…, and in New scene variable name it guesses, choose A whole number, and start it at 0. Then drag "guesses starts as 0" out of the listener. The + is under maths.
> Answer (the fixed code): when number key 1 to 9 is pressed, with inside it: set guesses to guesses + 1; gatekeeper say guesses; then the if from Lesson 2. Rehearse three guesses: it says 1, then 2, then 3.
> Watch for: pairs who add the scene variable but leave the local in. If it still says 1, check that "guesses starts as 0" has gone from the listener.
> Once it counts, pairs can take out "gatekeeper say guesses". The finished film doesn't say the count after each guess: it tells the viewer at the end.

## steps | A new secret each time

1. Add a scene variable: secret.
2. When the scene starts: set secret to random whole number from 1 to 9.
3. Change each 7 to secret.

> Timing: 10 minutes.
> random whole number is on the scene's Questions tab, under chance. Like every scene question, it starts with the scene's name.
> A scene variable starts with a fixed value, so the random number is set in code, in When the scene starts.
> Answer (the code): scene variable secret, a whole number starting as 0. When the scene starts: set secret to random whole number from 1 to 9. In the listener: if number = secret; else if number < secret. Both 7s become secret.
> Ask: "Why must secret be a scene variable, not a local in the listener?"
> Answer: a local in the listener would be made again on every key press, so a new one each guess would change the answer every time. The viewer could never work it out. As a scene variable, it is picked once, when the scene starts, and the listener reads the same secret on every guess.
> Watch for: a 7 left behind, such as "if number = secret" but "else if number < 7". Test with the test table again.

## steps | Win, and playtest

1. When the guess is right: "Right! You took 3 guesses."
2. Then go to the end scene.
3. Swap and play each other's game twice.
4. Fix one thing your tester noted.

> Timing: 20 minutes: 8 to finish the code, 8 to playtest, 4 to fix.
> The reply is "Right! You took " joined to guesses joined to " guesses.". The testers note anything wrong or unclear; owners fix one thing and say what they changed.
> Do: go to is one of the scene's own blocks: choose Blocks for the scene, drag in go to, and pick the end scene in it.
> Answer (the finished listener, as in the-gate.storystage): when number key 1 to 9 is pressed, with inside it: set guesses to guesses + 1; if number = secret, with inside it: play a right answer, then gatekeeper say "Right! You took " joined to guesses joined to " guesses.", then go to the end scene; else, with inside it: if number < secret, with inside it: gatekeeper say "Higher!", then play a wrong answer; else, with inside it: gatekeeper say "Lower!", then play a wrong answer.
> Answer (the rest of the finished game): scene variables guesses and secret, both whole numbers starting as 0. When the scene starts: set secret to random whole number from 1 to 9. When the gatekeeper is clicked: gatekeeper say "I'm thinking of a number from 1 to 9. Press a number key to guess."
> Answer (good tester notes): "I didn't know what to press until I clicked the gatekeeper." "When I got it first time it said 'You took 1 guesses'." "Pressing 0 did nothing." Good fixes: put the rules in the first frame's caption, or have the gatekeeper say them when the scene starts; add if guesses = 1, so it says "Right! You took 1 guess."; tell the viewer to press 1 to 9.
> Then run the check on the beginning and end scenes. The game's replies depend on the viewer, so the test table and the playtest are its checks.

## check | What we did

- I can name the input and the output, and the listener for each.
- I can explain the if that chooses each reply, including the edges.
- I can explain why the local count always said 1, and how a scene variable fixes it.
- I can test every path, and change my game because of a tester's note.

> Timing: 5 minutes. Read each statement; children show a thumbs up, sideways or down.
> What to look for: the learner names the input and the output and the listener for each; predicts each reply and explains the if, including the edges; explains why the local count always said 1; tests every path with a table, and changes the game because of a tester's note.
> Support: give the Lesson 1 listeners ready-made, or use clicks, not keys (three doors). Stretch: three tries, or a best score.
> Answer (three doors): when the middle door is clicked: the gate turns open, a quarter turn. When the left door is clicked: it says "Not this one." The same for the right door.
> Answer (three tries): a fourth scene for the other ending, where the gate stays shut. In the listener, after set guesses to guesses + 1: if (guesses = 3) and (number ≠ secret), with inside it: gatekeeper say "Three tries! The gate stays shut.", then go to the other ending; else, with inside it: the if from Lesson 3 (Right, Higher, Lower). and is under and, or, not; ≠ is under compare.
> Answer (best score): add a scene variable best, a whole number starting as 0. When the guess is right, instead of go to: if (best = 0) or (guesses < best), with inside it: set best to guesses; then gatekeeper say "Best so far: " joined to best; then start a new game: set guesses to 0, and set secret to random whole number from 1 to 9.
