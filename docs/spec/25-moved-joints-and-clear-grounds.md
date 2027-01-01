# 25. Joints that move, and see-through grounds

- **Owner of this spec:** S6 (Alice import)
- **Decision:** [0109](../decisions/0109-moved-joints-and-clear-grounds.md)
- **Status:** agreed by S1 (31 December 2026), with the answers of S3, S4, S5, S7 and D worked in. A and B are being built. C waits for S1's word.

Two things that Alice worlds have and StoryStage doesn't. The owner asked for both to be fixed in the bigger release (31 December 2026). The counts are from the 79 worlds of the Alice saturation test.

| | Worlds | Parts |
|---|---|---|
| A. How see-through the ground is | 4 | One number in the set-up |
| B. Where a joint starts, moved in Alice's scene editor | 2 | A place beside each joint's turn |
| C. A joint that moves as the film plays | 8 | Three blocks, in imported films only |

One world has both B and C, so 9 worlds have a moved joint. **A, B and C can each be merged without the others.** B and C share most of S3's work: drawing a joint out of its usual place.

## 1. The ground (A)

**The field:** `backdrop.groundOpacity`, optional, a number from 0 (not there) to 1 (solid).

1. **Left out, nothing changes.** The ground is as solid as it is today: 70% for ice, sea and swamp, 50% for the night sea, and 100% for every other. An older film looks exactly as it does now, and needs no migration.
2. **Given, it replaces the ground's own number.** It never multiplies it. A swamp set to 1 is solid, not 70%.
3. **Under it is the sky:** what the camera would show there with no ground at all. That's the atmosphere colour, or the picture sky where there is one. It's never black.
4. **Shadows still fall on it, and are as faint as it is.** At 30% solid, a shadow shows at 30%. They need no rule of their own if the ground's material draws them. `shadows: false` still turns them off.
5. **At 0** no ground is drawn, and no shadows on it. The import goes on leaving the ground out, as it does now.
6. **It's only how the ground looks.** Things stand on it, walk on it and fall to it as before.
7. **It needs a ground.** The file check refuses it without `backdrop.ground`. So the import writes it only beside a ground: not where the ground is left out at 0, nor where Backstage has no ground like it.
8. **Choosing another ground takes it off,** in `withBackdrop`, which Backstage, "Set the stage from the storyboard" and Claude all go through. Until there's a slider, a learner whose new grass came out at 30% would have no way to put it right.
9. **The slider** is S5's, once the covered-window work is done. It may miss this release.

**The import** sets the field when Alice's number differs from the ground's own by more than half a per cent. The report's line, "how see-through the ground is", goes. A block that changes the ground as the film plays is still a note, and says that a scene's ground stays the same all through. No world changes how see-through it is in play; 2 change its paint.

## 2. Where a joint is (B and C)

### 2.1 What Alice does

Read in Alice 3's own code:

- A joint is a thing that can move. `move` goes along the joint's own axes, as it's turned at that moment, in metres.
- What hangs from it goes with it. The skin stretches.
- **"Straighten out" puts back turns, never places.** A joint that has moved stays where it is.

### 2.2 One rule for StoryStage

**A joint that has moved is the same as a model made with that joint in another place.** The joint and all that hangs from it start further along; every turn then works as it did.

So one number each is enough: `ObjectState.jointPlaces`, how far a joint is from where its model has it.

