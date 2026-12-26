---
case: 2
title: Make it match the storyboard
ages: 7–9
---

# Make it match the storyboard

The storyboard is the plan. We write code to make each scene match it, test it, and fix what doesn't.

> Timing: 2 minutes. Use case 2 is three lessons of 45 to 60 minutes, in pairs, one device each.
> Before the first lesson: share the class film fox-and-rabbit-to-code.storystage with every pair. It has three scenes, two characters in each, a finished storyboard and script, and no code. Every pair codes the same storyboard, so the class can compare.
> Your model answer for every lesson is the finished film, fox-and-rabbit.storystage. Open it with Open a copy… in the Film menu on the board computer before you start. For Lesson 3, have the two bugged films ready too: fox-and-rabbit-bug-turn.storystage and fox-and-rabbit-bug-sound.storystage.
> Say: "Real film makers plan their film first. Today the plan is ready for you. Your job is to write the code that makes the film match the plan, test it, and fix what doesn't match."
> The story: a hungry fox wants the rabbit's carrot, but the rabbit is too quick for him, and in the end they share it.

## words | Words we will use

- algorithm: the steps, in order, written in plain words
- program: the steps as blocks the computer can follow
- predict: say what will happen before we try it
- bug: a mistake that makes the program do something we didn't plan
- loop: blocks that happen again and again
- do together: blocks that happen at the same time

> Timing: 5 minutes. Come back to this slide whenever a word comes up in the lesson.
> Say: "These are the words computer programmers use. Let's read them together."
> Ask: "What is the difference between an algorithm and a program?"
> Answer: they are the same steps. An algorithm is written in plain words, for people. A program is written as blocks, for the computer to follow.
> Ask: "If the fox and the rabbit both move at the same time, is that a loop or do together?"
> Answer: do together. A loop is when the same blocks happen again and again.

## lesson | Lesson 1: from frame to steps

- turn a picture into steps, in order
- predict what our program will do, then test it

> Timing: 45 to 60 minutes, with scene 1 of the class film. You model on the board, then pairs code scene 1 themselves.
> Say: "Today we will look at a picture from the storyboard, work out the steps to make it happen, then build them as blocks."
> Check every pair has fox-and-rabbit-to-code.storystage open: three scenes, two characters each, with a finished storyboard and no code.

## picture | The first frame

picture: storyboard-frame.png

The fox comes to the bush and sees the rabbit.

> Timing: 5 minutes.
> Say: "Each frame is a picture of what the camera sees. Look at who is there, where they are, and which way they face."
> Do: open the class film's first scene (The meadow, morning) and look at its three frames together. Frame 1.1: the rabbit on the right beside the carrot, facing the camera, and the fox on the left, by the tree, facing right. A small bush is in front of him, nearer to us. Frame 1.2: the fox at the bush, facing right, towards the rabbit. Frame 1.3: the rabbit has turned round to face left, towards the fox.
> Ask: "In frame 1.2, which way is the fox facing? Who is he looking at?"
> Answer: he faces right, towards the rabbit. He has seen her carrot.

## ask | What has to happen, in order, to get from the start of the scene to this picture?

> Timing: 5 minutes.
> Say: "At the start of the scene the fox is by the tree. In this picture he is at the bush. What has to happen in between?"
> Collect ideas. Push for order and detail: which way does the fox face? How far does he walk?
> Answer: first, the fox walks to the bush. He walks towards us, so he ends up facing us. Then he turns to face the rabbit, so he is facing right. Then he says his line, "What a fine carrot, Rabbit." For frame 1.3, the rabbit then turns round to face the fox, and says "It's mine, Fox!"
> Answer (how far): as far as the bush. Walking "to the bush" is more precise than guessing a number of steps.
> Watch for: "the fox goes to the rabbit". Ask: "Where exactly does he stop? Which way is he facing when he gets there?"

## steps | Write the algorithm

1. Write the steps on paper, in plain words.
2. One step on each line.
3. Read them to your partner. Is anything missing?

The fox walks to the bush. The fox turns to face the rabbit…

> Timing: 5 minutes.
> Say: "Steps in plain words, in order, are called an algorithm. Write one step on each line, so nothing gets squashed together."
> Answer (the algorithm for scene 1): 1. The fox walks to the bush. 2. The fox turns to face the rabbit. 3. The fox says "What a fine carrot, Rabbit." 4. The rabbit turns to face the fox. 5. The rabbit says "It's mine, Fox!"
> Watch for: missing turns. Pairs often write "the fox speaks" and forget that he must turn first. Ask: "Which way is he facing when he speaks?"
> Support: the teacher writes the plain-words steps for scene 1, and learners only build the blocks.

