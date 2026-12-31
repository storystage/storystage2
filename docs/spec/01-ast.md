# 01 Ast

- **Covers:** Node kinds, JSON schema, ids, edit operations, undo, text view, versions
- **Work package:** WP2
- **Owner:** S2
- **Status:** written for WP2.1. The code it governs is `packages/ast`.

## 0. Decisions this spec relies on

- [0010 Language](../decisions/0010-language.md): a typed AST stored as JSON with stable ids.
- [0011 Project file](../decisions/0011-project-file.md): the AST as JSON inside the `.storystage` zip, as `program.json`, one program per production (`packages/production`, `ZIP_LAYOUT`).
- [0009 Blocks](../decisions/0009-blocks.md): two editors over the same AST (`14-editors.md`).
- Spike [1.4](../decisions/spike-1.4-scheduler.md) and spike [1.5](../decisions/spike-1.5-editors.md): the scheduler and the shared drop rule this model has to serve.

**What this package may know.** `ast` depends on nothing, not even the DOM (`00-architecture.md`). So it doesn't know the Story API: the names of procedures, functions, classes, enums and events are plain strings here. Whether `cat.move` exists, and whether its `amount` may be text, is checked against the Story API metadata (WP4.2) by a check the caller passes in (section 4.5). This spec fixes everything else: the shape of a program and every rule that holds whatever the Story API says.

**Words.** Everything here is for developers. None of it reaches a learner except the refusals in section 4.4 and the labels in section 4.3, which follow `CLAUDE.md` rule 9.

## 1. Node kinds

A program is a tree of **nodes**. Every node has an `id` (section 3), a `kind`, and may have `copiedFrom`. TypeScript types: `packages/ast/src/nodes.ts`.

**Program.** The root isn't a node (it has no id), since nothing ever refers to it.

| Field | Type | Notes |
|---|---|---|
| `schemaVersion` | string | Semantic version of this format (section 7) |
| `types` | list of `type` | The whole program |
| `variables` | list of `field` | The film's own variables (section 1.1). Left out when there are none, never empty |

A production has one program. Each scene is one `type` extending `Scene`, whose script method `Scene.method` points at (`03-production-format.md`). A learner's own class, such as a `Cat` with a `hop` procedure, is a `type` extending a Story API class, and every scene can use it.

**Declarations.**

| Kind | Fields | Notes |
|---|---|---|
| `type` | `name`, `extends`, `fields`, `methods`, `listeners` | `extends` is a type reference |
| `field` | `name`, `type`, `initial` | `initial` is an expression, or `null` for a scene object, whose start is in the scene's set-up (`SceneObjectSetup`). A variable may have `shown`: the words the viewer sees beside its value as an interactive film plays (spec 22, section 2.1). Left out when it isn't shown |
| `method` | `name`, `returns`, `params`, `body` | `returns` is a type reference (a function) or `null` (a procedure) |
| `parameter` | `name`, `type`, `default` | Belongs to a method or a listener. `default` is an expression or `null` |
| `listener` | `event`, `args`, `details`, `params`, `body` | `event` is an event kind from the Story API. `args` holds what the event needs (`seconds`, `setA`), `details` its optional settings (`multipleEventPolicy`, `setOfVisuals`). `params` are the values the event gives its handler (`02-story-api.md` section 6) |

A scene object is a `field` with `initial: null`. Its name is the `ObjectId` the stage knows it by, in that scene's set-up, so renaming one also changes the set-up (section 4.6). A new scene has a `camera` field and an empty `myFirstMethod`; `newProgram` and `newSceneType` build these.

**Statements.** Every statement may have `enabled: false`, meaning the learner has switched it off. It is left out when the statement is on, so each program has one form.

| Kind | Fields | Notes |
|---|---|---|
| `doInOrder` | `body` | |
| `doTogether` | `body` | |
| `count` | `times`, `body` | |
| `while` | `condition`, `body` | |
| `forEach` | `item`, `items`, `body` | `item` is a `loopItem` declaration, `items` an expression |
| `eachTogether` | `item`, `items`, `body` | As `forEach`, all at once |
| `if` | `condition`, `then`, `else` | Alice's `else if` chains import as nested `if`s |
| `local` | `name`, `type`, `value`, `constant` | `value` is required (no empty slots). `constant: true` may be left out |
| `assign` | `target`, `value` | `target` is a `variableRef` to a non-constant, a `fieldRef`, a `filmRef` or an `arrayItem` |
| `comment` | `text` | |
| `call` | `target`, `callee`, `args`, `details` | A procedure call |
| `return` | `value` | An expression or `null`. Added to the workplan's list: functions need it (WP6.1) |

