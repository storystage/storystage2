# 0095 Opening Alice Player exports (`.a3w`)

- **Status:** settled
- **Decided:** 24 Dec 2026, by the owner
- **Source:** the owner's question, answer and cards in the S1 session, after S1's check of Alice's source and of the Sims 2 art licence
- **Point 3 changed the same day:** the owner's answers in the S6 session, on S6's sheet of matches ("The change to point 3", below)
- **Changed by 0096 the same day:** Carnegie Mellon University has agreed verbally, so its models may ship and work with them may be shared. Where this page says they wait for an answer in writing, 0096 applies

## Decision

1. **StoryStage opens `.a3w` files as well as `.a3p`.** Work starts now. An `.a3w` is what Alice's File > Export writes for the Alice Player: the code as Tweedle, with the world's 3D models as glTF. An `.a3p`, Alice's own project file, holds the code as XML and only names its models.
2. **The models come in with the world.** The owner's assumption is that Carnegie Mellon University (CMU) will clear the use of its models. It hasn't agreed in writing yet (WP17.1).
3. **A world with models from The Sims 2 opens, with StoryStage's own models in their place.** Each gets the closest match in Backstage from a table the owner approved, or a labelled stand-in where nothing is close yet. No Sims 2 model is ever opened, shown or saved. This replaces the refusal decided earlier the same day.
4. **A model the learner added to Alice themselves comes in with a licence question,** as any imported model does (decision 0066). "Not sure" keeps it in school.
5. **The world's own sounds come into the film in the first version,** each with a licence question, as an imported sound's is asked (28 Nov 2026). S6 had proposed leaving them for later, as the `.a3p` import does today. The world's own pictures are left for later, and the report lists them.

## Why

**`.a3w`:** a world arrives looking as it did in Alice, with any models the learner added, and it helps anyone who has only the exported file.

**The Sims 2:** the models are Electronic Arts' copyright (2004). The Alice 3.0 Art Gallery License, which Alice ships, permits their use "without modification", "solely with programs written with Alice 3.0", and only for personal, non-commercial and academic purposes. StoryStage isn't written with Alice 3.0, and an import copies the models, changes them to suit the stage and saves them in the film. So bringing them in falls outside the licence, even for a learner's own world in a non-commercial classroom, unless EA gives written permission (WP17.7). This is S1's reading of the licence, not legal advice.

## The change to point 3

The first choice was to refuse the whole world, with the notice "Due to copyright protections on The Sims 2 models this isn't an Alice world StoryStage can open." Then the owner asked S6 for a table of closest matches, "so substitution can happen on import". They approved S6's sheet and wrote: "Yes, the swap should replace the refusal notice."

- **Only names are read.** A model's name says what the object is, and what appears on the stage is StoryStage's own. That greatly lowers the copyright risk, though S1's reading isn't legal advice.
- **Electronic Arts' files stay shut.** Its models, textures and thumbnails are never unpacked, shown, kept in the film or saved with it, and nor is the learner's original `.a3w`.
- **Objects:** the table covers the 95 gallery models and the two Bamboo variants. A match is chosen for what the object is, never to copy Electronic Arts' design, and is made to the size the object had in Alice. For 30 of the 95, nothing in Backstage is close yet, so they're labelled stand-ins.
- **People:** the same age and sex, with the nearest skin tone, taking the next person in the row for each further one. Hair and clothes won't match. The five people who wear a hijab, a turban, a patka or a kippah aren't picked, as the learner didn't choose that. Astronauts and pirates have matches of their own.
- **The import report names every swap,** so nobody thinks StoryStage lost their work.
- **`.a3p` worlds get the same swap,** in place of today's stand-ins. The owner asked for it "on import" without naming a format, so this is S1's and S6's reading, which S1 has put to them.
- **Better models:** the owner commissioned the missing ones from S4: the 30 with nothing close, a dining chair, an armchair and three toddlers, then 42 closer matches ticked on the sheet. Each has its own licence check and nothing is taken from The Sims 2, even as a reference. The table changes as each one arrives.
- **Until the swap is built (WP9.5),** the import keeps the refusal and its notice.

## Poses, 1 January 2027

A person posed in Alice keeps that pose when one of StoryStage's people takes their place. This needed one fact about The Sims 2's people: the root their hips and back hang from is a quarter turn back from the whole person.

- **How it was worked out:** from the turns and places saved in six worlds that people made. No Sims 2 file was opened, so point 3 stands. The owner had said one could be, to look at the skeleton, if the saved angles weren't enough. They were.
- **S1's ruling:** it may stay. It's one plain direction, and no resting turn, length or place of theirs is kept.
- **It's the only one.** Any other number measured from a Sims 2 person goes to S1 first. Spec 19, section 11, has the detail.

## What follows

- **S6 (WP9.4, then 9.5) leads:** reads the file and its Tweedle code, and finds the Sims 2 models by name before any model is unpacked. An object counts if it's any of the 95 Sims 2 gallery models, the two Bamboo variants Alice marks `SIMS2`, any of Alice's people, or a model whose manifest names its creator as "EA". A learner's own model that shares a gallery name comes in as theirs, if its manifest names a maker who isn't EA or one of the gallery's. Spec 19 has the detail.
- **S4:** brings the other models in through the import's checks, kept in the film (decision 0049), with a maker, licence and credit line. CMU's models sit behind one constant: if CMU says no, they become stand-ins again.
- **S5:** the file picker, the licence questions and the report, with its list of swaps.
- **Licence and credit for CMU's models,** until its letter says otherwise: Alice 3's own terms (clause 5: personal, non-commercial and academic use only), as a licence value of its own, treated as CC BY-NC is. The credit is "<model> by <creator>, <year>, from Alice 3, Carnegie Mellon University, changed for StoryStage", without a creator or year the file doesn't give.
- **If CMU says no,** films that already hold its models can be found by that licence value. The owner then decides whether they keep the models or show outlines. Nothing is deleted from anyone's film.
- **What the assumption doesn't cover:** Alice's models still aren't shipped in Backstage, committed, released or used as test files until CMU agrees in writing. Reading a learner's own file is all this decision allows.
- **Weapons:** the no-weapons rule stands. A weapon from Alice's gallery comes in as a stand-in. **Changed on 25 Dec 2026 (0102):** Alice's six weapons come in as they are.
- **`.a3p` files** hold no models, so nothing of Electronic Arts' is in them. Until the swap is built, a world with Sims 2 objects opens with a labelled stand-in for each.
- **The release candidate doesn't wait for this.**
