# 02 Story api

- **Covers:** Classes, procedures, functions, details, joints, events, new StoryStage blocks
- **Work package:** WP4.1, 4.2, 4.7
- **Owner:** S6 (spec and types); S3 (procedures)
- **Status:** written 1 Nov 2026. The tables are generated from the metadata in `packages/story-api/src/catalog/`; change them there and run `pnpm --filter @storystage/story-api spec`. A test fails if they differ.

**Published:** the open specification for implementers outside StoryStage is generated from the same metadata into [`docs/story-api/`](../story-api/README.md) (WP4.8, decision 0055).

## 0. Decisions this spec relies on

[0007 3D](../decisions/0007-3d.md), [0008 Models](../decisions/0008-models.md), [0009 Blocks](../decisions/0009-blocks.md), [0010 Language](../decisions/0010-language.md), [0013 Backstage](../decisions/0013-backstage.md), [0030 Age range](../decisions/0030-age-range.md), [0036 Languages](../decisions/0036-languages.md), [0051 Joint moves and optional events](../decisions/0051-joints-and-optional-events.md). `10-crosswalk.md` is the background to sections 7 and 10; `01-ast.md` fixes how a program refers to everything here; `17-backstage.md`, section 2a, is the joint map.

### How this spec was made

The workplan asks for this spec to be generated from Alice's `PRIME_TIME` methods, using StoryStage 1's `ApiCatalog` output. It comes from the same place by a different route, and the difference matters:

- **Read from source, not reflection.** `ApiCatalog` needs a compiled Alice. `packages/story-api/scripts/inventory-cli.ts` reads the Java source of `org.lgna.story`, and writes the result to `src/alice/palette.json`: names, types and values only, so no Alice code comes into this repository. StoryStage 1 and upstream Alice give the same list.
- **Alice's palette rule, not `ApiCatalog`'s.** Alice shows a public method when its visibility is `PRIME_TIME` **or it has no `@MethodTemplate`** (`MemberTabComposite`). `ApiCatalog.isPrimeTime` requires the annotation, and it walks only the classes a learner meets. So it lists 109 of the 309 members and leaves out 200:
    - 183 with no annotation: the 136 joint getters, 17 accessors on event objects, and 30 others, among them `straightenOutJoints`, `isFacing` and Text's `setValue`;
    - 17 on classes outside its roots: the virtual-reality classes and `SJoint`.

    StoryStage 1's catalog is left as it is, by the owner's decision of 1 Nov 2026.
- **Checked against a compiled Alice.** One CI run compiled StoryStage 1's `core/story-api` with its real `ApiCatalog.java`, and `scripts/AliceCatalogDump.java` wrote `src/alice/compiled-alice.json`. Reflection under the palette rule matches `palette.json` on all 292 members of the `S` classes, details included, and `ApiCatalog` matches the 109 annotated members of the classes it walks. The other 17 members are on event objects, which that run doesn't cover.

**Every one of the 309 is accounted for.** A test fails if a palette member is neither in the catalog nor in section 8. Of them, 136 are joint getters (section 5).

## 1. Classes

<!-- catalog:classes -->
| Class | Extends | From Alice | On screen |
| --- | --- | --- | --- |
| `Thing` | — | `SThing` | anything |
| `Scene` | `Thing` | `SScene` | scene |
| `Ground` | `Thing` | `SGround` | ground |
| `Turnable` | `Thing` | `STurnable` | anything that turns |
| `Joint` | `Turnable` | `SJoint` | joint |
| `MovableTurnable` | `Turnable` | `SMovableTurnable` | anything that moves |
| `Camera` | `MovableTurnable` | `SCamera` | camera |
| `Marker` | `MovableTurnable` | `SMarker`, `SCameraMarker`, `SThingMarker`, `STarget` | marker |
| `Light` | `MovableTurnable` | — | light |
| `Model` | `MovableTurnable` | `SModel` | model |
| `Billboard` | `Model` | `SBillboard` | billboard |
| `Text` | `Model` | `STextModel` | 3D text |
| `JointedModel` | `Model` | `SJointedModel` | model with joints |
| `Prop` | `JointedModel` | `SProp`, `SShape`, `SBox`, `SSphere`, `SCone`, `SCylinder`, `SDisc`, `STorus`, `SAxes` | prop |
| `Transport` | `JointedModel` | `STransport` | transport |
| `Biped` | `JointedModel` | `SBiped` | biped |
| `Quadruped` | `JointedModel` | `SQuadruped` | quadruped |
| `Flyer` | `JointedModel` | `SFlyer` | flyer |
| `Swimmer` | `JointedModel` | `SSwimmer` | swimmer |
| `Slitherer` | `JointedModel` | `SSlitherer` | slitherer |
| `Track` | — | — | track |
<!-- /catalog:classes -->

1. **Names** are Alice's without the `S`, as in WP0.8's `STORY_CLASSES`. `MovableTurnable` and the others keep their Java names here. They never reach the screen: the words are in the last column.
2. **Abstract classes** hold what several classes share. Nothing is made from them directly.
3. **`Text` the class isn't `Text` the type.** `Text` is the type of words (`01-ast.md`), so a variable holding a piece of 3D text has the type `TextModel`. The class keeps its name in `STORY_CLASSES`, in Backstage and in `on`. **S2:** a type reference to one is `{kind: 'story', name: 'TextModel'}`.
4. **A joint turns but doesn't move** (decision 0051), except in a film imported from Alice (decision 0109). Alice's `SJoint` is movable, and her scene editor can save a moved joint. Here `Joint` extends `Turnable`, so `turn`, `roll` and `pointAt` are offered and `move` isn't, because the shared animations, gestures and the stage's `joint` command all work by rotation. `move`, `moveToward` and `moveAwayFrom` are there for imported worlds that have them (`importedOnly`; `25-moved-joints-and-clear-grounds.md`, section 2.4): such a block plays, and can be changed, moved and copied, but no palette, menu or plan offers one. Taking off that mark is all it needs for every film to have them. A joint also has `getWidth`, `getHeight` and `getDepth`.
5. **Shapes are Props.** Alice's box, sphere, cone, cylinder, disc, torus and axes become built-in Props in Backstage, so they can appear on a storyboard (rule 5). **S4:** they need Backstage entries (WP3.4).
6. **Markers** are the camera and object markers of `SceneSetup`. A program can move to them and turn to face them, each by the scene's field of its name and of type `Marker` (`03-production-format.md` section 2, format 1.20.0). Nothing moves a marker while a film plays, and it never acts (section 2a). All of Alice's marker classes and her `STarget` are one `Marker`.
7. **Props and transports** extend `JointedModel` as they do in Alice. They have no joint set of their own, but their moving parts (a propeller, an axle) are the model's own joints (`17-backstage.md`, 2a rule 6).
8. **A learner's own class** extends a concrete class and has all of its blocks (`01-ast.md`).
9. **`Light` is StoryStage's own** (`21-stage-effects.md`, section 5): a light the learner places. It moves, turns and rides on things, and its three values are its own blocks. It isn't a `Model`, as it's never seen: it has no size, paint or opacity, says nothing and makes no effect.
10. **`Track` is StoryStage's own, and extends nothing** (`24-tracks.md`): a line in the scene that things go along. It isn't a `Thing`, so no block or question runs on one, and only `goAlong` takes one. It needs no list of what it can't do, as a marker does (section 2a). Each is a field of its scene, of type `Track`.

### Directions

The contract says a model faces +Z, right-handed with Y up. Alice's forward is -Z. A learner's "left" and "forward" must mean the same in both, so some axes change sign from Alice's. **S3 and S4:** use these, not Alice's. `src/catalog/axes.ts` has them as data, and a test checks them against the right-hand rule.

| Block | Direction | Axis, in the object's own space | Alice's axis |
|---|---|---|---|
| `move` | `left` | +X | -X |
| `move` | `right` | -X | +X |
| `move` | `up`, `down` | +Y, -Y | the same |
| `move` | `forward` | +Z | -Z |
| `move` | `backward` | -Z | +Z |
| `turn` | `left`, `right` | +Y, -Y | the same |
| `turn` | `forward` | +X | -X |
| `turn` | `backward` | -X | +X |
| `roll` | `left` | -Z | +Z |
| `roll` | `right` | +Z | -Z |

## 2. Procedures

Alice's procedures, with her names and parameter names. StoryStage's new blocks are in section 7. Section 9 explains the Runs column.

