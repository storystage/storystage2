# Changelog: the StoryStage Story API

Part of [the StoryStage Story API](README.md). CC BY 4.0. Newest first.

## 0.20.0

Not released yet. One version for everything the next release of StoryStage adds. The owner's choices of 25 and 26 December.

- **`letViewerMove(objects)`,** "let the viewer move the key and the crown": while the scene plays, the viewer can drag these, or move them with buttons and keys. It's Alice's `addDefaultModelManipulation`, which was left out until now. It takes models: not the camera, a marker or a light. Like `moveWithArrowKeys`, it does what it says by itself, and a block put inside it never runs.
- **`droppedOn(objects, onto)`,** "when the key is dropped on the chest": runs once, as the viewer lets go of one of the first on one of the second, and gives `object` and `target`. Unlike `collisionStart`, it isn't matched the other way round, and doesn't run while the object is only being moved past. A second drop waits until the blocks for the first have run (`enqueue`), where every other event ignores it, so an event in `story-api.json` may now have `defaults`: what a detail left out means for that event. Alice has nothing like it.
- Both wait for the viewer, so they work only in an interactive film.
- **`steerWithJoystick(object)`,** "steer the fox with the joystick": while the scene plays, a joystick under the picture moves an object forwards and backwards, and turns it left and right, for as long as it's pushed. `speed` is how fast it goes when the joystick is pushed all the way. A gamepad's stick works it too, and so do the arrow keys, or W, A, S and D, where no other event takes them. It does what it says by itself, and a block put inside it never runs. No marker can be steered.
- **`buttonPress(button)`,** "when button 1 is pressed": the joystick has two buttons, `button1` and `button2` (`JoystickButton`, a new value type). `buttonWords` puts up to 12 characters on one, such as "Jump"; they're written in the event, never worked out as the scene plays. Holding a button runs its blocks once (`fireOnceOnPress`), where a held key runs them again and again.
- Both wait for the viewer, so they work only in an interactive film. They're StoryStage's own: Alice has none like them.
- **`moveWithArrowKeys` is steady while an arrow is held.** A press is one step, as before. If the arrow is still down after it, the object goes on at 2.5 metres or a quarter turn a second until it's let go, and two arrows held both count. Before, a held arrow got faster the longer it was held.
- **Each object answers its own clicks.** With one `clickOnObject` for several objects, a click on the fox now runs its blocks while the penguin's still run. `multipleEventPolicy` counts for each object by itself: a second click on the same one is ignored until its blocks have finished, or waits for them with `enqueue`. Before, a click on anything was ignored until the last had finished.
- **A key held from one scene into the next is still the same press.** With `heldKeyPolicy` as `fireOnceOnPress`, it used to count as a new press in each scene, so one slow press could go through two of them.
- **`playAudio` has five details,** the first it has had. `volume` ("how loud") goes from 0 to 1, and multiplies the film's own volume for sounds; `fadeIn` and `fadeOut` are in seconds, and are shortened together if they don't fit; `playFrom` and `playTo` ("play from" and "play to") choose the part of the sound that plays, in seconds from its beginning. The block lasts as long as that part. Without them it plays as it always has.
- **`getChoiceFromUser(message, choices)`,** "ask to choose: Which door? from the left door, the right door": asks the viewer to choose, and gives the words of the one chosen. It's StoryStage's own: Alice has none like it. It takes 2 to 6 choices. As with the other four questions, it works only in an interactive film.
- **`Track`, and `goAlong(track)`,** "go along track1": anything that can move and turn, the camera too, goes along a line drawn in the scene. A `Track` extends no class: nothing runs on it, and only `goAlong` takes one. It has a `speed` or a `duration`, never both (`notWith`, new on a detail), and `laps`, `trackDirection` and `faceAlong`. `leftOut`, new on a block, says what a detail left out means where it isn't the detail's own default.
- **A joint moves, in a film imported from Alice.** `move(direction, amount)`, `moveToward(target, amount)` and `moveAwayFrom(target, amount)` are on `Joint`, as they are on Alice's `SJoint`. `move` goes along the joint's own axes as they're turned at each moment; the other two work out their way once, as they start, and go straight. What hangs from the joint goes with it, and `straightenOutJoints` puts back turns, never places. They're marked `importedOnly`, new on a block: an editor plays and shows one, but doesn't offer it, as the other blocks for joints all work by turning.
- `setFromAboveLightColor` and `setFromBelowLightColor` take a `duration` in a film imported from Alice, where a scene is set up in no time. They still take a second, and no editor offers them one: `importedDetails`, new on a block, lists it.
- A `Color` may be written in a program as `text`, `#rrggbb`, as a `Paint` already could: a film imported from Alice keeps the colours that were mixed there, and a learner can type a colour's code in Blocks and Tiles.
- `getRandomWholeNumber` still works, but neither the editors nor the Prompter offers it any more. The program format has random values of its own, on no object, so any object's method can use one.

