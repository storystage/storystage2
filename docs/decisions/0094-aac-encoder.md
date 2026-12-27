# 0094 An AAC encoder for Chromebooks, in the browser version

- **Status:** settled
- **Decided:** 23 Dec 2026, by the owner (S1's two cards)
- **Source:** S1's licence check, [aac-encoder.md](../spikes/aac-encoder.md), after the owner's run on the reference Chromebook ([results](../test/results/M1-2026-12-23.md))

## Decision

1. **One exception to the licence rule.** The browser version may ship `@mediabunny/aac-encoder`, which contains FFmpeg's AAC encoder under LGPL 2.1 or later. The rule stays as it is for everything else.
2. **On these conditions:**
   - the browser version only: the Windows, macOS, iPad and Android builds leave it out. **Added on 27 December 2026** (the owner): the Mac app may have it too, for macOS 15, if 3D works there ([0106](0106-mac-app.md));
   - it ships as a separate file that can be replaced, never inlined;
   - FFmpeg is credited, with its licence, in `NOTICE` and on the About screen;
   - we keep and publish the exact source it was built from, beside the app;
   - it's used only where the browser can't encode AAC itself.
3. **Build it, release it, then ask about patents.** The release doesn't wait for an answer. The owner asks Via LA, the AAC patent pool, or a patent adviser afterwards. S1 drafts the email when it's released.

## Why

The reference Chromebook can't encode AAC, so films exported there are silent, and many schools have only Chromebooks.

**What the owner accepts with point 3:** the pool still licenses plain AAC (AAC-LC) and doesn't say whether software given away free needs a licence. Its oldest listed patents look newer than plain AAC, so S1 judged the risk low. That isn't legal advice, and nobody has confirmed it. S1 had proposed waiting for the answer before release.

**If the answer is that a licence is needed,** the owner decides again: pay, or take the encoder out. Because it's a separate file, taking it out only makes those films silent again, as they are today.

## What changes

- `CLAUDE.md` rule 8 and workplan constraint 5 name the exception. The licence checker needs no change: the package declares only MPL-2.0, which is why its `NOTICE` entry is written by hand.
- WP11.5: S2 builds it, to section 6 of the licence check, and measures it on the reference Chromebook first. S2 updates spec 08 in the same pull request.
- No other exception is needed. The file that passes sound to the encoder, `packages/export/src/encoder/aac-fallback.ts`, was first adapted from the package's own MPL-2.0 code. The owner allowed that on 23 Dec, then chose our own code instead once S2 had written it. MPL-2.0 code is still used only unmodified.
- [Spike 1.8's record](spike-1.8-mp4.md): the choice it left open is made.
