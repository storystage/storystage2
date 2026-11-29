# The rerun of the six animation rows, 29 November 2026

The owner's live rerun, on `claude-opus-5-5`, of anim-01 to anim-06. It was planned when #802 was opened, so that anim-06's head turn would be tried for real (spec 04 section 6.11). anim-06, "The camera should look at the penguin, then the penguin turns its head", had failed in every live run before. Its penguin was a made-up model with no joints, and the runner took no joint as a target.

It ran on `eb9ee03a`, which is main with #802, S5's #804 and #813, and S6's #809, with the key from the owner's own terminal. The command checked for #802's `jointRef` and `joint_call` before it asked for the key, and the grammar probe passed (7 strict tools). There are no reply checks, so the judge wasn't run.

**Score: 19 of 19 checks (100%)**, after one change the owner chose on 29 Nov. These are 6 of the 92 rows, so they don't decide the live bar for the whole set.

| Category | Passed |
|---|---|
| animation | 19/19 |

**As run: 18 of 19.** anim-06's camera check wanted `pointAt`, and Claude turned the camera with `turnToFace`. Both have the camera look at the penguin, so the owner chose that the check takes either (`"procedure": ["pointAt", "turnToFace"]`). The results here are that check's. The recordings weren't changed.

**What it shows, live once:**

- **anim-06: a joint is built.** The plan's second step has `penguin.head` as its actor, and is built as `self.penguin.getJoint(joint=JointId.head).turn(...)`, left 0.25, in 1 second. `joint_call` finds it. The plan said "Then the penguin turns its head a quarter of the way round, to its own left."
- **anim-01, anim-04, anim-06: one refused place each.** Each time, step 1 went in at `end` and Claude then put step 2 at position 1. But step 1's words are a comment above its block, so step 1 takes places 0 and 1. The runner answered `not_in_plan`, "Step 2's block goes side by side with the step before it: build it at position 2 in myFirstMethod". Claude built it there on the next try, so the learner saw nothing, and each retry cost one extra request. The owner chose to fix the wording of `position` (29 Nov): "A step's words go above its block as a comment, which takes a place too". That's in the same pull request as this run, so the fix itself hasn't been run live.
- **anim-01's plan words:** "The penguin turns all the way around", built as half a turn (0.5). The reply says "it turns half a turn so it faces the other way", which is what "turn around" asks for. The words could be clearer, but no check covers them.
- **anim-04, Show me how:** a jump is two moves, up and down 0.5 m in 0.3 s each, the first with `beginAbruptlyAndEndGently` and the second with `beginGentlyAndEndAbruptly`. The reply explains why each one starts and ends as it does.
- **anim-02 and anim-03** each take one request per block, with no refused calls. anim-03 uses `moveToward` the tree. anim-05 turns 1 in 4 seconds.

**Tokens:** 156 input, 107,796 written to the cache, 2,059,840 read from it, and 9,401 output. That's about US$1.14 at the first full run's prices ($4 a million input, cache writes at 1.25 times that, cache reads at $0.20, and output at $20). This is the first run with #745's shared cache. anim-01 wrote 66,164 tokens, and each later row wrote 5,000 to 13,000 because it read the system prompt and tools from anim-01's cache.

**Replay:** these recordings are valid for the system prompt and tools of `eb9ee03a`. The pull request that keeps them changes only `position`'s words in `tools`, and the runner and the recordings replay the same there. Score them with `pnpm eval -- --replay <a copy of this folder> --rows "anim-01,anim-02,anim-03,anim-04,anim-05,anim-06"`. The replay's "Bar (recorded): met" is for these rows only.
