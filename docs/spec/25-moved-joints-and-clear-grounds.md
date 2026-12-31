# 25. Joints that move, and see-through grounds

- **Owner of this spec:** S6 (Alice import)
- **Decision:** [0109](../decisions/0109-moved-joints-and-clear-grounds.md)
- **Status:** a design, for S3, S4, S5, S7 and S1 to answer. Nothing here is built.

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
8. **Choosing another ground takes it off,** in Backstage and in a change from Claude. Until there's a slider, a learner whose new grass came out at 30% would have no way to put it right.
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
- A block moves along the joint's axes as they're turned at each moment, as the curve for objects does (#1767): the turn so far, then the way.

**The view** puts the bone's node at `rest + (its turn at rest) × place`. With no places, no node's position is touched.

**The timeline** has to agree with the view, or what's held floats off a hand. I suggest `jointsNow` gives `rest` with the places added. Two cautions:

- What straightens a model to a T-pose (`restCorrections`) must go on using the model's own rest. Otherwise it would turn a moved arm back.
- `Body` is made once for each model. A film where nothing moves a joint must do no more work than it does today.

Both are S3's to decide.

### 2.3 In the set-up (B)

`SceneObjectSetup.jointPlaces`, optional: `{ [joint]: Vec3 }`, beside `joints`.

- The file check asks for three finite numbers, none beyond 10 metres either way, on an object that may have `joints`.
- `keptJoints` leaves out a joint the model hasn't got, as it does for turns.
- **A film just imported must never fail its own check.** So the import leaves out a joint beyond 10 metres, or one whose place isn't three finite numbers. Those keep their line in the report.
- **The import** fills it for a joint more than 5 cm from where the model's size puts it. That's today's limit for the report. Smaller differences come from models Alice stretched: 24 of the 90 models posed in the worlds have one.
- It works on Alice's own models only. A pose on a model that took another's place stays in the report, as it does now.
- A third world moved two parts of a prop, a wagon. A prop has no joints here, so they stay where the model has them, and the report doesn't say so today. The import will say it.
- The report's line, "Some joints were moved in Alice's scene editor", goes for those that came in.

### 2.4 As the film plays (C)

Three entries on `Joint`: **`move`, `moveToward` and `moveAwayFrom`**, with the same inputs as an object's. They're the only ones the worlds use.

- Their details are `duration` and `animationStyle`. A move with `asSeenBy` still leaves a note: no world has one.
- They're marked `importedOnly`, a new mark on an entry. `isOffered` says no to them.
- The stage gets one command, `jointMove`: `{ joint, by: Vec3 }`, along the joint's own axes. `moveToward` and `moveAwayFrom` work out their way at the start, as an object's do.

**Why the same name, and not a new word:** the words, the Java view and the block's look come from the entry, so "fox's right hip move left 0.1" reads as any move does. If joints are ever to move in StoryStage's own films, taking off the mark is all it needs.

**Its one danger:** every place that asks "can a joint do this?" with `findEntry('Joint', …)` will now hear yes. Each must ask `isOffered` too:

| Place | What would go wrong |
|---|---|
| `editing/cascade.ts`, `jointedSubject` | "fox move" would offer the fox's joints in its first menu |
| `editing/palette.ts` | None: it asks `isOffered` already |
| Prompter `plans.ts`, `runner.ts`, `step-menus.ts`, `own-moves.ts` | Claude's plan or change could use one |
| `catalogText` | None: it asks `isOffered` already, so the words sent to Claude don't change |

## 3. In the editors

No palette, menu or tip offers a joint's move. In an imported film that has one:

- **It reads** as a block like any other in Blocks, in Tiles and in the Java view. It's never an error or "a block we can't show".
- **It can be** moved, copied, switched off, undone and deleted. Its way, its metres, its time and its style can be changed.
- **Its first menu** offers joints, never a whole object: this one's joints, and those of the scene's other objects as a joint's turn does today. So a copy can be given to another character.
- **A joint the model hasn't got** gives the message a turn gives today.
- **A whole object's `move`** doesn't offer joints.
- **The pose panel** goes on showing turns only. Dragging a limb keeps the joint's place. "Put back to rest" clears the turns and the places. Without that, a learner would have a limb they couldn't put right.

## 4. What it does with everything else

The rule in 2.2 answers most of these: whatever goes by where a joint is goes by where it is now.

| | What happens |
|---|---|
| Walks and runs | The moved joint stays out of place, and swings as it did. The pace and the length of a step are the model's own |
| Poses and gestures | They only turn joints, so the place stays |
| "Straighten out" | Turns go back, places don't, as in Alice |
| Folding and spreading wings | As a gesture |
| Sitting and lying | How low the body goes is worked out from the model's own legs. The moved joint stays out of place |
| Hugs, reaching, touching, picking up | The arm starts from where its shoulder is now, and is as long as it was |
| Something held in a hand, or riding on the object | What's held goes with the hand. What rides on the object doesn't move |
| `isCollidingWith` | Goes by where the joints are now |
| Distance to a joint, "point at" and "move to" a joint, an effect that starts at one | Where it's drawn |
| Speech bubbles | As now: the head's place |
| Another model chosen for the object | `jointPlaces` goes, and the dialog says so, as the numbers fit one model only. The blocks stay |
| Two moves at once on one joint | They add up, as an object's do |

**Played, jumped to and exported are the same.** The place is worked out from the commands and the time, as everything on the timeline is, and nothing is kept from the frame before. The test compares a film played through with the same moments jumped to.

## 5. Claude

**Nothing new is sent until S7 and S1 have both said yes.**

- **The catalogue Claude reads doesn't change,** as the blocks aren't on offer.
- **The film's code** goes to Claude as text today, every block of it. A film with such a block would have a line such as `fox.getRightHip().move(…)`. I propose to leave it in: Claude can't change a method safely if part of it is hidden. S7 decides.
- **`jointPlaces` isn't sent.** Nor are `joints` today.
- **`groundOpacity` isn't sent.**
- **If Claude writes one itself,** in a plan or a change, it's refused as a block that doesn't exist.
- **If Claude gives back a whole method that has one,** each joint's move in it is compared with those in the method as it was. One carried over unchanged passes. A new one, or one that's been altered, is refused, and so is the change it came in. One that's missing stays out only if the learner asked for it to go. S7 decides how, and writes the test.
- **Learn** says nothing about it.

## 6. Versions

- **Film format:** both fields only add something, so they go into the version that isn't out yet, each with a line in the changelog. No migration.
- **Story API:** 0.20.0, which isn't out yet either. The reference lists the three blocks under "In films from Alice only".
- **StoryStage 0.1.4** opens any film from the new version to look at, not to change, because its format is newer. From its code, a film with only `groundOpacity` or `jointPlaces` plays with the ground and the joints as 0.1.4 has them, and one with a joint's move stops at that block. **This hasn't been tried.** It will be, in 0.1.4 itself, before the merge.

## 7. Words

These go to D before they're built: what the dialog for another model says, the report's new lines, and what "Put back to rest" says.

## 8. Tests

- Made-up models and worlds only: no Alice model, and nothing from the 79 worlds, goes in the repository.
- **The ground:** left out, the picture is the same as before; 1 on a swamp is solid; 0.3 on grass shows the sky.
- **A joint:** moved, then turned, then moved again, against numbers worked out by hand from Alice's rule. The same on a model that was turned round, and on one at twice its size.
- **Every line of section 4's table** that names a rule of its own.
- **On this computer:** all 79 worlds again, with the 9 looked at one by one, and one of them beside Alice.

## 9. Who does what

| | A. Ground | B. Start | C. Moves |
|---|---|---|---|
| S4: format, file check, another model | yes | yes | |
| S3: stage | yes | yes, most of the work | a little, after B |
| S6: import, Story API, editors' menus | yes | yes | yes |
| S5: pose panel, slider | slider, later | "Put back to rest" | |
| S7: Prompter | | | refusing it, and the yes in section 5 |
| S2: runtime | | | a look at the new command |

A is wanted on main by the evening of Saturday 2 January. S1 sets the dates for B and C when S3 and S4 have given their sizes.
