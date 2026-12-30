# What we left out of Alice, and what real worlds need

- **Asked for by:** the owner, 27 Dec 2026: "review what parts of the Alice API we retired and imports are teaching us we need to make part of the StoryStage API, particularly for the interactive pathway"
- **Written by:** S6, 27 Dec 2026. S1 reviews it, as the crosswalk is S1's (`docs/spec/10-crosswalk.md`)
- **Status:** agreed. On 27 Dec 2026 the owner answered "Agree to all eight" (section 6), through S1. Nothing here is built, and no games code starts before the first update is out

| Choice | Agreed | When |
| --- | --- | --- |
| A. A question with a choice from a list | Yes | The bigger release, with the games work |
| B. Show a score on the screen | Yes | The same |
| C. "Is the same word as" | Yes | The same |
| D. Chance anywhere | Yes | The same |
| E. On-screen buttons for a scene's keys | Yes | The same |
| F. Any colour for the sky and lights | Yes | After A to E |
| G. Joints that move | A short trial by S3 first | After the first update |
| H. A list the scene keeps | Not yet; since 30 Dec 2026, the bigger release (0108) | – |

A to E are worked out in spec 22. The owner also said yes to turning the joints of Alice's 189 characters the right way (section 5, fault 6), with older films adjusted as they open.

## 1. In short

1. **The list of what we retired is sound.** Nothing on it is missed by any of the 54 worlds, except the size of a ball in one of them. Dragging, which is on that list, is already coming back.
2. **What worlds lose is something else:** blocks we kept but don't run yet, limits we added ourselves, and faults in the import.
3. **For interactive stories, five things matter:** questions, a score the viewer can see, comparing typed words fairly, chance, and playing without a keyboard. Spec 22 plans the first and last. This paper adds the other three, and some detail to those two.
4. **A block can come back to the editors before the Prompter can use it.** For interactive stories, the Prompter needs new kinds of plan step first (section 7).
5. **Six faults make imported worlds look or play worse than they should.** They need no new blocks. The worst: a world on Alice's ordinary grass opens with no ground at all (section 5).

## 2. What was counted

- **20 worlds that people made and put online.** 10 came in as interactive and 10 as linear.
- **Alice's own 34 starter worlds.** All are linear, and the scene starting is their only event, so they say nothing about interactive stories.
- **How:** S6 read each world with the import on main (4b55b9ae) and counted every block, value and event, and every gap in the report. Four worlds were also opened in the studio, in Edge, beside Alice's own picture of them. One showed the missing ground below. None was played, so they show how a world looks before the film starts. The wrong sizes come from reading the code and the worlds' numbers.

**Treat the numbers as hints.** Several of the 20 are by the same people, and two are nearly the same world. Three worlds out of 20 means "it happens", not "15% of learners".

## 3. What we left out, and whether it was missed

This is the list in spec 02, section 8 (`dropped.ts`), with the choices of decision 0051.

| Left out | Why | Worlds that use it, of 20 | Of 34 | Now |
| --- | --- | --- | --- | --- |
| Dragging things while a film plays | Pointer only, and clashed with the scene view | 0 | 0 | **Coming back** with a keyboard way (7.19, spec 23) |
| "Goes behind" and "comes out from behind" | Needs new wording; costs almost nothing to run | 0 | 0 | Leave out until after the pilot, as decided on 23 Dec |
| "Whenever this moves" | Fires on every frame, which is hard to reason about | 0 | 0 | Leave out. "Touches", "gets within" and timers cover games too |
| Is it this key, a digit or a letter? | A key event gives the key itself | 5, 24 times | 0 | Nothing lost: "is equal to W" does it, and the import does that |
| A shape's radius | Shapes are props, with a width, height and depth | 1, 4 times | 0 | Leave out. The import should turn it into a size (section 5) |
| A timer that fires "as often as possible" | Can't share time fairly | 1 | 0 | Leave out. The import uses 0.1 seconds |
| Virtual reality | Not in this release | 0 | 0 | Leave out |
| Editing 3D text letter by letter | Left over from Java | 0 | 0 | Leave out |
| How near and far the camera draws, and its sideways angle | The stage sets them | 0 | 0 | Leave out |
| Function keys and number pads | Many school keyboards and tablets lack them | 0 | 0 | Leave out |
| Showing a joint's pivot, a marker's colour, a "vantage point" | Aids for Alice's own editor | None in anyone's own code | 0 | Leave out |

## 4. What worlds needed and didn't get

These aren't on the list above. They're limits of ours, found by importing.