<!-- catalog:procedures -->
| Class | Block | Parameters | Details | On screen | Runs |
| --- | --- | --- | --- | --- | --- |
| `Thing` | `delay` | `duration: Number` (positiveOrZero) | — | wait {duration} seconds | `runtime` |
| `Thing` | `playAudio` | `audioSource: Audio` | `volume`, `fadeIn`, `fadeOut`, `playFrom`, `playTo` | play {audioSource} | `command:sound` |
| `Turnable` | `turn` | `direction: TurnDirection`, `amount: Number` | `duration`, `animationStyle`, `asSeenBy` | turn {direction} {amount} | `command:rotate` |
| `Turnable` | `roll` | `direction: RollDirection`, `amount: Number` | `duration`, `animationStyle`, `asSeenBy` | roll {direction} {amount} | `command:rotate` |
| `Turnable` | `turnToFace` | `target: Thing` | `duration`, `animationStyle` | turn to face {target} | `command:turnToFace` |
| `Turnable` | `orientToUpright` | — | `duration`, `animationStyle`, `upAsSeenBy` | turn upright | `command:orient` |
| `Turnable` | `pointAt` | `target: Thing` | `duration`, `animationStyle`, `upAsSeenBy` | point at {target} | `command:orient` |
| `Turnable` | `orientTo` | `target: Thing` | `duration`, `animationStyle` | line up with {target} | `command:orient` |
| `MovableTurnable` | `move` | `direction: MoveDirection`, `amount: Number` | `duration`, `animationStyle`, `asSeenBy` | move {direction} {amount} | `command:translate` |
| `MovableTurnable` | `moveToward` | `target: Thing`, `amount: Number` | `duration`, `animationStyle` | move toward {target} by {amount} | `command:moveToward` |
| `MovableTurnable` | `moveAwayFrom` | `target: Thing`, `amount: Number` | `duration`, `animationStyle` | move away from {target} by {amount} | `command:moveToward` |
| `MovableTurnable` | `moveTo` | `target: Thing` | `duration`, `animationStyle`, `pathStyle` | move to {target} | `command:moveTo` |
| `MovableTurnable` | `moveAndOrientTo` | `target: Thing` | `duration`, `animationStyle`, `pathStyle` | move to and line up with {target} | `command:moveAndOrientTo` |
| `MovableTurnable` | `place` | `spatialRelation: SpatialRelation`, `target: Thing` | `duration`, `animationStyle`, `pathStyle`, `alongAxisOffset` | place {spatialRelation} {target} | `command:place` |
| `MovableTurnable` | `setVehicle` | `vehicle: Thing` | — | ride on {vehicle} | `command:vehicle` |
| `Scene` | `setAtmosphereColor` | `color: Color` | `duration`, `animationStyle` | change the sky colour to {color} | `command:atmosphere` |
| `Scene` | `setFromAboveLightColor` | `color: Color` | — | change the light from above to {color} | `command:light` |
| `Scene` | `setFromBelowLightColor` | `color: Color` | — | change the light from below to {color} | `command:light` |
| `Scene` | `setFogDensity` | `density: Number` (portion) | `duration`, `animationStyle` | change the fog to {density} | `command:fog` |
| `Ground` | `setPaint` | `paint: Paint` | `duration`, `animationStyle` | paint {paint} | `command:paint` |
| `Ground` | `setOpacity` | `opacity: Number` (portion) | `duration`, `animationStyle` | change opacity to {opacity} | `command:opacity` |
| `Camera` | `moveAndOrientToAGoodVantagePointOf` | `entity: Thing` | `duration`, `animationStyle` | find a good view of {entity} | `command:moveAndOrientTo` |
| `Camera` | `setVerticalViewingAngle` | `angle: Number` | — | change the viewing angle to {angle} | `command:lens` |
| `Joint` | `move` | `direction: MoveDirection`, `amount: Number` | `duration`, `animationStyle` | move {direction} {amount} (films from Alice only) | `command:jointMove` |
| `Joint` | `moveToward` | `target: Thing`, `amount: Number` | `duration`, `animationStyle` | move toward {target} by {amount} (films from Alice only) | `command:jointMove` |
| `Joint` | `moveAwayFrom` | `target: Thing`, `amount: Number` | `duration`, `animationStyle` | move away from {target} by {amount} (films from Alice only) | `command:jointMove` |
| `Model` | `setPaint` | `paint: Paint` | `duration`, `animationStyle` | paint {paint} | `command:paint` |
| `Model` | `setOpacity` | `opacity: Number` (portion) | `duration`, `animationStyle` | change opacity to {opacity} | `command:opacity` |
| `Model` | `setWidth` | `width: Number` (positive) | `duration`, `animationStyle`, `policy` | change width to {width} | `command:setSize` |
| `Model` | `resizeWidth` | `factor: Number` (positive) | `duration`, `animationStyle`, `isVolumePreserved` | resize width by {factor} | `command:resize` |
| `Model` | `setHeight` | `height: Number` (positive) | `duration`, `animationStyle`, `policy` | change height to {height} | `command:setSize` |
| `Model` | `resizeHeight` | `factor: Number` (positive) | `duration`, `animationStyle`, `isVolumePreserved` | resize height by {factor} | `command:resize` |
| `Model` | `setDepth` | `depth: Number` (positive) | `duration`, `animationStyle`, `policy` | change depth to {depth} | `command:setSize` |
| `Model` | `resizeDepth` | `factor: Number` (positive) | `duration`, `animationStyle`, `isVolumePreserved` | resize depth by {factor} | `command:resize` |
| `Model` | `resize` | `factor: Number` (positive) | `duration`, `animationStyle` | resize by {factor} | `command:resize` |
| `Model` | `say` | `text: Text` | `duration`, `textScale`, `textStyle`, `fontType`, `fontColor`, `bubbleFillColor`, `bubbleOutlineColor`, `bubblePosition` | say {text} | `command:say` |
| `Model` | `think` | `text: Text` | `duration`, `textScale`, `textStyle`, `fontType`, `fontColor`, `bubbleFillColor`, `bubbleOutlineColor`, `bubblePosition` | think {text} | `command:say` |
| `JointedModel` | `straightenOutJoints` | — | `duration`, `animationStyle` | straighten out joints | `command:pose` |
| `Billboard` | `setBackPaint` | `paint: Paint` | `duration`, `animationStyle` | paint the back {paint} | `command:backPaint` |
| `Text` | `setValue` | `text: Text` | — | change the words to {text} | `command:text` |
| `Flyer` | `foldWings` | — | `duration`, `animationStyle` | fold wings | `command:pose` |
| `Flyer` | `spreadWings` | — | `duration`, `animationStyle` | spread wings | `command:pose` |
<!-- /catalog:procedures -->

1. **Units.** Distances and sizes are metres, and turns are whole revolutions: `turn left 0.25` is a quarter turn, as in Alice and in the contract's `rotate`. Durations are seconds; `micros()` turns them into scene time.
2. **Timing.** A procedure takes one second unless `duration` says otherwise, and `duration: 0` is instant. The next statement waits for it to finish, unless it's in "do together".
3. **Relative to what.** `move`, `turn` and `roll` use the object's own axes unless `asSeenBy` says otherwise. `moveToward` and `moveAwayFrom` go in a straight line, worked out when they start.
   - **A move by the object's own axes follows its turns** (the owner's choice, 31 December 2026, in every film). It goes the way the object faces at each moment, as in Alice. So `moveForward` and `turn` together take a curve: 30 m with a quarter turn left ends 19.1 m ahead and 19.1 m to the left. If the turn is shorter, the object curves and then goes straight; if the move is shorter, it curves and then turns on the spot. It's the same for the camera, for blocks side by side in `doTogether`, for a click or a key that turns something already moving, and for a turn by the viewer's own drag.
   - **What counts as a turn:** `turn`, `roll`, `turnToFace`, `pointAt`, `orientTo` and `orientToUpright`. While none of them turns the object, a move is exactly what it was.
   - **What stays straight:** a move `asSeenBy` something else, `moveTo`, `moveToward`, `moveAwayFrom` and `place`. `moveAndOrientTo`, walking, a track and the joystick each have a way of their own, and don't bend a move beside them.
   - **How it's worked out:** from the scene's time alone, in steps of 1/60 of a second from the move's start. So it's the same place played, jumped to or exported, at any frame rate. Alice adds up the frames that she draws, so hers can differ by a hair from one computer to another.
4. **Limits** are in brackets after a parameter: `portion` is 0 to 1, `positive` is above zero, and `positiveOrZero` is zero or more. The rules are Alice's, and `inRange` checks them. Fog follows the contract's 0 to 1, which Alice doesn't check, and `delay` takes no negative time. A value out of range stops the program with a plain-words error at that block (WP6.3).
5. **`delay`** is on `Thing`, as in Alice, and the runtime handles it without the stage.

### 2a. What a marker can do

A marker is a place to go to or face. It never acts, it's never asked a question, and it's never a vehicle (agreed by S1, S6 and S7, 26 December 2026; issue 1393).

1. **Never what acts, or is asked:** no block or question runs on a marker, though the catalogue gives `Marker` `move`, `turn`, `place` and the rest from `MovableTurnable`. That includes `moveWithArrowKeys` and, when it's built, `letViewerMove` (spec 23).
2. **A target for:** `turnToFace`, `pointAt`, `orientTo`, `moveToward`, `moveAwayFrom`, `moveTo`, `moveAndOrientTo`, `place`, `walkTo`, `runTo`, `lookAt`, `reachFor`, `touch` and `focusOn`.
3. **The other thing in two questions:** `getDistanceTo` and `isFacing`. The `isAbove`, `isBehind` and `getDistanceAbove` family needs the other thing's size, so the stage would stop the film.
4. **For `asSeenBy` and `upAsSeenBy`:** yes.
5. **Nowhere else:** not `setVehicle`, `sitOn`, `pickUp`, `putDown`, `moveAndOrientToAGoodVantagePointOf` or `frameShot`; not `isCollidingWith`; not in an event, or in a list of things.
6. **A learner's own input or variable** takes a marker only if its type is `Marker`. Otherwise a marker could act under another name.

**Where it lives:** `canAct(cls)` and `takesMarker(name, param)` (`src/catalog/markers.ts`), and rule 6 in `typeFits`. The program check refuses the rest in plain words, the editors' menus don't offer it, and the Alice import and the Prompter ask the same two.

### 2b. Blocks aimed at a joint, and `place`

The owner's choices of 27 December 2026, in every film (issue 1488).

1. **A block goes to where a joint really is,** such as a raised hand or the head of somebody sitting, with everything that moves it counted: the pose, the animation and every joint above it. This is so for `lookAt`, `moveTo`, `moveToward`, `moveAwayFrom`, `moveAndOrientTo`, `pointAt`, `turnToFace`, `orientTo`, `place`, `walkTo`, `runTo`, `reachFor` and `touch`. Before, they went to where it is at rest.
2. **`orientTo` and `moveAndOrientTo` a joint** face the way the joint faces now, with the turns of the joints above it counted too. A joint counts as facing the way its object faces when it's at rest. `turn` and `roll` on a joint still go by the joint's own axes, as in Alice (section 9, rule 7). So on a joint whose axes are tilted at rest, such as a hand on many models, "forward" for `turn` isn't quite the way something lined up with it faces.
3. **`place` puts two outsides `alongAxisOffset` apart.** The placed thing is measured as it will really face, once any `turn`, `roll`, `orientTo` or `orientToUpright` of its own that starts at the same moment is done, whichever was written first. `place` turns nothing itself.
4. **`place` beside a joint** measures from the skin which that joint moves: a hand's with its fingers, a foot's with its toes, and a head's with its mouth, eyes, ears and horns, but not long hair or a trunk. The two line up middle to middle. A joint that moves no skin is a point.
5. **Which way is "in front of" a joint:** the way its object faces, so "above" a raised hand is up. A head has a front of its own, so there it's the way the head faces.
6. **Only `lookAt`, `reachFor` and `touch` follow a joint that moves.** The others go by where it is as the block starts.
7. **Two people who look at or reach for each other** each go by where the other would be without looking back, or without reaching. Otherwise each would wait for the other.
8. **`walkTo` and `runTo` a joint stop beside whoever it belongs to,** never on them. Somebody who comes to the head of a person lying down stops at the nearest clear place as far from the head as usual. On the way there they may still step over an arm or a leg.
9. **Limits.**
    - An animal moved by its own animation, such as a horse's own walk: the joint is where the learner's turns alone put it, as for particle effects.
    - `pointAt` and `turnToFace` written after a `place` that starts at the same moment aren't counted in rule 3. They go by where the thing will be, so each would wait for the other.
    - `moveTo` a joint goes to the joint itself, so a ball ends partly inside a hand. `place` rests something against it.
