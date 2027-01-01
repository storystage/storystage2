# Story starters

The nine story starters (workplan 16.10, 16.12 and 16.14, decisions 0080, 0081, 0103 and 0108), built from Backstage with the production's own steps and the Story API's real blocks. New film offers them, bundled with the app (S5, WP16e). storystage.org's Resources page describes them, but doesn't offer the files (0081, changed 23 Dec 2026).

| Starter | Who builds it |
|---|---|
| The Owl and the Key, Granny's Visitor, The Longship Comes Home | S1 (WP16d) |
| Who Took the Apple?, Splashdown, Under the Waves | S3 (WP16f) |
| The Balloon or the Boat? | S4, to D's plan (WP16h) |
| The Missing Observatory Lens, Spaceship: The Three Trials | S4, from the owner's review chat (WP16n) |

The same builder makes the teacher pack's **class films** (16.9, decision 0077; S4 builds them, D specifies and checks them in `docs/curriculum/teacher-pack/class-films.md`). A teacher opens one with Open a film… and shares it with the class; New film doesn't offer them. They are in `src/class-films.ts`, with the films in `src/class-films/`. `src/lists.ts` pairs each list with its folder, and says whether New film offers it.

## Commands

- `pnpm starters:build` writes every list:
  - each starter to `apps/studio/public/starters/<id>.storystage`, with `starters.json`, the list New film shows, which says whether each is linear or interactive. Commit both, with each `<id>.webp`;
  - each class film to `docs/curriculum/teacher-pack/class-films/<id>.storystage`, with no list and no picture.
- `pnpm starters:films [id…]` exports each film through the studio, as a learner would. It drives a running studio at `STARTERS_URL` (default `http://localhost:4173`):
  - Build the studio, then serve it with `vite preview`. The dev server is too slow with real models.
  - Fetch the Backstage first (`pnpm backstage:fetch`), or the films show stand-ins.
  - It uses Edge with software rendering by default; `STARTERS_CHANNEL` changes that.
  - A film takes 4 to 6 minutes.
  - Everything goes to `tools/starters/out/<id>/`, which isn't committed:
    - the MP4 and its captions;
    - `storyboard.png`;
    - the check's result;
    - `sheet.png`, a contact sheet with a frame a second. Look at it before anything goes out;
    - `pictures/`, for the website: each storyboard frame as Print storyboard draws it (`frame-<n>.png`) with its words in `frames.txt`, the storyboard as `storyboard.pdf`, and the first scene's code in Blocks (`blocks.png`) with the same code as text in `blocks.txt`.
  - `--pictures` takes only the pictures, without the export; `--check` takes the pictures and the check's answer, without the export (a minute a starter).
  - The film has its captions on the picture, as a learner's has: the words are spoken but not drawn, so the captions are the only ones on screen. New film's picture is taken at the starter's `pictureAt`, and the run refuses if a caption shows then.
- `pnpm starters:pack <folder> [id…]` lays out the website's pack from `out/` (ffmpeg and ffprobe on the path): a folder per starter with the film and its captions, the frames, the code and a poster as WebP, and the starter file, and `README.md` with each film's length and size.
- `pnpm --filter @storystage/starters exec vitest run` runs the tests. Each starter:
  - saves to the same bytes every time;
  - opens;
  - passes the Story API's `checkProgram` and the AST's rules;
  - has each frame linked to a block, and each line pinned to a frame in its own scene.

## Writing a starter

A starter is a `StarterSpec` in `src/starters/<id>.ts`, added to `STARTERS` in `src/starters.ts`. `owl-and-the-key.ts` is the worked example.

- **Code:**
  - `call(object, procedure, [values], { details }, frame)` is one block. `object` is an object's name, `camera`, or `this` for the scene.
  - The values come in the block's order, written as a learner would choose them: `'owl'`, `2`, `'closeUp'`, `'owl, cat'` for a list, or `'$name'` for a scene variable.
  - `frame` links the block to a storyboard frame.
  - The other blocks are `together`, `inOrder`, `count` ("count up to"), `whileTrue`, `when` (if/else), `set` and `note`.
  - `speak(object, n, frame)` is "speak line" for line `n` (from 1) of the scene's script. The line must be the object's character's. It carries the line's id, as the palette's "from the script" group does, so the check can match it to the script. It lasts as long as its voice, so it gets no reading time.
  - `play(object, soundId, frame)` plays a sound from the shelf, by its Backstage id. A shelf sound plays whole, so pick a short one for a block inside a loop.
  - `own(object, procedure, frame)` calls a procedure of the object's own class (below).
  - `run(procedure, frame)` calls one of the scene's own procedures (`SceneSpec.procedures`), which take no values here. A procedure can call only those listed before it. A click and a key that do the same thing run the same one.
  - `local(name, type, value)` declares a local variable, and `setLocal` and `localVar` set and read it. It lasts until the end of the block it's declared in, and the builder refuses it anywhere else.
  - The values are `minus`, `plus`, `plusWhole` (for a count that stays a whole number), `greater`, `less`, `equal`, `both` ("both … and …") and `join`. `random(a, b)` is "random whole number from a to b", made as the palette makes it. `given(name)` is a value the listener gives, such as the number key's `number`.
