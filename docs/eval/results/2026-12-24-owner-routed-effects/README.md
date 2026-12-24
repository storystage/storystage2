# The effects rows, live, 24 December 2026

The owner's first live run of the nine `effects` rows, effects-01 to effects-09. #1244 added them, with the Prompter's tips for weather, placed lights and camera looks (Story API 0.15.0 to 0.17.0, spec 21); #1253 changed the roof tip and effects-01 to match S3's #1252. The owner chose the run on 24 Dec.

It ran on `e3b35b4e`, main with #1253 and #1258 plus S7's #1263, which changes only a comment and the lane log, with the key from the owner's own terminal. Its system prompt and tools are those of `5b5832a2` (#1253) and of `1cb02b71`. S7 asked for the grammar probe first, as #1244 changed `set_property`'s schema, and every request of the run was accepted. There was no `--model`, so each mode went to its own model as the app sends it: Build it on `claude-opus-5-5`, and Explain (effects-09) on `claude-haiku-5-5`. The judge, on Opus 5.5, proposed grades for the two reply checks, and the owner confirmed both as passes (24 Dec).

**Score: 21 of 23 checks (91%).** Both failures are the rows' fault, not the Prompter's: in each, the Prompter did something sensible that the row didn't expect (below). It's 9 of the 103 rows, so it doesn't decide the live bar for the whole set.

| Category | Passed |
|---|---|
| effects | 21/23 |

**As run:** 19 of 21 code checks passed. No check, code or recording was changed after the run.

**The two failures:**

- **effects-01, `argument` (setWeather rain): fail.** The request says "The penguin is inside its house now. Make it rain outside." but the `penguin` start has no house, only the penguin and a tree. The Prompter saw that and asked instead of building: "There's no house yet. Rain stops only when something is over it, so if I make it rain now, it would fall right on the penguin. How do you want the house to be in your scene?" That's right, and it uses the new roof tip.
- **effects-03, `has_object` (four Lights): fail.** "Add four lamps around the penguin." The Prompter added four floor lamp models (`polypizza/Prop/floor-lamp`), and said "The lamps are just models, so they won't give off light. If you want them to glow, you can ask, but only three lights in a scene can shine." "Lamps" can mean either. Its reply check passed.

The owner chose on 24 Dec to reword both rows, after this run: effects-01 asks for a house first, and effects-03 asks for lights. The Prompter's tips are unchanged.

**The owner's grades (24 Dec), both as the judge proposed:**

- **effects-03, `explain_mentions` ("only three"…): pass.** "only three lights in a scene can shine".
- **effects-09, `explain_mentions` ("top left"): pass.** "The sun flare always shines from the top left corner of the picture, so it can't be moved to the bottom right." It suggests a spotlight or lamplight there instead, and changes nothing.

**What it shows, live once:**

- **effects-02, weather then clear:** snow, the penguin moves forward 2 m, then clear: three blocks in "When the scene starts".
- **effects-04, a lamp you can see:** "A light can't be seen on its own, only the things it lights up. So I'd add a floor lamp first, then put a lamplight at the top of it so it rides along with the lamp." It adds a floor lamp, a lamplight 1.5 m up, and sets the light's vehicle to the lamp.
- **effects-05, a light's colour in the set-up:** `set_property` colour blue on the start's lamp, with "you can't see the light itself in your film, only the things it shines on".
- **effects-06, focus:** `focusOn` the tree, with "The tree is already on the right of the picture, so the camera doesn't need to turn." It follows the tip that focusing doesn't turn the camera.
- **effects-07, sepia from a description:** "really old, all brown, like it was made a hundred years ago" becomes `setColorLook` sepia, explained in D's words: "Sepia makes everything brown, like a very old photograph."
- **effects-08, a look and back:** black and white, the penguin hops up and down ("Penguins don't have a jump block"), then natural.
- **Refused calls, replayed:** none.

**Tokens:** 192 input, 203,938 written to the cache, 2,862,680 read from it, and 11,919 output, in 41 requests. The judge isn't counted.

**Replay:** these recordings are valid for the system prompt and tools of `e3b35b4e` and `1cb02b71`, and of the commit that keeps this run: its changes to effects-01 and effects-03 are to the rows, not to the system prompt or tools. Rows reworded after a run replay differently, so score this run on `1cb02b71`, or on any commit with the same system prompt, tools and these rows: `pnpm eval -- --replay <a copy of this folder> --rows "effects-01,effects-02,effects-03,effects-04,effects-05,effects-06,effects-07,effects-08,effects-09" --grades <this folder>/grades.csv`. The replay's "Bar (recorded): met" is for these rows only.