10. **As before:** the camera's shots, `moveAndOrientToAGoodVantagePointOf`, `asSeenBy` and the questions in section 3, but for `getDistanceTo`, which measures to where a joint really is.
11. **Three differences from Alice** (S1's choices, 27 and 28 December 2026; S6 found the third by running Alice's own code).
    - `place` beside a joint: Alice goes by the joint's own axes at every joint, so "above" a raised hand can be sideways. Here only the head's turn counts, from the way its object faces.
    - `place` beside a joint: Alice lines the thing up with the joint. Here it's with the middle of the joint's skin.
    - `orientTo` and `moveAndOrientTo` a joint: Alice goes by the joint's own axes, which are tilted at most joints. Here it's by how far the joint has turned from rest, as it was before issue 1488.
12. **Which way a joint points,** for `pointAt` on a joint. A head, and any other joint that isn't in a limb, points the way its object faces at rest. This is so in every film, as rule 1 is: before, it went by the joint's own axes, so most animals' heads missed.
    - A joint in a limb (`inLimb`: an arm, a hand, a leg, a wing, a tail) goes by its own axes, as before, so most hands miss. Turned until its fingers aim, a hand bends further than a wrist can (the owner, 30 December 2026), so that waits for a design of its own.
    - The `drawn` question says where any joint is and which way it points: a limb's points along it, so a hand's is the way of its fingers. Alice's own models are as they were, as their joints were made to point.
13. **A block done by a joint** ("cat's head, turn to face dog"). Both editors have offered every block for turning since joints came in, but until 30 December 2026 only `turn`, `roll` and `pointAt` ran: the other three stopped the film (S6 found it in two games made in Alice). Each now works out one turn for the joint as it starts, by the shortest way, from the way it points (rule 12):
    - `turnToFace` turns it left or right only, as seen from above, so a head that's nodding still nods. `pointAt` looks up or down too.
    - `orientToUpright` brings its up to the scene's, or to `upAsSeenBy`'s.
    - A joint in a limb goes by its own axes in all three, as in Alice, for the reason rule 12 gives. Of 76 worlds made in Alice, one does any of this to a limb, once: it turns a thumb upright. Four do it to heads, 68 times.
    - `orientTo` makes it point as the target does, a target joint by rule 12 too.
    - A joint moves only in a film imported from Alice (section 1, point 4), and a sound it plays is its object's.

## 3. Functions

<!-- catalog:functions -->
| Class | Block | Parameters | Returns | Details | On screen | Runs |
| --- | --- | --- | --- | --- | --- | --- |
| `Thing` | `isCollidingWith` | `other: Thing` | `Boolean` | — | is touching {other} | `query:isColliding` |
| `Thing` | `getVehicle` | — | `Thing` | — | vehicle | `query:vehicle` |
| `Thing` | `getBooleanFromUser` | `message: Text` | `Boolean` | — | ask yes or no: {message} | `runtime` |
| `Thing` | `getStringFromUser` | `message: Text` | `Text` | — | ask for words: {message} | `runtime` |
| `Thing` | `getDoubleFromUser` | `message: Text` | `Number` | — | ask for a number: {message} | `runtime` |
| `Thing` | `getIntegerFromUser` | `message: Text` | `WholeNumber` | — | ask for a whole number: {message} | `runtime` |
| `Turnable` | `isFacing` | `other: Thing` | `Boolean` | — | is facing {other} | `query:transform` |
| `Turnable` | `getDistanceTo` | `other: Thing` | `Number` | — | distance to {other} | `query:distance` |
| `Turnable` | `getDistanceAbove` | `other: Thing` | `Number` | `asSeenBy` | distance above {other} | `query:transform` |
| `Turnable` | `isAbove` | `other: Thing` | `Boolean` | `asSeenBy` | is above {other} | `query:transform` |
| `Turnable` | `getDistanceBelow` | `other: Thing` | `Number` | `asSeenBy` | distance below {other} | `query:transform` |
| `Turnable` | `isBelow` | `other: Thing` | `Boolean` | `asSeenBy` | is below {other} | `query:transform` |
| `Turnable` | `getDistanceToTheRightOf` | `other: Thing` | `Number` | `asSeenBy` | distance to the right of {other} | `query:transform` |
| `Turnable` | `isToTheRightOf` | `other: Thing` | `Boolean` | `asSeenBy` | is to the right of {other} | `query:transform` |
| `Turnable` | `getDistanceToTheLeftOf` | `other: Thing` | `Number` | `asSeenBy` | distance to the left of {other} | `query:transform` |
| `Turnable` | `isToTheLeftOf` | `other: Thing` | `Boolean` | `asSeenBy` | is to the left of {other} | `query:transform` |
| `Turnable` | `getDistanceInFrontOf` | `other: Thing` | `Number` | `asSeenBy` | distance in front of {other} | `query:transform` |
| `Turnable` | `isInFrontOf` | `other: Thing` | `Boolean` | `asSeenBy` | is in front of {other} | `query:transform` |
| `Turnable` | `getDistanceBehind` | `other: Thing` | `Number` | `asSeenBy` | distance behind {other} | `query:transform` |
| `Turnable` | `isBehind` | `other: Thing` | `Boolean` | `asSeenBy` | is behind {other} | `query:transform` |
| `Scene` | `getAtmosphereColor` | — | `Color` | — | sky colour | `query:sceneLook` |
| `Scene` | `getFromAboveLightColor` | — | `Color` | — | light from above | `query:sceneLook` |
| `Scene` | `getFromBelowLightColor` | — | `Color` | — | light from below | `query:sceneLook` |
| `Scene` | `getFogDensity` | — | `Number` | — | how thick the fog is | `query:sceneLook` |
| `Ground` | `getPaint` | — | `Paint` | — | paint | `query:look` |
| `Ground` | `getOpacity` | — | `Number` | — | opacity | `query:look` |
| `Camera` | `getVerticalViewingAngle` | — | `Number` | — | viewing angle | `query:lens` |
| `Joint` | `getWidth` | — | `Number` | — | width | `query:size` |
| `Joint` | `getHeight` | — | `Number` | — | height | `query:size` |
| `Joint` | `getDepth` | — | `Number` | — | depth | `query:size` |
| `Model` | `getPaint` | — | `Paint` | — | paint | `query:look` |
| `Model` | `getOpacity` | — | `Number` | — | opacity | `query:look` |
| `Model` | `getWidth` | — | `Number` | — | width | `query:size` |
| `Model` | `getHeight` | — | `Number` | — | height | `query:size` |
| `Model` | `getDepth` | — | `Number` | — | depth | `query:size` |
| `JointedModel` | `getJoint` | `joint: JointId` | `Joint` | — | ’s {joint} | `runtime` |
| `JointedModel` | `getJointChain` | `chain: JointChain` | `Joint[]` | — | all of the {chain} | `runtime` |
| `Billboard` | `getBackPaint` | — | `Paint` | — | back paint | `query:look` |
| `Text` | `getValue` | — | `Text` | — | words | `query:look` |
<!-- /catalog:functions -->

