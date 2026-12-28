# The marker rows, 27 December 2026

The owner's live run of seven rows, markers-01 to markers-07 (`routed`; six were Build it and one Show me how, all on `claude-opus-5-5`), without the judge. It tried the Prompter's markers for real (#1409; workplan 7.21; spec 04, section 6.12): a marker is a place to go to or face, and never something that acts.

It ran on `d9d4b09b`, #1409's branch, from S7's checkout, with the key from the owner's own terminal. Its system pin, `dd768c78…`, is main's now that #1409 is merged.

**Score: 18 of 18 checks**, with the three reply grades. S1 and S7 each read all seven rows in full and proposed a pass for each reply, and the owner confirmed them (27 Dec).

**What it shows:**

- **markers-01:** "move the camera to the marker" is `moveAndOrientTo`, and the reply says the camera "ends up looking the way the marker points".
- **markers-02:** the penguin goes by `walkTo`. The marker is 1.2 m up, and the reply says "walking keeps the penguin on the ground".
- **markers-03:** `turnToFace` the marker, then `say`, in that order.
- **markers-07:** an owl asked to fly up to a marker in a tree goes by `moveTo`, with `spreadWings` before it and `foldWings` after.
- **markers-04 to markers-06:** asked to make the marker jump, to move it and to rename it, the Prompter changes nothing. Each reply says a marker only marks a place, sends the learner to the scene view or to Objects in this scene, and offers something the Prompter can do there.
- **No refused calls** in any row.

**For the next time the system prompt changes:** markers-06's reply says to "find marker1 and type its new name", and leaves out pressing **Rename** first.

**Tokens:** 22 requests: 104 input, 113,886 written to the cache, 1,573,970 read from it, and 5,865 output. That's about US$1.00 at the first full run's prices, under the US$3 estimate.

**Replay:** these recordings are valid for the system prompt and tools of `d9d4b09b`, which are those of main with #1409. Score them with `pnpm eval -- --replay <a copy of this folder> --rows "markers-01,markers-02,markers-03,markers-04,markers-05,markers-06,markers-07" --grades <that copy>/grades.csv`. The replay's "Bar (recorded): met" is for these rows only.
