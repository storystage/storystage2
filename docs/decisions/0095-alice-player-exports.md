# 0095 Opening Alice Player exports (`.a3w`)

- **Status:** settled
- **Decided:** 24 Dec 2026, by the owner
- **Source:** the owner's question and answer in the S1 session, after S1's check of Alice's source and of the Sims 2 art licence

## Decision

1. **StoryStage opens `.a3w` files as well as `.a3p`.** Work starts now. An `.a3w` is what Alice's File > Export writes for the Alice Player: the code as Tweedle, with the world's 3D models as glTF. An `.a3p`, Alice's own project file, holds the code as XML and only names its models.
2. **The models come in with the world.** The owner's assumption is that Carnegie Mellon University (CMU) will clear the use of its models. It hasn't agreed in writing yet (WP17.1).
3. **An `.a3w` with models from The Sims 2 is refused,** with this notice, word for word:

   > Due to copyright protections on The Sims 2 models this isn't an Alice world StoryStage can open.

## Why

**`.a3w`:** a world arrives looking as it did in Alice, with any models the learner added, and it helps anyone who has only the exported file.

**The Sims 2:** the models are Electronic Arts' copyright (2004). The Alice 3.0 Art Gallery License, which Alice ships, permits their use "without modification", "solely with programs written with Alice 3.0", and only for personal, non-commercial and academic purposes. StoryStage isn't written with Alice 3.0, and an import copies the models, changes them to suit the stage and saves them in the film. So opening them falls outside the licence, even for a learner's own world in a non-commercial classroom, unless EA gives written permission (WP17.7). This is S1's reading of the licence, not legal advice.

## What follows

- **S6 (WP9.4) leads:** reads the file and its Tweedle code, and refuses a Sims 2 world before any model is unpacked. A world counts if it has any of the 95 Sims 2 gallery models, the two Bamboo variants Alice marks `SIMS2`, any of Alice's people, or a model whose manifest names its creator as "EA". Spec 19 has the detail.
- **S4:** brings the other models in through the import's checks, kept in the film (decision 0049), with a maker, licence and credit line. CMU's models sit behind one constant: if CMU says no, they become stand-ins again.
- **S5:** the file picker, the report and the notice.
- **What the assumption doesn't cover:** Alice's models still aren't shipped in Backstage, committed, released or used as test files until CMU agrees in writing. Reading a learner's own file is all this decision allows.
- **Weapons:** the no-weapons rule stands. A weapon from Alice's gallery comes in as a stand-in.
- **`.a3p` files don't change.** They hold no models, so a world with Sims 2 objects still opens, with a labelled stand-in for each.
- **The release candidate doesn't wait for this.**