1. **The five "ask" functions** (`getBooleanFromUser` and the others; `getChoiceFromUser` is StoryStage's own, spec 22 section 7.1) stop the program and ask the viewer ([spec 22](22-games-and-rides.md), section 7; WP27.6). Both editors offer them, in "ask the audience", but none can go in an event's own values, such as a timer's seconds: those are read once, before the scene starts, and an empty answer there would be a timer of 0 seconds, which stops the film (`questionInEvent`, section 9a). In a linear film and in an export, with nobody to ask, they give `false`, empty text or `0` (decision 0097; spec 03 section 1.8).
   - **`getChoiceFromUser(message, choices)`** gives the words of the choice made. The program check refuses fewer than 2 choices or more than 6, an empty one, one over 40 characters, and two that read the same, where they're written in the block (`choicesProblem`, `CHOICES`). It can't see a list worked out as the film plays, so what plays it asks `choicesToShow`, which shows a repeated choice once and stops the film for the rest (spec 22, section 7.1).
   - **Compared with words,** its answer's menu starts with its choices, whether it's the question itself that's compared or a variable holding its answer, so a typing slip can't make an "if" that's never true. Other words can still be typed.
2. **`isAbove` and its family** compare positions along an axis of `asSeenBy`, which by default is the object itself. The runtime works them out from `transform` queries, so they need nothing new from the stage.
3. **A joint in a question:** `getDistanceTo` and `isFacing` can be asked of a joint, or about one, by where it really is ("cat distance to dog's right hand"). The other questions about where things are can't yet, though both editors let a joint be put in them: they stop the film at the block.

### 3a. Values

<!-- catalog:values -->
| Type | Values | Origin |
| --- | --- | --- |
| `AnimationStyle` | beginAndEndGently, beginGentlyAndEndAbruptly, beginAbruptlyAndEndGently, beginAndEndAbruptly | Alice |
| `BubblePosition` | automatic, left, center, right | Alice |
| `Color` | black, blue, cyan, darkGray, gray, green, lightGray, magenta, orange, pink, red, white, yellow, lightBlue, darkBlue, purple, brown | Alice |
| `HeldKeyPolicy` | fireMultiple, fireOnceOnPress, fireOnceOnRelease | Alice |
| `MoveDirection` | left, right, up, down, forward, backward | Alice |
| `MultipleEventPolicy` | enqueue, ignore, combine | Alice |
| `PathStyle` | beeLine, smooth | Alice |
| `RollDirection` | left, right | Alice |
| `SetDimensionPolicy` | preserveVolume, preserveAspectRatio, preserveNothing | Alice |
| `SpatialRelation` | leftOf, rightOf, above, below, inFrontOf, behind | Alice |
| `TextFont` | default, serif, sansSerif, monospaced | Alice |
| `TextStyle` | plain, bold, italic | Alice |
| `TurnDirection` | left, right, forward, backward | Alice |
| `Key` | a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p, q, r, s, t, u, v, w, x, y, z, digit0, digit1, digit2, digit3, digit4, digit5, digit6, digit7, digit8, digit9, left, right, up, down, space, enter, tab, backSpace, escape, shift, control, alt, comma, period, minus, equals, slash, semicolon, quote | Alice |
| `ShotType` | wide, medium, closeUp, overTheShoulder, follow, twoShot | StoryStage |
| `Gesture` | wave, nod, shrug, clap, point | StoryStage |
| `Expression` | neutral, happy, sad, angry, surprised, relaxed, blink | StoryStage |
| `SceneEdge` | left, right, back, front | StoryStage |
| `JointChain` | neck, tail | StoryStage |
| `Way` | usual, briskly, slowly, sneaking, crawling, backwards, sidewaysLeft, sidewaysRight | StoryStage |
| `BodyMove` | jump, longJump, dodgeForward, dodgeBackward, dodgeLeft, dodgeRight, pushUps, sitUps, chop, dig, hammer, pickaxe, saw, workA, workB, workC, fishingCast, fishingWait, fishingBite, fishingTug, fishingReel, fishingStruggle, fishingCatch, appearFromAir, appearFromGround, throw, useItem, holdA, holdB, holdC | StoryStage |
| `TrackDirection` | forwards, backwards | StoryStage |
| `JoystickButton` | button1, button2 | StoryStage |
| `ParticleEffect` | smoke, sparkles, snow, embers, splash, bubbles | StoryStage |
| `Weather` | clear, rain, snow, embers, sparkles, bubbles | StoryStage |
| `ColorLook` | natural, blackAndWhite, sepia, night, warm, cool | StoryStage |
| `ModelPaint` | original | StoryStage |
<!-- /catalog:values -->

- **Names** are Alice's constants in camel case, as `ANIMATION_STYLES` already are: `IN_FRONT_OF` is `inFrontOf`. **S2:** in the AST an `enum` node is `{type: 'MoveDirection', value: 'forward'}`. There's no type called `Direction`, because Alice has three, and they differ.
- **`Paint`** is a `Color`, a `#rrggbb` colour (as the contract's `SceneObjectSetup.paint` allows), a Backstage surface or `ModelPaint.original`.
- **`ModelPaint.original`** ("original colours"; the owner, 24 Dec 2026) takes the paint off, back to the colours the model was made with. It's a type of its own, so that the sky, lights and bubbles never offer it. `Color.white` paints a model white. `getPaint` answers `ModelPaint.original` for something unpainted.
- **In a program,** a `Color` or a `ModelPaint` is an `enum` node. `Paint` beyond that, `Audio`, `SceneId` and `AnimationClip` are `text`, because `01-ast.md` keeps `enum` values to plain names, which a colour or a Backstage id isn't. `JointId` is the one reference that's an `enum` node (section 5).
- **A colour read with a question may have no name.** `getAtmosphereColor`, the scene's two lights and a light's `getColor` then give `#rrggbb`, and the blocks that set those colours take it back.
- **A colour with no name can be written in a program too,** as `text`, `#rrggbb`, wherever a `Color` goes (`isMixedColour`; 1 January 2027). A film imported from Alice has them, as Alice lets people mix a colour by its numbers. The program check takes one where a colour is wanted, and any other words there are still refused. Both editors show it by the nearest named colour, "mixed blue (#3A7BD5)" (`mixedColourInFull`), with ▾ for the named ones; a learner can set one by its code too, "Type a colour code…" (spec 14, section 2.3). The nearest goes by family first, then by how light or pale it is, so a mid green is green and not dark grey (`colourNamed`).
- **`Color` keeps Alice's spelling in its ids.** The words on screen are British: `darkGray` shows as "dark grey".
- **`Key`** keeps the letters, digits, arrows and common keys.

## 4. Details

Details are Alice's optional keyword arguments, the "add detail" of both editors. In the AST they're the `details` of a call (`01-ast.md`).

<!-- catalog:details -->
| Detail | Type | Default | Limit | On screen |
| --- | --- | --- | --- | --- |
| `duration` | `Number` | `1` | positiveOrZero | how long |
| `animationStyle` | `AnimationStyle` | `beginAndEndGently` | — | how it starts and ends |
| `asSeenBy` | `Thing` | the object itself | — | as seen by |
| `pathStyle` | `PathStyle` | `beeLine` | — | path |
| `alongAxisOffset` | `Number` | `0` | — | gap |
| `upAsSeenBy` | `Thing` | the scene | — | which way is up |
| `isVolumePreserved` | `Boolean` | `true` | — | keep the same volume |
| `policy` | `SetDimensionPolicy` | `preserveAspectRatio` | — | keep its shape |
| `textScale` | `Number` | `1` | positive | text size |
| `textStyle` | `TextStyle` | `plain` | — | text style |
| `fontType` | `TextFont` | `default` | — | font |
| `fontColor` | `Color` | `black` | — | text colour |
| `bubbleFillColor` | `Color` | `white` | — | bubble colour |
| `bubbleOutlineColor` | `Color` | `white` | — | bubble outline |
| `bubblePosition` | `BubblePosition` | `automatic` | — | bubble position |
| `heldKeyPolicy` | `HeldKeyPolicy` | `fireMultiple` | — | when the key is held |
| `keys` | `Key[]` | every key the event is for | — | which keys |
| `multipleEventPolicy` | `MultipleEventPolicy` | `ignore` | — | if it happens again while running |
| `way` | `Way` | `usual` | — | how |
| `keepGoingFor` | `Number` | once | positive | keep going for |
| `effectSize` | `Number` | `1` | positive | how big |
| `effectColor` | `Color` | the effect’s own | — | colour |
| `heaviness` | `Number` | `0.5` | portion | how heavy |
| `blur` | `Number` | `0.5` | portion | how blurry the rest is |
| `volume` | `Number` | `1` | portion | how loud |
| `fadeIn` | `Number` | `0` | positiveOrZero | fade in for |
| `fadeOut` | `Number` | `0` | positiveOrZero | fade out for |
| `playFrom` | `Number` | `0` | positiveOrZero | play from |
| `playTo` | `Number` | the sound’s end | positive | play to |
| `speed` | `Number` | its own walk, or 2 metres a second for anything that has none | positive | how fast |
| `trackDirection` | `TrackDirection` | `forwards` | — | which way |
| `laps` | `Number` | `1` | positive | how many times round |
| `faceAlong` | `Boolean` | `true` | — | face along the track |
| `buttonWords` | `Text` | its number | — | words on the button |
| `setOfVisuals` | `Thing[]` | every object | — | which objects |
| `line` | `LineId` | words the script doesn’t have | — | script line |
<!-- /catalog:details -->

1. **Each block lists its own** in sections 2 and 3, as Alice does. A test checks them against her detail lists, so `say` has no `animationStyle` and `moveToward` no `pathStyle`, for example.
2. **Defaults are Alice's,** read from her source. `upAsSeenBy` and `asSeenBy` have no value, because the default depends on the block.
3. **`setFromAboveLightColor` and `setFromBelowLightColor` have no details.** Alice's `Duration` still lists the older `SetAmbientLightColor`, so these two always take the default one second. They stay that way so imported worlds behave the same.
4. **A smooth path curves out the way the object faces.** With `pathStyle` set to `smooth`, a move follows a curve that leaves the way the object faces and arrives the way it ends up facing (`moveAndOrientTo`) or the way it travels, as in Alice. An object already facing where it goes moves straight. One facing straight away from it first backs away about a fifteenth of the way before it turns, which can surprise a learner.
5. **A move plays once unless it's kept going** (`doMove`'s `keepGoingFor`, the owner's KayKit moves of 17 Dec 2026). Without it, a move plays one time through at its own pace, so a carry ("carry in front (1)") lasts about a second and is then let go. To carry something, chop or reel in for longer, add "keep going for" with the number of seconds: a move that can keep going repeats at its own pace for that long. A move that can't keep going, such as a jump, plays once, over the time given.

## 5. Joints

The joints themselves are in the joint map: `packages/backstage/src/joints.ts` and `17-backstage.md`, section 2a. `story-api` can't import it, because `backstage` depends on `story-api`, so this section sets the rules and the map sets the names.

1. **One function, not 136.** Alice has a getter per joint per class (`getLeftElbow`). Here every jointed class has `getJoint(joint)`, whose value is a joint id from the map. In the AST it's a `functionCall` whose `joint` argument is an `enum` node of type `JointId`. Alice's arrays (`getTailArray`, `getNeckArray`) become `getJointChain(chain)`.
2. **Ids are the map's, words are the map's.** `leftLowerArm` shows as "left elbow". The Story API's metadata never lists joints, so a new joint in the map needs no change here.
3. **Which joints a model has depends on the model,** so the type system can't say. The program check asks the manifest (`joints` in `backstage.json`) and refuses a joint the model doesn't have.
4. **The Prompter** writes a joint as `cat.getJoint(leftLowerArm)`. This settles spec 04, section 3's "a joint in the catalog's form".
5. **The `.a3p` import** (WP9.2) turns `getLeftElbow` into its Alice joint name (`LEFT_ELBOW`) and then uses `jointFromAlice` from the map.
6. **A joint can be a target.** `moveTo(cat.getJoint(head))` and `turnToFace` work as in Alice, which the stage contract doesn't allow yet (section 9).

## 6. Events

An event kind is the `event` of a `listener` in the AST.

<!-- catalog:events -->
| Event | Needs | Gives the handler | Details | From | On screen |
| --- | --- | --- | --- | --- | --- |
| `sceneStart` | — | — | — | `runtime` | when the scene starts |
| `clickOnScreen` | — | `x: Number`, `y: Number` | `multipleEventPolicy` | `click` | when the screen is clicked |
| `clickOnObject` | — | `model: Model`, `x: Number`, `y: Number` | `setOfVisuals`, `multipleEventPolicy` | `click` | when an object is clicked |
| `keyPress` | — | `key: Key` | `keys`, `heldKeyPolicy`, `multipleEventPolicy` | `key` | when a key is pressed |
| `arrowKeyPress` | — | `moveDirection: MoveDirection`, `turnDirection: TurnDirection` | `keys`, `heldKeyPolicy`, `multipleEventPolicy` | `key` | when an arrow key is pressed |
| `numberKeyPress` | — | `number: WholeNumber` | `keys`, `heldKeyPolicy`, `multipleEventPolicy` | `key` | when a number key is pressed |
| `moveWithArrowKeys` | `object: MovableTurnable` | — | — | `key` | move {object} with the arrow keys |
| `steerWithJoystick` | `object: MovableTurnable` | — | `speed` | `steer` | steer {object} with the joystick |
| `buttonPress` | `button: JoystickButton` | — | `buttonWords`, `heldKeyPolicy` (`fireOnceOnPress`), `multipleEventPolicy` | `button` | when {button} is pressed |
| `letViewerMove` | `objects: Model[]` | — | — | `drag` | let the viewer move {objects} |
| `droppedOn` | `objects: Model[]`, `onto: Model[]` | `object: Model`, `target: Model` | `multipleEventPolicy` (`enqueue`) | `dropped` | when {objects} is dropped on {onto} |
| `timer` | `seconds: Number` | `seconds: Number` | `multipleEventPolicy` | `runtime` | every {seconds} seconds |
| `collisionStart` | `setA: Thing[]`, `setB: Thing[]` | `a: Thing`, `b: Thing` | `multipleEventPolicy` | `collisionStart` | when {setA} touches {setB} |
| `collisionEnd` | `setA: Thing[]`, `setB: Thing[]` | `a: Thing`, `b: Thing` | `multipleEventPolicy` | `collisionEnd` | when {setA} stops touching {setB} |
| `proximityEnter` | `setA: Thing[]`, `setB: Thing[]`, `distance: Number` | `a: Thing`, `b: Thing` | `multipleEventPolicy` | `proximityEnter` | when {setA} gets within {distance} of {setB} |
| `proximityExit` | `setA: Thing[]`, `setB: Thing[]`, `distance: Number` | `a: Thing`, `b: Thing` | `multipleEventPolicy` | `proximityExit` | when {setA} gets further than {distance} from {setB} |
| `viewEnter` | `set: Model[]` | `model: Model` | `multipleEventPolicy` | `viewEnter` | when {set} comes into shot |
| `viewExit` | `set: Model[]` | `model: Model` | `multipleEventPolicy` | `viewExit` | when {set} leaves shot |
<!-- /catalog:events -->

1. **Named values, not an event object.** Alice's handler receives an `event` and calls accessors on it (`event.getModelAtMouseLocation()`). Here the handler receives what it needs by name (`model`), which is the listener's `params` in the AST. It reads better on a tile and needs no event class. The accessors are mapped one for one, and the `.a3p` import uses that mapping.
2. **Needs** is the listener's `args`. A `listener` must have values for these in the AST before it can run.
3. **`timer` always has a number of seconds.** Alice's "as often as possible" can't work with the time-slice budget (WP6.3).
4. **`multipleEventPolicy`** says what happens if the event fires again while its handler is running. The default, as in Alice, is to ignore it, except for `droppedOn`, where it waits its turn (`enqueue`): the table gives an event's own default in brackets after the detail (`EventDef.defaults`, read with `eventDefault`).
5. **`viewEnter` and `viewExit`** fire when a model comes into or leaves the camera's view. They're additions to workplan 6.2 (decision 0051). Like `isVisible`, they use the stage's view test, and their cost isn't measured yet, so rule 6 applies.
   - A model counts as in view if any of it could be, by a ball round it as it stands. So the event can fire a little early.
   - Somebody who sits, lies, falls or leans over is looked for where their body is, not where they stood. Someone in the picture stays in it until they're clearly out, so an arm swinging over the edge as they lie down seldom fires the event twice. A body that moves right across the very edge can still fire it again.
   - Touching, and coming near (`collisionStart`, `proximityEnter`), still go by the model as it stands.

**The joystick and its two buttons (S6, 28 Dec 2026; [spec 22](22-games-and-rides.md), section 5.2).** Both editors and the Prompter offer `steerWithJoystick` and `buttonPress` (`OFFERED_EVENTS`, one list for all three), since the runtime and the stage run them (S2, 30 Dec 2026). What's particular to them:
- **Which button, and the words on it, are fixed before the scene starts,** as its strip is drawn first. The check refuses a value that would be worked out as the scene plays, and the menus don't offer one.
- **The words** are 12 characters at most, spaces at the ends not counted (`buttonWordsFit`), and none means the button's number. If two events in a scene put different words on one button, the first event's show (`wordsOnButtons`), and both editors say so beside the other.
- **`buttonPress` and not `controlButtonPress`:** `Key` has `control`, the Ctrl key.

### 6a. Which keys (approved, 23 Nov 2026)

**The owner approved this in #659. The Story API's part is built (Story API 0.12.0):** the detail, each event's own keys (`EventDef.keys`), the check, the words, and Tiles' pills and choices. **The runtime is built (S2, 26 Nov 2026):** a key listener runs only for a key in its list, and never for an empty one. Blocks is built (S5, #672 and #675), and the Prompter (S7, #703): "When I press space" builds a listener for space only. Nothing in this section is still to build. The owner asked for this spec on 22 Nov 2026, after S7 found that a plan step "When I press space" builds a listener that runs for every key. `keyPress`, `arrowKeyPress` and `numberKeyPress` have nothing that says which key. Today only an `if` on the handler's `key` narrows one, as in Alice (`if event.isKey(Key.SPACE)`), and a plan can't build that.

**The proposal:** a detail, `keys`, as `setOfVisuals` says which objects a click is about.

| Detail | Type | Default | On | On screen |
| --- | --- | --- | --- | --- |
| `keys` | `Key[]` | every key the event is for | `keyPress`, `arrowKeyPress`, `numberKeyPress` | which keys |

1. **The listener runs only for a key in the list.** Without the detail it runs for every key the event is for, as now, so no film changes. An empty list holds no key, so the listener never runs, as an empty `setOfVisuals` never matches. The editors never make one: keys are chosen one at a time, and taking the last out takes the detail out (spec 14, section 2.3, item 5; the owner, 24 Nov 2026). One from elsewhere reads as the event, "when an arrow key is pressed", and the program check marks it: "No keys chosen, so this never runs. Choose one, or take the setting out." (`noKeysChosen`).
2. **Each event takes only its own keys.** `arrowKeyPress` takes `up`, `down`, `left` and `right`, and `numberKeyPress` takes `digit0` to `digit9`. `keyPress` takes any `Key`. The catalogue lists them on the event (`keys`), the program check (section 9a) refuses another, such as `a` on an arrow listener ("That key isn’t one this event is for. Choose another one."), and Tiles offers only the event's own.
3. **`heldKeyPolicy` and `multipleEventPolicy` work as now,** for each key in the list. A key held down repeats, a release fires on release, and so on.
4. **The handler is given what it's given now:** `key`, the directions, or `number`. With several keys, it can still tell which was pressed.
5. **The words** follow a click's (spec 14, section 3a):

    | Listener | Reads |
    | --- | --- |
    | `keyPress` with `keys` [`space`] | when space bar is pressed |
    | `keyPress` with `keys` [`w`, `up`] | when W or up arrow is pressed |
    | `arrowKeyPress` with `keys` [`left`] | when left arrow is pressed |
    | `numberKeyPress` with `keys` [`digit3`] | when number key 3 is pressed |
    | any of the three without `keys` | as now: "when a key is pressed" |
    | any of the three with an empty list | as without it, and marked by the check (rule 1) |

    Each key reads by its `value.Key.*` words. In Tiles, each key is a pill of its own, with "or ▾" after the last to add another.
6. **The text views** write the detail as any other: `when keyPress(keys=[Key.space]):`.

**Why a detail, and why a list:**
- **A detail rather than a value it needs:** a listener for any key stays possible and is still the default, and every film already made means what it did.
- **One name on all three events:** the runtime, the check, the words and the Prompter each handle `keys` once.
- **A list rather than one key:** "W or up arrow" is common in games, and a list costs nothing more.
- **Alice has no such setting.** It's StoryStage's own, as `viewEnter` is (section 6, rule 5).

**What doesn't change:** the AST, since `details` already holds any catalogue detail; the production format; and the stage contract, which already reports each key by name.

**Not in this proposal:**
- **Alice import** keeps a handler's `if event.isKey(…)` as a comparison with the key the event gives (spec 19, section 6). Lifting a handler whose whole body is such an `if` into `keys` could come later.
- **Export to Alice** (`.a3c`, the next version) would write `keys` back as that `if`.

**Who does what, once approved:**

| Who | What |
| --- | --- |
| S6 | The detail in the catalogue, the check (rule 2), the words and Tiles' pills, this section's tables made from the catalogue, and the Story API's version |
| S2 | The runtime: `keyed` in `packages/runtime/src/events.ts` fires only for listed keys |
| S5 | Blocks shows the detail as it shows `setOfVisuals`, with the Key choices for that event |
| S7 | The Prompter writes `keys` from a when step's key, and Plan only ticks by it (spec 04) |

**Done when:**
1. Unit tests cover each rule: the default, a list, an empty list, the check's refusal, each event's own keys, and the words.
2. The runtime runs a `keys` listener for a listed key and not for another, under each `heldKeyPolicy`.
3. A plan step "When I press space" builds a listener that runs for space only.

## 7. New StoryStage blocks

Added by the workplan. S3 builds them (4.4 to 4.6, 4.10), so their parameters may be refined with S3 when the machinery exists. Their names are settled now so that the Prompter's catalog and the editors can rely on them.

<!-- catalog:added -->
| Class | Block | Parameters | Details | Task | On screen | Runs |
| --- | --- | --- | --- | --- | --- | --- |
| `Thing` | `getChoiceFromUser` | `message: Text`, `choices: Text[]` | — | 27.6 | ask to choose: {message} from {choices} | `runtime` |
| `MovableTurnable` | `goAlong` | `track: Track` | `speed`, `duration`, `trackDirection`, `laps`, `faceAlong`, `animationStyle` | 27.3 | go along {track} | `command:goAlong` |
| `Scene` | `setWeather` | `weather: Weather` | `duration`, `animationStyle`, `heaviness` | 26.4 | change the weather to {weather} | `command:weather` |
| `Scene` | `goToScene` | `scene: SceneId` | — | 4.4 | go to {scene} | `runtime` |
| `Scene` | `fadeToBlack` | — | `duration` | 4.4 | fade to black | `runtime` |
| `Scene` | `crossfade` | `scene: SceneId` | `duration` | 4.4 | crossfade to {scene} | `runtime` |
| `Scene` | `getRandomWholeNumber` | `a: WholeNumber`, `b: WholeNumber` | — | 4.10 | random whole number from {a} to {b} | `runtime` |
| `Camera` | `frameShot` | `shot: ShotType`, `targets: Thing[]` | `duration`, `animationStyle` | 4.10 | frame a {shot} of {targets} | `command:shot` |
| `Camera` | `focusOn` | `target: Thing` | `duration`, `animationStyle`, `blur` | 26.6 | focus on {target} | `command:focus` |
| `Camera` | `focusOnEverything` | — | `duration`, `animationStyle` | 26.6 | focus on everything | `command:focus` |
| `Camera` | `setColorLook` | `look: ColorLook` | `duration`, `animationStyle` | 26.6 | change the film colours to {look} | `command:colourLook` |
| `Camera` | `setDarkCorners` | `amount: Number` (portion) | `duration`, `animationStyle` | 26.6 | change the dark corners to {amount} | `command:darkCorners` |
| `Camera` | `setSunFlare` | `amount: Number` (portion) | `duration`, `animationStyle` | 26.6 | change the sun flare to {amount} | `command:sunFlare` |
| `Joint` | `makeEffect` | `effect: ParticleEffect` | `effectSize`, `effectColor`, `keepGoingFor` | 26.4 | make {effect} | `command:effect` |
| `Model` | `speakLine` | `text: Text` | `duration`, `line` | 4.4 | speak line {text} | `command:say` |
| `Model` | `makeEffect` | `effect: ParticleEffect` | `effectSize`, `effectColor`, `keepGoingFor` | 26.4 | make {effect} | `command:effect` |
| `JointedModel` | `playAnimation` | `clip: AnimationClip` | — | 4.6 | play animation {clip} | `command:clip` |
| `Light` | `getBrightness` | — | — | 26.5 | brightness | `query:lamp` |
| `Light` | `setBrightness` | `brightness: Number` (portion) | `duration`, `animationStyle` | 26.5 | change brightness to {brightness} | `command:lamp` |
| `Light` | `getColor` | — | — | 26.5 | colour | `query:lamp` |
| `Light` | `setColor` | `color: Color` | `duration`, `animationStyle` | 26.5 | change colour to {color} | `command:lamp` |
| `Light` | `getReach` | — | — | 26.5 | reach | `query:lamp` |
| `Light` | `setReach` | `reach: Number` (positive) | `duration`, `animationStyle` | 26.5 | change reach to {reach} | `command:lamp` |
| `Biped` | `walkTo` | `target: Thing` | `way` | 4.5 | walk to {target} | `command:walk` |
| `Biped` | `runTo` | `target: Thing` | `way` | 4.5 | run to {target} | `command:walk` |
| `Biped` | `sitOn` | `target: Thing` | — | 4.5 | sit on {target} | `command:posture` |
| `Biped` | `standUp` | — | — | 4.5 | stand up | `command:posture` |
| `Biped` | `lieDown` | — | — | 4.5 | lie down | `command:posture` |
| `Biped` | `fall` | — | — | 4.5 | fall | `command:posture` |
| `Biped` | `touch` | `target: Thing` | — | 4.5 | touch {target} | `command:reach` |
| `Biped` | `reachFor` | `target: Thing` | — | 4.5 | reach for {target} | `command:reach` |
| `Biped` | `pickUp` | `target: Thing` | — | 4.5 | pick up {target} | `command:pickUp` |
| `Biped` | `putDown` | `target: Thing` | — | 4.5 | put down {target} | `command:putDown` |
| `Biped` | `enterFrom` | `edge: SceneEdge` | `way` | 4.5 | enter from {edge} | `command:enter` |
| `Biped` | `exitTo` | `edge: SceneEdge` | `way` | 4.5 | exit to {edge} | `command:walk` |
| `Biped` | `doMove` | `move: BodyMove` | `keepGoingFor` | 4.6 | {move} | `command:clip` |
| `Biped` | `gesture` | `gesture: Gesture` | — | 4.6 | gesture {gesture} | `command:gesture` |
| `Biped` | `showExpression` | `expression: Expression` | — | 4.6 | look {expression} | `command:expression` |
| `Biped` | `lookAt` | `target: Thing` | — | 4.6 | look at {target} | `command:lookAt` |
| `Quadruped` | `walkTo` | `target: Thing` | — | 4.5 | walk to {target} | `command:walk` |
| `Quadruped` | `runTo` | `target: Thing` | — | 4.5 | run to {target} | `command:walk` |
| `Quadruped` | `enterFrom` | `edge: SceneEdge` | — | 4.5 | enter from {edge} | `command:enter` |
| `Quadruped` | `exitTo` | `edge: SceneEdge` | — | 4.5 | exit to {edge} | `command:walk` |
| `Flyer` | `walkTo` | `target: Thing` | — | 4.5 | go to {target} | `command:walk` |
| `Flyer` | `runTo` | `target: Thing` | — | 4.5 | go fast to {target} | `command:walk` |
| `Flyer` | `enterFrom` | `edge: SceneEdge` | — | 4.5 | enter from {edge} | `command:enter` |
| `Flyer` | `exitTo` | `edge: SceneEdge` | — | 4.5 | exit to {edge} | `command:walk` |
| `Swimmer` | `walkTo` | `target: Thing` | — | 4.5 | swim to {target} | `command:walk` |
| `Swimmer` | `runTo` | `target: Thing` | — | 4.5 | swim fast to {target} | `command:walk` |
| `Swimmer` | `enterFrom` | `edge: SceneEdge` | — | 4.5 | enter from {edge} | `command:enter` |
| `Swimmer` | `exitTo` | `edge: SceneEdge` | — | 4.5 | exit to {edge} | `command:walk` |
| `Slitherer` | `walkTo` | `target: Thing` | — | 4.5 | slither to {target} | `command:walk` |
| `Slitherer` | `runTo` | `target: Thing` | — | 4.5 | slither fast to {target} | `command:walk` |
| `Slitherer` | `enterFrom` | `edge: SceneEdge` | — | 4.5 | enter from {edge} | `command:enter` |
| `Slitherer` | `exitTo` | `edge: SceneEdge` | — | 4.5 | exit to {edge} | `command:walk` |
<!-- /catalog:added -->

1. **Alice's hidden blocks return.** `walkTo`, `touch` and `reachFor` exist in Alice, hidden and unfinished, and aren't on her palette. They're added here as new blocks, so they aren't listed as Alice's.
2. **`Biped` first, then every animal gets about** (the owner, 25 Dec 2026).
   - The character actions need a walk cycle, IK and the shared animation library, which are authored against humanoid bones (4.6). So sitting, reaching, moves, gestures and faces stay with `Biped`.
   - `walkTo`, `runTo`, `enterFrom` and `exitTo` are also on `Quadruped`, `Flyer`, `Swimmer` and `Slitherer`. They send the same stage commands. The stage uses the model's own walk, or works out its steps from its joints. A bee flies and a fish swims, at the height it started from. An animal with wings and legs walks on the ground and flies when it starts well above it, a four-legged dragon included (the owner, 25 Dec 2026, #1341). It flies on `moveTo`, `move` and the other moves too, if it's that high up or the move takes it up or down by more than its legs are long (issue 1477). The frog hops. A model with none of these glides.
   - Animals have no `way`, because sneaking, crawling and the others are clips for a person's body.
   - `Transport` has none of them: a car doesn't walk.
   - The names are the same in code for every class. The words fit the animal: a fish's `walkTo` reads "swim to", a snake's "slither to", and a flyer's "go to", because a duck walks and a butterfly flies (the owner, 25 Dec 2026).
3. **`goAlong` (`24-tracks.md`, section 3)** goes along one of the scene's tracks.
   - **`speed` or `duration`, never both** (`notWith` in `DETAILS`, `clashOf`). The menus stop offering one once the other is there, and the program check refuses a film that has both.
   - **Two details left out mean something else on this block** (`leftOut`): with no `duration`, the time is worked out from the speed; with no `animationStyle`, the speed is steady.
   - **Laps on an open track** are for the check that can see the scene's set-up, as a program doesn't know whether a track is looped.
   - **`trackDirection`,** not `direction`, as details share one list for every block.
4. **`speakLine` takes words,** which come from a script line. The link to a line id belongs to WP14.3 and the production format.

## 8. Dropped from Alice

Everything in Alice's palette that StoryStage 2 doesn't keep. The `.a3p` import (WP9.2) reports each of these in plain words when a world uses one.

<!-- catalog:dropped -->
| Dropped | Why |
| --- | --- |
| `SVRUser.*`, `SVRHeadset.*`, `SCamera.getLeftHand`, `SCamera.getRightHand` | Virtual reality isn’t in the first release. AR is its own work (WP21, WP22). |
| `SCone.*`, `SCylinder.*`, `SDisc.*`, `SSphere.*`, `STorus.*` | Shapes are Props now, so they use width, height and depth like every other model. |
| `SCamera.getFarClippingPlaneDistance`, `SCamera.setFarClippingPlaneDistance`, `SCamera.getNearClippingPlaneDistance`, `SCamera.setNearClippingPlaneDistance`, `SCamera.getHorizontalViewingAngle`, `SCamera.setHorizontalViewingAngle` | Set by the stage for the device, or a second way to do the same thing. Filming uses the vertical viewing angle and shot types. |
| `SGround.setVehicle`, `SSun.setVehicle` | The ground and the sky stay where they are. |
| `SJoint.isPivotVisible`, `SJoint.setPivotVisible`, `SMarker.getColorId`, `SMarker.setColorId`, `SThing.getVantagePoint` | Aids for Alice’s own scene editor, not story blocks. |
| `STextModel.append`, `STextModel.charAt`, `STextModel.delete`, `STextModel.deleteCharAt`, `STextModel.getLength`, `STextModel.indexOf`, `STextModel.insert`, `STextModel.lastIndexOf`, `STextModel.replace`, `STextModel.setCharAt` | Java’s string editing, left over on Alice’s text model. `getValue` and `setValue` stay. |
| `SScene.addPointOfViewChangeListener`, `PointOfViewEvent.getEntity` | It fires on every frame while an object moves, which is hard for a young programmer to reason about. Proximity, collision, timers and the `follow` shot cover most uses (decision 0051). |
| `SScene.addOcclusionStartListener`, `SScene.addOcclusionEndListener`, `OcclusionEvent.getBackgroundModel`, `OcclusionEvent.getForegroundModel` | Left out until after the pilot in schools. They cost next to nothing when S3 measured them, but they need new blocks and wording (the owner’s choice of 23 Dec 2026, decision 0051). |
| `AbstractKeyEvent.isKey`, `KeyEvent.isDigit`, `KeyEvent.isLetter` | A handler gets the key itself, so it can compare it. `numberKeyPress` covers digits. |
| `SMovableTurnable.moveToward.asSeenBy`, `SMovableTurnable.moveAwayFrom.asSeenBy` | Alice’s source accepts these details and then ignores them. |
| `Key` beyond the list in section 3a, `TimerFrequency.ASAP`, `Scale.IDENTITY`, `VantagePoint.IDENTITY` | Function keys, keypads and input-method keys, which many school keyboards and iPads lack; “as often as possible”, which can’t work with the time-slice budget (6.3); and two constants no kept block uses. |
<!-- /catalog:dropped -->

Workplan 6.2 doesn't list `collisionEnd` or `proximityExit`, but they're kept: they're the natural pair of what it does list, and Alice has them.

The owner reviewed the joint and event choices on 1 Nov 2026 (decision 0051). Occlusion events cost next to nothing when S3 measured them, but they need new blocks and wording, so the owner left them out until after the pilot (23 Dec 2026).

## 9. What the stage contract needs

Each block's Runs column says what runs it: `command:` and `query:` are in the WP0.8 contract (`stage-commands.ts`), `runtime` is the runtime on its own, and `needs:` isn't in the contract yet. WP4.3's needs are in the contract now: a joint or a marker as a target, sizes, looks, the sky, light and fog, orienting, moving toward, placing, poses, the camera's lens, bubble details, path styles, and the events below with `Stage.watch`. So are 4.5's character actions and 4.6's faces (WP4c): `walk`, `enter`, `posture`, `reach`, `pickUp`, `putDown`, `clip`, `gesture`, `expression` and `lookAt`. 4.4's scene changes, `goToScene`, `crossfade` and `fadeToBlack`, run in the runtime (rule 8).

1. **Not the stage's sums.** `isVolumePreserved` is the Story API's: it sends `resize` the factors that keep the volume. The `ask` functions belong to the runtime.
2. **Click positions** are fractions of the picture, from its left and bottom edges, as Alice's `getScreenDistanceFromLeft` and `getScreenDistanceFromBottom` are. Viewing angles are in turns, as Alice's are.
3. **Watching.** The stage reports collisions and keys by itself. It fires `proximityEnter`, `proximityExit`, `viewEnter` and `viewExit` only for what `Stage.watch` asks: the distances come from the listeners, and view tests cost something on every frame (decision 0051). **S2:** the runtime sends its listeners' watches with a message of its own.
4. **Actions take their own time.** A character action has no `duration` detail. The block asks the stage `naturalDuration` (a walk by the length of its way, a clip by its length on that model), sends the command with that duration, and waits for it.
5. **Walking goes round things** where they are when the walk starts, with a navigation mesh (WP5.8). Animals do too, in any scene, with room for their own width; a bird up in the air and a fish go straight. A thing whose model lists its solid parts, such as a door frame, is only in the way where those are, so people go through an open door. Walking to a thing stops in front of it, facing it; walking to an edge ends out of the picture, as the camera sees it when the walk starts.
6. **Faces are the model's own.** `expression` uses a VRM model's presets (VRM 0.x and 1.0). A model without that face shows no change, by the owner's decision of 8 Nov 2026.
7. **Joints in a program** are values of their own, `{kind: 'joint', object, joint}`, the same in the Story API's `Value` and the runtime's. `getJoint` makes one from the object it's called on; `getJointChain` asks the stage `jointChain` for the model's joints in that chain, from the root out. On a joint, `turn`, `roll` and `pointAt` send the stage's `joint` command, in the joint's own axes, and anything that takes a target takes a joint; any other block given a joint is a `bad_value` fault (decision 0051: joints turn only).
8. **A scene change ends the scene.** `goToScene(scene)` ends this scene and goes to the scene you choose; the film carries on from there. `crossfade(scene)` ends this scene and crossfades into the scene you choose. `fadeToBlack` fades to black and ends the scene; the next scene fades in. A transition's `duration` is the whole of it: a 1 s fade is half a second out, then half a second in. The runtime stops every strand at once (spec 18, 3.1), and the production's player makes the transition (spec 03, 3.1), which the stage draws: a fade to black with its `fade` command, and a crossfade with `load`'s `crossfade` option, the old scene fading out over the new one (`Stage.load`, WP8.3). A scene id is text, so `checkProgram` asks the production with `sceneExists` and names a scene that's gone.
9. **A sound takes as long as it plays** (decision 0076, workplan 11.7; agreed with S2 and S5, 26 Nov 2026). `playAudio` sends the stage's `sound` command, naming the sound exactly as the block does (an imported clip's id, such as `sn1`, or a shelf sound's Backstage id), with the part the film uses as its `duration` and the block's own `node` (so the Sound view can go to it, even when two start at once), and waits for it, as Alice's does; to play one under the action, put it in a do together. Anything can play a sound, the scene too. The lengths come from the runtime's `load` message, as `StoryContext.sounds` (S2), so nothing is decoded while a program runs. A sound the film hasn't got (a clip that's gone, or a shelf id this Backstage lacks) is `missing`: it takes no time, plays as silence, and the stage's `missing()` lists it once, after what the load couldn't find, for the rough cut's and the automatic check's notes. The stage shows nothing for a sound and plays none: Rehearse's player does (`packages/sound`), and the export mixes each at its command's start, cut by its scene's end, from the measured timeline (spec 08 section 4). A sound nobody has chosen plays nothing and takes no time, so the film goes on: in Alice a method can be given no sound to play (S6, 30 December 2026).

<!-- catalog:stage -->
Nothing is waiting: every block runs.
<!-- /catalog:stage -->

## 9a. The program check

`checkProgram` is the Story API's `check` for `validateProgram` and the edit session (`01-ast.md`, section 4.5), from `@storystage/story-api/program-check`. It runs after S2's rules, so structure is settled and it looks only at meaning:

1. **Blocks.** A block exists on its target's class or a parent. A procedure stands as a statement and a function gives a value. A learner's own procedure is called on an object that has it.
2. **Values.** Every parameter is given, nothing extra is, and each value and detail fits its type, for story blocks, learners' own procedures and what an event needs.
3. **Statements and sums.** Conditions are true or false, `count` takes a whole number, loops take a list of the right things, and assignments, locals, returns, defaults, list members, sums and logic fit. A sum of whole numbers is whole, except a division. `equal` and `notEqual` compare anything, and `join` joins anything.
4. **Names.** Types, event kinds and `enum` values exist. A learner's class extends a concrete class, written `TextModel` for 3D text.
5. **Handlers.** A listener's `params` are values the event gives, by name. A handler may narrow a type, because `setOfVisuals` can promise only bipeds. An event's own values hold no question to the viewer (section 3).
6. **Joints.** The program doesn't say which model a field holds, so the caller passes `jointExists`, which asks the scene and the manifest (section 5, rule 3). Without it, joints aren't checked.

**A wrong refusal stops a learner working,** so anything whose type can't be known passes. An empty slot (`none`) never refuses. Whether a text reference exists is for the production's check, and limits (section 2, rule 4) are for the runtime, because a number can come from a sum. Every problem is `outside`, with a `reason` from `check.*` in the strings file.

## 10. Crosswalk (WP4.7)

Each entry's equivalent in BML 1.0, where there is one, and its Unreal Engine concept. The text view and teacher notes can show these as "under the hood" names. They come from `10-crosswalk.md`, section 3; as that section says, the Unreal names are from general knowledge and aren't checked line by line.

<!-- catalog:crosswalk -->
| Block | BML 1.0 | Unreal Engine concept |
| --- | --- | --- |
| `Thing.delay` | `wait` | Delay |
| `Thing.playAudio` | — | Play Sound 2D |
| `Thing.isCollidingWith` | — | Is Overlapping Actor |
| `Thing.getVehicle` | — | Get Attach Parent |
| `Thing.getBooleanFromUser` | — | A UI widget that waits for input |
| `Thing.getStringFromUser` | — | A UI widget that waits for input |
| `Thing.getDoubleFromUser` | — | A UI widget that waits for input |
| `Thing.getIntegerFromUser` | — | A UI widget that waits for input |
| `Thing.getChoiceFromUser` | — | A UI widget that waits for input |
| `Turnable.turn` | — | Set Actor Location and Rotation, Timeline |
| `Turnable.roll` | — | Set Actor Location and Rotation, Timeline |
| `Turnable.turnToFace` | `gaze` | Find Look at Rotation |
| `Turnable.orientToUpright` | — | Set Actor Location and Rotation, Timeline |
| `Turnable.pointAt` | `pointing` | Find Look at Rotation |
| `Turnable.orientTo` | — | Find Look at Rotation |
| `Turnable.isFacing` | — | Get Dot Product To |
| `Turnable.getDistanceTo` | — | Get Distance To |
| `Turnable.getDistanceAbove` | — | Get Actor Location, compared along an axis |
| `Turnable.isAbove` | — | Get Actor Location, compared along an axis |
| `Turnable.getDistanceBelow` | — | Get Actor Location, compared along an axis |
| `Turnable.isBelow` | — | Get Actor Location, compared along an axis |
| `Turnable.getDistanceToTheRightOf` | — | Get Actor Location, compared along an axis |
| `Turnable.isToTheRightOf` | — | Get Actor Location, compared along an axis |
| `Turnable.getDistanceToTheLeftOf` | — | Get Actor Location, compared along an axis |
| `Turnable.isToTheLeftOf` | — | Get Actor Location, compared along an axis |
| `Turnable.getDistanceInFrontOf` | — | Get Actor Location, compared along an axis |
| `Turnable.isInFrontOf` | — | Get Actor Location, compared along an axis |
| `Turnable.getDistanceBehind` | — | Get Actor Location, compared along an axis |
| `Turnable.isBehind` | — | Get Actor Location, compared along an axis |
| `MovableTurnable.move` | — | Set Actor Location and Rotation, Timeline |
| `MovableTurnable.moveToward` | `locomotion` | Move Component To |
| `MovableTurnable.moveAwayFrom` | — | Move Component To |
| `MovableTurnable.moveTo` | `locomotion` | Move Component To |
| `MovableTurnable.moveAndOrientTo` | — | Move Component To |
| `MovableTurnable.place` | — | Set Actor Location, from the target’s bounds |
| `MovableTurnable.setVehicle` | — | Attach Actor To Actor |
| `MovableTurnable.goAlong` | — | Spline component, and Set Actor Transform at a distance along it |
| `Scene.getAtmosphereColor` | — | Sky Atmosphere and Directional Light settings |
| `Scene.setAtmosphereColor` | — | Sky Atmosphere and Directional Light settings |
| `Scene.getFromAboveLightColor` | — | Sky Atmosphere and Directional Light settings |
| `Scene.setFromAboveLightColor` | — | Sky Atmosphere and Directional Light settings |
| `Scene.getFromBelowLightColor` | — | Sky Atmosphere and Directional Light settings |
| `Scene.setFromBelowLightColor` | — | Sky Atmosphere and Directional Light settings |
| `Scene.getFogDensity` | — | Exponential Height Fog |
| `Scene.setFogDensity` | — | Exponential Height Fog |
| `Scene.setWeather` | — | A Niagara system around the camera |
| `Scene.goToScene` | — | Open Level, or level streaming |
| `Scene.fadeToBlack` | — | Fade track in Sequencer |
| `Scene.crossfade` | — | Shot blend in Sequencer |
| `Scene.getRandomWholeNumber` | — | Random Integer in Range |
| `Ground.getPaint` | — | Dynamic material instance parameter |
| `Ground.setPaint` | — | Dynamic material instance parameter |
| `Ground.getOpacity` | — | Dynamic material instance parameter |
| `Ground.setOpacity` | — | Dynamic material instance parameter |
| `Camera.moveAndOrientToAGoodVantagePointOf` | — | CineCamera with Sequencer camera cuts |
| `Camera.getVerticalViewingAngle` | — | CineCamera field of view |
| `Camera.setVerticalViewingAngle` | — | CineCamera field of view |
| `Camera.frameShot` | — | CineCamera with Sequencer camera cuts |
| `Camera.focusOn` | — | CineCamera focus settings, tracking an actor |
| `Camera.focusOnEverything` | — | CineCamera focus settings, with focus off |
| `Camera.setColorLook` | — | Post process colour grading |
| `Camera.setDarkCorners` | — | Post process vignette |
| `Camera.setSunFlare` | — | Post process lens flare |
| `Joint.getWidth` | — | Get Component Bounds |
| `Joint.getHeight` | — | Get Component Bounds |
| `Joint.getDepth` | — | Get Component Bounds |
| `Joint.makeEffect` | — | Spawn a Niagara system |
| `Joint.move` | — | Transform (Modify) Bone, translation |
| `Joint.moveToward` | — | Transform (Modify) Bone, translation |
| `Joint.moveAwayFrom` | — | Transform (Modify) Bone, translation |
| `Model.getPaint` | — | Dynamic material instance parameter |
| `Model.setPaint` | — | Dynamic material instance parameter |
| `Model.getOpacity` | — | Dynamic material instance parameter |
| `Model.setOpacity` | — | Dynamic material instance parameter |
| `Model.getWidth` | — | Get Component Bounds |
| `Model.setWidth` | — | Set Actor Scale 3D |
| `Model.resizeWidth` | — | Set Actor Scale 3D |
| `Model.getHeight` | — | Get Component Bounds |
| `Model.setHeight` | — | Set Actor Scale 3D |
| `Model.resizeHeight` | — | Set Actor Scale 3D |
| `Model.getDepth` | — | Get Component Bounds |
| `Model.setDepth` | — | Set Actor Scale 3D |
| `Model.resizeDepth` | — | Set Actor Scale 3D |
| `Model.resize` | — | Set Actor Scale 3D |
| `Model.say` | `speech` | A UI widget; there is no built-in speech bubble |
| `Model.think` | — | A UI widget; there is no built-in speech bubble |
| `Model.speakLine` | `speech` | Audio with lip-sync tools |
| `Model.makeEffect` | — | Spawn a Niagara system |
| `JointedModel.getJoint` | — | Get Socket Transform |
| `JointedModel.getJointChain` | — | Get Bone Names, filtered |
| `JointedModel.straightenOutJoints` | — | Reset the Control Rig pose |
| `JointedModel.playAnimation` | — | Play Animation or Montage |
| `Billboard.getBackPaint` | — | Dynamic material instance parameter |
| `Billboard.setBackPaint` | — | Dynamic material instance parameter |
| `Text.getValue` | — | Get Text |
| `Text.setValue` | — | Set Text |
| `Flyer.foldWings` | — | Play Montage |
| `Flyer.spreadWings` | — | Play Montage |
| `Light.getBrightness` | — | Point Light or Spot Light component |
| `Light.setBrightness` | — | Set Intensity |
| `Light.getColor` | — | Point Light or Spot Light component |
| `Light.setColor` | — | Set Light Color |
| `Light.getReach` | — | Point Light or Spot Light component |
| `Light.setReach` | — | Set Attenuation Radius |
| `Biped.walkTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Biped.runTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Biped.sitOn` | `posture` | Montage with Attach To Component |
| `Biped.standUp` | `posture` | Play Montage |
| `Biped.lieDown` | `posture` | Play Montage |
| `Biped.fall` | `posture` | Play Montage |
| `Biped.touch` | — | Control Rig IK |
| `Biped.reachFor` | `pointing` | Control Rig IK |
| `Biped.pickUp` | — | Control Rig IK with Attach To Component |
| `Biped.putDown` | — | Detach From Actor |
| `Biped.enterFrom` | — | Spawn Actor |
| `Biped.exitTo` | — | Destroy Actor |
| `Biped.doMove` | — | Play Montage |
| `Biped.gesture` | `gesture` | Play Montage |
| `Biped.showExpression` | `faceLexeme` | Morph targets or pose assets |
| `Biped.lookAt` | `gaze` | Look At in Control Rig or an Animation Blueprint |
| `Quadruped.walkTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Quadruped.runTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Quadruped.enterFrom` | — | Spawn Actor |
| `Quadruped.exitTo` | — | Destroy Actor |
| `Flyer.walkTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Flyer.runTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Flyer.enterFrom` | — | Spawn Actor |
| `Flyer.exitTo` | — | Destroy Actor |
| `Swimmer.walkTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Swimmer.runTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Swimmer.enterFrom` | — | Spawn Actor |
| `Swimmer.exitTo` | — | Destroy Actor |
| `Slitherer.walkTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Slitherer.runTo` | `locomotion` | AI MoveTo with a navigation mesh |
| `Slitherer.enterFrom` | — | Spawn Actor |
| `Slitherer.exitTo` | — | Destroy Actor |
| `sceneStart` | — | Event BeginPlay |
| `clickOnScreen` | — | Input actions |
| `clickOnObject` | — | OnClicked |
| `keyPress` | — | Input actions |
| `arrowKeyPress` | — | Input actions |
| `numberKeyPress` | — | Input actions |
| `moveWithArrowKeys` | — | Input actions with Add Movement Input |
| `steerWithJoystick` | — | Input actions with Add Movement Input |
| `buttonPress` | — | Input actions |
| `letViewerMove` | — | Input actions with a Physics Handle |
| `droppedOn` | — | Actor overlap and hit events |
| `timer` | — | Set Timer by Event |
| `collisionStart` | — | Actor overlap and hit events |
| `collisionEnd` | — | Actor overlap and hit events |
| `proximityEnter` | — | Actor overlap and hit events |
| `proximityExit` | — | Actor overlap and hit events |
| `viewEnter` | — | A test against the camera’s view |
| `viewExit` | — | A test against the camera’s view |
<!-- /catalog:crosswalk -->

## 11. Tests

How each rule in this spec is tested, and at which level (`09-testing.md`).

| Rule | Test | Level |
|---|---|---|
| The palette: the rule for what counts, parameters past annotations, details through inherited factories, enum constants | `src/alice/inventory.test.ts` | Unit (Vitest) |
| `palette.json` matches a compiled Alice: reflection under the palette rule, and the real `ApiCatalog` | `src/alice/inventory.test.ts`, against `compiled-alice.json` from one CI run | Unit |
| Every palette member, class and value is kept or listed as dropped; nothing is both; nothing named is invented | `src/catalog/catalog.test.ts` | Unit |
| Kept blocks keep Alice's parameter names, details and kind | `src/catalog/catalog.test.ts` | Unit |
| Directions follow the right-hand rule | `src/catalog/catalog.test.ts` | Unit |
| Types, limits, class inheritance, `checkCall` | `src/catalog/catalog.test.ts` | Unit |
| Each rule of section 9a, against programs that have passed `validateProgram` | `src/catalog/program-check.test.ts` | Unit |
| Every entry, parameter, detail and value has words, with a place for each parameter; rule 9's banned words appear nowhere | `src/catalog/catalog.test.ts` | Unit |
| Every `needs:` is explained; every entry has a crosswalk field (4.7) | `src/catalog/catalog.test.ts` | Unit |
| The catalog text stays under the Prompter's budget (spec 04, section 3) | `src/catalog/catalog.test.ts` | Unit |
| This spec's tables match the metadata | `scripts/spec.test.ts` | Unit |
| Section 2b: each block goes to a raised hand where it's drawn; `place` touches, square on, side on and part turned, with a turn written before or after it; two people who look at or reach for each other look the same whichever moment came before; a walk to somebody lying down stops beside them from any side | `packages/stage/src/joint-targets.test.ts` | Unit |
| Every procedure on every model class reaches the expected end state (WP4 done-when) | With WP4.3, against the fake stage | Conformance |

## 12. Open points for other sessions

| Needs | From | For |
|---|---|---|
| The `contract` pull request for section 9 | S3, S6 | WP4.3 |
| `{name: 'TextModel'}` as a type | S2 | Section 1 rule 3 |
| Measure `viewEnter` and `viewExit` on the reference devices | S3 | Rule 6, section 6 rule 5 |
| The warning before exporting a program that asks the learner something | S2 | Section 3 rule 1 |
| Backstage entries for the built-in shapes | S4 | Section 1 rule 5 |
| `jointExists`, from the scene's set-up and the manifest, wherever the session is made | S2, S4 | Section 9a rule 6 |
| Pass `checkProgram` as `check` wherever a session is made | S2, S5 | Section 9a |
| `sampleProgram` has two type slips: `double` returns text, and `eachTogether` loops over a non-list | S2 | Harmless today; `checkProgram` would refuse them |
| Whether the converter (3.2) leaves Alice's models facing +Z, as the contract says | S4 | Section 1, Directions |
