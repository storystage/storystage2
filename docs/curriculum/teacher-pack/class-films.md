# Class films: what each one holds

The ready-made films for the teacher pack (16.9, decision 0077). D specifies each film here; S4 builds them with the starter builder (`tools/starters`), and D checks each one in the app. They are made **before** the use cases are reviewed with teachers (16.6), at the owner's request (5 Dec 2026), and change when the use cases change: edit this page first, then rebuild.

- **What a class film is:** a `.storystage` file a teacher opens with **Open a copy…** (in the Film menu) and shares with the class. Class films are **not** story starters: they don't appear in New film.
- **Where they go:** `docs/curriculum/teacher-pack/class-films/`, one `.storystage` file each, made by `pnpm starters:build`, which builds the story starters and the class films. The website's teacher-pack page links to each: they are uploaded to the site's media library under the same file names, so after a rebuild, upload the changed films again under the same names (delete the old ones first, or WordPress adds "-1"), then check the site's copies against `main`.
- **Words:** every caption, line and reply below is final wording. Keep the curly apostrophes the builder adds (`typeset`).
- **Staging:** as the starters (`tools/starters/README.md`): turn 180 to face the camera, the cast at a size a 6-year-old can read on a projector. A film has camera blocks only where its code below says so (the pigs' scene 1, the Gate); elsewhere it is seen from the scene's own camera, as a learner's film would be.
- **Secs** are each frame's planned length, measured with the voices speaking: Check against the storyboard flags a frame that runs over 1.5 × its planned length + 1 second. A scene's last frame runs to the scene's end, and a game scene's last frame runs on while it waits for a key. A scene that waits for the viewer keeps a longer plan, because an exported film stops it at its plan if that comes sooner than 5 seconds after its last action.
- **Animals walk** (owner, 26 Dec 2026). Where a character goes somewhere, the finished films use the animals' own blocks: **walk to**, **run to**, **enter from** and **exit to** (Story API 0.19.0), so their legs move. **move forward**, **move to** and **move toward** slide a character, so they stay only for things with no legs (the carrot), for the wolf's lean as he huffs, and inside the rabbit's `hop`. A walk goes at the animal's own pace: an animal's walking blocks have no **how long**, so the distance decides the time. An animal stops on the side of a thing that it comes from. Check that no feet slide, that nobody walks through anything, and that each animal stops where its frame's sketch has it. If a place on the stage has to change, change it in the `-to-code` film too, so that both have the same stage and storyboard.
- **Models:** Backstage ids from the 5 Dec build. Where a model doesn't suit (its rig, its size, a weapon in its hand), S4 picks another from the same section and says which. **No weapons in these films** (decision of 21 Nov). That still holds, though Backstage has six from Alice 3, and a knight who wears a sword (0102).

| File | Use case | What it's for |
|---|---|---|
| `three-little-pigs-to-code.storystage` | 1 | The class production on the board: storyboard, script and stage, no code. The teacher models Lesson 3 in it |
| `three-little-pigs.storystage` | 1 | The same film finished: the teacher's model answer, and the film to screen in Lesson 4 |
| `fox-and-rabbit-to-code.storystage` | 2 | The storyboard every pair codes: three scenes, two characters each, no code |
| `fox-and-rabbit.storystage` | 2 | The same film coded: the teacher's answer |
| `fox-and-rabbit-bug-turn.storystage` | 2 | Lesson 3's bug hunt: a bug the check finds |
| `fox-and-rabbit-bug-sound.storystage` | 2 | Lesson 3's bug hunt: a bug learners must hear |
| `answer-back-demo.storystage` | 9 | Lesson 1's demonstration: click a character and it replies |
| `the-gate-local-count.storystage` | 9 | Lesson 3's bug: the count as a local, so it always says 1 |
| `the-gate.storystage` | 9 | The finished game: the teacher's answer |

The three films for use case 9 are **interactive**: they wait for a click or a key. The rest are **linear**: they play straight through.

## What the builder needs (S4)

- **A film with no code.** The `-to-code` films keep their frames and script but have no blocks, so their frames link to none. The builder's test that every frame links to a block applies to the finished films only.
- **speak line.** Use cases 1 and 2 teach the **speak line** block (`Model.speakLine`), so the check can match each spoken line to the script ("Pip says line 3.2 as written"). The finished films speak their script lines with it. **say** is only for words that aren't in the script: the wolf's "Huff!", the gatekeeper's replies.
- **play.** A sound from the shelf (`Thing.playAudio`), by Backstage id.
- **Music**, where marked: a cue in the scene's Sound view, faded out at the end. Leave it out if the builder can't add cues yet, and say so.
- **A curriculum arc.** Use case 1's films use the Traditional tale arc (`{ curriculum: 'tale' }`, with the parts `onceUponATime`, `problem`, `tries`, `itWorks` and `happyEnding`, as in `docs/curriculum/arc-templates.md`). The studio offers it in the Arc menu from #1072; the production format already allowed it, so the builder needed no change. Use cases 2 and 9 are 3-part.

- **Listeners, an if inside a listener, a local variable inside a listener, scene variables, random whole number, joined to, go to scene:** use case 9's films. The builder has `when`, `set`, `variable`, `join`, `equal` and listeners; a local variable (`declare` in a listener's body), `less`, `random whole number` and the listener's own value (`number`) may be new.

