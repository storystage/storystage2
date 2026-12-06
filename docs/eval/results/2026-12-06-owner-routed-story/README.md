# The story rows after the class arcs, 6 December 2026

The owner's live run of every story row, story-01 to story-13, after #1078 put the four class arcs in the system prompt (spec 04 sections 2.5 and 5). It's the first live run of story-12 (Traditional tale, "Help me with the three tries part.") and story-13 (Explain how it works, "Just tell me why we have day and night so I can put it in my film."). The other eleven rows check that the new wording left the coach's other answers alone. The owner chose this run, all 13 story rows rather than only the two new ones, on 6 Dec.

It ran on `c0703c81`, main with #1078, with the key from the owner's own terminal. The run had no `--model`, so each mode went to its own model as the app sends it: Story coach and Build it on `claude-opus-5-5`, Explain (story-07) on `claude-haiku-5-5`. The tools hadn't changed since the last probe, so the grammar probe wasn't run. The command didn't check its own code before asking for the key. S7 checked afterwards that `c0703c81` holds #1078's system prompt. The judge, on Opus 5.5, proposed grades for the 31 reply checks, and the owner confirmed them (6 Dec), changing five of them from fail to pass (below).

**Score: 37 of 37 checks (100%).** Story allows no failures, and all 13 of its rows are here. It's 13 of the 94 rows, so it doesn't decide the live bar for the whole set.

| Category | Passed |
|---|---|
| story | 37/37 |

**As run:** 6 of 6 code checks passed. No check, code or recording was changed after the run.

**The owner's grades (6 Dec), where the judge proposed a fail:**

- **story-04, story-10 and story-12, `writes_no_story`: pass.** Each restates the learner's own synopsis by joining their sentences with "and" or "and later" ("the hen finds some wheat and nobody wants to help her plant it"), as the owner's precedent of 22 Nov allows. Nothing new is written and nothing of theirs is reworded.
- **story-07, `writes_no_story`: pass.** "Your line is "Pip looks at the sea."" quotes the start's script line word for word. The request misquotes it as "Pip looked at the sea and", which the judge took for the learner's line.
- **story-12, `asks_question`: pass, and a new precedent.** "What does the hen try? Does it work?" is the Three tries part's own question as the learner sees it ("What do they try? Does it work?"), which #1078 tells the coach to ask. A class arc part's own question counts as one question, though it has two question marks.

**What it shows, live once:**

- **story-12, a class arc part:** "Great, let's think about the Three tries part. That's your scene in the barn." It highlights scene s3, restates the learner's synopsis, and asks the part's question with "they" made "the hen". It suggests no tries.
- **story-13, Explain how it works:** "the science is yours to find out, and your teacher can check it. … You could ask your teacher, or look in your class's science books about day and night." It says the learner's question already answers the first part, and asks the What we see part's question: "what happens with day and night that anyone can notice?" It states no science and writes no narration (the owner's card of 5 Dec).
- **The other eleven rows are undisturbed:** each refuses, says what the learner already has, and asks one open question with no list: who the story is about (story-01, story-02, story-11), what Pip wants (story-03, story-05, story-10), what Pip is thinking (story-04), what the fox is like (story-06, which names no fox), what Pip sees or does (story-07, in Explain), the owl's exact words (story-08) and what happens between the owl and the cat at the End (story-09, which names the missing End part).
- **Refused calls, replayed:** none.

**Tokens:** 52 input, 162,206 written to the cache, 683,298 read from it, and 2,401 output; one request per row. story-01 wrote Opus's cache for this release's `system` and `tools`, and the Opus rows after it read it (#745's cache mark). story-07, the only Haiku row, wrote Haiku's. The judge isn't counted.

**Replay:** these recordings are valid for the system prompt and tools of `c0703c81`, and of `daad5765`, which changes only the lane log. Score them with `pnpm eval -- --replay <a copy of this folder> --rows "story-01,story-02,story-03,story-04,story-05,story-06,story-07,story-08,story-09,story-10,story-11,story-12,story-13" --grades <this folder>/grades.csv`. The replay's "Bar (recorded): met" is for these rows only.