## blocks | From steps to blocks

- move | fox walk to bush
- move | fox turn to face rabbit
- speech | fox speak line "What a fine carrot, Rabbit."
- move | rabbit turn to face fox
- speech | rabbit speak line "It's mine, Fox!"

> Timing: 10 minutes. Model the first two blocks on the board, then pairs build all five in their own copy.
> In the editor every block starts with "this": "this fox walk to bush".
> Say: "Each line of our algorithm becomes one block. The blocks happen in order, from the top."
> Do: hold up the algorithm and match each line to a block as you drag it in. Don't press Rehearse yet: the class predicts first, on the next slide.
> Use speak line for words in the script, and choose the line from the script. The check then matches each spoken line to the script.
> Support: use the Tiles editor if dragging is hard; both editors work by keyboard.

## ask | Predict: what will the fox do? Then press Rehearse.

> Timing: 10 minutes, with pairs predicting and rehearsing their own.
> Say: "Before you press Rehearse, tell your partner exactly what will happen, in order."
> Pairs say their prediction out loud before rehearsing, then compare.
> Answer: the fox walks towards us to the bush and stops behind it, then turns to face the rabbit, then says "What a fine carrot, Rabbit." Then the rabbit turns round to face the fox, and says "It's mine, Fox!" Each block waits for the one before it to finish.
> Ask: "What if the rabbit's speak line were above her turn?"
> Answer: she would say "It's mine, Fox!" while still facing the camera, and turn round afterwards. The order of the blocks is the order things happen.
> Watch for: pairs who rehearse first and "predict" afterwards. The prediction only counts if it comes first.

## steps | Check against the storyboard

1. Unfold Automatic check, and press Check this scene.
2. Read its report together.
3. Fix what it finds.

picture: check-scene.png

"Fox faces left; your sketch has it facing right."

> Timing: 10 minutes.
> Do: on the Production stage, in Automatic check, press Unfold, then Check this scene. It checks every frame in the scene. Choose a frame at the top to see what it found there.
> The check is the test: it compares the stage with each frame. It looks at who is there, where they are and which way they face, and checks each spoken line against the script.
> Say: "The storyboard is the plan. The check tells us, frame by frame, where our film doesn't match the plan."
> The check's own words are a little different from the slide: "Fox faces left; your sketch has it facing right".
> Answers (what the check might say in scene 1, and the fix):
> "Fox faces the camera; your sketch has it facing right": the fox's turn is missing, so he is still facing the way he walked. Add "fox turn to face rabbit" before his speak line.
> "Fox faces left; your sketch has it facing right": the block turns the fox to something other than the rabbit. Make it "fox turn to face rabbit".
> "Rabbit faces the camera; your sketch has it facing left": the rabbit's turn is missing from frame 1.3. Add "rabbit turn to face fox" before her speak line.
> "Fox walks off camera during this frame": the fox moved too far, for example move forward with a big number. Use "fox walk to bush" instead.
> "Rabbit's words aren't the same as line 1.2 in the script": the words were typed by hand. In the speak line block, choose the line from the script.
> With all five blocks right, the check finds nothing to fix in scene 1.
> Watch for: pairs who change the storyboard to match a mistake in the code. Here the storyboard is the plan, so the code changes.

## lesson | Lesson 2: loops and together

- repeat blocks with a loop
- make two things happen at the same time
- choose where a sound goes

> Timing: 45 to 60 minutes. Scene 2 of the class film (The meadow, midday).
> Say: "Last time we made the fox and the rabbit meet. Today the rabbit runs away. We will make her hop, again and again, and make two things happen at once."
> Recap: ask a pair to read their scene 1 blocks aloud, and say what each one does.
> Do: show scene 2's frames. Frame 2.1: the rabbit hops away towards the bridge, three hops, with the fox behind her. Frame 2.2: they both run to the bridge, and the rabbit gets there first.

## blocks | Three hops, the long way

- yours | rabbit hop
- yours | rabbit hop
- yours | rabbit hop

The rabbit hops three times to get away.

