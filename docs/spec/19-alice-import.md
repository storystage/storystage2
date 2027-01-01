# 19 Alice import

- **Covers:** Reading Alice 3 worlds (`.a3p`, and the `.a3w` Alice exports for its Player: section 10) and turning them into one-scene StoryStage productions: classes, objects and their set-up, methods, statements, values and events, and the report of everything that can't come across
- **Work package:** WP9 (9.1 reading, 9.2 mapping, 9.3 marking, 9.4 Alice Player exports, 9.5 The Sims 2's models)
- **Owner:** S6
- **Status:** written by S6, 8 Nov 2026, before the code, from a survey of Alice's 34 starter projects, and built: section 1 is `readA3p` (#238), section 2 `decodeAlice` (#267), sections 3 and 4 `importSetUp` (#269), sections 5 and 6 `buildProgram` (#275), and sections 7 and 8 `importAliceWorld`. All 34 starter projects import, save and open again, with every gap reported, and stand-ins carry their Alice size (`StandIn.size`, #291). That is WP9's done-when: the owner dropped the TR1 evaluation worlds on 9 Nov 2026, since no Alice copies of them exist and the starters cover them.

## 0. Decisions this spec relies on

- [0069](../decisions/0069-importing-alice-worlds.md): gallery classes go unless the learner made them their own; a missing block leaves a note in its place; a model not in Backstage gets a labelled stand-in; a world's start goes into the scene's set-up.
- `02-story-api.md`: the Story API's classes, blocks, details, values and events, each with the Alice members it replaces (`alice`), and what was left out (`dropped.ts`, with reasons). Directions in glTF's axes rather than Alice's (section 1).
- `03-production-format.md`: scenes (section 2), `SceneSetup`, and `manifest.origin: 'alice'` for an imported world.
- `15-security.md`, section 3: imported files. `17-backstage.md`: Backstage ids are Alice's gallery paths where there is one.

## 1. Reading the file (9.1)

`readA3p` (`@storystage/a3p-import`) reads an `.a3p` through the one archive reader, with its own strict XML reader, and gives the version, the program's XML tree, the resources and the thumbnail (`packages/a3p-import/README.md`). Everything below works on what it gives.

## 2. Alice's XML

Alice writes its AST as one tree of `<node type="org.lgna.project.ast.…" key="…">`. Each node's fields are `<property name="…">` holding a `<value type="…">` (a string, number, boolean or enum, or `isNull`), a `<collection>`, or another `<node>`.

1. **A node is written in full once,** where it's first met, with its `key`. Later uses are `<node key="…"/>` with nothing inside. `decodeAlice` resolves them into a graph, so a method called in ten places is one method. A use of a key never defined is refused as damaged.
2. **Alice's own classes, methods and fields** are `JavaType`, `JavaMethod`, `JavaField`, `JavaConstructor` and their parameters, named rather than written out: `<method name="move"><declaringClass name="org.lgna.story.SMovableTurnable"/>…`. They're matched to the Story API by those names (section 5).
3. **Only node types in the table below are expected.** Any other is reported (section 7) with its place, and the rest of the world still imports.

| Alice node | Becomes |
|---|---|
| `NamedUserType` | A class, or nothing (section 3) |
| `UserField` | A field, or a scene object (section 4) |
| `UserMethod`, `UserParameter` | A method and its parameters (procedure or function by `returnType`) |
| `BlockStatement` | A list of statements |
| `ExpressionStatement` of a `MethodInvocation` | A call (section 5) |
| `LocalDeclarationStatement`, `UserLocal` | A local variable |
| `ConditionalStatement`, `BooleanExpressionBodyPair` | `if`, with `else if` as an `if` in the `else` |
| `CountLoop`, `WhileLoop`, `ForEachInArrayLoop`, `DoTogether`, `EachInArrayTogether`, `DoInOrder` | `count`, `while`, `for each in`, `do together`, `each in together`, `do in order` |
| `ReturnStatement` | `return` |
| `Comment` | A note |
| `isEnabled` false on any statement | The statement switched off |
| `ThisExpression`, `FieldAccess`, `ParameterAccess`, `LocalAccess` | `this`, a field, a parameter, a local |
| `DoubleLiteral`, `IntegerLiteral`, `StringLiteral`, `BooleanLiteral` | Number, whole number, words, true or false |
| `ArithmeticInfixExpression`, `RelationalInfixExpression`, `ConditionalInfixExpression`, `LogicalComplement`, `StringConcatenation` | The program's arithmetic, comparison, logic and join |
| `JavaField` of an enum (`MoveDirection.FORWARD`) | The Story API value of the same meaning (section 5.3) |
| `LambdaExpression` in `initializeEventListeners` | An event listener (section 6) |
| `ResourceExpression` | A picture or sound the world carries |

## 3. Classes

An Alice world is a `Program` type holding a `Scene` type, and a type for each gallery object.

1. **`Program` goes.** It only starts the scene (`main`, `initializeInFrame`, `setActiveScene`), which StoryStage's player does. Nothing in it is reported.
2. **The scene's type becomes the scene's class,** extending `Scene`, named as in Alice ("Scene"). What it does when it starts becomes the scene's script method (`Scene.method`, `03-production-format.md` section 2), which the studio calls "When the scene starts" (`start.ts`, 30 December 2026). That goes by Alice's event, never by the name `myFirstMethod`, as makers rename the method, take the call away or put other blocks in the event (13 of the 51 shared projects tried):
    - **The event runs one method and does nothing else,** as Alice's template has it: that method is the script, whatever it's called.
    - **It does more, or something else:** its blocks are the script, in order, and `myFirstMethod` stays a method of the learner's. If that's only Alice's empty one, just its note is kept.
    - **It does nothing, or there isn't one, and another event runs `myFirstMethod`:** the script is empty. That's a game that waits for a click, and it would otherwise play twice at once.
    - **Nothing runs `myFirstMethod` at all:** it's the script, though Alice wouldn't play it, as a film of it is more use than an empty one.
    - **There are several such events:** the one that runs `myFirstMethod` is the script, or else the first that does something. The others stay events and run alongside. A film to watch ends when its script does, so there the report says they may be cut short.
3. **Alice's scene plumbing goes:** `performGeneratedSetUp` becomes the set-up (section 4); `handleActiveChanged`, `preserveStateAndEventListeners` and `restoreStateAndEventListeners` go without a report; `initializeEventListeners` becomes listeners (section 6). `performCustomSetup`, where a learner may write set-up code, becomes statements at the start of the script method, if it has any. Alice runs all of a scene's set-up at once, before anybody sees it, whatever time a block asks for, so each of these blocks, and each one kept from `performGeneratedSetUp`, gets a duration of 0 (1 January 2027, from a world run beside Alice). A light's block has no duration to offer, and takes a second, so the Story API lets these have one (`importedDetails`), which no editor offers. If other blocks run the script's method again, to start a game again, the set-up mustn't run again with it, so the script is then a method of its own that runs both. A maker can rename the last two of these, so the import finds them by what `handleActiveChanged` runs.
4. **A gallery class goes unless the learner made it their own** (0069). Alice marks what it generated (`managementLevel` other than `NONE`): the resource constructor, `set…Resource` and joint getters such as `getLeftGate`. A class with nothing else goes, and its object's field has the Story API class of its Alice superclass (`SBiped` is `Biped`, `02-story-api.md` section 1). A class with a method or field of the learner's is kept, extending that Story API class, with only the learner's members. **An object's class that extends a kept one is kept too, and extends it,** even with nothing of its own: a procedure written in Alice's `Biped` belongs to every person in the world, so "Alice" extends "Biped", which extends the Story API's `Biped`. (Until 24 Dec 2026 such a class lost its parent, and the calls of its procedures weren't valid.)
   **A class that extends itself,** or anything else that leaves a program a film can't hold, is a damaged world, and it's refused rather than opened as a film that couldn't be opened again.
5. **Other learner-made classes** are kept as they are. A list of one of the world's own classes (`UserArrayType`) is a list of the class it came across as.

## 4. Objects and the set-up

0069: a world's start goes into the scene's set-up (`scenes/<id>.json`, `SceneSetup`).

1. **A scene field created from the gallery is a scene object:** `new Alice(AliceResource.DEFAULT)` gives an object whose id is the field's name, whose class is the field's Story API class, and whose field has `initial: null`, as `checkReferences` asks.
2. **Its model:** the resource class names the Alice gallery model: `org.lgna.story.resources.prop.MangoTreeResource` is `Prop/MangoTree`, the key in the licence audit's appendix A. A Backstage item says which Alice model and variant it is in its `alice` (`{ "key": "Prop/MangoTree", "variant": "DEFAULT" }`; spec 17's item table, the owner's choice of 4 Dec 2026), written by S4's Alice converter for a shipped model or a pack's. Without one, an item whose id ends in the key is that model, ignoring the theme folder Backstage ids add (`Quadruped/Cat/AbyssinianCat` matches `Quadruped/AbyssinianCat`), where no item named the key. `aliceModelsFrom(backstage)` (`@storystage/a3p-import/models`) gives the studio that lookup as data for the worker. The studio gives it the shipped Backstage's models, read once, and the class's own, read at each import, so a pack of Alice's models opened in Settings is found (such as the private test packs). Where both have a model, in any variant, the shipped one is kept. A model older Alice named otherwise is asked for by its Alice 3.9 key, the gallery converted for Backstage (`ALICE_RENAMED`: `Prop/PirateShipProp` is `Watercraft/PirateShip`, with the fishing boat, the submarine, the helicopter and the flying saucer). If Backstage has it, that's the model. If not, the object gets a **labelled stand-in** with the model's name in words ("Mango tree"), and the report says so once per model (0069). A Sims 2 model (appendix A's other 95) gets Backstage's closest (section 11).
   - **A model from its maker's own gallery** (`DynamicPropResource` and its family) stays on that maker's computer: the five worlds of S6's 79 that use one, all `.a3p`, have only its name. It gets a labelled stand-in with that name. The report says why, and once, after the last of them, what to do: choose another model, or export the world for the Alice Player, as an `.a3w` carries the maker's own models (S6, 30 December 2026; tried only with a made-up file).
   - **3D text, simple shapes and billboards** have no model, and need none (the owner's choice, 30 December 2026; format 1.21.0): Alice's box, sphere, cylinder, cone, disc, torus and billboard are the shapes `box`, `ball`, `cylinder`, `cone`, `disc`, `ring` and `billboard`, and `STextModel` is `text`. They're drawn as what they are, so they aren't gaps. Their origins are Alice's. A billboard is 1 cm thick, whatever depth its size says, as Alice draws it with none. 3D text is 8% as thick as its letters are tall, as StoryStage's own is, whatever depth its size says (the owner's choice, 31 December 2026): Alice's is 2%. Pictures on billboards and simple shapes come in (section 10, point 5).
   - **How big 3D text is:** a size in Alice is that of the box round its first words, so "ace" and "Age" with the same letters have different ones. The letters' own size is worked out from it (`textSize`). Some worlds give a scale instead, and Alice's letters are 12 high before it, so 0.0833 is 1 metre, and a line is 1.28 times as tall. They're the stage's letters, so a line can be a little wider or narrower than in Alice.
3. **The variant** (`DEFAULT`, `SHORT_BROWN`) picks Backstage's variant of that model where it has one (an item whose `alice` names both), else the model's `DEFAULT` variant, else its first by id, and is named in the report. An id alone can't say which variant an item is, so only `alice` finds one.
   - **With Alice's own models in Backstage (24 Dec 2026, decision 0096),** on the pinned list (909 looks, #1353, 25 Dec 2026), all 34 starters as `.a3p` and as `.a3w`: all 2,282 objects have a model. 59 get a swap (section 11): 58 of The Sims 2's, and the cola bottle. Of 2,205 compared with Alice's own, none is more than 10 cm out of place, and one is more than 1% the wrong size (a tea tray, by 2 mm). The `.a3w` files use Backstage's copy and bring in only those they alone have, so none has a stand-in. For all 304 looks used, Backstage's copy is as tall as the file's and has every joint.
   - **A sweep of the 34 starters (4 Dec 2026),** against all 910 variants of Alice's own 340 models (S4's conversion of 22 Nov) as pack items with `alice`: 2,223 of 2,282 objects find their model. The rest are 58 objects of the Sims 2 models, which StoryStage will never have, and the pirate ship in `iceFull`, which older Alice called `prop.PirateShipPropResource` and Alice 3.9 calls `Watercraft/PirateShip`; that one is found since (`ALICE_RENAMED`).
   - **Again with S4's rebuilt test packs (6 Dec 2026),** the 12 packs opened as Settings opens a pack: all 910 items say which Alice model they are, none is left out, and 2,224 of the 2,282 objects find their model. The 58 that don't are the Sims 2 models' (cypress and fig trees, a Joshua tree, a saguaro, vases, chairs and a loveseat).
   - **A model that faces another way** (24 Dec 2026, with S4). Alice's circus posters have their picture on the side, so Backstage turns its copies to the front, and their `alice` says by how much (`turn`, spec 17). The set-up turns such an object back, so it stands as it did in Alice, and keeps what rides on it where it was. Blocks that go by its front or its sides aren't rewritten, whether they're on it (move, turn, turn to face, its width) or on something else (place, orient to, is in front of, as seen by): the report says so once for each such object. None of the 34 starters has a poster.
   - **A model stood on the ground** (25 Dec 2026, with S4). Alice places a model by its origin, which can be anywhere: an ice floe is mostly below its own. Backstage moves its copy so its lowest point is at 0, and its `alice` says by how much (`shift`, spec 17). The set-up takes that off again, scaled and turned with the object, so the object is where it was in Alice, and so is what rides on it. Without it, 861 of the 2,184 objects compared in the 34 starters had their middle more than 10 cm out; with it, none do. Blocks aren't rewritten: one that moves an object to a place puts Backstage's origin there, not Alice's.
4. **`performGeneratedSetUp`'s calls become the set-up,** object by object:

    | Alice | Set-up |
    |---|---|
    | `setVehicle` | `vehicle`: the scene (`null`) or another object. For a part of an object, the whole of it, reported. A ride that comes round to its rider is left out, reported, as the stage refuses it |
    | `setPositionRelativeToVehicle` | `transform.position`, worked out **in the scene's space**, through everything it rides on, as the stage reads a rider's place too |
    | `setOrientationRelativeToVehicle` | `transform.rotation`, likewise |
    | `setSize` | `transform.scale`: the size over the model's own size from Backstage, by height. Alice's flat terrain, and its blanket laid flat, have no height, so they go by width. For a stand-in, the size itself (see "Needs") |
    | `setScale` (Alice 3.4 and 3.5 write it for a size) | `transform.scale`: it's how many times the model's own size the object is, and Backstage has Alice's models at Alice's size. One of ours in place of a Sims 2 model is scaled from its own size. One scale each way, from the height, as for `setSize`; a model stretched in Alice is reported. A stand-in keeps all three |
    | A shape's `setRadius`, `setBaseRadius`, `setInnerRadius`, `setOuterRadius` and `setLength` | Its size, times its `setScale`: a cylinder 3 m in radius and 5 m long is 6 by 5 by 6. A shape whose world sets none has Alice's own size for it, mostly 1 m each way |
    | `setPaint` (a `Color`) | `paint`: the colour's name in the Story API's list, else `#rrggbb`. White is left out for a model, as Alice's white leaves it as it was made, and kept for a stand-in. In code the same white becomes "original colours" (`ModelPaint.original`), also where it's compared with `getPaint`. A white held in a variable, or given to a learner's own method, stays white, as it may be meant for the sky or a light |
    | A billboard's `setBackPaint` (a `Color`) | `backPaint`. Alice's is white behind until it's painted, so one with a coloured front and no back paint gets `white` |
    | 3D text's `setValue` | `text`, the words it starts with, at most 1,000 characters |
    | `setOpacity` | `opacity` |
    | `setName` | Nothing: the field's name is the object's id |
    | The camera's vehicle, position and orientation | `camera.transform`, in the scene's space. A ride with the camera, either way round, is a `setVehicle` block at the start of the script method, reported, as a set-up has no place for it |
    | `SGround.setPaint` (a `SurfaceAppearance`) | `backdrop.ground`: Backstage has all 30 of Alice's (`ALICE_GROUNDS`). Her "ocean floor" is a picture of blue water, so it comes in as our Water, not our Sea floor, which is sand (the owner, 1 January 2027). A ground with a colour or picture of its own is left out, reported, so the maker can choose one in Backdrops |
    | `SRoom`, Alice's room (the owner, 31 December 2026) | `backdrop.ground`: StoryStage's Room, which is the same size and in the same place, with `backdrop.roomOpen`, since Alice draws a room from inside only and its cameras often stand outside, looking in. It has our Room's look, which is Alice's usual one: a wooden floor, pale yellow walls and a white ceiling, which takes its colour from the light from below, so the report calls it plain. Reported: other colours or patterns, a see-through room, and one that was moved, turned or rides on something. A scene has one ground, so a ground outside the room is left out, reported. A room at opacity 0 can't be seen, so it isn't there, and a second room is left out, reported, as a scene can have only one. A block that changes the room as the film plays is a note, reported |
    | `SGround.setOpacity`, `SGround.setVehicle` | `backdrop.groundOpacity` ([spec 25](25-moved-joints-and-clear-grounds.md), section 1), where the ground isn't as solid as Backstage's own: its sea, ice and swamp are see-through as in Alice's own worlds (`ALICE_CLEAR_GROUNDS`). A ground at opacity 0 can't be seen, so the scene has none. A block that changes the ground as the film plays is a note, reported: a film can't reach its ground |
    | `SScene.setAtmosphereColor`, `setFromAboveLightColor`, `setFromBelowLightColor`, `setFogDensity` | `backdrop.sky` and `backdrop.lighting`, where Backstage has that very colour or pair of lights: it has those of Alice's own starting scenes (`ALICE_SKIES`, `ALICE_LIGHTING`). So the colour is exact, and it's there before the film plays. `backdrop.fog`, always. Any other colour is a statement at the start of the script method, in the very colour (5.3), and takes no time. Not reported: nothing is lost |
    | `SMarker.setVehicle`, its position and orientation, `setColorId` | A marker in `markers`, named as the field. Its ride, or one on it, is left out, reported: markers stay where they are |
    | A joint's `setOrientationRelativeToVehicle` | The object's pose, `joints` (30 December 2026): how far each joint is turned from rest, in its own axes. Alice saves which way a joint is turned within the one before it, and only the model's file says how it rests, so the page finishes this (`withPoses`), as it does the sounds. The stage turns a person's joints from how StoryStage stands them, not from how the model rests, so the page also asks the stage for each joint's turn from standing back to rest, and writes that first (31 December 2026). With any of an arm posed, from the collar bone to the hand, the whole arm is written, so that the hand is where Alice had it; in a leg, only what was posed, or the person would walk oddly. For a joint the stage doesn't give, the turn is added to how StoryStage stands them. An animal or a bird is drawn as it rests, so nothing is added. All that is for Alice's own models, whose bones are the ones Alice posed: 21 of the 43 posed objects in S6's 79 worlds. For somebody in a Sims 2 person's place, whose bones are others, the stage works the pose out (1 January 2027; spec 25, section 2.5): 21 more. Reported once for each object otherwise, or where a bone isn't there or the file can't be read, and then it starts in its usual pose |
    | A joint's `setPositionRelativeToVehicle` | The object's `jointPlaces` ([spec 25](25-moved-joints-and-clear-grounds.md), section 2.3), where a joint was moved by hand: how far it is from where the model has it, in the axes it rests in, at the model's own size. Alice writes where every joint is when a model is made bigger or smaller, so the page, which has the model's file, tells the two apart (`withPoses`): only a joint more than 5 cm from where its model's size puts it was moved. One over 10 metres away, or a prop's, is reported, once for each object |
    | A billboard's `setPaint` and `setBackPaint` with a picture, and a simple shape's `setPaint` with one | `frontPicture` and `backPicture`; a shape has only the first, with `pictureLayout: 'net'`, so it lies as Alice has it (section 10, point 5). The last paint of a side counts, a picture or a colour |
    | Any other `setPaint` with a picture | Reported once each: only billboards and simple shapes have pictures. With no paint (`null`), nothing |
    | Any call of an object that was left out | Nothing, as the report says that the object was |
    | Any other call | Kept as a statement at the start of the script method, and reported (0069). If no block can hold it either, it's a note there, and the report says that instead |

5. **Axes.** Alice's forward is -Z and StoryStage's is +Z (`02-story-api.md` section 1). The whole world turns half a turn about Y: a position `(x, y, z)` becomes `(-x, y, -z)`, and an orientation `q` becomes `h q h⁻¹`, where `h` is the half turn. Each model is already turned to face +Z (`17-backstage.md`, rule 3), so an object that faced the camera in Alice faces it in StoryStage. A test checks it with a known world.

## 5. Code

### 5.1 Calls

1. **A call of one of Alice's methods** is matched to the Story API entry whose `alice` list names it (`SMovableTurnable.move` is `move`), on the object's class. A member no list names is looked for on the classes that one also is, as Alice before 3.6 had `say` and `think` on `SJointedModel`, not `SModel`: six of the 54 downloaded worlds lost every line of their dialogue (30 December 2026). Its arguments become the entry's parameters in order (Alice's `requiredArguments`), and its keyed arguments become details by name (`duration`, `animationStyle`, `asSeenBy` and the rest).
2. **A call of a learner's method** is a call of that method, with a value for each input. One that can't come across is left empty, to choose again, and is reported. An input keeps its meaning: Alice's `Paint` is `Paint` and `AudioSource` is `Audio`. One of a type StoryStage hasn't got (`Position`) takes any object (`Thing`, or a list of them), and is reported. 3D text (`STextModel`) is `TextModel` wherever it's a type, an object's field, an input, a variable or a class's `extends`, as `Text` is words (spec 02, section 1, rule 3; format 1.10.0); Alice's `String` is `Text`.
3. **A member Alice has and the Story API left out** (`dropped.ts`) leaves a **note in its place** (0069): "In Alice: cat move toward chair. StoryStage leaves this out: (the reason from `dropped.ts`)". The note keeps the statement's switched-off state. The report lists it with its method and position.
4. **A member neither has nor left out** (newer Alice, or an Alice extension) leaves the same kind of note, with "StoryStage doesn't know this Alice block", and is reported.
5. **An argument a block doesn't take,** or a value of the wrong kind, keeps the block and drops the argument, and is reported.
6. **A marker is a field of the scene** (spec 03, format 1.20.0), after the objects, so a block that goes to one or faces it comes across whole. Which blocks take one is spec 02, section 2a. **A block or a question on a marker** leaves a note, as Alice's markers move and ours don't. **A marker anywhere else** is left out and the block kept: the report names the marker, and says to choose an object there instead. A list of things goes on without it.
7. **`place` comes across as two blocks at once** (28 Dec 2026): `orientTo`, then `place`, in a do together, with the same duration and animation style. Alice's `place` also turns the thing to face as the other one does, and StoryStage's only moves it. Run against Alice's own code, the two end in the same place in all six directions. If which thing it is can change each time it's asked (a random one, or a method of the learner's), `place` comes across alone, and the report says that Alice's turns it too.
8. **A block the film would stop at, whatever was chosen there** (S6, 28 Dec 2026), is a note, and reported: paint that's a picture or nothing, and a move that goes by the whole scene ("place the camera behind this scene"). Other values that can't come across are still left to choose. Three of the 54 worlds checked had one. Of the two that were played, one stopped as soon as it started, and the other when a key was pressed.
9. **How loud a sound plays** is on the sound in Alice, and on the block that plays it here (`playAudio`'s `volume`; workplan 11.13), so it goes there (29 Dec 2026). A block can only make a sound quieter: one that was louder in Alice plays as it was recorded, and the report says so. It also says so when a sound with a volume of its own is given to an input, where there's no block to put it on.

### 5.2 Joints

**How big round a simple shape is** (31 December 2026): `getRadius` is half its width and `getLength` is its height. `setLength` sets the height and nothing else. `setRadius` sets the depth and width together and leaves the height, or for a ball, one block sets all three. The depth comes first: a radius is read from the width, so one set from itself, such as 0.9 of what it was, comes out the same both ways. A ring's two radii are left out, with a note.

`getJoint` with Alice's `JointId` (`LEFT_SHOULDER`) becomes `getJoint` with the joint map's id, through `jointFromAlice` (`@storystage/backstage`). `getJointArray` becomes `getJointChain` where Alice's array is a chain the Story API has (`neck`, `tail`), else a note. **A joint's `move`, `moveToward` and `moveAwayFrom`** come across as they are ([spec 25](25-moved-joints-and-clear-grounds.md), section 2.4), though no editor offers them for a joint. **A block a joint hasn't got** leaves a note too, such as `moveTo`, and so does a joint's `move` with `asSeenBy`. Alice's generated joint getters (`getLeftGate`) become `getJoint` with the model's own joint, named from its Alice name (`17-backstage.md` rule 6). **A part Backstage's model hasn't got** leaves a note and a report too: the stage stops the film at such a block (`unknown_joint`). Alice's car has doors, and the Backstage car that takes its place has none. `aliceModelsFrom` gives each model's joints. In a class of the learner's own, the block goes only if none of its objects has the part.

**Blocks aimed at a joint** differ from Alice in three ways (spec 02, section 2b, rule 11). With `place`, Alice goes by the joint's own axes at every joint, so "above" a raised hand can be sideways; StoryStage counts only the head's turn, from the way its object faces, and goes by the way the object faces for the rest. Alice lines the thing up with the joint itself; StoryStage lines it up with the middle of the joint's skin. With `orientTo` and `moveAndOrientTo`, Alice lines the thing up with the joint's own axes, which are tilted at most joints; StoryStage goes by how far the joint has turned from rest. The report has a line for each of the three aimed at a joint, saying to play the scene and check. None of the 54 worlds tried has one.

**Riding on a joint** isn't something the stage does: a thing rides on the whole of another. So `setVehicle` with a joint, as in a first-person view from a character's head, rides on the whole object and is reported (30 December 2026). Before, it stopped the film, and the report didn't say so.

**A stand-in has only the joints its class has,** and a prop has none, so a block for any other part leaves a note too, as does a list with one in it.

### 5.3 Values

1. **Alice's enum values** become the Story API value of the same meaning, by the table in `src/values.ts` (`MoveDirection.FORWARD` is `forward`, `TurnDirection.LEFT` is `left`). Alice's names never reach the program. Directions keep their meaning, not their axis: Alice's forward is StoryStage's forward.
2. **Colours:** `Color.RED` is `red`; a colour made from numbers is `#rrggbb`.
3. **A value Alice has and the Story API left out** (`DROPPED_VALUES`) becomes the nearest the report names, or the block's default, and is reported. **A colour Alice mixed stays the very colour** (1 January 2027, from worlds run beside Alice), in blocks as in the set-up: a colour the Story API has no name for is written `#rrggbb` ([spec 02](02-story-api.md), section 3a), and reads "mixed blue" in the editors. Before, blocks took the nearest named colour, which turned a green night in a forest almost black.

4. **Random numbers,** which are on no object in Alice or in StoryStage, are "random whole number from … to …" and "random number with decimals from … to …" (spec 22, section 7.3), whichever object uses them. A whole one's ends are both included, so one Alice leaves the end out of stops one sooner. A random true or false is "a random whole number from 0 to 1 is equal to 1".

5. **A size of 0** (`setHeight` 0, `resize` by 0), which Alice worlds hide things with, is 0.01, too small to see, and reported: the film stops at a size of 0.

6. **Comparing words:** `contentEquals` is "is equal to". `equalsIgnoreCase` is "=, ignoring capitals" (spec 22, section 7.2), which also ignores extra spaces and the shape of an apostrophe.

7. **Dividing whole numbers** gives a whole number in Alice: 7 / 2 is 3. StoryStage keeps the fraction, so what's over is taken off first: (7 − remainder of 7 ÷ 2) ÷ 2. That works each side out twice, so where one is a random number, a question to the viewer, a function of the learner's own or very long, it keeps its fraction and is reported. An Alice Player export (`.a3w`) writes both of Alice's divisions as `/`, so there every one keeps its fraction (30 December 2026).

8. **The number of a loop's turn:** Alice's count loop has a number that goes 0, 1, 2 as it goes round, which a block inside can use. StoryStage's has none, so where something uses it, a variable counts beside the loop. The two go in a "do in order", so that it's right inside a "do together" too (30 December 2026).

### 5.3a The scene's own variables

A game in Alice keeps its score, its lives or "has won" as a property of the scene, and so do the scenes that go through a list of objects. Each one is a scene variable here ([spec 22](22-games-and-rides.md), section 2), with the start value it had (30 December 2026).

1. **What comes across:** numbers, words, true or false, objects, sounds, joints and colours, and lists of any of them. A list longer than 100 stays as long as it is.
2. **Alice's hidden methods:** Alice makes `getScore()` and `setScore(3)` for each property, and `getScores(0)` for one that's a list. They become reading and setting the variable, or the list's item. So do those of a learner's class, as in `hero.setLives(2)`. They're told by their type in the file (`Getter`, `Setter`, `ArrayItemGetter`, `ArrayItemSetter`), never by their name: a function the maker wrote is a `UserMethod`, so it stays theirs even when it's called `getScore`.
3. **A list keeps its length.** Alice's lists are arrays, so nothing in a world can make one longer or shorter. An event can change an item while the scene plays, and it does the same here.
4. **One whose start value can't come across** is left out and reported, and so is each block that uses it.
5. **Why it matters:** before this, 18 of the 54 downloaded worlds lost a variable, and with it every test that read one. A test that can't be read takes its whole `if` or loop with it.

### 5.3b Questions about a part

Alice can ask whether a ball is touching a shark's back, or is above somebody's hand. The Story API answers `isCollidingWith`, `isAbove` and its family, and the questions about size and vehicle, only for the whole of a thing. Nor can a block be `asSeenBy` a part. Given one, the film stops there. So each is asked of the whole thing instead, and reported (`parts.ts`; 30 December 2026: one of 79 worlds had one, and it stopped the film with nothing in the report). `getDistanceTo` and `isFacing` keep the part.

### 5.4 The last check

Everything above can still miss something, and one statement mustn't lose the learner's whole world. So the finished program is checked once more (`fitProgram`, `src/fit.ts`; 25 December 2026):

1. **A statement that names something that isn't there,** or that the Story API says doesn't fit, becomes a note and is reported. Before this, the first kind had the whole world refused as damaged, and the second stopped Blocks from opening.
2. **A variable that can't come across takes every statement that uses it with it,** each with its own note. The check runs again until nothing is left.
3. **A value that couldn't come across is empty,** as a new block's is, for the learner to choose. It was left out at first, and then every edit to the film was refused, as the edit session (spec 01, section 4.5) makes an edit only if the whole program has no problems. So the finished program always passes `checkProgram`. A block of the Story API's with a value missing is switched off, as the film would stop there; the report says so (30 December 2026). A question with one missing goes, and what asked it is treated in the same way. An event, a class's variable and an input's default aren't statements, so they can't become notes: a value of theirs that doesn't fit is emptied too, or left out where the event can do without it (a detail, such as which keys), and reported.
4. **An `if` whose test can't be read** becomes a note, and is reported. So does a loop whose number, test or list can't be.
5. **What was inside a statement that becomes a note is kept** after it, switched off, so the learner can use it again. The note and the report say how many blocks there are.
6. **A variable whose name is taken** gets a number after it (`score2`), reported. Alice's `performCustomSetup` and `myFirstMethod` become one script here, and an event's values have names of their own.
7. **A name used twice is changed,** and reported. Alice lets a procedure or a function have an object's name, and a film can't: it's called "theEnd2" instead, and everything that calls it still does, as calls go by id. Before 30 December 2026 one such name had the whole world refused as damaged, as it did 3 of 34 downloaded worlds.
8. **A variable made inside a block and used after it** is made just before that block instead, and reported (`src/reach.ts`; 30 December 2026). In Alice a variable lasts until its procedure ends; here it goes when its block does (spec 01), so each statement that used it became a note. One made of plain values, and not in a loop, moves as it is. Any other starts as 0, no words, false, or the same thing if that can be looked up there, and is given its value where Alice gave it. It isn't taken out of a `do together`, where Alice stops at such a use too.

### 5.5 Loops that would stop the film

Alice lets a `while` go round for ever with nothing in it that takes time, such as "while true, if the cat is touching the dog, say Hello". StoryStage stops a film at a loop like that (spec 18, `infinite_loop`). So the finished program's loops are looked at (`endlessLoops`, `src/loops.ts`; 26 December 2026), and each one that could go round without taking any time is given a short wait (`waitsAdded`, `src/short-wait.ts`; S1, 30 December 2026).

**The wait** is a "wait" block of 0.1 seconds, last in the loop. So what's in the loop still comes first, and it goes round ten times a second, soon enough for "if the cat is touching the dog" to seem to happen at once. It's an ordinary block, which can be changed or deleted. Without it, Rehearse stops at the loop and says why, as at a learner's own. The report lists the waits by themselves (`waits`): they aren't gaps, and aren't counted as any. It says that a round which took time already is now 0.1 seconds longer. It mustn't say that the world plays as it did in Alice.

At first the report only offered the wait, with a button for each loop (9.8). But 17 loops in 7 of 79 real worlds need one, most of them games that couldn't be played until each was found.

1. **What takes time:** every Story API block except the five that are over at once (`AT_ONCE`) and any given 0 seconds. A block of the learner's does if everything it can do does, and an `if` does if both its sides do. A test proves the list complete, so a new block without a duration can't be missed.
2. **Where it isn't sure, it adds the wait.** Games watch for things in loops that only sometimes take time: "while the menu's open, if a button is touched, play a sound". A tenth of a second does little harm there, and without it the film may stop.
3. **It leaves alone a loop that gets to its end by itself:** one that counts, or sets what it asks to something fixed, every time round, and one that waits for the viewer's answer.
4. **It can't hold up an import,** whatever the file holds (S1's review). Each of the learner's blocks is worked out once, after those it starts. One that can start itself, or starts one that can, is left to Rehearse. There's a limit of a million steps on the whole, after which it adds no more: the most any of 54 real worlds took was 1,227.
5. **The tests play each loop in the real runtime,** with its wait and without: wherever the runtime stops without it, it's given one, and then doesn't stop.

### 5.6 Lists that two things share

In Alice, "B = A" makes B the same list as A, and so does handing A to a procedure: changing an item of one changes the other. In StoryStage each has a list of its own ([spec 22](22-games-and-rides.md), section 2.2). So a world that does both plays differently, and the report says where (`sharedListGaps`, `src/shared-lists.ts`; workplan 27.9, 30 December 2026):

> **the list board**, Scene.mark. In Alice, something else shares this list, so when an item changes, it changes for both. In StoryStage each has a list of its own, so it changes in only one, and the film may play differently here.

1. **It names each list once,** where an item of it is first changed. A list is shared if it was set from another variable, handed to a block of the learner's, or given back by a function that something else still has it from, such as a variable of the scene's. A list that a function makes and gives back is nobody else's (S1).
2. **It may name one that would have played the same,** as where the other variable is never read again. It says nothing of a list that nobody changes, or of blocks switched off.
3. **It doesn't notice a list inside a list.** That's rare, and no menu here makes one.
4. **It goes through the program once,** so no file can make it take long.
5. **None of the 54 worlds S6 has gets it:** none changes an item of a list.

### 5.6 Lists that two things share

In Alice, "B = A" makes B the same list as A, and so does handing A to a procedure: changing an item of one changes the other. In StoryStage each has a list of its own ([spec 22](22-games-and-rides.md), section 2.2). So a world that does both plays differently, and the report says where (`sharedListGaps`, `src/shared-lists.ts`; workplan 27.9, 30 December 2026):

> **the list board**, Scene.mark. In Alice, something else shares this list, so when an item changes, it changes for both. In StoryStage each has a list of its own, so it changes in only one, and the film may play differently here.

1. **It names each list once,** where an item of it is first changed. A list is shared if it was set from another variable, handed to a block of the learner's, or given back by a function that something else still has it from, such as a variable of the scene's. A list that a function makes and gives back is nobody else's (S1).
2. **It may name one that would have played the same,** as where the other variable is never read again. It says nothing of a list that nobody changes, or of blocks switched off.
3. **It doesn't notice a list inside a list.** That's rare, and no menu here makes one.
4. **It goes through the program once,** so no file can make it take long.
5. **One of the 79 worlds S6 has gets it,** for one list.

## 6. Events

`initializeEventListeners`'s `add…Listener` calls become listeners on the scene: `addSceneActivationListener` is `sceneStart`, and every other is matched through the Story API's events' `alice` lists. The lambda's body becomes the listener's body. An event's details come across by name, as a block's do: which objects a click is for (`setOfVisuals`), how a held key is taken and what a second press does. If one of a click's objects can't come across, the click is still for the others and the report names it; if none can, the event answers to a click on anything, and the report says so. Alice's defaults for these are StoryStage's too. `addObjectMoverFor` is `moveWithArrowKeys`, which has no body in either. Alice's starter worlds have exactly one, `sceneStart` calling `myFirstMethod`. That one becomes the scene's script (section 3, point 2), so it isn't a listener too.

**Dragging** (spec 23, section 7; Dec 2026). `addDefaultModelManipulation` comes in as `letViewerMove`, which always names its objects. With none listed, Alice lets the viewer drag everything, so the import lists every object that's drawn, 3D text included. An object in Alice's list that can't be moved here, such as the camera, is left out and named in the report. A list kept in a variable is reported and left to choose, and so is one with nothing left in it, as letting the viewer move everything isn't what the world did. The part that moves the camera, by dragging the background, is always in the report. None of the 34 starter worlds uses it, nor any of the 79 other worlds tried, so only files made for the tests have checked this.

**Which key it was:** `event.isKey(W)` becomes "key is equal to W", with the key the event gives. An arrow or a number event gives a direction or a number instead, so it's compared with that: Up is forward, 3 is 3. A key StoryStage hasn't got (F5) leaves a note, reported.

**Events in a film to watch.** Alice goes on waiting for a timer, or for two things to touch, for as long as the world is open. Here a scene with nothing for the viewer to do ends when its script has finished ([spec 03](03-production-format.md), section 3.1), so such an event may never happen, or may be cut short. Nothing is changed, but the report says so, and that a wait at the end gives it time (30 December 2026).

**A timer with no time:** Alice's 0 seconds goes off as often as it can. StoryStage's timer needs a time, and the film stops at one without, so it's given 0.1 seconds, reported.

## 7. The report

`importAliceWorld` returns the production and a report: each gap with what it was in Alice (in words, from the Story API's and the gallery's names), where it was (class, method, and the statement's place), and why it couldn't come across. Every message is in plain words and never quotes the file's text beyond names the import has already shown. An import with no gaps has an empty report. WP9's done-when holds the starter projects to that: no errors, or every gap reported.

The report is a list the studio shows after an import, grouped by kind (models, blocks, set-up), with the count of each. A model swapped for one of The Sims 2's, or for one that copies a brand, isn't a gap: `swaps` lists those (section 11). Nor is a short wait added to a loop: `waits` says which script each of those loops is in (section 5.5).

**It can be kept as a text file** (the owner, 31 Dec 2026), as it can't be opened again once the film is: "Export as .txt" saves what the dialog says, in the same words and order, where the learner picks (`FilePicker.saveCopy`). StoryStage keeps no copy, in the film or anywhere else (`apps/studio/src/lesson/aliceReportText.ts`).

## 8. Marking (9.3)

`manifest.origin` is `alice` (`03-production-format.md`), so a teacher can relax the storyboard rule for the production (WP10.8): since 28 December 2026, that changes something only for a world imported before then (see below). The production's title is the file's name without `.a3p` (or `.a3p.zip`, as some computers save it: it opens like any other); it has one scene, named after the world's scene type.

An imported world has code but no story yet, so its storyboard starts with something to write over (the owner, 28 Dec 2026):

- the logline "Who wants what and what stands in their way?" and the synopsis "What happens, from the beginning to the end?". Both are text in the film, not hints, so the Code editor is open from the start, whatever the teacher's setting for imports (WP10.8). They're `STARTING_STORY`, in `@storystage/production`. While either is still word for word this, it isn't the learner's own story: `ownStory` gives it as empty, for the Prompter and Learn;
- one frame, blank but for the world's models, the world's own and Backstage's (the owner, 29 Dec 2026). Each is drawn once, from the front, with the black and white sketch every model has (spec 17), in rows across the frame. A frame holds 30, so they go in this order: the world's own, then Backstage's cast, props and set, with the flattest of the set last. Left out are any past 30, a stand-in, which has no model to draw, and Backstage's ground laid flat, such as a pond or a flat stretch of grass: from the front it's only a line. The page draws them (`drawFirstFrame`), once the import is done, as the worker can't load Backstage's sketches to see what shape they are. The rows show what the world has, not where it goes. So a sketch still where the import put it, and still the size and the way round it was, isn't part of the learner's plan: Check this frame, Set up from storyboard and the Prompter leave it out (`plannedSketches`, in `@storystage/production`). Each sketch is known by its own place and size, so moving, adding or removing one changes nothing for the rest.

`manifest.filmKind` (`03-production-format.md` section 1.8; decision 0097, point 11) goes by the world's own blocks: interactive if it has an event for a click or a key, or a question to the viewer, and linear otherwise. All of Alice's 34 starters are linear. The report then says, where anybody says or thinks something, that it shows as captions, not in speech bubbles as in Alice (the owner, 1 January 2027; bubbles come in the release after 0.2).

## Needs from other sessions

- **`StandIn.size`** (agreed with S4, 9 Nov 2026): a stand-in has no size of its own, so Alice's `setSize` has nowhere to go for a model not in Backstage. `StandIn` gains `size?: Vec3`, in metres, for its box (the contract, in `@storystage/story-api`). Then S4's production format 1.2.0 accepts it, and S3's stage draws and sizes the box from it. Both are in (#287, #288), so the import fills it in, each side clamped to at least 1 cm (Alice gives flat terrain a height of 0) and at most `STAND_IN_SIZE_MAX`.
- **S4 (Backstage):** ground appearances (`SurfaceAppearance.MOON`) as backdrop items, so a world keeps its ground. Done for all 30.
- **S4 (Backstage), after its story-starter models** (the owner, 4 Dec 2026): `alice` on each item of the Alice test packs and from the converter, from the key and variant its conversion list already has. Until then a pack's models aren't found, and an Alice world comes in with stand-ins.

## 9. Tests

| What | Where | Kind |
|---|---|---|
| Section 2: keys resolved, a dangling key refused, every expected node type | `packages/a3p-import/src/decode.test.ts` | Unit |
| Sections 3 and 4: classes kept or gone; objects, models, stand-ins and the set-up; axes, with a world whose object faces the camera | `packages/a3p-import/src/world.test.ts` | Unit |
| Section 10: the parser, its limits, and what it refuses | `packages/a3p-import/src/tweedle.test.ts` | Unit |
| Section 10: Tweedle as the same graph: values, details, joints, loops, events, the set-up, the learner's own classes | `packages/a3p-import/src/tweedle-decode.test.ts` | Unit |
| Section 10: the file told by its contents, and damaged files | `packages/a3p-import/src/read-a3w.test.ts` | Unit |
| Section 10, point 4: an `.a3p`'s own sounds | `packages/a3p-import/src/sounds.test.ts` | Unit |
| Section 10, point 5: pictures on their sides, at Alice's size; no file's name anywhere; the school's switch; one that can't come in | `packages/a3p-import/src/pictures.test.ts` | Unit |
| Section 10: whose model an object gets, sounds, what's left out, and saving and opening again | `packages/a3p-import/src/import-a3w.test.ts` | Unit |
| Section 10: a made-up world through the real worker, picture tools and sound decoder, still there after a reload; and a world with Sims 2 models | `apps/studio/e2e/lesson.e2e.ts` | Browser |
| Section 11: the table against the licence audit and Backstage's own list, looks, people, and every way a Sims 2 model can be named | `packages/a3p-import/src/sims.test.ts` | Unit |
| Section 11: sizes, stand-ins, turns and the report; and that nothing of The Sims 2's is unpacked or saved | `packages/a3p-import/src/world.test.ts`, `import-a3w.test.ts` | Unit |
| Section 3, points 2 and 3: the script for each way a scene can start, and methods that were renamed | `packages/a3p-import/src/start.test.ts` | Unit |
| Sections 5 and 6: calls, details, joints, values, notes for what's missing, events | `packages/a3p-import/src/code.test.ts` | Unit |
| Section 5.3a: a scene's own variables, Alice's hidden methods, and a class's variable used from the scene | `packages/a3p-import/src/scene-variables.test.ts` | Unit |
| Section 5.4: a statement that doesn't fit, a variable and what used it, and a value left to choose | `packages/a3p-import/src/fit.test.ts` | Unit |
| Section 5.4: variables made in one block and used after it, and those it leaves as they were | `packages/a3p-import/src/reach.test.ts` | Unit |
| Section 5.3b: a question about a part, asked of the whole; and those that keep the part | `packages/a3p-import/src/parts.test.ts` | Unit |
| Section 5.5: loops that could stop the film, each played in the runtime with its wait and without; ones that are left alone; long chains and circles of the learner's blocks, against the clock; and which blocks are over at once | `packages/a3p-import/src/loops.test.ts` | Unit |
| Every result passes `checkProgram` and `checkReferences` | Each of the above | Unit |
| WP9's done-when: Alice's 34 starter projects import, with every gap reported | `packages/a3p-import/src/starters.test.ts`, with `ALICE_STARTERS` | Unit, fetched in CI |
| `aliceModelsFrom`: an item's `alice` by key and variant and by key as its `DEFAULT`; Alice gallery ids keyed without the theme folder where no item named the key, other sources left out, the first by id kept, and the import given Backstage's model, in the variant asked for, at Alice's size; it loads nothing | `packages/a3p-import/src/models.test.ts` | Unit |
| The studio's models for an Alice world: the shipped Backstage's, read once, then the class's own, read at each import, the shipped kept for a model both have | `apps/studio/src/lesson/aliceModels.test.ts` | Unit |
| For other packages' tests: `encodeAlice` (the inverse of `decodeAlice`) and `smallAliceWorld`, a real `.a3p` that imports with a stand-in, a mixed colour and a block left out, and saves and opens again (`@storystage/a3p-import/testing`) | `packages/a3p-import/src/testing.test.ts` | Unit |

## 10. Alice Player exports: `.a3w` (9.4; decision 0095)

An `.a3w` is what Alice's File > Export writes. It holds the same world as the `.a3p`, written differently: the code as Tweedle text (`src/*.twe`), the 3D models as glTF, and a JSON manifest. The import tells the two apart by what's in the file, never by its name.

1. **One import, two readers.** `readA3w` parses the Tweedle and builds the same graph `decodeAlice` gives (section 2), so sections 3 to 8 hold for both. Alice's 34 starters were exported by Alice 3.9.1 and compared: the 24 without Sims 2 models give the same scenes and the same program as their `.a3p`, with the same report. The export does differ from the `.a3p` in one way: a comment of two lines becomes two comments. Alice 3.7 leaves the manifest's `fileType` out, so a manifest without one is read; one that names another kind of file is refused.
2. **The Sims 2's models are never unpacked** (section 11). Of any model, only the looks the world uses are.
3. **Which model an object gets:** Backstage's own, in the variant asked for; else the file's (`importAliceModels`, spec 17); else Backstage's in another variant; else a labelled stand-in, with the reason in the report (one that copies a brand, a damaged model). Alice's six weapons come in like its other models (the owner, 25 December 2026). Each model from the file is kept in the film (decision 0049). One of Alice's gallery has the licence `alice-gallery`; anybody else's is "not sure" until the learner answers, which keeps the film in school. The result lists what came in (`broughtModels`: id, name, whose it is and, for somebody's own, its maker) for the report and the licence questions.
4. **Sounds** come in with the blocks that play them, and the part of each that Alice played. So do an `.a3p`'s, whose code names each by its id in `resources.xml` (30 December 2026). How loud each one plays goes on its block (section 5.1, point 9). A worker can't decode a sound, so the page adds them (`addAliceSounds`, `@storystage/a3p-import/sounds`), through the same checks as a sound the learner picks. Each starts as "not sure". One that can't come in is reported.
5. **Pictures on billboards and simple shapes** (the owner's choices of 30 December 2026; spec 03, section 1.9), from an `.a3p` and an `.a3w` alike. The page adds them (`addAlicePictures`, `@storystage/a3p-import/pictures`), drawn afresh, through the same checks as a picture the learner picks, and each starts as "not sure". One that can't come in is reported by the side it was on, never by its file's name. Where adding pictures is switched off, none comes in and one line says so, which names the school only for a school's own setting.
   - **Which way up.** Alice shows a photo as it's stored, and ignores a camera's note of how it was held. A browser turns it, so the import takes the note out first (`withoutTurn`; 1 January 2027).
   - **No name.** A picture's name in Alice is its file's, which may be a child's. It stays in the reader: it isn't in the film, the report or what the worker hands over. The report names the thing it's on instead.
   - **The board keeps Alice's size.** Alice gives a board its picture's proportions when the picture is put on, and the size its world saved comes after that. So 59 of 168 don't match by more than 5% (79 worlds, 30 December 2026). Alice stretches the picture to its board, whatever its shape. Here it's as big as fits in its own proportions, with the board's colour in any space left over, so it's never distorted (the owner's choice of 30 December 2026).
   - **On a simple shape** it goes round as in Alice, which folds one picture round a box like a paper net, wraps it once round a ball, and gives a cylinder's side the middle third and its ends a circle each.
   - **Where the school has switched adding pictures off** (`pictures.add`), none come in, and the report says so in one line.
   - A picture that can't come in is reported, and that side is plain. A block that changes a picture while the film plays is a note (section 5.1, point 8).
6. **Tweedle is untrusted text.** The parser is ours, written from what Alice 3.9.1's export writes, and nothing was copied from Carnegie Mellon's grammar. It runs nothing. It's linear in the text's length, has the archive's limits on size and depth, with 4 MB for all of a world's code and lists together (the largest starter has 292 KB), and refuses what it can't read as damaged, never quoting it.
7. **No real `.a3w` is a test file.** One holds Carnegie Mellon's models, so the tests make their own (`@storystage/a3p-import/testing-a3w`), and the comparison in point 1 was run by hand, outside the repository.

## 11. The Sims 2's models (9.5; decision 0095, point 3)

95 of Alice's gallery models, two looks of its Bamboo, and all its people are Electronic Arts' art, which StoryStage never opens, shows or saves. In an `.a3w` and an `.a3p` alike, each object with one gets Backstage's closest model.

1. **The table** is `packages/a3p-import/src/sims-swaps.ts`: one line for each model, with a second where some of its looks are a different thing (Alice keeps its park benches with its small sofas). The owner approved it on 24 December 2026. A better model from S4 changes one line. A test checks every line against the licence audit's list and Backstage's own.
2. **Size:** the height the object had in Alice, as for any model (4.2).
3. **People** are put together in Alice, so there's no list of them. The rule is the same age and sex, with the nearest skin tone, taking the next person in the line for each further one like them. A grown-up dressed as an astronaut or a pirate gets one, a pirate by sex. A child in either costume is a child of the same sex and nearest skin tone in that costume, never a grown-up (the owner, 24 December 2026): Amara, Isla, Kofi or Rhys, as a pirate or an astronaut. Alice has only the pirate's for children. An `.a3w` doesn't say what kind of outfit somebody wears, so there an astronaut comes in as a woman or a man, and the `.a3p` of the same world does better.
4. **Nothing close:** a labelled stand-in, and a gap in the report.
5. **The report names every swap** (`swaps`: what it was, and the Backstage model's name), one entry for each object, in the scene's order.
6. **Which of an `.a3w`'s models are The Sims 2's:** any whose maker is Electronic Arts, or whose name or folder is one of the 95 or a person's. So changing one isn't enough. A model a learner added and called "Chair" is theirs if its record names a maker who isn't one of Alice's gallery's, and no other model in the file with that name is The Sims 2's. Bamboo's two looks are in files of their own: Alice's record gives them a shape no other look has ("Thicket"), and an export names each file after its shape and texture (read 24 Dec 2026 from Alice 3.9.1's record and one real export, which had other looks of it). Alice 3.9.1's own records name EA for 94 of the 95 and nobody for the bookcase (checked 24 Dec 2026).
7. **Checked by hand,** outside the repository: the ten starters with Sims 2 models open in both formats, each object with a swap or its own model, and no stand-ins in any `.a3w`. No starter has a person, so a world with five was made with Alice 3.9.1's own classes to see how it writes them, and its people were read from both formats.
8. **Alice's own that copy a real brand** go the same way (the owner, 25 December 2026): its cola bottle becomes Backstage's water bottle, as tall as Alice's, and the report names the swap. It has a line in the same table, and `ALICE_REPLACED` (`@storystage/backstage/alice-gallery`) marks it as Alice's, not The Sims 2's, for Backstage's build too; a test holds the two together. An `.a3w`'s own copy is never unpacked, so the water bottle takes its place in both kinds of file. A learner's own model called "ColaBottle" is theirs.
9. **Poses, and the one number we know about The Sims 2's people** (S1's ruling, 1 January 2027; decision 0095). A person's saved pose is worked out for the model in their place (section 4.4; spec 25, section 2.5). That needs to know how the root their hips and back hang from is turned: a quarter turn back from the whole person, which Alice's own people's isn't. It's `SIMS_ROOT` in `packages/a3p-import/src/poses.ts`.
   - **Where it came from:** the turns and places that worlds people made had saved for the joints hanging from that root, six worlds in all. No Sims 2 file was opened, and no world is named.
   - **It's the only such number.** No resting turn, length or place of theirs is kept. Any other goes to S1 before it goes into the repository.
