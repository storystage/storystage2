# 0094 An AAC encoder for Chromebooks, in the browser version

- **Status:** settled
- **Decided:** 23 Dec 2026, by the owner (S1's two cards, and a third the same evening for point 4)
- **Source:** S1's licence check, [aac-encoder.md](../spikes/aac-encoder.md), after the owner's run on the reference Chromebook ([results](../test/results/M1-2026-12-23.md))

## Decision

1. **One exception to the licence rule.** The browser version may ship `@mediabunny/aac-encoder`, which contains FFmpeg's AAC encoder under LGPL 2.1 or later. The rule stays as it is for everything else.
2. **On these conditions:**
   - the browser version only: the Windows, macOS, iPad and Android builds leave it out;
   - it ships as a separate file that can be replaced, never inlined;
   - FFmpeg is credited, with its licence, in `NOTICE` and on the About screen;
   - we keep and publish the exact source it was built from, beside the app;
   - it's used only where the browser can't encode AAC itself.
3. **Build it, release it, then ask about patents.** The release doesn't wait for an answer. The owner asks Via LA, the AAC patent pool, or a patent adviser afterwards. S1 drafts the email when it's released.
4. **One adapted MPL-2.0 file.** `packages/export/src/encoder/aac-fallback.ts`, which passes a film's sound to the encoder, may be adapted from the package's own `src/encoder.ts` and `src/shared.ts`. It keeps its MPL-2.0 notice, its source stays public in this repository, and `NOTICE` lists it. Other MPL-2.0 code is still used unmodified.

## Why

The reference Chromebook can't encode AAC, so films exported there are silent, and many schools have only Chromebooks.

**What the owner accepts with point 3:** the pool still licenses plain AAC (AAC-LC) and doesn't say whether software given away free needs a licence. Its oldest listed patents look newer than plain AAC, so S1 judged the risk low. That isn't legal advice, and nobody has confirmed it. S1 had proposed waiting for the answer before release.

**Why point 4:** the package's own code carries a second copy of the encoder inside it, so using it as it is would break the condition that the encoder is a separate file. The MPL allows changes to a file if the changed file stays under the MPL and its source is available. The file holds none of FFmpeg's code. It's in the apps' code too, but only the browser version turns it on.

**If the answer is that a licence is needed,** the owner decides again: pay, or take the encoder out. Because it's a separate file, taking it out only makes those films silent again, as they are today.

## What changes

- `CLAUDE.md` rule 8 and workplan constraint 5 name both exceptions. The licence checker needs no change: the package declares only MPL-2.0, which is why its `NOTICE` entry is written by hand.
- WP11.5: S2 builds it, to section 6 of the licence check, and measures it on the reference Chromebook first. S2 updates spec 08 in the same pull request.
- [Spike 1.8's record](spike-1.8-mp4.md): the choice it left open is made.
