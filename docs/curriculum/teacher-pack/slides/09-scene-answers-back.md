---
case: 9
title: A scene that answers back
ages: 9–11
---

# A scene that answers back

The viewer takes part: a gatekeeper thinks of a number, the viewer guesses with the number keys, and the gatekeeper answers each guess.

## words | Words we will use

- input: what the viewer does: a click, a key
- output: what the scene does back: a reply, a sound
- event: something that happens, that a listener waits for
- if … else: choose what happens, by a test
- variable: a named value the program remembers
- test: try every path, and write down what happened

> Use case 9, three lessons of 50 to 60 minutes, in pairs. A scene that answers back waits for the viewer in Rehearse and in the Screening room; an exported film can't. Play the films in class.

## lesson | Lesson 1: the viewer's turn

- take input from the viewer with an event
- show output: a reply

## ask | What did the viewer do? What did the scene do back?

> Show answer-back-demo.storystage: click the gatekeeper, then the traveller. Name them: the input and the output.

## steps | Plan three scenes

1. The traveller meets the gatekeeper.
2. The guessing game.
3. The gate opens.

In the game's frames, sketch the replies: "Higher!", "Lower!", "Right!"

## blocks | When the gatekeeper is clicked

- event | when the gatekeeper is clicked
  - speech | gatekeeper say "I'm thinking of a number from 1 to 9."

> In the middle scene, add a listener from the New menu.

## blocks | When a number key is pressed

- event | when number key 1 to 9 is pressed
  - speech | gatekeeper say "You guessed " joined to number

> Choose every number key from 1 to 9. Inside the listener, number is the key that was pressed. A number joined to words is written as words.

## ask | Why does this reply use say, and not speak line?

> A script line is written before the film; this reply depends on what the viewer presses.

## lesson | Lesson 2: choose a reply

- use if and else to choose a reply
- test every path through the program

## ask | The secret is 7. What should the gatekeeper say if you press 7? If you press 3? If you press 9?

> Write the three answers as a plain-words plan.

## blocks | Choose a reply

- loop | if number = 7
  - speech | gatekeeper say "Right!"
- loop | else if number < 7
  - speech | gatekeeper say "Higher!"
- loop | else
  - speech | gatekeeper say "Lower!"

> The tests are under compare, on the Questions tab; each asks for its first value, then its second. In the editor, the second if sits inside the first one's else.

## steps | Test every path

1. Write a test table: the key, the reply you expect, the reply you got.
2. Test each reply at least once.
3. Test the edges: 1, 6, 7, 8 and 9.

> Then add a play block in each branch: a chime for right, a buzz for wrong. Before the reply, after it, or in place of it? Predict, rehearse and listen.

## lesson | Lesson 3: remember

- use a variable to remember between key presses
- fix a bug, and explain why it happened

## blocks | Count the guesses

- event | when number key 1 to 9 is pressed
  - yours | guesses starts as 0
  - yours | set guesses to guesses + 1
  - speech | gatekeeper say guesses

> Give pairs the-gate-local-count.storystage. Predict, then rehearse three guesses.

## ask | It always says 1. Why?

> A local variable starts again each time the listener runs.

## steps | Fix it with a scene variable

1. New menu: Scene variable…
2. Name: guesses. A whole number, starting as 0.
3. Take out the local. Keep "set guesses to guesses + 1".

A scene variable keeps its value between key presses.

## steps | A new secret each time

1. Add a scene variable: secret.
2. When the scene starts: set secret to random whole number from 1 to 9.
3. Change each 7 to secret.

> random whole number is on the scene's Questions tab, under chance. Ask: why must secret be a scene variable, not a local in the listener?

## steps | Win, and playtest

1. When the guess is right: "Right! You took 3 guesses."
2. Then go to the end scene.
3. Swap and play each other's game twice.
4. Fix one thing your tester noted.

> The reply is "Right! You took " joined to guesses joined to " guesses.". The testers note anything wrong or unclear; owners fix one thing and say what they changed.

## check | What we did

- I can name the input and the output, and the listener for each.
- I can explain the if that chooses each reply, including the edges.
- I can explain why the local count always said 1, and how a scene variable fixes it.
- I can test every path, and change my game because of a tester's note.

> Support: give the Lesson 1 listeners ready-made, or use clicks, not keys (three doors). Stretch: three tries, or a best score.