`loopItem` (`name`, `type`) isn't a statement, but it is a node, so a loop's variable can be renamed and referred to.

**Expressions.** No slot is ever empty: every expression slot holds an expression unless this spec says `null` is allowed. `none` is Alice's `null`, a value the learner can pick.

| Kind | Fields | Notes |
|---|---|---|
| `number` | `value` | A finite number |
| `wholeNumber` | `value` | An integer |
| `boolean` | `value` | |
| `text` | `value` | |
| `enum` | `type`, `value` | `MoveDirection`, `forward` (`02-story-api.md` section 3a) |
| `none` | | |
| `this` | | The object the method belongs to |
| `fieldRef` | `target`, `field` | `target` is an expression; `field` the field's id |
| `filmRef` | `field` | One of the film's own variables, by its id. It has no target |
| `variableRef` | `variable` | The id of a `local`, `parameter` or `loopItem` in scope |
| `functionCall` | `target`, `callee`, `args`, `details` | |
| `arithmetic` | `op`, `left`, `right` | `add`, `subtract`, `multiply`, `divide`, `remainder` |
| `compare` | `op`, `left`, `right` | `equal`, `sameWord`, `notEqual`, `less`, `lessOrEqual`, `greater`, `greaterOrEqual`. `sameWord` is "=, ignoring capitals", and both its sides are words (`22-games-and-rides.md` section 7.2) |
| `logic` | `op`, `left`, `right` | `and`, `or` |
| `not` | `value` | |
| `join` | `left`, `right` | Joins text |
| `arrayOf` | `of`, `items` | `of` is a type reference, `items` a list of expressions |
| `arrayItem` | `array`, `index` | |
| `arrayLength` | `array` | |
| `randomNumber` | `gives`, `from`, `to` | `gives` is `WholeNumber` (both ends counted) or `Number` (any number between them). Chance is on no object (`22-games-and-rides.md` section 7.3) |
| `randomItem` | `list` | One thing from a list, of the list's type. The program check refuses a list written there with nothing in it |

**Parts that aren't nodes** (no id; they can't be selected or edited on their own):

- **Type reference:** `{kind: 'story', name}` for a Story API or basic type (`Number`, `WholeNumber`, `Text`, `Boolean`, `Biped`, `MoveDirection`; a variable holding 3D text is a `TextModel`); `{kind: 'user', type}` for a `type` in this program, by id; `{kind: 'array', of}` for a list.
- **Callee:** `{kind: 'story', name}` (`move`) or `{kind: 'user', method}`, by id.
- **Arguments:** `args` and `details` are objects from parameter name to expression. For a Story API callee the key is the parameter's name; for a user callee it's the parameter's id. `details` holds Alice's optional keyword arguments (`duration`, `animationStyle`, `asSeenBy`).

### 1.1 The film's own variables

From program 1.1.0 (workplan 27.1, [spec 22](22-games-and-rides.md) section 2). A scene variable is a `field` of its scene, and starts again with it. A film variable is a `field` the program itself holds, in `variables`. Any scene, and any class of the learner's, reads and sets it, and it lasts from one scene to the next (`18-runtime.md` section 3.1).

- **What it holds:** a `Number`, `WholeNumber`, `Text` or `Boolean`. Not an object, which belongs to a scene, nor a list.
- **What it begins with** is always there, and is one written value of its type: `number` or `wholeNumber` for a `Number`, and otherwise the literal of the same kind. A sum or a random value can't be one, so the start is known without running anything (`filmValues`).
- **Using one** is a `filmRef`, not a `fieldRef`, so no code can take one for a scene's object. A `filmRef` to a scene's field, or a `fieldRef` to a film variable, is a `missing_reference`.
- **Names** are unique among the film's variables. Whether one may match a scene's object or variable is the editors' to say.
- **Edits** are a scene variable's: `declare` with no `parent`, `rename`, `setArgument` on `initial`, and `remove`. A `retype` whose start no longer fits is refused, so an editor changes both by removing one and declaring another.
- **The mark** (section 4.7) goes on it as on a scene variable.
- **In the text view** they're a class of their own, first: `class Film:`, and `Film.score` reads or sets one.