## Use case 1: The Three Little Pigs

**Title:** The Three Little Pigs. **Ages:** 6–8. **Logline:** Three little pigs each build a house, but a hungry wolf blows them down, until one house is made of bricks. **Synopsis:** Mum sends her three little pigs off to build their own houses. Pip builds with straw, Pod with sticks and Peg with bricks. A hungry wolf huffs and puffs and blows down the straw house, then the stick house. But he can't blow down the brick house, and the pigs live there happily together.

**Cast:** Mum, Pip, Pod and Peg (`poly-google/Quadruped/pig`; Mum larger, the three little pigs smaller and each a little apart in size), the wolf (`sketchfab/Quadruped/wolf`). **Set:** the straw house (`sketchfab-history/Prop/roundhouse-simple`, a thatched roundhouse, scaled down), the stick house (`polypizza/Prop/barn`), the brick house (`polypizza/Prop/house`), trees (`polypizza/Prop/tree`, `polypizza/Prop/fir-tree`). **Ground:** grass, or the forest floor in the wood. **Sounds:** the wolf's huff (`kenney/Effect/a-force-field-1`, under a second: the shelf has no short whoosh), the house falling (`kenney/Effect/a-wooden-thud-1`), the wolf at the end (`freesound/Effect/wolf-howling`). **Music** (finished film only): the first scene `musopen/Music/grieg-peer-gynt-morning-mood`, the last `musopen/Music/haydn-string-quartet-the-lark-iv`: Grieg to 30 seconds and Haydn to 20, each fading out over 3 seconds. The skies match the headings: scene 3 has the sunset sky, with its warm, low light; scenes 4 and 5 have the night sky over grass, a dark blue sky and blue moonlight, with the houses, the pigs and the wolf still easy to see.

### Scene 1: The farm, morning (Once upon a time)

| Frame | Caption | Shot | Secs | Who, and which way they face |
|---|---|---|---|---|
| 1.1 | Mum and her three little pigs. | wide | 3 | Mum on the left facing right; Pip, Pod and Peg in a row on the right, facing her, Peg half turned towards her (so her turn shows) |
| 1.2 | It's time to build their own houses. | two-shot | 7 | Mum facing right; Pip facing her |
| 1.3 | Off they go! | wide | 7 | Mum on the left facing right; the three little pigs going away to the right |

Script: Mum: "You are big now. Go and build a house each." Peg: "We will, Mum!"

Code (finished): the camera's shot for each frame; Mum speaks her line (1.2); Peg turns to face Mum and speaks hers; the three little pigs **exit to** the right, together (1.3).

### Scene 2: The wood, afternoon (A problem)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 2.1 | A hungry wolf lives in the wood. | wide | 6 | The wolf among the trees, facing right |
| 2.2 | He smells little pigs. | medium | 4 | The wolf, facing the camera |