| What | Worlds, of 20 | Interactive ones, of 10 | Times | What happens today |
| --- | --- | --- | --- | --- |
| A colour that isn't one of our names, mostly the sky's | 20 (and all 34 starters) | 10 | 29 | The nearest name. **26 of the 29 are a sky or light the stage already has,** from Alice's own starting scenes, so the import can keep them exactly (section 5) |
| A loop through a list the scene keeps | 7 | 1 | 21 | A note, with the blocks inside switched off |
| A joint that moves, not only turns | 5 | 4 | 13 | A note |
| Going to a marker, or facing it | 4 | 3 | 14 | Loses its marker. **Finished** in storystage/storystage2#1407, for the first update |
| Asking the viewer a question | 2 | 2 | 13 | The film stops there (decision 0100) |
| Capital letters not mattering in an answer | 2 | 2 | 4 | "Yes" isn't "yes" |
| Chance in an object's own method | 2 | 1 | 5 | Only the scene can pick a random number |
| A random number that isn't whole | 1 | 0 | 3 | Whole numbers only |
| A variable the scene or an object keeps | 2 | 2 | 3 | Left out, though a scene in StoryStage can have one |
| Alice's room | 2 | 1 | 2 | Left out, though Backstage has a room |

- **Lists:** every one is a fixed list of objects or joints. No world changes a list as it plays.
- **Joints that move** go 10 to 25 cm: shoulders, hips and a mouth, to shrug, sway and talk. Decision 0051 chose "turn only" when no starter used it, so this is new evidence.
- **Questions:** decision 0100 says that no Alice file needs them, from S1's search of 121 worlds. These two worlds do: both are quizzes.
- **How the 10 interactive worlds are played:** six by keyboard, two by clicking and two by answering questions. **So six can't be played on a tablet without a keyboard.**

## 5. Faults that spoil imported worlds

None needs a new block. S1 has agreed that S6 puts 1, 2, 4 and 5 right in one small pull request for the first update, if it's ready in time. 3 is for the bigger release. 6 is in the stage, and S3 leads it.

1. **No ground, in 12 of the 20.** `ALICE_GROUNDS` has 10 of Alice's 30 grounds, and ordinary grass isn't one of them, though the stage now has a match for all 30. The scene gets no ground, so things float in the sky, and the report wrongly says it has "the usual ground". S4 owns the table.
2. **The wrong sizes, in 4 of the 20.** Worlds made in Alice 3.4 and 3.5 set sizes with `setScale`. The import leaves a note instead, so 100 objects are at their model's own size. Some should be seven times bigger. A ball's radius (1 world) is lost the same way.
3. **Lists, variables and the room.** StoryStage can already loop through objects named in the loop, keep a number for a scene, and stand a scene in a room. The import doesn't use any of them yet.
4. **The report is wrong about these.** For a size it says that "it's a block at the start of the scene instead", when it's a note that does nothing.
5. **The wrong sky.** The import sets a scene's sky with a block at the start of its script, in the nearest colour we have a name for. So until the film plays, the stage shows our default sky, a violet blue, and then a colour that isn't quite Alice's. The stage already has the skies, lights and fog of Alice's own starting scenes. Where a world uses one, the import can put it in the scene's set-up instead: the exact colour, from the start.
6. **Joints turn the wrong way, in 6 of the 20** (44 blocks). On every Alice character, turning a joint forward bends it backward, and rolling it right rolls it left. Turning left and right is correct. S6 compared 7,827 joints on all 189 characters with Alice's own code: all of them are wrong today, and all would match with the half-turn S3 has planned (storystage/storystage2#1441). That fix was approved for 95 other people. On 27 Dec 2026 the owner said yes to Alice's characters too.

## 6. What to bring back, change or leave out

Sizes: **S** is a small change to something that's there, **M** is a new part, **L** is a design and several weeks' work, and – is nothing. Each session confirms its own size before it's planned. **The Prompter's column is only for teaching it the new words.** Using them in an interactive story also needs the work in section 7, and B and H need nothing until then. S7 has confirmed this column.

| | Change | Blocks | Tiles | Prompter | Playing | Stage | Format |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | Questions, with a choice from a list | M | M | S | M | – | S |
| B | Show a score on the screen | S | S | S, later | M | – | S |
| C | "Is the same word as", whatever the capitals | S | S | S | S | – | S |
| D | Chance anywhere | S | S | S | S | – | S |
| E | On-screen buttons for the keys a scene uses | S | S | One line | M | – | – |
| F | Any colour for the sky and lights | M | M | S | S | S | S |
| G | Joints that move | S | S | S | S | M | – |
| H | A list the scene keeps | M | M | S, later | S | – | S |

**A to E are for interactive stories, and are designed together with spec 22** (section 7). F to H are for every film.

### The choices, all agreed

1. **A. A choice from a list, beside the four questions?** Alice has yes or no, words, a number and a whole number. Trails already plan a multiple-choice question (25.7).
   - **Recommended: yes, one question box for all of them.** A choice can be answered by a tap, and it can be saved with a player's progress, which typed words never are (0099).
2. **B. Show a score on the screen?** Spec 22 lets a score last, but not be seen. One of the 20 worlds keeps its score in 3D letters standing in the scene, which the camera can lose.
   - **Recommended: yes.** The maker ticks "show on the screen" for a variable, and it sits in a corner with its name, read out by a screen reader when it changes. It's never in a linear film.
