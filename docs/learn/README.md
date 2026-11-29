# Learn: guided films and tips (12.6)

The words for Learn's guided films and first-time tips (decision 0077), written by D for S5 to build. Each guided film is one JSON file. `tips.json` holds the first-time tips.

## Guided films

| File | Film | Status |
|---|---|---|
| [first-frame.json](first-frame.json) | 1 Plan your first frame | Draft, 29 Nov 2026 |
| — | 2 Make the owl speak | To write |
| — | 3 Same code, new look: Tiles | To write |
| — | 4 Check and export your film | To write |

The fields in each step:

- **`say`:** what the card says, read aloud as written.
- **`check`:** what must be true of the film or the screen, in plain words. S5 turns it into code.
- **`where`:** what Show me where points at, by its visible name.
- **`notYet`:** what Check my step says when the check isn't true yet.

Each film also has an `intro`, and a `done` line for when its last step is checked. `done` is optional: S5 can drop it.

## How they're written

- **For ages 6–8:** one or two short sentences a step, with one action in each.
- **Names on screen:** each control is named as the screen shows it (the strings in `apps/studio/src/strings/en-GB.json` and `packages/ui/src/strings/en-GB.json`, as of 29 Nov 2026).
- **Words learners don't see:** none of the studio's banned words (AST, node, field, token, schema, API, edit and edits).
- **No Prompter needed,** and every film works in the browser version.
- **Checks S5 can't make from the film's state:** S5 tells D, and D rewrites the step. Film 1's `shot` step is the likeliest: a new frame's shot is already Medium, so the check looks for a change made since the step began.

## Tips

Each tip has `control` (the control it's anchored to, by its visible name) and `say`. It shows once, the first time that control is used, with Read aloud and Got it. The list starts with the Storyboard, which film 1 uses, and adds the controls learners meet next.
