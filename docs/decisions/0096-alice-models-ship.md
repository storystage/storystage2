# 0096 Carnegie Mellon's Alice models ship in Backstage

- **Status:** settled, on a verbal agreement; the written one is to follow
- **Decided:** 24 Dec 2026, by the owner
- **Source:** the owner's message in the S5 session, and their answers to S1's and D's cards the same day
- **Corrected the same evening:** point 3 first said that the agreement covers all sharing. The owner then told D that sharing wasn't discussed, and that it goes ahead anyway
- **Changes:** 0095 (point 2's assumption, and what "in writing" held back)

## Decision

The owner, 24 Dec 2026: "I have verbal agreement, that as long as Alice/ Carnegie Mellon University is suitably credited, we can include their models. This agreement will follow in writing. Make CMU's models available in backstage today (and the released product) to assist with importing legacy Alice files."

1. **Alice's own gallery models ship in Backstage,** in the apps and the browser version, as each passes the usual checks.
2. **They're published before the letter comes.** The owner chose "Publish when ready", having been told that the Backstage repository is public, so that anyone can copy the models once they're there, and that they can't be fully taken back if the letter turns out narrower.
3. **Work with these models can be shared outside school:** films, AR, and the exports to Unreal, Unity and Godot. **This wasn't discussed with Carnegie Mellon University (CMU).** The owner chose "Not discussed, go ahead", so it's their decision and their risk, not part of the agreement. It includes models that came in from an `.a3w`.
4. **Every one carries its credit,** in the film's credits and in Backstage. That is the condition of the agreement. D sets the wording.

**Which look a card adds** (the owner, 27 Dec 2026, [0105](0105-release-plan-of-27-december.md)): Backstage shows an Alice model once, with its other looks behind **Looks**. **Add** gives the look in the picture, the one the learner picked. This replaces the owner's choice of 24 Dec.

## Why

An `.a3p` only names its models, so without them an old Alice world opens with labelled stand-ins. With them, it looks as it did in Alice.

## What it doesn't cover

- **The Sims 2's models** are Electronic Arts', not CMU's. All 95, Bamboo's two looks and Alice's people stay out, and are swapped as 0095 says.
- **Weapons** stay out of Backstage (the owner, 21 Nov 2026). They stay in the private test packs. **Changed on 25 Dec 2026 (0102):** Alice's six go in.
- **Held back until the owner decides each:** the third biplane's crosses, the Google and X Prize logos on the rover, and any model that needs a cultural review. **Answered on 25 Dec 2026 (0102):** all go in but the cola bottle.
- **Alice's sounds, and the textures of its starter worlds,** were never asked about.

## The risk

- **The Alice 3 terms** (clause 5) say that the gallery "is contributed by Electronic Arts Inc." and is for personal, non-commercial and academic use. Shipping the models goes further than those terms, and until the letter comes only the owner's account of the agreement supports it. Changing the models, publishing them in a public repository and sharing work made with them didn't come up at all. CMU can clear only what is CMU's.
- **If the letter is narrower,** the switches in `packages/backstage/src/alice-gallery.ts` stop the import and turn models brought in from a file into outlines. The shipped ones would come out of the next Backstage. Copies already taken from the public repository, and films already shared, can't be called back.

This is S1's reading, not legal advice.

## What follows

- **S4** builds the items from the set converted in November (3.2), each with its `alice` key and look and the licence `permission`. S4 also changes the sharing rule (`mayDistribute`), measures what they add to Backstage and the installers, and agrees with S7 what the Prompter's index lists. Backstage stays in the app, with no download pack (0062).
- **D** writes the record, `docs/legal/permissions/cmu-alice-models.md`, marked verbal. It is the one exception to the rule that a permission is in writing. D also updates the correspondence log and the licence audit. CMU agreed on 17 December 2026. **Who agreed isn't recorded yet:** the owner is to say.
- **S6** checks that Alice's 34 starters open with their own models in both formats.
- **The letter,** when it comes, is checked against this decision: changing the models, publishing them in public, sharing, AR and the pathway exports, commercial use, and the credit's words. Then 17.1 closes.