## 2. JSON schema

The schema is `PROGRAM_SCHEMA` in `packages/ast/src/schema.ts` (JSON Schema 2020-12), exported as data so that it can be published with the Story API (WP4.8).

**Validation has two layers**, both run on every load and after every edit (`validateProgram`):

1. **Shape:** the schema.
2. **Rules** a schema can't state:
   - every id is unique across the program;
   - every reference resolves: `field`, `method`, `type`, and a `variableRef` only to a variable **in scope**;
   - a variable is in scope in the statements after its `local`, and inside them, within the same list; a parameter throughout its method or listener; a loop item throughout its loop's body;
   - names are unique: types in the program; fields and methods within a type, together; and a parameter, `local` or loop item can't take a name already in scope, so nothing is shadowed, though two loops side by side can both call their variable `item`;
   - `extends` chains have no cycles;
   - an `assign` target is one the table above allows, and never a `constant`;
   - `return` sits in a method, never in a listener or inside `doTogether` or `eachTogether`; it has a value in a function and none in a procedure. `return` inside "do together" would leave it unclear which strand ends;
   - a call to a user method has an argument for every parameter with no default, none for a parameter the method doesn't have, and no details, which only the Story API has;
   - a `functionCall` to a user method calls a function, not a procedure;
   - a method's `parameter` may have a `default`; a listener's may not, since the event supplies it;
   - a `field` with no starting value, which is a scene object, has no `ai` (section 4.7) and no `shown`.

**Why not Ajv in the app.** Ajv compiles a schema by generating code, which a strict content security policy forbids, and `ast` has no dependencies. `validateSchema` is a small interpreter of the keywords `PROGRAM_SCHEMA` uses. The tests run Ajv over the same schema and generated programs, so the schema stays a real one and the two agree.

**Limits,** as import hardening (WP8.4), so that a hostile file can't exhaust the stack: nesting depth at most 256 levels of JSON (`15-security.md` section 3.1); text at most 10,000 characters; names at most 60.

**A real function may have no `return` yet.** A learner mid-edit has a valid program. The runtime reports a function that finishes without returning (`bad_value`).

## 3. Ids

- **Short and stable.** An id is 6 lowercase letters and digits, starting with a letter (`a1f3zq`), 6 to 12 characters in all. Short ids keep the Prompter's project text small (StoryStage 1 used the same idea, spec 01 section 2.3).
- **Minted** at random, checked against every id in the program, and lengthened by one character if six tries all collide. Ids are not secrets. `mintId` takes the random source, so tests repeat.
- **Ids survive edits:** rename, move and set-argument keep them. Undoing a removal brings back the same ids, so storyboard links (`Frame.links`) and highlights still point at the right blocks.
- **Copying mints new ids.** `copyNode` gives every node in the copy a new id and sets its `copiedFrom` to the node it was copied from (the nearest source, not the first). References inside the copy follow it: a `variableRef` to a `local` in the copied block points at the copy of that `local`. References to anything outside the copy stay as they were.
- **References are by id,** never by name, so a rename changes one field.

## 4. Edit operations

Edit operations are the only way to change a program. They are plain JSON, so they can go in a Prompter plan, in a test or in a log. Each has `kind` and `label`.

### 4.1 The operations

