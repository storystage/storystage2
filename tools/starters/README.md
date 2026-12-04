# Story starters

The six story starters (workplan 16.10, decisions 0080 and 0081), built from Backstage with the production's own steps and the Story API's real blocks. New film offers them, bundled with the app (S5, WP16e), and storystage.org's Resources page offers each file to download.

| Starter | Who builds it |
|---|---|
| The Owl and the Key, Granny's Visitor, The Longship Comes Home | S1 (WP16d) |
| Who Took the Apple?, Splashdown, Under the Waves | S3 (WP16f) |

## Commands

- `pnpm starters:build` writes each starter to `apps/studio/public/starters/<id>.storystage`. It also writes `starters.json`, the list New film shows. Commit both, with each `<id>.webp`.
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
  - The film has its captions on the picture, as a learner's has: the films are silent and a say isn't drawn, so they're the only words on screen. New film's picture is taken at the starter's `pictureAt`, and the run refuses if a caption shows then.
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
  - The values are `minus`, `plus`, `greater`, `equal` and `join`.
- **Events:** a scene's `listeners`, such as `{ event: 'clickOnObject', details: { setOfVisuals: 'cat' }, body: [...] }`. An exported film can't click, so a film's story runs from "When the scene starts". Listeners are extras a learner tries in the file.
- **Refused blocks:** a block that isn't in the Story API for that object's class is refused. So would one the stage can't play yet (`NOT_ON_STAGE` in `build.ts`), which would stop the film and the automatic check with it; there are none now.
- **Backdrops:** the starter's `backdrop` is every scene's, unless a scene has its own. A backdrop with no `ground` is space: the template's sky and light with nothing underfoot (Splashdown's middle scene).
- **Words on screen:** a say or think of written words lasts its `readingTime`, 2 s and half a second for each word over four, unless its details give a `duration` (D, 4 Dec). An exported film shows a say as a caption, and a think as a thought, "OWL (thinks): …" with its words in italics (S2, #1018).
- **Frame lengths:** a frame's `seconds` is what it lasts in the film. The check flags one more than half as long again (and a second) as planned, with the length it measured.
- **Loglines:** the website's description of the starter, without the ages, under about 140 characters. New film's card shows it.

## Staging

- **Positions:** `at` is in metres: x across, y up, z away from the scene's camera.
- **Turning:**
  - An unturned object faces away from the scene's camera, and a shot ("frame a … shot of") puts the camera in front of the way its first subject faces.
  - So turn the cast and the main set half round (`turn: 180`), towards the open side, and keep the scenery behind them, at larger z.
  - A character that walks should "turn to face" where it's going first. "Move to" and "move toward" don't turn.
- **Names:** object names are lower case, as the studio names objects.
- **Sizes:**
  - Backstage's animals are life-size. A toy-like pair at `scale: 2` reads well beside a tree scaled to about 3.5 m.
  - Check `defaultSize` in `.backstage/backstage.json`.
- **Shots in the room:** the `room` backdrop is ten metres square, with the scene's camera at its front wall. A wide shot puts the camera outside the walls, so stage the story at the back of the room and use medium shots, close-ups, two-shots and follow shots there.
- **Things that vanish:** a frame where something fades away (change opacity to 0) gets an empty sketch list. The check flags an object that has gone as having left the picture, so don't sketch it.
- **Models still to come:** S4's models that aren't pinned yet are stand-ins (`{ standIn: 'key', size: … }`). Swap them for the ids S4 sends.
