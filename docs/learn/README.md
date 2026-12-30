# Learn: guided films and tips (12.6)

The words for Learn's guided films and first-time tips (decision 0077), written by D for S5 to build. Each guided film is one JSON file. `tips.json` holds the first-time tips.

## Guided films

| File | Film | Status |
|---|---|---|
| [first-frame.json](first-frame.json) | 1 Plan your first frame | Draft, 29 Nov 2026 |
| [make-them-speak.json](make-them-speak.json) | 2 Make your character speak (the mock-up's "Make the owl speak", for any character) | Draft, 29 Nov 2026 |
| [same-code-tiles.json](same-code-tiles.json) | 3 Same code, new look: Tiles | Draft, 29 Nov 2026 |
| [check-and-export.json](check-and-export.json) | 4 Check and export your film | Draft, 29 Nov 2026 |
| [make-it-interactive.json](make-it-interactive.json) | 5 Make your film interactive | Draft, 25 Dec 2026 |
| [mark-the-spot.json](mark-the-spot.json) | 6 Mark the spot (markers, 7.21) | Draft, 26 Dec 2026, for the first update. Its ten checks are written and its words recorded (S5, #1427) |

The fields in each step:

- **`say`:** what the card says, read aloud as written.
- **`check`:** what must be true of the film or the screen, in plain words. S5 turns it into code.
- **`where`:** what Show me where points at, by its visible name.
- **`notYet`:** what Check my step says when the check isn't true yet.

Each film also has an `intro`, and a `done` line for when its last step is checked. `done` is optional: S5 can drop it.

## How they're written

- **For ages 6–8:** one or two short sentences a step, with one action in each.
- **A step that opens a menu or a window** says everything the learner needs first, in up to four short sentences, because the menu or window may cover the card.
- **Names on screen:** each control is named as the screen shows it (the strings in `apps/studio/src/strings/en-GB.json` and `packages/ui/src/strings/en-GB.json`, as of 29 Nov 2026).
- **Words learners don't see:** none of the studio's banned words (AST, node, field, token, schema, API, edit and edits).
- **No Prompter needed,** and every film works in the browser version.
- **Each film follows the one before:** film 2 codes the character film 1 planned, film 3 changes film 2's code in Tiles, film 4 screens and exports it, and film 5 makes the same film interactive. Film 6 sends the character to a marker, and works whether the film is linear or interactive. Film 1's intro says that films 1 to 4 make a linear film, so nothing is taught twice (the owner, 25 Dec 2026). A step's `notYet` says what to do when the film isn't ready for it.
- **Film 3 and the school lock:** if the school has locked the editor, film 3's switch step says so and the learner can stop there.
- **Film 4's export:** what goes under the title follows the school's policy on names, so the step says "the way your teacher says".
- **Checks S5 can't make from the film's state:** S5 tells D, and D rewrites the step. Film 1's `shot` step is the likeliest: a new frame's shot is already Medium, so the check looks for a change made since the step began.

## Read aloud's recordings

Read aloud plays each film's `intro`, each step's `say` and `notYet`, each film's `done` line and each tip from a recording in StoryStage's own voice (`apps/studio/src/learn/voice/`), made by `pnpm learn:voice`, since the voice takes too long to make as a learner waits. **After changing any words here,** ask S5 to run it (it needs Kokoro's files, `pnpm speech:fetch`, and about 15 minutes for every piece in both accents). `pnpm learn:voice --check` lists the words not recorded yet. Until they're recorded, changed words are made as the learner presses, more slowly, or read in the browser's voice.

## Tips

Each tip has `control` (the control it's anchored to, by its visible name) and `say`. It shows once, the first time that control is used, with Read aloud and Got it. The list starts with the Storyboard, which film 1 uses, and adds the controls learners meet next.