- It's in metres, for the model at its own size. An object at twice the size moves its joint twice as far, and `resize` carries it.
- It's in the axes the joint has at rest, the ones `joints` goes by. On a model that was turned round to face the front (issue 1441), its x and z change sign, as they do for a turn.
- A block's metres are metres in the scene, so the stage divides them by the object's size when the block starts.
- A `move` goes along the joint's axes as they're turned at each moment, as the curve for objects does (#1767): the turn so far, then the way. Only the film's own turns of that joint count, not our standing pose or a walk: Alice has neither.
- `moveToward` and `moveAwayFrom` go straight, as an object's do.

**How the stage does it** (S3, 31 December):

- **The view** works out the bone's place from the model's axes, as a bone above it may have a scale of its own. It does so after the clips, which can place a bone too, and before reaching and looking. With no places, no node's position is touched.
- **Two bodies for a person with a moved joint.** Standing, sitting and steps go by the model's own rest: otherwise a foot moved 10 cm down would lift the whole person. Only where things are goes by the places.
- **What's touched** goes by rods fixed to the joints, measured from the model's own rest, or they'd move twice.
- **The hips:** in Alice's skeletons the chest is beside the pelvis, not on it, so moving the pelvis moves only the legs. A moved joint goes by the model's own parents.
- **What straightens a model to a T-pose** (`restCorrections`) goes on using the model's own rest.
- **A film where nothing moves a joint** does no more work than it does today.

### 2.3 In the set-up (B)

`SceneObjectSetup.jointPlaces`, optional: `{ [joint]: Vec3 }`, beside `joints`.

- The file check asks for three finite numbers, none beyond 10 metres either way, on an object that may have `joints`.
- One that isn't right is dropped with a note, as a turn is, and the film still opens. A place of 0, 0, 0 is left out.
- `keptJoints` checks only that a name is a joint's, and how many there are. The stage passes over a joint the model hasn't got.
- The 10 metres is at the model's own size. The most in the worlds is 0.19.
- **A film just imported must never fail its own check.** So the import leaves out a joint beyond 10 metres, or one whose place isn't three finite numbers. Those keep their line in the report.
- **The import** fills it for a joint more than 5 cm from where the model's size puts it. That's today's limit for the report. Smaller differences come from models Alice stretched: 24 of the 90 models posed in the worlds have one.
- It fills only joints in the model's own list, so the Pose panel can show each one and put it back.
- It works on Alice's own models only. How far somebody's joints were moved doesn't come in for a model that took another's place. Their turns do (section 2.5).
- A third world moved two parts of a prop, a wagon. A prop has no joints here, so they stay where the model has them, and the report doesn't say so today. The import will say it.
- The report's line, "Some joints were moved in Alice's scene editor", goes for those that came in.

### 2.4 As the film plays (C)

Three entries on `Joint`: **`move`, `moveToward` and `moveAwayFrom`**, with the same inputs as an object's. They're the only ones the worlds use.

- Their details are `duration` and `animationStyle`. A move with `asSeenBy` still leaves a note: no world has one.
- They're marked `importedOnly`, a new mark on an entry. `isOffered` says no to them.
- The stage gets one command, `jointMove`: `{ joint, by: Vec3, along: 'joint' | 'straight' }`. `moveToward` and `moveAwayFrom` work out their way at the start, and go straight.
- They have the same inputs and words as an object's three, and come after them in `ENTRIES`, as Blocks takes a block's shape from the first entry of each name.

**Why the same name, and not a new word:** the words, the Java view and the block's look come from the entry, so "fox's right hip move left 0.1" reads as any move does. If joints are ever to move in StoryStage's own films, taking off the mark is all it needs.

**Its one danger:** every place that asks "can a joint do this?" with `findEntry('Joint', …)` will now hear yes. Each must leave these out:

| Place | What would go wrong |
|---|---|
| `editing/cascade.ts`, `jointedSubject` | "fox move" would offer the fox's joints in its first menu |
| `editing/palette.ts` | None: it asks `isOffered` already |
| `checks.ts` in `packages/blocks`, `targetCheck` (S5) | A learner could drop "penguin's right wrist" into any `move`. It goes by what the block is on already: on a joint, joints only; otherwise, as now |
| `editing/drop.ts`, `canDrop` (S5) | The same, in Tiles and Blocks alike, with a joint from the palette. It goes by the same rule, and says "That doesn’t fit here. Choose something else." |
| Prompter `plans.ts`, `runner.ts` and `step-blocks.ts` (S7) | Claude's plan could use one, and Change step would offer one. They use a lookup of the Prompter's own that leaves out `importedOnly`. Not `isOffered`, which also says no to a replaced block that an older plan may still ask for |
| `catalogText` | None: it asks `isOffered` already, so the words sent to Claude don't change |

"Add detail" goes by the joint's own entry, so it doesn't offer `asSeenBy` there.

The mark, the entries, S5's check and S7's lookup reach main together, never the entries first.

### 2.5 Whose axes a joint's blocks go by

S1's decision, 1 January 2027. The import gives The Sims 2's people our own people's models. Alice's limbs point along the bone with "forward", and ours with "up". So "turn left" twisted an elbow that it bends in Alice, and a shrug's shoulders went back instead of up.

The import marks those objects: `SceneObjectSetup.jointAxes: 'alice'` ([spec 03](03-production-format.md), section 2.2). The blocks stay as they were written, and the stage changes the axis as it takes each one.

- **The axes** are worked out from where the model's own joints are (`alice-joints.ts`), so one rule does for every model. They were measured on 14 of Alice's own people at rest:

| Joint | Forward goes | Up goes |
|---|---|---|
| Hips | Down | To the front |
| Spine, chest, neck | Up the spine | To the back |
| Head | To the front | Up |
| Collar bone | Along the bone | Up |
| Upper arm, forearm | Along the bone | Up, with the arms straight out |
| Hand, fingers, thumb | Along the bone | Out of the back of the hand |
| Thigh, shin | Along the bone | To the front |
| Foot | To the toes | Up |
| Toes | To the front | Up |

- **It's for blocks:** a joint's turn, roll and move by its own axes, and what "as seen by" and "orient to" read of a joint. A pose (`joints`), a place (`jointPlaces`) and a move that goes straight stay as they are.
- **The mark does nothing on a model that goes by these axes already.** The stage tells by the elbows and knees. So "Choose another model" can keep it.
- **The import marks** every person who isn't one of Alice's own models, and a labelled stand-in for one, which may be given a model later.
- **The import's poses use the same table** (S6): `poseFromAlice`, from `@storystage/stage/standing`, works out `joints` for somebody in a Sims 2 person's place. Alice saves only the joints that were turned, each as it lies within the joint above, so each points as it did there, and the rest stay as we stand people.
  - The root of The Sims 2's people is a quarter turn back from the whole person, which Alice's own isn't. The joints saved in worlds people made show it.
  - A wrist and its hand are one joint here, so both turns go on it.
  - A finger or mouth our model hasn't got stays in the report.
- **A school's own person gets it too,** unless their limbs already go by Alice's axes: the blocks were written in Alice, whoever plays them now. An animal, a prop, or a model with no elbows or knees doesn't.
- **A joint the table can't work out,** as its model has too few others to tell by, keeps its own axes.
- **A film without the mark** is drawn as before, and does no more work.

## 3. In the editors

No palette, menu or tip offers a joint's move. In an imported film that has one:

- **It reads** as a block like any other in Blocks, in Tiles and in the Java view. It's never an error or "a block we can't show".
- **It can be** moved, copied, switched off, undone and deleted. Its way, its metres, its time and its style can be changed.
- **Its first menu** offers joints, never a whole object: this one's joints, and those of the scene's other objects as a joint's turn does today. So a copy can be given to another character.
- **A joint the model hasn't got** gives the message a turn gives today.
- **A whole object's `move`** doesn't offer joints.
- **The Pose panel** goes on turning joints only, and dragging a limb keeps the joint's place. A moved joint has the "posed" mark in the list.
- **Its button** (D's words): **Straighten** for a joint that has only been turned, as now. While the chosen joint is out of its place, it says **Put back,** read out as "Put the left wrist back", and puts back the turn and the place in one undo step. The block "straighten out" leaves places alone, as in Alice, so the button has a word of its own.

## 4. What it does with everything else

The rule in 2.2 answers most of these: whatever goes by where a joint is goes by where it is now.

| | What happens |
|---|---|
| Walks and runs | The moved joint stays out of place, and swings as it did. The pace, the length of a step and how high the body stands are the model's own |
| Poses and gestures | They only turn joints, so the place stays |
| "Straighten out" | Turns go back, places don't, as in Alice |
| Folding and spreading wings | As a gesture |
| Sitting and lying | How low the body goes is worked out from the model's own legs. The moved joint stays out of place |
| Hugs, reaching, touching, picking up | The arm starts from where its shoulder is now. A moved shoulder leaves it as long as it was; a moved elbow or hand makes it longer or shorter |
| Something held in a hand, or riding on the object | What's held goes with the hand. What rides on the object doesn't move |
| `isCollidingWith` | By the object's box, as now, which a moved joint doesn't change |
| Distance to a joint, "point at" and "move to" a joint, an effect that starts at one | Where it's drawn |
| Speech bubbles | As now: the head's place |
| Another model chosen for the object | `jointPlaces` goes, and the dialog says so, as the numbers fit one model only. The blocks stay |
| Two moves at once on one joint | They add up, as an object's do |

**Played, jumped to and exported are the same.** The place is worked out from the commands and the time, as everything on the timeline is, and nothing is kept from the frame before. The test compares a film played through with the same moments jumped to.

## 5. Claude

S1, S7 and D have said yes to this section, as long as `jointPlaces` and `groundOpacity` aren't sent.

- **The catalogue Claude reads doesn't change,** as the blocks aren't on offer.
- **The film's code** goes to Claude as text today, every block of it. A film with such a block has a line such as `fox.getRightHip().move(…)`. It stays in: Claude can't explain or add to a method well if part of it is hidden.
- **`jointPlaces` isn't sent.** Nor are `joints` today.
- **`groundOpacity` isn't sent.**
- **Claude can't write one.** A step in a plan that uses one is refused with the message a learner sees today: "A joint can turn, but it can't move." A block that uses one is refused as it's built, and Change step doesn't offer it.
- **One already in the film stays as it is.** Claude's tools only add blocks, and none changes or removes one. If Claude is ever given a tool that does, this needs deciding again.
- **Learn** says nothing about it.

## 6. Versions

- **Film format:** both fields only add something, so they go into the version that isn't out yet, each with a line in the changelog. No migration.
- **Story API:** 0.20.0, which isn't out yet either. The reference lists the three blocks under "In films from Alice only".
- **StoryStage 0.1.4** opens any film from the new version to look at, not to change, because its format is newer. S4 tried it in 0.1.4 in the browser, not in the Windows app (31 December):
  - With `groundOpacity` or `jointPlaces`, the film plays, with the ground and the joints as 0.1.4 has them.
  - With a joint's move, it stops at that block, with "This block got something it can't use. Check what you've put in its spaces." With the block at the very start of the film, S4 saw it stop there. With the block at the end of scene 2, S4 saw scene 1 play as usual, and didn't watch as far as the block. The credits say "Your film stops with an error" from the start.
  - In any film from 1.22.0, it bends the joints of models that face away the wrong way (issue 1441), so a posed Alice character looks wrong there anyway.

## 7. Words

D's, agreed on 31 December:

- **The report, a block that changes the ground:** "In StoryStage, a scene’s ground stays the same all through. A note takes this block’s place."
- **The report, moved joints that couldn't come in:** "Some joints were moved in Alice’s scene editor. StoryStage couldn’t bring that in, so those joints are in their usual places."
- **The report, a prop's parts:** "Some of its parts were moved in Alice’s scene editor. StoryStage couldn’t bring that in, so they’re in their usual places."
- **Another model,** only for an object with moved joints: "Some of its joints were moved in Alice. They’ll be back in their usual places."
- **The Pose panel's button:** section 3.

## 8. Tests

- Made-up models and worlds only: no Alice model, and nothing from the 79 worlds, goes in the repository.
- **The ground:** left out, the picture is the same as before; 1 on a swamp is solid; 0.3 on grass shows the sky.
- **A joint:** moved, then turned, then moved again, against numbers worked out by hand from Alice's rule. The same on a model that was turned round, and on one at twice its size.
- **Every line of section 4's table** that names a rule of its own.
- **On this computer:** all 79 worlds again, with the 9 looked at one by one, and one of them beside Alice.

## 9. Who does what

| | A. Ground | B. Start | C. Moves |
|---|---|---|---|
| S4: format, file check, another model | built (#1773) | under an hour | a test |
| S3: stage | yes | about 2 hours | about 2 hours, after B |
| S6: import, Story API, editors' menus | yes | yes | yes |
| S5: Pose panel, slider, the check in Blocks | slider, later | about 15 minutes | about 20 minutes |
| S7: Prompter | | | its lookup and tests |
| S2: runtime | | | a look at the new command |

A and B are wanted on main by the evening of Saturday 2 January. S1 decides on C on Friday 1 January, after the side by side with Alice. C is one branch of S6's, which S5 and S7 build on.