## 0.19.0

25 December 2026. Sixteen blocks added, four for each class of animal, so a minor version. The owner's choice of 25 December.

- `walkTo(target)`, `runTo(target)`, `enterFrom(edge)` and `exitTo(edge)` are now on `Quadruped`, `Flyer`, `Swimmer` and `Slitherer`, as they are on `Biped`. A dog can walk to its bowl, and a fish can swim into the picture.
- They mean what they mean for a `Biped`, and the stage's `walk` and `enter` commands run them. An animal moves with its own walk where it has one, or with steps worked out from its joints. A flyer without legs flies, and so does any animal with wings that starts well above the ground. A swimmer swims, and a model with nothing to move glides.
- Animals have no `way`: sneaking, crawling and the others need a person's body.
- In blocks, a flyer's read "go to" and "go fast to", as some walk and some fly; a swimmer's "swim to" and "swim fast to"; and a slitherer's "slither to" and "slither fast to". The names in code are the same for every class.
- `Transport` and `Prop` don't have them.

## 0.18.0

24 December 2026. A value type added, so a minor version. The owner's choice of 24 December.

- `setPaint(ModelPaint.original)`, "paint original colours", takes a model's paint off: it goes back to the colours it was made with, over the block's `duration`. Until now nothing could. `setBackPaint` takes it too. `Color.white` still paints the model white.
- `ModelPaint` has this one value, and fits where a `Paint` is wanted, as `Color` does. It isn't a `Color`, so the sky, lights and speech bubbles don't take it.
- `getPaint` and `getBackPaint` answer `ModelPaint.original` for something nobody has painted. They answered `Color.white`, so painting a dog with an unpainted cat's paint could turn the dog white. A film that asks whether an unpainted object's paint is white now gets "no".
- The stage's `paint` and `backPaint` commands take `null` for it.

## 0.17.0

24 December 2026. Five blocks, a detail and a value type added, so a minor version. The owner's choices of 22 and 23 December for camera looks. All five are the `Camera`'s, and change the finished picture but not its titles or captions.

- `focusOn(target)`, "focus on the cat": the target stays sharp, and what's nearer and further blurs. It follows the target, and doesn't turn the camera. All of an object is sharp; a joint or a marker is sharp for about 30 cm round it. `blur` ("how blurry the rest is") goes from 0 to 1; 0.5 unless set.
- `focusOnEverything()`, "focus on everything", ends the blur.
- `setColorLook(look)`, "change the film colours to sepia": a `ColorLook`, which is `natural`, `blackAndWhite`, `sepia`, `night`, `warm` or `cool`.
- `setDarkCorners(amount)`, "change the dark corners to 0.5", and `setSunFlare(amount)`, "change the sun flare to 0.5", from 0 to 1. The flare always shines from the picture's top left.
- Each changes over its `duration`, and stays until another changes it or the scene ends.
- The stage's `focus`, `colourLook`, `darkCorners` and `sunFlare` commands run them.
- "Above", "below" and the other sides measure from where an object's box is. They took everything to stand on its origin, which was 10 cm out for a `Light`.