| Kind | Fields | What it does | Inverse |
|---|---|---|---|
| `insert` | `parent`, `slot`, `index`, `node` | Puts a statement in a list. `slot` is `body`, `then` or `else` | `remove` |
| `remove` | `node` | Takes out a statement or a declaration, with everything inside it | `insert` or `declare` |
| `move` | `node`, `parent`, `slot`, `index` | Moves a statement, between lists or within one. `index` is where it ends up, counted after it has left its old place | `move` |
| `setArgument` | `node`, `slot`, `param`, `value` | Replaces an expression slot. For `args` and `details`, `param` names the entry and `value: null` takes it out. `null` also clears `initial`, `default` or a `return` value | `setArgument` |
| `declare` | `parent`, `index`, `node` | Adds a declaration: a `type` (`parent: null`), a `field`, `method` or `listener` to a type, or a `parameter` to a method or listener | `remove` |
| `rename` | `node`, `name` | Renames a `type`, `field`, `method`, `parameter`, `local` or `loopItem` | `rename` |
| `setEnabled` | `node`, `enabled` | Switches a statement off or on. Added to the workplan's six: it changes the saved program (`toggleEnabled`, WP7.6) | `setEnabled` |
| `setComment` | `node`, `text` | Changes a comment's text. Added for the same reason | `setComment` |
| `setAi` | `node`, `ai` | Marks a statement, `method`, `listener` or scene variable as made with AI (`made`), or changed since (`changed`), or takes the mark off (`null`). The sessions add these themselves after a change (section 4.7) | `setAi` |
| `setShown` | `node`, `words` | Shows a scene or film variable to the viewer with these words, or stops showing it (`null`). A rename leaves the words alone. Which types can be shown, and that the words aren't blank, are the Story API's check | `setShown` |
| `retype` | `node`, `type` | Gives a `field` another type: a character's objects becoming the learner's class for its model, so it can be taught moves (decision 0074, 21 Nov; S6, reviewed by S1 for S2). Or a loop's `loopItem`, when the loop is given a list of another kind (27.9, 30 Dec 2026; S6). The type must be one the program has; whether every use still fits is the Story API's check, which every session runs after each edit | `retype` |

`index` may equal the list's length, to add at the end. Moving declarations isn't offered: nothing depends on their order.

**Removing something in use is refused.** `remove` on a field, method, parameter, type or a `local` that code still refers to breaks a reference, so validation refuses it, with the reason in plain words. Remove the uses first, in the same step. Alice refuses this the same way.

**Adding a parameter to a method** already in use needs a `default`, or the calls to it would be invalid. Since every call then has a value, no edit has to touch every call. The editors' inputs (decision 0074) have none, as Alice's don't: story-api's `addParameter` declares one with a default, gives every call its own value and then takes the default away, all in one step, so each edit on the way leaves a whole program.

**A learner's class can't stop extending its Story API class**: no edit changes a type's `extends`. So a field `retype`d to it keeps every use the Story API's check let through.

### 4.2 Applying

`applyEdit(program, edit)` returns the new program and the inverse. `applyEdits(program, edits)` applies several and returns the new program; it is what `TestHost`'s `apply` option wants. Programs are immutable: a change copies only the path to the node, so unchanged parts are shared and the old program stays good.

Every edit is validated when it is applied, and a list of edits is all or nothing. Each edit must leave a valid program, so in a step that removes a field and its uses, the uses go first. 