Script: Wolf: "I'm hungry. I can smell little pigs!"

Code (finished): the wolf **enters from** the left, in front of the trees so none hides him; turns to face the camera; speaks his line.

### Scene 3: The straw house, evening (Three tries)

This is Lesson 3's modelling scene.

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 3.1 | Pip has built a house of straw. | wide | 3 | Pip in front of the straw house, facing the camera; a bush at the left edge; the wolf at the right edge |
| 3.2 | The wolf knocks. | medium | 12 | Pip facing right, towards the wolf, drawn at three-quarters; the wolf facing left |
| 3.3 | He huffs and puffs three times. | wide | 14 | The wolf, the straw house |
| 3.4 | The straw house falls down! | wide | 3 | The straw house on its side; Pip running to the left |

Script: Wolf: "Little pig, little pig, let me come in!" Pip: "Not by the hair on my chinny chin chin!" Wolf: "Then I'll huff, and I'll puff, and I'll blow your house in!"

Code (finished), as Lesson 3 models it: the wolf **enters from** the right; Wolf speaks line 1; **Pip walks to the straw house, turns to face the wolf, and speaks its line**; Wolf speaks line 3; **count up to 3**: the wolf says "Huff!", **play** the huff, the wolf moves back a little and forward again; the straw house rolls over, away from Pip, and the thud plays (do together); Pip runs to the left. He's still in the picture as the scene ends, as frame 3.4 shows, so he **runs to** the bush at the left edge.