## 0.16.0

23 December 2026. A class and six blocks added, so a minor version. The owner's choice of 22 December for lights the learner places.

- `Light` extends `MovableTurnable`, so it moves, turns, points at things and rides on them. It isn't seen in the film, so it isn't a `Model`: it has no size, paint or opacity, and doesn't speak.
- `setBrightness(brightness)`, "change brightness to 0.5", from 0 to 1; `setColor(color)`, "change colour to red", a `Color`; and `setReach(reach)`, "change reach to 5", in metres, above 0: how far its light goes. Each changes over its `duration`, and leaves the light's other values as they are.
- `getBrightness`, `getColor` and `getReach` give each value as it is now.
- Whether it shines all round or in a cone belongs to the light, and no block changes it. The first three lights in a scene shine.
- The stage's `lamp` command and query run them.
- Occlusion events ("when the cat goes behind the tree") are left out until after the pilot in schools (the owner's choice of 23 December). They were waiting for a measurement, which showed they cost next to nothing; they still need blocks and wording.

## 0.15.0

23 December 2026. Two blocks, three details and two value types added, so a minor version. The owner's choices of 22 and 23 December for stage effects.

- `makeEffect(effect)` on `Model` and `Joint`, "make smoke": a `ParticleEffect`, which is `smoke`, `sparkles`, `snow`, `embers`, `splash` or `bubbles`. It comes from the middle of the object (its foot, for a splash) or from the joint. The block takes about half a second; what it gave out drifts on for up to 2 seconds more, and a scene that ends by itself waits for that.
- Its details are `effectSize` ("how big"; 1 unless set), `effectColor` ("colour"; the effect's own unless set) and `keepGoingFor`, which makes a stream for that many seconds in place of one puff.
- `setWeather(weather)` on `Scene`, "change the weather to rain": a `Weather`, which is `clear`, `rain`, `snow`, `embers`, `sparkles` or `bubbles`. There's one weather at a time; `clear` ends it. The weather that was thins out as the new one comes in, over the `duration`.
- `heaviness` on `setWeather` ("how heavy"), from 0 to 1; 0.5 unless set.
- The stage's `effect` and `weather` commands run them.

## 0.14.1

23 December 2026. Words only, so a patch version.

- Three of `doMove`'s moves say where the hands work, in place of a number (the owner's choice of 18 December): `workA` is "work at a bench", `workB` "work up high" and `workC` "work down low". The values are unchanged, so no program changes.

## 0.14.0

17 December 2026. A block, two details and two value types added, so a minor version. The owner's choices of 17 December, for the KayKit Character Animations 1.1 clips (CC0) they picked.

- `way` on `walkTo`, `runTo`, `enterFrom` and `exitTo`, "how": a `Way`, which is `usual` (the default), `briskly`, `slowly`, `sneaking`, `crawling`, `backwards`, `sidewaysLeft` or `sidewaysRight`. Backwards faces away from where it goes; sideways faces side-on to it, going to its own left or right. Sneaking, crawling, backwards and sideways have one pace, so on `runTo` they're as on `walkTo`; `slowly` on `runTo` is the usual run.
- `doMove(move)` on `Biped`, read as the move itself ("penguin chop"): a `BodyMove`, in six groups: jumps, dodges, exercise, work and tools, fishing, and other moves. 30 moves.
- `keepGoingFor` on `doMove`, "keep going for", in seconds: a move that can keep going (chopping, reeling in, push-ups) repeats at its own pace for that long. Without it, a move plays once at its own pace. A move that can't keep going (a jump) plays once over the time given.
- Appearing from the air or the ground turns the character fully visible at once, then plays the move, so a scene can start with it hidden.
- The stage's `walk` and `enter` commands gain `way`, and `clip` gains `repeat`.

## 0.13.2

6 December 2026. Words only, so a patch version.

- Annex A says its Unreal column is Unreal Engine 5's, Blueprints and the Actor framework, which Epic says Unreal Engine 6 won't include, and points to StoryStage's crosswalk for Verse's names. A Verse column waits for Unreal Engine 6's Verse API to be published and checked (the owner's choice of 6 December).

