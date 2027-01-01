# Production format changelog

The versions of the `.storystage` file (`formatVersion` in `manifest.json`), newest first. The promise behind them is in `docs/spec/03-production-format.md`, section 1.2. The program inside has its own versions: `packages/ast/CHANGELOG.md`.

## 1.22.0

28 December 2026 (issues 1441 and 1488; S6 and S3, with S4). An older file opens, is migrated, and keeps its original.

- **Joints turn the right way on models that face away:** 95 of Backstage's avatars, Alice's 189 characters, and imported models of the same kinds. "Turn forward" and "turn backward", and "roll left" and "roll right", went the wrong way on their joints.
- **Migrating keeps an older film looking as it did.** On those models' joints, the two words change places in `turn` and `roll`, switched-off blocks included, and saved poses are turned to match. Where the way of a `roll` is worked out as the film plays, its amount changes sign.
- **What can't be changed is left, and said:** a joint whose model's file can't be read, one block that turns joints of both kinds of model, and a `turn` whose way is worked out.
- **Blocks aimed at a joint, and `place`, changed in every film** (issue 1488), so nothing is done to them, but an older film says which of its scenes may look different.
- **`mayLookDifferent`** on the opened film holds all of that, each thing once for each reason. It's left out when nothing may look different.
- **A frame's saved check** goes stale in a scene whose film was changed this way, so it's checked again.
- **A build before 1.22.0** opens the film to look at, not to edit. If it can play the film, it bends those joints the wrong way. If the film has anything from 1.21.0 in its code, a build before that can't play it (see below).

## 1.21.0

Not released yet. One version for everything the next release adds to a film. An older file opens, is migrated, and keeps its original.

- **Until the release is out,** a change that only adds something goes in here, with a line below, and doesn't raise the version. Once it's out, 1.21.0 is closed.
- **A change to what older films already hold** gets a version of its own, with its migration. A film saved as 1.21.0 before that change was merged would otherwise never be changed.
- **Migrating** changes nothing but the version.
- **A build before 1.21.0** opens the film to look at, not to edit. **It can't play one with anything new in its code,** and the mark "made with AI" is enough: Play stops with "Something went wrong inside StoryStage" (tried in 0.1.4 on 30 December, with three starters). Its player checks the code strictly, though opening doesn't, and builds already out can't be changed. If the build can't read something new in the code, the film may not open, and the message says to update.
- **Raising the version** also means running `pnpm starters:build`, so the starters and class films are saved in it. Films from here go to schools only with the release: an older StoryStage opens them only to look at, and can't play any with something new in its code.

What it adds:

- **Two events for moving things** (workplan 7.19, spec 23; Story API 0.20.0): `letViewerMove`, "let the viewer move …", and `droppedOn`, "when … is dropped on …". Both wait for the viewer, so only an interactive film runs them.
- **"=, ignoring capitals" and chance in a film's code** (spec 22, sections 7.2 and 7.3): `sameWord`, `randomNumber` and `randomItem`, as `packages/ast/CHANGELOG.md` has them.
- **A list that a scene remembers** (workplan 27.9, spec 22 section 2.2; S6): a scene variable that holds one. Nothing new is saved, as the format allowed it already. But **an older film with a list in it can play differently:** each variable now has a list of its own, equal lists are equal, and an item that isn't there no longer stops the film. `packages/ast/CHANGELOG.md` has it in full. No migration can keep the old way, and no editor offered to change an item before (S4 agrees).
- **A score on the screen** (spec 22, section 2.1): a scene or film variable may have `shown`, the words the viewer sees beside its value.
- **A question with choices** (spec 22, section 7.1; Story API 0.20.0): `getChoiceFromUser`. A linear film, and an export, answer it with no words.
- **"Made with AI"** (S2; `01-ast.md` section 4.7): a block, a procedure, an event or a scene variable can say that AI made it, and that it's been changed since. The program inside goes to 1.1.0. Nothing sets the mark yet.
- **Decisions and variables in a frame's agreed plan** (workplan 13.10, spec 04 section 6.13; S7): `PLAN_STEP_KINDS` gains `if`, `otherwise`, `variable` and `set`. `if` and `otherwise` hold the `holds` steps right after them, at least 1, as `repeat` does (`HOLDING_STEP_KINDS`). No field is new, so no kept plan changes.
- **Film variables** (S2; `01-ast.md` section 1.1): variables that belong to the film, which every scene reads and sets, and which last from scene to scene. No block uses them yet.
- **A scene's tracks** (workplan 27.3, spec 24 section 4; S4): `SceneSetup.tracks`, left out when there are none. Each is `{ id, points, looped, rails }`, with `rails`, `{ gauge }` in metres, left out for a hidden line. Each is also a field of the scene's type, of type `Track`. A track with no field, or a field with no track, is refused, and so is a track that can't be drawn (`TRACK_LIMITS`).
- **Background sounds** (workplan 11.13; the owner's choice of 28 Dec 2026; S2 and S5): `Scene.background`, optional, a list like `Scene.music`, up to 20 a scene, for a line of its own in the Sound view.
- **"Stop here"** for music and for background sounds: `Scene.musicStop` and `Scene.backgroundStop`, each optional: `{ at, fadeOut }` in seconds. It silences what an earlier scene carries on into this one, until another cue starts on that line.
- **The words a 3D text starts with** (the owner's choice of 30 Dec 2026; S4, for S3 and S6): `SceneObjectSetup.text`, optional, only on an object of class `Text`, at most 1,000 characters (`TEXT_MODEL_LENGTH`), line breaks allowed. Without it, 3D text is a labelled outline until a block sets its words, as before.
- **Simple shapes and billboards** (the same choice): `StandIn.shape`, optional, one of `box`, `ball`, `cylinder`, `cone`, `disc`, `ring`, `billboard` and `text` (`STAND_IN_SHAPES`). `billboard` goes only with the class `Billboard`, `text` only with `Text`, and the others only with `Prop` (`classOfShape`). So a scene's cast and its frames can hold them, and Set up from storyboard makes each what it is. A stand-in without it is drawn as before, and so is one whose shape a build doesn't know.
- **How solid the ground is** (the owner's choice of 31 Dec 2026; S4, for S3 and S6): `SceneSetup.backdrop.groundOpacity`, optional, 0 to 1, only beside a `ground`. Without it, the ground's own. Choosing another ground takes it away. An older StoryStage draws the ground as solid as it's made.
- **Whether the Room is seen into from outside** (the owner's choice of 31 Dec 2026; S4, for S3, S5 and S6): `SceneSetup.backdrop.roomOpen`, optional, true or false, only beside a `ground`. Without it, the walls are solid from both sides. Choosing another ground takes it away. An older StoryStage draws solid walls.
- **A billboard's back colour** (the same choice): `SceneObjectSetup.backPaint`, optional, only on an object of class `Billboard`, a colour as `paint` is. Without it, the back is as the front.
- **Pictures on billboards** (the owner's choice of 30 Dec 2026; spec 03 section 1.9; S4, for S5, S3, S6 and S2): `manifest.pictures`, optional, a list of `{ id, file, label, width, height, bytes, licence, credit, source }`, `source` optional, with the files in `pictures/`; and `SceneObjectSetup.frontPicture` and `backPicture`, each optional, a picture's id, only on an object of class `Billboard`. `frontPicture` can be on a simple shape too, as its one picture (30 Dec 2026), and `pictureLayout`, optional and only `'net'`, says there that it lies as in Alice (31 Dec 2026). `pictureLight`, optional and only `'scene'`, says there that it's dim at night (31 Dec 2026; `ObjectChange.pictureLight`). A picture that's missing or damaged is taken off its billboards as the film opens, and never loses the film.
- **How thick a billboard is:** its stand-in's `size.z`, which meant nothing before.
- **`withObject` and `setObject` take `text`, `size` and `backPaint`** (S4, for S5's Backstage), and `addObject` takes `text`. `STARTING_SIZE` is the size a new shape starts at. No film kind refuses any of these.
- **Where a joint starts** (the owner's choice of 31 Dec 2026; spec 25; S4, for S3 and S6): `SceneObjectSetup.jointPlaces`, optional, each joint's distance from where its model has it, from -10 to 10 metres along each axis. Without it, nothing is moved. An older StoryStage leaves the joints where the model has them.
- **Whose axes an object's joint blocks go by** (1 Jan 2027; S4, for S3 and S6): `SceneObjectSetup.jointAxes`, optional, only `'alice'`: one of our people in the place of one of Alice's. Without it, the model's own. An older StoryStage opens and plays the film, and turns those joints by the model's own axes, so a limb can bend the wrong way.
- **Blocks that move a joint** (spec 25; Story API 0.20.0; S6 and S3): `move`, `moveToward` and `moveAwayFrom` on a joint, in a film's code. Only an Alice world brings them in, and no menu offers them. A build before 1.21.0 stops the film at one.
- **Blocks that move a joint** (spec 25; Story API 0.20.0; S6 and S3): `move`, `moveToward` and `moveAwayFrom` on a joint, in a film's code. Only an Alice world brings them in, and no menu offers them. A build before 1.21.0 stops the film at one.
- **Whose axes an object's joint blocks go by** (1 Jan 2027; S4, for S3 and S6): `SceneObjectSetup.jointAxes`, optional, only `'alice'`: one of our people in the place of one of Alice's. Without it, the model's own. An older StoryStage opens and plays the film, and turns those joints by the model's own axes, so a limb can bend the wrong way.
- **How a "play" sound block plays** (workplan 11.13; Story API 0.20.0; S2 and S6): `playAudio` takes the details `volume`, `fadeIn`, `fadeOut`, `playFrom` and `playTo`, each optional. A block without them plays as before.

## 1.20.0

26 December 2026 (workplan 7.21, issue 1393). An older file opens, is migrated, and keeps its original.

- **A scene's markers are in its code:** a marker of the set-up can have a field of the scene's type, of type `Marker`, with the marker's name. A block can then go to it or face it. A `Marker` field with no marker of its name is refused, and so are two markers with one name.
- **Migrating** gives each marker its field. A marker whose name something else in the scene has, or that couldn't be a name in code, gets the next free one (`marker3`): nothing could name a marker before, so nothing else changes.
- **A build before 1.20.0** can't open a film with a marker in its code. 1.19.0 says the file is damaged. A film with no markers opens to look at, not to edit.

## 1.19.0

25 December 2026 (decision 0097, workplan 10.12; S6, with S4). An older file opens, is migrated, and keeps its original.

- **A film is linear or interactive:** `manifest.filmKind`, `linear` or `interactive`, and always there. In a linear film, the events for a click or a key do nothing, and a question to the viewer gives an empty answer. Its blocks are kept.
- **A build before 1.19.0** opens the film to look at, not to edit, and plays it as interactive.
- **Migrating** makes a film interactive if it has an interactive block anywhere, and linear if it hasn't.

## 1.18.0

25 December 2026, with Story API 0.19.0 (S6; spec 21 section 8). An older file opens, is migrated, and keeps its original.

- **It marks 0.19.0's new blocks:** `walkTo`, `runTo`, `enterFrom` and `exitTo` for animals. A build before 1.18.0 doesn't know them, so it opens the film to look at, not to edit.
- **Migrating** changes nothing but the version.

## 1.17.0

24 December 2026, with Story API 0.18.0 (S6; spec 21 section 8). An older file opens, is migrated, and keeps its original.

- **It marks 0.18.0's new value,** `ModelPaint.original` ("original colours"), which takes a model's paint off. A build before 1.17.0 doesn't know it, so it opens the film to look at, not to edit.
- **Migrating** changes nothing but the version.

## 1.16.0

24 December 2026 (WP11.8, the owner's choice; with S2 and S5). An older file opens, is migrated, and keeps its original.

- **Learners head their own credits:** `manifest.ownCredits`, optional: `{ above, below }`, each a list of `{ heading, names }`, for what goes above and below StoryStage's own lines. Up to 20 headings in each place, 40 characters for a heading or a name, and 100 names in the film. Empty text is allowed.
- **It replaces `manifest.credits`,** which held names alone.
- **A build before 1.16.0** opens the film to look at, not to edit, and doesn't show these credits.
- **Migrating** puts the names of `credits` above, under "Story and code". An empty list goes.

## 1.15.0

24 December 2026, with Story API 0.17.0 (S6; spec 21 section 8). An older file opens, is migrated, and keeps its original.

- **It marks 0.17.0's blocks,** the camera looks: `focusOn`, `focusOnEverything`, `setColorLook`, `setDarkCorners` and `setSunFlare`. A build before 1.15.0 doesn't know them, so it opens the film to look at, not to edit.
- **Migrating** changes nothing but the version.

## 1.14.0

23 December 2026, with Story API 0.16.0 (S6's #1220; spec 21 sections 5 and 8). An older file opens, is migrated, and keeps its original.

- **Lights a learner places:** an object in a scene's set-up may be of the class `Light`. It gains `light`, optional and only for a light: its `colour` (a paint name or `#rrggbb`), `brightness` (0 to 1), `reach` (metres, above 0) and, for a spotlight, `coneDegrees` (1 to 160), where they differ from its Backstage item's.
- **It marks 0.16.0's blocks,** `setBrightness`, `setColor` and `setReach`, and their questions.
- **A build before 1.14.0** can't open a film with a light, as it doesn't know the class (the owner, 23 Dec). It opens any other 1.14.0 film to look at, not to edit.
- **A film may have more than three lights.** Only the first three shine.
- **Migrating** changes nothing but the version.

## 1.13.0

23 December 2026, with Story API 0.15.0 (S6's #1206; spec 21 section 8).

- **It marks 0.15.0's blocks,** `makeEffect` ("make smoke") and `setWeather` ("change the weather to rain"). A build before 1.13.0 doesn't know them, so it opens the film to look at, not to edit.
- **Migrating** changes nothing but the version.

## 1.12.0

A scene can turn its shadows off (spec 21 section 3, WP26.3; the owner's choice of 23 Dec 2026 that every film has shadows, with S3 and S5). An older file opens, is migrated, and keeps its original.

- `SceneSetup` gains `shadows`, optional: everything casts a shadow unless it's `false`. A film made before has none, so its shadows are on.
- **It also marks Story API 0.14.0's new blocks** (`doMove` and the ways of walking), which came without a raise. A build that reads 1.11.0 opens a 1.12.0 film to look at, not to edit. Before, it opened a film with those blocks and then refused every edit. From here, each Story API release that adds blocks raises this version (spec 21 section 8).
- **The migration** changes nothing but the version.

## 1.11.0

Where an imported sound came from (spec 03 section 1.7; the owner's choice of 28 Nov 2026, on S2's question in reviewing spec 17 section 2b, with S2 and S5). An older file opens, is migrated, and keeps its original.

- `SoundClip` gains `licence` and `credit`, required, and `source`, a page required for the CC licences and optional for "I made it" and "not sure". The licence is one an import may have (`IMPORT_LICENCES`), never a shipped item's own.
- `licensedSound` gives a clip its licence from the learner's answers on the licence step, with the credit made from its label. A CC BY clip trimmed shorter than its file is credited as changed. `withSoundLicence` changes a clip's licence in the production, one undo step. `SOUND_LICENCE_PROBLEMS` gives the step's words.
- `importSound` gives a new clip "not sure" until the licence step says.
- The rules are shared with a model's import: `captureLicence`, `LICENCE_CHOICES`, `needsSourcePage` and `webPage` move into `@storystage/backstage` (`licence-capture.ts`), and `@storystage/backstage-import` keeps `licenceRecord` and the model's words.
- `checkReferences` checks each clip's licence, that it has a credit line of up to 400 characters, and its page. The credit can't be made again from the file, since a maker's name is only in it, as for a model.
- **The migration** gives each clip of a 1.10.0 file "not sure" and the credit "<label>, source not checked", so the film shows in school and its maker sets the licence before Export for distribution (`mayDistribute`).

## 1.10.0

3D text is `TextModel` in code, as `Text` is words (spec 02 section 1, rule 3; the owner's choice of 22 Nov 2026, from S6's review of #642, with S6 and S7; spec 03 sections 1.2 and 2.1). An older file opens, is migrated, and keeps its original.

- **The first migration that changes the program:** `FormatMigration` gains an optional `program` step, given the opened program and the scenes once every part's shape is checked, before `checkReferences`. 1.9.0 to 1.10.0 retypes the field of each set-up object of class `Text` that was typed `Text`, and the `extends` of each class that extends `Text`, as `TextModel`. Every other field, variable and input of type `Text` stays words. An input, variable or list typed `Text` that held 3D text (as the Alice importer made them before) stays words, and the program check shows where: it is the learner's own code, so the file isn't damaged (S6's note).
- `storyAncestor` gives the story type a field's type reaches and the class that is (`classOfType`), so the set-up is checked class against class. A set-up object of class `Text` whose field is words is damaged, in its own words.
- `addObject`'s field is of `typeOfClass(class)` (S6's, `@storystage/story-api`): `TextModel` for 3D text.
- Older builds call a 1.10.0 film with 3D text damaged rather than opening it read-only, as they read `TextModel` as no class. The owner accepted this.

## 1.9.0

Sound in a film (decision 0076, the owner's choices of 21 Nov 2026; spec 03 sections 1.7 and 2.3). Optional, so an older file opens, is migrated, and keeps its original.

- `sounds/` and `manifest.sounds`: the learner's imported clips (`SoundClip`), MP3, WAV or M4A by their first bytes, kept as picked, with `length`, `bytes` and the `trim` set once on import. Within `SOUND_LIMITS`: 25 MB and 10 minutes a file, 150 MB a film. `importSound`, `withSound`, `withoutSound` and `soundTypeOf` are in `sound.ts`, with `SOUND_ACCEPT` for the file input.
- `manifest.mix`: the Speech, Music and Sound FX tracks' volumes (`SoundMix`; `SOUND_MIX_DEFAULT`).
- `Scene.music`: music cues on the scene's timeline (`MusicCue`: `sound`, `start`, `from`, `to` in the trimmed clip's time, fades, `loop`, `volume`, `carriesOn`). One cue at a time, crossfading as the next starts; carried music plays on into later scenes until another cue starts. `withSceneMusic` writes them, and duplicating a scene copies them.
- `ProductionFiles.sounds` carries the files. A file whose sound isn't what its manifest says (size, or type by its first bytes) is damaged.

## 1.8.0

A plan can repeat several steps as one loop (the owner's choice of 21 Nov 2026, before the full evaluation run; spec 04 section 6.8, agreed with S7; spec 03 section 6).

- `PLAN_STEP_KINDS` gains `repeat`. A `repeat` step holds the `holds` steps right after it, as a count block holds the blocks under it; its `repeat` is how many times they run, from 2.
- `PlanStep` gains `holds`, required: 0 on every step but a `repeat` step, which holds from 1 to the steps after it in its list. `checkFramePlan` and `isFramePlan` check that and no more. What a repeat may hold is the Prompter's plan check (section 6.3), so those rules can change without a new format.
- **The migration changes frames:** `FormatMigration` gains an optional `frame` step, run on each frame file before its shape is checked. 1.7.0 to 1.8.0 gives every step of a kept plan `holds` 0, so a 1.7.0 file opens, is migrated, and keeps its original. A 1.8.0 plan whose steps lack `holds` is dropped whole when the file opens, as any misshapen plan is.

## 1.7.0

In Plan only, a frame's plan keeps the steps code ticked off as the learner built them (S7's ask, WP13.9; spec 04 section 6.6; spec 03 section 6). Optional, so an older file opens, is migrated, and keeps its original.

- On a frame's plan: `done`, the ticked steps by number from 1, ascending, each once, none past `agreed`, and may be empty. It follows the code, so undoing a block takes its tick back. Present, even empty, it marks a plan the learner built; a plan the Prompter built has none. A plan whose `done` breaks these rules is dropped whole when the file opens, as any misshapen plan is.
- `ProductionSession.keepPlans` keeps plans on their frames outside the history, as `annotate` keeps check results (the owner's choice of 20 Nov): no undo step, and undo and redo leave them. A learner's own step that changes a frame's plan takes over from it.

## 1.6.0

A frame keeps the plan the learner agreed with the Prompter (S5's ask; spec 04 section 6.7; spec 03 section 6). Optional, so an older file opens, is migrated, and keeps its original.

- On a frame: `plan`, `{ agreedAt, shown, agreed }` (`FramePlan`), each step a `PlanStep`, within `PLAN_LIMITS`. Written with `withFramePlan` in the same undo step as the build; one that doesn't fit is dropped whole when the file opens, never the file.

## 1.5.0

A set-up object can start posed (S3's #424, for S5's Pose panel; 07-ux section 7.2; spec 03 section 2.2). Optional, so an older file opens, is migrated, and keeps its original.

- On a set-up object: `joints`, each joint's turn from its rest pose, in the joint's own axes, as a unit quaternion (`{ x, y, z, w }`). A joint left out stays at rest.
- Only the learner's choices: when the file opens (`keptJoints`, `pose.ts`), a name that isn't a well-formed joint id (`JOINT_ID`, never Object's member names), a turn more than 1e-3 off unit length (`POSE_TOLERANCE`) or not four finite numbers, joints that aren't an object, joints past 256 (`POSE_JOINTS_MAX`), and the whole pose of a declared stand-in or of a class with no joints are dropped, never refused. A pose with nothing left is left out. Kept turns are as written. Whether the model has a joint is the stage's to judge.
- `setObject` carries a pose (`ObjectChange.joints`) in one undo step, and refuses one the file would drop.
- An opened production lists what was dropped in `dropped`, for developers: a pose's entries, and now voices and frame checks too.

## 1.4.0

A production keeps its characters' speak-line voices (S1, WP14b; spec 06 section 4.3). Optional, so an older file opens, is migrated, and keeps its original.

- On the manifest: `voices`, each character's `CastVoice` by the name of its set-up objects, within `VOICE_LIMITS` and `BASE_VOICES` (`voices.ts`, which `@storystage/speech` now imports). Only learners' choices: a voice that doesn't fit, or whose character is gone, is dropped when the file opens, never refused.
- Renaming a scene object in code carries its voice to the new name in the same undo step.

## 1.3.0

A frame can keep its latest automatic check against the storyboard (S2, WP11c; spec 08 section 9.6). Optional, so an older file opens, is migrated, and keeps its original.

- On a frame: `check`, `{ basis, items, kept }` (`FrameCheck`, `CheckItem`, `CHECK_KINDS`, `CHECK_OUTCOMES`), within `CHECK_LIMITS`. Only a cached result: one that doesn't fit is dropped when the file opens, never refused.
- `ProductionSession.annotate` saves results outside the undo history; a frame's `kept` changes through the history as before.

## 1.2.0

A stand-in can carry its size (S6, for imported Alice worlds; spec 19). Optional, so a 1.1.0 or 1.0.0 file opens, is migrated, and keeps its original.

- Wherever a stand-in can be (a set-up's objects, a scene card's cast, a frame's sketches): `size`, its box in metres at scale 1 (`x`, `y`, `z`), each more than 0 and at most 1,000 (`STAND_IN_SIZE_MAX`). Only the set-up uses it: the stage draws the box from it.

## 1.1.0

What the Screening room keeps (WP11b, asked for by S2). Both fields are optional, so a 1.0.0 file opens, is migrated, and keeps its original (spec section 1.2).

- `storyboard.json`: `cards[].retakeNotes`, a learner's notes for retakes of a scene (WP11.2).
- `manifest.json`: `credits.names`, the names learners chose for the end credits (WP11.4).

A file with a note over 200 characters, a name over 40, or more than 40 names is refused (`TEXT_LIMITS`).

## 1.0.0

The first version.