Pip starts a few steps from the house, so that his walk to it can be seen. If his **turn to face** the wolf is missing, the check says "Frame 3.2: Pip faces away; your sketch has it facing sideways" ("Pig", in the class's own film): that's why frame 3.2 is drawn at three-quarters, as the check doesn't count facing away as wrong against a sketch drawn side on.

### Scene 4: The stick house, night (Three tries)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 4.1 | Pip runs to Pod's house of sticks. | wide | 10 | Pip and Pod in front of the stick house, facing right; the wolf arriving from the right |
| 4.2 | The wolf huffs and puffs again. | wide | 9 | The wolf, the stick house |
| 4.3 | The stick house falls down too! | wide | 5 | The stick house on its side; Pip and Pod running to the left |

Script: Wolf: "Little pigs, little pigs, let me come in!" Pod: "Not by the hair on our chinny chin chins!"

Code (finished): the wolf **enters from** the right; the two lines; the same **count up to 3** loop; the stick house rolls over; the two pigs run to the left together (do together): Pip **runs to** the bush, as in scene 3, and Pod **runs to** the tree, so they don't stop on the same spot.

### Scene 5: The brick house, night (It works!)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 5.1 | All three pigs are safe in Peg's house of bricks. | wide | 5 | Pip, Pod and Peg in front of the brick house, facing right; the wolf on the right, facing left |
| 5.2 | The wolf huffs and puffs, but the house stands. | wide | 10 | The wolf, the brick house |
| 5.3 | The wolf gives up and runs away. | wide | 10 | The wolf at the right edge, facing right |

Script: Wolf: "I'll huff, and I'll puff, and I'll blow your house in!" Wolf: "I give up!" Peg: "Bricks are strong!"

Code (finished): the wolf's lines; the same **count up to 3** loop, and the house doesn't move; the wolf speaks "I give up!"; he **runs to** the fir tree at the right edge as the howl plays (do together), and is still in the picture as Peg speaks her line.

### Scene 6: The brick house, morning (Happily ever after)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 6.1 | The three little pigs live happily ever after. | wide | 6 | Pip, Pod and Peg in front of the brick house, facing the camera |

Script: Pip: "Thank you, Peg!" Pod: "Let's all live here together."

Code (finished): Pip and Pod turn to face Peg and speak their lines; all three turn to face the camera (do together).

**The `-to-code` film:** the same storyboard, script and stage, with no code. Scene 3 has its house (`straw`), trees and bush on the stage, but not its animals, so the studio offers **Set up this scene from your storyboard?** as Lesson 3 begins, and adds the pig (`pig`) and the wolf (`wolf`). The house stays because, placed from its sketch, it would be full size and 23 m away, over 20 seconds' walk for Pip.

## Use case 2: The Fox and the Rabbit

**Title:** The Fox and the Rabbit. **Ages:** 7–9. **Template:** 3-part. **Logline:** A hungry fox wants the rabbit's carrot, but the rabbit is too quick for him. **Synopsis:** A fox finds a rabbit with a fine carrot. The rabbit hops away. They both run to the bridge, but the rabbit gets there first. The fox admits the rabbit is too quick, and they share the carrot.

**Cast:** the fox (`vuena/Quadruped/fox`), the rabbit (`sketchfab/Quadruped/rabbit`). **Props and set:** the carrot (`poly-google/Prop/carrot`), a bush (`poly-google/Prop/bush`), trees (`polypizza/Prop/tree`), the bridge (`polypizza/Prop/footbridge`). **Ground:** grass. **Sound:** the rabbit landing (`kenney/Effect/a-soft-thump-a-fall-a-landing-1`).

Two characters in every scene, and each frame's facing is plain from its sketch: the check's report ("Fox faces left; your sketch has it facing right") is the lesson.

### Scene 1: The meadow, morning (beginning)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 1.1 | A rabbit has found a fine carrot. | wide | 3 | The rabbit on the right beside the carrot, facing the camera; the fox on the left, just right of the tree, facing right |
| 1.2 | The fox comes to the bush and sees it. | medium | 9 | The fox behind a low bush, facing right, towards the rabbit |
| 1.3 | The rabbit turns round. | medium | 3 | The rabbit facing left, towards the fox |

Script: Fox: "What a fine carrot, Rabbit." Rabbit: "It's mine, Fox!"

Code (finished): the fox **walks to** the bush (1.2), towards the camera, and stops behind it, facing us; turns to face the rabbit; speaks his line; the rabbit turns to face the fox (1.3); speaks her line.

### Scene 2: The meadow, midday (middle)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 2.1 | The rabbit hops away, three hops. | wide | 6 | The rabbit facing right, towards the bridge; the fox behind her, facing right |
| 2.2 | They both run to the bridge. The rabbit gets there first. | wide | 8 | The fox and the rabbit at the bridge, facing right |

Script: Rabbit: "Catch me if you can!" Fox: "Wait for me!"

Code (finished): the rabbit speaks her line; turns to face the bridge; **count up to 3**: `hop`, then **play** the landing thump, **after** the hop. `hop` is the rabbit's own procedure (a learner's block, in the `-to-code` film too, so learners can use it): up and forward, then down, with move blocks; then the fox speaks his line (2.2), and **do together**: the fox **runs to** the bridge, and the rabbit **runs to** the bridge, so they start at the same time; the rabbit is quicker and gets there first, and the fox comes up behind. The rabbit is nearer the camera, so neither goes through the other.

### Scene 3: The bridge, afternoon (end)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 3.1 | The fox and the rabbit face each other. | medium | 6 | The fox on the left facing right; the rabbit on the right facing left |
| 3.2 | They share the carrot. | wide | 3 | Both facing the camera, the carrot between them |

Script: Fox: "You're too quick for me, Rabbit." Rabbit: "Then let's share the carrot."

Code (finished): the two turn to face each other (do together); each speaks a line; the carrot moves between them; both turn to face the camera (do together).

### The bugged films (Lesson 3)

Each is the finished film with **one** change. Nothing in the film says where the bug is.

- **`-bug-turn`:** in scene 1, the fox turns to face the **tree** beside him instead of the rabbit. He speaks his line facing away from her. The check finds it, and nothing else: "Frame 1.2: Fox faces left; your sketch has it facing right."
- **`-bug-sound`:** in scene 2, the landing thump plays **before** the hop, inside the loop, so the rabbit thumps as she takes off. The check doesn't find it: learners must listen (use case 2, Lesson 3).

Spare bug ideas, for the teacher's own versions (in the use case): the fox's **turn to face** is missing, and the check says "Frame 1.2: Fox faces the camera; your sketch has it facing right."; the rabbit speaks "It's mine, Fox!" **before** she turns round; the rabbit hops four times, not three.