## 0.13.1

5 December 2026. Words only, so a patch version.

- Section 8 says what else a valid program is checked for, as StoryStage's check already did: its own procedures and their inputs, a scene's own variables, and sums, comparisons and logic.
- Version 1.0 now comes after StoryStage 2's pilot in schools, not with its release candidate (the owner's choice of 5 December): schools try the vocabulary first, and the points still open settle with that evidence. StoryStage 2's first release, on 18 December, implements this draft. Still open: the parameters of the added character, animation and face blocks; whether occlusion events join; and the joint map as part of the published files.

## 0.13.0

2 December 2026. A block added, so a minor version.

- `getRandomWholeNumber(a, b)` on `Scene`, "random whole number from {a} to {b}": a whole number from one to the other, both included, either way round, as Python's `random.randint(a, b)` (and named as it is, since `from` is a Python keyword). It's drawn from the run's seed, so a rehearsal or a check that runs the scene again gets the same numbers (spec 18). An `a` or `b` that isn't whole is a `bad_value` fault. Asked for by the owner on 2 December, for a scene that answers one of two ways.
- Alice's random numbers are `RandomUtilities`' and on no object; here the block is the scene's, so it's on the scene's Questions, under "chance".

## 0.12.1

29 November 2026. A block's words changed, so a patch version.

- `getJoint` reads as a possessive: "’s {joint}", so a joint is "penguin’s head", and a block on it "penguin’s head turn left". An editor puts no space before "’s". Programs are unchanged.

## 0.12.0

23 November 2026. A detail added, so a minor version.

- `keys` ("which keys"), a list of `Key`, on `keyPress`, `arrowKeyPress` and `numberKeyPress`: the listener runs only for a key in the list. Without it, it runs for every key the event is for, as before, so no program changes meaning. An empty list never runs.
- Each key event takes only its own keys, now listed on the event as `keys`: `arrowKeyPress` the four arrows, `numberKeyPress` `digit0` to `digit9`. `keyPress` takes any key. A program check refuses another.
- Alice has no such setting: it's StoryStage's own, as `viewEnter` is.

## 0.11.0

21 November 2026. A value type and a detail added, so a minor version.

- `LineId` joins the references written as text: a line of the film's script, by its id.
- `speakLine` takes the details `duration` (how long the line takes; without it, as long as its words need) and `line` ("script line": the script line the words come from, set only from the script, so never offered as a detail to add).
- Section 8 says how a scene's code starts: a scene is a class extending `Scene`, and its `myFirstMethod` runs when the scene starts, with no listener needed, as in Alice. A `sceneStart` handler runs at the same time as it. Editors may call that method "When the scene starts", as StoryStage's do; programs keep the name.

## 0.10.0

8 November 2026. A value added, so a minor version.

- `Expression` gains `neutral` ("plain"), which takes a face back to plain: every expression off. Without it, a face stayed until the next one and no block could take it away.

## 0.9.0

8 November 2026. **The first publication, a draft for comment.**

- Alice 3's palette, checked against Alice's own source and a compiled Alice: what's kept, under Alice's names and parameter names, and what's left out, with reasons.
- Added by StoryStage: scene changes (`goToScene`, `fadeToBlack`, `crossfade`), `speakLine`, shot types (`frameShot`), joints by name (`getJoint`, `getJointChain`), clips (`playAnimation`), character actions for bipeds (`walkTo` and others), faces (`showExpression`, `lookAt`) and gestures, and the events `viewEnter` and `viewExit`.
- Directions in glTF's axes rather than Alice's.
- Still open before 1.0: the parameters of the added character, animation and face blocks; whether occlusion events join; and the joint map as part of the published files.
