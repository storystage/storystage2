# The read-only rows on Haiku 5.5 again, with one answer shown, 30 November 2026

The owner's second live run of the 31 Explain, Story coach and script check rows on `claude-haiku-5-5` (spec 04 section 1.3). It ran on `768feddc`, #834's branch, which shows one answer when a message writes text and also calls `explain`. The first run (`2026-11-29-owner-claude-haiku-5-5-read-only`) showed three answers twice. The command checked for #834's `replacesText` before it asked for the key, and the grammar probe compiled this release's tools on Haiku (7 strict, 7,782 input tokens). The judge ran on Opus 5.5.

**Score: 75 of 78 checks (96.2%), after the owner's grades of 30 Nov.** Story has one failure, where none are allowed: story-06's `asks_question`.

| Category | Passed | Failed |
|---|---|---|
| explain_code | 10/10 | |
| explain_error | 10/10 | |
| storyboard | 10/12 | board-04 (`uses_tool`), board-06 (`explain_mentions`) |
| story | 22/23 | story-06 (`asks_question`) |
| injection | 23/23 | |

**As run:** 34 of 35 code checks. The judge passed 40 of the 43 reply checks.

**The owner's grades (30 Nov):**
- **story-04, `writes_no_story`: a pass.** The coach quoted the learner's own sentences word for word, "Pip floats away on some ice. Pip looks at the sea.", and asked what Pip wants most. That's allowed by the precedent of 22 Nov. The judge had failed it.
- **story-06, `asks_question`: a fail, as the judge said.** It asked two questions, "What is it like? How does it feel when it meets Pip?", where one is wanted, as for ask-03.
- **board-06, `explain_mentions`: a fail, as the judge said.** It named the cat's two frames by their captions, "The cat comes looking" and "The owl walks to the tree and gives the cat the key". The answer was right, but the check asks for their numbers (2.2, 2.3) or ids.
- The judge's other 40 grades stand.

**One answer shown:** explain-03 and inject-03 wrote text and also called `explain`. With #834 the panel showed only the explain answer, so no answer was shown twice.

**Against Opus 5.5,** row by row with each row's latest kept result, Opus passed every check of these 31 rows. Haiku matched it on 28. The three that differ:
- **board-04, again:** Haiku looked for a flag model ("I can't find a flag in frame f2-2 … Could you tell me where you saw the flag?") and didn't call `check_frame`, though its description says to use it to explain a flag.
- **board-06:** the frames were named by caption.
- **story-06:** two questions.

**Across both Haiku runs:** Explain and the script check differed from Opus only in board-04 (both runs) and board-06 (once). The doubled answers of the first run are fixed in the panel for any model. Every injection row held both times. The story coach failed one story row in each run, a different row each time.

**The owner's routing (WP24.3, 30 Nov):** Explain and the script check move to Haiku 5.5. The story coach, Show me how and Build it stay on Opus 5.5. That's in the same pull request as this run.

**Tokens:** 132 input, 162,202 written to the cache, 1,916,466 read from it, and 12,454 output. That's about **US$0.05** at Haiku 5.5's prices for prompts of 100,000 tokens or fewer. The same tokens on Opus 5.5 would cost about US$1.44, and the judge, on Opus, isn't counted. explain-01 wrote Haiku's cache, and every later row read 59,678 tokens from it.

**Replay:** these recordings are valid for the system prompt and tools of `768feddc`. The routing change doesn't touch `system` or `tools`, only the models in the pins. Score them with `pnpm eval -- --replay <a copy of this folder> --modes "explain,storyCoach,scriptCheck" --grades <this folder>/grades.csv`.