> Timing: 10 minutes.
> Say: "The rabbit hops three times. Let's do it the long way first: one block for each hop."
> In the class film, hop is the rabbit's own block: a jump up and forward, then down, made from move blocks. It is already in the to-code film, so pairs can use it straight away.
> Do: show scene 2's first blocks: rabbit speak line "Catch me if you can!", then rabbit turn to face the bridge. Then pairs add three rabbit hop blocks under them.
> Ask: "How do we know it should be three hops?"
> Answer: the storyboard says so. Frame 2.1's caption is "The rabbit hops away, three hops."
> Watch for: pairs who open hop and change it. They only need to use it here.

## blocks | Three hops with a loop

- loop | count up to 3
  - yours | rabbit hop

> Timing: 5 minutes.
> Say: "The count block repeats whatever is inside it. Count up to 3 means: do this three times."
> Do: take out two of the three hops, drag in count up to 3, and put the last hop inside it. Rehearse both versions.
> Ask: "Do the two programs do anything different?"
> Answer: no. Both make the rabbit hop three times. The loop is just shorter to write.

## ask | Which is easier to change to five hops?

> Timing: 5 minutes.
> Say: "The director wants five hops, not three. Which program would you rather change?"
> Answer: the loop. You change one number, the 3 in count up to 3, to 5. In the long way you have to drag in two more hop blocks, and you might miss one.
> Ask: "What else in a film would a loop help with?"
> Answer: anything that happens again and again: a wolf huffing three times, knocking on a door three times, a bird flapping its wings, a clock ticking.

## blocks | Do in order, or do together?

- control | do together
  - move | fox run to bridge
  - move | rabbit run to bridge

Both set off at the same time. Who gets there first?

> Timing: 10 minutes.
> Do: show do in order first: put the two run to blocks inside a do in order. Ask the class to predict, then rehearse. Then swap do in order for do together. Predict first, then rehearse.
> Ask: "With do in order, who gets to the bridge first? With do together?"
> Answer: with do in order, the fox gets there first: he runs to the bridge, and only when he has arrived does the rabbit set off. With do together, both set off at the same time, and the rabbit gets there first: her hops have already put her ahead, and she is quicker.
> Watch for: pairs who think do together means finishing together. It means starting together. Each animal runs at its own speed, and the next block waits until both have finished.
> Ask: "Which one matches frame 2.2?"
> Answer: do together. The caption says "They both run to the bridge. The rabbit gets there first."
> The class film's scene 2, in order: rabbit speak line "Catch me if you can!"; rabbit turn to face the bridge; count up to 3, with inside it: rabbit hop, then play a soft thump; fox speak line "Wait for me!"; do together, with inside it: fox run to bridge and rabbit run to bridge.

## steps | The same program as text

1. Turn on Show as text.
2. Find the lines that are the loop.
3. Find the do together.

picture: blocks.png

> Timing: 10 minutes.
> The text view shows the same program as text, the first step towards text programming. Learners can read it, but can't type in it. Each line lights up as it runs.
> Say: "Programmers often write code as text. Here is our program written that way. Can you find the blocks you made?"
> Ask: "Which lines are the loop? Which lines are the do together?"
> Answer: the loop starts with a line like "for _ in range(3):", and the hop is on the indented line under it. The do together starts with "do_together:", and the two runs to the bridge are the indented lines under it.
> Answer (why it is indented): the lines pushed in to the right are the ones inside the loop or the do together, just as the blocks sit inside them.
> Watch for: learners trying to type in the text. Explain it only shows the blocks: changes are made in Blocks or Tiles.

## ask | The rabbit lands with a thump. Where does the play block go: before the hop, after it, or inside the loop?

> Timing: 10 minutes.
> Say: "We want a thump each time the rabbit lands. Talk to your partner. Where does the play block go?"
> Predict, rehearse and listen. Try each place, and listen each time.
> Answer: inside the loop, after the hop. The code is: count up to 3, with inside it: rabbit hop, then play a soft thump. She lands three times, so there are three thumps.
> Answer (the other places): before the hop, inside the loop, she thumps as she takes off, not as she lands. After the loop, outside it, there is only one thump, at the very end.
> Watch for: pairs who only watch. Sounds have to be listened for. Ask them to close their eyes and count the thumps.

## lesson | Lesson 3: bug hunt

- find a bug by testing
- fix it, and say what was wrong

> Timing: 45 to 60 minutes.
> Give pairs a bugged film: fox-and-rabbit-bug-turn.storystage (the check finds it) or fox-and-rabbit-bug-sound.storystage (learners must listen). Each is the finished film with one change. Nothing in the film says where the bug is.
> Say: "A bug is a mistake that makes the program do something we didn't plan. Today you are bug hunters. Your film has one bug hiding in it."
> Give half the pairs each film, so the class can compare at the end.

