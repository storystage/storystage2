# An AAC encoder for the Chromebook: licence check (WP11.5)

The reference Chromebook can't encode AAC (spike 1.8, run by the owner on 23 Dec 2026: [results](../test/results/M1-2026-12-23.md)), so a film exported there is silent. The owner asked for a plan to ship our own encoder, starting with this check. S1 made it on 23 Dec 2026 from the package's and FFmpeg's own files and from the patent pool's public pages. **It is not legal advice.** Nothing has been added or built.

**Decided by the owner on 23 Dec 2026** ([0094](../decisions/0094-aac-encoder.md)): the exception is allowed on section 3's conditions, and it's released without waiting for an answer on patents.

## 1. The answer in short

| Question | Answer |
|---|---|
| Is it GPL? | No. The WebAssembly is FFmpeg's own AAC encoder, under **LGPL 2.1 or later**, with no GPL, nonfree or Fraunhofer (fdk-aac) part |
| Does it pass our licence rule today? | **No.** `CLAUDE.md` rule 8 has no place for LGPL code in the app, and `tools/repo/src/licences.ts` allows LGPL for build tools only. **CI wouldn't notice:** the package declares only MPL-2.0. It needs the owner's exception |
| Can we meet the LGPL? | Yes, with the conditions in section 3 |
| Are there patents? | **Not settled.** The pool still licenses plain AAC, and doesn't say whether free software needs a licence (section 4) |

## 2. What the package is

`@mediabunny/aac-encoder` 1.66.8, by the maker of Mediabunny, which the export already uses.

- **Its own code** (the TypeScript and `src/bridge.c`): MPL-2.0, as Mediabunny is.
- **Inside it:** a WebAssembly build of FFmpeg's `libavcodec` and `libavutil`, unmodified, at commit [`60a2818f`](https://github.com/FFmpeg/FFmpeg/commit/60a2818f76dcd1fee3155b1791304af104a0fc1b), made with Emscripten 4.0.21. The README gives the exact commands: `--disable-everything --enable-encoder=aac`, with no `--enable-gpl` and no `--enable-nonfree`. The five main AAC source files at that commit each carry the LGPL 2.1-or-later header.
- **Checked:** the WebAssembly in the repository at the `v1.66.8` tag has the SHA-256 the README states (`023cd419…2a33b0f`; 582,424 bytes).
- **Also checked:** the worker file in the npm package holds the same WebAssembly.
- **Not checked:** that the stated commands reproduce it.
- **It makes AAC-LC,** the plain kind, not HE-AAC or xHE-AAC.
- **Its worker is also a separate file,** `mediabunny-aac-encoder.worker.js` (933 kB), which holds the WebAssembly. The page can be pointed at it.

## 3. What the LGPL asks, and how we'd meet it

Section 6 lets an Apache-2.0 app use the library if we do these things:

| It asks for | We would |
|---|---|
| A prominent notice that FFmpeg is used, under the LGPL | Name it in `NOTICE` by hand (the generated line says only MPL-2.0), and in the app's About screen, with a link to the licence |
| A copy of the licence | Ship `COPYING.LGPLv2.1` beside the worker file |
| The exact source, with equal access from the same place | Keep the FFmpeg source at that commit, Mediabunny's source at its tag and the build commands as one archive of ours, linked from About and `NOTICE`, for as long as we ship it. A link to FFmpeg's own repository isn't enough: it isn't ours to keep there |
| That someone can swap in their own changed FFmpeg | Ship the worker as **its own file, not inlined**, and test that the export runs with it replaced. Our source is public as well |
| Terms that allow changes, and reverse engineering to debug them | Ours do: Apache-2.0, and the draft terms of use forbid neither |

**The source archive** is made by `.github/workflows/aac-encoder-source.yml` and published, with the owner's approval, as the release `aac-encoder-source-v1.66.8` in this repository. It holds FFmpeg at that commit, Mediabunny at its tag, the build steps and both licences. Keep it for as long as we ship the encoder.

**Browser version only.** An app store's own terms may add restrictions that the LGPL doesn't allow, and the apps shouldn't need the encoder: spike 1.8 found AAC in the Windows and macOS web views, and in WebKit. So the app builds leave the file out. Android's web view isn't known yet (S8 checks it). If it has no AAC, Android's own encoder is the thing to try first.

## 4. Patents

A copyright licence from FFmpeg isn't a patent licence, and FFmpeg says it doesn't know what is patented.

What the pool's pages say ([Via LA, AAC](https://www.via-la.com/licensing-2/aac/), read 23 Dec 2026):
- Makers of end-user products that encode or decode AAC need a licence, and AAC-LC is still in the programme.
- Fees are due "on the sale of encoders and/or decoders only": $0.98 each for the first 500,000 a year, with a first payment of $15,000, or $1,000 for a small company (15 people or fewer, and under $1 million a year).
- **Nothing says whether an encoder given away free needs a licence or a payment.**
- Sharing AAC films carries no fee.

What the pool's patent list says ([Q3 2026](https://www.via-la.com/wp-content/uploads/2026/09/26Q3-AAC-Patent-List-website.pdf)):
- It has no dates, and doesn't say which patents cover which kind of AAC. It covers all the newer kinds too.
- **Its oldest patents look much younger than plain AAC.** The lowest European number is 1,789,954 and the lowest US number 7,391,870, which by their numbers were published in about 2007 and 2008, so probably filed a few years before. Plain AAC was standardised in 1997 and 1999, and a patent lasts about 20 years. That suggests its original patents have expired. It doesn't prove that nothing on the list covers an AAC-LC encoder.

So the risk looks low for a free app, but only the pool or a patent adviser can settle it.

## 5. What the owner was asked

The answers are in [0094](../decisions/0094-aac-encoder.md).

1. **The licence rule:** allow this one LGPL component, in the browser version only, as a separate file that can be replaced, on section 3's conditions. The rule stays as it is for everything else.
2. **The patents:** build and measure it now, or stop. If it's built, whether it waits for an answer from Via LA or a patent adviser before the public gets it. **S1's proposal:** build and measure, and wait for the answer before release.

**The alternatives:**

| | For | Against |
|---|---|---|
| **Opus sound in the MP4** | Free of royalties; Chrome has it; no new dependency | Some players show the film but play no sound; Apple's were the doubt in spike 1.8 and need testing. A learner finds out at home |
| **Leave the film silent** (today) | Nothing to do; the export says so | No sound for schools on Chromebooks |
| **Export on another device** | Works now | Many of those schools have only Chromebooks |

## 6. Building it (for S2's pull request)

- Load it only when the browser can't encode AAC, and only at export. Never replace the device's own encoder.
- Pin the exact version, and check the WebAssembly's SHA-256 in the installed package in a test.
- In the same pull request: the hand-kept `NOTICE` entry, the licence file, the source archive's link, and a test that the app builds don't contain the worker.
- The file that talks to the worker may be adapted from the package's own code, under its MPL-2.0 notice (the owner's exception, 0094 point 4).
- Measure time and memory on the reference Chromebook (done, 23 Dec: 44.2 times real time). Export a real film with sound there before the browser version's next upload.
- S5 and D: the About line, and the words for a film that is still silent.