**Checking an edit cheaply.** An edit is checked only where it adds or takes away. The rest of the program is the same objects as before, which were valid, so the result is the same as checking it all, and property and unit tests hold the two to it (`checkWholeShape`, `cheap.test.ts`). `applyEdit` therefore needs a valid program to start from, as every session holds.
- **The schema** is checked against what an edit adds: the new statement or declaration, the new value, the new name or text.
- **The depth** is checked for what an edit adds, from how deep the place it goes sits: a statement put in or moved, a declaration, a value, a field's new type.
- **The rules** a schema can't state are checked over the whole program unless what the edit changed can't break one. That's a statement or value that names no variable, declares nothing, has no `return`, calls none of the learner's methods, names only fields and types that are there, and brings no id already in use (a replaced value's ids are free again); and a statement taken out that declares nothing, switching off, and a comment's words. Anything else, and every refusal, goes through the whole check, so a refusal's words don't change. The check from outside (section 4.5) always runs on the whole program.
- **One index for each program.** `indexProgram` is worked out once for each program object and kept, so the editors, the session and the edit share it. A move doesn't index the program again in the middle.
- **The same edit twice.** The same edit object applied to the same program gives back the same program object, as when a drop tries an edit and the session then makes it, so whatever was worked out for that program carries over. It is still checked each time, with the options given.

At 500 statements (about 2,600 nodes) on the PC, an edit on a program the editors have already indexed took about 1.4 ms before these, and takes 0.005 to 0.03 ms now; indexing a new program is about 0.5 ms, once. This is for the tile editor's 100 ms budget on the reference Chromebook (WP7.10; spec 14 section 3h.3).

### 4.3 Labels

Every edit has a `label` in plain words, which is also its undo label ("Add cat", "Make cat say Hello"). `defaultLabel(program, edit)` writes one in English from the edit, naming what changed. Editors use it unless they have something better. Its wording is English only until the Story API's display words (WP4.2) arrive, and an editor that shows a translated interface passes its own. An inverse carries its original's label.

### 4.4 Refusals

A refused edit throws `EditRefused`, with `reason`, in plain words for the learner, and `code` for code to act on (`EditResult.reason`).

| Code | Example reason |
|---|---|
| `gone` | That block isn’t there any more. |
| `name_taken` | There’s already something called cat here. Try another name. |
| `bad_name` | Names start with a letter and use only letters, numbers and _. |
| `in_use` | cat is still used in your code. Take those blocks out first. |
| `not_here` | That can’t go here. |
| `into_itself` | A block can’t go inside itself. |
| `too_big` | That’s too big to fit in your program. |
| `would_break` | That change would stop your program working, so it wasn’t made. |

### 4.5 Checks from outside

`validateProgram` and the session take an optional `check(program)`, whose problems can give their own `reason`. WP4.2 supplies the Story API check here: procedures exist, argument types fit. WP8 supplies the production check: a scene's script method can't be removed.

**An edit is refused only for a problem it adds** (issue 1394). A film can hold problems already, as some imported from Alice do. If those refused an edit, none of its code could be changed, not even to put it right. So when the check finds anything after an edit, it also looks at the program before, and only what's new refuses the edit, with its own reason. The editors' own test of a drop (`canDrop`, spec 14) compares in the same way, so the two agree.

- **The same problem** is one the same rule finds on the same node, about the same value (`addedProblems`). They're counted, since one node can have two alike. A rename changes the names that problems mention, so after one, only how many each node has is compared.
- **This package's own rules aren't compared.** They still refuse any edit that breaks one, as every program a session holds keeps them.
- **Undo and redo** never run the check, so they go through every step, old problems or not.
- **It's no slower.** `checkProgram` keeps its answer for each program, and the program before an edit is the one after the edit before it.

### 4.6 What isn't in the program

The scene set-up (`scenes/<id>.json`), storyboard frames and the script aren't in the program. So:

- a `Frame.link` to a removed block dangles until the block returns on undo, and the Storyboard shows the frame as unlinked (WP10.8);
- renaming a scene object means changing the set-up in the same step. WP8.1 (`03-production-format.md`) sets out how the two undo together.

### 4.7 The mark "made with AI"

**Designed on 26 Dec 2026 by S6. S2's part is built (28 Dec): the field, `setAi`, `aiChanges`, `applyStep`, `markAll`, `withoutMarks`, version 1.1.0 and the check's hash.** So is S4's: `ProductionSession.apply`, and the test that scene and object steps never need a mark (`packages/production/src/session.test.ts`). The Prompter marks what it builds (S7, 29 Dec; `packages/prompter/src/ai-mark.test.ts`), and `14-editors.md` section 3j has the rest. The owner's choices: all the code the editors show is marked if AI made it, the mark is saved with the film, and a marked block someone then changes keeps its mark and says "Made with AI, then changed": those are the words heard and in the tooltip, and a small pencil is what's seen. How it's drawn is in `14-editors.md` section 3j.

**The field.** `ai`, optional, `'made'` or `'changed'`, beside `copiedFrom`. It says nothing else: not who, when, or which model.

| Node | Marked | Its own content: a change to this is a change to it |
|---|---|---|
| A statement | Yes, each one | Its target, values, details and operators, at any depth; a note's words; the name and type of a variable or loop item it makes |
| A `method` (procedures, functions and class moves alike) | Yes | Its name, its inputs, what it returns |
| A `listener` | Yes | Its event's values and details, such as the key |
| A `field` that is a scene variable (`initial` isn't `null`) | Yes | Its name, type, starting value and the words shown |
| A `field` that is a scene object, a `type`, a `parameter`, a loop item, a value | No: refused (below) | An input counts as its method's content, and a value as its statement's |
| A scene's script method (`myFirstMethod`) | Never set | Every scene has one, whoever makes the film. What's in it is marked |

A scene object isn't marked because what the Prompter adds is somebody's model, whose maker the credits name. Set-ups aren't code, so they aren't marked either.

**Refused where the table says no.** The schema refuses `ai` on types, inputs, loop items and values. A scene object's `field` is a rule in `checkRules`, since the schema checker tells kinds of node apart by `kind` alone, and `setAi` refuses it too. The published schema has to allow `ai` on any `field`, so its description gives the rule.

**What counts as a change.** Each `apply` is judged by itself: it changes a marked node if the node's own content is different after it from before it. Ids and `copiedFrom` don't count, so a value replaced by an equal one is no change. So:

- **These are changes:** a different value, target, operator or detail; a note's words; a new name for something the node itself names. They count whoever asks for them, by whatever way: Blocks, Tiles, a menu, "Use the script's words".
- **A value StoryStage puts in for the learner is a change too.** Adding an input to a procedure gives each call a starting value, so a marked call then says "changed". It holds a value the AI didn't choose. Removing an input changes the procedure, and each call that gave it a value.
- **These aren't:** moving the block; putting blocks in it, taking them out or changing them (each has its own mark, or none); switching it off or on, which the block shows already; renaming something it only uses.
- **In a group** (`begin`), each `apply` still counts: a slider moved and put back in one undo step leaves "changed". So the Prompter never edits, in a later `apply` of the same request, a node it has just made. It doesn't today.
- **It never goes back to `made`** except by undo. Typing the old value again leaves "changed", as the program doesn't keep what the AI wrote.

**How it's set.**

1. **By what the AI builds.** The Prompter puts `ai: 'made'` on every node of the table that it makes, before it inserts or declares it, so the mark is there from the first moment, in the same undo step. Today that's statements, listeners and scene variables. A step the learner changed or added is still built by the AI, so its blocks are marked. The note above a step's blocks is marked if the Prompter wrote its words. It isn't if all its words are in the learner's own request, or if StoryStage wrote them from a step the learner changed or added. The runner tells which by comparing the step's words with the plan as it was shown, and with the requests (S7).
2. **By a change.** A new operation, `setAi` (`node`, `ai`: `'made'`, `'changed'` or `null`; its inverse is `setAi`), and a pure function, `aiChanges(before, after, edits)`, which gives the `setAi` edits a step needs. It looks only at the marked nodes that own what the edits touched: a value's statement, an input's method (one just removed included), a loop item's loop. Both sessions (`EditSession`, `ProductionSession`) call it at the end of each `apply`, and add what it gives to that same step. `applyStep(program, edits, options)` does both, and gives the step's whole list of edits and inverses, marks included. **The marks come last** in the step, after the edits that were asked for, and are undone first. Subscribers hear of them all at once, with the finished program. A refused edit gets no marks. So undo puts the mark back byte for byte, redo sets it again without working it out afresh, and no editor has to remember to.

   Scene steps (`ProductionSession.step`) don't call it: they only add, copy and remove whole scenes and objects (S4 read each one). A test runs each of them over a fully marked film and expects `aiChanges` to give nothing, so a later one that changes a block fails it.

3. **If the AI changes a block that's already there.** Today the Prompter only adds blocks. If a later tool changes one, that block gets a mark too, as an unmarked block must never hold the AI's work. What it says is settled with that tool.
4. **By nothing else.** A block from a palette or menu, a new scene and an Alice import have no mark.

**Why not inside `setArgument`.** An edit's inverse is one edit, so a `setArgument` that also changed the mark couldn't be undone exactly.

**Cheaply.** `setAi` has its own case in the cheap check (section 4.2), so a wrong value can't get through. It skips the check from outside (section 4.5), and so **no such check may read the mark**. Without that, each mark would check the whole film again: timed by S2 with `setEnabled` in its place, at 500 statements on a busy PC, a second edit adds 3.2 ms to the first one's 3.4, and adding an input would pay it for every marked call.

**"Checked" stays.** A frame's saved check depends on a hash of the whole program, its version included (`packages/check/src/status.ts`). That hash leaves out `ai` and counts the version as it was (`1.0.0`). #1433 changes the same function so that the order of the keys doesn't count, and S1 has asked for a result saved by the older rule to be accepted too: both rules leave out `ai` and count the version that way. `withoutMarks` gives the program as it's hashed (`08-export.md` section 9.6). Otherwise this update would take "Checked" off every frame made before it, as S2 found on the example film.

**Copies keep it.** `copyNode` copies every field already, so a duplicate, a paste, and a scene duplicated or brought from another film all keep the mark as it was. It goes only with its block. Nobody can switch it off.

**What it doesn't prove.** It says how a block came to be, for an honest class. A block somebody builds by hand from what the Prompter suggested has no mark, and nor does a value dragged out of a marked block into their own. A film can have marks when the learner never used the Prompter, as the starters and class films carry them. "Changed" doesn't say who changed the block, or how much.

**Films StoryStage makes.** Starters and class films, whose code AI wrote, are marked `made` throughout when they're built, by one helper, `markAll(program, except)`, which keeps to the table. `except` holds the ids of the scenes' script methods, which only the production knows (`Scene.method`), so S4's tool passes them. The tests' example film stays unmarked: the studio opens it only at the address `?example`, and no screen offers it. The editor study's films are marked too (S1, 26 Dec), as both editors show the mark alike. But never part-way through: if the study has begun when this comes, its films and its build stay as they were. Learn's guided films hold no code: the learner builds the blocks in their own film.

**Never sent.** `programText` doesn't print it, so neither the text view nor the Prompter's project text has it, and the program reaches Claude no other way (S7). A test runs a whole conversation (ask, plan, build, ask again) over a film with and without marks, and finds every request the same, byte for byte, tool results included.

**Old films** open without marks, and nothing guesses.

**Versions.** `SCHEMA_VERSION` becomes `1.1.0`: a minor, as an older reader can skip it. No migration is needed. **It has to go up:** tried on 26 Dec on today's code, a marked film whose program still says `1.0.0` doesn't open at all in an older StoryStage, even with a newer film format (a build before #1403 also calls it damaged). One that says `1.1.0` opens to read, with "This film was made with a newer StoryStage", but a build that knows only `1.0.0` can't play it (`packages/ast/CHANGELOG.md`). The production's format goes up as well: the mark is part of 1.21.0, the one version for everything the next release adds (`03-production-format.md`, section 1.2).

**Every film the new version saves says `1.1.0`,** marked or not. Raising it only for a film with a mark would gain nothing: every saved film already carries the build's own film format version, and an older StoryStage opens any film with a newer one read-only (`03-production-format.md` section 1.2).

**Tests to write:** random programs with random marks and edits, undone byte for byte and redone (`properties.test.ts`); each row of the table and each line of "What counts as a change"; `setAi` among the random edits, with the cheap check agreeing with the whole one; a frame's saved "Checked" stays through the version change and through a mark; copies keep it; the schema refuses it where the table says no; the text view is the same with and without; a 1.0.0 program opens unmarked, and a 1.1.0 one opens read-only as an older reader sees it.

## 5. Undo

`EditSession` holds the program and its history. The studio builds `EditorHost` on it.

- `apply(edits, label, source)` is **one undo step**, all or nothing. It returns `EditResult`.
- **Grouping:** `begin(label, source)` opens a step that later `apply` calls join, and `commit()` closes it. A whole Prompter request is one step: Stop keeps what was done, as one step ("Undo this request"), and `cancel()` takes it all back. While a step is open, `undo` and `redo` do nothing and a second `begin` is refused. A step with no edits leaves no trace.
- **Undo** applies the inverses in reverse order; **redo** applies the edits again. A new edit clears the redo list.
- **History** (WP2.4): `history()` lists every step, oldest first, with its label, source and whether it is done or undone. `goTo(count)` undoes or redoes until that many steps are done, as StoryStage 1's history panel does. History lives with the open session; it is not saved in the file.
- `subscribe` hears every change, as `ProgramChange`. For undo, `edits` are the inverses that ran and `source` is `undo`.
- `load(program)` starts afresh with an empty history, for opening a file.

**The promise, tested:** any sequence of edits followed by full undo gives back the original program **byte for byte**, as `serializeProgram` writes it. `serializeProgram` sorts every object's keys by code unit, so the same program always gives the same bytes, however it was built.

## 6. Text view

`programText(program)` renders the program as read-only Python-like text, in `packages/ast/src/text.ts`, with no dependencies. It returns `{text, spans}`: each span gives a node id and where it runs in the text, so an editor can highlight the running block. `packages/text-view` (S6) builds the switchable Java-like wording and the view itself on top of this (WP7.6).

```
class Scene1(Scene):
    cat: Quadruped  # set in the scene
    score: WholeNumber = 0

    def myFirstMethod(self):
        self.cat.say(text="Hello")
        do_together:
            self.cat.move(amount=1, direction=MoveDirection.forward, duration=2)
            # off: self.dog.turn(amount=0.25, direction=TurnDirection.left)
        for _ in range(3):
            self.score = self.score + 1

    when clickOnObject(setOfVisuals=[self.cat]):
        self.cat.say(text="Ouch")
```

- Names come from the declarations, so a rename shows at once.
- Arguments are in sorted order, then details, so the text doesn't depend on how a program was built.
- A switched-off statement is shown as a comment starting `off:`. An empty body shows `pass`.
- A node from a newer format (section 7) shows as `# (from a newer StoryStage)`.

## 7. Versions

`SCHEMA_VERSION` is `1.1.0`: 1.0.0 with the mark "made with AI" (section 4.7), and the other things `packages/ast/CHANGELOG.md` lists for it. **The promise (WP2.6):**

- **Semantic versions.** A patch changes no meaning; a minor adds something an older reader can skip; a major changes something it can't.
- **Migrating keeps the original.** `openProgram` never changes what it's given. It returns the migrated program and the original, and WP8 keeps the original file beside the new one.
- **An older app opens a newer file read-only,** with a plain message: "This film was made with a newer StoryStage. You can watch it and read its code, but not change it. Update StoryStage to change it." A `readOnly` result is still checked, with unknown properties and kinds skipped, so a file can't dodge validation by claiming a future version. It can't be edited: `EditSession` refuses every edit.
- **Deprecated nodes stay readable for two major versions.** A kind deprecated in version 2 must still be accepted, by migration, until version 4.
- **A changelog:** `packages/ast/CHANGELOG.md`.

`openProgram(json)` returns one of:

| Status | Meaning |
|---|---|
| `ok` | Current version and valid |
| `migrated` | Older, brought up to date and valid. Has `from` and `original` |
| `readOnly` | Newer. Has `message` |
| `broken` | Not a program, or invalid. Has `message` in plain words and `problems` for developers |

A migration is a function from one version's JSON to the next, listed in `MIGRATIONS`, and migrations chain. Each has a test with a stored example of the older format. There are none yet, as 1.1.0 only added something an older film does without.

## 8. Tests

| Rule | Test | Level |
|---|---|---|
| Full undo gives the original, byte for byte (section 5) | `properties.test.ts`: random programs and edit sequences (fast-check) | Unit, property-based |
| Every valid edit keeps the program valid (section 4.2) | `properties.test.ts`, after each edit | Unit, property-based |
| Redo after undo gives the same program | `properties.test.ts` | Unit, property-based |
| The schema is a real JSON schema and our interpreter agrees with Ajv | `schema.test.ts`, valid and damaged programs | Unit |
| Each rule in section 2 | `validate.test.ts`, one failing program per rule | Unit |
| Each operation, its inverse and each refusal (section 4) | `edits.test.ts` | Unit |
| Checking an edit cheaply agrees with checking it all: depth at the limit for each kind of edit, the rules, one index, the same edit twice (section 4.2) | `cheap.test.ts`; `properties.test.ts`'s agreement test | Unit, property-based |
| Ids (section 3) | `ids.test.ts` | Unit |
| Grouping, history, subscribers (section 5) | `session.test.ts` | Unit |
| Text and spans (section 6) | `text.test.ts` | Unit |
| The mark "made with AI": each row of the table, each line of "What counts as a change", undo and redo, copies, the text view, and an older reader (section 4.7) | `mark.test.ts`; `properties.test.ts`, which holds `aiChanges` to a plain comparison of each node before and after | Unit, property-based |
| Versions and migrations (section 7) | `versions.test.ts` | Unit |