## steps | Hunt the bug

1. Predict what the scene should do.
2. Rehearse it. Watch and listen.
3. Run the check.
4. Find the bug and fix it.
5. Say in one sentence what was wrong.

> Timing: 25 minutes.
> Say: "Use the storyboard as your plan. If the film doesn't match the plan, that's a clue."
> A sound in the wrong place is heard, not seen: the check doesn't find it, so learners must listen.
> Answer (bug-turn): the bug is in scene 1. The block says "fox turn to face tree" instead of "fox turn to face rabbit", so the fox speaks his line facing away from her. Learners see it when they rehearse, and the check finds it in frame 1.2: "Fox faces left; your sketch has it facing right". That is the only thing it finds.
> Answer (bug-turn fix): change the block to "fox turn to face rabbit". Run the check again: frame 1.2 now matches. In one sentence: "The fox turned to face the tree, not the rabbit, so he spoke with his back to her."
> Answer (bug-sound): the bug is in scene 2. Inside count up to 3, the play block is above the hop, so the thump plays as the rabbit takes off, not when she lands. Learners hear a thump, then see a hop, three times. The check finds nothing.
> Answer (bug-sound fix): drag play a soft thump below rabbit hop, still inside the loop: count up to 3, with inside it: rabbit hop, then play a soft thump. In one sentence: "The thump came before the hop, so the rabbit thumped as she jumped, not when she landed."
> Watch for: pairs with bug-sound who run the check, see nothing to fix, and stop. Say: "A clean check means the pictures match. Does it sound right too?"
> If they're stuck: for bug-turn, ask them to watch where the fox looks when he speaks. For bug-sound, ask them to close their eyes and say "now!" when they hear the rabbit land.

## steps | Plant a bug, swap, and finish

1. Plant one bug in your own scene 3.
2. Swap with another pair. Find theirs.
3. Watch the whole film in the Screening room.

picture: screening-room.png

> Timing: 20 minutes: 10 to plant and swap, 10 in the Screening room.
> Say: "Now you be the trickster. Hide one bug in scene 3. Write down what you changed, so you can check the other pair's answer."
> Scene 3 (The bridge, afternoon) in the finished film: do together, with inside it: fox turn to face rabbit and rabbit turn to face fox; fox speak line "You're too quick for me, Rabbit."; rabbit speak line "Then let's share the carrot."; the carrot moves between them; do together, with inside it: both turn to face the camera.
> Answer (good bugs to plant, and how the other pair finds them): one of them turns to face the carrot instead of the other one; the check finds it in frame 3.1. One of them doesn't turn to the camera at the end; the check finds it in frame 3.2, for example "Fox faces right; your sketch has it facing the camera". The rabbit speaks before the turn; seen when rehearsing. Do in order instead of do together, so they turn one after the other; seen when rehearsing. The carrot doesn't move; seen when rehearsing.
> Do: finish in the Screening room. Watch the whole film beside the storyboard. Does every scene match the plan?
> Watch for: bugs that change many blocks at once. One bug, one change.

## check | What we did

- I can turn a frame into steps, in order.
- I can predict what my program will do, then test it.
- I can say why a loop or do together was the right choice.
- I can use the check's report to find a bug and fix it.

> Timing: 5 minutes. Read each statement; children show a thumbs up, sideways or down.
> What to look for: the learner explains what each block does and predicts the result before running it. The learner uses the check's report to find the mismatch, and fixes it without starting again. The learner can say why a loop or do together was the right choice.
> Ask: "Why was a loop the right choice for the hops?"
> Answer: the same hop happens three times, so one hop inside count up to 3 is shorter, and easy to change. Do together was right for the run to the bridge because both had to set off at the same moment.
> Stretch: use if (the fox says "Got you!" only if it is close to the rabbit), or an event (when the rabbit is clicked, it jumps).
> Answer (if): if fox distance to rabbit < 1, with inside it: fox say "Got you!". Distance to is on the fox's Questions tab, and < is under compare. Use say, not speak line, because "Got you!" isn't in the script. Put it after the hops, and the fox says nothing, because the rabbit is too far away. Move the fox close to her and he says it.
> Answer (event): click events are only for interactive films, and this one is linear. So first, on the Production stage, open New and press Make this film interactive. The film keeps its 3-part arc. The menu stays open, with the click events now in it: choose when an object is clicked, then choose the rabbit. Inside the listener: rabbit hop. Rehearse, then click the rabbit: she hops each time.
