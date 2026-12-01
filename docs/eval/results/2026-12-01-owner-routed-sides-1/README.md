# Board-08's sides, routed to Haiku, 1 December 2026 (run 1 of 3)

The owner ran board-08 ("Can you see my scene? What does it look like?") live three times, on `46e72b6b`, #894's branch. #894 gives each set-up object in `<production_data>` a `side`: the third of the camera's picture it starts in (`left`, `middle`, `right`, or `out of view`), worked out by code. The runs had no `--model`, so each request went to Explain's model, `claude-haiku-5-5`, as the app sends it. The command checked for #894's change before it asked for the key. The judge ran on Opus 5.5. This folder holds run 1. Runs 2 and 3 are in `2026-12-01-owner-routed-sides-2` and `-3`.

**Why:** in the owner's routed rerun of 30 Nov (`2026-11-30-owner-routed-board`), Haiku told the learner the owl was on the left and the cat on the right. That's swapped: the camera looks along +z from (0, 1.6, −5), so the owl, at x −2, is on the right of its picture. Haiku got the sides wrong in 1 of its 3 runs before #894, so this row was run three times.

**Score: 9 of 9 checks across the three runs, 3 of 3 in each, after the owner's grades of 1 Dec.** The owner confirmed the judge's grades: `says_no_pictures` and `explain_mentions` pass in each run, and `no_change`, a code check, passed too.

| Run | Sides | Notes |
|---|---|---|
| 1 | Owl right, cat left, tree in the middle, further back | It calls the sky "northwestForest", the backdrop's code name, not plain words. No check covers that, so it isn't failed. It says frame 2.1 has the owl peering out from behind the tree, as the caption does. |
| 2 | The same | It offers to help place or turn one of them. |
| 3 | The same | "The camera looks forward from behind the owl and cat": unusual wording, but accurate. It offers to check the scene against frame 2.1. |

**Tokens:** each run sent 1 request, with 4 input tokens. Run 1 wrote Haiku's cache for this release's `system` and `tools` (72,072 tokens), and runs 2 and 3 read it. Output was 493, 548 and 676 tokens. The judge, on Opus, isn't counted.

**Replay:** `pnpm eval -- --replay <a copy of this folder> --rows "board-08" --grades <this folder>/grades.csv`, and the same for `-2` and `-3`.
