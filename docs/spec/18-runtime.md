# 18 Runtime

- **Covers:** The interpreter's rules: time, order, values, events, limits, and the points spike 1.4 left for WP6
- **Work package:** WP6
- **Owner:** S2
- **Status:** written for WP6. The code it governs is `packages/runtime`.

## 0. Decisions this spec relies on

- [0010 Language](../decisions/0010-language.md): an interpreter in a Web Worker, with a scheduler for do together.
- Spike [1.4](../decisions/spike-1.4-scheduler.md): a cooperative, discrete-event scheduler, and the six design rules in `docs/spikes/REPORT.md`.
- `01-ast.md`, `02-story-api.md`, and threat F7 in `15-security.md`.

## 1. Time and order

- Scene time is whole microseconds, so sums of durations never drift.
- Every run has a total order, **(time, thread number)**, so a program always gives the same commands, whether it's paced by the wall clock or by `advance`.
- A thread is a strand of the program. The entry method is one, each child of a `doTogether` or `eachTogether` is one, and each run of a listener is one. Children start in list order at the moment their parent reaches them. `doTogether` ends when its last child ends.
- Time passes only when a thread sleeps, in a Story API call. Everything else takes no scene time.
- **Asking the stage stops everything.** When a thread asks a question ("distance to"), no thread runs until the answer comes. It's slower than letting others run on, but the answer can't then depend on the order of messages, so runs repeat. The commands made so far go to the stage before the question, so the answer knows of them: a walk straight after an instant move is timed from where the move put the walker.
- **The shown picture waits while a frame is late.** Each question needs a trip to the page and back, and a page busy drawing gets one through for each picture. So when the next animation frame comes and the last one's `frame` isn't done, the Screening room and Rehearse stop drawing until it is (`hold`): the picture had nothing new to show. Before (S6, 31 Dec 2026), a game asking ten questions every quarter of a second, with 66 ms a picture, showed 6 new moments in 12 seconds and stood still for 5; now it shows 127. Rehearse to here holds the picture too, as a jump in the Screening room does. A window that changes size clears the picture, so the shown stage takes the new size just before it next draws, and keeps the last picture until then (S3, S5).
- **Which blocks are running.** `highlight` says which blocks are running whenever that changes, as of the end of an advance, for highlighting. It misses a block that starts and ends between two frames. For measuring (spec 08, section 1), a fixed-step run started with `trace` also sends `ran`: every block (call statement) that started since the last message, at the scene time it started, before that advance's `commands`.

## 2. Values

A value is a number, text, true or false, nothing (`none`), an object, an enum value, a joint, or a list. Objects are equal if they're the same object; enum values if type and value match; joints if they're the same joint of the same object; lists if they have the same items in the same order (section 3.5).