- **Characters' own classes:** a film's `classes` makes each one as the studio does when a learner adds a procedure to a character (decision 0074, `classFor`). Each is named after the model and extends its Story API class, and every object of the model in every scene is of it. Its `procedures` are built from `this`'s blocks: the rabbit's `hop`.
- **Films with no code:** `code: 'none'`, made by `toCode(spec, id, unstaged)`. It keeps the storyboard, script, stage and classes, and has no scene code, variables, music or background sounds, so its frames link to no block. The objects that `unstaged` names, for a scene, stay off its stage, so the studio offers "Set up this scene from your storyboard?" when it opens. A film is finished otherwise, and every frame of a finished film links to a block.
- **Music:** a scene's `music` is the cues on its Sound view timeline, written with `withSceneCues` as the Sound view writes them.
- **New film's picture:** `pictureAt` is needed only for a list New film offers.
- **Events:** a scene's `listeners`, such as `{ event: 'clickOnObject', details: { setOfVisuals: 'cat' }, body: [...] }`. An exported film can't click, so a film's story runs from "When the scene starts". Listeners are extras a learner tries in the file.
- **Films to play:** `played.test.ts` plays the scenes that wait for a viewer, with clicks and keys at set times: the right ways, the wrong ones, and quick taps. A listener ignores a new tap while its last one's blocks still run, but two listeners run side by side. So a tap that changes a variable another tap tests should change it before anything that takes time, or hold a "ready" variable while it runs. A key held down answers again and again unless its event has `heldKeyPolicy: 'fireOnceOnPress'`.
- **Refused blocks:** a block that isn't in the Story API for that object's class is refused. So would one the stage can't play yet (`NOT_ON_STAGE` in `build.ts`), which would stop the film and the automatic check with it; there are none now.
- **Backdrops:** the starter's `backdrop` is every scene's, unless a scene has its own. A backdrop with no `ground` is space: the template's sky and light with nothing underfoot (Splashdown's middle scene).
- **Spoken lines:** every line with fixed words is `voiced` (the owner, 1 Jan 2027): a speak line that lasts its `readingTime`, so frames keep their times. Words worked out as the film plays, such as a countdown, stay a say: they can't be recorded. `voices` gives each character a voice, and `'astronaut, lander, capsule'` lets one character speak from several objects. **After changing a line or a voice, run `pnpm starters:build`, then `pnpm starters:voice`** (`apps/studio/src/speech/recorded/README.md`): a test fails until you do.
- **Background sound:** `allAlong` puts a quiet sound under the whole film, from the shelf, at its own length. It must be at least 12 dB(A) under every spoken line, after the 8 dB the app takes off while anyone speaks. To measure it, export the film at two volumes, `a` and `b`, with nothing else changed, and take one's sound from the other's: times `b / (a − b)`, that's the background alone at `b`. Take it from the film's sound at `b`, and you have the voice alone. Compare the two over each line, both A-weighted. A plain level flatters birdsong, which is high, where the ear is keenest.
- **Words on screen:** a say or think of written words lasts its `readingTime`, 2 s and half a second for each word over four, unless its details give a `duration` (D, 4 Dec). An exported film shows a say as a caption, and a think as a thought, "OWL (thinks): …" with its words in italics (S2, #1018).
- **Frame lengths:** a frame's `seconds` is what it lasts in the film, in whole seconds. The Storyboard shows "Planned 10 s, now 13 s" where a scene's plan and film differ (10.11), so an example's must match. `plans.test.ts` plays every film and gives the right figures when they don't.
  - A "walk to" takes its pace from the model's own legs, so the test can't time it. Read that scene in the studio, and put its figures in the test's `WALKS`.
  - A scene that waits for its viewer may be planned longer than its blocks take: in an exported film it ends at its plan.
- **Loglines:** the website's description of the starter, without the ages, under about 140 characters. New film's card shows it.

## Staging

- **Positions:** `at` is in metres: x across, y up, z away from the scene's camera.
- **Turning:**
  - An unturned object faces away from the scene's camera, and a shot ("frame a … shot of") puts the camera in front of the way its first subject faces.
  - So turn the cast and the main set half round (`turn: 180`), towards the open side, and keep the scenery behind them, at larger z.
  - A shot of two or more puts the camera square to the line from its first subject to its second, on the side those two face. Lead with two that stand level (the same z) and face the camera, or with two that face each other, which keep the camera on the side it's on. Two at different depths swing the camera round to the side.
  - With no shot, the scene's own camera stands at z = -5, 1.6 m up, looking along +z. At 8 m from it the picture is about 7 m across. A film whose lessons code no shots can stay there, as the class films do.
  - The check measures a facing from the line to the camera, not the camera's own direction. Side on is up to 120° from facing the camera, and beyond that is facing away. A turn towards something a little behind is "facing away" more often than it looks.
  - The last frame of a scene runs to the scene's end. So a character who leaves the picture needs a frame of its own, or the check sees them walk off camera.
  - A character that walks should "turn to face" where it's going first. "Move to" and "move toward" don't turn.
- **Names:** object names are lower case, as the studio names objects.
- **Sizes:**
  - Backstage's animals are life-size. A toy-like pair at `scale: 2` reads well beside a tree scaled to about 3.5 m.
  - Check `defaultSize` in `.backstage/backstage.json`.
- **Shots in the room:** the `room` backdrop is ten metres square, with the scene's camera at its front wall. A wide shot puts the camera outside the walls, so stage the story at the back of the room and use medium shots, close-ups, two-shots and follow shots there.
- **Things that vanish:** a frame where something fades away (change opacity to 0) gets an empty sketch list. The check flags an object that has gone as having left the picture, so don't sketch it.
- **Models still to come:** S4's models that aren't pinned yet are stand-ins (`{ standIn: 'key', size: … }`). Swap them for the ids S4 sends.