3. **C. Forgive capitals in typed answers?**
   - **Recommended: yes,** as a test of its own, "is the same word as", which also ignores spaces at either end. "Is equal to" stays exact, so no film changes.
4. **D. Let any object use chance?**
   - **Recommended: yes.** Random numbers move into the maths menu, where they belong to nobody: a whole number, any number, and "one of" a list of things. Today's scene block keeps working in films that have it.
5. **E. Turn a scene's keys into buttons on a tablet?** Key events already say which keys they answer to.
   - **Recommended: yes, for the few keys a scene names.** S5 settles how many fit. An interactive film made with keys, an Alice world included, could then be played on a tablet with no change to its code. An event for "any key" names none, so it gives no buttons.
6. **F. Any colour for the sky and lights?** An object's paint can be any colour already.
   - **Recommended: yes, but after the interactive work.** Every one of the 54 worlds has a colour we don't name, but most are skies and lights the stage already has, and the import can keep those exactly (section 5). This is for the rest, and for makers who want a sky of their own.
7. **G. Let joints move?**
   - **Recommended: a short trial by S3 first.** Moving a bone stretches a character's skin, and nobody has tried it on ours. If it looks wrong, a shrug and a talking mouth may do better as gestures.
8. **H. Let a scene keep a list?**
   - **Recommended: not yet.** Fixing the import (section 5) brings the seven worlds across without it.

**Leave out for good:** everything in section 3 marked "leave out". The owner has agreed, so spec 02 can say so.

## 7. How this fits games and rides (spec 22)

Each idea has one design, used everywhere:

| Idea | One design | What this paper adds to spec 22 |
| --- | --- | --- |
| **Something that's remembered** | A variable, which belongs to a method, a scene or the film. The same types, menus and words for all three | "Show on the screen" is a setting of a scene or film variable, not a block. So a quiz, a treasure hunt and a trail all show a score the same way |
| **A question** | One box, with five kinds of answer | The choice from a list is shared with trails, which spec 22 leaves open |
| **Checking an answer** | "Is the same word as" for words, "is equal to" for the rest | New. Without it, a typed quiz marks "Yes" wrong when the maker wrote "yes" |
| **Chance** | A value in the maths menu | New. It uses the run's own seed, as now, so a rehearsal repeats and an export is the same every time |
| **Control** | Key events stay. Control events are added beside them, as spec 22 says | A key event's own list of keys also draws its buttons, so there's one layout on the screen for both |

- **What the 20 worlds say about "up to two buttons":** four of the six keyboard worlds need no more than one set of directions and one other key. The other two, which are nearly the same world, use two sets of directions and one other key.
- **Releases:** A to D belong with film variables in the first of spec 22's two Story API releases, as they share its menus and its format version. E goes with controls in the second. F and G wait.
- **Exports and linear films:** nobody answers, presses or sees a score. A question gives its empty answer, as spec 22 says.

### The editors first, then the Prompter

These are two separate steps, and a choice in section 6 promises only the first. S7 checked the Prompter's code on 27 Dec (bf970fcf). It builds only from a plan the learner has agreed, and a step in that plan can't yet say:

- **"If", "while", "for each" or "each together".** The only control blocks a step can have are "do together" and "count".
- **What an event gives,** such as the object that was clicked. "Whichever one is clicked says ouch" is refused, so the Prompter writes one event for each object.
- **A question's answer, a scene's variable, or a comparison.**

So a learner could build a quiz in Blocks or Tiles, but couldn't ask the Prompter for one. S7 would write the design in spec 04 first, for the bigger release, in this order:

1. **A decision step:** "if", with a true or false question. It's useful at once with questions we have, such as "is the penguin facing the tree". A yes or no question to the viewer fits straight in.
2. **Comparisons and variables,** which scores and all the other answers need.
3. **What an event gives.**

**To make each new block cheap for the Prompter,** the catalogue should say these things itself, so no package keeps its own list:

1. Whether an event waits for the viewer, whether it takes no blocks, whether it works both ways round, and which classes it can't be about.
2. For each question block, whether it's true or false or gives a value, and its words as a question: "if the penguin is facing the tree".
3. A name and a type for each value an event gives.
4. Which settings are words the viewer sees or hears. The Prompter may only use the script's words or the learner's own for those (spec 04, section 6.5). **A question's wording and its choices must follow that rule too,** or the Prompter could write a child's quiz for them.

Where it reads as well, a new setting on an event we have is better than a new event. The number of blocks isn't a reason to leave one out: each costs the Prompter about a line.

## 8. To settle with others

- **S2:** where a value of chance runs when no object owns it; and how a change to a shown score reaches the page.
- **S3:** whether the sky and light commands take any colour today; the trial in G.
- **S4:** the grounds table; the format steps for A to D as one version.
- **S5:** where the score and the key buttons sit, with captions and the strip of spec 23 on a small screen.
- **S7:** the new plan steps (section 7), and how the Prompter chooses between a typed question and a choice.
- **D:** the words for all of it, and the warning not to ask about the player.
- **S1:** the crosswalk's rows for A to D, once chosen.