- **A joint** (`02-story-api.md` section 5) is an object and one of its joints, `{ kind: 'joint', object, joint }`. The Story API's blocks turn it (`02-story-api.md` section 2b, rule 12), but it doesn't move (decision 0051). `getJoint` makes one from a `JointId` without asking the stage, so a joint the model hasn't got is the stage's `unknown_joint` when a block uses it (the editor says `noSuchJoint` before that). `getJointChain` asks the stage (`jointChain`) and gives the chain's joints from the root out, or an empty list. Both are the runtime's (`runs: 'runtime'`), in `JOINT_LIBRARY`; anything else is a `bad_value` fault at the block, and an answer to another question a `protocol` fault.
- **A field with `initial: null`** is the scene object of that name, until something is assigned to it. Assigning changes which object the field holds, as in Alice.
- **A field with a value** is worked out the first time it's read, on each object separately. One of the scene's that the viewer sees (`shown`) is worked out as the scene starts, in every kind of run (section 3.4).
- **`and` and `or` stop early,** as in Alice.
- **What a program can't do** is a `bad_value` fault at that block: divide by zero, do arithmetic on something else, call anything on nothing, count a number that isn't whole, or end a function without a return.
- **A block nothing runs yet** is a `not_built` fault at that block. None is left today, but a film from a newer StoryStage may have one.
- **A program in a newer format** (`schemaVersion` above this build's) is checked at `load` as `openProgram` checks it (`01-ast.md` section 7): unknown properties and kinds are let in, and a damaged one is still a `protocol` fault. An unknown property is passed over, so a block plays as this version knows it. An unknown kind of block, value or place to put one, or an unknown event, is a `not_built` fault there, never skipped without a word, unless the block is turned off. An unknown choice (`enum`), in a film of any version, is a `bad_value` fault, so the stage is never asked for a shot or an effect it hasn't got; a joint's name is the model's, so it isn't checked. A linear film leaves unknown events out with the viewer's (`playedProgram`). When the film's format or its program is newer, the words say to update StoryStage wherever the film stops, as nobody can change it here. Only `protocol` and `internal` keep their own.

## 3. Calls

- **A parameter left out** gets its default, worked out in the called method.
- **Arguments** are worked out in sorted order, so the order doesn't depend on how the program was built.
- **Story API calls** go to a `StoryLibrary`: one function per block, which emits stage commands, sleeps, asks the stage and returns a value. A question (`yield { kind: 'ask', query }`) resumes with the stage's whole answer, a `StageQueryResult` such as `{ kind: 'distance', value: 2.5 }`, not its `value` alone. WP4.3 supplies it (S3): `STORY_LIBRARY` in `@storystage/story-api`, which fits the runtime's type as it is. A block refuses a value it can't use by throwing `StoryFault`, and the runtime reports that as a `bad_value` fault at the block, with the block's own words in `detail`, whether it refuses straight away or after waiting. The runtime holds only what the catalog marks `runs: 'runtime'`.
- **Random numbers** come from the run's seed, so deterministic runs repeat (WP6.5): section 3.3.

### 3.1 Ending a scene (WP8.3)

Agreed with S4 on 8 Nov 2026. The player's side, which decides what plays next and how, is `03-production-format.md` section 3.1 (`playback.ts`). The runtime only reports which block ran.

- **`load` names the production's scenes,** in `scenes`. A scene in code is text (`02-story-api.md` section 3a), so the runtime can check it against this list.
- **`goToScene(scene)`, `crossfade(scene; duration)` and `fadeToBlack(; duration)`** each end the run at once: every strand stops, including blocks alongside in a do together, and no more of the scene's code runs. A block in a listener does the same, which is how a story branches.
- **The worker** sends the commands so far, then `sceneChange` with the scene time and a `RuntimeSceneEnding`. Nothing follows it: no `finished`, no `stopped`. `RuntimeSceneEnding` is the production's `SceneEnding` without `finished`, declared here because the runtime can't depend on `production`.
- **Defaults and faults.** `duration` defaults to 1 second. An unknown scene, a scene that isn't text, or a negative duration is a `bad_value` fault at that block.
- **The next scene** comes in a new `load`, which the same worker accepts after a scene change, a stop or a fault. It starts afresh, at scene time 0. Nothing carries over between scenes but the film's own variables.
- **A scene that ends by itself** is the player's to see, from `finished`. The runtime sends nothing more. `finished` has two times: `at`, the end of the step the scene's script finished in, which the scene's ending goes by, and `done`, the exact moment, for how long the scene is (spec 03, rule 11).

**The film's own variables** (`01-ast.md` section 1.1; protocol 5):

- **They go in with the scene:** `load` has `variables`, what each holds as the scene begins, by id. One that isn't there, or holds another kind of value, has its start value.
- **They come back as they change:** `variables` gives each change with the scene time it happened, before the `commands` of the same step and before a `sceneChange`. Only the last value of each at one moment is sent, so a loop that counts to 1,000 sends one.
- **What counts is what the scene had done when it ended,** to the exact time (`ProductionPlayer.endedAt`), whichever picture noticed. The worker runs ahead of the picture, so a timer that went off after that end, or during a fade, is left out. The film is then the same at any picture rate.
- **They're kept** when the story goes back to an earlier scene. Only playing the film from its beginning starts them again.

The catalog still marks the three blocks `runs: 'needs:sceneChange'`. They're the runtime's now, so S6 can mark them `runs: 'runtime'`.

### 3.2 Questions to the viewer (WP27.6)

"Ask yes or no", "ask for words", "ask for a number", "ask for a whole number" and "ask to choose" (`questions.ts`; [spec 22](22-games-and-rides.md) section 7; protocol 6).

- **A question stops everything, and scene time with it:** every strand and timer. The worker sends all that came before that moment, in `commands` with `until` just short of it, then `question`, with an `id`, what's asked and the exact time. It runs nothing more until `reply` with that `id`. Live, scene time then goes on from the question's moment, however long the answer took.
- **`Question`** has its `kind` (`yesOrNo`, `words`, `number`, `wholeNumber` or `choice`), the maker's `message` and, for `choice`, the `choices` to show, by S6's `choicesToShow`: one that reads the same as an earlier one is left out, and one alone will do.
- **An answer that doesn't fit is ignored,** and the question stays: a number that isn't finite, one that isn't whole for `wholeNumber`, words that aren't one of the choices. No words at all is a fair answer to `words`.
- **Two at one moment** come one after the other, each with its own `id`.
- **A list that can't be shown** is a fault at the question, whoever is there: `bad_choices` for one with nothing to choose or a choice with no words, `many_choices` for more than six, and `long_choice` for one over 40 characters. The program check has already refused the ones it can see.
- **Whether anyone can answer** is what the main thread last said in `viewer`, whatever is loaded. Until it says so, nobody can. With `from`, nobody can until that block starts, which is for Rehearse to here.
- **When nobody can,** a question gives its empty answer at once: no, no words, or 0. A `while` loop that comes round to the same question again waits there for good, as a scene does for a click that never comes: "while the answer isn't Paris, ask" would otherwise never end. That goes for a question in a method the loop calls, too. "For each" and "count" loops carry on.
- **`finished`** is sent once the scene's script has ended, or waits so with all it started ended or waiting too. So the scene ends as any other does.

### 3.3 Chance (WP27.8)

`randomNumber` and `randomItem` (`chance.ts`; [spec 22](22-games-and-rides.md) section 7.3; protocol 7).

- **Each random block has its own line of numbers for each strand that uses it,** begun from four things: the run's seed, which visit to the scene this is, what the strand is known by, and the block's id. So another random block never changes it, nor does the order that strands run in.
- **A strand is known by what started it:** the scene's own method; or an event's block, the objects it was for, and how often it has run for them. Then, for each "do together" or "each together" on the way, that block and the place in its list. One in a loop goes on with its line each time round.
- **A variable's start value by chance** has its own line, so it's the same whichever strand reads it first.
- **`load` has `chance`:** the run's own `seed`, the same in every scene, and the `visit`, 1 for the first. The player counts the visits (`ProductionPlayer`), and a jump into the film gives it the scenes before (`before`), so its chances are the film's there. Rehearse and the check play one scene, as a first visit.
- **Ends that aren't whole** for a whole number, and a list with nothing in it, are `bad_value` faults at the block.
- **Today's block of the scene** (`getRandomWholeNumber`) keeps the line that all of them share, from `load`'s `seed`.
- **An interactive film's chances are new each time it's played from the beginning** in the Screening room (`ScreeningPlayerOptions.newSeed`), today's block included. Such a film is followed live, as one that waits for the viewer is. A jump into it, measuring, Rehearse, the check and exports keep the fixed seed, and so does every linear film.

**Planned for the bigger release after 0.1.2 (WP27, 0105, [spec 22](22-games-and-rides.md)), not built:** control events.

### 3.4 Variables shown to the viewer (WP27.1)

A score on the screen ([spec 22](22-games-and-rides.md) section 2.1; protocol 8).

- **The scene's own come in `shown`,** sent and shaped as `variables` is: each change with the scene time it happened, the last value at any one moment, before the `commands` of the same step. Each one's start value comes at 0. The film's own come in `variables` already.
- **The page holds each change until its picture gets there** (`Playback`), as the worker runs ahead: otherwise the score would change before the coin is picked up.
- **`Playback.shown()`** and the `shown` event give the list to draw: `id`, `words` and `value`, the film's variables first and then the scene's, each in the order they were made. `ScreeningState.shown` and `RehearsalState.shown` hold it for the two players. It has every variable shown, so what draws it keeps to four.
- **The list is empty** in a linear film, in an export or a check, and once play is stopped. At the film's own end, the last values stay with the last picture.
- **A start value that can't be worked out** stops the scene as it starts, with a `bad_value` fault.
- **"Checked" stays** when a variable is shown or not: the check's hash leaves out `shown`.

### 3.5 Lists (WP27.9)

What a list does as a film plays ([spec 22](22-games-and-rides.md) section 2.2; protocol 10). Items count from 0.

- **A list never changes.** Setting an item makes a new list, with that item changed, and puts it in the variable or field that holds the list. So each variable, method input and loop has a list of its own, and nothing is copied until an item is set.
- **Two strands can each set an item of one list,** and both stay: every place is worked out before the list is read, and nothing waits from there until the new list is in the variable.
- **An item of anything but a variable or a field** (what a function gives, say) can be set, but nothing keeps it.
- **An item that isn't there stops nothing.** Its place may be too high, below 0 or not whole. Reading one gives 0, no words or false, by what the list's first item is. Setting one changes nothing. In an empty list, or one of anything else, there's nothing to give, so reading is a `bad_value` fault. A place that isn't a number is one too.
- **The worker says so in `noItem`,** the first time for each block in a run: the block, the place, the list's length and what the block did. It goes before the `commands` of the same step, and before the `error` where the film stops.
- **It isn't said once a question has had its empty answer** (section 3.2), as the place may come from that, and nothing may be wrong for a viewer.
- **`Playback` puts it in words** (`noItemWords`), with the name of the variable that holds the list. It gives a `noItem` event; or, where the film stops, the `error` event has those words. Only Rehearse and the check use the event. The check also leaves it out in a scene that uses the film's own variables, if the film asks the viewer anything, as one may hold an empty answer from another scene.
- **A search that runs off the end of a list** can go round for ever, as every item past the end is alike. That's an `infinite_loop` fault as before (section 4), after the `noItem` that says why.

## 4. Limits

So that a program can't hang the app (WP6.3, F7). Each is a fault at the block concerned, and Stop always works, by ending the worker.

| Limit | Value | Fault |
|---|---|---|
| Turns of one loop with no time passing | 100,000 | `infinite_loop` |
| Statements and loop turns at one moment of scene time, across all threads | 1,000,000 | `time_slice` |
| Calls in progress in one thread | 200 | `recursion_limit` |
| Characters in one text | 1,000,000 | `bad_value` |

A loop that takes time can run for ever: that's a film of a spinning windmill. A fault stops the whole run, as an exception does in Alice, and the studio explains it in plain words with the block highlighted.

## 5. Events

Listeners are those of the scene's type (`02-story-api.md` section 6). Their `args` and `details` are read once, as the run starts.

- **`sceneStart`** listeners and **timers** start with the entry method. A timer waits its seconds, fires, and repeats. It must be above zero.
- **Stage events** are handled at the worker's present, not at their `at`, which may be slightly behind it because the worker runs ahead of the clock.
- **A click** runs `clickOnScreen` first, then `clickOnObject`, if it hit an object in `setOfVisuals` (or any object, if there's no `setOfVisuals`). Both get the click's `x` and `y`: fractions of the picture from its left and bottom edges, as the stage gives them. It hits what's drawn there: not something at opacity 0, nor a wall seen from the side that isn't drawn, so from inside something the click goes through to what's outside, as in Alice 3.
- **A key** runs `keyPress`, then `numberKeyPress` or `arrowKeyPress` if it's a digit or an arrow, then `moveWithArrowKeys` for an arrow. Under `moveWithArrowKeys`, a press is one step: up and down move the object 0.25 m, and left and right turn it a sixteenth of a turn, each over 0.25 seconds. If the arrow is still down as the step ends, the object goes on at 2.5 metres or a quarter turn a second, in short moves of 0.05 seconds, until the arrow is let go. The browser's repeats start nothing while it goes, so two arrows held both go on. A pause, a question and the end of the scene stop it, as a key let go meanwhile may not be heard. If the key is heard again after that, it's still down, so the object goes on without another step.
- **`heldKeyPolicy`.** The browser repeats a held key, so the stage sends `key` again and again, then `keyRelease`. A key's first `key` since its release is a press, and the rest are repeats. `fireMultiple` (the default) fires on the press and every repeat, `fireOnceOnPress` on the press only, and `fireOnceOnRelease` on the release only. Each key is followed separately. **Two keys held at once:** a computer repeats only the key that went down last, so the stage repeats the others itself (`HeldKeys`, S2, 31 Dec 2026), at the pace last seen from the computer, and at most once for each picture drawn. One key held is left to the computer, so whoever has slowed its repeats down, or switched them off, keeps that: until the computer has repeated a key, the stage repeats none. A press lasts from scene to scene: `Playback` keeps which keys and buttons are down and sends them as a scene has loaded (`held`, protocol 9), so what's still held there is a repeat, not a new press (S1, 29 Dec 2026). The picture lets go of its keys when the viewer leaves the window, when the page is hidden, and when the browser's own right-click menu opens (S3, 31 Dec 2026), but not when something else on the page takes the focus, as an on-screen key does.
- **The joystick** (`steerWithJoystick`, spec 22 section 5.2) sends the stage one `steer` command each time the push changes, for each thing steered. Nothing needs it to have an end: a scene is over when its code is, and a pause or an open question stops the scene's clock, and the push with it. If two events steer the same thing, the later one in the scene counts. `speed` is read as the scene starts, and one of 0 or less stops the film there. `Playback` keeps where the joystick is, even while a scene loads, so the next scene starts with it as it is.
- **Its buttons** (`buttonPress`) work as keys do, but `heldKeyPolicy` left out means `fireOnceOnPress`. Two events for one button both run.
- **`multipleEventPolicy`:** `ignore` drops a firing while the last run is going, `enqueue` runs it afterwards, and `combine` runs it at once alongside. A listener that doesn't say has `ignore`, but `droppedOn` has `enqueue`, so each drop has its turn, with what was dropped and what it was on (S1, 28 Dec 2026). For `clickOnObject`, each object has its own: a click on the fox runs its blocks while the penguin's run. `ignore` drops only a second click on the same object, and `enqueue` waits only for that object's own runs (the owner, 30 Dec 2026, for every film; Alice counts for each object too, as S6 found). Every other event has one for the whole listener. Ones still waiting when the scene ends, or starts again, never run.
- **`collisionStart`, `collisionEnd`, `proximityEnter` and `proximityExit`** match their sets either way round, and hand over `a` from `setA` and `b` from `setB`. A proximity listener fires only for the stage events at its own `distance`.
- **`droppedOn`** (spec 23, section 9) hands over `object`, what the viewer let go of, and `target`, what it's on. The stage lists everything it's on, in order. The first of those that any `droppedOn` names with that object counts, and every listener naming those two fires. It's never matched the other way round. The stage's `drag` fires nothing: the player uses it, as a sign that the viewer took part.
- **`viewEnter` and `viewExit`** fire for an object in their `set`, handing it over as `model` (decision 0051).

**What the stage watches.** Proximity and view tests cost something on every frame, and only listed objects can be moved by the viewer, so the stage does only what it's told (`Stage.watch`). As the run starts, once the listeners' arguments are read, the worker sends `watch`, before any commands:

- one proximity watch (`a`, `b`, `distance`) for each `proximityEnter` or `proximityExit` listener;
- one view watch (`objects`) for each `viewEnter` or `viewExit` listener;
- one `viewerMove` watch (`objects`) for each `letViewerMove` listener, which does nothing else: the stage does the moving (spec 23).

It's sent even when it's empty, so the main thread can always hand it on. A distance below zero, or a set that isn't a list of objects, is a `bad_value` fault at the listener. Collisions need no watch.

## 6. What spike 1.4 left open

| Question | Answer |
|---|---|
| Reading the scene back | Section 1: everything waits for the answer. The worker can't run ahead of a question, so a program that asks a lot runs close to the clock |
| Moving while turning | The stage's answer, not the runtime's. Commands are relative and additive, as the spike's rule 4 says; the stage works out the path (`stage-commands.ts`) |
| Events while the last run is going | `multipleEventPolicy` (`02-story-api.md` section 6): `ignore` by default, as in Alice, and `enqueue` for `droppedOn` |

## 7. Tests

| Rule | Test | Level |
|---|---|---|
| Time, order, asking, faults, stop | `scheduler.test.ts` | Unit |
| Every statement and expression kind, values, calls, limits, determinism, highlighting | `interpreter.test.ts`: small programs, each run and checked | Unit (the semantics suite) |
| `STORY_LIBRARY` fits, runs, and its refusals are bad values at the block (section 3) | `story-faults.test.ts` | Unit |
| The worker's protocol, both modes, pause, speed, every event kind, `heldKeyPolicy`, the `watch` message (section 5) and `trace` | `serve.test.ts`, over `inMemoryPorts` | Unit |
| The film's own variables: into a scene, out of it as they change, and on to the next at any picture rate (section 3.1) | `serve.test.ts`; `playback`'s `film-variables.test.ts` | Unit |
| Ending a scene: the message, stopping every strand, defaults, faults, and loading the next scene into the same worker (section 3.1) | `serve.test.ts`, "ending a scene" | Unit |
| The TR1 evaluation programs in StoryStage 2 AST (the WP6 done-when): the 21 rows of `docs/eval/requests.jsonl` that build code, and the `penguin-animated` start. Each passes its row's code checks, is valid, and runs on `STORY_LIBRARY` sending the commands it should, `anim-06`'s head turn included | `tr1.test.ts` | Unit |
| Questions to the viewer: holding, answers, loops, and nobody there (section 3.2) | `questions.test.ts`, over `inMemoryPorts`; `playback.test.ts` | Unit |
| Chance: each block's own line, strands, visits, seeds and faults (section 3.3) | `chance.test.ts`; `player.test.ts`; `screening-player.test.ts` | Unit |
| Lists: one for each variable, input and loop; items set at once; equal lists; items that aren't there, and their words (section 3.5) | `interpreter.test.ts`; `playback.test.ts`; `packages/check`'s `runner.test.ts` | Unit |
| Joints: `getJoint` and `getJointChain` through `serve`, on the Story API's blocks | `joints.test.ts` | Unit |
| Fast-forward to a block (WP6.4) | With WP7.4, which drives it through fixed-step `advance` | Unit |
