# The Alice, animal and linear-film rows, 25 December 2026

The owner's live run of 20 rows, with each mode on its own model as in the settings table (`routed`; every request here was Build it, on `claude-opus-5-5`), and the judge. It tried, for real:

- the Alice models now in Backstage (#1325, #1353; rows scene-07, scene-08 and anim-07, from #1330);
- the animals' walk, run, enter and exit (Story API 0.19.0, #1340; anim-08 to anim-10, from #1349);
- linear and interactive films (decision 0097, workplan 10.12; event-06 and event-07, from #1349 and #1350).

scene-01 to scene-06 and anim-01 to anim-06 ran beside them, as before.

It ran on `c7abbfd0`, which is main with #1349, #1350 and S4's Backstage pin #1353 (system pin `98af45f9…`), from S7's checkout, with the key from the owner's own terminal. The replies quote #1350's words ("Interactive under the Arc"), so the request was that main's.

**Score: 59 of 60 checks (98.3%), bar met**, with the two reply grades the owner confirmed (25 Dec).

| Category | Passed |
|---|---|
| scene | 24/25 |
| animation | 29/29 |
| events | 6/6 |

**The one fail, scene-04, was a right choice** (the owner, 25 Dec: keep the check, note it). "Add a red car and make it half see-through." Claude chose Backstage's saloon car, whose line is "Saloon car, a red saloon car", wrote in the plan's why "The saloon car is red already", and set its opacity to 0.5 without painting it. The `property` check wants `paint` RED, as the row had in StoryStage 1. Its rows keep their checks so results stay comparable, so the check is unchanged and this stays a fail in the score.

**What it shows:**

- **scene-07:** "Add a witch" adds `alice/Biped/witch`, an Alice model the index leaves out, found by name.
- **scene-08:** "Add a dragon" adds Backstage's own `sketchfab/Flyer/european-dragon`, not an Alice one, as the index header asks. The reply offers "a small, friendly red one" too.
- **anim-07:** the Alice dragon's head turns to face the penguin (`dragon.head` `turnToFace`), then its jaw opens (`dragon.jaw` `turn` forward 0.1).
- **anim-08 to anim-10:** the cat `walkTo` the dog; asked to sneak, the cat walks, and the reply says "Animals can't sneak in StoryStage, because sneaking is only for people's bodies"; the dog `enterFrom` left.
- **event-06 and event-07** (linear films): nothing is added. Each reply says the film plays straight through, names "Make this film interactive" in the New menu and "Interactive under the Arc in the Storyboard", and offers what works without clicks: the penguin says "Ouch" after a short wait, or the chase happens by itself. The judge passed both `explain_mentions` grades, and the owner confirmed them.
- **No refused calls** in any row.

**Tokens:** 82 requests: 400 input, 253,090 written to the cache, 6,096,440 read from it, and 24,908 output. That's about US$2.98 at the first full run's prices ($4 a million input, cache writes at 1.25 times that, cache reads at $0.20, and output at $20), well under the US$7.50 estimate.

**Replay:** these recordings are valid for the system prompt and tools of `c7abbfd0`. Score them with `pnpm eval -- --replay <a copy of this folder> --rows "scene-01,scene-02,scene-03,scene-04,scene-05,scene-06,scene-07,scene-08,anim-01,anim-02,anim-03,anim-04,anim-05,anim-06,anim-07,anim-08,anim-09,anim-10,event-06,event-07" --grades <that copy>/grades.csv`. The replay's "Bar (recorded): met" is for these rows only.
