# 0106 A Mac app, for a tester first and for everyone once Apple has checked it

- **Status:** settled
- **Decided:** 27 Dec 2026, by the owner
- **Source:** the owner's message to S1, their answers to S1's cards, and their later answers to sessions D and S8, all the same day
- **Changes:** 0080, point 3 (a Mac app only if schools ask), the same line in 0105, 0103, point 1 (4K from the Windows app only), and 0094, point 2 (our sound encoder in the browser version only)

## Decision

1. **StoryStage 2 comes to the Mac,** as one universal app that runs on Apple silicon (M1 onwards) and on older Intel Macs (Tauri's `--target universal-apple-darwin`).
2. **Until Apple has checked it, only a tester gets it.** The owner had first said that it could be downloaded from storystage.org if their Apple developer account wasn't live yet. Asked whether to offer it to everyone before Apple's check, they said: "Keep it discrete. Put it on a Github page I can share with my volunteer Mac tester."
3. **The website offers it once Apple has checked it.** Until then it says that a Mac app is planned.
4. **It holds nothing up, and it isn't in 0.1.2.** Its code goes in after that version is built.
5. **No helper programs.** The app needs neither FFmpeg nor Rhubarb today: films are made with the device's own encoder, and lip sync isn't built. If one is ever added, it has to be universal too.
6. **4K films, if possible,** on Apple silicon with macOS 26 or later. The owner to S8: "All okay on Mac plan, except would be good if possible to have 4k export when app loads on Apple silicon (MacOS 27+)." Later the same day they asked S1 for it from macOS 26. It's offered only where the Mac shows it can do it, and no page promises it until a real 4K export has worked on a real Mac.
7. **macOS 15 too, if 3D works there** (the owner's answer to S1's card). An app on macOS 15 can't make a film's sound by itself, and only four Intel models can have macOS 26. So if an Intel Mac on macOS 15 shows the 3D stage, the Mac app gets the browser version's sound encoder, on 0094's other conditions, and uses it only where the Mac can't make the sound itself. If it doesn't, the Mac app is for macOS 26 or later. **It does** (seen on 27 December 2026): the owner's Intel Mac mini, on macOS 15.8, showed a story starter moving in Rehearse in Safari. So the encoder goes in.

## What follows

- **Built already:** `desktop.yml` makes the universal app on every push to main, as a `.dmg` of about 730 MB. The models and sounds are in it once; only the program itself is there twice.
- **Signing:** with a paid Apple developer account, the app is signed with a Developer ID and checked by Apple (notarised), and opens like any other. Without one, Apple can't check it: the Mac refuses to open it at first, and from macOS 15 the only way past is System Settings, Privacy & Security, Open Anyway, with a password. Apple advises people not to do that for an app it hasn't checked. The tester's page says so, and never tells anyone to turn a security setting off.
- **The tester's page** is a pre-release on GitHub that nothing links to. This repository is public, so anyone who looks through its releases can find it. The test copy has no update key, and a version that can't be taken for a released one.
- **Checked before it's public** (S8): the oldest macOS it runs on, films with their sound, the microphone for Talk to type, the key in the Keychain and an update from one version to the next, Cmd+Q (spec 05), and both kinds of processor. The owner tries it on an Apple silicon Mac and an Intel Mac.
- **Measured on 27 Dec** (S8, on GitHub's Macs, in an app window): macOS 15 can't make a film's sound there, and macOS 26 can. Many older Intel Macs can't have macOS 26, so the test copy carries the encoder and opens on macOS 15 too.
- **0094's patent question reaches the Mac app too,** now that the encoder goes in. The email to Via LA should name both versions.
- **Not known yet:** whether 3D shows inside the app on an Intel Mac, as it does in Safari there (GitHub's Macs can't show 3D on their screens), and whether Talk to type can work in Apple's web view at all. The iPad app uses the same kind of web view, so it may be affected too.
- **The browser version still works on a Mac,** without the Prompter.
- **The Mac App Store isn't part of this.** It has rules of its own and would be a separate decision.
- **Publishing it needs the owner's own yes,** like every public step.

## Options set aside

- **Two downloads, one for each kind of processor:** smaller, but people would have to know which Mac they have.
- **Holding 0.1.2 until the Mac app is ready:** its fixes would reach everyone else later.