## Use case 9: The Gate

**Title:** The Gate. **Ages:** 9–11. **Template:** 3-part. **Logline:** A traveller must guess the gatekeeper's number to get into the castle. **Synopsis:** A traveller comes to a castle gate. The robot gatekeeper will only open it for someone who guesses its number from 1 to 9. The viewer guesses with the number keys, and the gatekeeper answers each guess, until the gate opens.

**Cast:** the gatekeeper (`osa/Biped/polybot`, a robot guard), the traveller (`makehuman/Biped/p06`, Niamh, a girl of 11; owner, 5 Dec: Seed-san's robot arm read like a gun side on). **Set:** the castle (`polypizza/Prop/castle`), the gate (`polypizza/Prop/wooden-fence`, across the path; it opens by turning a quarter turn about its end). **Sounds:** right (`kenney/Effect/a-right-answer`), wrong (`kenney/Effect/a-wrong-answer`).

### Scene 1: The castle gate, morning (beginning)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 1.1 | A traveller comes to the castle gate. | wide | 4 | The traveller on the left, facing right; the gatekeeper by the gate, facing the camera |
| 1.2 | The gatekeeper stops her. | medium | 6 | The gatekeeper facing left, towards the traveller |

Script: Gatekeeper: "Halt! Only someone who guesses my number may pass." Traveller: "I'll try!"

Code: the traveller walks to the gate; the gatekeeper turns to face her; each speaks a line.

### Scene 2: The castle gate (middle): the game

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 2.1 | The gatekeeper thinks of a number. Click the gatekeeper for the rules. | medium | 4 | The gatekeeper facing the camera |
| 2.2 | Press a number key to guess. The gatekeeper says "Higher!", "Lower!" or "Right!". | medium | 6 | The gatekeeper facing the camera |

Script: (no lines: every reply depends on the viewer, so it is **say**, not **speak line**). An action line: "The viewer guesses with the number keys."

Listeners (both films below):

- **when the gatekeeper is clicked:** the gatekeeper says "I'm thinking of a number from 1 to 9. Press a number key to guess."
- **when number key … is pressed** (every key from 1 to 9): as in each film below.

### Scene 3: Inside the castle (end)

| Frame | Caption | Shot | Secs | Who |
|---|---|---|---|---|
| 3.1 | The gate opens. | wide | 6 | The gate turned open; the traveller facing right |
| 3.2 | The traveller goes into the castle. | wide | 5 | The traveller near the castle, facing away |

Script: Gatekeeper: "Well guessed. You may pass." Traveller: "Thank you!"

Code: the gate turns open, a quarter turn; the gatekeeper speaks its line; the traveller speaks hers, then walks through the gate toward the castle.

### `answer-back-demo` (Lesson 1)

One scene only, **The castle gate**, with the gatekeeper and the traveller, no frames needed beyond one wide shot ("Click a character."). **when the gatekeeper is clicked:** it says "Who goes there?" **when the traveller is clicked:** she says "Only me, a traveller!" Nothing else: the teacher asks what the viewer did and what the scene did back.

### `the-gate-local-count` (Lesson 3's bug)

The whole film, coded as far as Lesson 2, with the count added wrongly. The secret is fixed at 7. In **when number key … is pressed**:

1. a **local** variable `guesses`, a whole number, starts as 0;
2. set `guesses` to `guesses + 1`;
3. the gatekeeper says `guesses`;
4. **if** `number = 7`: the gatekeeper says "Right!" and **play** the right sound; **else if** `number < 7`: says "Higher!" and **play** the wrong sound; **else** says "Lower!" and **play** the wrong sound.

The event's **when the key is held** is set to **once, when pressed**. It answers once for each press, however long the key is held. So the on-screen keys don't offer **Press again to stop**, as there's nothing to stop.

It always says 1. No **go to** the end scene yet: learners add it in Lesson 3, step 4.

### `the-gate` (finished)

Scene variables: `guesses`, a whole number starting as 0; `secret`, a whole number starting as 0. **When the scene starts:** set `secret` to **random whole number from 1 to 9**. In **when number key … is pressed**:

1. set `guesses` to `guesses + 1`;
2. **if** `number = secret`: **play** the right sound; the gatekeeper says "Right! You took " **joined to** `guesses` **joined to** " guesses."; **go to** the end scene;
3. **else if** `number < secret`: says "Higher!", **play** the wrong sound;
4. **else**: says "Lower!", **play** the wrong sound.

The event's **when the key is held** is set to **once, when pressed**. It answers once for each press, however long the key is held. So the on-screen keys don't offer **Press again to stop**, as there's nothing to stop.

## Checking each film (D)

Open each file in the app (the Windows app, then the browser build), and for each:

- the storyboard reads as the tables above, with every frame's sketches facing as written;
- **Check against the storyboard** is clean on every frame of a finished film, and finds the planted bug in `-bug-turn` (and only it);
- Rehearse plays each scene as the code says; the game scenes wait for the viewer and answer every key, 1 to 9;
- the `-to-code` films have no blocks, and the films open with no warnings.

Record each check in the teacher pack's README.

### Checked, 5 Dec 2026 (D)

In the browser build at 8bbd3bc, the nine files as merged in #1081, each opened with **Open a copy…**. The Windows app's check is still to do.

- All nine open with no warnings, and their storyboards read as the tables above. The pigs' films use the Traditional tale arc.
- **Check against the storyboard** is clean on every frame of the six finished films, and in `-bug-turn` it finds only "Frame 1.2: Fox faces left; your sketch has it facing right".
- The `-to-code` films have no blocks in any scene. Fox and Rabbit's keeps the rabbit's `hop`, as specified. Checked as they are, they flag every frame (0 seconds, lines never said), which is right for a film with no code.
- In `-bug-sound`, the thump plays before the hop, inside the count.
- `the-gate`: keys 1 to 6 get "Higher!", 7 gets "Right! You took 7 guesses." and goes to the end scene (the secret is random; it was 7 on that run). `the-gate-local-count` says "1" before every reply, "Higher!" or "Lower!" around 7, and "Right!" on 7, with no **go to**.
- `answer-back-demo`: clicking the gatekeeper gets "Who goes there?", and the traveller "Only me, a traveller!".
- The three Gate films were rebuilt with Niamh as the traveller (#1085) and checked again on 6 Dec, with the same results.
- The pigs' scene 3 in `-to-code` is empty, and **Set up from storyboard** places the pig, the straw house and the wolf as in frame 3.1. It names them after their models (`pig`, `roundhouseSimple`, `wolf`), and objects can't be renamed, so Lesson 3's slides use `pig`. The other scenes' pigs are `mum`, `pip`, `pod` and `peg`.

### Checked, 26 Dec 2026 (S4)

After the fox's and the pigs' films were rebuilt with the animals' own walks (#1424). In the live web app (app.storystage.org, built from 9de85cd6), each of the six files was opened with **Open a copy…**. The Gate's three films didn't change. The Windows app's check is still to do.

- **`three-little-pigs`, `fox-and-rabbit` and `fox-and-rabbit-bug-sound`:** the check before export says "Every frame matches its storyboard."
- **`fox-and-rabbit-bug-turn`:** it finds one thing, "Frame 1.2: Fox faces left; your sketch has it facing right".
- These four films were also exported, and the films watched as sheets of stills: the walks and turns read clearly, and nobody goes through anything.
- **`fox-and-rabbit-to-code` and `three-little-pigs-to-code`:** both open ready to edit, with no blocks. As on 5 December, the check flags every frame (0 seconds, lines never said), which is right for a film with no code.
- **The pigs' scene 3 in `-to-code`** now has its straw house, trees and bush on the stage. "Set up this scene from your storyboard?" offers only the pig and the wolf, and places them as in frame 3.1. They're named `pig` and `wolf`, as Lesson 3's slides say.
- **The planned seconds** match how long each frame lasts with the real models, to the nearest second. That was measured on S4's computer, not in the live app.
